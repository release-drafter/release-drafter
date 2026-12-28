import { glob, open, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import {
  computeRetryDelayMs,
  createAbortError,
  isAbortError,
  parseRateLimitDelayMs,
  waitWithAbort,
} from './adapter/retry.ts'
import { type Logger, noopLogger } from './ports.ts'
import type { IfNoFilesFound } from './types.ts'

export const DEFAULT_UPLOAD_CONCURRENCY = 5
export const DEFAULT_UPLOAD_RETRIES = 3
export const DEFAULT_UPLOAD_RETRY_BASE_MS = 1_000
export const DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS = 60_000

const NON_RETRYABLE_UPLOAD_STATUSES = new Set([
  400, 401, 403, 404, 410, 422, 451,
])

const getErrorCode = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null) return undefined
  const { code } = error as { code?: unknown }
  return typeof code === 'string' ? code : undefined
}

export const isRetryableUploadStatus = (
  status: number | undefined,
  headers?: Record<string, unknown>,
): boolean => {
  if (status === undefined || status < 400) return false
  if (status === 403) {
    return parseRateLimitDelayMs(headers, status) !== undefined
  }
  return !NON_RETRYABLE_UPLOAD_STATUSES.has(status)
}

export const waitForRetry = async (
  delayMs: number,
  signal: AbortSignal,
): Promise<boolean> => {
  try {
    await waitWithAbort(delayMs, signal)
    return !signal.aborted
  } catch {
    return false
  }
}

export type RetryAssetOperationParams = {
  description: string
  maxRetries: number
  retryBaseDelayMs: number
  maxRetryDelayMs?: number
  signal: AbortSignal
  logger: Logger
  getRetryInfo: (
    error: unknown,
  ) => { status?: number; headers?: Record<string, unknown> } | undefined
  operation: (attempt: number) => Promise<void>
  onRetry?: (attempt: number) => Promise<void>
  transformFinalError?: (error: unknown) => unknown
}

export const retryAssetOperation = async (
  params: RetryAssetOperationParams,
): Promise<void> => {
  const {
    description,
    maxRetries,
    retryBaseDelayMs,
    maxRetryDelayMs = DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS,
    signal,
    logger,
    getRetryInfo,
    operation,
    onRetry,
    transformFinalError,
  } = params

  for (let attempt = 0; ; attempt += 1) {
    try {
      await operation(attempt)
      return
    } catch (error) {
      const retryInfo = isAbortError(error) ? undefined : getRetryInfo(error)
      const retryable =
        retryInfo !== undefined &&
        isRetryableUploadStatus(retryInfo.status, retryInfo.headers)
      if (!retryable || attempt >= maxRetries) {
        throw transformFinalError ? transformFinalError(error) : error
      }
      if (signal.aborted) return
      const delayMs = computeRetryDelayMs({
        attempt,
        retryAfterMs: parseRateLimitDelayMs(
          retryInfo.headers,
          retryInfo.status,
        ),
        baseDelayMs: retryBaseDelayMs,
        maxDelayMs: maxRetryDelayMs,
      })
      logger.warning(
        `${description} failed (status ${retryInfo.status}); retrying in ${delayMs}ms (attempt ${attempt + 1}/${maxRetries})...`,
      )
      const shouldContinue = await waitForRetry(delayMs, signal)
      if (!shouldContinue) return
      if (onRetry) {
        await onRetry(attempt)
        if (signal.aborted) return
      }
    }
  }
}

export const getReadableFileSize = async (file: string): Promise<number> => {
  // Check regular-file status before open() so FIFOs/pipes do not block and
  // directories fail before deleting any replaced remote asset.
  const preStat = await stat(file)
  if (!preStat.isFile()) {
    throw new Error(`Release asset "${file}" is not a regular file.`)
  }
  const handle = await open(file, 'r')
  try {
    const fileStat = await handle.stat()
    if (!fileStat.isFile()) {
      throw new Error(`Release asset "${file}" is not a regular file.`)
    }
    return fileStat.size
  } finally {
    await handle.close()
  }
}

/**
 * Mimic GitHub's server-side release asset filename sanitization (matching
 * `gh release upload --clobber`) so pre-write collision detection and existing
 * asset replacement work for files with spaces, diacritics, or special chars.
 */
