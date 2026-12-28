import {
  type ChangeSet,
  type CreateReleaseRequest,
  type FindChangesRequest,
  type ForgeAdapter,
  formatErrorMessage,
  type GetPullRequestRequest,
  type Issue,
  isEmptyTimestampWindow,
  isTimestampInWindow,
  type ListReleasesRequest,
  type PullRequest,
  type PullRequestReader,
  type PullRequestValidationData,
  type Release,
  type ResolveCommitishRequest,
  stripBranchRefPrefix,
  stripTagRefPrefix,
  type UpdateReleaseRequest,
  type UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import {
  compareCommitsStably,
  compareIssuesStably,
  comparePullRequestsStably,
  decodeBase64Content,
  extractLabelNames,
  mapConcurrent,
} from '@release-drafter/core/adapter'
import {
  GitLabClient,
  type GitLabProjectDetailsCache,
} from './gitlab-client.ts'
import {
  commitTimestamp,
  mergeRequestKey,
  normalizeCommit,
  normalizeIssue,
  normalizeMergeRequest,
  normalizeRelease,
  repositoryKey,
} from './normalize.ts'
import { uploadGitLabReleaseAssets } from './release-assets.ts'
import {
  defaultGitLabAdapterLimits,
  type GitLabAdapterOptions,
  type GitLabMergeRequest,
} from './types.ts'

export {
  GITLAB_RELEASE_ASSETS_PACKAGE_NAME,
  sanitizeGitLabPackageFileName,
  sanitizeGitLabPackageVersion,
} from './release-assets.ts'
export {
  defaultGitLabAdapterLimits,
  type GitLabAdapterLimits,
  type GitLabAdapterOptions,
  type GitLabFetch,
} from './types.ts'
export const GITLAB_ADAPTER_PACKAGE_NAME =
  '@release-drafter/gitlab-adapter' as const

const createConcurrencyLimiter = (limit: number) => {
  let active = 0
  const waiting: Array<() => void> = []
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= limit) {
      await new Promise<void>((resolve) => {
        waiting.push(resolve)
      })
    }
    active += 1
    try {
      return await task()
    } finally {
      active -= 1
      waiting.shift()?.()
    }
  }
}

export class GitLabAdapter implements ForgeAdapter, PullRequestReader {
  readonly capabilities = {
    draftReleases: false,
    releaseAssets: true,
    releaseDiscussions: false,
    linkedIssues: false,
    issues: true,
  } as const
  private readonly projectDetailsCache: GitLabProjectDetailsCache = new Map()

  constructor(private readonly options: GitLabAdapterOptions) {}

  private client(repository: FindChangesRequest['repository']) {
    return new GitLabClient(
      {
        ...this.options,
        defaults: defaultGitLabAdapterLimits,
        projectDetailsCache: this.projectDetailsCache,
      },
      repository,
    )
  }

  async getDefaultBranch(repository: FindChangesRequest['repository']) {
    const client = this.client(repository)
    const response = await client.projectDetails(
      client.project(repository),
      client.budget(),
    )
    const branch = response.data.default_branch?.trim()
    if (!branch) throw new Error('GitLab returned a blank default branch')
    return branch
  }

  async getRepositoryConfig({
    repository,
    path,
    ref,
  }: {
    repository: FindChangesRequest['repository']
    path: string
    ref?: string
  }) {
    const client = this.client(repository)
    const project = client.project(repository)
    const budget = client.budget()
    let targetRef = ref?.trim()
    if (!targetRef) {
      const response = await client.projectDetails(project, budget)
      targetRef = response.data.default_branch?.trim()
      if (!targetRef) throw new Error('GitLab returned a blank default branch')
    }
    const response = await client.repositoryFile(
      project,
      path,
      targetRef,
      budget,
    )
    if (response.data.encoding !== 'base64' || !response.data.content) {
      throw new Error(
        'GitLab repository config response was not base64 content',
      )
    }
    return decodeBase64Content(response.data.content)
  }

