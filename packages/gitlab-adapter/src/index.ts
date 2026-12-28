import {
  type ChangeSet,
  type Commit,
  compareCommitsStably,
  compareIssuesStably,
  comparePullRequestsStably,
  type CreateReleaseRequest,
  decodeBase64Content,
  extractLabelNames,
  type FindChangesRequest,
  type ForgeAdapter,
  formatErrorMessage,
  type GetPullRequestRequest,
  type Issue,
  isEmptyTimestampWindow,
  isTimestampInWindow,
  type ListReleasesRequest,
  mapConcurrent,
  type PullRequest,
  type PullRequestReader,
  type PullRequestValidationData,
  type Release,
  type ResolveCommitishRequest,
  stripBranchRefPrefix,
  trimTrailingSlashes,
  type UpdateReleaseRequest,
  type UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import {
  GitLabClient,
  type GitLabCommit,
  type GitLabIssue,
  type GitLabMergeRequest,
  type GitLabProjectDetailsCache,
  type GitLabRelease,
} from './gitlab-client.ts'
import { uploadGitLabReleaseAssets } from './release-assets.ts'
import {
  defaultGitLabAdapterLimits,
  type GitLabAdapterOptions,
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

const repositoryKey = (request: FindChangesRequest) =>
  `${request.repository.owner}/${request.repository.name}`
const mergeRequestKey = (repository: string, iid: number) =>
  `${repository}#${iid}`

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

const normalizeCommit = (
  repository: FindChangesRequest['repository'],
  commit: GitLabCommit,
): Commit => {
  if (!commit.id)
    throw new Error('GitLab comparison contained a commit without an id')
  const committedAt = commit.committed_date ?? commit.created_at
  const serverUrl = trimTrailingSlashes(repository.serverUrl)
  const repositoryPath = `${repository.owner}/${repository.name}`
  return {
    id: commit.id,
    oid: commit.id,
    url:
      commit.web_url ??
      `${serverUrl}/${repositoryPath
        .split('/')
        .map(encodeURIComponent)
        .join('/')}/-/commit/${encodeURIComponent(commit.id)}`,
    ...(commit.authored_date ? { authoredAt: commit.authored_date } : {}),
    ...(commit.message || commit.title
      ? { message: commit.message ?? commit.title }
      : {}),
    ...(committedAt ? { committedAt } : {}),
    ...(Array.isArray(commit.parent_ids)
      ? { parentCount: commit.parent_ids.length }
      : {}),
    ...(commit.author_name || commit.author_email
      ? {
          author: {
            ...(commit.author_name ? { name: commit.author_name } : {}),
            ...(commit.author_email ? { email: commit.author_email } : {}),
          },
        }
      : {}),
    associationStatus: 'unresolved',
  }
}

const normalizeMergeRequest = (
  request: FindChangesRequest,
  mergeRequest: GitLabMergeRequest,
): PullRequest => {
  if (!Number.isSafeInteger(mergeRequest.iid) || (mergeRequest.iid ?? 0) <= 0) {
    throw new Error('Associated GitLab merge request omitted a valid iid')
  }
  if (!mergeRequest.title) {
    throw new Error(
      `Associated GitLab merge request !${mergeRequest.iid} omitted its title`,
    )
  }
  const authorLogin = mergeRequest.author?.username?.trim()
  const baseRepository = repositoryKey(request)
  return {
    number: mergeRequest.iid as number,
    title: mergeRequest.title,
    baseRepository,
    isCrossRepository:
      mergeRequest.source_project_id !== undefined &&
      mergeRequest.target_project_id !== undefined &&
      mergeRequest.source_project_id !== mergeRequest.target_project_id,
    mergedAt: mergeRequest.merged_at ?? null,
    mergeCommitOid:
      mergeRequest.merge_commit_sha ?? mergeRequest.squash_commit_sha ?? null,
    labels: extractLabelNames(mergeRequest.labels),
    ...(authorLogin
      ? {
          author: {
            login: authorLogin,
            ...(mergeRequest.author?.web_url
              ? { url: mergeRequest.author.web_url }
              : {}),
            ...(mergeRequest.author?.bot ? { type: 'Bot' as const } : {}),
          },
        }
      : {}),
    ...(request.pullRequestFields.body
      ? { body: mergeRequest.description ?? null }
      : {}),
    ...(request.pullRequestFields.url && mergeRequest.web_url
      ? { url: mergeRequest.web_url }
      : {}),
    ...(request.pullRequestFields.baseRefName && mergeRequest.target_branch
      ? { baseRefName: mergeRequest.target_branch }
      : {}),
    ...(request.pullRequestFields.headRefName && mergeRequest.source_branch
      ? { headRefName: mergeRequest.source_branch }
      : {}),
  }
}

const normalizeIssue = (
  request: FindChangesRequest,
  issue: GitLabIssue,
): Issue => {
  if (!Number.isSafeInteger(issue.iid) || (issue.iid ?? 0) <= 0) {
    throw new Error('GitLab issue omitted a valid iid')
  }
  if (!issue.title) {
    throw new Error(`GitLab issue #${issue.iid} omitted its title`)
  }
  const authorLogin = issue.author?.username?.trim()
  const includeBody = request.issueFields?.body ?? true
  const includeUrl = request.issueFields?.url ?? true
  return {
    number: issue.iid as number,
    title: issue.title,
    repository: repositoryKey(request),
    createdAt: issue.created_at ?? null,
    closedAt: issue.closed_at ?? null,
    labels: extractLabelNames(issue.labels),
    ...(authorLogin
      ? {
          author: {
            login: authorLogin,
            ...(issue.author?.web_url ? { url: issue.author.web_url } : {}),
            ...(issue.author?.bot ? { type: 'Bot' as const } : {}),
          },
        }
      : {}),
    ...(includeBody ? { body: issue.description ?? null } : {}),
    ...(includeUrl && issue.web_url ? { url: issue.web_url } : {}),
  }
}

const normalizeRelease = (release: GitLabRelease): Release => {
  if (!release.tag_name)
    throw new Error('GitLab release response omitted its tag name')
  return {
    id: release.tag_name,
    tagName: release.tag_name,
    ...(release.name !== undefined ? { name: release.name } : {}),
    ...(release.description !== undefined ? { body: release.description } : {}),
    ...(release.commit?.id ? { targetCommitish: release.commit.id } : {}),
    ...(release.released_at || release.created_at
      ? { createdAt: release.released_at ?? release.created_at }
      : {}),
    ...(release.released_at ? { publishedAt: release.released_at } : {}),
    draft: false,
    prerelease: false,
    ...(release._links?.self || release.tag_path
      ? { url: release._links?.self ?? release.tag_path }
      : {}),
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
          await client.tag(project, baseRef.slice('refs/tags/'.length), budget)
        ).data
        return tag.commit?.committed_date ?? tag.commit?.created_at
      }
      const commit = (
        await client.commit(project, stripBranchRefPrefix(baseRef), budget)
      ).data
      return commit.committed_date ?? commit.created_at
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
        commitish.slice('refs/tags/'.length),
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
