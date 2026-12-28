import type { FindChangesRequest, Logger } from '@release-drafter/core'
import { pullRequestKey } from './pull-request-stacks.ts'
import {
  FindRecentMergedPullRequestsDocument,
  PollCommitAssociationsDocument,
} from './types/github.graphql.generated.ts'
import type { GraphCommit, GraphPullRequest } from './types/github.ts'
import {
  chunkItems,
  GRAPHQL_NODE_LIMIT_BUDGET,
  toPullRequestFieldVariables,
} from './utils/graphql.ts'
import type { GitHubOctokit } from './utils/octokit.ts'
import { sleep } from './utils/sleep.ts'

export const RECENT_PULL_REQUEST_LOOKBACK = 5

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

export const clampPullRequestLimit = (pullRequestLimit: number) =>
  Math.min(Math.max(1, pullRequestLimit), 100)

export const maxCommitBatchSizeByNodeLimit = (pullRequestLimit: number) =>
  Math.max(
    1,
    Math.floor(GRAPHQL_NODE_LIMIT_BUDGET / (101 + pullRequestLimit * 101)),
  )

export const hasPullRequestAssociation = (commit: GraphCommit) =>
  (commit.associatedPullRequests?.totalCount ?? 0) > 0 ||
  (commit.associatedPullRequests?.nodes?.length ?? 0) > 0

type AssociationRefreshResult = {
  newlyAssociatedCount: number
  missingNodeIds: string[]
}

export type ContradictoryCommitAssociation = {
  commit: GraphCommit
  expectedPullRequestKeys: ReadonlySet<string>
}

