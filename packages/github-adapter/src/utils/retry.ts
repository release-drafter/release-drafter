import type { Octokit } from '@octokit/core'
import {
  computeRetryDelayMs,
  getHeaderValue,
  isAbortError,
  normalizeRetries,
  parseRateLimitDelayMs,
  parseRetryAfterMs,
  waitWithAbort,
} from '@release-drafter/core/adapter'

const DEFAULT_REQUEST_RETRIES = 3
export const DEFAULT_DO_NOT_RETRY = [400, 401, 403, 404, 410, 422, 451] as const
const DEFAULT_DO_NOT_RETRY_SET = new Set<number>(DEFAULT_DO_NOT_RETRY)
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

export function retryPlugin(octokit: Octokit) {
  octokit.hook.wrap('request', async (request, options) => {
    const retries = normalizeRetries(
      options.request?.retries,
      DEFAULT_REQUEST_RETRIES,
    )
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
          if (
            retryAfterMs !== undefined &&
            retryAfterMs > DEFAULT_MAX_RETRY_DELAY_MS
          ) {
            octokit.log.debug(
              `GitHub GraphQL transient error with retry delay ${retryAfterMs}ms exceeding max retry delay ${DEFAULT_MAX_RETRY_DELAY_MS}ms; not retrying.`,
            )
            return response
          }
          const delayMs = computeRetryDelayMs({
            attempt,
            retryAfterMs,
            baseDelayMs: DEFAULT_RETRY_AFTER_BASE_MS,
            maxDelayMs: DEFAULT_MAX_RETRY_DELAY_MS,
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
          status === 403 && rateLimitDelayMs !== undefined
        if (
          status === undefined ||
          status < 400 ||
          (DEFAULT_DO_NOT_RETRY_SET.has(status) && !isRetryable403RateLimit) ||
          attempt >= retries
        ) {
          throw error
        }
        if (
          rateLimitDelayMs !== undefined &&
          rateLimitDelayMs > DEFAULT_MAX_RETRY_DELAY_MS
        ) {
          octokit.log.debug(
            `GitHub request failed with status ${status} and rate-limit delay ${rateLimitDelayMs}ms exceeding max retry delay ${DEFAULT_MAX_RETRY_DELAY_MS}ms; not retrying.`,
          )
          throw error
        }
        const delayMs = computeRetryDelayMs({
          attempt,
          retryAfterMs: rateLimitDelayMs,
          baseDelayMs: DEFAULT_RETRY_AFTER_BASE_MS,
          maxDelayMs: DEFAULT_MAX_RETRY_DELAY_MS,
        })
        octokit.log.debug(
          `GitHub request failed with status ${status}; retrying in ${delayMs}ms (attempt ${attempt + 1}/${retries}).`,
        )
        await waitWithAbort(delayMs, signal)
      }
    }
  })
}
