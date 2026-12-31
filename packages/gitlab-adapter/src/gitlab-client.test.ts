import { describe, expect, it, vi } from 'vite-plus/test'
import { requestUrl } from '../../../src/tests/fetch.ts'
import { GitLabClient } from './gitlab-client.ts'
import { defaultGitLabAdapterLimits } from './types.ts'

const repository = {
  owner: 'owner',
  name: 'repo',
  serverUrl: 'https://gitlab.example',
}

describe('GitLab query parameter serialization', () => {
  it('preserves a string ref in repository file requests', async () => {
    const file = { encoding: 'base64', content: 'dGVtcGxhdGU6IG5vdGVz' }
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json(file),
    )
    const client = new GitLabClient(
      { token: 'token', fetch, defaults: defaultGitLabAdapterLimits },
      repository,
    )

    const result = await client.repositoryFile(
      'owner/repo',
      '.github/release.yml',
      'stable',
      client.budget(),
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
    const client = new GitLabClient(
      { token: 'token', fetch, defaults: defaultGitLabAdapterLimits },
      repository,
    )

    await expect(
      client.repositoryFile(
        'owner/repo',
        '.github/release.yml',
        { nested: 'stable' } as unknown as string,
        client.budget(),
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
    const htmlClient = new GitLabClient(
      {
        token: longToken,
        fetch: htmlFetch,
        defaults: defaultGitLabAdapterLimits,
        limits: { retries: 3, retryBaseDelayMs: 1 },
      },
      repository,
    )
    const htmlError = await htmlClient
      .projectDetails('owner/repo', htmlClient.budget())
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
      const ordinaryClient = new GitLabClient(
        {
          token: 'secret-gl-token',
          fetch: ordinaryFetch,
          defaults: defaultGitLabAdapterLimits,
          logger: { debug, info() {}, warning() {}, error() {} },
        },
        repository,
      )
      const promise = ordinaryClient.projectDetails(
        'owner/repo',
        ordinaryClient.budget(),
      )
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
      const excessiveClient = new GitLabClient(
        {
          token: 'secret-gl-token',
          fetch: excessiveFetch,
          defaults: defaultGitLabAdapterLimits,
        },
        repository,
      )
      await expect(
        excessiveClient.projectDetails('owner/repo', excessiveClient.budget()),
      ).rejects.toThrow('429')
      expect(excessiveFetch).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})
