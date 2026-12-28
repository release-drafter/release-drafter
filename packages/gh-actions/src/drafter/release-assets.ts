import { createReadStream } from 'node:fs'
import { glob, open, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import * as core from '@actions/core'
import {
  parseRetryAfterMs,
  type Release,
  type Repository,
} from '@release-drafter/core'
import type { GitHubOctokit } from '@release-drafter/github-adapter'

export type IfNoFilesFound = 'warn' | 'error' | 'ignore'

const DEFAULT_UPLOAD_CONCURRENCY = 5
const DEFAULT_UPLOAD_RETRIES = 3
const DEFAULT_UPLOAD_RETRY_BASE_MS = 1_000
const DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS = 60_000
const NON_RETRYABLE_UPLOAD_STATUSES = new Set([
  400, 401, 403, 404, 410, 422, 451,
])

const normalizeRetries = (value: unknown, fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(0, Math.floor(value))
}

const normalizeDelayMs = (value: unknown, fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback
  }
  return value
}

const getErrorCode = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null) return undefined
  const { code } = error as { code?: unknown }
  return typeof code === 'string' ? code : undefined
}

const getErrorStatus = (error: unknown): number | undefined => {
  if (typeof error !== 'object' || error === null) return undefined
  const { status } = error as { status?: unknown }
  return typeof status === 'number' && Number.isFinite(status)
    ? status
    : undefined
}

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && error.name === 'AbortError'

const getErrorHeaders = (
  error: unknown,
): Record<string, unknown> | undefined => {
  const response = (error as { response?: unknown } | null)?.response
  const headers = (response as { headers?: unknown } | null)?.headers
  return typeof headers === 'object' && headers !== null
    ? (headers as Record<string, unknown>)
    : undefined
}

const getHeaderValue = (
  headers: Record<string, unknown> | undefined,
  headerName: string,
): string | undefined => {
  if (!headers) return undefined
  const lower = headerName.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (
      key.toLowerCase() === lower &&
      (typeof value === 'string' || typeof value === 'number')
    ) {
      return String(value)
    }
  }
  return undefined
}

const getRateLimitDelayMs = (
  headers: Record<string, unknown> | undefined,
  status: number | undefined,
): number | undefined => {
  const retryAfterMs = parseRetryAfterMs(getHeaderValue(headers, 'retry-after'))
  if (retryAfterMs !== undefined) return retryAfterMs
  if (status !== 403 && status !== 429) return undefined
  const remaining = getHeaderValue(headers, 'x-ratelimit-remaining')?.trim()
  const reset = getHeaderValue(headers, 'x-ratelimit-reset')?.trim()
  if (remaining === '0' && reset !== undefined && /^\d+$/.test(reset)) {
    const resetMs = Number(reset) * 1_000
    if (Number.isFinite(resetMs)) {
      return Math.max(0, resetMs - Date.now())
    }
  }
  return undefined
}

const isRetryableUploadError = (error: unknown): boolean => {
  if (isAbortError(error)) return false
  const status = getErrorStatus(error)
  if (status === undefined || status < 400) return false
  if (status === 403) {
    return getRateLimitDelayMs(getErrorHeaders(error), status) !== undefined
  }
  return !NON_RETRYABLE_UPLOAD_STATUSES.has(status)
}

const waitForRetry = (
  delayMs: number,
  signal: AbortSignal,
): Promise<boolean> => {
  if (signal.aborted) return Promise.resolve(false)
  if (delayMs <= 0) return Promise.resolve(true)
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer)
      resolve(false)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }, delayMs)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

