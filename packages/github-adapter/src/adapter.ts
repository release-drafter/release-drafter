import type {
  ChangeSet,
  CreateReleaseRequest,
  FindChangesRequest,
  ForgeAdapter,
  GetReleaseByTagRequest,
  Issue,
  Logger,
  PullRequestReader,
  PullRequestValidationData,
  Release,
  ReleasePayload,
  Repository,
  ResolveCommitishRequest,
  UpdateReleaseRequest,
  UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import {
  compareIssuesStably,
  extractLabelNames,
  formatErrorMessage,
  isEmptyTimestampWindow,
  isTimestampInWindow,
  mapConcurrent,
  noopLogger,
  stripBranchRefPrefix,
} from '@release-drafter/core'
import { findGitHubPullRequestChangedFiles } from './pull-request-files.ts'
import {
  extractNormalizedIssues,
  findGitHubPullRequestLinkedIssues,
  type PullRequestLinkedIssuesConnection,
  recoverPartialLinkedIssuesData,
} from './pull-request-linked-issues.ts'
import {
  discoverGitHubPullRequestStacks,
  pullRequestKey,
} from './pull-request-stacks.ts'
import { uploadGitHubReleaseAssets } from './release-assets.ts'
import { fetchGitHubRepositoryConfig } from './repository-config.ts'
import {
  FindClosedIssuesDocument,
  FindRecentMergedPullRequestsDocument,
  HydrateComparisonCommitsByIdsDocument,
  HydrateComparisonCommitsDocument,
  PollCommitAssociationsDocument,
  ResolveCommitishDocument,
  ResolvePullRequestCommitishDocument,
} from './types/github.graphql.generated.ts'
import type {
  GitHubAdapterOptions,
  GraphCommit,
  GraphIssue,
  GraphPullRequest,
  RepositoryConfigRequest,
} from './types/github.ts'
import {
  normalizeCommit,
  normalizeIssue,
  normalizePullRequest,
  normalizeRelease,
} from './utils/normalize.ts'
import {
  createGitHubGraphql,
  createGitHubOctokit,
  deriveEndpoints,
  type GitHubOctokit,
} from './utils/octokit.ts'
import { sleep } from './utils/sleep.ts'

const RELEASE_COUNT_LIMIT = 1000
const RECENT_PULL_REQUEST_LOOKBACK = 5
const DEFAULT_CONCURRENCY = 5
const COMMIT_HYDRATION_BATCH_SIZE = 50
const GRAPHQL_NODE_LIMIT_BUDGET = 450_000
const CHANGED_FILES_BATCH_SIZE = 20
const LINKED_ISSUES_PAGE_SIZE = 100
const LINKED_ISSUE_LABELS_LIMIT = 100
const LINKED_ISSUES_BATCH_SIZE = Math.min(
  20,
  Math.max(
    1,
    Math.floor(
      GRAPHQL_NODE_LIMIT_BUDGET /
        (1 + LINKED_ISSUES_PAGE_SIZE * (1 + LINKED_ISSUE_LABELS_LIMIT)),
    ),
  ),
)
const CONTRIBUTOR_SEARCH_BATCH_SIZE = 20
const CLOSED_ISSUES_PAGE_SIZE = Math.min(
  100,
  Math.max(1, Math.floor(GRAPHQL_NODE_LIMIT_BUDGET / 101)),
)
const CLOSED_ISSUES_MAX_PAGES = 20

const clampPullRequestLimit = (pullRequestLimit: number) =>
  Math.min(Math.max(1, pullRequestLimit), 100)

const maxCommitBatchSizeByNodeLimit = (pullRequestLimit: number) =>
  Math.max(
    1,
    Math.floor(GRAPHQL_NODE_LIMIT_BUDGET / (101 + pullRequestLimit * 101)),
  )

const ASSOCIATION_INITIAL_QUIET_PERIOD_MS = 15_000
const ASSOCIATION_POLL_INTERVAL_MS = 5_000
const ASSOCIATION_POLL_TIMEOUT_MS = 60_000
const ASSOCIATION_SETTLING_DELAY_MS = 2_500
const ASSOCIATION_POLL_BATCH_SIZE = 50
// With an initial request at 15 seconds, nine attempts cover 15..55 seconds;
// the 60-second deadline also bounds the final request duration.
const ASSOCIATION_POLL_ATTEMPTS = Math.ceil(
  (ASSOCIATION_POLL_TIMEOUT_MS - ASSOCIATION_INITIAL_QUIET_PERIOD_MS) /
    ASSOCIATION_POLL_INTERVAL_MS,
)

const hasPullRequestAssociation = (commit: GraphCommit) =>
  (commit.associatedPullRequests?.totalCount ?? 0) > 0 ||
  (commit.associatedPullRequests?.nodes?.length ?? 0) > 0

type AssociationRefreshResult = {
  newlyAssociatedCount: number
  missingNodeIds: string[]
}

type ContradictoryCommitAssociation = {
  commit: GraphCommit
  expectedPullRequestKeys: ReadonlySet<string>
}

const pullRequestKeysForCommit = (commit: GraphCommit) =>
  new Set(
    (commit.associatedPullRequests?.nodes ?? []).flatMap((pullRequest) =>
      pullRequest ? [pullRequestKey(pullRequest)] : [],
    ),
  )

type PullRequestFilesConnection = {
  pageInfo: { hasNextPage: boolean; endCursor?: string | null }
  nodes?: Array<{ path?: string | null } | null> | null
}

const findErroredPullRequestNumbers = (
  error: unknown,
  numbers: readonly number[],
): number[] => {
  const errors =
    typeof error === 'object' && error !== null && 'errors' in error
      ? (error as { errors?: unknown }).errors
      : undefined
  if (!Array.isArray(errors)) return []
  const failed = new Set<number>()
  for (const entry of errors) {
    const path =
      typeof entry === 'object' && entry !== null && 'path' in entry
        ? (entry as { path?: unknown }).path
        : undefined
    if (!Array.isArray(path) || path[0] !== 'repository') continue
    const match = typeof path[1] === 'string' ? /^pr(\d+)$/.exec(path[1]) : null
    const number = match ? numbers[Number(match[1])] : undefined
    if (number !== undefined) failed.add(number)
  }
  return [...failed]
}

const recoverPartialCommitNodes = (
  error: unknown,
): Array<(GraphCommit & { __typename?: string }) | null> | undefined => {
  if (typeof error !== 'object' || error === null || !('errors' in error))
    return undefined
  const { errors, data } = error as {
    errors?: unknown
    data?: {
      nodes?: Array<(GraphCommit & { __typename?: string }) | null> | null
    } | null
  }
  if (!Array.isArray(errors) || errors.length === 0) return undefined
  const onlyNodeNotFound = errors.every((entry) => {
    if (typeof entry !== 'object' || entry === null) return false
    const { type, path } = entry as { type?: unknown; path?: unknown }
    return type === 'NOT_FOUND' && Array.isArray(path) && path[0] === 'nodes'
  })
  if (!onlyNodeNotFound) return undefined
  return data?.nodes ?? []
}

const wrapChangedFilesError = (numbers: readonly number[], cause: unknown) =>
  new Error(
    numbers.length === 1
      ? `Failed to list changed files for pull request #${numbers[0]}.`
      : `Failed to list changed files for pull requests ${numbers.map((number) => `#${number}`).join(', ')}.`,
    { cause },
  )

type BatchedLinkedIssuesData = {
  repository?: Record<
    string,
    {
      closingIssuesReferences?: PullRequestLinkedIssuesConnection | null
    } | null
  > | null
}

const isBatchedSkippedNodeError = (
  data: BatchedLinkedIssuesData,
  path: readonly unknown[],
) => {
  if (
    path[0] !== 'repository' ||
    typeof path[1] !== 'string' ||
    !/^pr\d+$/.test(path[1]) ||
    path[2] !== 'closingIssuesReferences' ||
    path[3] !== 'nodes' ||
    typeof path[4] !== 'number' ||
    !Number.isInteger(path[4]) ||
    path[4] < 0
  ) {
    return false
  }
  const nodes = data.repository?.[path[1]]?.closingIssuesReferences?.nodes
  return (
    Array.isArray(nodes) && path[4] < nodes.length && nodes[path[4]] == null
  )
}

const wrapLinkedIssuesError = (numbers: readonly number[], cause: unknown) =>
  new Error(
    numbers.length === 1
      ? `Failed to list linked issues for pull request #${numbers[0]}.`
      : `Failed to list linked issues for pull requests ${numbers.map((number) => `#${number}`).join(', ')}.`,
    { cause },
  )

const hasExpectedPullRequestAssociation = ({
  commit,
  expectedPullRequestKeys,
}: ContradictoryCommitAssociation) => {
  const associatedKeys = pullRequestKeysForCommit(commit)
  for (const key of expectedPullRequestKeys) {
    if (associatedKeys.has(key)) return true
  }
  return false
}

export class GitHubAdapter implements ForgeAdapter, PullRequestReader {
  readonly capabilities = {
    draftReleases: true,
    releaseAssets: true,
    releaseDiscussions: true,
    linkedIssues: true,
    issues: true,
  } as const
  readonly serverUrl: string
  readonly apiUrl: string
  readonly graphqlUrl: string
  readonly octokit: GitHubOctokit
  private readonly graphql: GitHubOctokit['graphql']
  private readonly logger: Logger
  private readonly changedFilesConcurrency: number
  private readonly contributorConcurrency: number
  private stackQuerySupported: boolean | undefined = undefined

  constructor(options: GitHubAdapterOptions) {
    if (!options.token?.trim())
      throw new Error('GitHub authentication token is required')
    const endpoints = deriveEndpoints(options)
    this.serverUrl = endpoints.serverUrl
    this.apiUrl = endpoints.apiUrl
    this.graphqlUrl = endpoints.graphqlUrl
    this.logger = options.logger ?? noopLogger
    this.changedFilesConcurrency =
      options.changedFilesConcurrency ?? DEFAULT_CONCURRENCY
    this.contributorConcurrency =
      options.contributorConcurrency ?? DEFAULT_CONCURRENCY
    for (const [name, value] of [
      ['changedFilesConcurrency', this.changedFilesConcurrency],
      ['contributorConcurrency', this.contributorConcurrency],
    ] as const) {
      if (!Number.isSafeInteger(value) || value <= 0) {
        throw new Error(`${name} must be a positive safe integer`)
      }
    }
    this.octokit = createGitHubOctokit(options)
    this.graphql = createGitHubGraphql(this.octokit, this.graphqlUrl)
  }

  async listReleases({
    repository,
  }: {
    repository: Repository
  }): Promise<Release[]> {
    // GraphQL Release omits target_commitish for filtering and upload_url for
    // the Action output contract.
    let releaseCount = 0
    const releases = await this.octokit.paginate(
      'GET /repos/{owner}/{repo}/releases',
      { owner: repository.owner, repo: repository.name, per_page: 100 },
      (response, done) => {
        const remaining = RELEASE_COUNT_LIMIT - releaseCount
        const page = response.data.slice(0, remaining)
        releaseCount += page.length
        if (releaseCount >= RELEASE_COUNT_LIMIT) done()
        return page
      },
    )
    return releases.map(normalizeRelease)
  }

  async getReleaseByTag({
    repository,
    tag,
  }: GetReleaseByTagRequest): Promise<Release | undefined> {
    try {
      const response = await this.octokit.request(
        'GET /repos/{owner}/{repo}/releases/tags/{tag}',
        {
          owner: repository.owner,
          repo: repository.name,
          tag,
        },
      )
      return normalizeRelease(response.data)
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'status' in error &&
        (error as { status?: unknown }).status === 404
      ) {
        return undefined
      }
      throw error
    }
  }

  async getDefaultBranch(repository: Repository): Promise<string> {
    const response = await this.octokit.request('GET /repos/{owner}/{repo}', {
      owner: repository.owner,
      repo: repository.name,
    })
    const branch = response.data.default_branch?.trim()
    if (!branch) throw new Error('GitHub returned a blank default branch')
    return branch
  }

  async findChanges(params: FindChangesRequest): Promise<ChangeSet> {
    const { repository, comparison } = params
    const comparisonCommits: Array<{ sha: string; nodeId?: string }> = []
    let baseCommitDate: string | undefined
    // GraphQL Ref.compare cannot resolve all comparisons that use arbitrary
    // SHAs, tags, or non-linear histories. REST returns the comparison commit
    // OIDs (and node IDs), and GraphQL loads the data for those commits.
    for await (const response of this.octokit.paginate.iterator(
      'GET /repos/{owner}/{repo}/compare/{basehead}',
      {
        owner: repository.owner,
        repo: repository.name,
        basehead: `${comparison.baseRef}...${comparison.headRef}`,
        per_page: 100,
      },
    )) {
      const data = response.data as unknown as {
        base_commit?: {
          commit?: {
            committer?: { date?: string | null } | null
            author?: { date?: string | null } | null
          } | null
        } | null
        commits: Array<{ sha: string; node_id?: string | null }>
      }
      baseCommitDate ??=
        data.base_commit?.commit?.committer?.date ??
        data.base_commit?.commit?.author?.date ??
        undefined
      for (const commit of data.commits) {
        const nodeId = commit.node_id?.trim()
        comparisonCommits.push({
          sha: commit.sha,
          ...(nodeId ? { nodeId } : {}),
        })
      }
    }
    const effectiveSince = params.since ?? baseCommitDate
    if (comparisonCommits.length === 0) {
      if (!params.includeIssues) {
        return {
          commits: [],
          pullRequests: [],
          newContributorLogins: new Set(),
        }
      }
      const issues = await this.findClosedIssues(params, effectiveSince)
      return {
        commits: [],
        pullRequests: [],
        issues,
        newContributorLogins: new Set(),
        newCommitContributors: [],
      }
    }
    const comparisonOids = comparisonCommits.map((commit) => commit.sha)

    const graphCommits = await this.hydrateComparisonCommits(
      params,
      comparisonCommits,
    )
    const commitsByOid = new Map(
      graphCommits.map((commit) => [commit.oid, commit]),
    )
    const missingOids = comparisonOids.filter((oid) => !commitsByOid.has(oid))
    if (missingOids.length > 0) {
      throw new Error(
        `GitHub GraphQL did not return data for ${missingOids.length} comparison commits: ${missingOids.join(', ')}`,
      )
    }
    const orderedGraphCommits = comparisonOids.map(
      (oid) => commitsByOid.get(oid) as GraphCommit,
    )
    const comparisonOidSet = new Set(comparisonOids)
    const repositoryName = `${repository.owner}/${repository.name}`
    const isBranchRef = comparison.headRef.startsWith('refs/heads/')
    const isPullRequestRef = comparison.headRef.startsWith('refs/pull/')
    let emptyAssociationsCanBeClassifiedAsUnassociated = false
    let matchingRecentPullRequests: GraphPullRequest[] = []
    const stackPullRequests: GraphPullRequest[] = []
    const checkedStackPullRequestNumbers = new Set<number>()

    if (isPullRequestRef) {
      this.logger.debug(
        `Skipping recent pull request recovery for ephemeral ref ${comparison.headRef}.`,
      )
      const initialStackDiscovery = await this.discoverStackPullRequests({
        params,
        repositoryName,
        comparisonOidSet,
        pullRequests: this.collectRepositoryMergedPullRequests(
          orderedGraphCommits,
          repositoryName,
        ),
        checkedNumbers: checkedStackPullRequestNumbers,
      })
      stackPullRequests.push(...initialStackDiscovery.pullRequests)
    } else {
      const baseRefName = isBranchRef
        ? stripBranchRefPrefix(comparison.headRef)
        : null
      this.logger.debug(
        `Checking the ${RECENT_PULL_REQUEST_LOOKBACK} most recently updated merged pull requests${baseRefName ? ` targeting ${baseRefName}` : ''} for delayed commit associations.`,
      )
      matchingRecentPullRequests =
        await this.findMatchingRecentMergedPullRequests(
          params,
          comparisonOidSet,
          baseRefName,
        )
      const initialStackDiscovery = await this.discoverStackPullRequests({
        params,
        repositoryName,
        comparisonOidSet,
        pullRequests: [
          ...this.collectRepositoryMergedPullRequests(
            orderedGraphCommits,
            repositoryName,
          ),
          ...matchingRecentPullRequests,
        ],
        checkedNumbers: checkedStackPullRequestNumbers,
      })
      stackPullRequests.push(...initialStackDiscovery.pullRequests)

      const contradictoryAssociations =
        this.findContradictoryCommitAssociations(
          matchingRecentPullRequests,
          commitsByOid,
          initialStackDiscovery.stackEquivalenceByCommitAndPr,
        )
      this.logger.debug(
        `Recent pull request check matched ${matchingRecentPullRequests.length} pull request${matchingRecentPullRequests.length === 1 ? '' : 's'} in the comparison and found ${contradictoryAssociations.length} contradictory merge commit association${contradictoryAssociations.length === 1 ? '' : 's'}.`,
      )

      const commitsWithEmptyAssociations = orderedGraphCommits.filter(
        (commit) => !hasPullRequestAssociation(commit),
      )
      if (contradictoryAssociations.length === 0) {
        if (
          params.includeCommits &&
          matchingRecentPullRequests.length > 0 &&
          commitsWithEmptyAssociations.length > 0
        ) {
          const commitsById = new Map(
            orderedGraphCommits.flatMap((commit) =>
              commit.id ? ([[commit.id, commit]] as const) : [],
            ),
          )
          emptyAssociationsCanBeClassifiedAsUnassociated =
            await this.performFinalAssociationRefresh({
              params,
              commits: commitsWithEmptyAssociations,
              commitsById,
              reason:
                'Recent merged pull requests and empty commit associations were returned together.',
            })
        } else {
          emptyAssociationsCanBeClassifiedAsUnassociated = true
          this.logger.debug(
            'The recent pull request check found no contradictory or unsettled commit associations; empty associations can be classified as unassociated.',
          )
        }
      } else if (!params.includeCommits) {
        this.logger.debug(
          'Skipping commit association polling because individual commits are disabled.',
        )
      } else {
        emptyAssociationsCanBeClassifiedAsUnassociated =
          await this.waitForCommitAssociations({
            params,
            commits: orderedGraphCommits,
            contradictoryAssociations,
          })
      }

      const postRefreshStackDiscovery = await this.discoverStackPullRequests({
        params,
        repositoryName,
        comparisonOidSet,
        pullRequests: this.collectRepositoryMergedPullRequests(
          orderedGraphCommits,
          repositoryName,
        ),
        checkedNumbers: checkedStackPullRequestNumbers,
      })
      stackPullRequests.push(...postRefreshStackDiscovery.pullRequests)
    }

    const initiallyEmptyCommitOids = new Set(
      orderedGraphCommits
        .filter((commit) => !hasPullRequestAssociation(commit))
        .map((commit) => commit.oid),
    )
    // Merge stack-ordered PRs before recent-PR backfill so empty merge commits
    // preserve stack position order rather than UPDATED_AT DESC order, while
    // still appending any confirmed recent PR missing from stack hydration.
    this.mergeStackPullRequestAssociations(commitsByOid, stackPullRequests)
    if (!isPullRequestRef) {
      this.backfillRecentPullRequestAssociations(
        commitsByOid,
        matchingRecentPullRequests,
        initiallyEmptyCommitOids,
      )
    }

    const pullRequestsByKey = new Map<string, GraphPullRequest>()
    const mergePullRequest = (
      pullRequest: GraphPullRequest,
      { preferIncoming = false }: { preferIncoming?: boolean } = {},
    ) => {
      const key = pullRequestKey(pullRequest)
      const existing = pullRequestsByKey.get(key)
      if (!existing) {
        pullRequestsByKey.set(key, pullRequest)
        return
      }
      if (existing.merged && !pullRequest.merged) {
        return
      }
      if (
        (!existing.merged && pullRequest.merged) ||
        (preferIncoming && pullRequest.merged)
      ) {
        pullRequestsByKey.set(key, {
          ...existing,
          ...pullRequest,
          mergeCommit: pullRequest.mergeCommit?.oid
            ? pullRequest.mergeCommit
            : existing.mergeCommit,
        })
        return
      }
      if (!existing.mergeCommit?.oid && pullRequest.mergeCommit?.oid) {
        pullRequestsByKey.set(key, {
          ...existing,
          mergeCommit: pullRequest.mergeCommit,
        })
      }
    }
    for (const commit of orderedGraphCommits) {
      for (const pullRequest of commit.associatedPullRequests?.nodes ?? []) {
        if (pullRequest) mergePullRequest(pullRequest)
      }
    }
    for (const pullRequest of stackPullRequests) {
      mergePullRequest(pullRequest, { preferIncoming: true })
    }
    for (const pullRequest of matchingRecentPullRequests) {
      mergePullRequest(pullRequest, { preferIncoming: true })
    }

    const graphPullRequests = [...pullRequestsByKey.values()].filter(
      (pullRequest) =>
        pullRequest.baseRepository?.nameWithOwner === repositoryName &&
        pullRequest.merged,
    )
    const commits = orderedGraphCommits.map(normalizeCommit)
    if (emptyAssociationsCanBeClassifiedAsUnassociated) {
      let directCommitCount = 0
      for (const commit of commits) {
        if (commit.associationStatus === 'unresolved') {
          commit.associationStatus = 'unassociated'
          directCommitCount += 1
        }
      }
      this.logger.debug(
        `Classified ${directCommitCount} commit${directCommitCount === 1 ? '' : 's'} with empty pull request associations as unassociated.`,
      )
    }

    const [
      changedFiles,
      linkedIssues,
      { newContributorLogins, newCommitContributors },
      issues,
    ] = await Promise.all([
      params.includeChangedFiles
        ? this.loadChangedFiles(repository, graphPullRequests)
        : Promise.resolve(new Map<string, string[]>()),
      params.includeLinkedIssues
        ? this.loadLinkedIssues(
            repository,
            graphPullRequests,
            params.issueFields?.body ?? true,
          )
        : Promise.resolve(new Map<string, Issue[]>()),
      params.includeNewContributors
        ? this.findNewContributors(params, graphPullRequests, commits)
        : Promise.resolve({
            newContributorLogins: new Set<string>(),
            newCommitContributors: [] as NonNullable<
              ChangeSet['newCommitContributors']
            >,
          }),
      params.includeIssues
        ? this.findClosedIssues(params, effectiveSince)
        : Promise.resolve(undefined),
    ])

    const pullRequests = graphPullRequests.map((pullRequest) => ({
      ...normalizePullRequest(pullRequest),
      ...(params.includeChangedFiles
        ? {
            changedFiles:
              changedFiles.get(`${repositoryName}#${pullRequest.number}`) ?? [],
          }
        : {}),
      ...(params.includeLinkedIssues
        ? {
            linkedIssues:
              linkedIssues.get(`${repositoryName}#${pullRequest.number}`) ?? [],
          }
        : {}),
    }))

    return {
      commits,
      pullRequests,
      ...(params.includeIssues ? { issues: issues ?? [] } : {}),
      newContributorLogins,
      newCommitContributors,
    }
  }

  private async findClosedIssues(
    params: FindChangesRequest,
    since: string | undefined,
  ): Promise<Issue[]> {
    if (!since) {
      this.logger.warning(
        `Skipping closed issues because no baseline timestamp could be determined for ${params.comparison.baseRef}.`,
      )
      return []
    }
    const window = { since, until: params.until }
    if (isEmptyTimestampWindow(window)) return []
    const repositoryName = `${params.repository.owner}/${params.repository.name}`
    const issuesByNumber = new Map<number, Issue>()
    let cursor: string | null = null

    for (let page = 1; page <= CLOSED_ISSUES_MAX_PAGES; page += 1) {
      const data: {
        repository?: {
          issues?: {
            pageInfo: { hasNextPage: boolean; endCursor?: string | null }
            nodes?: Array<GraphIssue | null> | null
          } | null
        } | null
      } = await this.graphql(FindClosedIssuesDocument.toString(), {
        name: params.repository.name,
        owner: params.repository.owner,
        cursor,
        limit: CLOSED_ISSUES_PAGE_SIZE,
        since: since ?? null,
        withIssueBody: params.issueFields?.body ?? true,
        withIssueURL: params.issueFields?.url ?? true,
      })

      const connection = data.repository?.issues
      if (!connection) {
        throw new Error('Query returned no closed issues connection')
      }

      for (const node of connection.nodes ?? []) {
        if (!node) continue
        if (node.stateReason != null && node.stateReason !== 'COMPLETED') {
          continue
        }
        if (!isTimestampInWindow(node.closedAt, window)) continue
        const normalized = normalizeIssue(node, repositoryName)
        if (normalized && !issuesByNumber.has(normalized.number)) {
          issuesByNumber.set(normalized.number, normalized)
        }
      }

      if (!connection.pageInfo.hasNextPage) break
      if (!connection.pageInfo.endCursor) {
        throw new Error(
          'Query returned no end cursor for the next closed issues page',
        )
      }
      if (page === CLOSED_ISSUES_MAX_PAGES) {
        this.logger.warning(
          `Closed issues query reached the ${CLOSED_ISSUES_MAX_PAGES} page limit. Some older closed issues may be omitted.`,
        )
        break
      }
      cursor = connection.pageInfo.endCursor
    }

    return [...issuesByNumber.values()].sort(compareIssuesStably)
  }

  private async hydrateComparisonCommits(
    params: FindChangesRequest,
    comparisonCommits: ReadonlyArray<{ sha: string; nodeId?: string }>,
  ): Promise<GraphCommit[]> {
    const nodeIds = comparisonCommits.flatMap((commit) =>
      commit.nodeId ? [commit.nodeId] : [],
    )
    const comparisonOids = comparisonCommits.map((commit) => commit.sha)
    if (nodeIds.length === comparisonCommits.length) {
      const commits = await this.hydrateComparisonCommitsByNodeIds(
        params,
        comparisonOids,
        nodeIds,
      )
      const commitsByOid = new Map(
        commits.map((commit) => [commit.oid, commit]),
      )
      const missingOids = comparisonOids.filter((oid) => !commitsByOid.has(oid))
      if (missingOids.length === 0) return commits
      const fallbackCommits = await this.hydrateComparisonCommitsByHistory(
        params,
        missingOids,
      )
      for (const commit of fallbackCommits) {
        commitsByOid.set(commit.oid, commit)
      }
      return [...commitsByOid.values()]
    }
    return this.hydrateComparisonCommitsByHistory(params, comparisonOids)
  }

  private async hydrateComparisonCommitsByNodeIds(
    params: FindChangesRequest,
    comparisonOids: string[],
    nodeIds: string[],
  ): Promise<GraphCommit[]> {
    const needed = new Set(comparisonOids)
    const found = new Map<string, GraphCommit>()
    const pullRequestLimit = clampPullRequestLimit(params.pullRequestLimit)
    const batchSize = Math.min(
      Math.max(1, params.historyLimit),
      COMMIT_HYDRATION_BATCH_SIZE,
      maxCommitBatchSizeByNodeLimit(pullRequestLimit),
    )
    const chunks = Array.from(
      { length: Math.ceil(nodeIds.length / batchSize) },
      (_, index) =>
        nodeIds.slice(index * batchSize, index * batchSize + batchSize),
    )
    const pages = await mapConcurrent(
      chunks,
      DEFAULT_CONCURRENCY,
      async (ids) => {
        try {
          const data: {
            nodes?: Array<(GraphCommit & { __typename?: string }) | null> | null
          } = await this.graphql(
            HydrateComparisonCommitsByIdsDocument.toString(),
            {
              ids,
              pullRequestLimit,
              withPullRequestBody: params.pullRequestFields.body,
              withPullRequestURL: params.pullRequestFields.url,
              withBaseRefName: params.pullRequestFields.baseRefName,
              withHeadRefName: params.pullRequestFields.headRefName,
            },
          )
          return data.nodes ?? []
        } catch (error) {
          const partialNodes = recoverPartialCommitNodes(error)
          if (partialNodes) return partialNodes
          throw error
        }
      },
    )
    for (const nodes of pages) {
      for (const node of nodes) {
        if (
          node &&
          (!node.__typename || node.__typename === 'Commit') &&
          node.oid &&
          needed.has(node.oid)
        ) {
          found.set(node.oid, node)
        }
      }
    }
    return [...found.values()]
  }

  private async hydrateComparisonCommitsByHistory(
    params: FindChangesRequest,
    comparisonOids: string[],
  ): Promise<GraphCommit[]> {
    const needed = new Set(comparisonOids)
    const found = new Map<string, GraphCommit>()
    let cursor: string | null = null
    let shouldContinue = true
    while (shouldContinue) {
      const data: {
        repository?: {
          object?: {
            __typename?: string
            history?: {
              pageInfo: { hasNextPage: boolean; endCursor?: string | null }
              nodes?: Array<GraphCommit | null> | null
            } | null
          } | null
        } | null
      } = await this.graphql(HydrateComparisonCommitsDocument.toString(), {
        name: params.repository.name,
        owner: params.repository.owner,
        headRef: `${params.comparison.headRef}^{commit}`,
        cursor,
        historyLimit: Math.min(Math.max(1, params.historyLimit), 100),
        pullRequestLimit: clampPullRequestLimit(params.pullRequestLimit),
        withPullRequestBody: params.pullRequestFields.body,
        withPullRequestURL: params.pullRequestFields.url,
        withBaseRefName: params.pullRequestFields.baseRefName,
        withHeadRefName: params.pullRequestFields.headRefName,
      })
      const object = data.repository?.object
      if (object?.__typename !== 'Commit' || !object.history) {
        throw new Error(
          `GitHub GraphQL head ref ${params.comparison.headRef} did not resolve to a commit`,
        )
      }
      for (const commit of object.history.nodes ?? []) {
        if (commit && needed.has(commit.oid)) found.set(commit.oid, commit)
      }
      if (found.size === needed.size || !object.history.pageInfo.hasNextPage) {
        shouldContinue = false
        continue
      }
      cursor = object.history.pageInfo.endCursor ?? null
      if (!cursor) shouldContinue = false
    }
    return [...found.values()]
  }

  private collectRepositoryMergedPullRequests(
    commits: readonly GraphCommit[],
    repositoryName: string,
  ): GraphPullRequest[] {
    const pullRequests: GraphPullRequest[] = []
    for (const commit of commits) {
      for (const pullRequest of commit.associatedPullRequests?.nodes ?? []) {
        if (
          pullRequest &&
          pullRequest.baseRepository?.nameWithOwner === repositoryName &&
          pullRequest.merged
        ) {
          pullRequests.push(pullRequest)
        }
      }
    }
    return pullRequests
  }

  private async discoverStackPullRequests(params: {
    params: FindChangesRequest
    repositoryName: string
    comparisonOidSet: ReadonlySet<string>
    pullRequests: readonly GraphPullRequest[]
    checkedNumbers: Set<number>
  }) {
    const result = await discoverGitHubPullRequestStacks({
      graphql: this.graphql,
      logger: this.logger,
      request: params.params,
      repositoryName: params.repositoryName,
      comparisonOidSet: params.comparisonOidSet,
      pullRequests: params.pullRequests,
      checkedNumbers: params.checkedNumbers,
      concurrency: DEFAULT_CONCURRENCY,
      stackQuerySupported: this.stackQuerySupported,
    })
    if (result.stackQuerySupported === false) {
      this.stackQuerySupported = false
    } else if (
      this.stackQuerySupported === undefined &&
      result.stackQuerySupported === true
    ) {
      this.stackQuerySupported = true
    }
    return result
  }

  /**
   * Checks a small, fresh PR-table window for merge commits present in the
   * comparison.
   */
  private async findMatchingRecentMergedPullRequests(
    params: FindChangesRequest,
    comparisonOids: ReadonlySet<string>,
    baseRefName: string | null,
  ): Promise<GraphPullRequest[]> {
    const data: {
      repository?: {
        pullRequests?: {
          nodes?: Array<GraphPullRequest | null> | null
        } | null
      } | null
    } = await this.graphql(FindRecentMergedPullRequestsDocument.toString(), {
      name: params.repository.name,
      owner: params.repository.owner,
      baseRefName,
      limit: RECENT_PULL_REQUEST_LOOKBACK,
      withPullRequestBody: params.pullRequestFields.body,
      withPullRequestURL: params.pullRequestFields.url,
      withBaseRefName: params.pullRequestFields.baseRefName,
      withHeadRefName: params.pullRequestFields.headRefName,
    })
    const pullRequestConnection = data.repository?.pullRequests
    if (!pullRequestConnection) {
      throw new Error('Query returned no recent pull request connection')
    }

    return (pullRequestConnection.nodes ?? []).flatMap((pullRequest) => {
      const mergeCommitOid = pullRequest?.mergeCommit?.oid
      return pullRequest && mergeCommitOid && comparisonOids.has(mergeCommitOid)
        ? [pullRequest]
        : []
    })
  }

  /**
   * Identifies merge commits whose reverse association is missing. For pull
   * requests merged as a GitHub stack, GitHub only associates the shared merge
   * commit with the bottom stack PR, so any sibling PR in the same stack
   * satisfies the association check for that merge commit.
   */
  private findContradictoryCommitAssociations(
    matchingPullRequests: readonly GraphPullRequest[],
    commitsByOid: ReadonlyMap<string, GraphCommit>,
    stackEquivalenceByCommitAndPr: ReadonlyMap<string, ReadonlySet<string>>,
  ): ContradictoryCommitAssociation[] {
    const seenContradictions = new Set<string>()
    const contradictoryAssociations: ContradictoryCommitAssociation[] = []
    for (const pullRequest of matchingPullRequests) {
      const mergeCommitOid = pullRequest.mergeCommit?.oid
      const mergeCommit = mergeCommitOid
        ? commitsByOid.get(mergeCommitOid)
        : undefined
      if (!mergeCommit) continue
      const key = pullRequestKey(pullRequest)
      const expectedPullRequestKeys =
        stackEquivalenceByCommitAndPr.get(`${mergeCommitOid}\0${key}`) ??
        new Set([key])
      const contradiction: ContradictoryCommitAssociation = {
        commit: mergeCommit,
        expectedPullRequestKeys,
      }
      if (hasExpectedPullRequestAssociation(contradiction)) continue
      const dedupeKey = `${mergeCommitOid}\0${[...expectedPullRequestKeys].sort().join(',')}`
      if (seenContradictions.has(dedupeKey)) continue
      seenContradictions.add(dedupeKey)
      contradictoryAssociations.push(contradiction)
    }
    return contradictoryAssociations
  }

  private async performFinalAssociationRefresh(params: {
    params: FindChangesRequest
    commits: GraphCommit[]
    commitsById: ReadonlyMap<string, GraphCommit>
    reason: string
  }) {
    const { params: request, commits, commitsById, reason } = params
    const commitsWithNodeIds = commits.filter((commit) => commit.id).length
    if (commitsWithNodeIds !== commits.length) {
      const missingNodeIdCount = commits.length - commitsWithNodeIds
      this.logger.warning(
        `GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? '' : 's'}. Release Drafter cannot perform the final association refresh, so those commits will be omitted.`,
      )
      return false
    }

    this.logger.info(
      `${reason} Waiting ${ASSOCIATION_SETTLING_DELAY_MS / 1000} seconds before one final refresh of ${commits.length} possible sibling or direct commit${commits.length === 1 ? '' : 's'}.`,
    )
    await sleep(ASSOCIATION_SETTLING_DELAY_MS)
    const finalRefreshSignal = AbortSignal.timeout(ASSOCIATION_POLL_INTERVAL_MS)
    let finalRefresh: AssociationRefreshResult
    try {
      finalRefresh = await this.refreshCommitAssociations(
        request,
        commits,
        commitsById,
        finalRefreshSignal,
      )
    } catch (error) {
      if (finalRefreshSignal.aborted) {
        this.logger.warning(
          `GitHub's final association refresh exceeded ${ASSOCIATION_POLL_INTERVAL_MS / 1000} seconds. Release Drafter cannot safely classify the remaining empty associations.`,
        )
        return false
      }
      throw error
    }
    if (finalRefresh.missingNodeIds.length > 0) {
      this.logger.warning(
        `GitHub omitted ${finalRefresh.missingNodeIds.length} commit${finalRefresh.missingNodeIds.length === 1 ? '' : 's'} from the final association response. Release Drafter cannot safely classify their empty associations.`,
      )
      return false
    }
    this.logger.debug(
      `Final association refresh found ${finalRefresh.newlyAssociatedCount} newly associated commit${finalRefresh.newlyAssociatedCount === 1 ? '' : 's'}.`,
    )
    return true
  }

  /**
   * Polls only commits whose associations were initially empty. The loop starts
   * only after the recent PR check proves a contradiction, and the caller may
   * classify empty results as unassociated only when the contradiction clears.
   */
  private async waitForCommitAssociations(params: {
    params: FindChangesRequest
    commits: GraphCommit[]
    contradictoryAssociations: ContradictoryCommitAssociation[]
  }): Promise<boolean> {
    const { params: request, commits, contradictoryAssociations } = params
    const commitsById = new Map(
      commits.flatMap((commit) =>
        commit.id ? ([[commit.id, commit]] as const) : [],
      ),
    )
    const missingNodeIdCount = commits.filter(
      (commit) => !hasPullRequestAssociation(commit) && !commit.id,
    ).length
    if (missingNodeIdCount > 0) {
      this.logger.warning(
        `GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? '' : 's'}. Release Drafter cannot poll their pull request associations safely, so those commits will be omitted.`,
      )
      return false
    }

    this.logger.info(
      `GitHub returned contradictory pull request data for ${contradictoryAssociations.length} merge commit${contradictoryAssociations.length === 1 ? '' : 's'}. Polling commit associations for up to ${ASSOCIATION_POLL_TIMEOUT_MS / 1000} seconds before classifying individual commits.`,
    )
    const pollingDeadline = Date.now() + ASSOCIATION_POLL_TIMEOUT_MS
    this.logger.debug(
      `Waiting ${ASSOCIATION_INITIAL_QUIET_PERIOD_MS / 1000} seconds before the first association refresh.`,
    )
    await sleep(ASSOCIATION_INITIAL_QUIET_PERIOD_MS)

    for (let attempt = 1; attempt <= ASSOCIATION_POLL_ATTEMPTS; attempt += 1) {
      if (attempt > 1 && Date.now() >= pollingDeadline) break
      const unresolvedContradictions = contradictoryAssociations.filter(
        (contradiction) => !hasExpectedPullRequestAssociation(contradiction),
      )
      this.logger.debug(
        `Refreshing ${unresolvedContradictions.length} contradictory merge commit association${unresolvedContradictions.length === 1 ? '' : 's'} (attempt ${attempt}).`,
      )
      const remainingMilliseconds = pollingDeadline - Date.now()
      if (remainingMilliseconds <= 0) break
      let refresh: AssociationRefreshResult
      try {
        refresh = await this.refreshCommitAssociations(
          request,
          unresolvedContradictions.map(({ commit }) => commit),
          commitsById,
          AbortSignal.timeout(remainingMilliseconds),
        )
      } catch (error) {
        if (
          error instanceof Error &&
          (error.name === 'AbortError' || Date.now() >= pollingDeadline)
        ) {
          this.logger.warning(
            `GitHub commit association polling exceeded the ${ASSOCIATION_POLL_TIMEOUT_MS / 1000}-second limit. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`,
          )
          return false
        }
        throw error
      }
      if (refresh.missingNodeIds.length > 0) {
        this.logger.warning(
          `GitHub omitted ${refresh.missingNodeIds.length} contradictory merge commit${refresh.missingNodeIds.length === 1 ? '' : 's'} from the association response. Release Drafter cannot continue polling safely.`,
        )
        return false
      }
      this.logger.debug(
        `Association refresh found ${refresh.newlyAssociatedCount} newly associated commit${refresh.newlyAssociatedCount === 1 ? '' : 's'}.`,
      )

      if (contradictoryAssociations.every(hasExpectedPullRequestAssociation)) {
        const unresolvedSiblingCandidates = [...commitsById.values()].filter(
          (commit) => !hasPullRequestAssociation(commit),
        )
        this.logger.info(
          `GitHub's delayed merge commit association became available after ${attempt} refresh attempt${attempt === 1 ? '' : 's'}.`,
        )
        if (unresolvedSiblingCandidates.length > 0) {
          const finalRefreshCompleted =
            await this.performFinalAssociationRefresh({
              params: request,
              commits: unresolvedSiblingCandidates,
              commitsById,
              reason:
                'The contradictory merge commit association is now available.',
            })
          if (!finalRefreshCompleted) return false
        }
        this.logger.info(
          'GitHub commit association polling settled. Remaining empty associations will be classified as unassociated commits.',
        )
        return true
      }

      if (attempt < ASSOCIATION_POLL_ATTEMPTS) {
        const delayMilliseconds = Math.min(
          ASSOCIATION_POLL_INTERVAL_MS,
          Math.max(0, pollingDeadline - Date.now()),
        )
        if (delayMilliseconds === 0) break
        this.logger.debug(
          `Merge commit associations are still delayed; retrying in ${delayMilliseconds / 1000} seconds.`,
        )
        await sleep(delayMilliseconds)
      }
    }

    this.logger.warning(
      `GitHub still returned contradictory pull request data after ${ASSOCIATION_POLL_TIMEOUT_MS / 1000} seconds. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`,
    )
    return false
  }

  private async refreshCommitAssociations(
    params: FindChangesRequest,
    commits: GraphCommit[],
    commitsById: ReadonlyMap<string, GraphCommit>,
    signal?: AbortSignal,
  ): Promise<AssociationRefreshResult> {
    let newlyAssociatedCount = 0
    const nodeIds = commits.flatMap((commit) => (commit.id ? [commit.id] : []))
    const returnedNodeIds = new Set<string>()
    const pullRequestLimit = clampPullRequestLimit(params.pullRequestLimit)
    const batchSize = Math.min(
      ASSOCIATION_POLL_BATCH_SIZE,
      maxCommitBatchSizeByNodeLimit(pullRequestLimit),
    )
    for (let offset = 0; offset < nodeIds.length; offset += batchSize) {
      const ids = nodeIds.slice(offset, offset + batchSize)
      const data: {
        nodes?: Array<{
          id?: string
          associatedPullRequests?: GraphCommit['associatedPullRequests']
        } | null> | null
      } = await this.graphql(PollCommitAssociationsDocument.toString(), {
        ids,
        pullRequestLimit,
        withPullRequestBody: params.pullRequestFields.body,
        withPullRequestURL: params.pullRequestFields.url,
        withBaseRefName: params.pullRequestFields.baseRefName,
        withHeadRefName: params.pullRequestFields.headRefName,
        ...(signal ? { request: { signal } } : {}),
      })

      for (const refreshedCommit of data.nodes ?? []) {
        if (!refreshedCommit?.id) continue
        returnedNodeIds.add(refreshedCommit.id)
        const commit = commitsById.get(refreshedCommit.id)
        if (!commit || !refreshedCommit.associatedPullRequests) continue
        const wasUnassociated = !hasPullRequestAssociation(commit)
        commit.associatedPullRequests = refreshedCommit.associatedPullRequests
        if (wasUnassociated && hasPullRequestAssociation(commit)) {
          newlyAssociatedCount += 1
        }
      }
    }
    return {
      newlyAssociatedCount,
      missingNodeIds: nodeIds.filter((nodeId) => !returnedNodeIds.has(nodeId)),
    }
  }

  private backfillRecentPullRequestAssociations(
    commitsByOid: ReadonlyMap<string, GraphCommit>,
    pullRequests: GraphPullRequest[],
    initiallyEmptyCommitOids: ReadonlySet<string>,
  ) {
    const pullRequestsByMergeOid = new Map<string, GraphPullRequest[]>()
    for (const pullRequest of pullRequests) {
      const mergeCommitOid = pullRequest.mergeCommit?.oid
      if (!mergeCommitOid) continue
      const existing = pullRequestsByMergeOid.get(mergeCommitOid) ?? []
      existing.push(pullRequest)
      pullRequestsByMergeOid.set(mergeCommitOid, existing)
    }

    for (const [
      mergeCommitOid,
      matchingPullRequests,
    ] of pullRequestsByMergeOid) {
      const commit = commitsByOid.get(mergeCommitOid)
      if (!commit) continue
      if (
        hasPullRequestAssociation(commit) &&
        !initiallyEmptyCommitOids.has(mergeCommitOid)
      ) {
        continue
      }
      const existingNodes = (commit.associatedPullRequests?.nodes ?? []).filter(
        (node): node is GraphPullRequest => Boolean(node),
      )
      const seenKeys = new Set(existingNodes.map(pullRequestKey))
      const added: GraphPullRequest[] = []
      for (const pullRequest of matchingPullRequests) {
        const key = pullRequestKey(pullRequest)
        if (seenKeys.has(key)) continue
        seenKeys.add(key)
        added.push(pullRequest)
      }
      if (added.length === 0) continue
      const mergedNodes = [...existingNodes, ...added]
      commit.associatedPullRequests = {
        totalCount: Math.max(
          (commit.associatedPullRequests?.totalCount ?? existingNodes.length) +
            added.length,
          mergedNodes.length,
        ),
        nodes: mergedNodes,
      }
    }
  }

  private mergeStackPullRequestAssociations(
    commitsByOid: ReadonlyMap<string, GraphCommit>,
    pullRequests: readonly GraphPullRequest[],
  ) {
    if (pullRequests.length === 0) return
    const pullRequestsByMergeOid = new Map<string, GraphPullRequest[]>()
    for (const pullRequest of pullRequests) {
      const mergeCommitOid = pullRequest.mergeCommit?.oid
      if (!mergeCommitOid) continue
      const existing = pullRequestsByMergeOid.get(mergeCommitOid) ?? []
      existing.push(pullRequest)
      pullRequestsByMergeOid.set(mergeCommitOid, existing)
    }

    for (const [mergeCommitOid, stackPullRequests] of pullRequestsByMergeOid) {
      const commit = commitsByOid.get(mergeCommitOid)
      if (!commit) continue
      const existingNodes = (commit.associatedPullRequests?.nodes ?? []).filter(
        (node): node is GraphPullRequest => Boolean(node),
      )
      const existingByKey = new Map(
        existingNodes.map((node) => [pullRequestKey(node), node]),
      )
      const stackByKey = new Map<string, GraphPullRequest>()
      for (const pullRequest of stackPullRequests) {
        const key = pullRequestKey(pullRequest)
        if (!stackByKey.has(key)) stackByKey.set(key, pullRequest)
      }
      const orderedStackNodes = [...stackByKey.entries()].map(
        ([key, stackPr]) => {
          const existing = existingByKey.get(key)
          if (!existing) return stackPr
          return existing.merged && !stackPr.merged
            ? existing
            : {
                ...existing,
                ...stackPr,
                mergeCommit: stackPr.mergeCommit?.oid
                  ? stackPr.mergeCommit
                  : existing.mergeCommit,
              }
        },
      )
      const addedCount = [...stackByKey.keys()].filter(
        (key) => !existingByKey.has(key),
      ).length
      const firstStackIndex = existingNodes.findIndex((node) =>
        stackByKey.has(pullRequestKey(node)),
      )
      const unrelatedNodes = existingNodes.filter(
        (node) => !stackByKey.has(pullRequestKey(node)),
      )
      const insertAt =
        firstStackIndex === -1
          ? unrelatedNodes.length
          : existingNodes
              .slice(0, firstStackIndex)
              .filter((node) => !stackByKey.has(pullRequestKey(node))).length
      const mergedNodes = [
        ...unrelatedNodes.slice(0, insertAt),
        ...orderedStackNodes,
        ...unrelatedNodes.slice(insertAt),
      ]
      commit.associatedPullRequests = {
        totalCount: Math.max(
          (commit.associatedPullRequests?.totalCount ?? existingNodes.length) +
            addedCount,
          mergedNodes.length,
        ),
        nodes: mergedNodes,
      }
    }
  }

  private async fetchChangedFilesBatch(
    repository: Repository,
    numbers: readonly number[],
  ): Promise<Array<{ number: number; paths: string[]; nextCursor?: string }>> {
    const variables: Record<string, string | number> = {
      owner: repository.owner,
      name: repository.name,
      ...Object.fromEntries(
        numbers.map((number, index) => [`number${index}`, number]),
      ),
    }
    let data: {
      repository?: Record<
        string,
        { files?: PullRequestFilesConnection | null } | null
      > | null
    }
    try {
      data = await this.graphql(
        `query findPullRequestsChangedFiles($owner: String!, $name: String!, ${numbers.map((_, index) => `$number${index}: Int!`).join(', ')}) {
        repository(owner: $owner, name: $name) {
          ${numbers
            .map(
              (_, index) =>
                `pr${index}: pullRequest(number: $number${index}) { files(first: 100) { pageInfo { hasNextPage endCursor } nodes { path } } }`,
            )
            .join('\n')}
        }
      }`,
        variables,
      )
    } catch (error) {
      const failedNumbers = findErroredPullRequestNumbers(error, numbers)
      throw wrapChangedFilesError(
        failedNumbers.length > 0 ? failedNumbers : numbers,
        error,
      )
    }
    return numbers.map((number, index) => {
      const files = data?.repository?.[`pr${index}`]?.files
      if (!files) {
        throw wrapChangedFilesError(
          [number],
          new Error('Query returned no pull request file connection'),
        )
      }
      const paths = (files.nodes ?? []).flatMap((file) =>
        file?.path ? [file.path] : [],
      )
      if (files.pageInfo.hasNextPage) {
        if (!files.pageInfo.endCursor) {
          throw wrapChangedFilesError(
            [number],
            new Error(
              'Query returned no end cursor for the next pull request file page',
            ),
          )
        }
        return { number, paths, nextCursor: files.pageInfo.endCursor }
      }
      return { number, paths }
    })
  }

  private async loadChangedFiles(
    repository: Repository,
    pullRequests: GraphPullRequest[],
  ): Promise<Map<string, string[]>> {
    if (pullRequests.length === 0) return new Map()
    const keyFor = (number: number) =>
      `${repository.owner}/${repository.name}#${number}`
    const chunks = Array.from(
      { length: Math.ceil(pullRequests.length / CHANGED_FILES_BATCH_SIZE) },
      (_, index) =>
        pullRequests
          .slice(
            index * CHANGED_FILES_BATCH_SIZE,
            index * CHANGED_FILES_BATCH_SIZE + CHANGED_FILES_BATCH_SIZE,
          )
          .map((pullRequest) => pullRequest.number),
    )
    const firstPages = (
      await mapConcurrent(chunks, this.changedFilesConcurrency, (chunk) =>
        this.fetchChangedFilesBatch(repository, chunk),
      )
    ).flat()

    const changedFiles = new Map<string, string[]>()
    const paginated: Array<{
      number: number
      paths: string[]
      nextCursor: string
    }> = []
    for (const page of firstPages) {
      if (page.nextCursor) {
        paginated.push({
          number: page.number,
          paths: page.paths,
          nextCursor: page.nextCursor,
        })
      } else {
        changedFiles.set(keyFor(page.number), page.paths)
      }
    }

    if (paginated.length > 0) {
      const remaining = await mapConcurrent(
        paginated,
        this.changedFilesConcurrency,
        async ({ number, paths, nextCursor }) => {
          try {
            const morePaths = await findGitHubPullRequestChangedFiles(
              this.graphql,
              { repository, number, initialCursor: nextCursor },
            )
            return [keyFor(number), [...paths, ...morePaths]] as [
              string,
              string[],
            ]
          } catch (error) {
            throw wrapChangedFilesError([number], error)
          }
        },
      )
      for (const [key, paths] of remaining) {
        changedFiles.set(key, paths)
      }
    }
    return changedFiles
  }

  private async fetchLinkedIssuesBatch(
    repository: Repository,
    numbers: readonly number[],
    withIssueBody: boolean,
  ): Promise<Array<{ number: number; issues: Issue[]; nextCursor?: string }>> {
    const variables: Record<string, string | number | boolean> = {
      owner: repository.owner,
      name: repository.name,
      withIssueBody,
      ...Object.fromEntries(
        numbers.map((number, index) => [`number${index}`, number]),
      ),
    }
    let data: BatchedLinkedIssuesData
    try {
      data = await this.graphql(
        `query findPullRequestsLinkedIssues($owner: String!, $name: String!, $withIssueBody: Boolean!, ${numbers.map((_, index) => `$number${index}: Int!`).join(', ')}) {
        repository(owner: $owner, name: $name) {
          ${numbers
            .map(
              (_, index) =>
                `pr${index}: pullRequest(number: $number${index}) { closingIssuesReferences(first: ${LINKED_ISSUES_PAGE_SIZE}) { pageInfo { hasNextPage endCursor } nodes { number title url body @include(if: $withIssueBody) createdAt closedAt repository { nameWithOwner } author { __typename login url } labels(first: ${LINKED_ISSUE_LABELS_LIMIT}) { nodes { name } } } } }`,
            )
            .join('\n')}
        }
      }`,
        variables,
      )
    } catch (error) {
      const recovered = recoverPartialLinkedIssuesData<BatchedLinkedIssuesData>(
        error,
        isBatchedSkippedNodeError,
      )
      if (recovered) {
        data = recovered
      } else {
        const failedNumbers = findErroredPullRequestNumbers(error, numbers)
        throw wrapLinkedIssuesError(
          failedNumbers.length > 0 ? failedNumbers : numbers,
          error,
        )
      }
    }
    return numbers.map((number, index) => {
      const closingIssues =
        data?.repository?.[`pr${index}`]?.closingIssuesReferences
      if (!closingIssues) {
        throw wrapLinkedIssuesError(
          [number],
          new Error('Query returned no pull request closing issues connection'),
        )
      }
      const { issues, skippedCount } = extractNormalizedIssues(
        closingIssues.nodes,
      )
      if (skippedCount > 0) {
        this.logger.warning(
          `Skipped ${skippedCount} inaccessible or incomplete linked issue${skippedCount === 1 ? '' : 's'} for pull request #${number}.`,
        )
      }
      if (closingIssues.pageInfo.hasNextPage) {
        if (!closingIssues.pageInfo.endCursor) {
          throw wrapLinkedIssuesError(
            [number],
            new Error(
              'Query returned no end cursor for the next pull request closing issues page',
            ),
          )
        }
        return { number, issues, nextCursor: closingIssues.pageInfo.endCursor }
      }
      return { number, issues }
    })
  }

  private async loadLinkedIssues(
    repository: Repository,
    pullRequests: GraphPullRequest[],
    withIssueBody: boolean,
  ): Promise<Map<string, Issue[]>> {
    if (pullRequests.length === 0) return new Map()
    const keyFor = (number: number) =>
      `${repository.owner}/${repository.name}#${number}`
    const chunks = Array.from(
      { length: Math.ceil(pullRequests.length / LINKED_ISSUES_BATCH_SIZE) },
      (_, index) =>
        pullRequests
          .slice(
            index * LINKED_ISSUES_BATCH_SIZE,
            index * LINKED_ISSUES_BATCH_SIZE + LINKED_ISSUES_BATCH_SIZE,
          )
          .map((pullRequest) => pullRequest.number),
    )
    const firstPages = (
      await mapConcurrent(chunks, DEFAULT_CONCURRENCY, (chunk) =>
        this.fetchLinkedIssuesBatch(repository, chunk, withIssueBody),
      )
    ).flat()

    const linkedIssues = new Map<string, Issue[]>()
    const paginated: Array<{
      number: number
      issues: Issue[]
      nextCursor: string
    }> = []
    for (const page of firstPages) {
      if (page.nextCursor) {
        paginated.push({
          number: page.number,
          issues: page.issues,
          nextCursor: page.nextCursor,
        })
      } else {
        linkedIssues.set(keyFor(page.number), page.issues)
      }
    }

    if (paginated.length > 0) {
      const remaining = await mapConcurrent(
        paginated,
        DEFAULT_CONCURRENCY,
        async ({ number, issues, nextCursor }) => {
          try {
            const moreIssues = await findGitHubPullRequestLinkedIssues(
              this.graphql,
              {
                repository,
                number,
                withIssueBody,
                initialCursor: nextCursor,
                logger: this.logger,
              },
            )
            return [keyFor(number), [...issues, ...moreIssues]] as [
              string,
              Issue[],
            ]
          } catch (error) {
            throw wrapLinkedIssuesError([number], error)
          }
        },
      )
      for (const [key, issues] of remaining) {
        linkedIssues.set(key, issues)
      }
    }
    return linkedIssues
  }

  async findPullRequestChangedFiles(params: {
    repository: Repository
    number: number
  }): Promise<string[]> {
    return findGitHubPullRequestChangedFiles(this.graphql, params)
  }

  async getPullRequest({
    repository,
    number,
  }: {
    repository: Repository
    number: number
  }): Promise<PullRequestValidationData> {
    const response = await this.octokit.request(
      'GET /repos/{owner}/{repo}/pulls/{pull_number}',
      {
        owner: repository.owner,
        repo: repository.name,
        pull_number: number,
      },
    )
    const title = response.data.title?.trim()
    const baseRefName = response.data.base?.ref?.trim()
    if (!title)
      throw new Error(`Pull request #${number} returned a blank title`)
    if (!baseRefName)
      throw new Error(`Pull request #${number} returned a blank base branch`)

    return {
      number,
      title,
      baseRefName,
      labels: extractLabelNames(response.data.labels),
    }
  }

  private async searchPreviousContributions(
    repository: Repository,
    entries: ReadonlyArray<readonly [login: string, cutoff: string]>,
  ): Promise<boolean[]> {
    const chunks = Array.from(
      { length: Math.ceil(entries.length / CONTRIBUTOR_SEARCH_BATCH_SIZE) },
      (_, index) =>
        entries.slice(
          index * CONTRIBUTOR_SEARCH_BATCH_SIZE,
          index * CONTRIBUTOR_SEARCH_BATCH_SIZE + CONTRIBUTOR_SEARCH_BATCH_SIZE,
        ),
    )
    const results = await mapConcurrent(
      chunks,
      this.contributorConcurrency,
      async (chunk) => {
        const variables = Object.fromEntries(
          chunk.map(([login, cutoff], index) => [
            `query${index}`,
            `repo:${repository.owner}/${repository.name} is:pr is:merged author:${login} merged:<${cutoff}`,
          ]),
        )
        const data = await this.graphql<
          Record<string, { issueCount?: number }>
        >(
          `query findPreviousContributions(${chunk.map((_, index) => `$query${index}: String!`).join(', ')}) {
          ${chunk.map((_, index) => `author${index}: search(query: $query${index}, type: ISSUE, first: 1) { issueCount }`).join('\n')}
        }`,
          variables,
        )
        return chunk.map((_, index) => data[`author${index}`]?.issueCount === 0)
      },
    )
    return results.flat()
  }

  /**
   * Checks PR authors and (when commits are enabled) proven direct commit
   * authors in a single deduplicated GraphQL search pass. Prior merged PRs and
   * commits reachable from the base disqualify candidates; limits and failed
   * checks omit them.
   */
  private async findNewContributors(
    params: FindChangesRequest,
    pullRequests: GraphPullRequest[],
    commits: ChangeSet['commits'],
  ): Promise<{
    newContributorLogins: Set<string>
    newCommitContributors: NonNullable<ChangeSet['newCommitContributors']>
  }> {
    const firstMergedAtByLogin = new Map<string, string>()
    for (const pullRequest of pullRequests) {
      if (pullRequest.author?.__typename !== 'User' || !pullRequest.mergedAt)
        continue
      const previous = firstMergedAtByLogin.get(pullRequest.author.login)
      if (!previous || pullRequest.mergedAt < previous)
        firstMergedAtByLogin.set(pullRequest.author.login, pullRequest.mergedAt)
    }

    const earliestCommitByLogin = new Map<string, string>()
    if (params.includeCommits) {
      for (const commit of commits) {
        if (
          commit.associationStatus !== 'unassociated' ||
          !commit.author?.login ||
          !commit.committedAt
        ) {
          continue
        }
        const previous = earliestCommitByLogin.get(commit.author.login)
        if (!previous || commit.committedAt < previous) {
          earliestCommitByLogin.set(commit.author.login, commit.committedAt)
        }
      }
    }

    const searchEntries: Array<readonly [login: string, cutoff: string]> = []
    const prSearchIndex = new Map<string, number>()
    for (const [login, mergedAt] of firstMergedAtByLogin) {
      prSearchIndex.set(login, searchEntries.length)
      searchEntries.push([login, mergedAt])
    }
    const commitSearchIndex = new Map<string, number>()
    for (const [login, committedAt] of earliestCommitByLogin) {
      const firstMergedAt = firstMergedAtByLogin.get(login)
      if (firstMergedAt && firstMergedAt < committedAt) continue
      if (firstMergedAt === committedAt) {
        commitSearchIndex.set(login, prSearchIndex.get(login) as number)
        continue
      }
      commitSearchIndex.set(login, searchEntries.length)
      searchEntries.push([login, committedAt])
    }

    const hasZeroPrior = await this.searchPreviousContributions(
      params.repository,
      searchEntries,
    )

    const newContributorLogins = new Set(
      [...prSearchIndex].flatMap(([login, index]) =>
        hasZeroPrior[index] ? [login] : [],
      ),
    )

    if (!params.includeCommits || commitSearchIndex.size === 0) {
      return { newContributorLogins, newCommitContributors: [] }
    }

    const noPriorPullRequest = [...commitSearchIndex].flatMap(
      ([login, index]) => (hasZeroPrior[index] ? [login] : []),
    )

    const candidates = noPriorPullRequest.slice(0, params.historyLimit)
    if (noPriorPullRequest.length > candidates.length) {
      this.logger.warning(
        `Skipped new-contributor checks for ${noPriorPullRequest.length - candidates.length} direct commit authors beyond the history-limit of ${params.historyLimit}.`,
      )
    }
    const results = await mapConcurrent(
      candidates,
      this.contributorConcurrency,
      async (login) => {
        try {
          const response = await this.octokit.request(
            'GET /repos/{owner}/{repo}/commits',
            {
              owner: params.repository.owner,
              repo: params.repository.name,
              sha: params.comparison.baseRef,
              author: login,
              per_page: 1,
            },
          )
          return response.data.length === 0 ? { login } : undefined
        } catch (error) {
          this.logger.warning(
            `Could not determine whether ${login} is a new commit contributor. The contributor will not be labeled new. ${formatErrorMessage(error)}`,
          )
          return undefined
        }
      },
    )
    return {
      newContributorLogins,
      newCommitContributors: results.filter((author) => author !== undefined),
    }
  }

  async resolveCommitish({
    repository,
    commitish,
  }: ResolveCommitishRequest): Promise<string> {
    if (commitish.startsWith('refs/heads/'))
      return stripBranchRefPrefix(commitish)
    if (commitish.startsWith('refs/tags/')) {
      try {
        return await this.resolveObject(repository, `${commitish}^{commit}`)
      } catch {
        this.logger.warning(
          `GitHub could not resolve ${commitish} to a commit SHA. Release Drafter will use the default branch.`,
        )
        return ''
      }
    }
    if (commitish.startsWith('refs/pull/')) {
      const match = /^refs\/pull\/(\d+)\/(head|merge)$/.exec(commitish)
      if (!match) {
        this.logger.warning(
          `${commitish} is not a supported pull request ref. Release Drafter will use the default branch.`,
        )
        return ''
      }
      try {
        const data: {
          repository?: {
            pullRequest?: {
              headRefOid?: string | null
              mergeCommit?: { oid?: string | null } | null
              potentialMergeCommit?: { oid?: string | null } | null
            } | null
          } | null
        } = await this.graphql(ResolvePullRequestCommitishDocument.toString(), {
          name: repository.name,
          owner: repository.owner,
          number: Number(match[1]),
        })
        const pullRequest = data.repository?.pullRequest
        const oid =
          match[2] === 'head'
            ? pullRequest?.headRefOid
            : (pullRequest?.potentialMergeCommit?.oid ??
              pullRequest?.mergeCommit?.oid)
        if (!oid)
          throw new Error(
            `Pull request #${match[1]} does not have a ${match[2]} commit`,
          )
        return oid
      } catch {
        this.logger.warning(
          `GitHub could not resolve ${commitish} to a commit SHA. Release Drafter will use the default branch.`,
        )
        return ''
      }
    }
    return commitish
  }

  private async resolveObject(
    repository: Repository,
    expression: string,
  ): Promise<string> {
    const data: {
      repository?: {
        object?: { __typename?: string; oid?: string } | null
      } | null
    } = await this.graphql(ResolveCommitishDocument.toString(), {
      name: repository.name,
      owner: repository.owner,
      expression,
    })
    if (
      data.repository?.object?.__typename !== 'Commit' ||
      !data.repository.object.oid
    ) {
      throw new Error(`${expression} does not point to a commit`)
    }
    return data.repository.object.oid
  }

  async createRelease({
    repository,
    payload,
  }: CreateReleaseRequest): Promise<Release> {
    // GitHub's GraphQL Mutation type has no release create/update mutations.
    const discussionCategoryName = this.toDiscussionCategoryName(payload)
    const response = await this.octokit.request(
      'POST /repos/{owner}/{repo}/releases',
      {
        owner: repository.owner,
        repo: repository.name,
        body: payload.body,
        draft: payload.draft,
        prerelease: payload.prerelease,
        make_latest: this.toMakeLatest(payload),
        ...(discussionCategoryName
          ? { discussion_category_name: discussionCategoryName }
          : {}),
        name: payload.name,
        tag_name: payload.tag,
        target_commitish: payload.targetCommitish,
      },
    )
    return normalizeRelease(response.data)
  }

  async updateRelease({
    repository,
    release,
    payload,
  }: UpdateReleaseRequest): Promise<Release> {
    const discussionCategoryName = this.toDiscussionCategoryName(payload)
    const response = await this.octokit.request(
      'PATCH /repos/{owner}/{repo}/releases/{release_id}',
      {
        owner: repository.owner,
        repo: repository.name,
        release_id: Number(release.id),
        body: payload.body,
        draft: payload.draft,
        prerelease: payload.prerelease,
        make_latest: this.toMakeLatest(payload),
        ...(discussionCategoryName
          ? { discussion_category_name: discussionCategoryName }
          : {}),
        ...(payload.name || release.name
          ? { name: payload.name || release.name || undefined }
          : {}),
        ...(payload.tag || release.tagName
          ? { tag_name: payload.tag || release.tagName }
          : {}),
        ...(payload.targetCommitish
          ? { target_commitish: payload.targetCommitish }
          : {}),
      },
    )
    return normalizeRelease(response.data)
  }

  async uploadReleaseAssets(params: UploadReleaseAssetsRequest): Promise<void> {
    await uploadGitHubReleaseAssets({
      ...params,
      octokit: this.octokit,
      logger: this.logger,
    })
  }

  private toMakeLatest(payload: ReleasePayload): 'true' | 'false' | 'legacy' {
    if (payload.prerelease) return 'false'
    if (payload.makeLatest === 'legacy') return 'legacy'
    return payload.makeLatest ? 'true' : 'false'
  }

  private toDiscussionCategoryName(
    payload: ReleasePayload,
  ): string | undefined {
    const categoryName = payload.discussionCategoryName?.trim()
    if (!categoryName || payload.draft) return undefined
    return categoryName
  }

  async getRepositoryConfig(request: RepositoryConfigRequest): Promise<string> {
    return fetchGitHubRepositoryConfig(this.octokit, request)
  }
}

export const createGitHubAdapter = (
  options: GitHubAdapterOptions,
): GitHubAdapter => new GitHubAdapter(options)
export const GITHUB_ADAPTER_PACKAGE_NAME =
  '@release-drafter/github-adapter' as const
