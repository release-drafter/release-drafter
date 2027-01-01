import type { Octokit, OctokitOptions } from '@octokit/core'
import {
  computeRetryDelayMs,
  getHeaderValue,
  isAbortError,
  normalizeDelayMs,
  normalizeRetries,
  parseRateLimitDelayMs,
  parseRetryAfterMs,
  waitWithAbort,
} from '@release-drafter/core/adapter'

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

export const getErrorStatus = (error: unknown): number | undefined => {
  if (typeof error !== 'object' || error === null) return undefined
  const { status } = error as { status?: unknown }
  return typeof status === 'number' && Number.isFinite(status)
    ? status
    : undefined
}

export const getErrorHeaders = (
  error: unknown,
): Record<string, unknown> | undefined => {
  const response = (error as { response?: unknown } | null)?.response
  const headers = (response as { headers?: unknown } | null)?.headers
  return typeof headers === 'object' && headers !== null
    ? (headers as Record<string, unknown>)
    : undefined
}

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
            getHeaderValue(
              response.headers as Record<string, unknown> | undefined,
              'retry-after',
            ),
          )
          if (retryAfterMs !== undefined && retryAfterMs > maxDelayMs) {
            octokit.log.debug(
              `GitHub GraphQL transient error with retry delay ${retryAfterMs}ms exceeding max retry delay ${maxDelayMs}ms; not retrying.`,
            )
            return response
          }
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
        const rateLimitDelayMs = parseRateLimitDelayMs(errorHeaders, status)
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
        if (rateLimitDelayMs !== undefined && rateLimitDelayMs > maxDelayMs) {
          octokit.log.debug(
            `GitHub request failed with status ${status} and rate-limit delay ${rateLimitDelayMs}ms exceeding max retry delay ${maxDelayMs}ms; not retrying.`,
          )
          throw error
        }
        const delayMs = computeRetryDelayMs({
          attempt,
          retryAfterMs: rateLimitDelayMs,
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
