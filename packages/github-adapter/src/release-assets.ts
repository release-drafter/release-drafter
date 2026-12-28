import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'
import {
  assertUniqueUploadAssetNames,
  computeRetryDelayMs,
  DEFAULT_UPLOAD_CONCURRENCY,
  DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS,
  DEFAULT_UPLOAD_RETRIES,
  DEFAULT_UPLOAD_RETRY_BASE_MS,
  getNextLinkUrl,
  getReadableFileSize,
  isAbortError,
  isRetryableUploadStatus,
  type Logger,
  noopLogger,
  normalizeDelayMs,
  normalizeRetries,
  parseRateLimitDelayMs,
  runConcurrentAssetUploads,
  sanitizeReleaseAssetName,
  type UploadReleaseAssetsRequest,
  waitForRetry,
} from '@release-drafter/core'
import type { GitHubOctokit } from './utils/octokit.ts'

const getErrorStatus = (error: unknown): number | undefined => {
  if (typeof error !== 'object' || error === null) return undefined
  const { status } = error as { status?: unknown }
  return typeof status === 'number' && Number.isFinite(status)
    ? status
    : undefined
}

const getErrorHeaders = (
  error: unknown,
): Record<string, unknown> | undefined => {
  const response = (error as { response?: unknown } | null)?.response
  const headers = (response as { headers?: unknown } | null)?.headers
  return typeof headers === 'object' && headers !== null
    ? (headers as Record<string, unknown>)
    : undefined
}

const isRetryableUploadError = (error: unknown): boolean => {
  if (isAbortError(error)) return false
  return isRetryableUploadStatus(getErrorStatus(error), getErrorHeaders(error))
}

/** Build the concrete GitHub release asset upload URL for an asset name. */
export const buildAssetUploadUrl = (
  uploadUrl: string,
  name: string,
): string => {
  const baseUrl = uploadUrl.replace(/\{[^}]*\}$/, '')
  const url = new URL(baseUrl)
  url.searchParams.set('name', name)
  return url.toString()
}

const getMatchingAssetKeys = (name: string): Set<string> =>
  new Set([name.toLowerCase(), sanitizeReleaseAssetName(name).toLowerCase()])

type ReleaseAssetSummary = {
  id: number
  name: string
}

const listReleaseAssets = async (params: {
  octokit: GitHubOctokit
  owner: string
  repo: string
  releaseId: number
  signal?: AbortSignal
}): Promise<ReleaseAssetSummary[]> => {
  const requestOption = params.signal
    ? { request: { signal: params.signal } }
    : {}
  const firstPage = await params.octokit.request(
    'GET /repos/{owner}/{repo}/releases/{release_id}/assets',
    {
      owner: params.owner,
      repo: params.repo,
      release_id: params.releaseId,
      per_page: 100,
      ...requestOption,
    },
  )
  const assets: ReleaseAssetSummary[] = [...firstPage.data]
  let nextUrl = getNextLinkUrl(firstPage.headers.link)
  while (nextUrl) {
    if (params.signal?.aborted) return assets
    const nextPage = (await params.octokit.request({
      method: 'GET',
      url: nextUrl,
      ...requestOption,
    })) as {
      data: ReleaseAssetSummary[]
      headers: { link?: string }
    }
    assets.push(...nextPage.data)
    nextUrl = getNextLinkUrl(nextPage.headers.link)
  }
  return assets
}

const deleteAssetIgnoring404 = async (params: {
  octokit: GitHubOctokit
  owner: string
  repo: string
  assetId: number
  signal?: AbortSignal
}): Promise<void> => {
  try {
    await params.octokit.request(
      'DELETE /repos/{owner}/{repo}/releases/assets/{asset_id}',
      {
        owner: params.owner,
        repo: params.repo,
        asset_id: params.assetId,
        ...(params.signal ? { request: { signal: params.signal } } : {}),
      },
    )
  } catch (error) {
    if (getErrorStatus(error) !== 404) throw error
  }
}

const deleteAssetsByName = async (params: {
  octokit: GitHubOctokit
  owner: string
  repo: string
  releaseId: number
  name: string
  signal?: AbortSignal
}): Promise<void> => {
  const targetNames = getMatchingAssetKeys(params.name)
  const assets = await listReleaseAssets(params)
  for (const asset of assets) {
    if (params.signal?.aborted) return
    if (targetNames.has(asset.name.toLowerCase())) {
      await deleteAssetIgnoring404({
        octokit: params.octokit,
        owner: params.owner,
        repo: params.repo,
        assetId: asset.id,
        signal: params.signal,
      })
    }
  }
}