  async findChanges(request: FindChangesRequest): Promise<ChangeSet> {
    const client = this.client(request.repository)
    const project = client.project(request.repository)
    const budget = client.budget()
    const comparison = (
      await client.compare(
        project,
        request.comparison.baseRef,
        request.comparison.headRef,
        budget,
      )
    ).data
    if (comparison.compare_timeout) {
      client.logger.debug(
        'GitLab comparison timed out; GitLab guarantees the commits array remains complete, so merge-request discovery will continue.',
      )
    }
    if (!Array.isArray(comparison.commits)) {
      throw new Error(
        'GitLab comparison did not include a complete commits array',
      )
    }
    if (comparison.commits.length > client.limits.maxComparisonCommits) {
      throw new Error(
        `GitLab comparison contains ${comparison.commits.length} commits, above the ${client.limits.maxComparisonCommits} commit limit`,
      )
    }
    const commits = comparison.commits
      .map((commit) => normalizeCommit(request.repository, commit))
      .sort(compareCommitsStably)
    if (commits.length === 0) {
      if (!request.includeIssues) {
        return {
          commits: [],
          pullRequests: [],
          newContributorLogins: new Set(),
        }
      }
      const issues = await this.findClosedIssues(
        client,
        project,
        request,
        budget,
      )
      return {
        commits: [],
        pullRequests: [],
        issues,
        newContributorLogins: new Set(),
        newCommitContributors: [],
      }
    }

    const associated = await mapConcurrent(
      commits,
      client.limits.concurrency,
      (commit) =>
        client.associatedMergeRequests(
          project,
          commit.oid,
          Math.min(
            Math.max(1, request.pullRequestLimit),
            client.limits.maxAssociatedMergeRequests,
          ),
          budget,
        ),
    )
    const mergeRequests = new Map<string, GitLabMergeRequest>()
    for (const [index, candidates] of associated.entries()) {
      const commit = commits[index]
      if (commit) {
        commit.associationStatus =
          candidates.length > 0 ? 'associated' : 'unassociated'
        commit.associatedPullRequests = candidates
          .flatMap((candidate) =>
            Number.isSafeInteger(candidate.iid) && (candidate.iid ?? 0) > 0
              ? [
                  {
                    number: candidate.iid as number,
                    baseRepository: repositoryKey(request),
                  },
                ]
              : [],
          )
          .sort((a, b) => a.number - b.number)
      }
      for (const candidate of candidates) {
        if (
          candidate.state !== 'merged' ||
          !candidate.merged_at ||
          !candidate.iid
        )
          continue
        if (
          candidate.target_project_id !== undefined &&
          candidate.project_id !== undefined &&
          candidate.target_project_id !== candidate.project_id
        ) {
          continue
        }
        const key = mergeRequestKey(repositoryKey(request), candidate.iid)
        mergeRequests.set(key, candidate)
      }
    }

    const normalizedByKey = new Map(
      [...mergeRequests].map(([key, mergeRequest]) => [
        key,
        normalizeMergeRequest(request, mergeRequest),
      ]),
    )
    const pullRequests = [...normalizedByKey.values()].sort(
      comparePullRequestsStably,
    )

    const diffLookups: Array<{
      mergeRequest: PullRequest
      advertised: number | undefined
    }> = []
    if (request.includeChangedFiles) {
      for (const mergeRequest of pullRequests) {
        const changesCount = mergeRequests
          .get(mergeRequestKey(repositoryKey(request), mergeRequest.number))
          ?.changes_count?.trim()
        if (changesCount && !/^\d+$/.test(changesCount)) {
          throw new Error(
            `GitLab merge request !${mergeRequest.number} reported an invalid or capped changed-file count: ${changesCount}`,
          )
        }
        const advertised = changesCount ? Number(changesCount) : undefined
        if (advertised !== undefined && !Number.isSafeInteger(advertised)) {
          throw new Error(
            `GitLab merge request !${mergeRequest.number} reported an invalid or capped changed-file count: ${changesCount}`,
          )
        }
        if (
          advertised !== undefined &&
          advertised > client.limits.maxChangedFiles
        ) {
          throw new Error(
            `GitLab merge request !${mergeRequest.number} advertises ${advertised} changed files, above the ${client.limits.maxChangedFiles} file limit`,
          )
        }
        diffLookups.push({ mergeRequest, advertised })
      }
    }

    const newContributorLogins = new Set<string>()
    const pendingContributorLookups: Array<
      readonly [login: string, number: number]
    > = []
    if (request.includeNewContributors) {
      const pullRequestsByLogin = new Map<string, PullRequest[]>()
      for (const pullRequest of pullRequests) {
        const login = pullRequest.author?.login
        if (!login) continue
        const existing = pullRequestsByLogin.get(login)
        if (existing) {
          existing.push(pullRequest)
        } else {
          pullRequestsByLogin.set(login, [pullRequest])
        }
      }
      for (const [login, authorPullRequests] of pullRequestsByLogin) {
        const hasKnownFirstContribution = authorPullRequests.some(
          (pullRequest) =>
            mergeRequests.get(
              mergeRequestKey(repositoryKey(request), pullRequest.number),
            )?.first_contribution === true,
        )
        if (hasKnownFirstContribution) {
          newContributorLogins.add(login)
          continue
        }
        const earliestMergedAt = authorPullRequests[0]?.mergedAt
        for (const pullRequest of authorPullRequests) {
          if (pullRequest.mergedAt !== earliestMergedAt) break
          const firstContribution = mergeRequests.get(
            mergeRequestKey(repositoryKey(request), pullRequest.number),
          )?.first_contribution
          if (firstContribution === undefined) {
            pendingContributorLookups.push([login, pullRequest.number])
          }
        }
      }
    }

    const contributorWarnings = new Map<string, string>()
    const limit = createConcurrencyLimiter(client.limits.concurrency)
    let failed = false

    const loadChangedFiles = async () => {
      if (diffLookups.length === 0) return
      await mapConcurrent(
        diffLookups,
        client.limits.concurrency,
        ({ mergeRequest, advertised }) =>
          limit(async () => {
            if (failed) return
            try {
              const diffs = await client.diffs(
                project,
                mergeRequest.number,
                budget,
              )
              const files = [
                ...new Set(
                  diffs.flatMap((diff) =>
                    (diff.new_path ?? diff.old_path)
                      ? [diff.new_path ?? (diff.old_path as string)]
                      : [],
                  ),
                ),
              ].sort()
              if (advertised !== undefined && files.length !== advertised) {
                throw new Error(
                  `GitLab changed-file response for merge request !${mergeRequest.number} was incomplete: expected ${advertised} files but received ${files.length}`,
                )
              }
              mergeRequest.changedFiles = files
            } catch (error) {
              failed = true
              throw error
            }
          }),
      )
    }

    const loadNewContributors = async () => {
      if (pendingContributorLookups.length === 0) return
      await mapConcurrent(
        pendingContributorLookups,
        client.limits.concurrency,
        ([login, number]) =>
          limit(async () => {
            if (failed) return
            try {
              const expanded = (
                await client.mergeRequest(project, number, budget)
              ).data
              if (expanded.first_contribution === true) {
                newContributorLogins.add(login)
              } else if (
                expanded.first_contribution === undefined &&
                !contributorWarnings.has(login)
              ) {
                contributorWarnings.set(
                  login,
                  `GitLab did not report first_contribution for ${login}; the contributor will not be labeled new.`,
                )
              }
            } catch (error) {
              if (!contributorWarnings.has(login)) {
                contributorWarnings.set(
                  login,
                  `Could not determine whether ${login} is a new contributor. The contributor will not be labeled new. ${formatErrorMessage(error)}`,
                )
              }
            }
          }),
      )
    }

    const loadClosedIssues = async (): Promise<Issue[] | undefined> => {
      if (!request.includeIssues) return undefined
      return limit(async () => {
        if (failed) return []
        try {
          return await this.findClosedIssues(client, project, request, budget)
        } catch (error) {
          failed = true
          throw error
        }
      })
    }

    const [, , issues] = await Promise.all([
      loadChangedFiles(),
      loadNewContributors(),
      loadClosedIssues(),
    ])

    for (const [login, message] of contributorWarnings) {
      if (!newContributorLogins.has(login)) {
        client.logger.warning(message)
      }
    }
    return {
      commits,
      pullRequests,
      ...(request.includeIssues ? { issues: issues ?? [] } : {}),
      newContributorLogins,
      newCommitContributors: [],
    }
  }

