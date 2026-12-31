import { describe, expect, it, vi } from 'vite-plus/test'
import { requestUrl } from '../../../src/tests/fetch.ts'
import {
  GitLabClient,
  type GitLabProjectDetailsCache,
} from './gitlab-client.ts'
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

describe('GitLab projectDetails caching', () => {
  it('deduplicates concurrent and subsequent projectDetails calls on one client', async () => {
    let releaseFetch!: () => void
    const gate = new Promise<void>((resolve) => {
      releaseFetch = resolve
    })
    const fetch = vi.fn<typeof globalThis.fetch>(async () => {
      await gate
      return Response.json({ id: 42, default_branch: 'main' })
    })
    const client = new GitLabClient(
      { token: 'token', fetch, defaults: defaultGitLabAdapterLimits },
      repository,
    )

    const first = client.projectDetails('owner/repo', client.budget())
    const second = client.projectDetails('owner/repo', client.budget())
    releaseFetch()
    const [firstResult, secondResult] = await Promise.all([first, second])
    const thirdResult = await client.projectDetails(
      'owner/repo',
      client.budget(),
    )

    expect(firstResult.data).toEqual({ id: 42, default_branch: 'main' })
    expect(secondResult.data).toEqual({ id: 42, default_branch: 'main' })
    expect(thirdResult.data).toEqual({ id: 42, default_branch: 'main' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('keys shared projectDetails cache by API URL and repository path', async () => {
    const sharedCache: GitLabProjectDetailsCache = new Map()
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      return Response.json({
        id: url.hostname === 'gitlab-a.example' ? 1 : 2,
        default_branch: url.pathname.endsWith('repo-b') ? 'trunk' : 'main',
      })
    })
    const clientA = new GitLabClient(
      {
        token: 'token',
        fetch,
        defaults: defaultGitLabAdapterLimits,
        projectDetailsCache: sharedCache,
      },
      { owner: 'owner', name: 'repo-a', serverUrl: 'https://gitlab-a.example' },
    )
    const clientB = new GitLabClient(
      {
        token: 'token',
        fetch,
        defaults: defaultGitLabAdapterLimits,
        projectDetailsCache: sharedCache,
      },
      { owner: 'owner', name: 'repo-a', serverUrl: 'https://gitlab-b.example' },
    )

    const aRepoA = await clientA.projectDetails(
      'owner/repo-a',
      clientA.budget(),
    )
    const aRepoB = await clientA.projectDetails(
      'owner/repo-b',
      clientA.budget(),
    )
    const bRepoA = await clientB.projectDetails(
      'owner/repo-a',
      clientB.budget(),
    )

    expect(aRepoA.data).toEqual({ id: 1, default_branch: 'main' })
    expect(aRepoB.data).toEqual({ id: 1, default_branch: 'trunk' })
    expect(bRepoA.data).toEqual({ id: 2, default_branch: 'main' })
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('evicts failed projectDetails requests so transient errors can retry', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        Response.json({ message: 'Internal Server Error' }, { status: 500 }),
      )
      .mockResolvedValueOnce(Response.json({ id: 7, default_branch: 'main' }))
    const client = new GitLabClient(
      {
        token: 'token',
        fetch,
        defaults: defaultGitLabAdapterLimits,
        limits: { retries: 0 },
      },
      repository,
    )

    await expect(
      client.projectDetails('owner/repo', client.budget()),
    ).rejects.toThrow('GitLab GET request failed with 500')

    const retry = await client.projectDetails('owner/repo', client.budget())
    expect(retry.data).toEqual({ id: 7, default_branch: 'main' })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('handles AbortSignal cancellation for single and shared projectDetails waiters', async () => {
    let fetchAborted = false
    let releaseSecondFetch!: () => void
    const secondGate = new Promise<void>((resolve) => {
      releaseSecondFetch = resolve
    })
    let callCount = 0
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      callCount += 1
      if (callCount === 1) {
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => {
              fetchAborted = true
              reject(
                Object.assign(new Error('Aborted'), { name: 'AbortError' }),
              )
            },
            { once: true },
          )
        })
      }
      await secondGate
      return Response.json({ id: 99, default_branch: 'main' })
    })
    const client = new GitLabClient(
      {
        token: 'token',
        fetch,
        defaults: defaultGitLabAdapterLimits,
        limits: { retries: 0 },
      },
      repository,
    )

    // Sole waiter aborting cancels the underlying fetch and evicts the cache.
    const soloController = new AbortController()
    const soloReason = new Error('solo cancel')
    const soloPromise = client.projectDetails(
      'owner/repo',
      client.budget(),
      soloController.signal,
    )
    soloController.abort(soloReason)
    await expect(soloPromise).rejects.toBe(soloReason)
    expect(fetchAborted).toBe(true)

    // Shared in-flight request survives when one waiter aborts while another remains.
    const waiterController = new AbortController()
    const waiterReason = new Error('waiter cancel')
    const survivorPromise = client.projectDetails('owner/repo', client.budget())
    const abortedWaiter = client.projectDetails(
      'owner/repo',
      client.budget(),
      waiterController.signal,
    )
    waiterController.abort(waiterReason)
    await expect(abortedWaiter).rejects.toBe(waiterReason)

    releaseSecondFetch()
    await expect(survivorPromise).resolves.toMatchObject({
      data: { id: 99, default_branch: 'main' },
    })
    expect(fetch).toHaveBeenCalledTimes(2)

    // Pre-aborted signal still rejects even when the project details are cached.
    await expect(
      client.projectDetails(
        'owner/repo',
        client.budget(),
        waiterController.signal,
      ),
    ).rejects.toBe(waiterReason)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('evicts the cache entry synchronously when the last waiter aborts so a concurrent new caller starts fresh', async () => {
    let resolveAbortedFetch!: () => void
    const abortedFetchDelay = new Promise<void>((resolve) => {
      resolveAbortedFetch = resolve
    })
    let calls = 0
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      calls += 1
      if (calls === 1) {
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => {
              void abortedFetchDelay.then(() =>
                reject(
                  Object.assign(new Error('Aborted'), { name: 'AbortError' }),
                ),
              )
            },
            { once: true },
          )
        })
      }
      return Response.json({ id: 55, default_branch: 'main' })
    })
    const client = new GitLabClient(
      {
        token: 'token',
        fetch,
        defaults: defaultGitLabAdapterLimits,
        limits: { retries: 0 },
      },
      repository,
    )

    const controller = new AbortController()
    const first = client.projectDetails(
      'owner/repo',
      client.budget(),
      controller.signal,
    )
    controller.abort(new Error('cancelled'))
    // Immediately issue a new request before the aborted first fetch rejects.
    const second = client.projectDetails('owner/repo', client.budget())
    resolveAbortedFetch()

    await expect(first).rejects.toThrow('cancelled')
    await expect(second).resolves.toMatchObject({
      data: { id: 55, default_branch: 'main' },
    })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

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

  it('expires cached project details after the cache TTL', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      const fetch = vi.fn<typeof globalThis.fetch>(async () => {
        calls += 1
        return Response.json({
          id: calls === 1 ? 41 : 42,
          default_branch: calls === 1 ? 'old' : 'new',
        })
      })
      const cache = new Map()
      const client = new GitLabClient(
        {
          token: 'token',
          fetch,
          defaults: defaultGitLabAdapterLimits,
          projectDetailsCache: cache,
        },
        repository,
      )

      await expect(
        client.projectDetails('owner/repo', client.budget()),
      ).resolves.toMatchObject({ data: { id: 41, default_branch: 'old' } })
      await vi.advanceTimersByTimeAsync(60_000)
      await expect(
        client.projectDetails('owner/repo', client.budget()),
      ).resolves.toMatchObject({ data: { id: 42, default_branch: 'new' } })
      expect(fetch).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
})
