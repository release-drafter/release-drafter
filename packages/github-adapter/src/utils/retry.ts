import type { Octokit, OctokitOptions } from '@octokit/core'

export type RetryPluginOptions = {
  enabled?: boolean
  retries?: number
  doNotRetry?: readonly number[]
  retryAfterBaseValue?: number
  maxRetryDelayMs?: number
}

export const DEFAULT_REQUEST_RETRIES = 3
export const DEFAULT_DO_NOT_RETRY = [400, 401, 403, 404, 410, 422, 451] as const
const DEFAULT_RETRY_AFTER_BASE_MS = 1_000
const DEFAULT_MAX_RETRY_DELAY_MS = 60_000
const NUMERIC_RETRY_AFTER = /^-?\d+(?:\.\d+)?$/
const HTTP_DATE_PATTERN =
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+.+\d{2}:\d{2}:\d{2}\s+(?:GMT|\d{4})$/i
const TRANSIENT_GRAPHQL_ERROR_PATTERN =
  /Something went wrong while executing your query/

const normalizeRetries = (value: unknown, fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(0, Math.floor(value))
}

const normalizeDelayMs = (value: unknown, fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback
  }
  return value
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

const getRetryAfterHeader = (
  headers: Record<string, unknown> | undefined,
): string | undefined => {
  if (!headers) return undefined
  for (const [key, value] of Object.entries(headers)) {
    if (
      key.toLowerCase() === 'retry-after' &&
      (typeof value === 'string' || typeof value === 'number')
    ) {
      return String(value)
    }
  }
  return undefined
}

const getErrorStatus = (error: unknown): number | undefined => {
  if (typeof error !== 'object' || error === null) return undefined
  const { status } = error as { status?: unknown }
  return typeof status === 'number' && Number.isFinite(status)
    ? status
    : undefined
}

const getErrorHeaders = (
  error: unknown,
): Record<string, unknown> | undefined => {
  const response = (error as { response?: unknown } | null)?.response
  const headers = (response as { headers?: unknown } | null)?.headers
  return typeof headers === 'object' && headers !== null
    ? (headers as Record<string, unknown>)
    : undefined
}

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && error.name === 'AbortError'

const isGraphqlRequest = (options: {
  method?: string
  query?: unknown
}): boolean =>
  options.method?.toUpperCase() === 'POST' && typeof options.query === 'string'

const isTransientGraphqlResponse = (response: unknown): boolean => {
  const data = (response as { data?: unknown } | null)?.data
  const errors = (data as { errors?: unknown } | null)?.errors
  if (!Array.isArray(errors) || errors.length === 0) return false
  return errors.every((entry) => {
    const message = (entry as { message?: unknown } | null)?.message
    return (
      typeof message === 'string' &&
      TRANSIENT_GRAPHQL_ERROR_PATTERN.test(message)
    )
  })
}

const waitWithAbort = (
  delayMs: number,
  signal?: AbortSignal,
): Promise<void> => {
  if (signal?.aborted) {
    return Promise.reject(signal.reason)
  }
  if (delayMs <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, delayMs)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

const computeRetryDelayMs = (params: {
  attempt: number
  retryAfterMs: number | undefined
  baseDelayMs: number
  maxDelayMs: number
}): number => {
  const rawDelay =
    params.retryAfterMs ?? (params.attempt + 1) ** 2 * params.baseDelayMs
  return Math.min(Math.max(0, rawDelay), params.maxDelayMs)
}

export function retryPlugin(octokit: Octokit, octokitOptions: OctokitOptions) {
  const retryOptions = octokitOptions.retry as RetryPluginOptions | undefined
  if (retryOptions?.enabled === false) return

  const defaultRetries = normalizeRetries(
    retryOptions?.retries,
    DEFAULT_REQUEST_RETRIES,
  )
  const doNotRetry = new Set(retryOptions?.doNotRetry ?? DEFAULT_DO_NOT_RETRY)
  const baseDelayMs = normalizeDelayMs(
    retryOptions?.retryAfterBaseValue,
    DEFAULT_RETRY_AFTER_BASE_MS,
  )
  const maxDelayMs = normalizeDelayMs(
    retryOptions?.maxRetryDelayMs,
    DEFAULT_MAX_RETRY_DELAY_MS,
  )

  octokit.hook.wrap('request', async (request, options) => {
    const retries = normalizeRetries(options.request?.retries, defaultRetries)
    const signal = options.request?.signal as AbortSignal | undefined
    const graphqlRequest = isGraphqlRequest(
      options as { method?: string; query?: unknown },
    )

    for (let attempt = 0; ; attempt += 1) {
      try {
        const response = await request(options)
        if (
          graphqlRequest &&
          isTransientGraphqlResponse(response) &&
          !signal?.aborted &&
          attempt < retries
        ) {
          const retryAfterMs = parseRetryAfterMs(
            getRetryAfterHeader(
              response.headers as Record<string, unknown> | undefined,
            ),
          )
          const delayMs = computeRetryDelayMs({
            attempt,
            retryAfterMs,
            baseDelayMs,
            maxDelayMs,
          })
          octokit.log.debug(
            `GitHub GraphQL transient error; retrying in ${delayMs}ms (attempt ${attempt + 1}/${retries}).`,
          )
          await waitWithAbort(delayMs, signal)
          continue
        }
        return response
      } catch (error) {
        if (signal?.aborted || isAbortError(error)) {
          throw error
        }
        const status = getErrorStatus(error)
        if (
          status === undefined ||
          status < 400 ||
          doNotRetry.has(status) ||
          attempt >= retries
        ) {
          throw error
        }
        const retryAfterMs = parseRetryAfterMs(
          getRetryAfterHeader(getErrorHeaders(error)),
        )
        const delayMs = computeRetryDelayMs({
          attempt,
          retryAfterMs,
          baseDelayMs,
          maxDelayMs,
        })
        octokit.log.debug(
          `GitHub request failed with status ${status}; retrying in ${delayMs}ms (attempt ${attempt + 1}/${retries}).`,
        )
        await waitWithAbort(delayMs, signal)
      }
    }
  })
}
