import { Octokit as OctokitCore } from '@octokit/core'
import { parseRetryAfterMs } from '@release-drafter/core/adapter'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { GitHubAdapter } from '../index.ts'
import { DEFAULT_DO_NOT_RETRY, retryPlugin } from './retry.ts'

const RetryOctokit = OctokitCore.plugin(retryPlugin)

const jsonResponse = (
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response =>
  new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: {
      'content-type': 'application/json',
      ...init.headers,
    },
  })

describe('parseRetryAfterMs', () => {
  it('parses delay-seconds and HTTP-date values and rejects invalid headers', () => {
    const now = Date.UTC(2026, 5, 1, 12, 0, 0)
    expect(parseRetryAfterMs(undefined, now)).toBeUndefined()
    expect(parseRetryAfterMs('   ', now)).toBeUndefined()
    expect(parseRetryAfterMs('0', now)).toBe(0)
    expect(parseRetryAfterMs('5', now)).toBe(5_000)
    expect(parseRetryAfterMs('0.25', now)).toBe(250)
    expect(parseRetryAfterMs('-2', now)).toBeUndefined()
    expect(parseRetryAfterMs(`1${'0'.repeat(308)}`, now)).toBeUndefined()
    expect(parseRetryAfterMs('+5', now)).toBeUndefined()
    expect(parseRetryAfterMs('retry 5', now)).toBeUndefined()
    expect(parseRetryAfterMs('error 1', now)).toBeUndefined()
    expect(parseRetryAfterMs('0x10', now)).toBeUndefined()
    expect(parseRetryAfterMs('later', now)).toBeUndefined()
    expect(parseRetryAfterMs('Mon, 01 Jun 2026 12:00:07 GMT', now)).toBe(7_000)
    expect(parseRetryAfterMs('Mon, 01 Jun 2026 11:59:55 GMT', now)).toBe(0)
    expect(parseRetryAfterMs('Mon Jun  1 12:00:04 2026', now)).toBe(4_000)
  })
})

