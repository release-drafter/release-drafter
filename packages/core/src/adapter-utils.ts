import type { Commit, Issue, PullRequest } from './types.ts'

const NUMERIC_RETRY_AFTER = /^-?\d+(?:\.\d+)?$/
const HTTP_DATE_PATTERN =
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+.+\d{2}:\d{2}:\d{2}\s+(?:GMT|\d{4})$/i

export const trimTrailingSlashes = (value: string): string =>
  value.replace(/\/+$/, '')

export const stripBranchRefPrefix = (ref: string): string =>
  ref.replace(/^refs\/heads\//, '')

export const stripTagRefPrefix = (ref: string): string =>
  ref.replace(/^refs\/tags\//, '')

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

export const getHeaderValue = (
  headers: Record<string, unknown> | undefined,
  headerName: string,
): string | undefined => {
  if (!headers) return undefined
  const lower = headerName.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (
      key.toLowerCase() === lower &&
      (typeof value === 'string' || typeof value === 'number')
    ) {
      return String(value)
    }
  }
  return undefined
}

export const parseRateLimitDelayMs = (
  headers: Record<string, unknown> | undefined,
  status: number | undefined,
  now: number = Date.now(),
): number | undefined => {
  const retryAfterMs = parseRetryAfterMs(
    getHeaderValue(headers, 'retry-after'),
    now,
  )
  if (retryAfterMs !== undefined) return retryAfterMs
  if (status !== 403 && status !== 429) return undefined
  const remaining = (
    getHeaderValue(headers, 'x-ratelimit-remaining') ??
    getHeaderValue(headers, 'ratelimit-remaining')
  )?.trim()
  const reset = (
    getHeaderValue(headers, 'x-ratelimit-reset') ??
    getHeaderValue(headers, 'ratelimit-reset')
  )?.trim()
  if (remaining === '0' && reset !== undefined && /^\d+$/.test(reset)) {
    const resetMs = Number(reset) * 1_000
    if (Number.isFinite(resetMs)) {
      return Math.max(0, resetMs - now)
    }
  }
  return undefined
}

export const normalizeRetries = (value: unknown, fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(0, Math.floor(value))
}

export const normalizeDelayMs = (value: unknown, fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback
  }
  return value
}

export const computeRetryDelayMs = (params: {
  attempt: number
  retryAfterMs: number | undefined
  baseDelayMs: number
  maxDelayMs: number
}): number => {
  const rawDelay =
    params.retryAfterMs ?? (params.attempt + 1) ** 2 * params.baseDelayMs
  return Math.min(Math.max(0, rawDelay), params.maxDelayMs)
}

export const isAbortError = (error: unknown): boolean =>
  error instanceof Error && error.name === 'AbortError'

export const createAbortError = (signal: AbortSignal): unknown =>
  signal.reason ?? Object.assign(new Error('Aborted'), { name: 'AbortError' })

export const waitWithAbort = (
  delayMs: number,
  signal?: AbortSignal,
): Promise<void> => {
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal))
  }
  if (delayMs <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal ? createAbortError(signal) : new Error('Aborted'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, delayMs)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export const getNextLinkUrl = (
  linkHeader: string | undefined,
): string | undefined => linkHeader?.match(/<([^<>]+)>;\s*rel="next"/)?.[1]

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

export const compareIssuesStably = (
  left: Pick<Issue, 'number' | 'closedAt' | 'repository'>,
  right: Pick<Issue, 'number' | 'closedAt' | 'repository'>,
): number => {
  const leftMs = left.closedAt ? Date.parse(left.closedAt) : Number.NaN
  const rightMs = right.closedAt ? Date.parse(right.closedAt) : Number.NaN
  const leftValid = Number.isFinite(leftMs)
  const rightValid = Number.isFinite(rightMs)
  if (leftValid !== rightValid) return leftValid ? -1 : 1
  if (leftValid && leftMs !== rightMs) return leftMs - rightMs
  return (
    (left.repository ?? '').localeCompare(right.repository ?? '') ||
    left.number - right.number
  )
}

/**
 * Checks whether an ISO-8601 timestamp falls strictly after `since` (when set)
 * and at or before `until` (when set). Fails closed on missing or invalid dates.
 */
export const isTimestampInWindow = (
  timestamp: string | null | undefined,
  window: { since?: string; until?: string },
): boolean => {
  if (!timestamp) return false
  const valueMs = Date.parse(timestamp)
  if (!Number.isFinite(valueMs)) return false
  if (window.since !== undefined) {
    const sinceMs = Date.parse(window.since)
    if (!Number.isFinite(sinceMs) || valueMs <= sinceMs) return false
  }
  if (window.until !== undefined) {
    const untilMs = Date.parse(window.until)
    if (!Number.isFinite(untilMs) || valueMs > untilMs) return false
  }
  return true
}

export const isEmptyTimestampWindow = (window: {
  since?: string
  until?: string
}): boolean => {
  if (window.since !== undefined) {
    const sinceMs = Date.parse(window.since)
    if (!Number.isFinite(sinceMs)) return true
    if (window.until !== undefined) {
      const untilMs = Date.parse(window.until)
      if (!Number.isFinite(untilMs) || untilMs <= sinceMs) return true
    }
  } else if (window.until !== undefined) {
    if (!Number.isFinite(Date.parse(window.until))) return true
  }
  return false
}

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

export type BoundedPageInfo = {
  page: number
  totalHeader?: string | null
  hasNextPage?: boolean
}

export const paginateBounded = async <Item>(params: {
  label: string
  maxPages: number
  maxItems: number
  pageSize: number
  allowTotalChange?: boolean
  overflowMessage?: string
  fetchPage: (page: number) => Promise<BoundedPageResult<Item>>
  shouldStop?: (
    items: readonly Item[],
    allItems: readonly Item[],
    pageInfo: BoundedPageInfo,
  ) => boolean
}): Promise<Item[]> => {
  const {
    label,
    maxPages,
    maxItems,
    pageSize,
    allowTotalChange = false,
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
      if (
        advertisedTotal !== undefined &&
        advertisedTotal !== total &&
        !allowTotalChange
      ) {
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
    if (
      !allowTotalChange &&
      advertisedTotal !== undefined &&
      items.length > advertisedTotal
    ) {
      throw new Error(
        `${label} pagination received ${items.length} items, above the advertised total of ${advertisedTotal}`,
      )
    }
    if (
      shouldStop?.(response.items, items, {
        page,
        totalHeader: response.totalHeader,
        hasNextPage: response.hasNextPage,
      })
    ) {
      return items
    }
    if (advertisedTotal !== undefined) {
      if (
        allowTotalChange
          ? items.length >= advertisedTotal || response.items.length === 0
          : items.length === advertisedTotal
      ) {
        return items
      }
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
