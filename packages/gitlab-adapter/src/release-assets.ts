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
import type { GitLabClient, GitLabProjectClient } from './gitlab-client.ts'
import {
  extractDirectAssetPath,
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
  project: GitLabProjectClient
  tagName: string
  name: string
  fileName: string
  packageUrl: string
  packageUrls: ReadonlySet<string>
  directAssetPath?: string
  existingLinks: readonly GitLabReleaseAssetLink[]
  retry: {
    maxRetries: number
    retryBaseDelayMs: number
    maxRetryDelayMs: number
  }
  externalSignal?: AbortSignal
  retrySignal: AbortSignal
  isFailed: () => boolean
}): Promise<void> => {
  const { project, retry } = params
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
    project.logger.info(`Replacing release asset ${params.name}...`)
    for (const linkId of initialMatchingIds) {
      if (params.isFailed()) return
      await project.deleteReleaseAssetLink(
        params.tagName,
        linkId,
        params.retrySignal,
      )
    }
  }
  if (params.isFailed()) return

  await retryAssetOperation({
    description: `Attaching release asset link ${params.name}`,
    ...retry,
    signal: params.retrySignal,
    logger: project.logger,
    getRetryInfo: getGitLabRetryInfo,
    operation: async () => {
      const response = await project.request<GitLabReleaseAssetLink>(
        'POST',
        `releases/${encodeURIComponent(params.tagName)}/assets/links`,
        {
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
      const currentLinks = await project.releaseAssetLinks(
        params.tagName,
        params.retrySignal,
      )
      for (const linkId of findMatchingLinkIds(currentLinks, linkTarget)) {
        if (params.retrySignal.aborted) return
        await project.deleteReleaseAssetLink(
          params.tagName,
          linkId,
          params.retrySignal,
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

  const repoProject = client.forRepository(repository)
  const packageVersion = sanitizeGitLabPackageVersion(release.tagName)
  const concurrency = params.concurrency ?? client.limits.concurrency
  const retry = {
    maxRetries: normalizeRetries(params.maxRetries, client.limits.retries),
    retryBaseDelayMs: normalizeDelayMs(
      params.retryBaseDelayMs,
      client.limits.retryBaseDelayMs,
    ),
    maxRetryDelayMs: client.limits.maxRetryDelayMs,
  }

  // GitLab Workhorse only intercepts Generic Package PUT uploads reliably
  // when the route uses the numeric project ID (URL-encoded slashes in
  // namespace paths can bypass Workhorse). Generic Package files live at
  // project scope and survive release deletion, so always check for existing
  // package files alongside release links.
  const startupController = new AbortController()
  const startupSignal = signal
    ? AbortSignal.any([signal, startupController.signal])
    : startupController.signal
  let packageProject: GitLabProjectClient
  let existingPackageFiles: Map<string, PackageFileRef[]>
  let existingLinks: GitLabReleaseAssetLink[]
  try {
    ;[[packageProject, existingPackageFiles], existingLinks] =
      await Promise.all([
        repoProject.projectDetails(startupSignal).then(async (response) => {
          const projectId = response.data.id
          if (!Number.isSafeInteger(projectId) || (projectId ?? 0) <= 0) {
            throw new Error(
              'GitLab project response omitted a valid numeric id',
            )
          }
          const numericProject = client.forProject(
            String(projectId),
            repository.serverUrl,
          )
          const files = await listExistingPackageFilesByName({
            project: numericProject,
            packageVersion,
            signal: startupSignal,
          })
          return [numericProject, files] as const
        }),
        isNewRelease
          ? Promise.resolve<GitLabReleaseAssetLink[]>([])
          : repoProject.releaseAssetLinks(release.tagName, startupSignal),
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
      const packageUrl = packageProject.genericPackageUrl(
        packageVersion,
        fileName,
      )
      const packageUrls = new Set([
        packageUrl,
        repoProject.genericPackageUrl(packageVersion, fileName),
      ])
      const directAssetPath = toGitLabDirectAssetPath(fileName)

      await uploadPackageFileWithCleanup({
        project: packageProject,
        packageVersion,
        name,
        fileName,
        file,
        initialPackageFiles:
          existingPackageFiles.get(fileName.toLowerCase()) ?? [],
        retry,
        externalSignal: signal,
        retrySignal: context.signal,
        isFailed: context.isFailed,
      })
      if (context.isFailed()) return

      await replaceReleaseAssetLinkWithRetries({
        project: repoProject,
        tagName: release.tagName,
        name,
        fileName,
        packageUrl,
        packageUrls,
        directAssetPath,
        existingLinks,
        retry,
        externalSignal: signal,
        retrySignal: context.signal,
        isFailed: context.isFailed,
      })
    },
  })
}
