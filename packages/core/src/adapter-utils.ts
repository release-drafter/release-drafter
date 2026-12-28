import type { Commit, PullRequest } from './types.ts'

const NUMERIC_RETRY_AFTER = /^-?\d+(?:\.\d+)?$/
const HTTP_DATE_PATTERN =
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+.+\d{2}:\d{2}:\d{2}\s+(?:GMT|\d{4})$/i

export const trimTrailingSlashes = (value: string): string =>
  value.replace(/\/+$/, '')

export const stripBranchRefPrefix = (ref: string): string =>
  ref.replace(/^refs\/heads\//, '')

export const stripTagPrefix = (value: string, tagPrefix?: string): string =>
  tagPrefix && value.startsWith(tagPrefix)
    ? value.slice(tagPrefix.length)
    : value

export const redactToken = (value: string, token: string): string =>
  token ? value.split(token).join('[REDACTED]') : value

export const formatErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const readBoundedBody = async (
  response: Response,
  maximum: number,
  label: string,
): Promise<Uint8Array> => {
  const advertisedLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(advertisedLength) && advertisedLength > maximum) {
    await response.body?.cancel()
    throw new Error(
      `${label} response exceeded the ${maximum} byte response-size limit`,
    )
  }
  if (!response.body) return new Uint8Array()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > maximum) {
        await reader.cancel()
        throw new Error(
          `${label} response exceeded the ${maximum} byte response-size limit`,
        )
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

export const parseRetryAfterMs = (
  value: string | undefined,
  now: number = Date.now(),
): number | undefined => {
  const trimmed = value?.trim()
  if (!trimmed) return undefined
  if (NUMERIC_RETRY_AFTER.test(trimmed)) {
    const ms = Math.round(Number(trimmed) * 1_000)
    return Number.isFinite(ms) && ms >= 0 ? ms : undefined
  }
  if (!HTTP_DATE_PATTERN.test(trimmed)) return undefined
  // RFC 9110 HTTP-dates are always GMT, including asctime dates without a zone.
  const timestamp = Date.parse(
    /GMT$/i.test(trimmed) ? trimmed : `${trimmed} GMT`,
  )
  if (!Number.isFinite(timestamp)) return undefined
  return Math.max(0, timestamp - now)
}

export const mapConcurrent = async <Input, Output>(
  inputs: readonly Input[],
  concurrency: number,
  callback: (input: Input, index: number) => Promise<Output>,
): Promise<Output[]> => {
  if (!Number.isSafeInteger(concurrency) || concurrency <= 0) {
    throw new Error('Concurrency must be a positive safe integer')
  }
  const outputs: Output[] = []
  let next = 0
  const workers = Array.from(
    { length: Math.min(concurrency, inputs.length) },
    async () => {
      while (next < inputs.length) {
        const index = next
        next += 1
        outputs[index] = await callback(inputs[index] as Input, index)
      }
    },
  )
  await Promise.all(workers)
  return outputs
}

export const extractLabelNames = (
  labels:
    | ReadonlyArray<string | { name?: string | null } | null | undefined>
    | null
    | undefined,
): string[] =>
  (labels ?? []).flatMap((label) => {
    if (typeof label === 'string') return label ? [label] : []
    return label?.name ? [label.name] : []
  })

export const decodeBase64Content = (content: string): string =>
  Buffer.from(content.replace(/\s/gu, ''), 'base64').toString('utf8')

export const compareCommitsStably = (
  left: Pick<Commit, 'oid' | 'committedAt'>,
  right: Pick<Commit, 'oid' | 'committedAt'>,
): number =>
  (left.committedAt ?? '').localeCompare(right.committedAt ?? '') ||
  left.oid.localeCompare(right.oid)

export const comparePullRequestsStably = (
  left: Pick<PullRequest, 'number' | 'mergedAt' | 'baseRepository'>,
  right: Pick<PullRequest, 'number' | 'mergedAt' | 'baseRepository'>,
): number =>
  (left.mergedAt ?? '').localeCompare(right.mergedAt ?? '') ||
  (left.baseRepository ?? '').localeCompare(right.baseRepository ?? '') ||
  left.number - right.number

const parseTotalCountHeader = (
  value: string | null | undefined,
): number | undefined => {
  const trimmed = value?.trim()
  if (!trimmed || !/^\d+$/.test(trimmed)) return undefined
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

export type BoundedPageResult<Item> = {
  items: readonly Item[]
  totalHeader?: string | null
  hasNextPage?: boolean
}

export const paginateBounded = async <Item>(params: {
  label: string
  maxPages: number
  maxItems: number
  pageSize: number
  overflowMessage?: string
  fetchPage: (page: number) => Promise<BoundedPageResult<Item>>
  shouldStop?: (items: readonly Item[], allItems: readonly Item[]) => boolean
}): Promise<Item[]> => {
  const {
    label,
    maxPages,
    maxItems,
    pageSize,
    overflowMessage,
    fetchPage,
    shouldStop,
  } = params
  const items: Item[] = []
  let advertisedTotal: number | undefined

  for (let page = 1; page <= maxPages; page += 1) {
    const response = await fetchPage(page)
    const total = parseTotalCountHeader(response.totalHeader)
    if (total !== undefined) {
      if (advertisedTotal !== undefined && advertisedTotal !== total) {
        throw new Error(
          `${label} pagination total changed from ${advertisedTotal} to ${total}`,
        )
      }
      advertisedTotal = total
      if (!shouldStop && total > maxItems) {
        throw new Error(
          overflowMessage ??
            `${label} pagination advertised ${total} items, above the ${maxItems} item limit`,
        )
      }
    }
    if (items.length + response.items.length > maxItems) {
      throw new Error(
        overflowMessage ??
          `${label} pagination exceeded the ${maxItems} item limit`,
      )
    }
    items.push(...response.items)
    if (advertisedTotal !== undefined && items.length > advertisedTotal) {
      throw new Error(
        `${label} pagination received ${items.length} items, above the advertised total of ${advertisedTotal}`,
      )
    }
    if (shouldStop?.(response.items, items)) {
      return items
    }
    if (advertisedTotal !== undefined) {
      if (items.length === advertisedTotal) return items
      if (response.items.length === 0) {
        throw new Error(
          `${label} pagination was incomplete: expected ${advertisedTotal} items but received ${items.length}`,
        )
      }
    } else if (!response.hasNextPage && response.items.length < pageSize) {
      return items
    }
  }

  throw new Error(
    `${label} pagination reached the ${maxPages} page limit before proving completion`,
  )
}