export const sanitizeReleaseAssetName = (name: string): string => {
  const normalized = name.normalize('NFD').replace(/\p{Mn}/gu, '')
  const firstDot = normalized.indexOf('.')
  const needsDefaultPrefix =
    firstDot !== -1 && !/[a-zA-Z0-9\-_+@]/.test(normalized.slice(0, firstDot))
  let value = normalized.replace(/[^a-zA-Z0-9\-_+@]+/g, '.')
  value = value.replace(/\.{2,}/g, '.')
  value = value.replace(/^\.+|\.+$/g, '')
  if (!value) return 'default'
  return needsDefaultPrefix ? `default.${value}` : value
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

export const formatAssetCollisionError = (params: {
  existingFile: string
  existingName: string
  existingSanitizedName: string
  file: string
  name: string
  sanitizedName: string
  normalizedKey: string
}): string => {
  const {
    existingFile,
    existingName,
    existingSanitizedName,
    file,
    name,
    sanitizedName,
    normalizedKey,
  } = params
  if (existingName === name) {
    return `Release assets must have unique names: "${existingFile}" and "${file}" both upload as "${name}".`
  }
  if (existingSanitizedName === sanitizedName) {
    return `Release assets must have unique names: "${existingFile}" ("${existingName}") and "${file}" ("${name}") both normalize to "${sanitizedName}".`
  }
  return `Release assets must have unique names: "${existingFile}" ("${existingName}") and "${file}" ("${name}") collide case-insensitively as "${normalizedKey}".`
}

export const assertUniqueUploadAssetNames = (
  entries: readonly (readonly [string, string])[],
  sanitizeName: (name: string) => string = sanitizeReleaseAssetName,
): void => {
  const seen = new Map<
    string,
    { name: string; sanitizedName: string; file: string }
  >()
  for (const [name, file] of entries) {
    const sanitizedName = sanitizeName(name)
    const normalizedKey = sanitizedName.toLowerCase()
    const existing = seen.get(normalizedKey)
    if (existing) {
      throw new Error(
        formatAssetCollisionError({
          existingFile: existing.file,
          existingName: existing.name,
          existingSanitizedName: existing.sanitizedName,
          file,
          name,
          sanitizedName,
          normalizedKey,
        }),
      )
    }
    seen.set(normalizedKey, { name, sanitizedName, file })
  }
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
  const seenByNormalizedName = new Map<
    string,
    { name: string; sanitizedName: string; file: string; canonical: string }
  >()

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
      const sanitizedName = sanitizeName(name)
      const normalizedKey = sanitizedName.toLowerCase()
      const canonical = await realpath(file)
      const existing = seenByNormalizedName.get(normalizedKey)
      if (existing && existing.canonical !== canonical) {
        throw new Error(
          formatAssetCollisionError({
            existingFile: existing.file,
            existingName: existing.name,
            existingSanitizedName: existing.sanitizedName,
            file,
            name,
            sanitizedName,
            normalizedKey,
          }),
        )
      }
      if (!existing) {
        assets.set(name, file)
        seenByNormalizedName.set(normalizedKey, {
          name,
          sanitizedName,
          file,
          canonical,
        })
      }
    }
  }
  return assets
}

export type ConcurrentUploadContext = {
  readonly isFailed: () => boolean
  readonly signal: AbortSignal
}

/**
 * Run bounded concurrent upload tasks with fail-fast cancellation of queued
 * work and sibling retry waits/cleanup. In-flight uploads finish cleanly, and
 * when multiple items fail concurrently the earliest item's error is thrown.
 */
export const runConcurrentAssetUploads = async <Item>(params: {
  items: readonly Item[]
  concurrency?: number
  signal?: AbortSignal
  worker: (
    item: Item,
    index: number,
    context: ConcurrentUploadContext,
  ) => Promise<void>
}): Promise<void> => {
  const {
    items,
    concurrency = DEFAULT_UPLOAD_CONCURRENCY,
    signal,
    worker,
  } = params
  if (items.length === 0) return
  if (signal?.aborted) {
    throw createAbortError(signal)
  }

  const normalizedConcurrency =
    Number.isFinite(concurrency) && concurrency >= 1
      ? Math.floor(concurrency)
      : 1
  const workerCount = Math.min(normalizedConcurrency, items.length)

  let nextIndex = 0
  let failed = false
  const retryController = new AbortController()
  const onExternalAbort = () => {
    failed = true
    retryController.abort(signal?.reason)
  }
  signal?.addEventListener('abort', onExternalAbort, { once: true })

  const errors = Array.from<unknown>({ length: items.length })
  const hasError = Array.from({ length: items.length }, () => false)

  const runWorker = async (): Promise<void> => {
    while (!failed && !retryController.signal.aborted) {
      const index = nextIndex
      if (index >= items.length) return
      nextIndex += 1
      try {
        await worker(items[index] as Item, index, {
          isFailed: () => failed || retryController.signal.aborted,
          signal: retryController.signal,
        })
      } catch (error) {
        if (
          failed &&
          retryController.signal.aborted &&
          !signal?.aborted &&
          (error === retryController.signal.reason || isAbortError(error))
        ) {
          return
        }
        failed = true
        retryController.abort()
        errors[index] = error
        hasError[index] = true
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()))
  } finally {
    signal?.removeEventListener('abort', onExternalAbort)
  }

  const firstErrorIndex = hasError.indexOf(true)
  if (firstErrorIndex !== -1) {
    throw errors[firstErrorIndex]
  }
  if (signal?.aborted) {
    throw createAbortError(signal)
  }
}
