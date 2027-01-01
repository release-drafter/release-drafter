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
import { noopLogger, stripBranchRefPrefix } from '@release-drafter/core'
import {
  createEmptyChangeSet,
  validatePullRequestMetadata,
} from '@release-drafter/core/adapter'
import { findGitHubClosedIssues } from './closed-issues.ts'
import {
  backfillRecentPullRequestAssociations,
  findContradictoryCommitAssociations,
  findMatchingRecentMergedPullRequests,
  hasPullRequestAssociation,
  mergeGraphPullRequest,
  mergeStackPullRequestAssociations,
  performFinalAssociationRefresh,
  RECENT_PULL_REQUEST_LOOKBACK,
  waitForCommitAssociations,
} from './commit-associations.ts'
import { hydrateGitHubComparisonCommits } from './commit-hydration.ts'
import { findGitHubNewContributors } from './new-contributors.ts'
import {
  findGitHubPullRequestChangedFiles,
  loadGitHubChangedFiles,
} from './pull-request-files.ts'
import { loadGitHubLinkedIssues } from './pull-request-linked-issues.ts'
import {
  discoverGitHubPullRequestStacks,
  pullRequestKey,
} from './pull-request-stacks.ts'
import { uploadGitHubReleaseAssets } from './release-assets.ts'
import { fetchGitHubRepositoryConfig } from './repository-config.ts'
import {
  ResolveCommitishDocument,
  ResolvePullRequestCommitishDocument,
} from './types/github.graphql.generated.ts'
import type {
  GitHubAdapterOptions,
  GraphCommit,
  GraphPullRequest,
  RepositoryConfigRequest,
} from './types/github.ts'
import {
  normalizeCommit,
  normalizePullRequest,
  normalizeRelease,
} from './utils/normalize.ts'
import {
  createGitHubGraphql,
  createGitHubOctokit,
  deriveEndpoints,
  type GitHubOctokit,
} from './utils/octokit.ts'

const RELEASE_COUNT_LIMIT = 1000
const DEFAULT_CONCURRENCY = 5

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
    this.graphql =
      options.graphql ?? createGitHubGraphql(this.octokit, this.graphqlUrl)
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
      const issues = params.includeIssues
        ? await findGitHubClosedIssues({
            graphql: this.graphql,
            logger: this.logger,
            request: params,
            since: effectiveSince,
          })
        : undefined
      return createEmptyChangeSet({
        includeIssues: params.includeIssues,
        issues,
        includeEmptyNewCommitContributors: params.includeIssues,
      })
    }
    const comparisonOids = comparisonCommits.map((commit) => commit.sha)

    const graphCommits = await hydrateGitHubComparisonCommits({
      graphql: this.graphql,
      request: params,
      comparisonCommits,
      concurrency: DEFAULT_CONCURRENCY,
    })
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
      matchingRecentPullRequests = await findMatchingRecentMergedPullRequests({
        graphql: this.graphql,
        request: params,
        comparisonOids: comparisonOidSet,
        baseRefName,
      })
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

      const contradictoryAssociations = findContradictoryCommitAssociations(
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
      let refreshedAssociations = false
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
          refreshedAssociations = true
          emptyAssociationsCanBeClassifiedAsUnassociated =
            await performFinalAssociationRefresh({
              graphql: this.graphql,
              logger: this.logger,
              request: params,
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
        refreshedAssociations = true
        emptyAssociationsCanBeClassifiedAsUnassociated =
          await waitForCommitAssociations({
            graphql: this.graphql,
            logger: this.logger,
            request: params,
            commits: orderedGraphCommits,
            contradictoryAssociations,
          })
      }

      if (refreshedAssociations) {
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
    }

    const initiallyEmptyCommitOids = new Set(
      orderedGraphCommits
        .filter((commit) => !hasPullRequestAssociation(commit))
        .map((commit) => commit.oid),
    )
    // Merge stack-ordered PRs before recent-PR backfill so empty merge commits
    // preserve stack position order rather than UPDATED_AT DESC order, while
    // still appending any confirmed recent PR missing from stack hydration.
    mergeStackPullRequestAssociations(commitsByOid, stackPullRequests)
    if (!isPullRequestRef) {
      backfillRecentPullRequestAssociations(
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
      pullRequestsByKey.set(
        key,
        existing
          ? mergeGraphPullRequest(existing, pullRequest, preferIncoming)
          : pullRequest,
      )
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
        ? loadGitHubChangedFiles({
            graphql: this.graphql,
            repository,
            pullRequests: graphPullRequests,
            concurrency: this.changedFilesConcurrency,
          })
        : Promise.resolve(new Map<string, string[]>()),
      params.includeLinkedIssues
        ? loadGitHubLinkedIssues({
            graphql: this.graphql,
            logger: this.logger,
            repository,
            pullRequests: graphPullRequests,
            withIssueBody: params.issueFields?.body ?? true,
            concurrency: DEFAULT_CONCURRENCY,
          })
        : Promise.resolve(new Map<string, Issue[]>()),
      params.includeNewContributors
        ? findGitHubNewContributors({
            graphql: this.graphql,
            octokit: this.octokit,
            logger: this.logger,
            concurrency: this.contributorConcurrency,
            request: params,
            pullRequests: graphPullRequests,
            commits,
          })
        : Promise.resolve({
            newContributorLogins: new Set<string>(),
            newCommitContributors: [] as NonNullable<
              ChangeSet['newCommitContributors']
            >,
          }),
      params.includeIssues
        ? findGitHubClosedIssues({
            graphql: this.graphql,
            logger: this.logger,
            request: params,
            since: effectiveSince,
          })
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
    return validatePullRequestMetadata({
      label: `Pull request #${number}`,
      number,
      title: response.data.title,
      baseRefName: response.data.base?.ref,
      baseFieldLabel: 'base branch',
      labels: response.data.labels,
    })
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
