import { openAsBlob } from 'node:fs'
import type {
  Repository,
  UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import { uploadSinglePhaseReleaseAssets } from '@release-drafter/core/adapter'
import { encoded, type RestClient, repoPath } from './client.ts'
import type { RestReleaseAsset } from './types.ts'

const listReleaseAssets = async (
  client: RestClient,
  params: {
    repository: Repository
    releaseId: string | number
    signal?: AbortSignal
  },
): Promise<Array<{ id: string | number; name: string }>> => {
  const seenIds = new Set<string>()
  const deduped = new Map<string, { id: string | number; name: string }>()
  for await (const {
    page,
    items,
    total,
  } of client.paginatePages<RestReleaseAsset>({
    repository: params.repository,
    path: `${repoPath(params.repository)}/releases/${encoded(params.releaseId)}/assets`,
    signal: params.signal,
  })) {
    let addedAny = false
    for (const asset of items) {
      if (asset.id === undefined) continue
      const idKey = String(asset.id)
      if (!seenIds.has(idKey)) {
        seenIds.add(idKey)
        addedAny = true
      }
      if (asset.name && !deduped.has(idKey)) {
        deduped.set(idKey, { id: asset.id, name: asset.name })
      }
    }
    if (total !== undefined) continue
    if ((page === 1 && items.length > client.limits.pageSize) || !addedAny) {
      break
    }
  }
  return [...deduped.values()]
}

export const uploadRestReleaseAssets = async (
  client: RestClient,
  params: UploadReleaseAssetsRequest,
): Promise<void> => {
  const { assets, release, repository } = params
  const releaseAssetsPath = `${repoPath(repository)}/releases/${encoded(release.id)}/assets`

  await uploadSinglePhaseReleaseAssets<string | number>({
    assets,
    isNewRelease: params.isNewRelease,
    concurrency: params.concurrency ?? client.limits.concurrency,
    maxRetries: params.maxRetries,
    retryBaseDelayMs: params.retryBaseDelayMs,
    signal: params.signal,
    logger: client.logger,
    listAssets: (signal) =>
      listReleaseAssets(client, {
        repository,
        releaseId: release.id,
        signal,
      }),
    deleteAssetIgnoring404: async (assetId, signal) => {
      await client.requestJson({
        repository,
        path: `${releaseAssetsPath}/${encoded(assetId)}`,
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
        path: releaseAssetsPath,
        query: { name },
        formData,
        signal,
      })
    },
  })
}
