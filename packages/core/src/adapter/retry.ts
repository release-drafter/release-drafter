import { getHeaderValue } from './http.ts'

const NUMERIC_RETRY_AFTER = /^-?\d+(?:\.\d+)?$/
const HTTP_DATE_PATTERN =
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+.+\d{2}:\d{2}:\d{2}\s+(?:GMT|\d{4})$/i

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
  backoff?: 'quadratic' | 'exponential'
}): number => {
  const backoffDelay =
    params.backoff === 'exponential'
      ? params.baseDelayMs * 2 ** params.attempt
      : (params.attempt + 1) ** 2 * params.baseDelayMs
  const rawDelay = params.retryAfterMs ?? backoffDelay
  return Math.min(Math.max(0, rawDelay), params.maxDelayMs)
}

export const isAbortError = (error: unknown): boolean =>
  error instanceof Error && error.name === 'AbortError'

export const createAbortError = (signal: AbortSignal): unknown => {
  if (signal.reason != null) return signal.reason
  const error = new Error('Aborted')
  error.name = 'AbortError'
  return error
}

export const waitWithAbort = (
  delayMs: number,
  signal?: AbortSignal,
): Promise<void> => {
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal))
  }
  if (delayMs <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    if (!signal) {
      setTimeout(resolve, delayMs)
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(createAbortError(signal))
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, delayMs)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}
