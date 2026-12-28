import type { FindChangesRequest, Logger } from '@release-drafter/core'
import { mapConcurrent } from '@release-drafter/core'
import { FindPullRequestStackDocument } from './types/github.graphql.generated.ts'
import type { GraphPullRequest } from './types/github.ts'
import type { GitHubOctokit } from './utils/octokit.ts'

// Stage 1 probes only `stack { id }` (no nested connections or fragments), so
// 100 pull requests per query stay well within GraphQL node and point budgets
// (~1 point per 100 PRs). Stage 2 then hydrates each unique stack ID once.
const STACK_PROBE_BATCH_SIZE = 100

const UNSUPPORTED_STACK_FIELD_PATTERN =
  /(?:Field ['"]?(?:stack|entries|position)['"]? doesn't exist on type ['"]?(?:PullRequest|PullRequestStack|PullRequestStackEntry)['"]?|Cannot query field ['"]?(?:stack|entries|position)['"]? on type ['"]?(?:PullRequest|PullRequestStack|PullRequestStackEntry)['"]?)/i

const SECONDARY_VALIDATION_CASCADE_PATTERN =
  /(?:Variable \$?\w+ is declared by \w+ but not used|Variable "\$?\w+" is never used|Fragment \w+ was defined, but not used|Fragment "\w+" is never used)/i

type PullRequestStackEntryNode = {
  position?: number | null
  pullRequest?: GraphPullRequest | null
}

type PullRequestStackConnection = {
  pageInfo?: {
    hasNextPage?: boolean | null
    endCursor?: string | null
  } | null
  nodes?: Array<PullRequestStackEntryNode | null> | null
}

type PullRequestStackNode = {
  id?: string | null
  entries?: PullRequestStackConnection | null
}

type StackProbeResponse = {
  repository?: Record<
    string,
    { stack?: { id?: string | null } | null } | null
  > | null
}

type StackPageResponse = {
  repository?: {
    pullRequest?: {
      stack?: PullRequestStackNode | null
    } | null
  } | null
}

export const pullRequestKey = (pullRequest: GraphPullRequest) =>
  `${pullRequest.baseRepository?.nameWithOwner}#${pullRequest.number}`

const isUnsupportedStackGraphqlErrorEntry = (entry: unknown): boolean => {
  if (typeof entry !== 'object' || entry === null) return false
  const { type, message, extensions } = entry as {
    type?: unknown
    message?: unknown
    extensions?: {
      code?: unknown
      fieldName?: unknown
      typeName?: unknown
    } | null
  }
  if (
    typeof message === 'string' &&
    UNSUPPORTED_STACK_FIELD_PATTERN.test(message)
  ) {
    return true
  }
  if (
    (type === 'FIELD_NOT_FOUND' || type === 'UNDEFINED_FIELD') &&
    typeof message === 'string' &&
    /\b(?:stack|PullRequestStack(?:Entry)?)\b/i.test(message)
  ) {
    return true
  }
  if (
    extensions &&
    (extensions.code === 'undefinedField' ||
      extensions.code === 'FIELD_NOT_FOUND')
  ) {
    const isStackExtension =
      (extensions.typeName === 'PullRequest' &&
        extensions.fieldName === 'stack') ||
      extensions.typeName === 'PullRequestStack' ||
      extensions.typeName === 'PullRequestStackEntry' ||
      (!extensions.typeName &&
        (extensions.fieldName === 'stack' ||
          extensions.fieldName === 'entries' ||
          extensions.fieldName === 'position'))
    if (isStackExtension) {
      return true
    }
  }
  return false
}

const isSecondaryValidationCascadeErrorEntry = (entry: unknown): boolean => {
  if (typeof entry !== 'object' || entry === null) return false
  const { type, message, extensions } = entry as {
    type?: unknown
    message?: unknown
    extensions?: { code?: unknown } | null
  }
  if (
    extensions &&
    (extensions.code === 'variableNotUsed' ||
      extensions.code === 'useAndDefineFragment')
  ) {
    return true
  }
  if (type === 'VARIABLE_NOT_USED' || type === 'FRAGMENT_NOT_USED') {
    return true
  }
  return (
    typeof message === 'string' &&
    SECONDARY_VALIDATION_CASCADE_PATTERN.test(message)
  )
}

export const isUnsupportedStackSchemaError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false
  const { errors, message } = error as {
    errors?: unknown
    message?: unknown
  }
  if (Array.isArray(errors) && errors.length > 0) {
    let hasUnsupportedStackError = false
    for (const entry of errors) {
      if (isUnsupportedStackGraphqlErrorEntry(entry)) {
        hasUnsupportedStackError = true
        continue
      }
      if (isSecondaryValidationCascadeErrorEntry(entry)) {
        continue
      }
      return false
    }
    return hasUnsupportedStackError
  }
  return (
    typeof message === 'string' && UNSUPPORTED_STACK_FIELD_PATTERN.test(message)
  )
}

const recoverPartialStackProbeRepository = (
  error: unknown,
): StackProbeResponse['repository'] | undefined => {
  if (typeof error !== 'object' || error === null || !('errors' in error)) {
    return undefined
  }
  const { errors, data } = error as {
    errors?: unknown
    data?: StackProbeResponse | null
  }
  if (!Array.isArray(errors) || errors.length === 0) return undefined
  const onlyPullRequestNotFound = errors.every((entry) => {
    if (typeof entry !== 'object' || entry === null) return false
    const { type, path } = entry as { type?: unknown; path?: unknown }
    return (
      type === 'NOT_FOUND' &&
      Array.isArray(path) &&
      path[0] === 'repository' &&
      typeof path[1] === 'string' &&
      /^pr\d+$/.test(path[1])
    )
  })
  if (!onlyPullRequestNotFound) return undefined
  return data?.repository ?? undefined
}

const probePullRequestStacksBatch = async (
  graphql: GitHubOctokit['graphql'],
  request: FindChangesRequest,
  numbers: readonly number[],
): Promise<Array<{ number: number; stack: { id?: string | null } | null }>> => {
  const variables: Record<string, string | number> = {
    owner: request.repository.owner,
    name: request.repository.name,
    ...Object.fromEntries(
      numbers.map((number, index) => [`number${index}`, number]),
    ),
  }
  const query = `query probePullRequestStacks(
  $owner: String!
  $name: String!
  ${numbers.map((_, index) => `$number${index}: Int!`).join('\n  ')}
) {
  repository(owner: $owner, name: $name) {
    ${numbers
      .map(
        (_, index) =>
          `pr${index}: pullRequest(number: $number${index}) { stack { id } }`,
      )
      .join('\n    ')}
  }
}`

  let repositoryData: StackProbeResponse['repository']
  try {
    const data = await graphql<StackProbeResponse>(query, variables)
    repositoryData = data?.repository
  } catch (error) {
    const partialRepository = recoverPartialStackProbeRepository(error)
    if (partialRepository !== undefined) {
      repositoryData = partialRepository
    } else {
      throw error
    }
  }

  return numbers.map((number, index) => ({
    number,
    stack: repositoryData?.[`pr${index}`]?.stack ?? null,
  }))
}

const fetchPullRequestStackEntries = async (
  graphql: GitHubOctokit['graphql'],
  request: FindChangesRequest,
  number: number,
): Promise<{
  stackId: string | null
  entries: PullRequestStackEntryNode[]
}> => {
  const entries: PullRequestStackEntryNode[] = []
  let stackId: string | null = null
  let cursor: string | null = null
  let shouldContinue = true
  while (shouldContinue) {
    const data: StackPageResponse = await graphql(
      FindPullRequestStackDocument.toString(),
      {
        owner: request.repository.owner,
        name: request.repository.name,
        number,
        cursor,
        withPullRequestBody: request.pullRequestFields.body,
        withPullRequestURL: request.pullRequestFields.url,
        withBaseRefName: request.pullRequestFields.baseRefName,
        withHeadRefName: request.pullRequestFields.headRefName,
      },
    )
    const stack = data?.repository?.pullRequest?.stack
    if (stack?.id && !stackId) {
      stackId = stack.id
    }
    const connection = stack?.entries
    if (!connection) break
    for (const node of connection.nodes ?? []) {
      if (node) entries.push(node)
    }
    if (!connection.pageInfo?.hasNextPage) {
      shouldContinue = false
      continue
    }
    if (!connection.pageInfo.endCursor) {
      throw new Error(
        'Query returned no end cursor for the next pull request stack page',
      )
    }
    cursor = connection.pageInfo.endCursor
  }
  return { stackId, entries }
}

export type DiscoverPullRequestStacksParams = {
  graphql: GitHubOctokit['graphql']
  logger: Logger
  request: FindChangesRequest
  repositoryName: string
  comparisonOidSet: ReadonlySet<string>
  pullRequests: readonly GraphPullRequest[]
  checkedNumbers: Set<number>
  concurrency: number
  stackQuerySupported: boolean | undefined
}

export type DiscoverPullRequestStacksResult = {
  pullRequests: GraphPullRequest[]
  stackEquivalenceByCommitAndPr: Map<string, ReadonlySet<string>>
  stackQuerySupported: boolean | undefined
}

/**
 * Discovers merged sibling pull requests in GitHub stacks in two stages:
 * 1. Lightweight `stack { id }` probes batched up to 100 PRs per query.
 * 2. Full `entries` hydration once per unique stack ID via `findPullRequestStack`.
 *
 * Gracefully disables stack queries when targeting older GHES schemas that do
 * not expose `PullRequest.stack`.
 */
export const discoverGitHubPullRequestStacks = async ({
  graphql,
  logger,
  request,
  repositoryName,
  comparisonOidSet,
  pullRequests,
  checkedNumbers,
  concurrency,
  stackQuerySupported,
}: DiscoverPullRequestStacksParams): Promise<DiscoverPullRequestStacksResult> => {
  if (stackQuerySupported === false) {
    return {
      pullRequests: [],
      stackEquivalenceByCommitAndPr: new Map(),
      stackQuerySupported: false,
    }
  }

  const candidateNumbers: number[] = []
  const seenCandidates = new Set<number>()
  for (const pullRequest of pullRequests) {
    if (
      pullRequest.baseRepository?.nameWithOwner !== repositoryName ||
      !pullRequest.merged
    ) {
      continue
    }
    if (
      checkedNumbers.has(pullRequest.number) ||
      seenCandidates.has(pullRequest.number)
    ) {
      continue
    }
    seenCandidates.add(pullRequest.number)
    candidateNumbers.push(pullRequest.number)
  }

  if (candidateNumbers.length === 0) {
    return {
      pullRequests: [],
      stackEquivalenceByCommitAndPr: new Map(),
      stackQuerySupported,
    }
  }

  const chunks = Array.from(
    { length: Math.ceil(candidateNumbers.length / STACK_PROBE_BATCH_SIZE) },
    (_, index) =>
      candidateNumbers.slice(
        index * STACK_PROBE_BATCH_SIZE,
        index * STACK_PROBE_BATCH_SIZE + STACK_PROBE_BATCH_SIZE,
      ),
  )

  let nextStackQuerySupported: boolean | undefined = stackQuerySupported
  const markUnsupported = () => {
    if (nextStackQuerySupported !== false) {
      nextStackQuerySupported = false
      logger.debug(
        'GitHub GraphQL schema does not support PullRequest.stack; skipping stacked pull request discovery.',
      )
    }
  }

  const probeResults: Array<{
    number: number
    stack: { id?: string | null } | null
  }> = []

  const runProbeChunk = async (chunk: readonly number[]) => {
    try {
      return await probePullRequestStacksBatch(graphql, request, chunk)
    } catch (error) {
      if (isUnsupportedStackSchemaError(error)) {
        markUnsupported()
        return undefined
      }
      throw error
    }
  }

  if (nextStackQuerySupported === undefined) {
    const firstBatch = await runProbeChunk(chunks[0])
    if (!firstBatch) {
      return {
        pullRequests: [],
        stackEquivalenceByCommitAndPr: new Map(),
        stackQuerySupported: false,
      }
    }
    nextStackQuerySupported = true
    probeResults.push(...firstBatch)
    if (chunks.length > 1) {
      const remainingBatches = await mapConcurrent(
        chunks.slice(1),
        concurrency,
        runProbeChunk,
      )
      for (const batch of remainingBatches) {
        if (batch) probeResults.push(...batch)
      }
    }
  } else {
    const batches = await mapConcurrent(chunks, concurrency, runProbeChunk)
    for (const batch of batches) {
      if (batch) probeResults.push(...batch)
    }
  }

  const representativeByStackId = new Map<string, number>()
  const unidentifiedRepresentatives: number[] = []
  for (const { number, stack } of probeResults) {
    checkedNumbers.add(number)
    if (!stack) continue
    if (stack.id) {
      if (!representativeByStackId.has(stack.id)) {
        representativeByStackId.set(stack.id, number)
      }
    } else {
      unidentifiedRepresentatives.push(number)
    }
  }

  const representativeNumbers = [
    ...representativeByStackId.values(),
    ...unidentifiedRepresentatives,
  ]
  if (representativeNumbers.length === 0) {
    return {
      pullRequests: [],
      stackEquivalenceByCommitAndPr: new Map(),
      stackQuerySupported: nextStackQuerySupported,
    }
  }

  const hydratedStacks = await mapConcurrent(
    representativeNumbers,
    concurrency,
    async (number) => {
      try {
        return await fetchPullRequestStackEntries(graphql, request, number)
      } catch (error) {
        if (isUnsupportedStackSchemaError(error)) {
          markUnsupported()
          return undefined
        }
        throw error
      }
    },
  )

  const discoveredByKey = new Map<string, GraphPullRequest>()
  const stackEquivalenceByCommitAndPr = new Map<string, ReadonlySet<string>>()
  const seenHydratedStackIds = new Set<string>()

  for (const hydrated of hydratedStacks) {
    if (!hydrated) continue
    if (hydrated.stackId) {
      if (seenHydratedStackIds.has(hydrated.stackId)) continue
      seenHydratedStackIds.add(hydrated.stackId)
    }

    const sortedEntries = [...hydrated.entries].sort((left, right) => {
      const leftPosition =
        typeof left.position === 'number'
          ? left.position
          : Number.MAX_SAFE_INTEGER
      const rightPosition =
        typeof right.position === 'number'
          ? right.position
          : Number.MAX_SAFE_INTEGER
      return leftPosition - rightPosition
    })

    const validEntries: GraphPullRequest[] = []
    for (const entry of sortedEntries) {
      const entryPr = entry.pullRequest
      if (!entryPr) continue
      if (
        entryPr.baseRepository?.nameWithOwner === repositoryName &&
        entryPr.merged
      ) {
        checkedNumbers.add(entryPr.number)
      }
      const mergeCommitOid = entryPr.mergeCommit?.oid
      if (
        !entryPr.merged ||
        entryPr.baseRepository?.nameWithOwner !== repositoryName ||
        !mergeCommitOid ||
        !comparisonOidSet.has(mergeCommitOid)
      ) {
        continue
      }
      validEntries.push(entryPr)
      const key = pullRequestKey(entryPr)
      if (!discoveredByKey.has(key)) {
        discoveredByKey.set(key, entryPr)
      }
    }

    const entriesByMergeOid = new Map<string, Set<string>>()
    for (const entryPr of validEntries) {
      const mergeCommitOid = entryPr.mergeCommit?.oid
      if (!mergeCommitOid) continue
      const keys = entriesByMergeOid.get(mergeCommitOid) ?? new Set<string>()
      keys.add(pullRequestKey(entryPr))
      entriesByMergeOid.set(mergeCommitOid, keys)
    }

    for (const [mergeCommitOid, keys] of entriesByMergeOid) {
      if (keys.size <= 1) continue
      for (const key of keys) {
        const mapKey = `${mergeCommitOid}\0${key}`
        const existing = stackEquivalenceByCommitAndPr.get(mapKey)
        stackEquivalenceByCommitAndPr.set(
          mapKey,
          existing ? new Set([...existing, ...keys]) : keys,
        )
      }
    }
  }

  return {
    pullRequests: [...discoveredByKey.values()],
    stackEquivalenceByCommitAndPr,
    stackQuerySupported: nextStackQuerySupported,
  }
}
