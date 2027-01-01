import { describe, expect, it, vi } from 'vite-plus/test'
import { formatErrorMessage } from '../errors.ts'
import { noopLogger } from '../ports.ts'
import { stripBranchRefPrefix, trimTrailingSlashes } from '../refs.ts'
import { stripTagPrefix } from '../release/version-descriptor.ts'
import {
  compareCommitsStably,
  comparePullRequestsStably,
  computeRetryDelayMs,
  createAbortError,
  createConcurrencyLimiter,
  decodeBase64Content,
  executeBoundedHttpRequest,
  extractLabelNames,
  getHeaderValue,
  getNextLinkUrl,
  isAbortError,
  mapConcurrent,
  normalizeDelayMs,
  normalizeRetries,
  paginateBounded,
  parseRateLimitDelayMs,
  parseRetryAfterMs,
  RequestBudget,
  readBoundedBody,
  redactToken,
  uploadSinglePhaseReleaseAssets,
  waitWithAbort,
} from './index.ts'

describe('adapter utilities', () => {
  it('trims trailing slashes and strips refs/heads/ and tag prefixes', () => {
    expect(trimTrailingSlashes('https://github.com///')).toBe(
      'https://github.com',
    )
    expect(stripBranchRefPrefix('refs/heads/main')).toBe('main')
    expect(stripBranchRefPrefix('refs/tags/v1.0.0')).toBe('refs/tags/v1.0.0')
    expect(stripTagPrefix('pkg/v1.0.0', 'pkg/')).toBe('v1.0.0')
    expect(stripTagPrefix('v1.0.0', 'pkg/')).toBe('v1.0.0')
    expect(stripTagPrefix('v1.0.0')).toBe('v1.0.0')
  })

  it('redacts tokens and stringifies errors safely', () => {
    expect(redactToken('failed with secret and secret', 'secret')).toBe(
      'failed with [REDACTED] and [REDACTED]',
    )
    expect(redactToken('unchanged', '')).toBe('unchanged')
    expect(formatErrorMessage(new Error('boom'))).toBe('boom')
    expect(formatErrorMessage('plain')).toBe('plain')
  })

  it('reads bounded response bodies and enforces both advertised and streamed limits', async () => {
    const ok = new Response('hello')
    expect(
      new TextDecoder().decode(await readBoundedBody(ok, 10, 'Test')),
    ).toBe('hello')
    const empty = new Response(null)
    expect(await readBoundedBody(empty, 10, 'Test')).toEqual(new Uint8Array())

    const advertisedTooLarge = new Response('x', {
      headers: { 'content-length': '20' },
    })
    await expect(
      readBoundedBody(advertisedTooLarge, 10, 'Test'),
    ).rejects.toThrow('Test response exceeded the 10 byte response-size limit')

    const streamedTooLarge = new Response('0123456789extra')
    await expect(readBoundedBody(streamedTooLarge, 10, 'Test')).rejects.toThrow(
      'Test response exceeded the 10 byte response-size limit',
    )

    await expect(
      executeBoundedHttpRequest({
        fetch: async () =>
          new Response('x', { headers: { 'content-length': '20' } }),
        url: new URL('https://forge.example/api'),
        method: 'GET',
        label: 'Test',
        headers: {},
        token: '',
        budget: new RequestBudget(2),
        timeoutMs: 1_000,
        maxBytes: 10,
      }),
    ).rejects.toThrow('Test response exceeded the 10 byte response-size limit')

    await expect(
      uploadSinglePhaseReleaseAssets({
        assets: new Map(),
        logger: noopLogger,
        listAssets: async () => [],
        deleteAssetIgnoring404: async () => {},
        uploadAsset: async () => ({ status: 201 }),
        getRetryInfo: () => undefined,
      }),
    ).resolves.toBeUndefined()
  })

  it('parses Retry-After seconds and HTTP-dates and rejects invalid headers', () => {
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
    expect(parseRetryAfterMs('invalid', now)).toBeUndefined()
    expect(parseRetryAfterMs('Mon, 01 Jun 2026 12:00:07 GMT', now)).toBe(7_000)
    expect(parseRetryAfterMs('Mon, 01 Jun 2026 11:59:55 GMT', now)).toBe(0)
    expect(parseRetryAfterMs('Mon Jun  1 12:00:04 2026', now)).toBe(4_000)
  })

  it('handles shared retry, header, rate-limit, link, and abort helpers', async () => {
    const now = Date.UTC(2026, 5, 1, 12, 0, 0)
    const resetSec = Math.floor(now / 1_000) + 12

    expect(getHeaderValue({ 'Retry-After': 3 }, 'retry-after')).toBe('3')
    expect(getHeaderValue(undefined, 'retry-after')).toBeUndefined()

    expect(
      parseRateLimitDelayMs(
        { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(resetSec) },
        403,
        now,
      ),
    ).toBe(12_000)
    expect(
      parseRateLimitDelayMs(
        { 'RateLimit-Remaining': '0', 'RateLimit-Reset': String(resetSec) },
        429,
        now,
      ),
    ).toBe(12_000)
    expect(
      parseRateLimitDelayMs(
        { 'ratelimit-remaining': '0', 'ratelimit-reset': String(resetSec) },
        403,
        now,
      ),
    ).toBe(12_000)
    expect(
      parseRateLimitDelayMs(
        { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(resetSec) },
        502,
        now,
      ),
    ).toBeUndefined()
    expect(
      parseRateLimitDelayMs(
        {
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': `1${'0'.repeat(308)}`,
        },
        403,
        now,
      ),
    ).toBeUndefined()

    expect(normalizeRetries(2.9, 3)).toBe(2)
    expect(normalizeRetries(Number.NaN, 3)).toBe(3)
    expect(normalizeDelayMs(-5, 1_000)).toBe(1_000)
    expect(normalizeDelayMs(250, 1_000)).toBe(250)
    expect(
      computeRetryDelayMs({
        attempt: 1,
        retryAfterMs: undefined,
        baseDelayMs: 1_000,
        maxDelayMs: 60_000,
      }),
    ).toBe(4_000)

    expect(
      getNextLinkUrl(
        '<https://api.github.com/items?page=2>; rel="next", <https://api.github.com/items?page=5>; rel="last"',
      ),
    ).toBe('https://api.github.com/items?page=2')
    expect(getNextLinkUrl(undefined)).toBeUndefined()

    const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' })
    expect(isAbortError(abortErr)).toBe(true)
    expect(isAbortError(new Error('other'))).toBe(false)

    const defaultAbortController = new AbortController()
    defaultAbortController.abort()
    expect(isAbortError(createAbortError(defaultAbortController.signal))).toBe(
      true,
    )
    const customAbortController = new AbortController()
    customAbortController.abort(abortErr)
    expect(createAbortError(customAbortController.signal)).toBe(abortErr)

    await expect(waitWithAbort(0)).resolves.toBeUndefined()
    const controller = new AbortController()
    const waitPromise = waitWithAbort(60_000, controller.signal)
    controller.abort(abortErr)
    await expect(waitPromise).rejects.toBe(abortErr)
  })

  it('maps items concurrently while preserving order and rejecting invalid concurrency', async () => {
    let active = 0
    let peakActive = 0
    const releases = new Map<number, () => void>()
    const mapped = mapConcurrent([3, 1, 2, 0], 2, async (n, i) => {
      active += 1
      peakActive = Math.max(peakActive, active)
      await new Promise<void>((resolve) => releases.set(n, resolve))
      active -= 1
      return n * 10 + i
    })
    await vi.waitFor(() => expect(active).toBe(2))
    releases.get(1)?.()
    await vi.waitFor(() => expect(releases.has(2)).toBe(true))
    releases.get(3)?.()
    await vi.waitFor(() => expect(releases.has(0)).toBe(true))
    releases.get(0)?.()
    releases.get(2)?.()
    await expect(mapped).resolves.toEqual([30, 11, 22, 3])
    expect(peakActive).toBe(2)
    await expect(mapConcurrent([1], 0, async (n) => n)).rejects.toThrow(
      'Concurrency must be a positive safe integer',
    )
  })

  it('hands off active slots directly in createConcurrencyLimiter without microtask overshoot', async () => {
    expect(() => createConcurrencyLimiter(0)).toThrow(
      'Concurrency must be a positive safe integer',
    )
    const limit = createConcurrencyLimiter(1)
    let active = 0
    let peakActive = 0
    let releaseFirst!: () => void
    const firstReady = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })

    const track = async (work: () => Promise<void>) => {
      active += 1
      peakActive = Math.max(peakActive, active)
      try {
        await work()
      } finally {
        active -= 1
      }
    }

    const firstWork = track(() => firstReady)
    const task1 = limit(() => firstWork)
    const task2 = limit(() =>
      track(async () => {
        await Promise.resolve()
      }),
    )

    // Attach to firstWork after limit() registers its await continuation so
    // task3 submits right after task1's finally wakes task2, before task2
    // resumes; peak in-flight count must stay <= 1.
    let task3: Promise<void> | undefined
    const scheduleTask3 = firstWork.then(() => {
      task3 = limit(() =>
        track(async () => {
          await Promise.resolve()
        }),
      )
    })
    releaseFirst()
    await scheduleTask3
    await Promise.all([task1, task2, task3])

    expect(peakActive).toBe(1)
  })

  it('extracts label names, decodes base64 with whitespace, and orders commits/PRs stably', () => {
    expect(
      extractLabelNames(['bug', '', { name: 'feat' }, { name: null }, null]),
    ).toEqual(['bug', 'feat'])
    expect(extractLabelNames(undefined)).toEqual([])
    expect(decodeBase64Content('aGVs\nbG8=')).toBe('hello')
    expect(
      compareCommitsStably(
        { oid: 'a', committedAt: '2026-01-01T00:00:00Z' },
        { oid: 'b', committedAt: '2026-01-01T00:00:00Z' },
      ),
    ).toBeLessThan(0)
    expect(
      compareCommitsStably(
        { oid: 'a', committedAt: '2026-01-01T12:00:00+02:00' },
        { oid: 'b', committedAt: '2026-01-01T11:00:00Z' },
      ),
    ).toBeLessThan(0)
    expect(
      comparePullRequestsStably(
        {
          number: 2,
          baseRepository: 'org/repo',
          mergedAt: '2026-01-01T12:00:00+02:00',
        },
        {
          number: 1,
          baseRepository: 'org/repo',
          mergedAt: '2026-01-01T11:00:00Z',
        },
      ),
    ).toBeLessThan(0)
    expect(
      comparePullRequestsStably(
        {
          number: 1,
          baseRepository: 'org/repo',
          mergedAt: '2026-01-01T00:00:00Z',
        },
        {
          number: 2,
          baseRepository: 'org/repo',
          mergedAt: '2026-01-01T00:00:00Z',
        },
      ),
    ).toBeLessThan(0)
  })

  it('paginates bounded pages and ignores blank or non-numeric total headers', async () => {
    const items = await paginateBounded({
      label: 'Test',
      maxPages: 3,
      maxItems: 10,
      pageSize: 2,
      fetchPage: async (page) =>
        page === 1
          ? { items: ['a'], totalHeader: '', hasNextPage: true }
          : { items: ['b'], totalHeader: 'not-a-number', hasNextPage: false },
    })
    expect(items).toEqual(['a', 'b'])

    await expect(
      paginateBounded({
        label: 'Test',
        maxPages: 3,
        maxItems: 10,
        pageSize: 2,
        fetchPage: async (page) =>
          page === 1
            ? { items: ['a'], totalHeader: '3' }
            : { items: ['b'], totalHeader: '4' },
      }),
    ).rejects.toThrow('Test pagination total changed from 3 to 4')

    await expect(
      paginateBounded({
        label: 'Test',
        maxPages: 3,
        maxItems: 2,
        pageSize: 2,
        overflowMessage: 'custom overflow',
        fetchPage: async () => ({ items: ['a'], totalHeader: '5' }),
      }),
    ).rejects.toThrow('custom overflow')

    await expect(
      paginateBounded({
        label: 'Test',
        maxPages: 3,
        maxItems: 2,
        pageSize: 2,
        fetchPage: async () => ({ items: ['a'], totalHeader: '5' }),
      }),
    ).rejects.toThrow(
      'Test pagination advertised 5 items, above the 2 item limit',
    )

    await expect(
      paginateBounded({
        label: 'Test',
        maxPages: 3,
        maxItems: 1,
        pageSize: 1,
        fetchPage: async () => ({ items: ['a', 'b'] }),
      }),
    ).rejects.toThrow('Test pagination exceeded the 1 item limit')

    await expect(
      paginateBounded({
        label: 'Test',
        maxPages: 3,
        maxItems: 10,
        pageSize: 2,
        fetchPage: async () => ({ items: ['a', 'b'], totalHeader: '1' }),
      }),
    ).rejects.toThrow(
      'Test pagination received 2 items, above the advertised total of 1',
    )

    await expect(
      paginateBounded({
        label: 'Test',
        maxPages: 3,
        maxItems: 10,
        pageSize: 2,
        fetchPage: async (page) =>
          page === 1
            ? { items: ['a'], totalHeader: '2' }
            : { items: [], totalHeader: '2' },
      }),
    ).rejects.toThrow(
      'Test pagination was incomplete: expected 2 items but received 1',
    )

    await expect(
      paginateBounded({
        label: 'Test',
        maxPages: 1,
        maxItems: 10,
        pageSize: 1,
        fetchPage: async () => ({ items: ['a'], hasNextPage: true }),
      }),
    ).rejects.toThrow(
      'Test pagination reached the 1 page limit before proving completion',
    )
  })

  it('supports early termination with shouldStop even when advertised totals exceed maxItems', async () => {
    const pagesFetched: number[] = []
    const items = await paginateBounded({
      label: 'Test',
      maxPages: 5,
      maxItems: 2,
      pageSize: 2,
      fetchPage: async (page) => {
        pagesFetched.push(page)
        return {
          items: page === 1 ? ['hit', 'other'] : ['later'],
          totalHeader: '500',
        }
      },
      shouldStop: (pageItems) => pageItems.includes('hit'),
    })
    expect(items).toEqual(['hit', 'other'])
    expect(pagesFetched).toEqual([1])

    await expect(
      paginateBounded({
        label: 'Test',
        maxPages: 2,
        maxItems: 4,
        pageSize: 2,
        fetchPage: async () => ({
          items: ['miss', 'miss'],
          totalHeader: '500',
        }),
        shouldStop: (pageItems) => pageItems.includes('hit'),
      }),
    ).rejects.toThrow(
      'Test pagination reached the 2 page limit before proving completion',
    )
  })

  it('allows total count drift across pages when allowTotalChange is enabled', async () => {
    const grown = await paginateBounded({
      label: 'Test',
      maxPages: 5,
      maxItems: 10,
      pageSize: 2,
      allowTotalChange: true,
      fetchPage: async (page) =>
        page === 1
          ? { items: ['a', 'b'], totalHeader: '3' }
          : { items: ['c', 'd'], totalHeader: '4' },
    })
    expect(grown).toEqual(['a', 'b', 'c', 'd'])

    const shrunk = await paginateBounded({
      label: 'Test',
      maxPages: 5,
      maxItems: 10,
      pageSize: 2,
      allowTotalChange: true,
      fetchPage: async (page) =>
        page === 1
          ? { items: ['a', 'b'], totalHeader: '4' }
          : { items: [], totalHeader: '1' },
    })
    expect(shrunk).toEqual(['a', 'b'])

    const emptiedEarly = await paginateBounded({
      label: 'Test',
      maxPages: 5,
      maxItems: 10,
      pageSize: 2,
      allowTotalChange: true,
      fetchPage: async (page) =>
        page === 1
          ? { items: ['a'], totalHeader: '3' }
          : { items: [], totalHeader: '3' },
    })
    expect(emptiedEarly).toEqual(['a'])
  })

  it('stops sibling mapConcurrent workers after a failure', async () => {
    const started: number[] = []
    let releaseSibling!: () => void
    const siblingGate = new Promise<void>((resolve) => {
      releaseSibling = resolve
    })

    await expect(
      mapConcurrent([0, 1, 2, 3, 4, 5], 2, async (item) => {
        started.push(item)
        if (item === 0) throw new Error('boom')
        await siblingGate
        return item
      }),
    ).rejects.toThrow('boom')

    releaseSibling()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(started).toEqual([0, 1])
  })

  it('redacts tokens in error metadata headers from executeBoundedHttpRequest', async () => {
    await expect(
      executeBoundedHttpRequest({
        label: 'GitLab',
        fetch: async () =>
          new Response('secret-tok in body', {
            status: 401,
            headers: { 'x-request-id': 'req-secret-tok' },
          }),
        url: new URL('https://gitlab.example/api/v4/projects'),
        method: 'GET',
        headers: {},
        token: 'secret-tok',
        budget: new RequestBudget(5),
        timeoutMs: 1_000,
        maxBytes: 1_024,
        formatErrorMetadata: (headers) =>
          `request id: ${headers['x-request-id']}`,
      }),
    ).rejects.toThrow(
      'GitLab GET request failed with 401: [REDACTED] in body | request id: req-[REDACTED]',
    )
  })
})
