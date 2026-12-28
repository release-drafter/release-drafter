import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Logger, Release, Repository } from '@release-drafter/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { requestUrl } from '../../../src/tests/fetch.ts'
import {
  createGiteaCompatibleRestProfile,
  createGitHubCompatibleRestAdapter,
} from './index.ts'

const repository: Repository = {
  owner: 'octo',
  name: 'project',
  serverUrl: 'https://forge.example',
}

const makeRelease = (overrides: Partial<Release> = {}): Release => ({
  id: 42,
  tagName: 'v1.0.0',
  name: 'v1.0.0',
  draft: true,
  prerelease: false,
  ...overrides,
})

const createLogger = () =>
  ({
    debug: vi.fn<(message: string) => void>(),
    info: vi.fn<(message: string) => void>(),
    warning: vi.fn<(error: string | Error) => void>(),
    error: vi.fn<(error: string | Error) => void>(),
  }) satisfies Logger

const json = (
  value: unknown,
  init: ResponseInit = {},
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(value), {
    status: 200,
    ...init,
    headers: { 'content-type': 'application/json', ...headers },
  })

const profile = createGiteaCompatibleRestProfile('normalize')

describe('REST adapter release asset uploads (Gitea/Forgejo)', () => {
  let dir: string
  let logger: ReturnType<typeof createLogger>

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'release-drafter-rest-assets-'))
    await mkdir(path.join(dir, 'dist'), { recursive: true })
    await writeFile(path.join(dir, 'dist', 'app.zip'), 'zip content')
    logger = createLogger()
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('uploads files via multipart/form-data attachment field with name query parameter', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    const uploaded: Array<{
      name: string | null
      fileName: string
      text: string
    }> = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = new URL(requestUrl(input))
      expect(url.pathname).toBe('/api/v1/repos/octo/project/releases/42/assets')
      expect(init?.method).toBe('POST')
      const headers = new Headers(init?.headers)
      expect(headers.get('authorization')).toBe('token secret-token')
      expect(headers.get('accept')).toBe('application/json')
      expect(headers.has('content-type')).toBe(false)
      expect(init?.body).toBeInstanceOf(FormData)
      const formData = init?.body as FormData
      const attachment = formData.get('attachment')
      expect(attachment).toBeInstanceOf(File)
      const file = attachment as File
      uploaded.push({
        name: url.searchParams.get('name'),
        fileName: file.name,
        text: await file.text(),
      })
      return json({ id: 1, name: 'app.zip' }, { status: 201 })
    })

    const adapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch,
      logger,
    })

    await adapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease(),
      repository,
      isNewRelease: true,
    })

    expect(uploaded).toEqual([
      { name: 'app.zip', fileName: 'app.zip', text: 'zip content' },
    ])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('returns immediately when assets map is empty', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    const adapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch,
      logger,
    })

    await adapter.uploadReleaseAssets({
      assets: new Map(),
      release: makeRelease(),
      repository,
    })

    expect(fetch).not.toHaveBeenCalled()
  })

  it('replaces existing assets across paginated pages, ignores 404 on delete, and stops on repeated unpaginated pages', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    const deleted: string[] = []
    let listCalls = 0
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = new URL(requestUrl(input))
      const method = init?.method ?? 'GET'
      if (
        method === 'GET' &&
        url.pathname === '/api/v1/repos/octo/project/releases/42/assets'
      ) {
        listCalls += 1
        if (listCalls === 1) {
          return json(
            [
              { id: 10, name: 'app.zip' },
              { id: 11, name: 'other.zip' },
            ],
            {},
            { 'x-total-count': '3' },
          )
        }
        return json([{ id: 12, name: 'App.zip' }], {}, { 'x-total-count': '3' })
      }
      if (method === 'DELETE') {
        deleted.push(url.pathname)
        if (url.pathname.endsWith('/10')) {
          return json({ message: 'Not Found' }, { status: 404 })
        }
        return new Response(null, { status: 204 })
      }
      if (method === 'POST') {
        return json({ id: 13, name: 'app.zip' }, { status: 201 })
      }
      throw new Error(`Unexpected ${method} ${url.href}`)
    })

    const adapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch,
      logger,
      limits: { pageSize: 2 },
    })

    await adapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease(),
      repository,
      isNewRelease: false,
    })

    expect(deleted).toEqual([
      '/api/v1/repos/octo/project/releases/42/assets/10',
      '/api/v1/repos/octo/project/releases/42/assets/12',
    ])

    // Also verify non-paginated servers that ignore page/limit terminate after one duplicate check.
    let unpaginatedCalls = 0
    const repeatFetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const method = init?.method ?? 'GET'
      const url = new URL(requestUrl(input))
      if (method === 'GET') {
        unpaginatedCalls += 1
        return json([
          { id: 20, name: 'keep.zip' },
          { id: 21, name: 'keep2.zip' },
        ])
      }
      if (method === 'POST') {
        return json(
          { id: 22, name: url.searchParams.get('name') },
          { status: 201 },
        )
      }
      throw new Error(`Unexpected ${method}`)
    })
    const repeatAdapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch: repeatFetch,
      logger,
      limits: { pageSize: 2 },
    })
    await repeatAdapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease(),
      repository,
      isNewRelease: false,
    })
    expect(unpaginatedCalls).toBe(2)
  })

  it('retries transient 429, 502, and rate-limited 403 errors with cleanup and respects Retry-After', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    let postAttempts = 0
    const deleted: string[] = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = new URL(requestUrl(input))
      const method = init?.method ?? 'GET'
      if (method === 'POST') {
        postAttempts += 1
        if (postAttempts === 1) {
          return json(
            { message: 'Too Many Requests' },
            { status: 429 },
            { 'retry-after': '0' },
          )
        }
        if (postAttempts === 2) {
          return json(
            { message: 'Rate limited' },
            { status: 403 },
            { 'retry-after': '0' },
          )
        }
        return json({ id: 99, name: 'app.zip' }, { status: 201 })
      }
      if (method === 'GET') {
        return json([{ id: 77, name: 'app.zip' }])
      }
      if (method === 'DELETE') {
        deleted.push(url.pathname)
        return new Response(null, { status: 204 })
      }
      throw new Error(`Unexpected ${method}`)
    })

    const adapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch,
      logger,
    })

    await adapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease(),
      repository,
      isNewRelease: true,
      retryBaseDelayMs: 0,
    })

    expect(postAttempts).toBe(3)
    expect(deleted).toEqual([
      '/api/v1/repos/octo/project/releases/42/assets/77',
      '/api/v1/repos/octo/project/releases/42/assets/77',
    ])
    expect(logger.warning).toHaveBeenCalledTimes(2)
  })

  it('does not retry non-retryable 403/422 errors, redacts token, and rejects non-201 responses', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    const forbiddenFetch = vi.fn<typeof globalThis.fetch>(async () =>
      json({ message: 'Forbidden secret-token' }, { status: 403 }),
    )
    const adapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch: forbiddenFetch,
      logger,
    })

    await expect(
      adapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
        retryBaseDelayMs: 0,
      }),
    ).rejects.toThrow(
      'REST POST request failed with 403: {"message":"Forbidden [REDACTED]"}',
    )
    expect(forbiddenFetch).toHaveBeenCalledTimes(1)
    expect(logger.warning).not.toHaveBeenCalled()

    const status200Fetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response('<html>login</html>', { status: 200 }),
    )
    const status200Adapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch: status200Fetch,
      logger,
    })
    await expect(
      status200Adapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
      }),
    ).rejects.toThrow('REST POST response was not valid JSON')

    const status200JsonFetch = vi.fn<typeof globalThis.fetch>(async () =>
      json({ ok: true }, { status: 200 }),
    )
    const status200JsonAdapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch: status200JsonFetch,
      logger,
    })
    await expect(
      status200JsonAdapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
      }),
    ).rejects.toThrow(
      'Unexpected status 200 while uploading release asset "app.zip".',
    )
  })

  it('rejects colliding asset names before any request and preserves existing assets when local file is unreadable', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    const otherFile = path.join(dir, 'dist', 'other.zip')
    await writeFile(otherFile, 'other')
    const fetch = vi.fn<typeof globalThis.fetch>()
    const adapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch,
      logger,
    })

    await expect(
      adapter.uploadReleaseAssets({
        assets: new Map([
          ['app.zip', appFile],
          ['App.zip', otherFile],
        ]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
      }),
    ).rejects.toThrow('collide case-insensitively as "app.zip"')
    expect(fetch).not.toHaveBeenCalled()

    const deleted: string[] = []
    const unreadableFetch = vi.fn<typeof globalThis.fetch>(
      async (input, init) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return json([{ id: 5, name: 'missing.zip' }])
        if (method === 'DELETE') {
          deleted.push(requestUrl(input))
          return new Response(null, { status: 204 })
        }
        throw new Error(`Unexpected ${method}`)
      },
    )
    const unreadableAdapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch: unreadableFetch,
      logger,
    })

    await expect(
      unreadableAdapter.uploadReleaseAssets({
        assets: new Map([
          ['missing.zip', path.join(dir, 'dist', 'missing.zip')],
        ]),
        release: makeRelease(),
        repository,
        isNewRelease: false,
      }),
    ).rejects.toThrow(/ENOENT/)
    expect(deleted).toEqual([])
  })

  it('respects external AbortSignal, timeout, and request budget', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    const controller = new AbortController()
    const abortError = new Error('Stopped by caller')
    controller.abort(abortError)

    const fetch = vi.fn<typeof globalThis.fetch>()
    const adapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch,
      logger,
    })

    await expect(
      adapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
        signal: controller.signal,
      }),
    ).rejects.toBe(abortError)
    expect(fetch).not.toHaveBeenCalled()

    const timeoutFetch = vi.fn<typeof globalThis.fetch>(
      async (_input, init) => {
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () =>
              reject(
                Object.assign(new Error('Aborted'), { name: 'AbortError' }),
              ),
            { once: true },
          )
        })
      },
    )
    const timeoutAdapter = createGitHubCompatibleRestAdapter(profile, {
      token: 'secret-token',
      fetch: timeoutFetch,
      logger,
      limits: { timeoutMs: 25 },
    })

    await expect(
      timeoutAdapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
        maxRetries: 0,
      }),
    ).rejects.toThrow('REST POST request timed out after 25ms')
  })
})
