import {
  assertUniqueUploadAssetNames,
  getReadableFileSize,
  retryAssetOperation,
  runConcurrentAssetUploads,
  type UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import {
  normalizeDelayMs,
  normalizeRetries,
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
  type GitLabRequestBudget,
  getGitLabRetryInfo,
  listExistingPackageFilesByName,
  type PackageFileRef,
  uploadPackageFileWithCleanup,
} from './package-registry.ts'
import type { GitLabReleaseAssetLink } from './types.ts'

export {
  GITLAB_RELEASE_ASSETS_PACKAGE_NAME,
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
  budget: GitLabRequestBudget
  maxRetries: number
  retryBaseDelayMs: number
  maxRetryDelayMs: number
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
        params.budget,
        params.retrySignal,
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
      const response = await params.client.createReleaseAssetLink(
        params.project,
        params.tagName,
        {
          name: params.name,
          url: params.packageUrl,
          link_type: 'package',
          ...(params.directAssetPath === undefined
            ? {}
            : { direct_asset_path: params.directAssetPath }),
        },
        params.budget,
        params.externalSignal,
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
        params.budget,
        params.retrySignal,
        true,
      )
      for (const linkId of findMatchingLinkIds(currentLinks, linkTarget)) {
        if (params.retrySignal.aborted) return
        await params.client.deleteReleaseAssetLink(
          params.project,
          params.tagName,
          linkId,
          params.budget,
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
  assertUniqueUploadAssetNames(entries, sanitizeGitLabPackageFileName)

  const project = client.project(repository)
  const budget = client.budget(
    client.limits.maxRequestsPerOperation + (entries.length - 1) * 10,
  )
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
  // namespace paths can bypass Workhorse). Resolve lazily inside workers so
  // unreadable local files or pre-aborted signals fail before any network call
  // and sibling failures abort in-flight lookups immediately.
  let packageProjectPromise: Promise<string> | undefined
  const getPackageProject = (abortSignal: AbortSignal) => {
    packageProjectPromise ??= client
      .projectDetails(project, budget, abortSignal)
      .then((response) => {
        const projectId = response.data.id
        if (!Number.isSafeInteger(projectId) || (projectId ?? 0) <= 0) {
          throw new Error('GitLab project response omitted a valid numeric id')
        }
        return String(projectId)
      })
    return packageProjectPromise
  }

  // Generic Package files live at project scope and survive release deletion,
  // so check for existing package files even when isNewRelease is true.
  let existingPackageFilesPromise:
    | Promise<Map<string, PackageFileRef[]>>
    | undefined
  const getExistingPackageFiles = (abortSignal: AbortSignal) => {
    existingPackageFilesPromise ??= getPackageProject(abortSignal).then(
      (packageProject) =>
        listExistingPackageFilesByName({
          client,
          project: packageProject,
          packageName,
          packageVersion,
          budget,
          signal: abortSignal,
        }),
    )
    return existingPackageFilesPromise
  }

  let existingLinksPromise: Promise<GitLabReleaseAssetLink[]> | undefined
  const getExistingLinks = (abortSignal: AbortSignal) => {
    if (isNewRelease) return Promise.resolve<GitLabReleaseAssetLink[]>([])
    if (!existingLinksPromise) {
      existingLinksPromise = client.releaseAssetLinks(
        project,
        release.tagName,
        budget,
        abortSignal,
      )
      // Suppress unhandled rejection if package upload fails before a worker
      // awaits existingLinksPromise (abortSignal cancels the in-flight request).
      existingLinksPromise.catch(() => {})
    }
    return existingLinksPromise
  }

  await runConcurrentAssetUploads({
    items: entries,
    concurrency,
    signal,
    worker: async ([name, file], _index, context) => {
      await getReadableFileSize(file)
      if (context.isFailed()) return

      const linksPromise = getExistingLinks(context.signal)
      const [packageProject, existingPackageFiles] = await Promise.all([
        getPackageProject(context.signal),
        getExistingPackageFiles(context.signal),
      ])
      if (context.isFailed()) return

      const fileName = sanitizeGitLabPackageFileName(name)
      const packageUrl = client.genericPackageUrl(
        packageProject,
        packageName,
        packageVersion,
        fileName,
      )
      const packageUrls = new Set([
        packageUrl,
        client.genericPackageUrl(
          project,
          packageName,
          packageVersion,
          fileName,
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
        budget,
        maxRetries,
        retryBaseDelayMs,
        maxRetryDelayMs,
        externalSignal: signal,
        retrySignal: context.signal,
        isFailed: context.isFailed,
      })
      if (context.isFailed()) return

      const existingLinks = await linksPromise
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
        budget,
        maxRetries,
        retryBaseDelayMs,
        maxRetryDelayMs,
        externalSignal: signal,
        retrySignal: context.signal,
        isFailed: context.isFailed,
      })
    },
  })
}
