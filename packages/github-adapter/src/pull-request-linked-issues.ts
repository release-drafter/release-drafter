import type { Issue, Logger, Repository } from '@release-drafter/core'
import {
  findErroredPullRequestNumbers,
  loadPullRequestConnection,
  wrapPullRequestResourceError,
} from './pull-request-connection.ts'
import { FindPullRequestLinkedIssuesDocument } from './types/github.graphql.generated.ts'
import type { GraphLinkedIssue, GraphPullRequest } from './types/github.ts'
import {
  buildBatchedPullRequestQuery,
  GRAPHQL_NODE_LIMIT_BUDGET,
  recoverPartialGraphqlData,
} from './utils/graphql.ts'
import { normalizeIssue } from './utils/normalize.ts'
import type { GitHubOctokit } from './utils/octokit.ts'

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

type BatchedLinkedIssuesData = {
  repository?: Record<
    string,
    {
      closingIssuesReferences?: PullRequestLinkedIssuesConnection | null
    } | null
  > | null
}

type PullRequestLinkedIssuesConnection = {
  pageInfo: {
    hasNextPage: boolean
    endCursor?: string | null
  }
  nodes?: Array<GraphLinkedIssue | null> | null
}

const isSkippedLinkedIssueNodeError = (
  repository:
    | Record<
        string,
        {
          closingIssuesReferences?: PullRequestLinkedIssuesConnection | null
        } | null
      >
    | null
    | undefined,
  path: readonly unknown[],
  matchesPullRequestSegment: (segment: string) => boolean,
): boolean => {
  if (
    path[0] !== 'repository' ||
    typeof path[1] !== 'string' ||
    !matchesPullRequestSegment(path[1]) ||
    path[2] !== 'closingIssuesReferences' ||
    path[3] !== 'nodes' ||
    typeof path[4] !== 'number' ||
    !Number.isInteger(path[4]) ||
    path[4] < 0
  ) {
    return false
  }
  const nodes = repository?.[path[1]]?.closingIssuesReferences?.nodes
  return (
    Array.isArray(nodes) && path[4] < nodes.length && nodes[path[4]] == null
  )
}

/**
 * Recovers partial GraphQL responses when every reported error is a
 * `FORBIDDEN` or `NOT_FOUND` on an individual linked issue node (for example,
 * a cross-repository issue in a private repository the token cannot read).
 */
const recoverPartialLinkedIssuesData = <
  T extends {
    repository?: Record<
      string,
      {
        closingIssuesReferences?: PullRequestLinkedIssuesConnection | null
      } | null
    > | null
  },
>(
  error: unknown,
  matchesPullRequestSegment: (segment: string) => boolean,
): T | undefined => {
  const recovered = recoverPartialGraphqlData<T>(
    error,
    ({ type, path }, data) =>
      Boolean(data) &&
      (type === 'FORBIDDEN' || type === 'NOT_FOUND') &&
      Array.isArray(path) &&
      isSkippedLinkedIssueNodeError(
        data?.repository,
        path,
        matchesPullRequestSegment,
      ),
  )
  return recovered?.data ?? undefined
}

const extractNormalizedIssues = (
  nodes: Array<GraphLinkedIssue | null> | null | undefined,
): { issues: Issue[]; skippedCount: number } => {
  const issues: Issue[] = []
  let skippedCount = 0
  for (const node of nodes ?? []) {
    if (!node) {
      skippedCount += 1
      continue
    }
    const normalized = normalizeIssue(node)
    if (normalized) {
      issues.push(normalized)
    } else {
      skippedCount += 1
    }
  }
  return { issues, skippedCount }
}

type PaginatedLinkedIssuesData = {
  repository?: {
    pullRequest?: {
      closingIssuesReferences?: PullRequestLinkedIssuesConnection | null
    } | null
  } | null
}

