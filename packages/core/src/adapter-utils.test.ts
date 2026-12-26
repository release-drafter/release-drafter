import { describe, expect, it } from 'vite-plus/test'
import {
  compareCommitsStably,
  comparePullRequestsStably,
  decodeBase64Content,
  extractLabelNames,
  formatErrorMessage,
  mapConcurrent,
  parseRetryAfterMs,
  readBoundedBody,
  redactToken,
  stripBranchRefPrefix,
  trimTrailingSlashes,
} from './adapter-utils.ts'

describe('adapter utilities', () => {
  it('trims trailing slashes and strips refs/heads/ prefixes', () => {
    expect(trimTrailingSlashes('https://github.com///')).toBe(
      'https://github.com',
    )
    expect(stripBranchRefPrefix('refs/heads/main')).toBe('main')
    expect(stripBranchRefPrefix('refs/tags/v1.0.0')).toBe('refs/tags/v1.0.0')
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
})
