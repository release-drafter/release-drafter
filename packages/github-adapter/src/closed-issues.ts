import {
  type FindChangesRequest,
  type Issue,
  isEmptyTimestampWindow,
  isTimestampInWindow,
  type Logger,
} from '@release-drafter/core'
import { compareIssuesStably } from '@release-drafter/core/adapter'
import { FindClosedIssuesDocument } from './types/github.graphql.generated.ts'
import type { GraphIssue } from './types/github.ts'
import { GRAPHQL_NODE_LIMIT_BUDGET } from './utils/graphql.ts'
import { normalizeIssue } from './utils/normalize.ts'
import type { GitHubOctokit } from './utils/octokit.ts'

const CLOSED_ISSUES_PAGE_SIZE = Math.min(
  100,
  Math.max(1, Math.floor(GRAPHQL_NODE_LIMIT_BUDGET / 101)),
)
const CLOSED_ISSUES_MAX_PAGES = 20

export const findGitHubClosedIssues = async (params: {
  graphql: GitHubOctokit['graphql']
  logger: Logger
  request: FindChangesRequest
  since: string | undefined
}): Promise<Issue[]> => {
  const { graphql, logger, request, since } = params
  if (!since) {
    logger.warning(
      `Skipping closed issues because no baseline timestamp could be determined for ${request.comparison.baseRef}.`,
    )
    return []
  }
  const window = { since, until: request.until }
  if (isEmptyTimestampWindow(window)) return []
  const repositoryName = `${request.repository.owner}/${request.repository.name}`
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
    } = await graphql(FindClosedIssuesDocument.toString(), {
      name: request.repository.name,
      owner: request.repository.owner,
      cursor,
      limit: CLOSED_ISSUES_PAGE_SIZE,
      since,
      withIssueBody: request.issueFields?.body ?? true,
      withIssueURL: request.issueFields?.url ?? true,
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
      logger.warning(
        `Closed issues query reached the ${CLOSED_ISSUES_MAX_PAGES} page limit. Some older closed issues may be omitted.`,
      )
      break
    }
    cursor = connection.pageInfo.endCursor
  }

  return [...issuesByNumber.values()].sort(compareIssuesStably)
}