const uploadAssetWithRetries = async (params: {
  file: string
  name: string
  initialSize: number
  uploadUrl: string
  octokit: GitHubOctokit
  owner: string
  repo: string
  releaseId: number
  logger: Logger
  maxRetries: number
  retryBaseDelayMs: number
  retrySignal: AbortSignal
  uploadSignal?: AbortSignal
}): Promise<void> => {
  const {
    file,
    name,
    uploadUrl,
    octokit,
    owner,
    repo,
    releaseId,
    logger,
    maxRetries,
    retryBaseDelayMs,
    retrySignal,
    uploadSignal,
  } = params
  let size = params.initialSize

  for (let attempt = 0; ; attempt += 1) {
    const fileStream = createReadStream(file)
    try {
      let response: { status: number }
      try {
        response = await octokit.request({
          method: 'POST',
          url: uploadUrl,
          data: Readable.toWeb(fileStream),
          headers: {
            'content-type': 'application/octet-stream',
            'content-length': size,
          },
          request: {
            retries: 0,
            ...(uploadSignal ? { signal: uploadSignal } : {}),
          },
        })
      } finally {
        if (!fileStream.destroyed) fileStream.destroy()
      }
      if (response.status !== 201) {
        throw new Error(
          `Unexpected status ${response.status} while uploading release asset "${name}".`,
        )
      }
      return
    } catch (error) {
      if (!isRetryableUploadError(error) || attempt >= maxRetries) {
        throw error
      }
      if (retrySignal.aborted) return
      const status = getErrorStatus(error)
      const delayMs = computeRetryDelayMs({
        attempt,
        retryAfterMs: parseRateLimitDelayMs(getErrorHeaders(error), status),
        baseDelayMs: retryBaseDelayMs,
        maxDelayMs: DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS,
      })
      logger.warning(
        `Uploading release asset ${name} failed (status ${status}); retrying in ${delayMs}ms (attempt ${attempt + 1}/${maxRetries})...`,
      )
      const shouldContinue = await waitForRetry(delayMs, retrySignal)
      if (!shouldContinue) return
      // Verify the local file is still readable before deleting any server-side
      // asset left behind (incomplete `'starter'` or finalized `'uploaded'`).
      size = await getReadableFileSize(file)
      if (retrySignal.aborted) return
      await deleteAssetsByName({
        octokit,
        owner,
        repo,
        releaseId,
        name,
        signal: retrySignal,
      })
      if (retrySignal.aborted) return
    }
  }
}

const collectExistingAssetIds = (
  existingAssetIds: Map<string, number[]>,
  name: string,
): number[] => {
  const matched = new Set<number>()
  for (const key of getMatchingAssetKeys(name)) {
    const ids = existingAssetIds.get(key)
    if (!ids) continue
    for (const id of ids) matched.add(id)
  }
  return [...matched]
}

export type UploadGitHubReleaseAssetsParams = UploadReleaseAssetsRequest & {
  octokit: GitHubOctokit
  logger?: Logger
}

/**
 * Upload files to a GitHub release with bounded concurrency. An existing asset
 * with the same (or GitHub-sanitized) name is replaced, so later runs can
 * refresh the assets of the same draft release.
 */
export const uploadGitHubReleaseAssets = async (
  params: UploadGitHubReleaseAssetsParams,
): Promise<void> => {
  const {
    assets,
    octokit,
    release,
    repository,
    isNewRelease = false,
    concurrency = DEFAULT_UPLOAD_CONCURRENCY,
    signal,
  } = params
  const logger = params.logger ?? noopLogger
  const maxRetries = normalizeRetries(params.maxRetries, DEFAULT_UPLOAD_RETRIES)
  const retryBaseDelayMs = normalizeDelayMs(
    params.retryBaseDelayMs,
    DEFAULT_UPLOAD_RETRY_BASE_MS,
  )
  if (!release.uploadUrl) {
    throw new Error(`Release ${release.id} has no upload URL.`)
  }
  const entries = [...assets]
  if (entries.length === 0) return
  if (signal?.aborted) throw signal.reason
  assertUniqueUploadAssetNames(entries, sanitizeReleaseAssetName)

  const owner = repository.owner
  const repo = repository.name
  const releaseId = Number(release.id)
  const existingAssetIds = new Map<string, number[]>()
  if (!isNewRelease) {
    const existingAssets = await listReleaseAssets({
      octokit,
      owner,
      repo,
      releaseId,
      signal,
    })
    for (const asset of existingAssets) {
      const key = asset.name.toLowerCase()
      const ids = existingAssetIds.get(key)
      if (ids) {
        ids.push(asset.id)
      } else {
        existingAssetIds.set(key, [asset.id])
      }
    }
  }

  const uploadUrlTemplate = release.uploadUrl

  await runConcurrentAssetUploads({
    items: entries,
    concurrency,
    signal,
    worker: async ([name, file], _index, context) => {
      // Verify readability and size first, so an unreadable file never removes
      // the asset it replaces.
      const size = await getReadableFileSize(file)
      if (context.isFailed()) return
      const matchingIds = collectExistingAssetIds(existingAssetIds, name)
      if (matchingIds.length > 0) {
        logger.info(`Replacing release asset ${name}...`)
        for (const assetId of matchingIds) {
          if (context.isFailed()) return
          await deleteAssetIgnoring404({
            octokit,
            owner,
            repo,
            assetId,
            signal: context.signal,
          })
        }
      }
      if (context.isFailed()) return
      logger.info(`Uploading ${file} as release asset ${name}...`)
      await uploadAssetWithRetries({
        file,
        name,
        initialSize: size,
        uploadUrl: buildAssetUploadUrl(uploadUrlTemplate, name),
        octokit,
        owner,
        repo,
        releaseId,
        logger,
        maxRetries,
        retryBaseDelayMs,
        retrySignal: context.signal,
        uploadSignal: signal,
      })
    },
  })
}
