import { openAsBlob } from 'node:fs'
import {
  assertUniqueUploadAssetNames,
  DEFAULT_UPLOAD_RETRIES,
  DEFAULT_UPLOAD_RETRY_BASE_MS,
  getReadableFileSize,
  type Repository,
  retryAssetOperation,
  runConcurrentAssetUploads,
  type UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import {
  normalizeDelayMs,
  normalizeRetries,
} from '@release-drafter/core/adapter'
import { type RestClient, RestHttpError } from './client.ts'
import type { RestForgeProfile, RestReleaseAsset } from './types.ts'

const listReleaseAssets = async (
  client: RestClient,
  profile: RestForgeProfile,
  params: {
    repository: Repository
    releaseId: string | number
    budget: ReturnType<RestClient['newBudget']>
    allowTotalChange?: boolean
    signal?: AbortSignal
  },
): Promise<Array<{ id: string | number; name: string }>> => {
  const seenIds = new Set<string>()
  const rawAssets = await client.paginate<RestReleaseAsset>({
    repository: params.repository,
    path: profile.endpoints.releaseAssets(params.repository, params.releaseId),
    budget: params.budget,
    allowTotalChange: params.allowTotalChange,
    signal: params.signal,
    shouldStop: (pageItems, _allItems, pageInfo) => {
      if (pageInfo.totalHeader?.trim()) return false
      if (pageInfo.page === 1 && pageItems.length > client.limits.pageSize) {
        return true
      }
      if (pageItems.length === 0) return true
      let addedAny = false
      for (const asset of pageItems) {
        if (asset.id === undefined) continue
        const idKey = String(asset.id)
        if (!seenIds.has(idKey)) {
          seenIds.add(idKey)
          addedAny = true
        }
      }
      return !addedAny
    },
  })
  const deduped = new Map<string, { id: string | number; name: string }>()
  for (const asset of rawAssets) {
    if (asset.id === undefined || !asset.name) continue
    const idKey = String(asset.id)
    if (!deduped.has(idKey)) {
      deduped.set(idKey, { id: asset.id, name: asset.name })
    }
  }
  return [...deduped.values()]
}

const deleteReleaseAssetIgnoring404 = async (
  client: RestClient,
  profile: RestForgeProfile,
  params: {
    repository: Repository
    releaseId: string | number
    assetId: string | number
    budget: ReturnType<RestClient['newBudget']>
    signal?: AbortSignal
  },
): Promise<void> => {
  await client.requestJson({
    repository: params.repository,
    path: profile.endpoints.releaseAsset(
      params.repository,
      params.releaseId,
      params.assetId,
    ),
    budget: params.budget,
    method: 'DELETE',
    notFound: 'return-undefined',
    signal: params.signal,
  })
}

const deleteReleaseAssetsByName = async (
  client: RestClient,
  profile: RestForgeProfile,
  params: {
    repository: Repository
    releaseId: string | number
    name: string
    budget: ReturnType<RestClient['newBudget']>
    allowTotalChange?: boolean
    signal?: AbortSignal
  },
): Promise<void> => {
  const targetName = params.name.toLowerCase()
  const assets = await listReleaseAssets(client, profile, {
    repository: params.repository,
    releaseId: params.releaseId,
    budget: params.budget,
    allowTotalChange: params.allowTotalChange,
    signal: params.signal,
  })
  for (const asset of assets) {
    if (params.signal?.aborted) return
    if (asset.name.toLowerCase() === targetName) {
      await deleteReleaseAssetIgnoring404(client, profile, {
        repository: params.repository,
        releaseId: params.releaseId,
        assetId: asset.id,
        budget: params.budget,
        signal: params.signal,
      })
    }
  }
}

export const uploadRestReleaseAssets = async (
  client: RestClient,
  profile: RestForgeProfile,
  params: UploadReleaseAssetsRequest,
): Promise<void> => {
  const {
    assets,
    release,
    repository,
    isNewRelease = false,
    concurrency = client.limits.concurrency,
    signal,
  } = params
  const maxRetries = normalizeRetries(params.maxRetries, DEFAULT_UPLOAD_RETRIES)
  const retryBaseDelayMs = normalizeDelayMs(
    params.retryBaseDelayMs,
    DEFAULT_UPLOAD_RETRY_BASE_MS,
  )
  const entries = [...assets]
  if (entries.length === 0) return
  assertUniqueUploadAssetNames(entries, (name) => name)

  const budget = client.newBudget(
    client.limits.maxRequestsPerOperation + (entries.length - 1) * 10,
  )
  const existingAssetIds = new Map<string, Array<string | number>>()
  if (!isNewRelease) {
    const existingAssets = await listReleaseAssets(client, profile, {
      repository,
      releaseId: release.id,
      budget,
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

  await runConcurrentAssetUploads({
    items: entries,
    concurrency,
    signal,
    worker: async ([name, file], _index, context) => {
      await getReadableFileSize(file)
      if (context.isFailed()) return
      const matchingIds = existingAssetIds.get(name.toLowerCase()) ?? []
      if (matchingIds.length > 0) {
        client.logger.info(`Replacing release asset ${name}...`)
        for (const assetId of matchingIds) {
          if (context.isFailed()) return
          await deleteReleaseAssetIgnoring404(client, profile, {
            repository,
            releaseId: release.id,
            assetId,
            budget,
            signal: context.signal,
          })
        }
      }
      if (context.isFailed()) return
      client.logger.info(`Uploading ${file} as release asset ${name}...`)
      await retryAssetOperation({
        description: `Uploading release asset ${name}`,
        maxRetries,
        retryBaseDelayMs,
        signal: context.signal,
        logger: client.logger,
        getRetryInfo: (error) =>
          error instanceof RestHttpError
            ? { status: error.status, headers: error.headers }
            : undefined,
        operation: async () => {
          const blob = await openAsBlob(file, {
            type: 'application/octet-stream',
          })
          const formData = new FormData()
          formData.append('attachment', blob, name)
          const response = await client.uploadFormData<RestReleaseAsset>({
            repository,
            path: profile.endpoints.releaseAssets(repository, release.id),
            budget,
            query: { name },
            formData,
            signal,
          })
          if (response.status !== 201) {
            throw new Error(
              `Unexpected status ${response.status} while uploading release asset "${name}".`,
            )
          }
        },
        onRetry: async () => {
          await getReadableFileSize(file)
          if (context.signal.aborted) return
          await deleteReleaseAssetsByName(client, profile, {
            repository,
            releaseId: release.id,
            name,
            budget,
            allowTotalChange: true,
            signal: context.signal,
          })
        },
      })
    },
  })
}
