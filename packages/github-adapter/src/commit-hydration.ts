import type { FindChangesRequest } from '@release-drafter/core'
import { mapConcurrent } from '@release-drafter/core/adapter'
import {
  clampPullRequestLimit,
  maxCommitBatchSizeByNodeLimit,
} from './commit-associations.ts'
import {
  HydrateComparisonCommitsByIdsDocument,
  HydrateComparisonCommitsDocument,
} from './types/github.graphql.generated.ts'
import type { GraphCommit } from './types/github.ts'
import {
  chunkItems,
  recoverPartialGraphqlData,
  toPullRequestFieldVariables,
} from './utils/graphql.ts'
import type { GitHubOctokit } from './utils/octokit.ts'

const COMMIT_HYDRATION_BATCH_SIZE = 50

const recoverPartialCommitNodes = (
  error: unknown,
): Array<(GraphCommit & { __typename?: string }) | null> | undefined => {
  const recovered = recoverPartialGraphqlData<{
    nodes?: Array<(GraphCommit & { __typename?: string }) | null> | null
  }>(
    error,
    ({ type, path }) =>
      type === 'NOT_FOUND' && Array.isArray(path) && path[0] === 'nodes',
  )
  return recovered ? (recovered.data?.nodes ?? []) : undefined
}

const hydrateComparisonCommitsByNodeIds = async (params: {
  graphql: GitHubOctokit['graphql']
  request: FindChangesRequest
  comparisonOids: string[]
  nodeIds: string[]
  concurrency: number
}): Promise<GraphCommit[]> => {
  const { graphql, request, comparisonOids, nodeIds, concurrency } = params
  const needed = new Set(comparisonOids)
  const found = new Map<string, GraphCommit>()
  const pullRequestLimit = clampPullRequestLimit(request.pullRequestLimit)
  const batchSize = Math.min(
    Math.max(1, request.historyLimit),
    COMMIT_HYDRATION_BATCH_SIZE,
    maxCommitBatchSizeByNodeLimit(pullRequestLimit),
  )
  const chunks = chunkItems(nodeIds, batchSize)
  const pages = await mapConcurrent(chunks, concurrency, async (ids) => {
    try {
      const data: {
        nodes?: Array<(GraphCommit & { __typename?: string }) | null> | null
      } = await graphql(HydrateComparisonCommitsByIdsDocument.toString(), {
        ids,
        pullRequestLimit,
        ...toPullRequestFieldVariables(request.pullRequestFields),
      })
      return data.nodes ?? []
    } catch (error) {
      const partialNodes = recoverPartialCommitNodes(error)
      if (partialNodes) return partialNodes
      throw error
    }
  })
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

const hydrateComparisonCommitsByHistory = async (params: {
  graphql: GitHubOctokit['graphql']
  request: FindChangesRequest
  comparisonOids: string[]
}): Promise<GraphCommit[]> => {
  const { graphql, request, comparisonOids } = params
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
    } = await graphql(HydrateComparisonCommitsDocument.toString(), {
      name: request.repository.name,
      owner: request.repository.owner,
      headRef: `${request.comparison.headRef}^{commit}`,
      cursor,
      historyLimit: Math.min(Math.max(1, request.historyLimit), 100),
      pullRequestLimit: clampPullRequestLimit(request.pullRequestLimit),
      ...toPullRequestFieldVariables(request.pullRequestFields),
    })
    const object = data.repository?.object
    if (object?.__typename !== 'Commit' || !object.history) {
      throw new Error(
        `GitHub GraphQL head ref ${request.comparison.headRef} did not resolve to a commit`,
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

export const hydrateGitHubComparisonCommits = async (params: {
  graphql: GitHubOctokit['graphql']
  request: FindChangesRequest
  comparisonCommits: ReadonlyArray<{ sha: string; nodeId?: string }>
  concurrency: number
}): Promise<GraphCommit[]> => {
  const { graphql, request, comparisonCommits, concurrency } = params
  const nodeIds = comparisonCommits.flatMap((commit) =>
    commit.nodeId ? [commit.nodeId] : [],
  )
  const comparisonOids = comparisonCommits.map((commit) => commit.sha)
  if (nodeIds.length === comparisonCommits.length) {
    const commits = await hydrateComparisonCommitsByNodeIds({
      graphql,
      request,
      comparisonOids,
      nodeIds,
      concurrency,
    })
    const commitsByOid = new Map(commits.map((commit) => [commit.oid, commit]))
    const missingOids = comparisonOids.filter((oid) => !commitsByOid.has(oid))
    if (missingOids.length === 0) return commits
    const fallbackCommits = await hydrateComparisonCommitsByHistory({
      graphql,
      request,
      comparisonOids: missingOids,
    })
    for (const commit of fallbackCommits) {
      commitsByOid.set(commit.oid, commit)
    }
    return [...commitsByOid.values()]
  }
  return hydrateComparisonCommitsByHistory({
    graphql,
    request,
    comparisonOids,
  })
}
