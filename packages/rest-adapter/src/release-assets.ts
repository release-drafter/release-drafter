import { openAsBlob } from 'node:fs'
import type {
  Repository,
  UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import {
  ForgeHttpError,
  uploadSinglePhaseReleaseAssets,
} from '@release-drafter/core/adapter'
import type { RestClient } from './client.ts'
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

export const uploadRestReleaseAssets = async (
  client: RestClient,
  profile: RestForgeProfile,
  params: UploadReleaseAssetsRequest,
): Promise<void> => {
  const { assets, release, repository } = params
  if (assets.size === 0) return
  const budget = client.newBudget(
    client.limits.maxRequestsPerOperation + (assets.size - 1) * 10,
  )

  await uploadSinglePhaseReleaseAssets<string | number>({
    assets,
    isNewRelease: params.isNewRelease,
    concurrency: params.concurrency ?? client.limits.concurrency,
    maxRetries: params.maxRetries,
    retryBaseDelayMs: params.retryBaseDelayMs,
    signal: params.signal,
    logger: client.logger,
    listAssets: ({ allowTotalChange, signal }) =>
      listReleaseAssets(client, profile, {
        repository,
        releaseId: release.id,
        budget,
        allowTotalChange,
        signal,
      }),
    deleteAssetIgnoring404: async (assetId, signal) => {
      await client.requestJson({
        repository,
        path: profile.endpoints.releaseAsset(repository, release.id, assetId),
        budget,
        method: 'DELETE',
        notFound: 'return-undefined',
        signal,
      })
    },
    uploadAsset: async ({ name, file, signal }) => {
      const blob = await openAsBlob(file, {
        type: 'application/octet-stream',
      })
      const formData = new FormData()
      formData.append('attachment', blob, name)
      return client.uploadFormData<RestReleaseAsset>({
        repository,
        path: profile.endpoints.releaseAssets(repository, release.id),
        budget,
        query: { name },
        formData,
        signal,
      })
    },
    getRetryInfo: (error) =>
      error instanceof ForgeHttpError
        ? { status: error.status, headers: error.headers }
        : undefined,
  })
}
