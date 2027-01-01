import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'
import {
  type Logger,
  noopLogger,
  sanitizeReleaseAssetName,
  type UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import {
  getNextLinkUrl,
  uploadSinglePhaseReleaseAssets,
} from '@release-drafter/core/adapter'
import type { GitHubOctokit } from './utils/octokit.ts'
import { getErrorHeaders, getErrorStatus } from './utils/retry.ts'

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
  signal?: AbortSignal | undefined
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
  const { assets, octokit, release, repository } = params
  if (!release.uploadUrl) {
    throw new Error(`Release ${release.id} has no upload URL.`)
  }
  const owner = repository.owner
  const repo = repository.name
  const releaseId = Number(release.id)
  const uploadUrlTemplate = release.uploadUrl

  await uploadSinglePhaseReleaseAssets<number>({
    assets,
    isNewRelease: params.isNewRelease,
    concurrency: params.concurrency,
    maxRetries: params.maxRetries,
    retryBaseDelayMs: params.retryBaseDelayMs,
    signal: params.signal,
    logger: params.logger ?? noopLogger,
    sanitizeName: sanitizeReleaseAssetName,
    getMatchingKeys: getMatchingAssetKeys,
    listAssets: ({ signal }) =>
      listReleaseAssets({ octokit, owner, repo, releaseId, signal }),
    deleteAssetIgnoring404: async (assetId, signal) => {
      try {
        await octokit.request(
          'DELETE /repos/{owner}/{repo}/releases/assets/{asset_id}',
          {
            owner,
            repo,
            asset_id: assetId,
            request: { signal },
          },
        )
      } catch (error) {
        if (getErrorStatus(error) !== 404) throw error
      }
    },
    uploadAsset: async ({ name, file, size, signal }) => {
      const fileStream = createReadStream(file)
      try {
        return await octokit.request({
          method: 'POST',
          url: buildAssetUploadUrl(uploadUrlTemplate, name),
          data: Readable.toWeb(fileStream),
          headers: {
            'content-type': 'application/octet-stream',
            'content-length': size,
          },
          request: {
            retries: 0,
            ...(signal ? { signal } : {}),
          },
        })
      } finally {
        if (!fileStream.destroyed) fileStream.destroy()
      }
    },
    getRetryInfo: (error) => {
      const status = getErrorStatus(error)
      const headers = getErrorHeaders(error)
      return {
        ...(status !== undefined ? { status } : {}),
        ...(headers !== undefined ? { headers } : {}),
      }
    },
  })
}
