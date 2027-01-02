import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { ForgeTransportError } from './adapter/http-client.ts'
import {
  isRetryableUploadStatus,
  retryAssetOperation,
  runConcurrentAssetUploads,
  waitForRetry,
} from './adapter/release-assets.ts'
import type { Logger } from './ports.ts'
import { formatAssetCollisionError } from './release-asset-files.ts'
import {
  assertUniqueUploadAssetNames,
  getReadableFileSize,
  parseFilePatterns,
  resolveReleaseAssets,
  sanitizeReleaseAssetName,
} from './release-assets.ts'

const createLogger = () =>
  ({
    debug: vi.fn<(message: string) => void>(),
    info: vi.fn<(message: string) => void>(),
    warning: vi.fn<(error: string | Error) => void>(),
    error: vi.fn<(error: string | Error) => void>(),
  }) satisfies Logger

describe('core release-assets', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'release-drafter-core-assets-'))
    await mkdir(path.join(dir, 'dist', 'nested'), { recursive: true })
    await writeFile(path.join(dir, 'dist', 'app.zip'), 'zip content')
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  describe('parseFilePatterns', () => {
    it('splits CRLF/LF lines from strings and arrays, trims whitespace, and ignores blank lines', () => {
      expect(
        parseFilePatterns('  dist/*.zip  \r\n\n  checksums.txt \r\n   '),
      ).toEqual(['dist/*.zip', 'checksums.txt'])
      expect(
        parseFilePatterns([' dist/*.zip \n *.tar.gz ', '  ', 'checksums.txt']),
      ).toEqual(['dist/*.zip', '*.tar.gz', 'checksums.txt'])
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

  describe('isRetryableUploadStatus and waitForRetry', () => {
    it('classifies HTTP status codes and rate-limited 403 responses accurately', () => {
      expect(isRetryableUploadStatus(undefined)).toBe(false)
      expect(isRetryableUploadStatus(200)).toBe(false)
      expect(isRetryableUploadStatus(400)).toBe(false)
      expect(isRetryableUploadStatus(401)).toBe(false)
      expect(isRetryableUploadStatus(403)).toBe(false)
      expect(isRetryableUploadStatus(403, { 'retry-after': '1' })).toBe(true)
      expect(
        isRetryableUploadStatus(403, {
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': '1234567890',
        }),
      ).toBe(true)
      expect(isRetryableUploadStatus(404)).toBe(false)
      expect(isRetryableUploadStatus(422)).toBe(false)
      expect(isRetryableUploadStatus(429)).toBe(true)
      expect(isRetryableUploadStatus(500)).toBe(true)
      expect(isRetryableUploadStatus(502)).toBe(true)
    })

    it('returns true after delay and false when aborted', async () => {
      const activeController = new AbortController()
      await expect(waitForRetry(0, activeController.signal)).resolves.toBe(true)

      const abortedController = new AbortController()
      const pending = waitForRetry(60_000, abortedController.signal)
      abortedController.abort()
      await expect(pending).resolves.toBe(false)
    })
  })

  describe('getReadableFileSize', () => {
    it('returns size for regular files and rejects directories or missing files', async () => {
      await expect(
        getReadableFileSize(path.join(dir, 'dist', 'app.zip')),
      ).resolves.toBe(Buffer.byteLength('zip content'))
      await expect(getReadableFileSize(path.join(dir, 'dist'))).rejects.toThrow(
        'is not a regular file.',
      )
      await expect(
        getReadableFileSize(path.join(dir, 'dist', 'missing.zip')),
      ).rejects.toThrow(/ENOENT/)
    })
  })

  describe('formatAssetCollisionError and assertUniqueUploadAssetNames', () => {
    it('formats exact, normalized, and case-insensitive collisions', () => {
      expect(
        formatAssetCollisionError({
          existingFile: 'a/app.zip',
          existingName: 'app.zip',
          existingSanitizedName: 'app.zip',
          file: 'b/app.zip',
          name: 'app.zip',
          sanitizedName: 'app.zip',
          normalizedKey: 'app.zip',
        }),
      ).toContain('both upload as "app.zip"')

      expect(() =>
        assertUniqueUploadAssetNames([
          ['My App.zip', 'a/My App.zip'],
          ['My.App.zip', 'b/My.App.zip'],
        ]),
      ).toThrow('both normalize to "My.App.zip"')

      expect(() =>
        assertUniqueUploadAssetNames(
          [
            ['app.zip', 'a/app.zip'],
            ['App.zip', 'b/App.zip'],
          ],
          (name) => name,
        ),
      ).toThrow('collide case-insensitively as "app.zip"')
    })
  })

  describe('resolveReleaseAssets', () => {
    it('resolves relative patterns against cwd and skips broken symlinks', async () => {
      const logger = createLogger()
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

      const assets = await resolveReleaseAssets(['dist/*.zip'], 'warn', {
        cwd: dir,
        logger,
      })

      expect([...assets.entries()]).toEqual([
        ['app.zip', path.join(dir, 'dist', 'app.zip')],
      ])
      expect(logger.warning).toHaveBeenCalledWith(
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

    it('supports warn, error, and ignore modes for unmatched patterns and directory-only matches', async () => {
      const logger = createLogger()
      const missingPattern = path.join(dir, 'missing', '*.zip')

      const warned = await resolveReleaseAssets([missingPattern], 'warn', {
        logger,
      })
      expect(warned.size).toBe(0)
      expect(logger.warning).toHaveBeenCalledWith(
        `No files matched "${missingPattern}".`,
      )

      logger.warning.mockClear()
      const ignored = await resolveReleaseAssets([missingPattern], 'ignore', {
        logger,
      })
      expect(ignored.size).toBe(0)
      expect(logger.warning).not.toHaveBeenCalled()

      await expect(
        resolveReleaseAssets([missingPattern], 'error', { logger }),
      ).rejects.toThrow(`No files matched "${missingPattern}".`)

      const distDir = path.join(dir, 'dist')
      const dirWarned = await resolveReleaseAssets([distDir], 'warn', {
        logger,
      })
      expect(dirWarned.size).toBe(0)
      expect(logger.warning).toHaveBeenCalledWith(
        expect.stringContaining('matched only directories'),
      )

      await expect(
        resolveReleaseAssets([distDir], 'error', { logger }),
      ).rejects.toThrow('matched only directories')
    })

    it('respects custom sanitizeName for forge-specific collision rules', async () => {
      const spaced = path.join(dir, 'dist', 'My App.zip')
      const dotted = path.join(dir, 'dist', 'nested', 'My.App.zip')
      await writeFile(spaced, 'spaced')
      await writeFile(dotted, 'dotted')

      await expect(resolveReleaseAssets([spaced, dotted])).rejects.toThrow(
        'both normalize to "My.App.zip"',
      )

      const identityResolved = await resolveReleaseAssets(
        [spaced, dotted],
        'warn',
        { sanitizeName: (name) => name },
      )
      expect([...identityResolved.keys()].sort()).toEqual([
        'My App.zip',
        'My.App.zip',
      ])
    })
  })

  describe('runConcurrentAssetUploads', () => {
    it('handles empty lists, invalid concurrency fallback, and external aborts', async () => {
      const worker = vi.fn<() => Promise<void>>()
      await runConcurrentAssetUploads({ items: [], worker })
      expect(worker).not.toHaveBeenCalled()

      const visited: number[] = []
      await runConcurrentAssetUploads({
        items: [1, 2],
        concurrency: 0,
        worker: async (item) => {
          visited.push(item)
        },
      })
      expect(visited).toEqual([1, 2])

      const controller = new AbortController()
      const abortReason = new Error('User cancelled')
      controller.abort(abortReason)
      await expect(
        runConcurrentAssetUploads({
          items: [1],
          signal: controller.signal,
          worker,
        }),
      ).rejects.toBe(abortReason)
    })

    it('aborts in-flight workers when external signal aborts mid-run', async () => {
      const controller = new AbortController()
      const abortReason = new Error('Cancelled mid-flight')
      let observedSignal: AbortSignal | undefined

      await expect(
        runConcurrentAssetUploads({
          items: ['a'],
          signal: controller.signal,
          worker: async (_item, retrySignal) => {
            observedSignal = retrySignal
            controller.abort(abortReason)
            await new Promise((_resolve, reject) => {
              if (retrySignal.aborted) {
                reject(retrySignal.reason)
              }
            })
          },
        }),
      ).rejects.toBe(abortReason)

      expect(observedSignal?.aborted).toBe(true)
    })
  })

  describe('retryAssetOperation', () => {
    it('retries retryable failures, runs onRetry cleanup, and does not retry non-retryable HTTP errors', async () => {
      const logger = createLogger()
      const controller = new AbortController()
      let attempts = 0
      let cleanups = 0

      await retryAssetOperation({
        description: 'Uploading release asset app.zip',
        maxRetries: 2,
        retryBaseDelayMs: 0,
        signal: controller.signal,
        logger,
        operation: async () => {
          attempts += 1
          if (attempts === 1) {
            throw Object.assign(new Error('bad gateway'), { status: 502 })
          }
        },
        onRetry: async () => {
          cleanups += 1
        },
      })

      expect(attempts).toBe(2)
      expect(cleanups).toBe(1)
      expect(logger.warning).toHaveBeenCalledWith(
        'Uploading release asset app.zip failed (status 502); retrying in 0ms (attempt 1/2)...',
      )

      let forbiddenAttempts = 0
      await expect(
        retryAssetOperation({
          description: 'Uploading release asset app.zip',
          maxRetries: 2,
          retryBaseDelayMs: 0,
          signal: controller.signal,
          logger,
          operation: async () => {
            forbiddenAttempts += 1
            throw Object.assign(new Error('forbidden'), { status: 403 })
          },
        }),
      ).rejects.toThrow('forbidden')
      expect(forbiddenAttempts).toBe(1)
    })

    it('retries retryable ForgeTransportError and propagates onRetry failures', async () => {
      const logger = createLogger()
      const controller = new AbortController()
      let attempts = 0

      await retryAssetOperation({
        description: 'Uploading release asset app.zip',
        maxRetries: 2,
        retryBaseDelayMs: 0,
        signal: controller.signal,
        logger,
        operation: async () => {
          attempts += 1
          if (attempts === 1) {
            throw new ForgeTransportError('socket reset', false)
          }
        },
      })
      expect(attempts).toBe(2)

      let cleanupFailedAttempts = 0
      await expect(
        retryAssetOperation({
          description: 'Uploading release asset app.zip',
          maxRetries: 2,
          retryBaseDelayMs: 0,
          signal: controller.signal,
          logger,
          operation: async () => {
            cleanupFailedAttempts += 1
            throw new ForgeTransportError('socket reset', false)
          },
          onRetry: async () => {
            throw new Error('cleanup failed')
          },
        }),
      ).rejects.toThrow('cleanup failed')
      expect(cleanupFailedAttempts).toBe(1)
    })

    it('fails fast on excessive upload rate limits from direct or Octokit-shaped headers', async () => {
      const logger = createLogger()
      const controller = new AbortController()

      let directHeaderAttempts = 0
      await expect(
        retryAssetOperation({
          description: 'Uploading release asset app.zip',
          maxRetries: 3,
          retryBaseDelayMs: 0,
          maxRetryDelayMs: 5_000,
          signal: controller.signal,
          logger,
          operation: async () => {
            directHeaderAttempts += 1
            throw Object.assign(new Error('rate limited'), {
              status: 429,
              headers: { 'retry-after': '600' },
            })
          },
        }),
      ).rejects.toThrow('rate limited')
      expect(directHeaderAttempts).toBe(1)

      let responseHeaderAttempts = 0
      await expect(
        retryAssetOperation({
          description: 'Uploading release asset app.zip',
          maxRetries: 3,
          retryBaseDelayMs: 0,
          maxRetryDelayMs: 5_000,
          signal: controller.signal,
          logger,
          operation: async () => {
            responseHeaderAttempts += 1
            throw Object.assign(new Error('octokit rate limited'), {
              status: 429,
              response: { headers: { 'retry-after': '600' } },
            })
          },
        }),
      ).rejects.toThrow('octokit rate limited')
      expect(responseHeaderAttempts).toBe(1)
    })
  })
})
