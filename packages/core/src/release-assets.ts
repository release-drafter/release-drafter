import { glob, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { type Logger, noopLogger } from './ports.ts'
import {
  type RegisteredAsset,
  registerUniqueAssetName,
  sanitizeReleaseAssetName,
} from './release-asset-files.ts'
import type { IfNoFilesFound } from './types.ts'

export {
  type ConcurrentUploadContext,
  DEFAULT_UPLOAD_CONCURRENCY,
  DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS,
  DEFAULT_UPLOAD_RETRIES,
  DEFAULT_UPLOAD_RETRY_BASE_MS,
  isRetryableUploadStatus,
  type RetryAssetOperationParams,
  retryAssetOperation,
  runConcurrentAssetUploads,
  waitForRetry,
} from './adapter/release-assets.ts'
export {
  assertUniqueUploadAssetNames,
  formatAssetCollisionError,
  getReadableFileSize,
  sanitizeAssetFilename,
  sanitizeReleaseAssetName,
} from './release-asset-files.ts'

const getErrorCode = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null) return undefined
  const { code } = error as { code?: unknown }
  return typeof code === 'string' ? code : undefined
}

/** Split one or more multiline `files` inputs into trimmed glob patterns. */
export const parseFilePatterns = (
  files?: string | readonly string[],
): string[] => {
  const rawValues =
    files === undefined ? [] : typeof files === 'string' ? [files] : files
  return rawValues.flatMap((value) =>
    value
      .split(/\r?\n/)
      .map((pattern) => pattern.trim())
      .filter(Boolean),
  )
}

export type ResolveReleaseAssetsOptions = {
  cwd?: string
  logger?: Logger
  sanitizeName?: (name: string) => string
}

/**
 * Resolve glob patterns to files, keyed by the asset name they upload as.
 * Directories and broken symlinks are skipped. Two different files that map to
 * the same normalized release asset name fail before any release write.
 */
export const resolveReleaseAssets = async (
  patterns: readonly string[],
  ifNoFilesFound: IfNoFilesFound = 'warn',
  options?: ResolveReleaseAssetsOptions,
): Promise<Map<string, string>> => {
  const logger = options?.logger ?? noopLogger
  const sanitizeName = options?.sanitizeName ?? sanitizeReleaseAssetName
  const cwd = options?.cwd
  const assets = new Map<string, string>()
  const seenByNormalizedName = new Map<string, RegisteredAsset>()

  for (const pattern of patterns) {
    const matches: string[] = []
    let matchedDirectory = false
    const globMatches = cwd ? glob(pattern, { cwd }) : glob(pattern)
    for await (const rawMatch of globMatches) {
      const match =
        cwd && !path.isAbsolute(rawMatch)
          ? path.resolve(cwd, rawMatch)
          : rawMatch
      try {
        const entryStat = await stat(match)
        if (entryStat.isFile()) {
          matches.push(match)
        } else if (entryStat.isDirectory()) {
          matchedDirectory = true
        }
      } catch (error) {
        const code = getErrorCode(error)
        if (code === 'ENOENT' || code === 'ELOOP') {
          logger.warning(
            `Skipping "${match}": unable to stat target (${code}).`,
          )
          continue
        }
        throw error
      }
    }
    if (matches.length === 0) {
      const message = matchedDirectory
        ? `Pattern "${pattern}" matched only directories, which cannot be uploaded as release assets. Use a file glob such as "${pattern.replace(/[/\\]+$/, '')}/**" or archive them first.`
        : `No files matched "${pattern}".`
      if (ifNoFilesFound === 'error') {
        throw new Error(message)
      }
      if (ifNoFilesFound === 'warn') {
        logger.warning(message)
      }
      continue
    }
    for (const file of matches.sort()) {
      const name = path.basename(file)
      const canonical = await realpath(file)
      if (
        registerUniqueAssetName(seenByNormalizedName, {
          name,
          file,
          sanitizeName,
          canonical,
        })
      ) {
        assets.set(name, file)
      }
    }
  }
  return assets
}
