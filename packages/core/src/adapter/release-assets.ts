import type { Logger } from '#/ports.ts'
import {
  assertUniqueUploadAssetNames,
  getReadableFileSize,
} from '#/release-asset-files.ts'
import { ForgeHttpError, ForgeTransportError } from './http-client.ts'
import {
  computeRetryDelayMs,
  createAbortError,
  isAbortError,
  normalizeDelayMs,
  normalizeRetries,
  parseRateLimitDelayMs,
  waitWithAbort,
} from './retry.ts'

const DEFAULT_UPLOAD_CONCURRENCY = 5
const DEFAULT_UPLOAD_RETRIES = 3
const DEFAULT_UPLOAD_RETRY_BASE_MS = 1_000
const DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS = 60_000

const NON_RETRYABLE_UPLOAD_STATUSES = new Set([
  400, 401, 403, 404, 410, 422, 451,
])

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

export const isAborted = (signal?: AbortSignal): boolean =>
  Boolean(signal?.aborted)

const getHttpErrorRetryInfo = (
  error: unknown,
): { status?: number; headers?: Record<string, unknown> } | undefined => {
  if (error instanceof ForgeHttpError) {
    return { status: error.status, headers: error.headers }
  }
  if (typeof error !== 'object' || error === null) return undefined
  const record = error as {
    status?: unknown
    headers?: unknown
    response?: { status?: unknown; headers?: unknown } | null
  }
  const rawStatus = record.status ?? record.response?.status
  const status =
    typeof rawStatus === 'number' && Number.isFinite(rawStatus)
      ? rawStatus
      : undefined
  const rawHeaders = record.response?.headers ?? record.headers
  const headers =
    typeof rawHeaders === 'object' && rawHeaders !== null
      ? (rawHeaders as Record<string, unknown>)
      : undefined
  if (status === undefined && headers === undefined) return undefined
  return { status, headers }
}