  private async resolveBaseTimestamp(
    client: GitLabClient,
    project: string,
    baseRef: string,
    budget: ReturnType<GitLabClient['budget']>,
  ): Promise<string | undefined> {
    try {
      if (baseRef.startsWith('refs/tags/')) {
        const tag = (
          await client.tag(project, stripTagRefPrefix(baseRef), budget)
        ).data
        return commitTimestamp(tag.commit)
      }
      const commit = (
        await client.commit(project, stripBranchRefPrefix(baseRef), budget)
      ).data
      return commitTimestamp(commit)
    } catch (error) {
      client.logger.debug(
        `Could not resolve baseline commit timestamp for ${baseRef}: ${formatErrorMessage(error)}`,
      )
      return undefined
    }
  }

  private async findClosedIssues(
    client: GitLabClient,
    project: string,
    request: FindChangesRequest,
    budget: ReturnType<GitLabClient['budget']>,
  ): Promise<Issue[]> {
    const since =
      request.since ??
      (await this.resolveBaseTimestamp(
        client,
        project,
        request.comparison.baseRef,
        budget,
      ))
    if (!since) {
      client.logger.warning(
        `Skipping closed issues because no baseline timestamp could be determined for ${request.comparison.baseRef}.`,
      )
      return []
    }
    const window = { since, until: request.until }
    if (isEmptyTimestampWindow(window)) return []
    const rawIssues = await client.issues(project, budget, {
      updatedAfter: since,
    })
    const issuesByIid = new Map<number, Issue>()
    for (const issue of rawIssues) {
      if (issue.confidential === true) continue
      if (issue.state && issue.state !== 'closed') continue
      if (!isTimestampInWindow(issue.closed_at, window)) continue
      const normalized = normalizeIssue(request, issue)
      if (!issuesByIid.has(normalized.number)) {
        issuesByIid.set(normalized.number, normalized)
      }
    }
    return [...issuesByIid.values()].sort(compareIssuesStably)
  }

