import {
  type ChangeSet,
  type CreateReleaseRequest,
  type FindChangesRequest,
  type ForgeAdapter,
  type GetPullRequestRequest,
  type ListReleasesRequest,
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
import { encoded, RestClient, repoPath } from './client.ts'
import { findRestClosedIssues } from './closed-issues.ts'
import {
  findRestNewCommitContributors,
  findRestNewContributors,
} from './new-contributors.ts'
import {
  commitTimestamp,
  normalizeCommit,
  normalizePullRequest,
  normalizeRelease,
  repositoryKey,
} from './normalize.ts'
import { uploadRestReleaseAssets } from './release-assets.ts'
import type {
  PullRequestEntry,
  RestAdapterOptions,
  RestCommit,
  RestComparison,
  RestPullRequest,
  RestRelease,
  RestRepository,
  RestRepositoryContents,
} from './types.ts'

export class GiteaRestAdapter
  implements ForgeAdapter, PullRequestReader, RepositoryConfigReader
{
  readonly capabilities = {
    draftReleases: true,
    releaseAssets: true,
    releaseDiscussions: false,
    linkedIssues: false,
    issues: true,
  } as const
  private readonly client: RestClient
  private readonly preserveQualifiedRefs: boolean

  constructor(
    options: RestAdapterOptions & { preserveQualifiedRefs?: boolean },
  ) {
    this.preserveQualifiedRefs = options.preserveQualifiedRefs ?? false
    this.client = new RestClient(options)
  }

  async findChanges(params: FindChangesRequest): Promise<ChangeSet> {
    const base = repoPath(params.repository)
    const comparisonResponse = await this.client.requestJson<RestComparison>({
      repository: params.repository,
      path: `${base}/compare/${encoded(`${params.comparison.baseRef}...${params.comparison.headRef}`)}`,
    })
    const comparison = comparisonResponse?.data
    const rawCommits = comparison?.commits
    const totalValue = comparison?.total_commits
    if (
      !Array.isArray(rawCommits) ||
      typeof totalValue !== 'number' ||
      !Number.isSafeInteger(totalValue)
    ) {
      throw new Error(
        'Comparison response did not prove completeness with commits and total commit count',
      )
    }
    if (totalValue > this.client.limits.maxComparisonCommits) {
      throw new Error(
        `Comparison contains ${totalValue} commits, above the ${this.client.limits.maxComparisonCommits} commit limit`,
      )
    }
    if (rawCommits.length !== totalValue) {
      throw new Error(
        `Comparison was incomplete or truncated: expected ${totalValue} commits but received ${rawCommits.length}`,
      )
    }
    const baseCommitDate = commitTimestamp(comparison?.base_commit)
    const commits = rawCommits.map(normalizeCommit).sort(compareCommitsStably)
    if (commits.length === 0) {
      const issues = params.includeIssues
        ? await findRestClosedIssues(this.client, params, baseCommitDate)
        : undefined
      return createEmptyChangeSet({
        includeIssues: params.includeIssues,
        issues,
        includeEmptyNewCommitContributors: params.includeIssues,
      })
    }

    const associated = await mapConcurrent(
      commits,
      this.client.limits.concurrency,
      async (commit) => {
        const response = await this.client.requestJson<RestPullRequest>({
          repository: params.repository,
          path: `${base}/commits/${encoded(commit.oid)}/pull`,
          notFound: 'return-undefined',
        })
        return response?.data
      },
    )
    const entriesByKey = new Map<string, PullRequestEntry>()
    const entryByCommit = new Map<string, PullRequestEntry>()
    for (const [index, pullRequest] of associated.entries()) {
      const commit = commits[index]
      if (commit)
        commit.associationStatus = pullRequest ? 'associated' : 'unassociated'
      if (!pullRequest) continue
      if (pullRequest.merged === false || !pullRequest.merged_at) continue
      const entry = normalizePullRequest(
        params.repository,
        pullRequest,
        params.pullRequestFields,
      )
      if (
        entry.normalized.baseRepository !== repositoryKey(params.repository)
      ) {
        continue
      }
      entriesByKey.set(entry.key, entry)
      entryByCommit.set(commits[index]?.oid ?? '', entry)
    }

    const entries = [...entriesByKey.values()]
    if (params.includeChangedFiles) {
      await mapConcurrent(
        entries,
        this.client.limits.concurrency,
        async (entry) => {
          const advertised = entry.raw.changed_files
          if (
            Number.isSafeInteger(advertised) &&
            (advertised as number) > this.client.limits.maxChangedFiles
          ) {
            throw new Error(
              `Pull request #${entry.normalized.number} advertises ${advertised} changed files, above the ${this.client.limits.maxChangedFiles} file limit`,
            )
          }
          const files = await this.client.paginate<{
            filename?: string | null
          }>({
            repository: params.repository,
            path: `${base}/pulls/${encoded(entry.normalized.number)}/files`,
            maxItems: this.client.limits.maxChangedFiles,
          })
          const paths = files.flatMap((file) =>
            file?.filename ? [file.filename] : [],
          )
          if (Number.isSafeInteger(advertised) && paths.length !== advertised) {
            throw new Error(
              `Changed-file response for pull request #${entry.normalized.number} was incomplete: expected ${advertised} files but received ${paths.length}`,
            )
          }
          entry.normalized.changedFiles = [...new Set(paths)].sort()
        },
      )
    }

    for (const commit of commits) {
      const entry = entryByCommit.get(commit.oid)
      if (!entry) continue
      commit.associatedPullRequests = [
        {
          number: entry.normalized.number,
          baseRepository: entry.normalized.baseRepository,
        },
      ]
    }

    const pullRequests = entries
      .map((entry) => entry.normalized)
      .sort(comparePullRequestsStably)
    const newContributorLogins = params.includeNewContributors
      ? await findRestNewContributors(this.client, params, entries)
      : new Set<string>()
    const newCommitContributors =
      params.includeCommits && params.includeNewContributors
        ? await findRestNewCommitContributors(this.client, params, commits)
        : []
    const issues = params.includeIssues
      ? await findRestClosedIssues(this.client, params, baseCommitDate)
      : undefined

    return {
      commits,
      pullRequests,
      ...(params.includeIssues ? { issues: issues ?? [] } : {}),
      newContributorLogins,
      newCommitContributors,
    }
  }

  async listReleases({ repository }: ListReleasesRequest): Promise<Release[]> {
    const releases = await this.client.paginate<RestRelease>({
      repository,
      path: `${repoPath(repository)}/releases`,
    })
    return releases.map(normalizeRelease)
  }

  async getPullRequest({
    repository,
    number,
  }: GetPullRequestRequest): Promise<PullRequestValidationData> {
    const response = await this.client.requestJson<RestPullRequest>({
      repository,
      path: `${repoPath(repository)}/pulls/${encoded(number)}`,
    })
    const pullRequest = response?.data
    return validatePullRequestMetadata({
      label: `Pull request #${number}`,
      number,
      returnedNumber: pullRequest?.number,
      verifyNumber: true,
      title: pullRequest?.title,
      baseRefName: pullRequest?.base?.ref,
      baseFieldLabel: 'base branch',
      labels: pullRequest?.labels,
    })
  }

  async getDefaultBranch(repository: Repository): Promise<string> {
    const response = await this.client.requestJson<RestRepository>({
      repository,
      path: repoPath(repository),
    })
    const branch = response?.data.default_branch?.trim()
    if (!branch) throw new Error('Forge returned a blank default branch')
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
  }): Promise<string> {
    const encodedPath = path.split('/').map(encoded).join('/')
    const response = await this.client.requestJson<RestRepositoryContents>({
      repository,
      path: `${repoPath(repository)}/contents/${encodedPath}`,
      query: ref ? { ref } : undefined,
    })
    if (response?.data.encoding !== 'base64' || !response.data.content) {
      throw new Error('Forge repository config response was not base64 content')
    }
    return decodeBase64Content(response.data.content)
  }

  async resolveCommitish({
    repository,
    commitish,
  }: ResolveCommitishRequest): Promise<string> {
    if (commitish.startsWith('refs/heads/')) {
      return this.preserveQualifiedRefs
        ? commitish
        : stripBranchRefPrefix(commitish)
    }
    const pullMatch = /^refs\/pull\/(\d+)\/(head|merge)$/.exec(commitish)
    if (commitish.startsWith('refs/pull/')) {
      if (!pullMatch) {
        this.client.logger.warning(
          `${commitish} is not a supported pull request ref, falling back to default branch`,
        )
        return ''
      }
      try {
        const response = await this.client.requestJson<RestPullRequest>({
          repository,
          path: `${repoPath(repository)}/pulls/${encoded(Number(pullMatch[1]))}`,
        })
        const sha =
          pullMatch[2] === 'head'
            ? response?.data.head?.sha
            : response?.data.merge_commit_sha
        if (!sha)
          throw new Error('Pull request response omitted the requested SHA')
        return sha
      } catch {
        this.client.logger.warning(
          `${commitish} could not be resolved to a commit SHA, falling back to default branch`,
        )
        return ''
      }
    }
    if (!commitish.startsWith('refs/tags/')) return commitish
    if (this.preserveQualifiedRefs) return commitish
    try {
      const response = await this.client.requestJson<RestCommit>({
        repository,
        path: `${repoPath(repository)}/git/commits/${encoded(stripTagRefPrefix(commitish))}`,
      })
      if (!response?.data.sha)
        throw new Error(`${commitish} did not resolve to a commit`)
      return response.data.sha
    } catch {
      this.client.logger.warning(
        `${commitish} could not be resolved to a commit SHA, falling back to default branch`,
      )
      return ''
    }
  }

  async createRelease({
    repository,
    payload,
  }: CreateReleaseRequest): Promise<Release> {
    const response = await this.client.requestJson<RestRelease>({
      repository,
      path: `${repoPath(repository)}/releases`,
      method: 'POST',
      body: {
        body: payload.body,
        draft: payload.draft,
        name: payload.name,
        prerelease: payload.prerelease,
        tag_name: payload.tag,
        target_commitish: payload.targetCommitish,
      },
    })
    return normalizeRelease(response?.data ?? {})
  }

  async updateRelease({
    repository,
    release,
    payload,
  }: UpdateReleaseRequest): Promise<Release> {
    const response = await this.client.requestJson<RestRelease>({
      repository,
      path: `${repoPath(repository)}/releases/${encoded(release.id)}`,
      method: 'PATCH',
      body: {
        body: payload.body,
        draft: payload.draft,
        name: payload.name || release.name || undefined,
        prerelease: payload.prerelease,
        tag_name: payload.tag || release.tagName,
        target_commitish: payload.targetCommitish,
      },
    })
    return normalizeRelease(response?.data ?? {})
  }

  async uploadReleaseAssets(params: UploadReleaseAssetsRequest): Promise<void> {
    await uploadRestReleaseAssets(this.client, params)
  }
}

export class GiteaAdapter extends GiteaRestAdapter {
  constructor(options: RestAdapterOptions) {
    super({ ...options, preserveQualifiedRefs: false })
  }
}

export class ForgejoAdapter extends GiteaRestAdapter {
  constructor(options: RestAdapterOptions) {
    super({ ...options, preserveQualifiedRefs: true })
  }
}

export { defaultRestAdapterLimits } from './client.ts'
export type { RestAdapterLimits, RestAdapterOptions } from './types.ts'