describe('retryPlugin', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('retries 5xx and 429 responses up to 3 times by default with quadratic backoff', async () => {
    vi.useFakeTimers()
    const debug = vi.fn<(message: string) => void>()
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response('bad gateway', { status: 502 }))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }))

    const octokit = new RetryOctokit({
      auth: 'token',
      log: { debug, info() {}, warn() {}, error() {} },
      request: { fetch },
    })

    const promise = octokit.request('GET /repos/{owner}/{repo}', {
      owner: 'release-drafter',
      repo: 'release-drafter',
    })

    // First attempt fires immediately; first retry waits 1s (1^2 * 1000).
    await vi.advanceTimersByTimeAsync(999)
    expect(fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetch).toHaveBeenCalledTimes(2)

    // Second retry waits 4s (2^2 * 1000).
    await vi.advanceTimersByTimeAsync(3_999)
    expect(fetch).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetch).toHaveBeenCalledTimes(3)

    // Third retry waits 9s (3^2 * 1000).
    await vi.advanceTimersByTimeAsync(8_999)
    expect(fetch).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetch).toHaveBeenCalledTimes(4)

    await expect(promise).resolves.toMatchObject({
      status: 200,
      data: { ok: true },
    })
    expect(debug).toHaveBeenCalledTimes(3)
  })

  it('rejects with the final error once retries are exhausted', async () => {
    vi.useFakeTimers()
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(() =>
        Promise.resolve(new Response('still failing', { status: 503 })),
      )

    const github = new GitHubAdapter({
      token: 'token',
      fetch,
      requestRetries: 2,
    })

    await Promise.all([
      expect(
        github.octokit.request('GET /repos/{owner}/{repo}', {
          owner: 'release-drafter',
          repo: 'release-drafter',
        }),
      ).rejects.toMatchObject({ status: 503 }),
      vi.runAllTimersAsync(),
    ])
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('does not retry when requestRetries is 0, negative, or retry plugin is disabled', async () => {
    const zeroFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response('server error', { status: 500 }))
    const zeroAdapter = new GitHubAdapter({
      token: 'token',
      fetch: zeroFetch,
      requestRetries: 0,
    })
    await expect(
      zeroAdapter.octokit.request('GET /repos/{owner}/{repo}', {
        owner: 'release-drafter',
        repo: 'release-drafter',
      }),
    ).rejects.toMatchObject({ status: 500 })
    expect(zeroFetch).toHaveBeenCalledTimes(1)

    const negativeFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response('server error', { status: 500 }))
    const negativeAdapter = new GitHubAdapter({
      token: 'token',
      fetch: negativeFetch,
      requestRetries: -2,
    })
    await expect(
      negativeAdapter.octokit.request('GET /repos/{owner}/{repo}', {
        owner: 'release-drafter',
        repo: 'release-drafter',
      }),
    ).rejects.toMatchObject({ status: 500 })
    expect(negativeFetch).toHaveBeenCalledTimes(1)

    const disabledFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response('server error', { status: 500 }))
    const disabledOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: disabledFetch },
      retry: { enabled: false },
    })
    await expect(
      disabledOctokit.request('GET /repos/{owner}/{repo}', {
        owner: 'release-drafter',
        repo: 'release-drafter',
      }),
    ).rejects.toMatchObject({ status: 500 })
    expect(disabledFetch).toHaveBeenCalledTimes(1)
  })

  it.each([...DEFAULT_DO_NOT_RETRY, 304])(
    'does not retry non-retryable HTTP status %i',
    async (status) => {
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(
          new Response(status === 304 ? null : 'nope', { status }),
        )
      const github = new GitHubAdapter({
        token: 'token',
        fetch,
        requestRetries: 3,
      })

      await expect(
        github.octokit.request('GET /repos/{owner}/{repo}', {
          owner: 'release-drafter',
          repo: 'release-drafter',
        }),
      ).rejects.toMatchObject({ status })
      expect(fetch).toHaveBeenCalledTimes(1)
    },
  )

  it('respects Retry-After seconds, zero, HTTP-date, max cap, and falls back on malformed values', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(Date.UTC(2026, 5, 1, 12, 0, 0))

    // Numeric Retry-After: 3s (overrides 1s quadratic backoff)
    const numericFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response('busy', { status: 429, headers: { 'retry-after': '3' } }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: 'numeric' }))
    const numericOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: numericFetch },
    })
    const numericPromise = numericOctokit.request('GET /user')
    await vi.advanceTimersByTimeAsync(2_999)
    expect(numericFetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(numericPromise).resolves.toMatchObject({
      data: { ok: 'numeric' },
    })

    // Retry-After: 0 retries immediately without timer delay
    const zeroDelayFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response('busy', { status: 503, headers: { 'Retry-After': '0' } }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: 'immediate' }))
    const zeroDelayOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: zeroDelayFetch },
    })
    await expect(zeroDelayOctokit.request('GET /user')).resolves.toMatchObject({
      data: { ok: 'immediate' },
    })
    expect(zeroDelayFetch).toHaveBeenCalledTimes(2)

    // HTTP-date Retry-After: 5 seconds in the future
    const dateFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response('busy', {
          status: 503,
          headers: { 'retry-after': 'Mon, 01 Jun 2026 12:00:08 GMT' },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: 'date' }))
    const dateOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: dateFetch },
    })
    const datePromise = dateOctokit.request('GET /user')
    // Clock is now at 12:00:03, so 12:00:08 is 5s away.
    await vi.advanceTimersByTimeAsync(4_999)
    expect(dateFetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(datePromise).resolves.toMatchObject({ data: { ok: 'date' } })

    // Excessive Retry-After is capped at maxRetryDelayMs
    const cappedFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response('busy', {
          status: 429,
          headers: { 'retry-after': '3600' },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: 'capped' }))
    const cappedOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: cappedFetch },
      retry: { maxRetryDelayMs: 5_000 },
    })
    const cappedPromise = cappedOctokit.request('GET /user')
    await vi.advanceTimersByTimeAsync(4_999)
    expect(cappedFetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(cappedPromise).resolves.toMatchObject({
      data: { ok: 'capped' },
    })

    // Malformed Retry-After falls back to default backoff (1s on first retry)
    const malformedFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response('busy', {
          status: 503,
          headers: { 'retry-after': 'not-a-delay' },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: 'fallback' }))
    const malformedOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: malformedFetch },
    })
    const malformedPromise = malformedOctokit.request('GET /user')
    await vi.advanceTimersByTimeAsync(999)
    expect(malformedFetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(malformedPromise).resolves.toMatchObject({
      data: { ok: 'fallback' },
    })

    // Invalid negative/NaN delay options fall back to safe defaults
    const invalidOptionsFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(jsonResponse({ ok: 'default-delay' }))
    const invalidOptionsOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: invalidOptionsFetch },
      retry: {
        retryAfterBaseValue: -500,
        maxRetryDelayMs: Number.NaN,
      },
    })
    const invalidOptionsPromise = invalidOptionsOctokit.request('GET /user')
    await vi.advanceTimersByTimeAsync(999)
    expect(invalidOptionsFetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(invalidOptionsPromise).resolves.toMatchObject({
      data: { ok: 'default-delay' },
    })
  })

  it('retries transient network errors thrown by fetch', async () => {
    vi.useFakeTimers()
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
    const github = new GitHubAdapter({
      token: 'token',
      fetch,
      requestRetries: 1,
    })

    const promise = github.octokit.request('GET /user')
    await vi.runAllTimersAsync()
    await expect(promise).resolves.toMatchObject({
      status: 200,
      data: { ok: true },
    })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('does not retry aborted requests or continue sleeping after abort', async () => {
    vi.useFakeTimers()

    // AbortError thrown by fetch
    const abortError = new DOMException('Aborted', 'AbortError')
    const abortFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValue(abortError)
    const abortOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: abortFetch },
    })
    await expect(abortOctokit.request('GET /user')).rejects.toBe(abortError)
    expect(abortFetch).toHaveBeenCalledTimes(1)

    // TimeoutError thrown when signal is aborted
    const timeoutController = new AbortController()
    const timeoutFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(() => {
        timeoutController.abort(new DOMException('Timed out', 'TimeoutError'))
        return Promise.reject(timeoutController.signal.reason)
      })
    const timeoutOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: timeoutFetch },
    })
    await expect(
      timeoutOctokit.request('GET /user', {
        request: { signal: timeoutController.signal },
      }),
    ).rejects.toThrow('Timed out')
    expect(timeoutFetch).toHaveBeenCalledTimes(1)

    // Signal aborted during backoff sleep
    const sleepController = new AbortController()
    const sleepFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response('temporary', { status: 503 }))
    const sleepOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: sleepFetch },
    })
    const sleepPromise = sleepOctokit.request('GET /user', {
      request: { signal: sleepController.signal },
    })
    await Promise.all([
      expect(sleepPromise).rejects.toThrow('cancelled'),
      (async () => {
        await vi.advanceTimersByTimeAsync(100)
        expect(sleepFetch).toHaveBeenCalledTimes(1)
        sleepController.abort(new Error('cancelled'))
      })(),
    ])
    await vi.runAllTimersAsync()
    expect(sleepFetch).toHaveBeenCalledTimes(1)
  })

  it('does not retry non-HTTP errors without a numeric status', async () => {
    vi.useFakeTimers()
    const failure = new Error('unexpected failure')
    const innerHook = vi
      .fn<() => Promise<never>>()
      .mockRejectedValueOnce(failure)
      .mockRejectedValueOnce(
        Object.assign(new Error('temporary'), { status: 503 }),
      )
      .mockRejectedValueOnce(failure)
    // Register innerPlugin before retryPlugin so retryPlugin wraps it.
    const innerPlugin = (client: OctokitCore) => {
      client.hook.wrap('request', innerHook)
    }
    const WrappedOctokit = OctokitCore.plugin(innerPlugin, retryPlugin)
    const octokit = new WrappedOctokit({ auth: 'token' })

    // Non-HTTP error (no numeric status) is not retried.
    await expect(octokit.request('GET /user')).rejects.toBe(failure)
    expect(innerHook).toHaveBeenCalledTimes(1)

    // Verify retryPlugin actually wraps innerHook: a 503 triggers a retry,
    // which then hits the non-HTTP error and stops immediately.
    await Promise.all([
      expect(octokit.request('GET /user')).rejects.toBe(failure),
      vi.runAllTimersAsync(),
    ])
    expect(innerHook).toHaveBeenCalledTimes(3)
  })

  it('retries transient GraphQL 200 error payloads and stops on non-transient errors', async () => {
    vi.useFakeTimers()

    // Transient GraphQL error recovers on retry
    const transientGraphqlFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            errors: [
              { message: 'Something went wrong while executing your query.' },
            ],
          },
          { status: 200, headers: { 'retry-after': '2' } },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({ data: { viewer: { login: 'octo' } } }),
      )
    const github = new GitHubAdapter({
      token: 'token',
      fetch: transientGraphqlFetch,
      requestRetries: 1,
    })

    const graphqlPromise = github.octokit.graphql<{
      viewer: { login: string }
    }>('{ viewer { login } }')
    await vi.advanceTimersByTimeAsync(1_999)
    expect(transientGraphqlFetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(graphqlPromise).resolves.toEqual({ viewer: { login: 'octo' } })
    expect(transientGraphqlFetch).toHaveBeenCalledTimes(2)

    // Exhausted transient GraphQL error surfaces GraphqlResponseError
    const exhaustedGraphqlFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(() =>
        Promise.resolve(
          jsonResponse({
            errors: [
              { message: 'Something went wrong while executing your query.' },
            ],
          }),
        ),
      )
    const exhaustedAdapter = new GitHubAdapter({
      token: 'token',
      fetch: exhaustedGraphqlFetch,
      requestRetries: 1,
    })
    await Promise.all([
      expect(
        exhaustedAdapter.octokit.graphql('{ viewer { login } }'),
      ).rejects.toThrow('Something went wrong while executing your query.'),
      vi.runAllTimersAsync(),
    ])
    expect(exhaustedGraphqlFetch).toHaveBeenCalledTimes(2)

    // Non-transient GraphQL error is not retried
    const permanentGraphqlFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        jsonResponse({
          errors: [
            { message: "Field 'unknown' doesn't exist on type 'Query'" },
          ],
        }),
      )
    const permanentAdapter = new GitHubAdapter({
      token: 'token',
      fetch: permanentGraphqlFetch,
      requestRetries: 3,
    })
    await expect(
      permanentAdapter.octokit.graphql('{ unknown }'),
    ).rejects.toThrow("Field 'unknown' doesn't exist")
    expect(permanentGraphqlFetch).toHaveBeenCalledTimes(1)

    // Mixed transient + permanent GraphQL errors are not retried
    const mixedGraphqlFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        jsonResponse({
          errors: [
            { message: 'Something went wrong while executing your query.' },
            { message: "Field 'unknown' doesn't exist on type 'Query'" },
          ],
        }),
      )
    const mixedAdapter = new GitHubAdapter({
      token: 'token',
      fetch: mixedGraphqlFetch,
      requestRetries: 3,
    })
    await expect(mixedAdapter.octokit.graphql('{ unknown }')).rejects.toThrow(
      'Something went wrong while executing your query.',
    )
    expect(mixedGraphqlFetch).toHaveBeenCalledTimes(1)

    // Non-GraphQL REST 200 response containing an errors array is not retried
    const restErrorsFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      jsonResponse({
        errors: [
          { message: 'Something went wrong while executing your query.' },
        ],
      }),
    )
    const restAdapter = new GitHubAdapter({
      token: 'token',
      fetch: restErrorsFetch,
      requestRetries: 3,
    })
    await expect(
      restAdapter.octokit.request('GET /repos/{owner}/{repo}/contents/{path}', {
        owner: 'release-drafter',
        repo: 'release-drafter',
        path: 'fixture.json',
      }),
    ).resolves.toMatchObject({ status: 200 })
    expect(restErrorsFetch).toHaveBeenCalledTimes(1)
  })

  it('retries 403 rate-limited responses with Retry-After or x-ratelimit-reset but not plain 403s', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'))

    // Secondary rate limit: 403 with Retry-After
    const secondaryFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response('secondary rate limit', {
          status: 403,
          headers: { 'retry-after': '2' },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: 'secondary' }))
    const secondaryOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: secondaryFetch },
    })
    const secondaryPromise = secondaryOctokit.request('GET /user')
    await vi.advanceTimersByTimeAsync(1_999)
    expect(secondaryFetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(secondaryPromise).resolves.toMatchObject({
      data: { ok: 'secondary' },
    })

    // Primary rate limit: 403 with x-ratelimit-remaining: 0 and x-ratelimit-reset
    const resetSeconds = Math.floor(Date.now() / 1_000) + 4
    const primaryFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response('rate limit exceeded', {
          status: 403,
          headers: {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': String(resetSeconds),
          },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: 'primary' }))
    const primaryOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: primaryFetch },
    })
    const primaryPromise = primaryOctokit.request('GET /user')
    await vi.advanceTimersByTimeAsync(3_999)
    expect(primaryFetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(primaryPromise).resolves.toMatchObject({
      data: { ok: 'primary' },
    })

    // 403 with empty or invalid x-ratelimit-reset is not treated as rate-limited
    const malformedResetFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        new Response('forbidden', {
          status: 403,
          headers: {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': '   ',
          },
        }),
      )
    const malformedResetOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: malformedResetFetch },
    })
    await expect(malformedResetOctokit.request('GET /user')).rejects.toThrow(
      'forbidden',
    )
    expect(malformedResetFetch).toHaveBeenCalledTimes(1)

    // 403 with overflowing x-ratelimit-reset is not treated as rate-limited
    const overflowResetFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        new Response('forbidden', {
          status: 403,
          headers: {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': `1${'0'.repeat(308)}`,
          },
        }),
      )
    const overflowResetOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: overflowResetFetch },
    })
    await expect(overflowResetOctokit.request('GET /user')).rejects.toThrow(
      'forbidden',
    )
    expect(overflowResetFetch).toHaveBeenCalledTimes(1)

    // 429 with x-ratelimit-reset (without Retry-After) honors reset delay
    const reset429 = Math.floor(Date.now() / 1_000) + 5
    const rate429Fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response('too many requests', {
          status: 429,
          headers: {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': String(reset429),
          },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: '429-reset' }))
    const rate429Octokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: rate429Fetch },
    })
    const rate429Promise = rate429Octokit.request('GET /user')
    await vi.advanceTimersByTimeAsync(4_999)
    expect(rate429Fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(rate429Promise).resolves.toMatchObject({
      data: { ok: '429-reset' },
    })

    // Explicit caller doNotRetry: [403] is respected even with Retry-After
    const explicitDoNotRetryFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        new Response('secondary rate limit', {
          status: 403,
          headers: { 'retry-after': '1' },
        }),
      )
    const explicitDoNotRetryOctokit = new RetryOctokit({
      auth: 'token',
      request: { fetch: explicitDoNotRetryFetch },
      retry: { doNotRetry: [403] },
    })
    await expect(
      explicitDoNotRetryOctokit.request('GET /user'),
    ).rejects.toThrow('secondary rate limit')
    expect(explicitDoNotRetryFetch).toHaveBeenCalledTimes(1)
  })
})