const pullRequestKeysForCommit = (commit: GraphCommit) =>
  new Set(
    (commit.associatedPullRequests?.nodes ?? []).flatMap((pullRequest) =>
      pullRequest ? [pullRequestKey(pullRequest)] : [],
    ),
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

const groupPullRequestsByMergeOid = (
  pullRequests: readonly GraphPullRequest[],
): Map<string, GraphPullRequest[]> => {
  const byMergeOid = new Map<string, GraphPullRequest[]>()
  for (const pullRequest of pullRequests) {
    const mergeCommitOid = pullRequest.mergeCommit?.oid
    if (!mergeCommitOid) continue
    const existing = byMergeOid.get(mergeCommitOid)
    if (existing) existing.push(pullRequest)
    else byMergeOid.set(mergeCommitOid, [pullRequest])
  }
  return byMergeOid
}

export const mergeGraphPullRequest = (
  existing: GraphPullRequest,
  incoming: GraphPullRequest,
  preferIncoming: boolean,
): GraphPullRequest => {
  if (existing.merged && !incoming.merged) return existing
  if (
    (!existing.merged && incoming.merged) ||
    (preferIncoming && incoming.merged)
  ) {
    return {
      ...existing,
      ...incoming,
      mergeCommit: incoming.mergeCommit?.oid
        ? incoming.mergeCommit
        : existing.mergeCommit,
    }
  }
  if (!existing.mergeCommit?.oid && incoming.mergeCommit?.oid) {
    return { ...existing, mergeCommit: incoming.mergeCommit }
  }
  return existing
}

/**
 * Checks a small, fresh PR-table window for merge commits present in the
 * comparison.
 */
export const findMatchingRecentMergedPullRequests = async (params: {
  graphql: GitHubOctokit['graphql']
  request: FindChangesRequest
  comparisonOids: ReadonlySet<string>
  baseRefName: string | null
}): Promise<GraphPullRequest[]> => {
  const { graphql, request, comparisonOids, baseRefName } = params
  const data: {
    repository?: {
      pullRequests?: {
        nodes?: Array<GraphPullRequest | null> | null
      } | null
    } | null
  } = await graphql(FindRecentMergedPullRequestsDocument.toString(), {
    name: request.repository.name,
    owner: request.repository.owner,
    baseRefName,
    limit: RECENT_PULL_REQUEST_LOOKBACK,
    ...toPullRequestFieldVariables(request.pullRequestFields),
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
export const findContradictoryCommitAssociations = (
  matchingPullRequests: readonly GraphPullRequest[],
  commitsByOid: ReadonlyMap<string, GraphCommit>,
  stackEquivalenceByCommitAndPr: ReadonlyMap<string, ReadonlySet<string>>,
): ContradictoryCommitAssociation[] => {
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

const refreshCommitAssociations = async (params: {
  graphql: GitHubOctokit['graphql']
  request: FindChangesRequest
  commits: GraphCommit[]
  commitsById: ReadonlyMap<string, GraphCommit>
  signal?: AbortSignal
}): Promise<AssociationRefreshResult> => {
  const { graphql, request, commits, commitsById, signal } = params
  let newlyAssociatedCount = 0
  const nodeIds = commits.flatMap((commit) => (commit.id ? [commit.id] : []))
  const returnedNodeIds = new Set<string>()
  const pullRequestLimit = clampPullRequestLimit(request.pullRequestLimit)
  const batchSize = Math.min(
    ASSOCIATION_POLL_BATCH_SIZE,
    maxCommitBatchSizeByNodeLimit(pullRequestLimit),
  )
  for (const ids of chunkItems(nodeIds, batchSize)) {
    const data: {
      nodes?: Array<{
        id?: string
        associatedPullRequests?: GraphCommit['associatedPullRequests']
      } | null> | null
    } = await graphql(PollCommitAssociationsDocument.toString(), {
      ids,
      pullRequestLimit,
      ...toPullRequestFieldVariables(request.pullRequestFields),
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

export const performFinalAssociationRefresh = async (params: {
  graphql: GitHubOctokit['graphql']
  logger: Logger
  request: FindChangesRequest
  commits: GraphCommit[]
  commitsById: ReadonlyMap<string, GraphCommit>
  reason: string
}) => {
  const { graphql, logger, request, commits, commitsById, reason } = params
  const commitsWithNodeIds = commits.filter((commit) => commit.id).length
  if (commitsWithNodeIds !== commits.length) {
    const missingNodeIdCount = commits.length - commitsWithNodeIds
    logger.warning(
      `GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? '' : 's'}. Release Drafter cannot perform the final association refresh, so those commits will be omitted.`,
    )
    return false
  }

  logger.info(
    `${reason} Waiting ${ASSOCIATION_SETTLING_DELAY_MS / 1000} seconds before one final refresh of ${commits.length} possible sibling or direct commit${commits.length === 1 ? '' : 's'}.`,
  )
  await sleep(ASSOCIATION_SETTLING_DELAY_MS)
  const finalRefreshSignal = AbortSignal.timeout(ASSOCIATION_POLL_INTERVAL_MS)
  let finalRefresh: AssociationRefreshResult
  try {
    finalRefresh = await refreshCommitAssociations({
      graphql,
      request,
      commits,
      commitsById,
      signal: finalRefreshSignal,
    })
  } catch (error) {
    if (finalRefreshSignal.aborted) {
      logger.warning(
        `GitHub's final association refresh exceeded ${ASSOCIATION_POLL_INTERVAL_MS / 1000} seconds. Release Drafter cannot safely classify the remaining empty associations.`,
      )
      return false
    }
    throw error
  }
  if (finalRefresh.missingNodeIds.length > 0) {
    logger.warning(
      `GitHub omitted ${finalRefresh.missingNodeIds.length} commit${finalRefresh.missingNodeIds.length === 1 ? '' : 's'} from the final association response. Release Drafter cannot safely classify their empty associations.`,
    )
    return false
  }
  logger.debug(
    `Final association refresh found ${finalRefresh.newlyAssociatedCount} newly associated commit${finalRefresh.newlyAssociatedCount === 1 ? '' : 's'}.`,
  )
  return true
}

/**
 * Polls only commits whose associations were initially empty. The loop starts
 * only after the recent PR check proves a contradiction, and the caller may
 * classify empty results as unassociated only when the contradiction clears.
 */
export const waitForCommitAssociations = async (params: {
  graphql: GitHubOctokit['graphql']
  logger: Logger
  request: FindChangesRequest
  commits: GraphCommit[]
  contradictoryAssociations: ContradictoryCommitAssociation[]
}): Promise<boolean> => {
  const { graphql, logger, request, commits, contradictoryAssociations } =
    params
  const commitsById = new Map(
    commits.flatMap((commit) =>
      commit.id ? ([[commit.id, commit]] as const) : [],
    ),
  )
  const missingNodeIdCount = commits.filter(
    (commit) => !hasPullRequestAssociation(commit) && !commit.id,
  ).length
  if (missingNodeIdCount > 0) {
    logger.warning(
      `GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? '' : 's'}. Release Drafter cannot poll their pull request associations safely, so those commits will be omitted.`,
    )
    return false
  }

  logger.info(
    `GitHub returned contradictory pull request data for ${contradictoryAssociations.length} merge commit${contradictoryAssociations.length === 1 ? '' : 's'}. Polling commit associations for up to ${ASSOCIATION_POLL_TIMEOUT_MS / 1000} seconds before classifying individual commits.`,
  )
  const pollingDeadline = Date.now() + ASSOCIATION_POLL_TIMEOUT_MS
  logger.debug(
    `Waiting ${ASSOCIATION_INITIAL_QUIET_PERIOD_MS / 1000} seconds before the first association refresh.`,
  )
  await sleep(ASSOCIATION_INITIAL_QUIET_PERIOD_MS)

  for (let attempt = 1; attempt <= ASSOCIATION_POLL_ATTEMPTS; attempt += 1) {
    if (attempt > 1 && Date.now() >= pollingDeadline) break
    const unresolvedContradictions = contradictoryAssociations.filter(
      (contradiction) => !hasExpectedPullRequestAssociation(contradiction),
    )
    logger.debug(
      `Refreshing ${unresolvedContradictions.length} contradictory merge commit association${unresolvedContradictions.length === 1 ? '' : 's'} (attempt ${attempt}).`,
    )
    const remainingMilliseconds = pollingDeadline - Date.now()
    if (remainingMilliseconds <= 0) break
    let refresh: AssociationRefreshResult
    try {
      refresh = await refreshCommitAssociations({
        graphql,
        request,
        commits: unresolvedContradictions.map(({ commit }) => commit),
        commitsById,
        signal: AbortSignal.timeout(remainingMilliseconds),
      })
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'AbortError' || Date.now() >= pollingDeadline)
      ) {
        logger.warning(
          `GitHub commit association polling exceeded the ${ASSOCIATION_POLL_TIMEOUT_MS / 1000}-second limit. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`,
        )
        return false
      }
      throw error
    }
    if (refresh.missingNodeIds.length > 0) {
      logger.warning(
        `GitHub omitted ${refresh.missingNodeIds.length} contradictory merge commit${refresh.missingNodeIds.length === 1 ? '' : 's'} from the association response. Release Drafter cannot continue polling safely.`,
      )
      return false
    }
    logger.debug(
      `Association refresh found ${refresh.newlyAssociatedCount} newly associated commit${refresh.newlyAssociatedCount === 1 ? '' : 's'}.`,
    )

    if (contradictoryAssociations.every(hasExpectedPullRequestAssociation)) {
      const unresolvedSiblingCandidates = [...commitsById.values()].filter(
        (commit) => !hasPullRequestAssociation(commit),
      )
      logger.info(
        `GitHub's delayed merge commit association became available after ${attempt} refresh attempt${attempt === 1 ? '' : 's'}.`,
      )
      if (unresolvedSiblingCandidates.length > 0) {
        const finalRefreshCompleted = await performFinalAssociationRefresh({
          graphql,
          logger,
          request,
          commits: unresolvedSiblingCandidates,
          commitsById,
          reason:
            'The contradictory merge commit association is now available.',
        })
        if (!finalRefreshCompleted) return false
      }
      logger.info(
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
      logger.debug(
        `Merge commit associations are still delayed; retrying in ${delayMilliseconds / 1000} seconds.`,
      )
      await sleep(delayMilliseconds)
    }
  }

  logger.warning(
    `GitHub still returned contradictory pull request data after ${ASSOCIATION_POLL_TIMEOUT_MS / 1000} seconds. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`,
  )
  return false
}

export const backfillRecentPullRequestAssociations = (
  commitsByOid: ReadonlyMap<string, GraphCommit>,
  pullRequests: GraphPullRequest[],
  initiallyEmptyCommitOids: ReadonlySet<string>,
) => {
  for (const [
    mergeCommitOid,
    matchingPullRequests,
  ] of groupPullRequestsByMergeOid(pullRequests)) {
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

export const mergeStackPullRequestAssociations = (
  commitsByOid: ReadonlyMap<string, GraphCommit>,
  pullRequests: readonly GraphPullRequest[],
) => {
  if (pullRequests.length === 0) return
  for (const [mergeCommitOid, stackPullRequests] of groupPullRequestsByMergeOid(
    pullRequests,
  )) {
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
        return existing
          ? mergeGraphPullRequest(existing, stackPr, true)
          : stackPr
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
      firstStackIndex === -1 ? unrelatedNodes.length : firstStackIndex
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