  async listReleases({ repository }: ListReleasesRequest): Promise<Release[]> {
    const client = this.client(repository)
    const releases = await client.releases(
      client.project(repository),
      client.budget(),
    )
    return releases
      .filter((release) => release.upcoming_release !== true)
      .map(normalizeRelease)
  }

  async getPullRequest({
    repository,
    number,
  }: GetPullRequestRequest): Promise<PullRequestValidationData> {
    const client = this.client(repository)
    const mergeRequest = (
      await client.mergeRequest(
        client.project(repository),
        number,
        client.budget(),
      )
    ).data
    const title = mergeRequest.title?.trim()
    const baseRefName = mergeRequest.target_branch?.trim()
    if (mergeRequest.iid !== number)
      throw new Error(`Merge request !${number} returned a different iid`)
    if (!title)
      throw new Error(`Merge request !${number} returned a blank title`)
    if (!baseRefName)
      throw new Error(`Merge request !${number} returned a blank target branch`)

    return {
      number,
      title,
      baseRefName,
      labels: extractLabelNames(mergeRequest.labels),
    }
  }

  async resolveCommitish({
    repository,
    commitish,
  }: ResolveCommitishRequest): Promise<string> {
    if (commitish.startsWith('refs/heads/'))
      return stripBranchRefPrefix(commitish)
    const client = this.client(repository)
    const project = client.project(repository)
    const mergeRequest = /^refs\/merge-requests\/(\d+)\/(head|merge)$/.exec(
      commitish,
    )
    if (commitish.startsWith('refs/merge-requests/')) {
      if (!mergeRequest) {
        client.logger.warning(
          `${commitish} is not a supported GitLab merge request ref, falling back to default branch`,
        )
        return ''
      }
      try {
        const budget = client.budget()
        const response = (
          await client.mergeRequest(project, Number(mergeRequest[1]), budget)
        ).data
        const sha = response.sha
        if (mergeRequest[2] === 'head') {
          if (!sha) throw new Error('merge request omitted the requested SHA')
          return sha
        }
        const mergeSha = response.merge_commit_sha ?? response.squash_commit_sha
        if (mergeSha) return mergeSha
        const syntheticCommit = await client.commit(project, commitish, budget)
        if (!syntheticCommit.data.id)
          throw new Error('synthetic merge ref omitted its commit id')
        return syntheticCommit.data.id
      } catch {
        client.logger.warning(
          `${commitish} could not be resolved to a commit SHA, falling back to default branch`,
        )
        return ''
      }
    }
    if (!commitish.startsWith('refs/tags/')) return commitish
    try {
      const response = await client.tag(
        project,
        stripTagRefPrefix(commitish),
        client.budget(),
      )
      if (!response.data.commit?.id)
        throw new Error('tag omitted its commit id')
      return response.data.commit.id
    } catch {
      client.logger.warning(
        `${commitish} could not be resolved to a commit SHA, falling back to default branch`,
      )
      return ''
    }
  }

  async createRelease({ repository, payload }: CreateReleaseRequest) {
    if (payload.prerelease)
      throw new Error('GitLab does not support prerelease releases')
    if (payload.draft) throw new Error('GitLab does not support draft releases')
    const client = this.client(repository)
    const response = await client.createRelease(
      client.project(repository),
      {
        name: payload.name,
        tag_name: payload.tag,
        description: payload.body,
        ref: payload.targetCommitish,
      },
      client.budget(),
    )
    return normalizeRelease(response.data)
  }

  async updateRelease({ repository, release, payload }: UpdateReleaseRequest) {
    if (payload.prerelease)
      throw new Error('GitLab does not support prerelease releases')
    if (payload.draft) throw new Error('GitLab does not support draft releases')
    const client = this.client(repository)
    const response = await client.updateRelease(
      client.project(repository),
      release.tagName,
      { name: payload.name, description: payload.body },
      client.budget(),
    )
    return normalizeRelease(response.data)
  }

  async uploadReleaseAssets(params: UploadReleaseAssetsRequest): Promise<void> {
    await uploadGitLabReleaseAssets(this.client(params.repository), params)
  }
}
