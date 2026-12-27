import { describe, expect, it } from 'vite-plus/test'
import {
  compareCommitsStably,
  comparePullRequestsStably,
  decodeBase64Content,
  extractLabelNames,
  formatErrorMessage,
  mapConcurrent,
  paginateBounded,
  parseRetryAfterMs,
  readBoundedBody,
  redactToken,
  stripBranchRefPrefix,
  stripTagPrefix,
  trimTrailingSlashes,
} from './adapter-utils.ts'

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
  })

  it('parses Retry-After seconds and HTTP-dates', () => {
    const now = Date.UTC(2026, 5, 1, 12, 0, 0)
    expect(parseRetryAfterMs('5', now)).toBe(5_000)
    expect(parseRetryAfterMs('Mon, 01 Jun 2026 12:00:07 GMT', now)).toBe(7_000)
    expect(parseRetryAfterMs('invalid', now)).toBeUndefined()
  })

  it('maps items concurrently while preserving order and rejecting invalid concurrency', async () => {
    await expect(
      mapConcurrent([1, 2, 3], 2, async (n, i) => n * 10 + i),
    ).resolves.toEqual([10, 21, 32])
    await expect(mapConcurrent([1], 0, async (n) => n)).rejects.toThrow(
      'Concurrency must be a positive safe integer',
    )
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
})
