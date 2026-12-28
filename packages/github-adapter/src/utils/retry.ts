import type { Octokit, OctokitOptions } from '@octokit/core'
import { parseRetryAfterMs } from '@release-drafter/core'

type RetryPluginOptions = {
  enabled?: boolean
  retries?: number
  doNotRetry?: readonly number[]
  retryAfterBaseValue?: number
  maxRetryDelayMs?: number
}

const DEFAULT_REQUEST_RETRIES = 3
export const DEFAULT_DO_NOT_RETRY = [400, 401, 403, 404, 410, 422, 451] as const
const DEFAULT_RETRY_AFTER_BASE_MS = 1_000
const DEFAULT_MAX_RETRY_DELAY_MS = 60_000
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

const getHeaderValue = (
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

const getRetryAfterHeader = (
  headers: Record<string, unknown> | undefined,
): string | undefined => getHeaderValue(headers, 'retry-after')

const getRateLimitDelayMs = (
  headers: Record<string, unknown> | undefined,
  status: number | undefined,
): number | undefined => {
  const retryAfterMs = parseRetryAfterMs(getRetryAfterHeader(headers))
  if (retryAfterMs !== undefined) return retryAfterMs
  if (status !== 403 && status !== 429) return undefined
  const remaining = getHeaderValue(headers, 'x-ratelimit-remaining')?.trim()
  const reset = getHeaderValue(headers, 'x-ratelimit-reset')?.trim()
  if (remaining === '0' && reset !== undefined && /^\d+$/.test(reset)) {
    const resetMs = Number(reset) * 1_000
    if (Number.isFinite(resetMs)) {
      return Math.max(0, resetMs - Date.now())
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
  const allowRateLimited403 = retryOptions?.doNotRetry === undefined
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
        const errorHeaders = getErrorHeaders(error)
        const rateLimitDelayMs = getRateLimitDelayMs(errorHeaders, status)
        const isRetryable403RateLimit =
          allowRateLimited403 &&
          status === 403 &&
          rateLimitDelayMs !== undefined
        if (
          status === undefined ||
          status < 400 ||
          (doNotRetry.has(status) && !isRetryable403RateLimit) ||
          attempt >= retries
        ) {
          throw error
        }
        const retryAfterMs = rateLimitDelayMs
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
