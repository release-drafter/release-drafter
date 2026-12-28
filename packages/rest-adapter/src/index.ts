import {
  type ChangeSet,
  type Commit,
  commitAuthorKey,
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
  type PullRequestReader,
  type PullRequestValidationData,
  type Release,
  type Repository,
  type ResolveCommitishRequest,
  stripBranchRefPrefix,
  stripTagRefPrefix,
  type UpdateReleaseRequest,
  type UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import { mapConcurrent, RestClient } from './client.ts'
import {
  commitTimestamp,
  normalizeCommit,
  normalizeIssue,
  normalizePullRequest,
  normalizeRelease,
  pullRequestKey,
  repositoryKey,
} from './normalize.ts'
import { uploadRestReleaseAssets } from './release-assets.ts'
import type {
  PullRequestEntry,
  RestAdapterOptions,
  RestCommit,
  RestForgeProfile,
  RestIssue,
  RestPullRequest,
  RestRelease,
  RestRepository,
  RestRepositoryContents,
} from './types.ts'
export const REST_ADAPTER_PACKAGE_NAME =
  '@release-drafter/rest-adapter' as const

export interface GitHubCompatibleRestAdapterRuntime
  extends ForgeAdapter, PullRequestReader {
  getDefaultBranch(repository: Repository): Promise<string>
  getRepositoryConfig(options: {
    repository: Repository
    path: string
    ref?: string
  }): Promise<string>
  uploadReleaseAssets(params: UploadReleaseAssetsRequest): Promise<void>
}

export class GitHubCompatibleRestAdapter implements GitHubCompatibleRestAdapterRuntime {
  readonly capabilities: RestForgeProfile['capabilities']
  private readonly client: RestClient

  constructor(
    private readonly profile: RestForgeProfile,
    options: RestAdapterOptions,
  ) {
    this.capabilities = profile.capabilities
    this.client = new RestClient(profile, options)
  }

  async findChanges(params: FindChangesRequest): Promise<ChangeSet> {
    const budget = this.client.newBudget()
    const comparisonResponse = await this.client.requestJson<
      Record<string, unknown>
    >({
      repository: params.repository,
      path: this.profile.endpoints.compare(
        params.repository,
        `${params.comparison.baseRef}...${params.comparison.headRef}`,
      ),
      budget,
      maxBytes: this.client.limits.maxComparisonBytes,
    })
    const comparison = comparisonResponse?.data
    const commitsValue = comparison?.[this.profile.response.comparison.commits]
    const totalValue =
      comparison?.[this.profile.response.comparison.totalCommits]
    if (
      !Array.isArray(commitsValue) ||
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
    if (commitsValue.length !== totalValue) {
      throw new Error(
        `Comparison was incomplete or truncated: expected ${totalValue} commits but received ${commitsValue.length}`,
      )
    }
    const rawCommits = commitsValue as RestCommit[]
    const baseCommitDate = commitTimestamp(
      comparison?.base_commit as RestCommit | undefined,
    )
    const commits = rawCommits.map(normalizeCommit).sort(compareCommitsStably)
    if (commits.length === 0) {
      if (!params.includeIssues) {
        return {
          commits: [],
          pullRequests: [],
          newContributorLogins: new Set(),
        }
      }
      const issues = await this.findClosedIssues(params, budget, baseCommitDate)
      return {
        commits: [],
        pullRequests: [],
        issues,
        newContributorLogins: new Set(),
        newCommitContributors: [],
      }
    }

    const needsIssueRequest =
      Boolean(params.includeIssues) &&
      !isEmptyTimestampWindow({
        since: params.since ?? baseCommitDate,
        until: params.until,
      })
    budget.ensureAvailable(
      commits.length +
        (params.includeChangedFiles ? 1 : 0) +
        (needsIssueRequest ? 1 : 0),
    )
    const associated = await mapConcurrent(
      commits,
      this.client.limits.concurrency,
      async (commit) => {
        const response = await this.client.requestJson<RestPullRequest>({
          repository: params.repository,
          path: this.profile.endpoints.commitPull(
            params.repository,
            commit.oid,
          ),
          budget,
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
            path: this.profile.endpoints.pullFiles(
              params.repository,
              entry.normalized.number,
            ),
            budget,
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
      ? await this.findNewContributors(params, entries, budget)
      : new Set<string>()
    const newCommitContributors =
      params.includeCommits && params.includeNewContributors
        ? await this.findNewCommitContributors(params, commits, budget)
        : []
    const issues = params.includeIssues
      ? await this.findClosedIssues(params, budget, baseCommitDate)
      : undefined

    return {
      commits,
      pullRequests,
      ...(params.includeIssues ? { issues: issues ?? [] } : {}),
      newContributorLogins,
      newCommitContributors,
    }
  }

  private async resolveBaseTimestamp(
    repository: Repository,
    baseRef: string,
    budget: ReturnType<RestClient['newBudget']>,
  ): Promise<string | undefined> {
    try {
      const normalizedRef = stripBranchRefPrefix(stripTagRefPrefix(baseRef))
      const response = await this.client.requestJson<RestCommit>({
        repository,
        path: this.profile.endpoints.gitCommit(repository, normalizedRef),
        budget,
      })
      return commitTimestamp(response?.data)
    } catch (error) {
      this.client.logger.debug(
        `Could not resolve baseline commit timestamp for ${baseRef}: ${formatErrorMessage(error)}`,
      )
      return undefined
    }
  }

  private async findClosedIssues(
    params: FindChangesRequest,
    budget: ReturnType<RestClient['newBudget']>,
    baseCommitDate: string | undefined,
  ): Promise<Issue[]> {
    const since =
      params.since ??
      baseCommitDate ??
      (await this.resolveBaseTimestamp(
        params.repository,
        params.comparison.baseRef,
        budget,
      ))
    if (!since) {
      this.client.logger.warning(
        `Skipping closed issues because no baseline timestamp could be determined for ${params.comparison.baseRef}.`,
      )
      return []
    }
    const window = { since, until: params.until }
    if (isEmptyTimestampWindow(window)) return []
    const rawIssues = await this.client.paginate<RestIssue>({
      repository: params.repository,
      path: this.profile.endpoints.issues(params.repository),
      budget,
      query: {
        state: 'closed',
        type: 'issues',
        since,
      },
    })
    const issuesByNumber = new Map<number, Issue>()
    for (const issue of rawIssues) {
      if (issue.pull_request != null) continue
      if (issue.state && issue.state !== 'closed') continue
      if (!isTimestampInWindow(issue.closed_at, window)) continue
      const normalized = normalizeIssue(
        params.repository,
        issue,
        params.issueFields,
      )
      if (!issuesByNumber.has(normalized.number)) {
        issuesByNumber.set(normalized.number, normalized)
      }
    }
    return [...issuesByNumber.values()].sort(compareIssuesStably)
  }

  private async hasPriorMergedPullRequest(params: {
    repository: Repository
    login: string
    budget: ReturnType<RestClient['newBudget']>
    isPriorMerged: (pullRequest: RestPullRequest | null) => boolean
  }): Promise<boolean> {
    const list = this.profile.response.pullRequestList
    let foundPrior = false
    await this.client.paginate<RestPullRequest | null>({
      repository: params.repository,
      path: this.profile.endpoints.pulls(params.repository),
      budget: params.budget,
      query: {
        [list.authorParameter]: params.login,
        [list.stateParameter]: list.closedState,
        [list.sortParameter]: list.oldestSort,
      },
      shouldStop: (pageItems) => {
        if (pageItems.some(params.isPriorMerged)) {
          foundPrior = true
          return true
        }
        return false
      },
    })
    return foundPrior
  }

  private async findNewCommitContributors(
    params: FindChangesRequest,
    commits: Commit[],
    budget: ReturnType<RestClient['newBudget']>,
  ) {
    const candidates = new Map<
      string,
      { author: NonNullable<Commit['author']>; committedAt?: string }
    >()
    for (const commit of commits) {
      if (commit.associationStatus !== 'unassociated' || !commit.author)
        continue
      const key = commitAuthorKey(commit.author)
      if (!key) continue
      const previous = candidates.get(key)
      if (
        !previous ||
        (commit.committedAt ?? '') < (previous.committedAt ?? '')
      ) {
        candidates.set(key, {
          author: commit.author,
          committedAt: commit.committedAt,
        })
      }
    }
    if (candidates.size === 0) return []

    try {
      const remaining = new Set(candidates.keys())
      await this.client.paginate<RestCommit>({
        repository: params.repository,
        path: this.profile.endpoints.commits(params.repository),
        budget,
        query: {
          sha: params.comparison.baseRef,
          stat: false,
          verification: false,
          files: false,
        },
        shouldStop: (pageItems) => {
          for (const commit of pageItems) {
            try {
              const key = commitAuthorKey(normalizeCommit(commit).author)
              if (key) remaining.delete(key)
            } catch {
              // Ignore malformed historical commits when checking prior authorship.
            }
          }
          return remaining.size === 0
        },
      })
      if (remaining.size === 0) return []
      const commitFirst = [...candidates].filter(([key]) => remaining.has(key))
      const verified = await mapConcurrent(
        commitFirst,
        this.client.limits.concurrency,
        async ([key, candidate]) => {
          const login = candidate.author.login
          if (!login) return key
          const priorMerged = await this.hasPriorMergedPullRequest({
            repository: params.repository,
            login,
            budget,
            isPriorMerged: (pullRequest) =>
              Boolean(
                pullRequest?.merged_at &&
                pullRequest.merged_at < (candidate.committedAt ?? ''),
              ),
          })
          return priorMerged ? '' : key
        },
      )
      return verified.flatMap((key) => {
        const author = candidates.get(key)?.author
        return key && author ? [author] : []
      })
    } catch (error) {
      this.client.logger.warning(
        `Could not prove whether direct commit authors are new contributors within the bounded commit history. They will not be labeled new. ${formatErrorMessage(error)}`,
      )
      return []
    }
  }

  private async findNewContributors(
    params: FindChangesRequest,
    entries: PullRequestEntry[],
    budget: ReturnType<RestClient['newBudget']>,
  ) {
    const earliestByLogin = new Map<string, PullRequestEntry>()
    for (const entry of entries) {
      const login = entry.normalized.author?.login
      if (!login || !entry.normalized.mergedAt) continue
      const previous = earliestByLogin.get(login)
      if (
        !previous ||
        (entry.normalized.mergedAt ?? '') < (previous.normalized.mergedAt ?? '')
      ) {
        earliestByLogin.set(login, entry)
      }
    }
    const currentKeys = new Set(entries.map((entry) => entry.key))
    const results = await mapConcurrent(
      [...earliestByLogin],
      this.client.limits.concurrency,
      async ([login, earliest]) => {
        try {
          const priorMerged = await this.hasPriorMergedPullRequest({
            repository: params.repository,
            login,
            budget,
            isPriorMerged: (pullRequest) => {
              if (!pullRequest?.merged_at || !pullRequest.number) return false
              return (
                pullRequest.merged_at < (earliest.normalized.mergedAt ?? '') &&
                !currentKeys.has(
                  pullRequestKey(params.repository, pullRequest.number),
                )
              )
            },
          })
          return priorMerged ? undefined : login
        } catch (error) {
          this.client.logger.warning(
            `Could not prove whether ${login} is a new contributor within the bounded pull-request history. The contributor will not be labeled new. ${formatErrorMessage(error)}`,
          )
          return undefined
        }
      },
    )
    return new Set(results.flatMap((login) => (login ? [login] : [])))
  }

  async listReleases({ repository }: ListReleasesRequest): Promise<Release[]> {
    const releases = await this.client.paginate<RestRelease>({
      repository,
      path: this.profile.endpoints.releases(repository),
      budget: this.client.newBudget(),
    })
    return releases.map(normalizeRelease)
  }

  async getPullRequest({
    repository,
    number,
  }: GetPullRequestRequest): Promise<PullRequestValidationData> {
    const response = await this.client.requestJson<RestPullRequest>({
      repository,
      path: this.profile.endpoints.pull(repository, number),
      budget: this.client.newBudget(),
    })
    const pullRequest = response?.data
    const title = pullRequest?.title?.trim()
    const baseRefName = pullRequest?.base?.ref?.trim()
    if (pullRequest?.number !== number)
      throw new Error(`Pull request #${number} returned a different number`)
    if (!title)
      throw new Error(`Pull request #${number} returned a blank title`)
    if (!baseRefName)
      throw new Error(`Pull request #${number} returned a blank base branch`)

    return {
      number,
      title,
      baseRefName,
      labels: extractLabelNames(pullRequest.labels),
    }
  }

  async getDefaultBranch(repository: Repository): Promise<string> {
    const response = await this.client.requestJson<RestRepository>({
      repository,
      path: this.profile.endpoints.repository(repository),
      budget: this.client.newBudget(),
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
    const response = await this.client.requestJson<RestRepositoryContents>({
      repository,
      path: this.profile.endpoints.contents(repository, path),
      budget: this.client.newBudget(),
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
      return this.profile.qualifiedRefMode === 'preserve'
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
          path: this.profile.endpoints.pull(repository, Number(pullMatch[1])),
          budget: this.client.newBudget(),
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
    if (this.profile.qualifiedRefMode === 'preserve') return commitish
    try {
      return await this.resolveTag(
        repository,
        commitish,
        this.client.newBudget(),
      )
    } catch {
      this.client.logger.warning(
        `${commitish} could not be resolved to a commit SHA, falling back to default branch`,
      )
      return ''
    }
  }

  private async resolveTag(
    repository: Repository,
    ref: string,
    budget: ReturnType<RestClient['newBudget']>,
  ) {
    const response = await this.client.requestJson<RestCommit>({
      repository,
      path: this.profile.endpoints.gitCommit(
        repository,
        stripTagRefPrefix(ref),
      ),
      budget,
    })
    if (!response?.data.sha)
      throw new Error(`${ref} did not resolve to a commit`)
    return response.data.sha
  }

  async createRelease({
    repository,
    payload,
  }: CreateReleaseRequest): Promise<Release> {
    const response = await this.client.requestJson<RestRelease>({
      repository,
      path: this.profile.endpoints.releases(repository),
      budget: this.client.newBudget(),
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
      path: this.profile.endpoints.release(repository, release.id),
      budget: this.client.newBudget(),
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
    await uploadRestReleaseAssets(this.client, this.profile, params)
  }
}

/** Creates a bounded REST adapter from an explicit forge protocol profile. */
export const createGitHubCompatibleRestAdapter = (
  profile: RestForgeProfile,
  options: RestAdapterOptions,
): GitHubCompatibleRestAdapterRuntime =>
  new GitHubCompatibleRestAdapter(profile, options)

export { defaultRestAdapterLimits } from './client.ts'
export {
  createGiteaCompatibleRestProfile,
  createRestEndpoints,
} from './profile.ts'
export type {
  RestAdapterLimits,
  RestAdapterOptions,
  RestForgeProfile,
} from './types.ts'
