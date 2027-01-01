import { describe, expect, it, vi } from 'vite-plus/test'
import { requestUrl } from '../../../src/tests/fetch.ts'
import { GitLabClient } from './gitlab-client.ts'

const serverUrl = 'https://gitlab.example'

describe('GitLab query parameter serialization', () => {
  it('preserves a string ref in repository file requests', async () => {
    const file = { encoding: 'base64', content: 'dGVtcGxhdGU6IG5vdGVz' }
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json(file),
    )
    const project = new GitLabClient({
      token: 'token',
      fetch,
      serverUrl,
    }).forProject('owner/repo')

    const result = await project.request<{ encoding: string; content: string }>(
      'GET',
      `repository/files/${encodeURIComponent('.github/release.yml')}`,
      { searchParams: { ref: 'stable' } },
    )
    expect(result.data).toEqual(file)
    expect(result.status).toBe(200)
    expect(
      fetch.mock.calls.map(([input]) =>
        new URL(requestUrl(input)).searchParams.get('ref'),
      ),
    ).toEqual(['stable'])
  })

  it('rejects an object ref before sending a request', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    const project = new GitLabClient({
      token: 'token',
      fetch,
      serverUrl,
    }).forProject('owner/repo')

    await expect(
      project.request(
        'GET',
        `repository/files/${encodeURIComponent('.github/release.yml')}`,
        { searchParams: { ref: { nested: 'stable' } } },
      ),
    ).rejects.toThrow(
      'GitLab query parameter "ref" must be a primitive value or array',
    )
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('GitLabClient response handling and retries', () => {
  it('does not retry deterministic non-JSON 200 responses and omits response excerpts', async () => {
    const longToken = 'glpat-abcdefghij1234567890klmnopqrstuvwxyz'
    const htmlFetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response(`${longToken} html`, { status: 200 }),
    )
    const htmlClient = new GitLabClient({
      token: longToken,
      fetch: htmlFetch,
      serverUrl,
      limits: { retries: 3, retryBaseDelayMs: 1 },
    })
    const htmlError = await htmlClient
      .forProject('owner/repo')
      .projectDetails()
      .catch((error: unknown) => error)
    expect(htmlError).toBeInstanceOf(Error)
    expect((htmlError as Error).message).toBe(
      'GitLab GET response was not valid JSON',
    )
    expect(htmlFetch).toHaveBeenCalledTimes(1)
  })

  it('retries ordinary 6s Retry-After under default limits, redacts debug headers, and fails fast above 60s', async () => {
    vi.useFakeTimers()
    try {
      const debug = vi.fn<(message: string) => void>()
      const ordinaryFetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(
          new Response('slow down', {
            status: 429,
            headers: {
              'retry-after': '6',
              'x-request-id': 'req-secret-gl-token',
            },
          }),
        )
        .mockResolvedValueOnce(
          Response.json({ id: 42, default_branch: 'main' }),
        )
      const ordinaryClient = new GitLabClient({
        token: 'secret-gl-token',
        fetch: ordinaryFetch,
        serverUrl,
        logger: { debug, info() {}, warning() {}, error() {} },
      })
      const promise = ordinaryClient.forProject('owner/repo').projectDetails()
      await vi.advanceTimersByTimeAsync(5_999)
      expect(ordinaryFetch).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      await expect(promise).resolves.toMatchObject({ data: { id: 42 } })
      expect(ordinaryFetch).toHaveBeenCalledTimes(2)
      expect(debug).toHaveBeenCalledWith(
        expect.stringContaining('req-[REDACTED]'),
      )

      const excessiveFetch = vi.fn<typeof globalThis.fetch>(
        async () =>
          new Response('slow down', {
            status: 429,
            headers: { 'retry-after': '61' },
          }),
      )
      const excessiveClient = new GitLabClient({
        token: 'secret-gl-token',
        fetch: excessiveFetch,
        serverUrl,
      })
      await expect(
        excessiveClient.forProject('owner/repo').projectDetails(),
      ).rejects.toThrow('429')
      expect(excessiveFetch).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('rejects non-array paginated responses cleanly', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response('', { status: 200 }),
    )
    const project = new GitLabClient({
      token: 'token',
      fetch,
      serverUrl,
    }).forProject('owner/repo')
    await expect(project.paginated('releases')).rejects.toThrow(
      'GitLab paginated response was not an array',
    )
  })
})
