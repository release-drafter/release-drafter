import {
  assertUniqueUploadAssetNames,
  getReadableFileSize,
  type UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import {
  createAbortError,
  normalizeDelayMs,
  normalizeRetries,
  retryAssetOperation,
  runConcurrentAssetUploads,
} from '@release-drafter/core/adapter'
import type { GitLabClient } from './gitlab-client.ts'
import {
  extractDirectAssetPath,
  GITLAB_RELEASE_ASSETS_PACKAGE_NAME,
  sanitizeGitLabPackageFileName,
  sanitizeGitLabPackageVersion,
  toGitLabDirectAssetPath,
} from './package-naming.ts'
import {
  getGitLabRetryInfo,
  listExistingPackageFilesByName,
  type PackageFileRef,
  uploadPackageFileWithCleanup,
} from './package-registry.ts'
import type { GitLabReleaseAssetLink } from './types.ts'

export {
  sanitizeGitLabPackageFileName,
  sanitizeGitLabPackageVersion,
} from './package-naming.ts'

const findMatchingLinkIds = (
  links: readonly GitLabReleaseAssetLink[],
  target: {
    tagName: string
    name: string
    fileName: string
    packageUrls: ReadonlySet<string>
    directAssetPath?: string
  },
): number[] => {
  const targetNames = new Set([
    target.name.toLowerCase(),
    target.fileName.toLowerCase(),
  ])
  const matched = new Set<number>()
  for (const link of links) {
    if (link.id === undefined) continue
    const linkName = link.name?.toLowerCase()
    const matchesDirectPath =
      target.directAssetPath !== undefined &&
      (link.direct_asset_path === target.directAssetPath ||
        extractDirectAssetPath(link.direct_asset_url, target.tagName) ===
          target.directAssetPath)
    if (
      (linkName !== undefined && targetNames.has(linkName)) ||
      (link.url != null && target.packageUrls.has(link.url)) ||
      matchesDirectPath
    ) {
      matched.add(link.id)
    }
  }
  return [...matched]
}

const replaceReleaseAssetLinkWithRetries = async (params: {
  client: GitLabClient
  project: string
  tagName: string
  name: string
  fileName: string
  packageUrl: string
  packageUrls: ReadonlySet<string>
  directAssetPath?: string
  existingLinks: readonly GitLabReleaseAssetLink[]
  maxRetries: number
  retryBaseDelayMs: number
  maxRetryDelayMs: number
  serverUrl?: string
  externalSignal?: AbortSignal
  retrySignal: AbortSignal
  isFailed: () => boolean
}): Promise<void> => {
  const linkTarget = {
    tagName: params.tagName,
    name: params.name,
    fileName: params.fileName,
    packageUrls: params.packageUrls,
    directAssetPath: params.directAssetPath,
  }
  const initialMatchingIds = findMatchingLinkIds(
    params.existingLinks,
    linkTarget,
  )
  if (initialMatchingIds.length > 0) {
    params.client.logger.info(`Replacing release asset ${params.name}...`)
    for (const linkId of initialMatchingIds) {
      if (params.isFailed()) return
      await params.client.deleteReleaseAssetLink(
        params.project,
        params.tagName,
        linkId,
        { serverUrl: params.serverUrl, signal: params.retrySignal },
      )
    }
  }
  if (params.isFailed()) return

  await retryAssetOperation({
    description: `Attaching release asset link ${params.name}`,
    maxRetries: params.maxRetries,
    retryBaseDelayMs: params.retryBaseDelayMs,
    maxRetryDelayMs: params.maxRetryDelayMs,
    signal: params.retrySignal,
    logger: params.client.logger,
    getRetryInfo: getGitLabRetryInfo,
    operation: async () => {
      const response = await params.client.request<GitLabReleaseAssetLink>(
        'POST',
        `${params.client.projectPath(params.project)}/releases/${encodeURIComponent(params.tagName)}/assets/links`,
        {
          serverUrl: params.serverUrl,
          signal: params.externalSignal,
          body: {
            name: params.name,
            url: params.packageUrl,
            link_type: 'package',
            ...(params.directAssetPath === undefined
              ? {}
              : { direct_asset_path: params.directAssetPath }),
          },
        },
      )
      if (response.status !== 201) {
        throw new Error(
          `Unexpected status ${response.status} while attaching release asset link "${params.name}".`,
        )
      }
    },
    onRetry: async () => {
      const currentLinks = await params.client.releaseAssetLinks(
        params.project,
        params.tagName,
        { serverUrl: params.serverUrl, signal: params.retrySignal },
      )
      for (const linkId of findMatchingLinkIds(currentLinks, linkTarget)) {
        if (params.retrySignal.aborted) return
        await params.client.deleteReleaseAssetLink(
          params.project,
          params.tagName,
          linkId,
          { serverUrl: params.serverUrl, signal: params.retrySignal },
        )
      }
    },
  })
}

export const uploadGitLabReleaseAssets = async (
  client: GitLabClient,
  params: UploadReleaseAssetsRequest,
): Promise<void> => {
  const { assets, release, repository, isNewRelease = false, signal } = params
  const entries = [...assets]
  if (entries.length === 0) return
  if (signal?.aborted) throw createAbortError(signal)
  assertUniqueUploadAssetNames(entries, sanitizeGitLabPackageFileName)
  // Validate all local files and abort status before any network call.
  await Promise.all(entries.map(([, file]) => getReadableFileSize(file)))
  if (signal?.aborted) throw createAbortError(signal)

  const project = client.project(repository)
  const serverUrl = repository.serverUrl
  const packageName = GITLAB_RELEASE_ASSETS_PACKAGE_NAME
  const packageVersion = sanitizeGitLabPackageVersion(release.tagName)
  const concurrency = params.concurrency ?? client.limits.concurrency
  const maxRetries = normalizeRetries(params.maxRetries, client.limits.retries)
  const retryBaseDelayMs = normalizeDelayMs(
    params.retryBaseDelayMs,
    client.limits.retryBaseDelayMs,
  )
  const maxRetryDelayMs = client.limits.maxRetryDelayMs

  // GitLab Workhorse only intercepts Generic Package PUT uploads reliably
  // when the route uses the numeric project ID (URL-encoded slashes in
  // namespace paths can bypass Workhorse). Generic Package files live at
  // project scope and survive release deletion, so always check for existing
  // package files alongside release links.
  const startupController = new AbortController()
  const startupSignal = signal
    ? AbortSignal.any([signal, startupController.signal])
    : startupController.signal
  let packageProject: string
  let existingPackageFiles: Map<string, PackageFileRef[]>
  let existingLinks: GitLabReleaseAssetLink[]
  try {
    ;[[packageProject, existingPackageFiles], existingLinks] =
      await Promise.all([
        client
          .projectDetails(project, { serverUrl, signal: startupSignal })
          .then(async (response) => {
            const projectId = response.data.id
            if (!Number.isSafeInteger(projectId) || (projectId ?? 0) <= 0) {
              throw new Error(
                'GitLab project response omitted a valid numeric id',
              )
            }
            const numericProject = String(projectId)
            const files = await listExistingPackageFilesByName({
              client,
              project: numericProject,
              packageName,
              packageVersion,
              serverUrl,
              signal: startupSignal,
            })
            return [numericProject, files] as const
          }),
        isNewRelease
          ? Promise.resolve<GitLabReleaseAssetLink[]>([])
          : client.releaseAssetLinks(project, release.tagName, {
              serverUrl,
              signal: startupSignal,
            }),
      ])
  } catch (error) {
    startupController.abort(error)
    throw error
  }

  await runConcurrentAssetUploads({
    items: entries,
    concurrency,
    signal,
    worker: async ([name, file], _index, context) => {
      if (context.isFailed()) return
      const fileName = sanitizeGitLabPackageFileName(name)
      const packageUrl = client.genericPackageUrl(
        packageProject,
        packageName,
        packageVersion,
        fileName,
        serverUrl,
      )
      const packageUrls = new Set([
        packageUrl,
        client.genericPackageUrl(
          project,
          packageName,
          packageVersion,
          fileName,
          serverUrl,
        ),
      ])
      const directAssetPath = toGitLabDirectAssetPath(fileName)

      await uploadPackageFileWithCleanup({
        client,
        packageProject,
        packageName,
        packageVersion,
        name,
        fileName,
        file,
        initialPackageFiles:
          existingPackageFiles.get(fileName.toLowerCase()) ?? [],
        maxRetries,
        retryBaseDelayMs,
        maxRetryDelayMs,
        serverUrl,
        externalSignal: signal,
        retrySignal: context.signal,
        isFailed: context.isFailed,
      })
      if (context.isFailed()) return

      await replaceReleaseAssetLinkWithRetries({
        client,
        project,
        tagName: release.tagName,
        name,
        fileName,
        packageUrl,
        packageUrls,
        directAssetPath,
        existingLinks,
        maxRetries,
        retryBaseDelayMs,
        maxRetryDelayMs,
        serverUrl,
        externalSignal: signal,
        retrySignal: context.signal,
        isFailed: context.isFailed,
      })
    },
  })
}
