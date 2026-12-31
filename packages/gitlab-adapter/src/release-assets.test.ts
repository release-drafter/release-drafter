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
import { extractDirectAssetPath } from './package-naming.ts'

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
    expect(sanitizeGitLabPackageVersion(`${'a'.repeat(254)}.b`)).toBe(
      'a'.repeat(254),
    )
    expect(sanitizeGitLabPackageVersion(`${'a'.repeat(254)}-b`)).toBe(
      'a'.repeat(254),
    )
    expect(sanitizeGitLabPackageVersion('v'.repeat(300))).toHaveLength(255)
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
    expect(sanitizeGitLabPackageFileName(`${'a'.repeat(254)}.zip`)).toBe(
      'a'.repeat(254),
    )
    expect(sanitizeGitLabPackageFileName(`.${'a'.repeat(260)}`)).toHaveLength(
      255,
    )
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
      if (
        method === 'GET' &&
        url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
      ) {
        return json({ id: 42 })
      }
      if (method === 'GET' && url.pathname.endsWith('/packages')) {
        return json([])
      }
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
      'https://gitlab.example/api/v4/projects/42/packages/generic/release-assets/release-v1.2.3/app.zip'
    expect(requests).toEqual([
      {
        method: 'PUT',
        pathname:
          '/api/v4/projects/42/packages/generic/release-assets/release-v1.2.3/app.zip',
        contentType: null,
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

  it('lists paginated existing links and package files, deletes old package files and conflicting direct_asset_url links ignoring 404, and creates sanitized link', async () => {
    const spacedFile = path.join(dir, 'dist', 'My App.zip')
    await writeFile(spacedFile, 'spaced zip')
    const deletedPaths: string[] = []
    const packageQueries: Array<{
      type: string | null
      name: string | null
      version: string | null
    }> = []
    let linkBody: unknown
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = new URL(requestUrl(input))
      const method = init?.method ?? 'GET'
      if (
        method === 'GET' &&
        url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
      ) {
        return json({ id: 42 })
      }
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
              direct_asset_url:
                'https://gitlab.example/group/subgroup/project/-/releases/v1.2.3/downloads-rc1/downloads/My.App.zip',
            },
          ],
          {},
          { 'x-total': '3' },
        )
      }
      if (method === 'GET' && url.pathname.endsWith('/packages')) {
        packageQueries.push({
          type: url.searchParams.get('package_type'),
          name: url.searchParams.get('package_name'),
          version: url.searchParams.get('package_version'),
        })
        return json(
          [
            {
              id: 70,
              name: 'release-assets',
              version: 'v1.2.3',
              package_type: 'generic',
            },
            {
              id: 71,
              name: 'release-assets-other',
              version: 'v1.2.3',
              package_type: 'generic',
            },
          ],
          {},
          { 'x-total': '2' },
        )
      }
      if (
        method === 'GET' &&
        url.pathname.endsWith('/packages/70/package_files')
      ) {
        const page = url.searchParams.get('page')
        if (page === '1') {
          return json(
            [
              { id: 701, file_name: 'My.App.zip' },
              { id: 702, file_name: 'other.zip' },
            ],
            {},
            { 'x-total': '3', 'x-next-page': '2' },
          )
        }
        return json(
          [{ id: 703, file_name: 'My.App.zip' }],
          {},
          { 'x-total': '3' },
        )
      }
      if (method === 'PUT') {
        return json({ message: '201 Created' }, { status: 201 })
      }
      if (method === 'DELETE') {
        deletedPaths.push(url.pathname)
        if (url.pathname.endsWith('/1') || url.pathname.endsWith('/701')) {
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

    expect(packageQueries).toEqual([
      { type: 'generic', name: 'release-assets', version: 'v1.2.3' },
    ])
    expect(deletedPaths).toEqual([
      '/api/v4/projects/42/packages/70/package_files/701',
      '/api/v4/projects/42/packages/70/package_files/703',
      '/api/v4/projects/group%2Fsubgroup%2Fproject/releases/v1.2.3/assets/links/1',
      '/api/v4/projects/group%2Fsubgroup%2Fproject/releases/v1.2.3/assets/links/3',
    ])
    expect(linkBody).toEqual({
      name: 'My App.zip',
      url: 'https://gitlab.example/api/v4/projects/42/packages/generic/release-assets/v1.2.3/My.App.zip',
      link_type: 'package',
      direct_asset_path: '/My.App.zip',
    })
  })

  it('logs a warning and continues with PUT when package file lookup or deletion returns 403', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')

    const forbiddenLookupAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        const method = init?.method ?? 'GET'
        if (
          method === 'GET' &&
          url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
        ) {
          return json({ id: 42 })
        }
        if (method === 'GET' && url.pathname.endsWith('/assets/links')) {
          return json([])
        }
        if (method === 'GET' && url.pathname.endsWith('/packages')) {
          return json({ message: '403 Forbidden' }, { status: 403 })
        }
        if (method === 'PUT') {
          return json({ message: '201 Created' }, { status: 201 })
        }
        if (method === 'POST') {
          return json({ id: 9 }, { status: 201 })
        }
        throw new Error(`Unexpected ${method} ${url.href}`)
      }),
    })

    await forbiddenLookupAdapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease(),
      repository,
      isNewRelease: false,
    })
    expect(logger.warning).toHaveBeenCalledWith(
      expect.stringContaining(
        'Could not list existing GitLab Generic Package files before upload (status 403)',
      ),
    )

    logger.warning.mockClear()
    const forbiddenDeleteAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        const method = init?.method ?? 'GET'
        if (
          method === 'GET' &&
          url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
        ) {
          return json({ id: 42 })
        }
        if (method === 'GET' && url.pathname.endsWith('/assets/links')) {
          return json([])
        }
        if (method === 'GET' && url.pathname.endsWith('/packages')) {
          return json([
            {
              id: 80,
              name: 'release-assets',
              version: 'v1.2.3',
              package_type: 'generic',
            },
          ])
        }
        if (method === 'GET' && url.pathname.endsWith('/package_files')) {
          return json([{ id: 801, file_name: 'app.zip' }])
        }
        if (method === 'DELETE' && url.pathname.includes('/package_files/')) {
          return json({ message: '403 Protected' }, { status: 403 })
        }
        if (method === 'PUT') {
          return json({ message: '201 Created' }, { status: 201 })
        }
        if (method === 'POST') {
          return json({ id: 10 }, { status: 201 })
        }
        throw new Error(`Unexpected ${method} ${url.href}`)
      }),
    })

    await forbiddenDeleteAdapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease(),
      repository,
      isNewRelease: false,
    })
    expect(logger.warning).toHaveBeenCalledWith(
      expect.stringContaining(
        'Could not delete existing GitLab Generic Package file for app.zip (status 403)',
      ),
    )
  })

  it('surfaces actionable errors when Package Registry returns 403 or 404', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')

    const forbiddenAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        if (init?.method === 'PUT') {
          return json(
            { message: '403 Forbidden gitlab-token' },
            { status: 403 },
          )
        }
        if (url.pathname.endsWith('/packages')) {
          return json([])
        }
        return json({ id: 42 })
      }),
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
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        if (init?.method === 'PUT') {
          return json({ message: '404 Project Not Found' }, { status: 404 })
        }
        if (url.pathname.endsWith('/packages')) {
          return json({ message: '404 Not Found' }, { status: 404 })
        }
        return json({ id: 42 })
      }),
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

    const disabledRegistryUpdateAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        const method = init?.method ?? 'GET'
        if (
          method === 'GET' &&
          url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
        ) {
          return json({ id: 42 })
        }
        if (method === 'GET' && url.pathname.endsWith('/assets/links')) {
          return json([])
        }
        if (method === 'GET' && url.pathname.endsWith('/packages')) {
          return json({ message: '404 Not Found' }, { status: 404 })
        }
        if (method === 'PUT') {
          return json({ message: '404 Project Not Found' }, { status: 404 })
        }
        throw new Error(`Unexpected ${method} ${url.href}`)
      }),
    })

    await expect(
      disabledRegistryUpdateAdapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: false,
        retryBaseDelayMs: 0,
      }),
    ).rejects.toThrow(/Package Registry is enabled.*404/)

    const deletedPackageAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        const method = init?.method ?? 'GET'
        if (
          method === 'GET' &&
          url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
        ) {
          return json({ id: 42 })
        }
        if (method === 'GET' && url.pathname.endsWith('/assets/links')) {
          return json([])
        }
        if (method === 'GET' && url.pathname.endsWith('/packages')) {
          return json([
            {
              id: 85,
              name: 'release-assets',
              version: 'v1.2.3',
              package_type: 'generic',
            },
          ])
        }
        if (method === 'GET' && url.pathname.endsWith('/package_files')) {
          return json({ message: '404 Package Not Found' }, { status: 404 })
        }
        if (method === 'PUT') {
          return json({ message: '201 Created' }, { status: 201 })
        }
        if (method === 'POST') {
          return json({ id: 12 }, { status: 201 })
        }
        throw new Error(`Unexpected ${method} ${url.href}`)
      }),
    })

    await deletedPackageAdapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease(),
      repository,
      isNewRelease: false,
    })
  })

  it('retries transient 429/502 errors on both package PUT and release link POST with cleanup and GitLab RateLimit headers', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    let putAttempts = 0
    let postAttempts = 0
    let linkListPage = 0
    const deletedPaths: string[] = []

    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = new URL(requestUrl(input))
      const method = init?.method ?? 'GET'
      if (
        method === 'GET' &&
        url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
      ) {
        return json({ id: 42 })
      }
      if (method === 'PUT') {
        putAttempts += 1
        if (putAttempts === 1) {
          return json(
            { message: 'Too Many Requests' },
            { status: 429 },
            {
              'RateLimit-Remaining': '0',
              'RateLimit-Reset': String(Math.floor(Date.now() / 1_000)),
            },
          )
        }
        return json({ message: '201 Created' }, { status: 201 })
      }
      if (method === 'GET' && url.pathname.endsWith('/packages')) {
        if (putAttempts === 0) return json([])
        return json([
          {
            id: 90,
            name: 'release-assets',
            version: 'v1.2.3',
            package_type: 'generic',
          },
        ])
      }
      if (
        method === 'GET' &&
        url.pathname.endsWith('/packages/90/package_files')
      ) {
        return json([{ id: 901, file_name: 'app.zip' }])
      }
      if (method === 'POST') {
        postAttempts += 1
        if (postAttempts === 1) {
          return json({ message: 'Bad Gateway' }, { status: 502 })
        }
        return json({ id: 22 }, { status: 201 })
      }
      if (method === 'GET' && url.pathname.endsWith('/assets/links')) {
        linkListPage += 1
        if (linkListPage === 1) {
          return json(
            [
              { id: 20, name: 'other.zip', url: 'https://other' },
              { id: 21, name: 'app.zip', url: 'https://old' },
            ],
            {},
            { 'x-total': '3', 'x-next-page': '2' },
          )
        }
        return json(
          [{ id: 23, name: 'extra.zip', url: 'https://extra' }],
          {},
          { 'x-total': '4' },
        )
      }
      if (method === 'DELETE') {
        deletedPaths.push(url.pathname)
        return new Response(null, { status: 204 })
      }
      throw new Error(`Unexpected ${method} ${url.href}`)
    })

    const adapter = new GitLabAdapter({
      token: 'gitlab-token',
      fetch,
      logger,
      limits: { pageSize: 2, retries: 2, retryBaseDelayMs: 1 },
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
    expect(deletedPaths).toEqual([
      '/api/v4/projects/42/packages/90/package_files/901',
      '/api/v4/projects/group%2Fsubgroup%2Fproject/releases/v1.2.3/assets/links/21',
    ])
    expect(logger.warning).toHaveBeenCalledTimes(2)
  })

  it('supports 0-byte uploads, uploadTimeoutMs, and proportional request budgets', async () => {
    const emptyFile = path.join(dir, 'dist', 'empty.bin')
    await writeFile(emptyFile, '')
    let uploadedSize: number | undefined
    const zeroByteAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        if ((init?.method ?? 'GET') === 'GET') {
          return url.pathname.endsWith('/packages')
            ? json([])
            : json({ id: 42 })
        }
        if (init?.method === 'PUT') {
          uploadedSize = (init.body as Blob).size
          return json({ message: '201 Created' }, { status: 201 })
        }
        return json({ id: 1 }, { status: 201 })
      }),
    })
    await zeroByteAdapter.uploadReleaseAssets({
      assets: new Map([['empty.bin', emptyFile]]),
      release: makeRelease(),
      repository,
      isNewRelease: true,
    })
    expect(uploadedSize).toBe(0)

    const timeoutAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      limits: { timeoutMs: 5_000, uploadTimeoutMs: 25, retries: 0 },
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        if ((init?.method ?? 'GET') === 'GET') {
          return url.pathname.endsWith('/packages')
            ? json([])
            : json({ id: 42 })
        }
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
      }),
    })
    await expect(
      timeoutAdapter.uploadReleaseAssets({
        assets: new Map([['empty.bin', emptyFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
      }),
    ).rejects.toThrow('GitLab PUT request timed out after 25ms')

    const budgetAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      limits: { maxRequestsPerOperation: 1, retries: 0 },
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        if ((init?.method ?? 'GET') === 'GET') {
          return url.pathname.endsWith('/packages')
            ? json([])
            : json({ id: 42 })
        }
        if (init?.method === 'PUT') {
          return json({ message: '201 Created' }, { status: 201 })
        }
        return json({ id: 1 }, { status: 201 })
      }),
    })
    await expect(
      budgetAdapter.uploadReleaseAssets({
        assets: new Map([['empty.bin', emptyFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
      }),
    ).rejects.toThrow(
      'GitLab request limit of 1 was exceeded for one operation',
    )

    const secondFile = path.join(dir, 'dist', 'second.bin')
    await writeFile(secondFile, 'data')
    await budgetAdapter.uploadReleaseAssets({
      assets: new Map([
        ['empty.bin', emptyFile],
        ['second.bin', secondFile],
      ]),
      release: makeRelease(),
      repository,
      isNewRelease: true,
    })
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

    const missingProjectIdAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async () => json({})),
    })
    await expect(
      missingProjectIdAdapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
      }),
    ).rejects.toThrow('GitLab project response omitted a valid numeric id')

    const status200PutAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        if ((init?.method ?? 'GET') === 'GET') {
          return url.pathname.endsWith('/packages')
            ? json([])
            : json({ id: 42 })
        }
        return json({ ok: true }, { status: 200 })
      }),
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
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        if ((init?.method ?? 'GET') === 'GET') {
          return url.pathname.endsWith('/packages')
            ? json([])
            : json({ id: 42 })
        }
        return init?.method === 'PUT'
          ? json({ message: '201 Created' }, { status: 201 })
          : json({ id: 1 }, { status: 200 })
      }),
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

  it('omits invalid GitLab direct_asset_path values while keeping valid ones', async () => {
    const shortFile = path.join(dir, 'dist', 'go')
    const trailingUnderscoreFile = path.join(dir, 'dist', 'checksums_')
    const longName = `${'a'.repeat(128)}.bin`
    const longFile = path.join(dir, 'dist', longName)
    await writeFile(shortFile, 'short')
    await writeFile(trailingUnderscoreFile, 'trailing')
    await writeFile(longFile, 'long')

    const postedBodies: Array<Record<string, unknown>> = []
    const adapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        const method = init?.method ?? 'GET'
        if (method === 'GET') {
          return url.pathname.endsWith('/packages')
            ? json([])
            : json({ id: 42 })
        }
        if (method === 'PUT') {
          return json({ message: '201 Created' }, { status: 201 })
        }
        if (method === 'POST') {
          postedBodies.push(
            JSON.parse(requestBody(init)) as Record<string, unknown>,
          )
          return json({ id: postedBodies.length }, { status: 201 })
        }
        throw new Error(`Unexpected ${method} ${url.href}`)
      }),
    })

    await adapter.uploadReleaseAssets({
      assets: new Map([
        ['go', shortFile],
        ['checksums_', trailingUnderscoreFile],
        [longName, longFile],
        ['app.zip', path.join(dir, 'dist', 'app.zip')],
      ]),
      release: makeRelease(),
      repository,
      isNewRelease: true,
      concurrency: 1,
    })

    expect(
      postedBodies.map((body) => ({
        name: body.name,
        hasDirectAssetPath: 'direct_asset_path' in body,
        directAssetPath: body.direct_asset_path,
      })),
    ).toEqual([
      { name: 'go', hasDirectAssetPath: false, directAssetPath: undefined },
      {
        name: 'checksums_',
        hasDirectAssetPath: false,
        directAssetPath: undefined,
      },
      { name: longName, hasDirectAssetPath: false, directAssetPath: undefined },
      {
        name: 'app.zip',
        hasDirectAssetPath: true,
        directAssetPath: '/app.zip',
      },
    ])
  })

  it('cleans up orphaned Generic Package files on isNewRelease: true and matches tags containing /downloads/', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    const deletedOnNew: string[] = []
    const linksRequestedOnNew: string[] = []

    const recreatedAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        const method = init?.method ?? 'GET'
        if (
          method === 'GET' &&
          url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
        ) {
          return json({ id: 42 })
        }
        if (method === 'GET' && url.pathname.endsWith('/assets/links')) {
          linksRequestedOnNew.push(url.pathname)
          return json([])
        }
        if (method === 'GET' && url.pathname.endsWith('/packages')) {
          return json([
            {
              id: 50,
              name: 'release-assets',
              version: 'v1.2.3',
              package_type: 'generic',
            },
          ])
        }
        if (method === 'GET' && url.pathname.endsWith('/package_files')) {
          return json([{ id: 501, file_name: 'app.zip' }])
        }
        if (method === 'DELETE') {
          deletedOnNew.push(url.pathname)
          return new Response(null, { status: 204 })
        }
        if (method === 'PUT') {
          return json({ message: '201 Created' }, { status: 201 })
        }
        if (method === 'POST') {
          return json({ id: 5 }, { status: 201 })
        }
        throw new Error(`Unexpected ${method} ${url.href}`)
      }),
    })

    await recreatedAdapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease(),
      repository,
      isNewRelease: true,
    })

    expect(linksRequestedOnNew).toEqual([])
    expect(deletedOnNew).toEqual([
      '/api/v4/projects/42/packages/50/package_files/501',
    ])

    const deletedSlashTagLinks: string[] = []
    const slashTagAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        const method = init?.method ?? 'GET'
        if (
          method === 'GET' &&
          url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
        ) {
          return json({ id: 42 })
        }
        if (method === 'GET' && url.pathname.endsWith('/packages')) {
          return json([])
        }
        if (method === 'GET' && url.pathname.endsWith('/assets/links')) {
          return json([
            {
              id: 77,
              name: 'different-label',
              url: 'https://old/77',
              direct_asset_url:
                'https://gitlab.example/group/releases/project/-/releases/v1/downloads/rc1/downloads/app.zip',
            },
            {
              id: 79,
              name: 'unrelated-external-link',
              url: 'https://files.example/releases/v1/downloads/rc1/downloads/app.zip',
              direct_asset_url:
                'https://files.example/releases/v1/downloads/rc1/downloads/app.zip',
            },
          ])
        }
        if (method === 'DELETE') {
          deletedSlashTagLinks.push(url.pathname)
          return new Response(null, { status: 204 })
        }
        if (method === 'PUT') {
          return json({ message: '201 Created' }, { status: 201 })
        }
        if (method === 'POST') {
          return json({ id: 78 }, { status: 201 })
        }
        throw new Error(`Unexpected ${method} ${url.href}`)
      }),
    })

    await slashTagAdapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease({ tagName: 'v1/downloads/rc1' }),
      repository,
      isNewRelease: false,
    })

    expect(deletedSlashTagLinks).toEqual([
      '/api/v4/projects/group%2Fsubgroup%2Fproject/releases/v1%2Fdownloads%2Frc1/assets/links/77',
    ])
    expect(
      extractDirectAssetPath(
        'https://gitlab.example/releases/downloads/project/-/releases/v1/downloads/rc1/downloads/app.zip',
        'v1/downloads/rc1',
      ),
    ).toBe('/app.zip')
    expect(
      extractDirectAssetPath(
        'https://files.example/releases/v1/downloads/app.zip',
        'v1',
      ),
    ).toBeUndefined()
  })

  it('aborts in-flight sibling lookups on worker failure and preserves AbortError during retry backoff', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    const secondFile = path.join(dir, 'dist', 'second.zip')
    await writeFile(secondFile, 'second')

    let linksLookupAborted = false
    let notifyLinksStarted!: () => void
    const linksStarted = new Promise<void>((resolve) => {
      notifyLinksStarted = resolve
    })
    const siblingAbortAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      limits: { timeoutMs: 5_000, retries: 0 },
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        const method = init?.method ?? 'GET'
        if (
          method === 'GET' &&
          url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
        ) {
          return json({ id: 42 })
        }
        if (method === 'GET' && url.pathname.endsWith('/packages')) {
          await linksStarted
          return json({ message: 'Bad Request' }, { status: 400 })
        }
        if (method === 'GET' && url.pathname.endsWith('/assets/links')) {
          notifyLinksStarted()
          return await new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener(
              'abort',
              () => {
                linksLookupAborted = true
                reject(
                  Object.assign(new Error('Aborted'), { name: 'AbortError' }),
                )
              },
              { once: true },
            )
          })
        }
        throw new Error(`Unexpected ${method} ${url.href}`)
      }),
    })

    await expect(
      siblingAbortAdapter.uploadReleaseAssets({
        assets: new Map([
          ['app.zip', appFile],
          ['second.zip', secondFile],
        ]),
        release: makeRelease(),
        repository,
        isNewRelease: false,
        concurrency: 2,
      }),
    ).rejects.toThrow(/400/)
    expect(linksLookupAborted).toBe(true)

    const externalAbort = new AbortController()
    const abortReason = new Error('External cancel during backoff')
    const backoffAbortAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger,
      limits: {
        timeoutMs: 15,
        retries: 1,
        retryBaseDelayMs: 500,
        maxRetryDelayMs: 5_000,
      },
      fetch: vi.fn<typeof globalThis.fetch>(async () => {
        setTimeout(() => externalAbort.abort(abortReason), 35)
        return json(
          { message: 'Too Many Requests' },
          { status: 429 },
          {
            'RateLimit-Remaining': '0',
            'RateLimit-Reset': String(Math.floor(Date.now() / 1_000) + 2),
          },
        )
      }),
    })

    await expect(
      backoffAbortAdapter.uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
        signal: externalAbort.signal,
      }),
    ).rejects.toBe(abortReason)
  })

  it('tolerates 403/404 package file listing and 403 deletion while formatting 403/404 upload errors', async () => {
    const appFile = path.join(dir, 'dist', 'app.zip')
    const warnings: string[] = []
    const warnLogger = {
      ...logger,
      warning: (message: string) => warnings.push(message),
    }

    const fallbackAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger: warnLogger,
      limits: { retries: 0 },
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        const method = init?.method ?? 'GET'
        if (
          method === 'GET' &&
          url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
        ) {
          return json({ id: 42 })
        }
        if (method === 'GET' && url.pathname.endsWith('/packages')) {
          return json([
            { id: 101, name: 'release-assets', version: 'v1.0.0' },
            { id: 102, name: 'release-assets', version: 'v1.0.0' },
            { id: 103, name: 'release-assets', version: 'v1.0.0' },
          ])
        }
        if (
          method === 'GET' &&
          url.pathname.endsWith('/packages/101/package_files')
        ) {
          return json({ message: 'Not Found' }, { status: 404 })
        }
        if (
          method === 'GET' &&
          url.pathname.endsWith('/packages/102/package_files')
        ) {
          return json({ message: 'Forbidden' }, { status: 403 })
        }
        if (
          method === 'GET' &&
          url.pathname.endsWith('/packages/103/package_files')
        ) {
          return json([
            { id: 501, file_name: 'app.zip' },
            { id: 502, file_name: 'APP.ZIP' },
          ])
        }
        if (method === 'DELETE' && url.pathname.includes('/package_files/')) {
          return json({ message: 'Forbidden' }, { status: 403 })
        }
        if (method === 'GET' && url.pathname.endsWith('/assets/links')) {
          return json([])
        }
        if (method === 'PUT') {
          return json({ message: '201 Created' }, { status: 201 })
        }
        if (method === 'POST') {
          return json({ id: 90 }, { status: 201 })
        }
        throw new Error(`Unexpected ${method} ${url.href}`)
      }),
    })

    await fallbackAdapter.uploadReleaseAssets({
      assets: new Map([['app.zip', appFile]]),
      release: makeRelease({ tagName: 'v1.0.0' }),
      repository,
      isNewRelease: false,
    })

    expect(warnings).toEqual([
      expect.stringContaining(
        'Could not list files for GitLab Generic Package 102 before upload (status 403)',
      ),
      expect.stringContaining(
        'Could not delete existing GitLab Generic Package file for app.zip (status 403)',
      ),
    ])

    for (const [status, expectedSnippet] of [
      [403, 'write_package_registry'],
      [404, 'Package Registry is enabled'],
    ] as const) {
      const uploadFailAdapter = new GitLabAdapter({
        token: 'gitlab-token',
        logger,
        limits: { retries: 0 },
        fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
          const url = new URL(requestUrl(input))
          const method = init?.method ?? 'GET'
          if (
            method === 'GET' &&
            url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
          ) {
            return json({ id: 42 })
          }
          if (method === 'GET' && url.pathname.endsWith('/packages')) {
            return json([])
          }
          if (method === 'PUT') {
            return json({ message: 'Package error' }, { status })
          }
          throw new Error(`Unexpected ${method} ${url.href}`)
        }),
      })

      await expect(
        uploadFailAdapter.uploadReleaseAssets({
          assets: new Map([['app.zip', appFile]]),
          release: makeRelease(),
          repository,
          isNewRelease: true,
        }),
      ).rejects.toThrow(expectedSnippet)
    }
  })

  it('fails immediately before cleanup when a local asset ceases to be a regular file before retry', async () => {
    const volatileFile = path.join(dir, 'dist', 'volatile.zip')
    await writeFile(volatileFile, 'initial')
    const warnings: string[] = []
    let putCalls = 0
    const retryAdapter = new GitLabAdapter({
      token: 'gitlab-token',
      logger: {
        debug() {},
        info() {},
        warning: (message) => warnings.push(String(message)),
        error() {},
      },
      limits: { retries: 0 },
      fetch: vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const url = new URL(requestUrl(input))
        const method = init?.method ?? 'GET'
        if (
          method === 'GET' &&
          url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
        ) {
          return json({ id: 42 })
        }
        if (method === 'GET' && url.pathname.endsWith('/packages')) {
          return json([])
        }
        if (method === 'PUT') {
          putCalls += 1
          await rm(volatileFile)
          await mkdir(volatileFile)
          return json({ message: 'Bad Gateway' }, { status: 502 })
        }
        throw new Error(`Unexpected ${method} ${url.href}`)
      }),
    })

    await expect(
      retryAdapter.uploadReleaseAssets({
        assets: new Map([['volatile.zip', volatileFile]]),
        release: makeRelease(),
        repository,
        isNewRelease: true,
        maxRetries: 2,
        retryBaseDelayMs: 0,
      }),
    ).rejects.toThrow(/regular file/i)

    expect(putCalls).toBe(1)
    expect(
      warnings.some((entry) => entry.includes('retry cleanup failed')),
    ).toBe(false)
  })
})
