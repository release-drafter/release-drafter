import type { Repository } from '@release-drafter/core'
import { mapConcurrent } from '@release-drafter/core/adapter'
import type { GraphPullRequest } from './types/github.ts'
import { chunkItems, getGraphqlErrorPayload } from './utils/graphql.ts'

export const findErroredPullRequestNumbers = (
  error: unknown,
  numbers: readonly number[],
): number[] => {
  const payload = getGraphqlErrorPayload(error)
  if (!payload) return []
  const failed = new Set<number>()
  for (const entry of payload.errors) {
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

export const wrapPullRequestResourceError = (
  resource: 'changed files' | 'linked issues',
  numbers: readonly number[],
  cause: unknown,
) =>
  new Error(
    numbers.length === 1
      ? `Failed to list ${resource} for pull request #${numbers[0]}.`
      : `Failed to list ${resource} for pull requests ${numbers.map((number) => `#${number}`).join(', ')}.`,
    { cause },
  )

export const loadPullRequestConnection = async <Item>(params: {
  repository: Repository
  pullRequests: readonly GraphPullRequest[]
  batchSize: number
  concurrency: number
  resource: 'changed files' | 'linked issues'
  fetchFirstPageBatch: (
    numbers: readonly number[],
  ) => Promise<Array<{ number: number; items: Item[]; nextCursor?: string }>>
  fetchRemainingPages: (number: number, nextCursor: string) => Promise<Item[]>
}): Promise<Map<string, Item[]>> => {
  const {
    repository,
    pullRequests,
    batchSize,
    concurrency,
    resource,
    fetchFirstPageBatch,
    fetchRemainingPages,
  } = params
  if (pullRequests.length === 0) return new Map()
  const keyFor = (number: number) =>
    `${repository.owner}/${repository.name}#${number}`
  const chunks = chunkItems(
    pullRequests.map((pullRequest) => pullRequest.number),
    batchSize,
  )
  const firstPages = (
    await mapConcurrent(chunks, concurrency, fetchFirstPageBatch)
  ).flat()

  const results = new Map<string, Item[]>()
  const paginated: Array<{
    number: number
    items: Item[]
    nextCursor: string
  }> = []
  for (const page of firstPages) {
    if (page.nextCursor) {
      paginated.push({
        number: page.number,
        items: page.items,
        nextCursor: page.nextCursor,
      })
    } else {
      results.set(keyFor(page.number), page.items)
    }
  }

  if (paginated.length > 0) {
    const remaining = await mapConcurrent(
      paginated,
      concurrency,
      async ({ number, items, nextCursor }) => {
        try {
          const moreItems = await fetchRemainingPages(number, nextCursor)
          return [keyFor(number), [...items, ...moreItems]] as [string, Item[]]
        } catch (error) {
          throw wrapPullRequestResourceError(resource, [number], error)
        }
      },
    )
    for (const [key, items] of remaining) {
      results.set(key, items)
    }
  }
  return results
}
