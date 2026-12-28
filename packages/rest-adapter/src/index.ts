import { openAsBlob } from 'node:fs'
import {
  assertUniqueUploadAssetNames,
  type ChangeSet,
  type Commit,
  commitAuthorKey,
  compareCommitsStably,
  compareIssuesStably,
  comparePullRequestsStably,
  type CreateReleaseRequest,
  decodeBase64Content,
  DEFAULT_UPLOAD_RETRIES,
  DEFAULT_UPLOAD_RETRY_BASE_MS,
  extractLabelNames,
  type FindChangesRequest,
  type ForgeAdapter,
  formatErrorMessage,
  type GetPullRequestRequest,
  getReadableFileSize,
  type Issue,
  isEmptyTimestampWindow,
  isTimestampInWindow,
  type ListReleasesRequest,
  normalizeDelayMs,
  normalizeRetries,
  type PullRequest,
  type PullRequestReader,
  type PullRequestValidationData,
  type Release,
  type Repository,
  type ResolveCommitishRequest,
  retryAssetOperation,
  runConcurrentAssetUploads,
  stripBranchRefPrefix,
  type UpdateReleaseRequest,
  type UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import { mapConcurrent, RestClient, RestHttpError } from './client.ts'
import type {
  PullRequestEntry,
  RestAdapterOptions,
  RestCommit,
  RestForgeProfile,
  RestIssue,
  RestPullRequest,
  RestRelease,
  RestReleaseAsset,
  RestRepository,
  RestRepositoryContents,
  RestUser,
} from './types.ts'
export const REST_ADAPTER_PACKAGE_NAME =
  '@release-drafter/rest-adapter' as const

const encoded = (value: string | number) => encodeURIComponent(String(value))
const repositoryKey = (repository: Repository) =>
  `${repository.owner}/${repository.name}`
const pullRequestKey = (repository: Repository, number: number) =>
  `${repositoryKey(repository)}#${number}`

const loginOf = (user: RestUser | null | undefined) =>
  user?.login?.trim() || user?.username?.trim() || undefined

const normalizeCommit = (commit: RestCommit): Commit => {
  if (!commit.sha)
    throw new Error('Comparison contained a commit without a SHA')
  const login = loginOf(commit.author)
  const name = commit.commit?.author?.name ?? undefined
  const email = commit.commit?.author?.email ?? undefined
  const committedAt = commit.commit?.committer?.date ?? commit.created
  return {
    id: commit.sha,
    oid: commit.sha,
    ...(commit.html_url ? { url: commit.html_url } : {}),
    ...(commit.commit?.author?.date
      ? { authoredAt: commit.commit.author.date }
      : {}),
    ...(committedAt ? { committedAt } : {}),
    ...(commit.commit?.message ? { message: commit.commit.message } : {}),
    ...(Array.isArray(commit.parents)
      ? { parentCount: commit.parents.length }
      : {}),
    ...(login || name || email
      ? {
          author: {
            ...(name ? { name } : {}),
            ...(login ? { login } : {}),
            ...(email ? { email } : {}),
            ...(commit.author?.avatar_url
              ? { avatarUrl: commit.author.avatar_url }
              : {}),
            ...(commit.author?.html_url ? { url: commit.author.html_url } : {}),
            ...(commit.author?.type ? { type: commit.author.type } : {}),
          },
        }
      : {}),
    associationStatus: 'unresolved',
  }
}

const normalizePullRequest = (
  repository: Repository,
  pullRequest: RestPullRequest,
  selection: FindChangesRequest['pullRequestFields'],
): PullRequestEntry => {
  if (
    !Number.isSafeInteger(pullRequest.number) ||
    (pullRequest.number ?? 0) <= 0
  ) {
    throw new Error('Associated pull request did not contain a valid number')
  }
  const number = pullRequest.number as number
  if (!pullRequest.title) {
    throw new Error(
      `Associated pull request #${number} did not contain a title`,
    )
  }
  const login = loginOf(pullRequest.user)
  const baseRepository =
    pullRequest.base?.repo?.full_name ?? repositoryKey(repository)
  const headRepository = pullRequest.head?.repo?.full_name
  const normalized: PullRequest = {
    number,
    title: pullRequest.title,
    baseRepository,
    isCrossRepository:
      headRepository !== undefined && headRepository !== baseRepository,
    mergedAt: pullRequest.merged_at ?? null,
    mergeCommitOid: pullRequest.merge_commit_sha ?? null,
    labels: extractLabelNames(pullRequest.labels),
    ...(login
      ? {
          author: {
            login,
            ...(pullRequest.user?.html_url
              ? { url: pullRequest.user.html_url }
              : {}),
            ...(pullRequest.user?.type ? { type: pullRequest.user.type } : {}),
          },
        }
      : {}),
    ...(selection.body ? { body: pullRequest.body ?? null } : {}),
    ...(selection.url && pullRequest.html_url
      ? { url: pullRequest.html_url }
      : {}),
    ...(selection.baseRefName && pullRequest.base?.ref
      ? { baseRefName: pullRequest.base.ref }
      : {}),
    ...(selection.headRefName && pullRequest.head?.ref
      ? { headRefName: pullRequest.head.ref }
      : {}),
  }
  return {
    raw: pullRequest,
    normalized,
    key: `${baseRepository}#${number}`,
  }
}

const normalizeIssue = (
  repository: Repository,
  issue: RestIssue,
  selection: FindChangesRequest['issueFields'],
): Issue => {
  if (!Number.isSafeInteger(issue.number) || (issue.number ?? 0) <= 0) {
    throw new Error('Closed issue did not contain a valid number')
  }
  const number = issue.number as number
  if (!issue.title) {
    throw new Error(`Closed issue #${number} did not contain a title`)
  }
  const login = loginOf(issue.user)
  const includeBody = selection?.body ?? true
  const includeUrl = selection?.url ?? true
  return {
    number,
    title: issue.title,
    repository: repositoryKey(repository),
    createdAt: issue.created_at ?? null,
    closedAt: issue.closed_at ?? null,
    labels: extractLabelNames(issue.labels),
    ...(login
      ? {
          author: {
            login,
            ...(issue.user?.html_url ? { url: issue.user.html_url } : {}),
            ...(issue.user?.type ? { type: issue.user.type } : {}),
          },
        }
      : {}),
    ...(includeBody ? { body: issue.body ?? null } : {}),
    ...(includeUrl && issue.html_url ? { url: issue.html_url } : {}),
  }
}

const normalizeRelease = (release: RestRelease): Release => {
  if (release.id === undefined || !release.tag_name) {
    throw new Error('Release response omitted its id or tag name')
  }
  return {
    id: release.id,
    tagName: release.tag_name,
    ...(release.name !== undefined ? { name: release.name } : {}),
    ...(release.body !== undefined ? { body: release.body } : {}),
    ...(release.target_commitish
      ? { targetCommitish: release.target_commitish }
      : {}),
    ...(release.created_at ? { createdAt: release.created_at } : {}),
    ...(release.published_at ? { publishedAt: release.published_at } : {}),
    ...(release.draft !== undefined ? { draft: release.draft } : {}),
    ...(release.prerelease !== undefined
      ? { prerelease: release.prerelease }
      : {}),
    ...(release.html_url || release.url
      ? { url: release.html_url ?? release.url ?? undefined }
      : {}),
    ...(release.upload_url ? { uploadUrl: release.upload_url } : {}),
  }
}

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
    const baseCommit = comparison?.base_commit as RestCommit | undefined
    const baseCommitDate =
      baseCommit?.commit?.committer?.date ??
      baseCommit?.commit?.author?.date ??
      baseCommit?.created ??
      undefined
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
      const normalizedRef = stripBranchRefPrefix(
        baseRef.replace(/^refs\/tags\//, ''),
      )
      const response = await this.client.requestJson<RestCommit>({
        repository,
        path: this.profile.endpoints.gitCommit(repository, normalizedRef),
        budget,
      })
      return (
        response?.data.commit?.committer?.date ??
        response?.data.commit?.author?.date ??
        response?.data.created ??
        undefined
      )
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
        ...(since ? { since } : {}),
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
        ref.replace(/^refs\/tags\//, ''),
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

  private async listReleaseAssets(params: {
    repository: Repository
    releaseId: string | number
    budget: ReturnType<RestClient['newBudget']>
    allowTotalChange?: boolean
    signal?: AbortSignal
  }): Promise<Array<{ id: string | number; name: string }>> {
    const seenIds = new Set<string>()
    const rawAssets = await this.client.paginate<RestReleaseAsset>({
      repository: params.repository,
      path: this.profile.endpoints.releaseAssets(
        params.repository,
        params.releaseId,
      ),
      budget: params.budget,
      allowTotalChange: params.allowTotalChange,
      signal: params.signal,
      shouldStop: (pageItems, _allItems, pageInfo) => {
        if (pageInfo.totalHeader?.trim()) return false
        if (
          pageInfo.page === 1 &&
          pageItems.length > this.client.limits.pageSize
        ) {
          return true
        }
        if (pageItems.length === 0) return true
        let addedAny = false
        for (const asset of pageItems) {
          if (asset.id === undefined) continue
          const idKey = String(asset.id)
          if (!seenIds.has(idKey)) {
            seenIds.add(idKey)
            addedAny = true
          }
        }
        return !addedAny
      },
    })
    const deduped = new Map<string, { id: string | number; name: string }>()
    for (const asset of rawAssets) {
      if (asset.id === undefined || !asset.name) continue
      const idKey = String(asset.id)
      if (!deduped.has(idKey)) {
        deduped.set(idKey, { id: asset.id, name: asset.name })
      }
    }
    return [...deduped.values()]
  }

  private async deleteReleaseAssetIgnoring404(params: {
    repository: Repository
    releaseId: string | number
    assetId: string | number
    budget: ReturnType<RestClient['newBudget']>
    signal?: AbortSignal
  }): Promise<void> {
    await this.client.requestJson({
      repository: params.repository,
      path: this.profile.endpoints.releaseAsset(
        params.repository,
        params.releaseId,
        params.assetId,
      ),
      budget: params.budget,
      method: 'DELETE',
      notFound: 'return-undefined',
      signal: params.signal,
    })
  }

  private async deleteReleaseAssetsByName(params: {
    repository: Repository
    releaseId: string | number
    name: string
    budget: ReturnType<RestClient['newBudget']>
    allowTotalChange?: boolean
    signal?: AbortSignal
  }): Promise<void> {
    const targetName = params.name.toLowerCase()
    const assets = await this.listReleaseAssets({
      repository: params.repository,
      releaseId: params.releaseId,
      budget: params.budget,
      allowTotalChange: params.allowTotalChange,
      signal: params.signal,
    })
    for (const asset of assets) {
      if (params.signal?.aborted) return
      if (asset.name.toLowerCase() === targetName) {
        await this.deleteReleaseAssetIgnoring404({
          repository: params.repository,
          releaseId: params.releaseId,
          assetId: asset.id,
          budget: params.budget,
          signal: params.signal,
        })
      }
    }
  }

  async uploadReleaseAssets(params: UploadReleaseAssetsRequest): Promise<void> {
    const {
      assets,
      release,
      repository,
      isNewRelease = false,
      concurrency = this.client.limits.concurrency,
      signal,
    } = params
    const maxRetries = normalizeRetries(
      params.maxRetries,
      DEFAULT_UPLOAD_RETRIES,
    )
    const retryBaseDelayMs = normalizeDelayMs(
      params.retryBaseDelayMs,
      DEFAULT_UPLOAD_RETRY_BASE_MS,
    )
    const entries = [...assets]
    if (entries.length === 0) return
    assertUniqueUploadAssetNames(entries, (name) => name)

    const budget = this.client.newBudget(
      this.client.limits.maxRequestsPerOperation + (entries.length - 1) * 10,
    )
    const existingAssetIds = new Map<string, Array<string | number>>()
    if (!isNewRelease) {
      const existingAssets = await this.listReleaseAssets({
        repository,
        releaseId: release.id,
        budget,
        signal,
      })
      for (const asset of existingAssets) {
        const key = asset.name.toLowerCase()
        const ids = existingAssetIds.get(key)
        if (ids) {
          ids.push(asset.id)
        } else {
          existingAssetIds.set(key, [asset.id])
        }
      }
    }

    await runConcurrentAssetUploads({
      items: entries,
      concurrency,
      signal,
      worker: async ([name, file], _index, context) => {
        await getReadableFileSize(file)
        if (context.isFailed()) return
        const matchingIds = existingAssetIds.get(name.toLowerCase()) ?? []
        if (matchingIds.length > 0) {
          this.client.logger.info(`Replacing release asset ${name}...`)
          for (const assetId of matchingIds) {
            if (context.isFailed()) return
            await this.deleteReleaseAssetIgnoring404({
              repository,
              releaseId: release.id,
              assetId,
              budget,
              signal: context.signal,
            })
          }
        }
        if (context.isFailed()) return
        this.client.logger.info(`Uploading ${file} as release asset ${name}...`)
        await retryAssetOperation({
          description: `Uploading release asset ${name}`,
          maxRetries,
          retryBaseDelayMs,
          signal: context.signal,
          logger: this.client.logger,
          getRetryInfo: (error) =>
            error instanceof RestHttpError
              ? { status: error.status, headers: error.headers }
              : undefined,
          operation: async () => {
            const blob = await openAsBlob(file, {
              type: 'application/octet-stream',
            })
            const formData = new FormData()
            formData.append('attachment', blob, name)
            const response = await this.client.uploadFormData<RestReleaseAsset>(
              {
                repository,
                path: this.profile.endpoints.releaseAssets(
                  repository,
                  release.id,
                ),
                budget,
                query: { name },
                formData,
                signal,
              },
            )
            if (response.status !== 201) {
              throw new Error(
                `Unexpected status ${response.status} while uploading release asset "${name}".`,
              )
            }
          },
          onRetry: async () => {
            await getReadableFileSize(file)
            if (context.signal.aborted) return
            await this.deleteReleaseAssetsByName({
              repository,
              releaseId: release.id,
              name,
              budget,
              allowTotalChange: true,
              signal: context.signal,
            })
          },
        })
      },
    })
  }
}

/** Creates a bounded REST adapter from an explicit forge protocol profile. */
export const createGitHubCompatibleRestAdapter = (
  profile: RestForgeProfile,
  options: RestAdapterOptions,
): GitHubCompatibleRestAdapterRuntime =>
  new GitHubCompatibleRestAdapter(profile, options)

export const createRestEndpoints = () => {
  const repoPath = (repository: Repository) =>
    `/repos/${encoded(repository.owner)}/${encoded(repository.name)}`
  return {
    repository: (repository: Repository) => repoPath(repository),
    contents: (repository: Repository, path: string) =>
      `${repoPath(repository)}/contents/${path
        .split('/')
        .map(encoded)
        .join('/')}`,
    compare: (repository: Repository, baseHead: string) =>
      `${repoPath(repository)}/compare/${encoded(baseHead)}`,
    commits: (repository: Repository) => `${repoPath(repository)}/commits`,
    commitPull: (repository: Repository, sha: string) =>
      `${repoPath(repository)}/commits/${encoded(sha)}/pull`,
    pullFiles: (repository: Repository, number: number) =>
      `${repoPath(repository)}/pulls/${encoded(number)}/files`,
    pulls: (repository: Repository) => `${repoPath(repository)}/pulls`,
    issues: (repository: Repository) => `${repoPath(repository)}/issues`,
    gitCommit: (repository: Repository, ref: string) =>
      `${repoPath(repository)}/git/commits/${encoded(ref)}`,
    pull: (repository: Repository, number: number) =>
      `${repoPath(repository)}/pulls/${encoded(number)}`,
    releases: (repository: Repository) => `${repoPath(repository)}/releases`,
    release: (repository: Repository, id: string | number) =>
      `${repoPath(repository)}/releases/${encoded(id)}`,
    releaseAssets: (repository: Repository, releaseId: string | number) =>
      `${repoPath(repository)}/releases/${encoded(releaseId)}/assets`,
    releaseAsset: (
      repository: Repository,
      releaseId: string | number,
      assetId: string | number,
    ) =>
      `${repoPath(repository)}/releases/${encoded(releaseId)}/assets/${encoded(assetId)}`,
  } satisfies RestForgeProfile['endpoints']
}

/** Creates the shared REST profile with forge-specific qualified-ref behavior. */
export const createGiteaCompatibleRestProfile = (
  qualifiedRefMode: RestForgeProfile['qualifiedRefMode'],
) =>
  ({
    capabilities: {
      draftReleases: true,
      releaseAssets: true,
      releaseDiscussions: false,
      linkedIssues: false,
      issues: true,
    },
    qualifiedRefMode,
    apiPath: '/api/v1',
    authHeader: (token: string) => `token ${token}`,
    endpoints: createRestEndpoints(),
    response: {
      comparison: { commits: 'commits', totalCommits: 'total_commits' },
      pagination: {
        pageParameter: 'page',
        limitParameter: 'limit',
        totalCountHeader: 'x-total-count',
      },
      pullRequestList: {
        authorParameter: 'poster',
        stateParameter: 'state',
        closedState: 'closed',
        sortParameter: 'sort',
        oldestSort: 'oldest',
      },
    },
  }) as const satisfies RestForgeProfile

export { defaultRestAdapterLimits } from './client.ts'
export type {
  RestAdapterLimits,
  RestAdapterOptions,
  RestForgeProfile,
} from './types.ts'