export type RetryAssetOperationParams = {
  description: string
  maxRetries: number
  retryBaseDelayMs: number
  maxRetryDelayMs?: number
  signal: AbortSignal
  logger: Logger
  operation: () => Promise<void>
  onRetry?: () => Promise<void>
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
    operation,
    onRetry,
  } = params

  for (let attempt = 0; ; attempt += 1) {
    try {
      await operation()
      return
    } catch (error) {
      const isTransport =
        !isAbortError(error) &&
        error instanceof ForgeTransportError &&
        error.retryable
      const retryInfo =
        isAbortError(error) || isTransport
          ? undefined
          : getHttpErrorRetryInfo(error)
      const retryable =
        isTransport ||
        (retryInfo !== undefined &&
          isRetryableUploadStatus(retryInfo.status, retryInfo.headers))
      if (!retryable || attempt >= maxRetries) {
        throw error
      }
      if (signal.aborted) return
      const rateLimitDelayMs = retryInfo
        ? parseRateLimitDelayMs(retryInfo.headers, retryInfo.status)
        : undefined
      if (
        rateLimitDelayMs !== undefined &&
        rateLimitDelayMs > maxRetryDelayMs
      ) {
        logger.warning(
          `${description} rate-limited with retry delay ${rateLimitDelayMs}ms exceeding max retry delay ${maxRetryDelayMs}ms; not retrying.`,
        )
        throw error
      }
      const delayMs = computeRetryDelayMs({
        attempt,
        retryAfterMs: rateLimitDelayMs,
        baseDelayMs: retryBaseDelayMs,
        maxDelayMs: maxRetryDelayMs,
      })
      const reason = isTransport
        ? 'transport error'
        : `status ${retryInfo?.status}`
      logger.warning(
        `${description} failed (${reason}); retrying in ${delayMs}ms (attempt ${attempt + 1}/${maxRetries})...`,
      )
      const shouldContinue = await waitForRetry(delayMs, signal)
      if (!shouldContinue) return
      if (onRetry) {
        await onRetry()
        if (isAborted(signal)) return
      }
    }
  }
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
  worker: (item: Item, retrySignal: AbortSignal) => Promise<void>
}): Promise<void> => {
  const {
    items,
    concurrency = DEFAULT_UPLOAD_CONCURRENCY,
    signal,
    worker,
  } = params
  if (items.length === 0) return
  if (signal && isAborted(signal)) {
    throw createAbortError(signal)
  }

  const normalizedConcurrency =
    Number.isFinite(concurrency) && concurrency >= 1
      ? Math.floor(concurrency)
      : 1
  const workerCount = Math.min(normalizedConcurrency, items.length)

  let nextIndex = 0
  const siblingFailure = new AbortController()
  const retrySignal = signal
    ? AbortSignal.any([signal, siblingFailure.signal])
    : siblingFailure.signal

  const errors = Array.from<unknown>({ length: items.length })
  const hasError = Array.from({ length: items.length }, () => false)

  const runWorker = async (): Promise<void> => {
    while (!isAborted(retrySignal)) {
      const index = nextIndex
      if (index >= items.length) return
      nextIndex += 1
      try {
        await worker(items[index], retrySignal)
      } catch (error) {
        if (
          !isAborted(signal) &&
          isAborted(siblingFailure.signal) &&
          (error === retrySignal.reason || isAbortError(error))
        ) {
          return
        }
        siblingFailure.abort()
        errors[index] = error
        hasError[index] = true
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()))

  const firstErrorIndex = hasError.indexOf(true)
  if (firstErrorIndex !== -1) {
    throw errors[firstErrorIndex]
  }
  if (signal && isAborted(signal)) {
    throw createAbortError(signal)
  }
}

export type SinglePhaseReleaseAsset<Id> = {
  id: Id
  name: string
}

/**
 * Shared single-phase release-asset upload & replacement orchestration used by
 * GitHub and Gitea/Forgejo REST adapters.
 */
export const uploadSinglePhaseReleaseAssets = async <Id>(params: {
  assets: ReadonlyMap<string, string>
  isNewRelease?: boolean
  concurrency?: number
  maxRetries?: number
  retryBaseDelayMs?: number
  signal?: AbortSignal
  logger: Logger
  sanitizeName?: (name: string) => string
  listAssets: (
    signal?: AbortSignal,
  ) => Promise<Array<SinglePhaseReleaseAsset<Id>>>
  deleteAssetIgnoring404: (assetId: Id, signal: AbortSignal) => Promise<void>
  uploadAsset: (params: {
    name: string
    file: string
    size: number
    signal?: AbortSignal
  }) => Promise<{ status: number }>
}): Promise<void> => {
  const {
    assets,
    isNewRelease = false,
    concurrency = DEFAULT_UPLOAD_CONCURRENCY,
    signal,
    logger,
    sanitizeName = (name) => name,
    listAssets,
    deleteAssetIgnoring404,
    uploadAsset,
  } = params

  const maxRetries = normalizeRetries(params.maxRetries, DEFAULT_UPLOAD_RETRIES)
  const retryBaseDelayMs = normalizeDelayMs(
    params.retryBaseDelayMs,
    DEFAULT_UPLOAD_RETRY_BASE_MS,
  )
  const entries = [...assets]
  if (entries.length === 0) return
  if (signal?.aborted) throw createAbortError(signal)
  assertUniqueUploadAssetNames(entries, sanitizeName)

  const getMatchingKeys = (name: string): Set<string> =>
    new Set([name.toLowerCase(), sanitizeName(name).toLowerCase()])

  const existingAssetIds = new Map<string, Id[]>()
  if (!isNewRelease) {
    const existingAssets = await listAssets(signal)
    for (const asset of existingAssets) {
      const key = asset.name.toLowerCase()
      const ids = existingAssetIds.get(key)
      if (ids) ids.push(asset.id)
      else existingAssetIds.set(key, [asset.id])
    }
  }

  const collectMatchingIds = (name: string): Id[] => {
    const matched = new Set<Id>()
    for (const key of getMatchingKeys(name)) {
      for (const id of existingAssetIds.get(key) ?? []) {
        matched.add(id)
      }
    }
    return [...matched]
  }

  const deleteAssetsByName = async (
    name: string,
    retrySignal: AbortSignal,
  ): Promise<void> => {
    const targetNames = getMatchingKeys(name)
    const currentAssets = await listAssets(retrySignal)
    for (const asset of currentAssets) {
      if (retrySignal.aborted) return
      if (targetNames.has(asset.name.toLowerCase())) {
        await deleteAssetIgnoring404(asset.id, retrySignal)
      }
    }
  }

  await runConcurrentAssetUploads({
    items: entries,
    concurrency,
    signal,
    worker: async ([name, file], retrySignal) => {
      let size = await getReadableFileSize(file)
      if (isAborted(retrySignal)) return
      const matchingIds = collectMatchingIds(name)
      if (matchingIds.length > 0) {
        logger.info(`Replacing release asset ${name}...`)
        for (const assetId of matchingIds) {
          if (isAborted(retrySignal)) return
          await deleteAssetIgnoring404(assetId, retrySignal)
        }
      }
      if (isAborted(retrySignal)) return
      logger.info(`Uploading ${file} as release asset ${name}...`)
      await retryAssetOperation({
        description: `Uploading release asset ${name}`,
        maxRetries,
        retryBaseDelayMs,
        signal: retrySignal,
        logger,
        operation: async () => {
          const response = await uploadAsset({ name, file, size, signal })
          if (response.status !== 201) {
            throw new Error(
              `Unexpected status ${response.status} while uploading release asset "${name}".`,
            )
          }
        },
        onRetry: async () => {
          size = await getReadableFileSize(file)
          if (isAborted(retrySignal)) return
          await deleteAssetsByName(name, retrySignal)
        },
      })
    },
  })
}
