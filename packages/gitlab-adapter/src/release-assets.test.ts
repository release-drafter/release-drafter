import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Logger, Release, Repository } from '@release-drafter/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { requestBody, requestUrl } from '../../../src/tests/fetch.ts'
import {
  GitLabAdapter,
  sanitizeGitLabPackageFileName,
  sanitizeGitLabPackageVersion,
} from './index.ts'

const repository: Repository = {
  owner: 'group/subgroup',
  name: 'project',
  serverUrl: 'https://gitlab.example',
}

const makeRelease = (overrides: Partial<Release> = {}): Release => ({
  id: 'v1.2.3',
  tagName: 'v1.2.3',
  name: 'v1.2.3',
  draft: false,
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

describe('GitLab release asset helpers', () => {
  it('sanitizes tag names to valid GitLab Generic Package versions', () => {
    expect(sanitizeGitLabPackageVersion('v1.2.3')).toBe('v1.2.3')
    expect(sanitizeGitLabPackageVersion('1.2.3-rc.1+build.4')).toBe(
      '1.2.3-rc.1+build.4',
    )
    expect(sanitizeGitLabPackageVersion('release/v1.0.0')).toBe(
      'release-v1.0.0',
    )
    expect(sanitizeGitLabPackageVersion('v1..2')).toBe('v1.2')
    expect(sanitizeGitLabPackageVersion('café/v1.0')).toBe('cafe-v1.0')
    expect(sanitizeGitLabPackageVersion('...')).toBe('0.0.0')
    expect(sanitizeGitLabPackageVersion('///')).toBe('0.0.0')
  })

  it('sanitizes filenames for GitLab Generic Packages and direct_asset_path', () => {
    expect(sanitizeGitLabPackageFileName('app.zip')).toBe('app.zip')
    expect(sanitizeGitLabPackageFileName('my-app_1.0.tar.gz')).toBe(
      'my-app_1.0.tar.gz',
    )
    expect(sanitizeGitLabPackageFileName('My App (1).dmg')).toBe('My.App.1.dmg')
    expect(sanitizeGitLabPackageFileName('app+linux@2.zip')).toBe(
      'app.linux.2.zip',
    )
    expect(sanitizeGitLabPackageFileName('.env')).toBe('default.env')
    expect(sanitizeGitLabPackageFileName('日本語.zip')).toBe('default.zip')
    expect(sanitizeGitLabPackageFileName('....')).toBe('default')
  })
})

describe('GitLabAdapter.uploadReleaseAssets', () => {
  let dir: string
  let logger: ReturnType<typeof createLogger>

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'release-drafter-gitlab-assets-'))
    await mkdir(path.join(dir, 'dist'), { recursive: true })
    await writeFile(path.join(dir, 'dist', 'app.zip'), 'zip content')
    logger = createLogger()
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('uploads to Generic Package Registry and attaches a package release link', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    const requests: Array<{
      method: string
      pathname: string
      contentType: string | null
      body?: unknown
    }> = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = new URL(requestUrl(input))
      const method = init?.method ?? 'GET'
      const headers = new Headers(init?.headers)
      expect(headers.get('private-token')).toBe('gitlab-token')
      if (method === 'PUT') {
        const blob = init?.body as Blob
        requests.push({
          method,
          pathname: url.pathname,
          contentType: headers.get('content-type'),
          body: await blob.text(),
        })
        return json({ message: '201 Created' }, { status: 201 })
      }
      if (method === 'POST') {
        const parsed = JSON.parse(requestBody(init))
        requests.push({
          method,
          pathname: url.pathname,
          contentType: headers.get('content-type'),
          body: parsed,
        })
        return json({ id: 10, ...parsed }, { status: 201 })
      }
      throw new Error(`Unexpected ${method} ${url.href}`)
    })

    const adapter = new GitLabAdapter({
      token: 'gitlab-token',
      fetch,
      logger,
    })

    await adapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease({ tagName: 'release/v1.2.3' }),
      repository,
      isNewRelease: true,
    })

    const expectedPackageUrl =
      'https://gitlab.example/api/v4/projects/group%2Fsubgroup%2Fproject/packages/generic/release-assets/release-v1.2.3/app.zip'
    expect(requests).toEqual([
      {
        method: 'PUT',
        pathname:
          '/api/v4/projects/group%2Fsubgroup%2Fproject/packages/generic/release-assets/release-v1.2.3/app.zip',
        contentType: 'application/octet-stream',
        body: 'zip content',
      },
      {
        method: 'POST',
        pathname:
          '/api/v4/projects/group%2Fsubgroup%2Fproject/releases/release%2Fv1.2.3/assets/links',
        contentType: 'application/json',
        body: {
          name: 'app.zip',
          url: expectedPackageUrl,
          link_type: 'package',
          direct_asset_path: '/app.zip',
        },
      },
    ])
  })

  it('returns immediately when assets map is empty', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    const adapter = new GitLabAdapter({ token: 'gitlab-token', fetch, logger })

    await adapter.uploadReleaseAssets({
      assets: new Map(),
      release: makeRelease(),
      repository,
    })

    expect(fetch).not.toHaveBeenCalled()
  })

  it('lists paginated existing links, replaces conflicting links ignoring 404, and creates sanitized link', async () => {
    const spacedFile = path.join(dir, 'dist', 'My App.zip')
    await writeFile(spacedFile, 'spaced zip')
    const deletedPaths: string[] = []
    let linkBody: unknown
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = new URL(requestUrl(input))
      const method = init?.method ?? 'GET'
      if (method === 'GET' && url.pathname.endsWith('/assets/links')) {
        const page = url.searchParams.get('page')
        if (page === '1') {
          return json(
            [
              { id: 1, name: 'My App.zip', url: 'https://old/1' },
              { id: 2, name: 'other.zip', url: 'https://old/other' },
            ],
            {},
            { 'x-total': '3', 'x-next-page': '2' },
          )
        }
        return json(
          [
            {
              id: 3,
              name: 'legacy-name',
              url: 'https://old/3',
              direct_asset_path: '/My.App.zip',
            },
          ],
          {},
          { 'x-total': '3' },
        )
      }
      if (method === 'PUT') {
        return json({ message: '201 Created' }, { status: 201 })
      }
      if (method === 'DELETE') {
        deletedPaths.push(url.pathname)
        if (url.pathname.endsWith('/1')) {
          return json({ message: '404 Not found' }, { status: 404 })
        }
        return new Response(null, { status: 204 })
      }
      if (method === 'POST') {
        linkBody = JSON.parse(requestBody(init))
        return json({ id: 4, ...(linkBody as object) }, { status: 201 })
      }
      throw new Error(`Unexpected ${method} ${url.href}`)
    })

    const adapter = new GitLabAdapter({
      token: 'gitlab-token',
      fetch,
      logger,
      limits: { pageSize: 2 },
    })

    await adapter.uploadReleaseAssets({
      assets: new Map([['My App.zip', spacedFile]]),
      release: makeRelease(),
      repository,
      isNewRelease: false,
    })

    expect(deletedPaths).toEqual([
      '/api/v4/projects/group%2Fsubgroup%2Fproject/releases/v1.2.3/assets/links/1',
      '/api/v4/projects/group%2Fsubgroup%2Fproject/releases/v1.2.3/assets/links/3',
    ])
    expect(linkBody).toEqual({
      name: 'My App.zip',
      url: 'https://gitlab.example/api/v4/projects/group%2Fsubgroup%2Fproject/packages/generic/release-assets/v1.2.3/My.App.zip',
      link_type: 'package',
      direct_asset_path: '/My.App.zip',
    })
  })

  it('surfaces actionable errors when Package Registry returns 403 or 404', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')

    const forbiddenAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async () =>
        json({ message: '403 Forbidden gitlab-token' }, { status: 403 }),
      ),
    })

    await expect(
      forbiddenAdapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
        retryBaseDelayMs: 0,
      }),
    ).rejects.toThrow(
      /Package Registry is enabled.*write_package_registry.*\[REDACTED\]/,
    )

    const notFoundAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async () =>
        json({ message: '404 Project Not Found' }, { status: 404 }),
      ),
    })

    await expect(
      notFoundAdapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
        retryBaseDelayMs: 0,
      }),
    ).rejects.toThrow(/Package Registry is enabled.*404/)
  })

  it('retries transient 429/502 errors on both package PUT and release link POST with cleanup', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    let putAttempts = 0
    let postAttempts = 0
    const deletedLinks: string[] = []

    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = new URL(requestUrl(input))
      const method = init?.method ?? 'GET'
      if (method === 'PUT') {
        putAttempts += 1
        if (putAttempts === 1) {
          return json(
            { message: 'Too Many Requests' },
            { status: 429 },
            { 'retry-after': '0' },
          )
        }
        return json({ message: '201 Created' }, { status: 201 })
      }
      if (method === 'POST') {
        postAttempts += 1
        if (postAttempts === 1) {
          return json({ message: 'Bad Gateway' }, { status: 502 })
        }
        return json({ id: 22 }, { status: 201 })
      }
      if (method === 'GET' && url.pathname.endsWith('/assets/links')) {
        return json([{ id: 21, name: 'app.zip', url: 'https://old' }])
      }
      if (method === 'DELETE') {
        deletedLinks.push(url.pathname)
        return new Response(null, { status: 204 })
      }
      throw new Error(`Unexpected ${method} ${url.href}`)
    })

    const adapter = new GitLabAdapter({
      token: 'gitlab-token',
      fetch,
      logger,
      limits: { retries: 2, retryBaseDelayMs: 1 },
    })

    await adapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease(),
      repository,
      isNewRelease: true,
      retryBaseDelayMs: 0,
    })

    expect(putAttempts).toBe(2)
    expect(postAttempts).toBe(2)
    expect(deletedLinks).toEqual([
      '/api/v4/projects/group%2Fsubgroup%2Fproject/releases/v1.2.3/assets/links/21',
    ])
    expect(logger.warning).toHaveBeenCalledTimes(2)
  })

  it('rejects non-201 statuses, colliding names, unreadable files, and external aborts', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    const otherFile = path.join(dir, 'dist', 'other.zip')
    await writeFile(otherFile, 'other')

    const unusedFetch = vi.fn<typeof globalThis.fetch>()
    const adapter = new GitLabAdapter({
      token: 'gitlab-token',
      fetch: unusedFetch,
      logger,
    })

    await expect(
      adapter.uploadReleaseAssets({
        assets: new Map([
          ['app+1.zip', appFile],
          ['app.1.zip', otherFile],
        ]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
      }),
    ).rejects.toThrow('both normalize to "app.1.zip"')
    expect(unusedFetch).not.toHaveBeenCalled()

    await expect(
      adapter.uploadReleaseAssets({
        assets: new Map([['missing.zip', path.join(dir, 'dist', 'nope.zip')]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
      }),
    ).rejects.toThrow(/ENOENT/)
    expect(unusedFetch).not.toHaveBeenCalled()

    const controller = new AbortController()
    const abortReason = new Error('Cancelled')
    controller.abort(abortReason)
    await expect(
      adapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
        signal: controller.signal,
      }),
    ).rejects.toBe(abortReason)

    const status200PutAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async () =>
        json({ ok: true }, { status: 200 }),
      ),
    })
    await expect(
      status200PutAdapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
      }),
    ).rejects.toThrow(
      'Unexpected status 200 while uploading release asset "app.zip".',
    )

    const status200PostAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async (_input, init) =>
        init?.method === 'PUT'
          ? json({ message: '201 Created' }, { status: 201 })
          : json({ id: 1 }, { status: 200 }),
      ),
    })
    await expect(
      status200PostAdapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
      }),
    ).rejects.toThrow(
      'Unexpected status 200 while attaching release asset link "app.zip".',
    )
  })
})
