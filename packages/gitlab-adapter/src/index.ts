import {
  type ChangeSet,
  type CreateReleaseRequest,
  type FindChangesRequest,
  type ForgeAdapter,
  formatErrorMessage,
  type GetPullRequestRequest,
  type Issue,
  type ListReleasesRequest,
  type PullRequest,
  type PullRequestReader,
  type PullRequestValidationData,
  type Release,
  type Repository,
  type RepositoryConfigReader,
  type ResolveCommitishRequest,
  stripBranchRefPrefix,
  stripTagRefPrefix,
  type UpdateReleaseRequest,
  type UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import {
  compareCommitsStably,
  comparePullRequestsStably,
  createEmptyChangeSet,
  decodeBase64Content,
  mapConcurrent,
  validatePullRequestMetadata,
} from '@release-drafter/core/adapter'
import { findGitLabClosedIssues } from './closed-issues.ts'
import { GitLabClient } from './gitlab-client.ts'
import {
  normalizeCommit,
  normalizeMergeRequest,
  normalizeRelease,
  repositoryKey,
} from './normalize.ts'
import { uploadGitLabReleaseAssets } from './release-assets.ts'
import type {
  GitLabAdapterOptions,
  GitLabComparison,
  GitLabDiff,
  GitLabMergeRequest,
  GitLabRelease,
} from './types.ts'

export {
  sanitizeGitLabPackageFileName,
  sanitizeGitLabPackageVersion,
} from './package-naming.ts'
export type { GitLabAdapterLimits, GitLabAdapterOptions } from './types.ts'

export class GitLabAdapter
  implements ForgeAdapter, PullRequestReader, RepositoryConfigReader
{
  readonly capabilities = {
    draftReleases: false,
    releaseAssets: true,
    releaseDiscussions: false,
    linkedIssues: false,
    issues: true,
  } as const
  private readonly client: GitLabClient

  constructor(options: GitLabAdapterOptions) {
    this.client = new GitLabClient(options)
  }

  async getDefaultBranch(repository: Repository) {
    const response = await this.client
      .forRepository(repository)
      .projectDetails()
    const branch = response.data.default_branch?.trim()
    if (!branch) throw new Error('GitLab returned a blank default branch')
    return branch
  }

  async getRepositoryConfig({
    repository,
    path,
    ref,
  }: {
    repository: Repository
    path: string
    ref?: string
  }) {
    const project = this.client.forRepository(repository)
    const targetRef = ref?.trim() || (await this.getDefaultBranch(repository))
    const response = await project.request<{
      content?: string
      encoding?: string
    }>('GET', `repository/files/${encodeURIComponent(path)}`, {
      searchParams: { ref: targetRef },
    })
    if (response.data.encoding !== 'base64' || !response.data.content) {
      throw new Error(
        'GitLab repository config response was not base64 content',
      )
    }
    return decodeBase64Content(response.data.content)
  }

  async findChanges(request: FindChangesRequest): Promise<ChangeSet> {
    const project = this.client.forRepository(request.repository)
    const repoKey = repositoryKey(request.repository)
    const comparison = (
      await project.request<GitLabComparison>('GET', 'repository/compare', {
        searchParams: {
          from: request.comparison.baseRef,
          to: request.comparison.headRef,
        },
      })
    ).data
    if (comparison.compare_timeout) {
      this.client.logger.debug(
        'GitLab comparison timed out; GitLab guarantees the commits array remains complete, so merge-request discovery will continue.',
      )
    }
    if (!Array.isArray(comparison.commits)) {
      throw new Error(
        'GitLab comparison did not include a complete commits array',
      )
    }
    if (comparison.commits.length > this.client.limits.maxComparisonCommits) {
      throw new Error(
        `GitLab comparison contains ${comparison.commits.length} commits, above the ${this.client.limits.maxComparisonCommits} commit limit`,
      )
    }
    const commits = comparison.commits
      .map((commit) => normalizeCommit(request.repository, commit))
      .sort(compareCommitsStably)
    if (commits.length === 0) {
      const issues = request.includeIssues
        ? await findGitLabClosedIssues(project, request)
        : undefined
      return createEmptyChangeSet({
        includeIssues: request.includeIssues,
        issues,
      })
    }

    const associatedLimit = Math.min(
      Math.max(1, request.pullRequestLimit),
      this.client.limits.maxAssociatedMergeRequests,
    )
    const associatedPageSize = Math.min(
      this.client.effectivePageSize,
      associatedLimit,
    )
    const associated = await mapConcurrent(
      commits,
      this.client.limits.concurrency,
      (commit) =>
        project.paginated<GitLabMergeRequest>(
          `repository/commits/${encodeURIComponent(commit.oid)}/merge_requests`,
          {
            maxItems: associatedLimit,
            pageSize: associatedPageSize,
            overflowMessage: `GitLab commit ${commit.oid} has more than the ${associatedLimit} associated merge-request limit`,
          },
        ),
    )
    const mergeRequests = new Map<number, GitLabMergeRequest>()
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
                    baseRepository: repoKey,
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
        mergeRequests.set(candidate.iid, candidate)
      }
    }

    const pullRequests = [...mergeRequests.values()]
      .map((mergeRequest) => normalizeMergeRequest(request, mergeRequest))
      .sort(comparePullRequestsStably)

    const diffLookups: Array<{
      mergeRequest: PullRequest
      advertised: number | undefined
    }> = []
    if (request.includeChangedFiles) {
      for (const mergeRequest of pullRequests) {
        const changesCount = mergeRequests
          .get(mergeRequest.number)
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
          advertised > this.client.limits.maxChangedFiles
        ) {
          throw new Error(
            `GitLab merge request !${mergeRequest.number} advertises ${advertised} changed files, above the ${this.client.limits.maxChangedFiles} file limit`,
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
            mergeRequests.get(pullRequest.number)?.first_contribution === true,
        )
        if (hasKnownFirstContribution) {
          newContributorLogins.add(login)
          continue
        }
        const earliestMergedAt = authorPullRequests[0]?.mergedAt
        for (const pullRequest of authorPullRequests) {
          if (pullRequest.mergedAt !== earliestMergedAt) break
          const firstContribution = mergeRequests.get(
            pullRequest.number,
          )?.first_contribution
          if (firstContribution === undefined) {
            pendingContributorLookups.push([login, pullRequest.number])
          }
        }
      }
    }

    const contributorWarnings = new Map<string, string>()
    const abortController = new AbortController()
    let issues: Issue[] | undefined

    const mandatoryTasks: Array<() => Promise<void>> = [
      ...diffLookups.map(({ mergeRequest, advertised }) => async () => {
        if (abortController.signal.aborted) return
        try {
          const diffs = await project.paginated<GitLabDiff>(
            `merge_requests/${encodeURIComponent(String(mergeRequest.number))}/diffs`,
            {
              signal: abortController.signal,
              maxItems: this.client.limits.maxChangedFiles,
            },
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
          abortController.abort(error)
          throw error
        }
      }),
      ...(request.includeIssues
        ? [
            async () => {
              if (abortController.signal.aborted) return
              try {
                issues = await findGitLabClosedIssues(
                  project,
                  request,
                  abortController.signal,
                )
              } catch (error) {
                abortController.abort(error)
                throw error
              }
            },
          ]
        : []),
    ]

    // Run mandatory diff and issue lookups before best-effort contributor
    // enrichment so optional lookups never run when required ones fail.
    await mapConcurrent(
      mandatoryTasks,
      this.client.limits.concurrency,
      (task) => task(),
    )

    if (pendingContributorLookups.length > 0) {
      await mapConcurrent(
        pendingContributorLookups,
        this.client.limits.concurrency,
        async ([login, number]) => {
          try {
            const expanded = (await project.mergeRequest(number)).data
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
        },
      )
    }

    for (const [login, message] of contributorWarnings) {
      if (!newContributorLogins.has(login)) {
        this.client.logger.warning(message)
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

  async listReleases({ repository }: ListReleasesRequest): Promise<Release[]> {
    const releases = await this.client
      .forRepository(repository)
      .paginated<GitLabRelease>('releases')
    return releases
      .filter((release) => release.upcoming_release !== true)
      .map(normalizeRelease)
  }

  async getPullRequest({
    repository,
    number,
  }: GetPullRequestRequest): Promise<PullRequestValidationData> {
    const mergeRequest = (
      await this.client.forRepository(repository).mergeRequest(number)
    ).data
    return validatePullRequestMetadata({
      label: `Merge request !${number}`,
      number,
      verifyNumber: { actual: mergeRequest.iid, fieldLabel: 'iid' },
      title: mergeRequest.title,
      baseRefName: mergeRequest.target_branch,
      baseFieldLabel: 'target branch',
      labels: mergeRequest.labels,
    })
  }

  async resolveCommitish({
    repository,
    commitish,
  }: ResolveCommitishRequest): Promise<string> {
    if (commitish.startsWith('refs/heads/'))
      return stripBranchRefPrefix(commitish)
    const project = this.client.forRepository(repository)
    const mergeRequest = /^refs\/merge-requests\/(\d+)\/(head|merge)$/.exec(
      commitish,
    )
    if (commitish.startsWith('refs/merge-requests/')) {
      if (!mergeRequest) {
        this.client.logger.warning(
          `${commitish} is not a supported GitLab merge request ref, falling back to default branch`,
        )
        return ''
      }
      try {
        const response = (await project.mergeRequest(Number(mergeRequest[1])))
          .data
        const sha = response.sha
        if (mergeRequest[2] === 'head') {
          if (!sha) throw new Error('merge request omitted the requested SHA')
          return sha
        }
        const mergeSha = response.merge_commit_sha ?? response.squash_commit_sha
        if (mergeSha) return mergeSha
        const syntheticCommit = await project.commit(commitish)
        if (!syntheticCommit.data.id)
          throw new Error('synthetic merge ref omitted its commit id')
        return syntheticCommit.data.id
      } catch {
        this.client.logger.warning(
          `${commitish} could not be resolved to a commit SHA, falling back to default branch`,
        )
        return ''
      }
    }
    if (!commitish.startsWith('refs/tags/')) return commitish
    try {
      const response = await project.tag(stripTagRefPrefix(commitish))
      if (!response.data.commit?.id)
        throw new Error('tag omitted its commit id')
      return response.data.commit.id
    } catch {
      this.client.logger.warning(
        `${commitish} could not be resolved to a commit SHA, falling back to default branch`,
      )
      return ''
    }
  }

  async createRelease({ repository, payload }: CreateReleaseRequest) {
    if (payload.prerelease)
      throw new Error('GitLab does not support prerelease releases')
    if (payload.draft) throw new Error('GitLab does not support draft releases')
    const response = await this.client
      .forRepository(repository)
      .request<GitLabRelease>('POST', 'releases', {
        body: {
          name: payload.name,
          tag_name: payload.tag,
          description: payload.body,
          ref: payload.targetCommitish,
        },
      })
    return normalizeRelease(response.data)
  }

  async updateRelease({ repository, release, payload }: UpdateReleaseRequest) {
    if (payload.prerelease)
      throw new Error('GitLab does not support prerelease releases')
    if (payload.draft) throw new Error('GitLab does not support draft releases')
    const response = await this.client
      .forRepository(repository)
      .request<GitLabRelease>(
        'PUT',
        `releases/${encodeURIComponent(release.tagName)}`,
        {
          body: { name: payload.name, description: payload.body },
        },
      )
    return normalizeRelease(response.data)
  }

  async uploadReleaseAssets(params: UploadReleaseAssetsRequest): Promise<void> {
    await uploadGitLabReleaseAssets(this.client, params)
  }
}
