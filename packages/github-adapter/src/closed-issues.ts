import type { FindChangesRequest, Issue, Logger } from '@release-drafter/core'
import { collectClosedIssuesInWindow } from '@release-drafter/core/adapter'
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
  const repositoryName = `${request.repository.owner}/${request.repository.name}`
  return collectClosedIssuesInWindow({
    since,
    until: request.until,
    baseRef: request.comparison.baseRef,
    logger,
    loadIssues: async (window) => {
      const collected: GraphIssue[] = []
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
          since: window.since,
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
          collected.push(node)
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

      return collected
    },
    getClosedAt: (issue) => issue.closedAt,
    normalize: (issue) => normalizeIssue(issue, repositoryName),
  })
}
