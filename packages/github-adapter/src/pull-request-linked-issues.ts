import type { Issue, Logger, Repository } from '@release-drafter/core'
import { FindPullRequestLinkedIssuesDocument } from './types/github.graphql.generated.ts'
import type { GraphLinkedIssue } from './types/github.ts'
import { normalizeIssue } from './utils/normalize.ts'
import type { GitHubOctokit } from './utils/octokit.ts'

export type PullRequestLinkedIssuesConnection = {
  pageInfo: {
    hasNextPage: boolean
    endCursor?: string | null
  }
  nodes?: Array<GraphLinkedIssue | null> | null
}

/**
 * Recovers partial GraphQL responses when every reported error is a
 * `FORBIDDEN` or `NOT_FOUND` on an individual linked issue node (for example,
 * a cross-repository issue in a private repository the token cannot read).
 */
export const recoverPartialLinkedIssuesData = <T>(
  error: unknown,
  isSkippedNodeError: (data: T, path: readonly unknown[]) => boolean,
): T | undefined => {
  if (typeof error !== 'object' || error === null || !('errors' in error))
    return undefined
  const { errors, data } = error as { errors?: unknown; data?: T | null }
  if (!Array.isArray(errors) || errors.length === 0 || !data) return undefined
  const onlyInaccessibleIssues = errors.every((entry) => {
    if (typeof entry !== 'object' || entry === null) return false
    const { type, path } = entry as { type?: unknown; path?: unknown }
    return (
      (type === 'FORBIDDEN' || type === 'NOT_FOUND') &&
      Array.isArray(path) &&
      isSkippedNodeError(data, path)
    )
  })
  if (!onlyInaccessibleIssues) return undefined
  return data
}

export const extractNormalizedIssues = (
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

const isPaginatedSkippedNodeError = (
  data: PaginatedLinkedIssuesData,
  path: readonly unknown[],
) => {
  if (
    path[0] !== 'repository' ||
    path[1] !== 'pullRequest' ||
    path[2] !== 'closingIssuesReferences' ||
    path[3] !== 'nodes' ||
    typeof path[4] !== 'number' ||
    !Number.isInteger(path[4]) ||
    path[4] < 0
  ) {
    return false
  }
  const nodes = data.repository?.pullRequest?.closingIssuesReferences?.nodes
  return (
    Array.isArray(nodes) && path[4] < nodes.length && nodes[path[4]] == null
  )
}

/** Lists closing linked issues for a pull request using paginated GraphQL. */
export const findGitHubPullRequestLinkedIssues = async (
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
          isPaginatedSkippedNodeError,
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