/** Lists closing linked issues for a pull request using paginated GraphQL. */
const findGitHubPullRequestLinkedIssues = async (
  graphql: GitHubOctokit['graphql'],
  params: {
    repository: Repository
    number: number
    withIssueBody: boolean
    initialCursor?: string | null
    logger?: Logger
  },
): Promise<Issue[]> => {
  const issues: Issue[] = []
  let cursor: string | null = params.initialCursor ?? null
  let shouldContinue = true
  let totalSkipped = 0
  while (shouldContinue) {
    let data: PaginatedLinkedIssuesData
    try {
      data = await graphql(FindPullRequestLinkedIssuesDocument.toString(), {
        name: params.repository.name,
        owner: params.repository.owner,
        number: params.number,
        cursor,
        withIssueBody: params.withIssueBody,
      })
    } catch (error) {
      const recovered =
        recoverPartialLinkedIssuesData<PaginatedLinkedIssuesData>(
          error,
          (segment) => segment === 'pullRequest',
        )
      if (!recovered) throw error
      data = recovered
    }
    const closingIssues = data.repository?.pullRequest?.closingIssuesReferences
    if (!closingIssues) {
      throw new Error(
        'Query returned no pull request closing issues connection',
      )
    }
    const extracted = extractNormalizedIssues(closingIssues.nodes)
    issues.push(...extracted.issues)
    totalSkipped += extracted.skippedCount
    if (
      closingIssues.pageInfo.hasNextPage &&
      !closingIssues.pageInfo.endCursor
    ) {
      throw new Error(
        'Query returned no end cursor for the next pull request closing issues page',
      )
    }
    cursor = closingIssues.pageInfo.endCursor ?? null
    shouldContinue = closingIssues.pageInfo.hasNextPage && Boolean(cursor)
  }
  if (totalSkipped > 0) {
    params.logger?.warning(
      `Skipped ${totalSkipped} inaccessible or incomplete linked issue${totalSkipped === 1 ? '' : 's'} for pull request #${params.number}.`,
    )
  }
  return issues
}

const fetchLinkedIssuesBatch = async (params: {
  graphql: GitHubOctokit['graphql']
  logger: Logger
  repository: Repository
  numbers: readonly number[]
  withIssueBody: boolean
}): Promise<Array<{ number: number; items: Issue[]; nextCursor?: string }>> => {
  const { graphql, logger, repository, numbers, withIssueBody } = params
  const { query, variables } = buildBatchedPullRequestQuery({
    operationName: 'findPullRequestsLinkedIssues',
    repository,
    numbers,
    extraParams: ['$withIssueBody: Boolean!'],
    extraVariables: { withIssueBody },
    selection: `closingIssuesReferences(first: ${LINKED_ISSUES_PAGE_SIZE}) { pageInfo { hasNextPage endCursor } nodes { number title url body @include(if: $withIssueBody) createdAt closedAt repository { nameWithOwner } author { __typename login url } labels(first: ${LINKED_ISSUE_LABELS_LIMIT}) { nodes { name } } } }`,
  })
  let data: BatchedLinkedIssuesData
  try {
    data = await graphql(query, variables)
  } catch (error) {
    const recovered = recoverPartialLinkedIssuesData<BatchedLinkedIssuesData>(
      error,
      (segment) => /^pr\d+$/.test(segment),
    )
    if (recovered) {
      data = recovered
    } else {
      const failedNumbers = findErroredPullRequestNumbers(error, numbers)
      throw wrapPullRequestResourceError(
        'linked issues',
        failedNumbers.length > 0 ? failedNumbers : numbers,
        error,
      )
    }
  }
  return numbers.map((number, index) => {
    const closingIssues =
      data?.repository?.[`pr${index}`]?.closingIssuesReferences
    if (!closingIssues) {
      throw wrapPullRequestResourceError(
        'linked issues',
        [number],
        new Error('Query returned no pull request closing issues connection'),
      )
    }
    const { issues: items, skippedCount } = extractNormalizedIssues(
      closingIssues.nodes,
    )
    if (skippedCount > 0) {
      logger.warning(
        `Skipped ${skippedCount} inaccessible or incomplete linked issue${skippedCount === 1 ? '' : 's'} for pull request #${number}.`,
      )
    }
    if (closingIssues.pageInfo.hasNextPage) {
      if (!closingIssues.pageInfo.endCursor) {
        throw wrapPullRequestResourceError(
          'linked issues',
          [number],
          new Error(
            'Query returned no end cursor for the next pull request closing issues page',
          ),
        )
      }
      return { number, items, nextCursor: closingIssues.pageInfo.endCursor }
    }
    return { number, items }
  })
}

export const loadGitHubLinkedIssues = (params: {
  graphql: GitHubOctokit['graphql']
  logger: Logger
  repository: Repository
  pullRequests: readonly GraphPullRequest[]
  withIssueBody: boolean
  concurrency: number
}): Promise<Map<string, Issue[]>> =>
  loadPullRequestConnection({
    repository: params.repository,
    pullRequests: params.pullRequests,
    batchSize: LINKED_ISSUES_BATCH_SIZE,
    concurrency: params.concurrency,
    resource: 'linked issues',
    fetchFirstPageBatch: (chunk) =>
      fetchLinkedIssuesBatch({
        graphql: params.graphql,
        logger: params.logger,
        repository: params.repository,
        numbers: chunk,
        withIssueBody: params.withIssueBody,
      }),
    fetchRemainingPages: (number, nextCursor) =>
      findGitHubPullRequestLinkedIssues(params.graphql, {
        repository: params.repository,
        number,
        withIssueBody: params.withIssueBody,
        initialCursor: nextCursor,
        logger: params.logger,
      }),
  })
