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

const DEFAULT_UPLOAD_RETRIES = 3
const DEFAULT_UPLOAD_RETRY_BASE_MS = 1_000
const DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS = 60_000
const NON_RETRYABLE_UPLOAD_STATUSES = new Set([
  400, 401, 403, 404, 410, 422, 451,
])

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

const getRetryAfterHeader = (error: unknown): string | undefined => {
  const response = (error as { response?: unknown } | null)?.response
  const headers = (response as { headers?: unknown } | null)?.headers
  if (typeof headers !== 'object' || headers === null) return undefined
  for (const [key, value] of Object.entries(
    headers as Record<string, unknown>,
  )) {
    if (
      key.toLowerCase() === 'retry-after' &&
      (typeof value === 'string' || typeof value === 'number')
    ) {
      return String(value)
    }
  }
  return undefined
}

const isRetryableUploadError = (error: unknown): boolean => {
  if (error instanceof Error && error.name === 'AbortError') return false
  const status = getErrorStatus(error)
  return (
    status !== undefined &&
    status >= 400 &&
    !NON_RETRYABLE_UPLOAD_STATUSES.has(status)
  )
}

const waitMs = (delayMs: number): Promise<void> =>
  delayMs <= 0
    ? Promise.resolve()
    : new Promise((resolve) => setTimeout(resolve, delayMs))

const getReadableFileSize = async (file: string): Promise<number> => {
  const handle = await open(file, 'r')
  try {
    const fileStat = await handle.stat()
    return fileStat.size
  } finally {
    await handle.close()
  }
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

/**
 * Resolve glob patterns to files, keyed by the asset name they upload as.
 * Directories and broken symlinks are skipped. Two different files with the
 * same base name fail, because a release cannot hold two assets with the same
 * name.
 */
export const resolveReleaseAssets = async (
  patterns: string[],
  ifNoFilesFound: IfNoFilesFound = 'warn',
): Promise<Map<string, string>> => {
  const assets = new Map<string, string>()
  const seenByLowerName = new Map<
    string,
    { name: string; file: string; canonical: string }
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
      const lowerName = name.toLowerCase()
      const canonical = await realpath(file)
      const existing = seenByLowerName.get(lowerName)
      if (existing && existing.canonical !== canonical) {
        if (existing.name === name) {
          throw new Error(
            `Release assets must have unique names: "${existing.file}" and "${file}" both upload as "${name}".`,
          )
        }
        throw new Error(
          `Release assets must have unique names (case-insensitive): "${existing.file}" ("${existing.name}") and "${file}" ("${name}") collide.`,
        )
      }
      if (!existing) {
        assets.set(name, file)
        seenByLowerName.set(lowerName, { name, file, canonical })
      }
    }
  }
  return assets
}

const listReleaseAssets = (params: {
  octokit: GitHubOctokit
  owner: string
  repo: string
  releaseId: number
}) =>
  params.octokit.paginate(
    'GET /repos/{owner}/{repo}/releases/{release_id}/assets',
    {
      owner: params.owner,
      repo: params.repo,
      release_id: params.releaseId,
      per_page: 100,
    },
  )

const deleteAssetIgnoring404 = async (params: {
  octokit: GitHubOctokit
  owner: string
  repo: string
  assetId: number
}): Promise<void> => {
  try {
    await params.octokit.request(
      'DELETE /repos/{owner}/{repo}/releases/assets/{asset_id}',
      { owner: params.owner, repo: params.repo, asset_id: params.assetId },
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
}): Promise<void> => {
  const targetName = params.name.toLowerCase()
  const assets = await listReleaseAssets(params)
  for (const asset of assets) {
    if (asset.name.toLowerCase() === targetName) {
      await deleteAssetIgnoring404({
        octokit: params.octokit,
        owner: params.owner,
        repo: params.repo,
        assetId: asset.id,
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
  } = params
  let size = params.initialSize

  for (let attempt = 0; ; attempt += 1) {
    const fileStream = createReadStream(file)
    try {
      await octokit.request({
        method: 'POST',
        url: uploadUrl,
        data: Readable.toWeb(fileStream),
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': size,
        },
        request: { retries: 0 },
      })
      return
    } catch (error) {
      if (!isRetryableUploadError(error) || attempt >= maxRetries) {
        throw error
      }
      const retryAfterMs = parseRetryAfterMs(getRetryAfterHeader(error))
      const delayMs = Math.min(
        Math.max(0, retryAfterMs ?? (attempt + 1) ** 2 * retryBaseDelayMs),
        DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS,
      )
      core.warning(
        `Uploading release asset ${name} failed (status ${getErrorStatus(error)}); retrying in ${delayMs}ms (attempt ${attempt + 1}/${maxRetries})...`,
      )
      await waitMs(delayMs)
      // Verify the local file is still readable before deleting any server-side
      // asset left behind (incomplete `'starter'` or finalized `'uploaded'`).
      size = await getReadableFileSize(file)
      await deleteAssetsByName({ octokit, owner, repo, releaseId, name })
    } finally {
      if (!fileStream.destroyed) fileStream.destroy()
    }
  }
}

/**
 * Upload files to a release. An existing asset with the same name is replaced,
 * so later runs can refresh the assets of the same draft release.
 */
export const uploadReleaseAssets = async (params: {
  assets: Map<string, string>
  octokit: GitHubOctokit
  release: Release
  repository: Repository
  isNewRelease?: boolean
  maxRetries?: number
  retryBaseDelayMs?: number
}): Promise<void> => {
  const {
    assets,
    octokit,
    release,
    repository,
    isNewRelease = false,
    maxRetries = DEFAULT_UPLOAD_RETRIES,
    retryBaseDelayMs = DEFAULT_UPLOAD_RETRY_BASE_MS,
  } = params
  if (!release.uploadUrl) {
    throw new Error(`Release ${release.id} has no upload URL.`)
  }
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
  for (const [name, file] of assets) {
    // Verify readability and size first, so an unreadable file never removes
    // the asset it replaces.
    const size = await getReadableFileSize(file)
    const matchingIds = existingAssetIds.get(name.toLowerCase())
    if (matchingIds && matchingIds.length > 0) {
      core.info(`Replacing release asset ${name}...`)
      for (const assetId of matchingIds) {
        await deleteAssetIgnoring404({ octokit, owner, repo, assetId })
      }
    }
    core.info(`Uploading ${file} as release asset ${name}...`)
    await uploadAssetWithRetries({
      file,
      name,
      initialSize: size,
      uploadUrl: buildAssetUploadUrl(release.uploadUrl, name),
      octokit,
      owner,
      repo,
      releaseId,
      maxRetries,
      retryBaseDelayMs,
    })
  }
}
