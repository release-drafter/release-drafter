import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import * as core from '@actions/core'
import type { Release, Repository } from '@release-drafter/core'
import { createGitHubOctokit } from '@release-drafter/github-adapter'
import nock from 'nock'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import {
  buildAssetUploadUrl,
  parseFilePatterns,
  resolveReleaseAssets,
  sanitizeReleaseAssetName,
  uploadReleaseAssets,
} from './release-assets.ts'

const repository: Repository = {
  owner: 'toolmantim',
  name: 'release-drafter-test-project',
  serverUrl: 'https://github.com',
}

const makeRelease = (overrides: Partial<Release> = {}): Release => ({
  id: '11691725',
  tagName: 'v1.0.0',
  name: 'v1.0.0',
  draft: true,
  prerelease: false,
  url: 'https://github.com/toolmantim/release-drafter-test-project/releases/tag/v1.0.0',
  uploadUrl:
    'https://uploads.github.com/repos/toolmantim/release-drafter-test-project/releases/11691725/assets{?name,label}',
  ...overrides,
})

describe('release-assets', () => {
  let dir: string
  let warnSpy: ReturnType<typeof vi.spyOn>
  let infoSpy: ReturnType<typeof vi.spyOn>

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'release-drafter-assets-unit-'))
    await mkdir(path.join(dir, 'dist', 'nested'), { recursive: true })
    await writeFile(path.join(dir, 'dist', 'app.zip'), 'zip content')
    warnSpy = vi.spyOn(core, 'warning').mockImplementation(() => {})
    infoSpy = vi.spyOn(core, 'info').mockImplementation(() => {})
  })

  afterEach(async () => {
    warnSpy.mockRestore()
    infoSpy.mockRestore()
    await rm(dir, { recursive: true, force: true })
  })

  describe('parseFilePatterns', () => {
    it('splits CRLF/LF lines, trims whitespace, and ignores blank lines', () => {
      expect(
        parseFilePatterns('  dist/*.zip  \r\n\n  checksums.txt \r\n   '),
      ).toEqual(['dist/*.zip', 'checksums.txt'])
      expect(parseFilePatterns(undefined)).toEqual([])
    })
  })

  describe('sanitizeReleaseAssetName', () => {
    it('mirrors GitHub release asset filename sanitization', () => {
      expect(sanitizeReleaseAssetName('app.zip')).toBe('app.zip')
      expect(sanitizeReleaseAssetName('app+linux_x64@2.zip')).toBe(
        'app+linux_x64@2.zip',
      )
      expect(sanitizeReleaseAssetName('README')).toBe('README')
      expect(sanitizeReleaseAssetName('My App (1).dmg')).toBe('My.App.1.dmg')
      expect(sanitizeReleaseAssetName('café.tar.gz')).toBe('cafe.tar.gz')
      expect(sanitizeReleaseAssetName('.env')).toBe('default.env')
      expect(sanitizeReleaseAssetName(' .env')).toBe('default.env')
      expect(sanitizeReleaseAssetName('..foo')).toBe('default.foo')
      expect(sanitizeReleaseAssetName('.tar.gz')).toBe('default.tar.gz')
      expect(sanitizeReleaseAssetName('日本語.zip')).toBe('default.zip')
      expect(sanitizeReleaseAssetName('日本語.tar.gz')).toBe('default.tar.gz')
      expect(sanitizeReleaseAssetName('!#.tar.gz')).toBe('default.tar.gz')
      expect(sanitizeReleaseAssetName(' foo.zip')).toBe('foo.zip')
      expect(sanitizeReleaseAssetName('foo.')).toBe('foo')
      expect(sanitizeReleaseAssetName('foo..')).toBe('foo')
      expect(sanitizeReleaseAssetName('foo.日本語')).toBe('foo')
      expect(sanitizeReleaseAssetName('default.')).toBe('default')
      expect(sanitizeReleaseAssetName('日本語')).toBe('default')
      expect(sanitizeReleaseAssetName('....')).toBe('default')
      expect(sanitizeReleaseAssetName('foo!')).toBe('foo')
    })
  })

  describe('buildAssetUploadUrl', () => {
    it('strips URI template and sets name without a trailing ampersand', () => {
      const url = buildAssetUploadUrl(
        'https://uploads.github.com/repos/o/r/releases/1/assets{?name,label}',
        'app.zip',
      )
      expect(url).toBe(
        'https://uploads.github.com/repos/o/r/releases/1/assets?name=app.zip',
      )
    })

    it('appends name when uploadUrl has no URI template', () => {
      const url = buildAssetUploadUrl(
        'https://ghe.example.com/api/uploads/repos/o/r/releases/1/assets',
        'my app+1.zip',
      )
      expect(url).toBe(
        'https://ghe.example.com/api/uploads/repos/o/r/releases/1/assets?name=my+app%2B1.zip',
      )
    })
  })

  describe('resolveReleaseAssets', () => {
    it('skips broken symlinks with a warning instead of failing', async () => {
      const brokenLink = path.join(dir, 'dist', 'broken.zip')
      try {
        await symlink(path.join(dir, 'dist', 'does-not-exist.zip'), brokenLink)
      } catch (error) {
        if (
          process.platform === 'win32' &&
          (error as NodeJS.ErrnoException).code === 'EPERM'
        ) {
          return
        }
        throw error
      }

      const assets = await resolveReleaseAssets([
        path.join(dir, 'dist', '*.zip'),
      ])

      expect([...assets.keys()]).toEqual(['app.zip'])
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('unable to stat target (ENOENT)'),
      )
    })

    it('deduplicates the same physical file matched by multiple patterns or directory symlinks', async () => {
      const appPath = path.join(dir, 'dist', 'app.zip')
      const symlinkDir = path.join(dir, 'alias')
      await symlink(
        path.join(dir, 'dist'),
        symlinkDir,
        process.platform === 'win32' ? 'junction' : 'dir',
      )

      const assets = await resolveReleaseAssets([
        path.join(dir, 'dist', '*.zip'),
        path.join(dir, 'dist', 'app.zip'),
        path.join(symlinkDir, 'app.zip'),
      ])

      expect([...assets.keys()]).toEqual(['app.zip'])
      expect(assets.get('app.zip')).toBe(appPath)
    })

    it('supports warn, error, and ignore modes for unmatched patterns', async () => {
      const missingPattern = path.join(dir, 'missing', '*.zip')

      const warned = await resolveReleaseAssets([missingPattern], 'warn')
      expect(warned.size).toBe(0)
      expect(warnSpy).toHaveBeenCalledWith(
        `No files matched "${missingPattern}".`,
      )

      warnSpy.mockClear()
      const ignored = await resolveReleaseAssets([missingPattern], 'ignore')
      expect(ignored.size).toBe(0)
      expect(warnSpy).not.toHaveBeenCalled()

      await expect(
        resolveReleaseAssets([missingPattern], 'error'),
      ).rejects.toThrow(`No files matched "${missingPattern}".`)
    })

    it('gives a helpful message when a pattern matches only directories', async () => {
      const distDir = path.join(dir, 'dist')

      const warned = await resolveReleaseAssets([distDir], 'warn')
      expect(warned.size).toBe(0)
      expect(warnSpy).toHaveBeenCalledWith(
        `Pattern "${distDir}" matched only directories, which cannot be uploaded as release assets. Use a file glob such as "${distDir}/**" or archive them first.`,
      )

      await expect(resolveReleaseAssets([distDir], 'error')).rejects.toThrow(
        'matched only directories',
      )
    })

    it('rejects distinct files whose names collide case-insensitively or after GitHub sanitization', async () => {
      const upperApp = path.join(dir, 'dist', 'nested', 'App.zip')
      await writeFile(upperApp, 'upper content')

      await expect(
        resolveReleaseAssets([path.join(dir, 'dist', 'app.zip'), upperApp]),
      ).rejects.toThrow(
        `Release assets must have unique names: "${path.join(dir, 'dist', 'app.zip')}" ("app.zip") and "${upperApp}" ("App.zip") collide case-insensitively as "app.zip".`,
      )

      const spaced = path.join(dir, 'dist', 'My App.zip')
      const dotted = path.join(dir, 'dist', 'nested', 'My.App.zip')
      await writeFile(spaced, 'spaced')
      await writeFile(dotted, 'dotted')

      await expect(resolveReleaseAssets([spaced, dotted])).rejects.toThrow(
        `Release assets must have unique names: "${spaced}" ("My App.zip") and "${dotted}" ("My.App.zip") both normalize to "My.App.zip".`,
      )
    })
  })

  describe('uploadReleaseAssets', () => {
    it('throws when the release has no uploadUrl', async () => {
      const octokit = createGitHubOctokit({ token: 'test-token' })
      await expect(
        uploadReleaseAssets({
          assets: new Map([['app.zip', path.join(dir, 'dist', 'app.zip')]]),
          octokit,
          release: makeRelease({ uploadUrl: undefined }),
          repository,
        }),
      ).rejects.toThrow('Release 11691725 has no upload URL.')
    })

    it('uploads a zero-byte file with content-length 0', async () => {
      const emptyFile = path.join(dir, 'dist', 'empty.txt')
      await writeFile(emptyFile, '')
      const octokit = createGitHubOctokit({ token: 'test-token' })

      const uploadScope = nock('https://uploads.github.com', {
        reqheaders: {
          'content-type': 'application/octet-stream',
          'content-length': '0',
        },
      })
        .post(
          '/repos/toolmantim/release-drafter-test-project/releases/11691725/assets',
        )
        .query({ name: 'empty.txt' })
        .reply(201, { id: 1, name: 'empty.txt' })

      await uploadReleaseAssets({
        assets: new Map([['empty.txt', emptyFile]]),
        octokit,
        release: makeRelease(),
        repository,
        isNewRelease: true,
      })

      expect(uploadScope.isDone()).toBe(true)
    })

    it('replaces multiple existing assets sharing a name across pages and ignores 404 on delete', async () => {
      const appFile = path.join(dir, 'dist', 'app.zip')
      const octokit = createGitHubOctokit({ token: 'test-token' })
      const repoPath = '/repos/toolmantim/release-drafter-test-project'

      const page1Scope = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100' })
        .reply(
          200,
          [
            { id: 1, name: 'first.zip', state: 'uploaded' },
            { id: 41, name: 'app.zip', state: 'starter' },
          ],
          {
            link: `<https://api.github.com${repoPath}/releases/11691725/assets?per_page=100&page=2>; rel="next"`,
          },
        )
      const page2Scope = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100', page: '2' })
        .reply(200, [{ id: 42, name: 'App.zip', state: 'uploaded' }])
      const deleteGoneScope = nock('https://api.github.com')
        .delete(`${repoPath}/releases/assets/41`)
        .reply(404, { message: 'Not Found' })
      const deleteExistingScope = nock('https://api.github.com')
        .delete(`${repoPath}/releases/assets/42`)
        .reply(204)
      let uploadedBody = ''
      const uploadScope = nock('https://uploads.github.com', {
        reqheaders: { 'content-type': 'application/octet-stream' },
      })
        .post(`${repoPath}/releases/11691725/assets`, (body: string) => {
          uploadedBody = body
          return true
        })
        .query({ name: 'app.zip' })
        .reply(201, { id: 43, name: 'app.zip' })

      await uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        octokit,
        release: makeRelease(),
        repository,
        isNewRelease: false,
      })

      expect(uploadedBody).toBe('zip content')
      expect(page1Scope.isDone()).toBe(true)
      expect(page2Scope.isDone()).toBe(true)
      expect(deleteGoneScope.isDone()).toBe(true)
      expect(deleteExistingScope.isDone()).toBe(true)
      expect(uploadScope.isDone()).toBe(true)
    })

    it('cleans up both starter and post-commit uploaded assets on transient 502 retries and respects Retry-After', async () => {
      const appFile = path.join(dir, 'dist', 'app.zip')
      const octokit = createGitHubOctokit({ token: 'test-token' })
      const repoPath = '/repos/toolmantim/release-drafter-test-project'

      const firstFailScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(502, { message: 'Bad Gateway' }, { 'retry-after': '0' })
      const listStarterScope = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100' })
        .reply(200, [
          { id: 99, name: 'app.zip', state: 'starter' },
          { id: 100, name: 'other.zip', state: 'starter' },
        ])
      const deleteStarterScope = nock('https://api.github.com')
        .delete(`${repoPath}/releases/assets/99`)
        .reply(204)

      const secondFailScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(504, { message: 'Gateway Timeout' })
      const listUploadedScope = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100' })
        .reply(200, [{ id: 101, name: 'app.zip', state: 'uploaded' }])
      const deleteUploadedScope = nock('https://api.github.com')
        .delete(`${repoPath}/releases/assets/101`)
        .reply(204)

      let retryBody = ''
      const retryUploadScope = nock('https://uploads.github.com', {
        reqheaders: {
          'content-type': 'application/octet-stream',
          'content-length': String(Buffer.byteLength('zip content')),
        },
      })
        .post(`${repoPath}/releases/11691725/assets`, (body: string) => {
          retryBody = body
          return true
        })
        .query({ name: 'app.zip' })
        .reply(201, { id: 102, name: 'app.zip' })

      await uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        octokit,
        release: makeRelease(),
        repository,
        isNewRelease: true,
        retryBaseDelayMs: 0,
      })

      expect(retryBody).toBe('zip content')
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('status 502'),
      )
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('status 504'),
      )
      expect(firstFailScope.isDone()).toBe(true)
      expect(listStarterScope.isDone()).toBe(true)
      expect(deleteStarterScope.isDone()).toBe(true)
      expect(secondFailScope.isDone()).toBe(true)
      expect(listUploadedScope.isDone()).toBe(true)
      expect(deleteUploadedScope.isDone()).toBe(true)
      expect(retryUploadScope.isDone()).toBe(true)
    })

    it('verifies local file readability before deleting server-side assets on retry', async () => {
      const appFile = path.join(dir, 'dist', 'app.zip')
      const octokit = createGitHubOctokit({ token: 'test-token' })
      const repoPath = '/repos/toolmantim/release-drafter-test-project'

      const failedUploadScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(502, async () => {
          await rm(appFile)
          return { message: 'Bad Gateway' }
        })
      const listScope = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100' })
        .reply(200, [{ id: 99, name: 'app.zip', state: 'uploaded' }])

      await expect(
        uploadReleaseAssets({
          assets: new Map([['app.zip', appFile]]),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
          retryBaseDelayMs: 0,
        }),
      ).rejects.toThrow(/ENOENT/)

      expect(failedUploadScope.isDone()).toBe(true)
      expect(listScope.isDone()).toBe(false)
    })

    it('fails after exhausting maxRetries on repeated transient errors', async () => {
      const appFile = path.join(dir, 'dist', 'app.zip')
      const octokit = createGitHubOctokit({ token: 'test-token' })
      const repoPath = '/repos/toolmantim/release-drafter-test-project'

      const fail1 = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(503, { message: 'Service Unavailable' })
      const list1 = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100' })
        .reply(200, [])
      const fail2 = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(503, { message: 'Service Unavailable' })

      await expect(
        uploadReleaseAssets({
          assets: new Map([['app.zip', appFile]]),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
          maxRetries: 1,
          retryBaseDelayMs: 0,
        }),
      ).rejects.toThrow('Service Unavailable')

      expect(fail1.isDone()).toBe(true)
      expect(list1.isDone()).toBe(true)
      expect(fail2.isDone()).toBe(true)
    })

    it('does not retry non-retryable 422 or AbortError upload failures', async () => {
      const appFile = path.join(dir, 'dist', 'app.zip')
      const octokit = createGitHubOctokit({ token: 'test-token' })
      const repoPath = '/repos/toolmantim/release-drafter-test-project'

      const uploadScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(422, { message: 'Validation Failed' })

      await expect(
        uploadReleaseAssets({
          assets: new Map([['app.zip', appFile]]),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
          retryBaseDelayMs: 0,
        }),
      ).rejects.toThrow('Validation Failed')

      expect(uploadScope.isDone()).toBe(true)
      expect(warnSpy).not.toHaveBeenCalled()

      const abortError = Object.assign(new Error('Aborted'), {
        name: 'AbortError',
        status: 500,
      })
      const requestSpy = vi
        .spyOn(octokit, 'request')
        .mockRejectedValue(abortError)

      await expect(
        uploadReleaseAssets({
          assets: new Map([['app.zip', appFile]]),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
          retryBaseDelayMs: 0,
        }),
      ).rejects.toThrow('Aborted')
      expect(requestSpy).toHaveBeenCalledTimes(1)
      requestSpy.mockRestore()
    })

    it('keeps the existing asset when the replacement file cannot be opened', async () => {
      const missingFile = path.join(dir, 'dist', 'gone.zip')
      const octokit = createGitHubOctokit({ token: 'test-token' })
      const repoPath = '/repos/toolmantim/release-drafter-test-project'

      const listScope = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100' })
        .reply(200, [{ id: 7, name: 'gone.zip', state: 'uploaded' }])
      const deleteScope = nock('https://api.github.com')
        .delete(`${repoPath}/releases/assets/7`)
        .reply(204)

      await expect(
        uploadReleaseAssets({
          assets: new Map([['gone.zip', missingFile]]),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: false,
        }),
      ).rejects.toThrow(/ENOENT/)

      expect(listScope.isDone()).toBe(true)
      expect(deleteScope.isDone()).toBe(false)
    })

    it('replaces an existing GitHub-sanitized asset and cleans up sanitized starter assets on retry', async () => {
      const spacedFile = path.join(dir, 'dist', 'My App 1.0.dmg')
      await writeFile(spacedFile, 'dmg content')
      const octokit = createGitHubOctokit({ token: 'test-token' })
      const repoPath = '/repos/toolmantim/release-drafter-test-project'

      const listExistingScope = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100' })
        .reply(200, [{ id: 50, name: 'My.App.1.0.dmg', state: 'uploaded' }])
      const deleteExistingScope = nock('https://api.github.com')
        .delete(`${repoPath}/releases/assets/50`)
        .reply(204)
      const firstUploadFail = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'My App 1.0.dmg' })
        .reply(502, { message: 'Bad Gateway' })
      const listStarterScope = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100' })
        .reply(200, [{ id: 51, name: 'My.App.1.0.dmg', state: 'starter' }])
      const deleteStarterScope = nock('https://api.github.com')
        .delete(`${repoPath}/releases/assets/51`)
        .reply(204)
      const retryUploadScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'My App 1.0.dmg' })
        .reply(201, { id: 52, name: 'My.App.1.0.dmg' })

      await uploadReleaseAssets({
        assets: new Map([['My App 1.0.dmg', spacedFile]]),
        octokit,
        release: makeRelease(),
        repository,
        isNewRelease: false,
        retryBaseDelayMs: 0,
      })

      expect(listExistingScope.isDone()).toBe(true)
      expect(deleteExistingScope.isDone()).toBe(true)
      expect(firstUploadFail.isDone()).toBe(true)
      expect(listStarterScope.isDone()).toBe(true)
      expect(deleteStarterScope.isDone()).toBe(true)
      expect(retryUploadScope.isDone()).toBe(true)
    })

    it('retries 403 rate-limited uploads (Retry-After and x-ratelimit-reset) but not plain 403 errors', async () => {
      const appFile = path.join(dir, 'dist', 'app.zip')
      const octokit = createGitHubOctokit({ token: 'test-token' })
      const repoPath = '/repos/toolmantim/release-drafter-test-project'

      const secondaryLimitScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(
          403,
          { message: 'You have exceeded a secondary rate limit' },
          { 'retry-after': '0' },
        )
      const list1 = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100' })
        .reply(200, [])
      const primaryLimitScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(
          403,
          { message: 'API rate limit exceeded' },
          {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': String(Math.floor(Date.now() / 1_000) - 1),
          },
        )
      const list2 = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100' })
        .reply(200, [])
      const successScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(201, { id: 1, name: 'app.zip' })

      await uploadReleaseAssets({
        assets: new Map([['app.zip', appFile]]),
        octokit,
        release: makeRelease(),
        repository,
        isNewRelease: true,
        retryBaseDelayMs: 0,
      })

      expect(secondaryLimitScope.isDone()).toBe(true)
      expect(list1.isDone()).toBe(true)
      expect(primaryLimitScope.isDone()).toBe(true)
      expect(list2.isDone()).toBe(true)
      expect(successScope.isDone()).toBe(true)

      warnSpy.mockClear()
      const forbiddenScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(403, { message: 'Resource not accessible by integration' })

      await expect(
        uploadReleaseAssets({
          assets: new Map([['app.zip', appFile]]),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
          retryBaseDelayMs: 0,
        }),
      ).rejects.toThrow('Resource not accessible by integration')

      expect(forbiddenScope.isDone()).toBe(true)
      expect(warnSpy).not.toHaveBeenCalled()

      // 403 with empty or invalid x-ratelimit-reset is not retried
      const malformedResetScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(
          403,
          { message: 'Forbidden' },
          { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '   ' },
        )

      await expect(
        uploadReleaseAssets({
          assets: new Map([['app.zip', appFile]]),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
          retryBaseDelayMs: 0,
        }),
      ).rejects.toThrow('Forbidden')

      expect(malformedResetScope.isDone()).toBe(true)
      expect(warnSpy).not.toHaveBeenCalled()

      // 403 with overflowing x-ratelimit-reset is not treated as rate-limited
      const overflowResetScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(
          403,
          { message: 'Forbidden overflow' },
          {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': `1${'0'.repeat(308)}`,
          },
        )

      await expect(
        uploadReleaseAssets({
          assets: new Map([['app.zip', appFile]]),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
          retryBaseDelayMs: 0,
        }),
      ).rejects.toThrow('Forbidden overflow')

      expect(overflowResetScope.isDone()).toBe(true)
      expect(warnSpy).not.toHaveBeenCalled()
    })

    it('rejects non-regular files (such as directories) before deleting existing assets', async () => {
      const distDir = path.join(dir, 'dist')
      const octokit = createGitHubOctokit({ token: 'test-token' })
      const repoPath = '/repos/toolmantim/release-drafter-test-project'

      const listScope = nock('https://api.github.com')
        .get(`${repoPath}/releases/11691725/assets`)
        .query({ per_page: '100' })
        .reply(200, [{ id: 7, name: 'dist', state: 'uploaded' }])
      const deleteScope = nock('https://api.github.com')
        .delete(`${repoPath}/releases/assets/7`)
        .reply(204)

      await expect(
        uploadReleaseAssets({
          assets: new Map([['dist', distDir]]),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: false,
        }),
      ).rejects.toThrow(`Release asset "${distDir}" is not a regular file.`)

      expect(listScope.isDone()).toBe(true)
      expect(deleteScope.isDone()).toBe(false)
    })

    it('fails when the upload endpoint returns a non-201 2xx status', async () => {
      const appFile = path.join(dir, 'dist', 'app.zip')
      const octokit = createGitHubOctokit({ token: 'test-token' })
      const repoPath = '/repos/toolmantim/release-drafter-test-project'

      const uploadScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/11691725/assets`)
        .query({ name: 'app.zip' })
        .reply(200, '<html>login</html>')

      await expect(
        uploadReleaseAssets({
          assets: new Map([['app.zip', appFile]]),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
        }),
      ).rejects.toThrow(
        'Unexpected status 200 while uploading release asset "app.zip".',
      )

      expect(uploadScope.isDone()).toBe(true)
    })

    it('rejects colliding asset names passed directly to uploadReleaseAssets before any network call', async () => {
      const fileA = path.join(dir, 'dist', 'app.zip')
      const fileB = path.join(dir, 'dist', 'nested', 'other.zip')
      await writeFile(fileB, 'other')
      const octokit = createGitHubOctokit({ token: 'test-token' })
      const requestSpy = vi.spyOn(octokit, 'request')

      await expect(
        uploadReleaseAssets({
          assets: new Map([
            ['My App.zip', fileA],
            ['My.App.zip', fileB],
          ]),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
        }),
      ).rejects.toThrow(
        `Release assets must have unique names: "${fileA}" ("My App.zip") and "${fileB}" ("My.App.zip") both normalize to "My.App.zip".`,
      )
      expect(requestSpy).not.toHaveBeenCalled()
      requestSpy.mockRestore()
    })

    it('uploads assets concurrently up to the concurrency bound and stops queued uploads after a failure', async () => {
      const files = await Promise.all(
        ['a.zip', 'b.zip', 'c.zip'].map(async (name) => {
          const file = path.join(dir, 'dist', name)
          await writeFile(file, `content-${name}`)
          return [name, file] as const
        }),
      )
      const octokit = createGitHubOctokit({ token: 'test-token' })

      let active = 0
      let maxActive = 0
      let releaseFirstPair!: () => void
      const firstPairBarrier = new Promise<void>((resolve) => {
        releaseFirstPair = resolve
      })
      const started: string[] = []

      const requestSpy = vi
        .spyOn(octokit, 'request')
        .mockImplementation((async (options: { url?: string }) => {
          const name = new URL(options.url ?? '').searchParams.get('name') ?? ''
          started.push(name)
          active += 1
          maxActive = Math.max(maxActive, active)
          if (started.length === 2) releaseFirstPair()
          await firstPairBarrier
          active -= 1
          return { status: 201, data: { id: 1, name } }
        }) as unknown as typeof octokit.request)

      await uploadReleaseAssets({
        assets: new Map(files),
        octokit,
        release: makeRelease(),
        repository,
        isNewRelease: true,
        concurrency: 2,
      })

      expect(maxActive).toBe(2)
      expect(started.slice(0, 2).sort()).toEqual(['a.zip', 'b.zip'])
      expect(started[2]).toBe('c.zip')
      requestSpy.mockRestore()

      // On failure, in-flight uploads drain cleanly while queued items are never started.
      let releaseBStarted!: () => void
      const bStarted = new Promise<void>((resolve) => {
        releaseBStarted = resolve
      })
      let releaseInFlight!: () => void
      const inFlightGate = new Promise<void>((resolve) => {
        releaseInFlight = resolve
      })
      let settledB = false
      const startedOnFail: string[] = []
      const failSpy = vi
        .spyOn(octokit, 'request')
        .mockImplementation((async (options: { url?: string }) => {
          const name = new URL(options.url ?? '').searchParams.get('name') ?? ''
          startedOnFail.push(name)
          if (name === 'a.zip') {
            await bStarted
            setImmediate(releaseInFlight)
            throw Object.assign(new Error('Upload rejected'), { status: 422 })
          }
          releaseBStarted()
          await inFlightGate
          settledB = true
          return { status: 201, data: { id: 2, name } }
        }) as unknown as typeof octokit.request)

      await expect(
        uploadReleaseAssets({
          assets: new Map(files),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
          concurrency: 2,
        }),
      ).rejects.toThrow('Upload rejected')

      expect(settledB).toBe(true)
      expect([...startedOnFail].sort()).toEqual(['a.zip', 'b.zip'])
      failSpy.mockRestore()
    })

    it('cancels sibling retry backoffs immediately and rethrows the first error in asset order', async () => {
      const files = await Promise.all(
        ['a.zip', 'b.zip'].map(async (name) => {
          const file = path.join(dir, 'dist', name)
          await writeFile(file, `content-${name}`)
          return [name, file] as const
        }),
      )
      const octokit = createGitHubOctokit({ token: 'test-token' })

      let releaseBRetry!: () => void
      const bEnteredRetry = new Promise<void>((resolve) => {
        releaseBRetry = resolve
      })
      warnSpy.mockImplementationOnce(() => {
        releaseBRetry()
      })
      const requestSpy = vi
        .spyOn(octokit, 'request')
        .mockImplementation((async (options: { url?: string }) => {
          const name = new URL(options.url ?? '').searchParams.get('name') ?? ''
          if (name === 'b.zip') {
            throw Object.assign(new Error('Transient 502'), {
              status: 502,
              response: { headers: { 'retry-after': '60' } },
            })
          }
          await bEnteredRetry
          throw Object.assign(new Error('Permanent a.zip failure'), {
            status: 422,
          })
        }) as unknown as typeof octokit.request)

      const start = Date.now()
      await expect(
        uploadReleaseAssets({
          assets: new Map(files),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
          concurrency: 2,
          retryBaseDelayMs: 60_000,
        }),
      ).rejects.toThrow('Permanent a.zip failure')
      expect(Date.now() - start).toBeLessThan(5_000)
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('retrying in 60000ms'),
      )
      expect(requestSpy).toHaveBeenCalledTimes(2)
      requestSpy.mockRestore()

      // Aborts sibling DELETE requests waiting on retry signal without overwriting the real error.
      let deleteSignal: AbortSignal | undefined
      let releaseDeleteStarted!: () => void
      const deleteStarted = new Promise<void>((resolve) => {
        releaseDeleteStarted = resolve
      })
      const deleteAbortSpy = vi
        .spyOn(octokit, 'request')
        .mockImplementation((async (
          routeOrOptions: string | { url?: string },
          params?: { asset_id?: number; request?: { signal?: AbortSignal } },
        ) => {
          if (
            typeof routeOrOptions === 'string' &&
            routeOrOptions.startsWith('GET ')
          ) {
            return {
              status: 200,
              headers: {},
              data: [
                { id: 10, name: 'a.zip', state: 'uploaded' },
                { id: 11, name: 'b.zip', state: 'uploaded' },
              ],
            }
          }
          if (typeof routeOrOptions === 'string' && params?.asset_id === 10) {
            deleteSignal = params.request?.signal
            releaseDeleteStarted()
            return await new Promise((_, reject) => {
              deleteSignal?.addEventListener(
                'abort',
                () => reject(deleteSignal?.reason),
                { once: true },
              )
            })
          }
          if (typeof routeOrOptions === 'string' && params?.asset_id === 11) {
            await deleteStarted
            throw Object.assign(new Error('Delete B forbidden'), {
              status: 403,
            })
          }
          return { status: 201, data: { id: 1 } }
        }) as unknown as typeof octokit.request)

      await expect(
        uploadReleaseAssets({
          assets: new Map(files),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: false,
          concurrency: 2,
        }),
      ).rejects.toThrow('Delete B forbidden')
      expect(deleteSignal?.aborted).toBe(true)
      deleteAbortSpy.mockRestore()

      // Aborts in-flight paginated GET /assets calls inside retry cleanup end-to-end.
      let listSignal: AbortSignal | undefined
      let releaseListStarted!: () => void
      const listStarted = new Promise<void>((resolve) => {
        releaseListStarted = resolve
      })
      const abortFetch = vi
        .fn<typeof globalThis.fetch>()
        .mockImplementation(async (input, init) => {
          const url =
            typeof input === 'string'
              ? input
              : input instanceof URL
                ? input.href
                : input.url
          if (init?.method === 'POST' && url.includes('name=b.zip')) {
            return new Response(JSON.stringify({ message: 'Bad Gateway' }), {
              status: 502,
              headers: {
                'content-type': 'application/json',
                'retry-after': '0',
              },
            })
          }
          if (
            (!init?.method || init.method === 'GET') &&
            url.includes('/releases/11691725/assets')
          ) {
            listSignal = init?.signal ?? undefined
            releaseListStarted()
            return await new Promise<Response>((_, reject) => {
              listSignal?.addEventListener(
                'abort',
                () =>
                  reject(
                    Object.assign(new Error('Aborted'), { name: 'AbortError' }),
                  ),
                { once: true },
              )
            })
          }
          if (init?.method === 'POST' && url.includes('name=a.zip')) {
            await listStarted
            return new Response(JSON.stringify({ message: 'Rejected A' }), {
              status: 422,
              headers: { 'content-type': 'application/json' },
            })
          }
          return new Response(JSON.stringify({ id: 1 }), {
            status: 201,
            headers: { 'content-type': 'application/json' },
          })
        })
      const fetchOctokit = createGitHubOctokit({
        token: 'test-token',
        fetch: abortFetch,
      })

      await expect(
        uploadReleaseAssets({
          assets: new Map(files),
          octokit: fetchOctokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
          concurrency: 2,
          retryBaseDelayMs: 0,
        }),
      ).rejects.toThrow('Rejected A')
      expect(listSignal).toBeDefined()
      expect(listSignal?.aborted).toBe(true)

      // When b.zip fails before a.zip, the error for a.zip (earlier index) wins deterministically.
      let releaseBFail!: () => void
      const bFailed = new Promise<void>((resolve) => {
        releaseBFail = resolve
      })
      const orderSpy = vi
        .spyOn(octokit, 'request')
        .mockImplementation((async (options: { url?: string }) => {
          const name = new URL(options.url ?? '').searchParams.get('name') ?? ''
          if (name === 'b.zip') {
            releaseBFail()
            throw Object.assign(new Error('Failure B'), { status: 422 })
          }
          await bFailed
          throw Object.assign(new Error('Failure A'), { status: 422 })
        }) as unknown as typeof octokit.request)

      await expect(
        uploadReleaseAssets({
          assets: new Map(files),
          octokit,
          release: makeRelease(),
          repository,
          isNewRelease: true,
          concurrency: 2,
        }),
      ).rejects.toThrow('Failure A')
      orderSpy.mockRestore()
    })
  })
})