const getReadableFileSize = async (file: string): Promise<number> => {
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

/** Split the multiline `files` input into glob patterns. */
export const parseFilePatterns = (files?: string): string[] =>
  (files ?? '')
    .split(/\r?\n/)
    .map((pattern) => pattern.trim())
    .filter(Boolean)

const formatAssetCollisionError = (params: {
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

/**
 * Resolve glob patterns to files, keyed by the asset name they upload as.
 * Directories and broken symlinks are skipped. Two different files that map to
 * the same GitHub release asset name fail before any release write.
 */
export const resolveReleaseAssets = async (
  patterns: string[],
  ifNoFilesFound: IfNoFilesFound = 'warn',
): Promise<Map<string, string>> => {
  const assets = new Map<string, string>()
  const seenByNormalizedName = new Map<
    string,
    { name: string; sanitizedName: string; file: string; canonical: string }
  >()
  for (const pattern of patterns) {
    const matches: string[] = []
    let matchedDirectory = false
    for await (const match of glob(pattern)) {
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
          core.warning(`Skipping "${match}": unable to stat target (${code}).`)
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
        core.warning(message)
      }
      continue
    }
    for (const file of matches.sort()) {
      const name = path.basename(file)
      const sanitizedName = sanitizeReleaseAssetName(name)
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

const getMatchingAssetKeys = (name: string): Set<string> =>
  new Set([name.toLowerCase(), sanitizeReleaseAssetName(name).toLowerCase()])

type ReleaseAssetSummary = {
  id: number
  name: string
}

const getNextPageUrl = (linkHeader: string | undefined): string | undefined =>
  linkHeader?.match(/<([^<>]+)>;\s*rel="next"/)?.[1]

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
  let nextUrl = getNextPageUrl(firstPage.headers.link)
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
    nextUrl = getNextPageUrl(nextPage.headers.link)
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
  maxRetries: number
  retryBaseDelayMs: number
  retrySignal: AbortSignal
}): Promise<void> => {
  const {
    file,
    name,
    uploadUrl,
    octokit,
    owner,
    repo,
    releaseId,
    maxRetries,
    retryBaseDelayMs,
    retrySignal,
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
          request: { retries: 0 },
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
      const rateLimitDelayMs = getRateLimitDelayMs(
        getErrorHeaders(error),
        status,
      )
      const delayMs = Math.min(
        Math.max(0, rateLimitDelayMs ?? (attempt + 1) ** 2 * retryBaseDelayMs),
        DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS,
      )
      core.warning(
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

const assertUniqueUploadAssetNames = (
  entries: readonly (readonly [string, string])[],
): void => {
  const seen = new Map<
    string,
    { name: string; sanitizedName: string; file: string }
  >()
  for (const [name, file] of entries) {
    const sanitizedName = sanitizeReleaseAssetName(name)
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

/**
 * Upload files to a release with bounded concurrency. An existing asset with
 * the same (or GitHub-sanitized) name is replaced, so later runs can refresh
 * the assets of the same draft release.
 */
export const uploadReleaseAssets = async (params: {
  assets: Map<string, string>
  octokit: GitHubOctokit
  release: Release
  repository: Repository
  isNewRelease?: boolean
  concurrency?: number
  maxRetries?: number
  retryBaseDelayMs?: number
}): Promise<void> => {
  const {
    assets,
    octokit,
    release,
    repository,
    isNewRelease = false,
    concurrency = DEFAULT_UPLOAD_CONCURRENCY,
  } = params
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
  assertUniqueUploadAssetNames(entries)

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

  const normalizedConcurrency =
    Number.isFinite(concurrency) && concurrency >= 1
      ? Math.floor(concurrency)
      : 1
  const workerCount = Math.min(normalizedConcurrency, entries.length)
  const uploadUrlTemplate = release.uploadUrl

  let nextIndex = 0
  let failed = false
  const retryController = new AbortController()
  const errors = Array.from<unknown>({ length: entries.length })
  const hasError = Array.from({ length: entries.length }, () => false)

  const runWorker = async (): Promise<void> => {
    while (!failed) {
      const index = nextIndex
      if (index >= entries.length) return
      nextIndex += 1
      const [name, file] = entries[index]!
      try {
        // Verify readability and size first, so an unreadable file never
        // removes the asset it replaces.
        const size = await getReadableFileSize(file)
        if (failed) return
        const matchingIds = collectExistingAssetIds(existingAssetIds, name)
        if (matchingIds.length > 0) {
          core.info(`Replacing release asset ${name}...`)
          for (const assetId of matchingIds) {
            if (failed) return
            await deleteAssetIgnoring404({
              octokit,
              owner,
              repo,
              assetId,
              signal: retryController.signal,
            })
          }
        }
        if (failed) return
        core.info(`Uploading ${file} as release asset ${name}...`)
        await uploadAssetWithRetries({
          file,
          name,
          initialSize: size,
          uploadUrl: buildAssetUploadUrl(uploadUrlTemplate, name),
          octokit,
          owner,
          repo,
          releaseId,
          maxRetries,
          retryBaseDelayMs,
          retrySignal: retryController.signal,
        })
      } catch (error) {
        if (
          failed &&
          retryController.signal.aborted &&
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

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()))
  const firstErrorIndex = hasError.indexOf(true)
  if (firstErrorIndex !== -1) {
    throw errors[firstErrorIndex]
  }
}
