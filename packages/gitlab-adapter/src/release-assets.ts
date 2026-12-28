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
import { type GitLabClient, GitLabHttpError } from './gitlab-client.ts'
import type {
  GitLabPackage,
  GitLabPackageFile,
  GitLabReleaseAssetLink,
} from './types.ts'

export const GITLAB_RELEASE_ASSETS_PACKAGE_NAME = 'release-assets' as const
const GITLAB_MAX_PACKAGE_SEGMENT_LENGTH = 255
// Mirrors GitLab Releases::Link::FILEPATH_REGEX + FILEPATH_MAX_LENGTH (128):
// leading '/', 3..127 chars after '/', ending with an ASCII alphanumeric char.
const GITLAB_DIRECT_ASSET_PATH_RE = /^\/[a-zA-Z0-9._-]{2,126}[a-zA-Z0-9]$/

type GitLabRequestBudget = ReturnType<GitLabClient['budget']>
type PackageFileRef = { packageId: number; fileId: number }

/**
 * Sanitize a release tag for GitLab Generic Packages `package_version`
 * (`\A(\.?[\w+-]+\.?)+\z` without consecutive dots).
 */
export const sanitizeGitLabPackageVersion = (tagName: string): string => {
  const normalized = tagName.normalize('NFD').replace(/\p{Mn}/gu, '')
  let value = normalized.replace(/[^a-zA-Z0-9._+-]+/g, '-')
  value = value.replace(/\.{2,}/g, '.')
  value = value.replace(/-{2,}/g, '-')
  value = value.replace(/^[.-]+|[.-]+$/g, '')
  if (value.length > GITLAB_MAX_PACKAGE_SEGMENT_LENGTH) {
    value = value
      .slice(0, GITLAB_MAX_PACKAGE_SEGMENT_LENGTH)
      .replace(/[.-]+$/g, '')
  }
  if (!value || !/[a-zA-Z0-9_+-]/.test(value)) return '0.0.0'
  return value
}

/**
 * Sanitize a local filename for GitLab Generic Packages `file_name`
 * (`[a-zA-Z0-9._-]+`, without `..`).
 */
export const sanitizeGitLabPackageFileName = (name: string): string => {
  const normalized = name.normalize('NFD').replace(/\p{Mn}/gu, '')
  const firstDot = normalized.indexOf('.')
  const needsDefaultPrefix =
    firstDot !== -1 && !/[a-zA-Z0-9_-]/.test(normalized.slice(0, firstDot))
  let value = normalized.replace(/[^a-zA-Z0-9_-]+/g, '.')
  value = value.replace(/\.{2,}/g, '.')
  value = value.replace(/^\.+|\.+$/g, '')
  if (!value) return 'default'
  value = needsDefaultPrefix ? `default.${value}` : value
  if (value.length > GITLAB_MAX_PACKAGE_SEGMENT_LENGTH) {
    value = value
      .slice(0, GITLAB_MAX_PACKAGE_SEGMENT_LENGTH)
      .replace(/\.+$/g, '')
  }
  return value || 'default'
}

const toGitLabDirectAssetPath = (fileName: string): string | undefined => {
  const candidate = `/${fileName}`
  return GITLAB_DIRECT_ASSET_PATH_RE.test(candidate) ? candidate : undefined
}

const extractDirectAssetPath = (
  directAssetUrl: string | null | undefined,
  tagName: string,
): string | undefined => {
  if (!directAssetUrl) return undefined
  try {
    const { pathname } = new URL(directAssetUrl)
    const releasesMarker = '/-/releases/'
    const releasesIndex = pathname.indexOf(releasesMarker)
    if (releasesIndex === -1) return undefined
    const afterReleases = pathname.slice(releasesIndex + releasesMarker.length)
    const encodedTag = encodeURIComponent(tagName)
    const slashEncodedTag = tagName.split('/').map(encodeURIComponent).join('/')
    let afterTag: string | undefined
    for (const prefix of [
      `${encodedTag}/downloads/`,
      `${slashEncodedTag}/downloads/`,
    ]) {
      if (afterReleases.startsWith(prefix)) {
        afterTag = afterReleases.slice(prefix.length)
        break
      }
    }
    if (afterTag === undefined) {
      const downloadsIndex = afterReleases.indexOf('/downloads/')
      if (downloadsIndex === -1) return undefined
      afterTag = afterReleases.slice(downloadsIndex + '/downloads/'.length)
    }
    if (!afterTag) return undefined
    const rawPath = `/${afterTag}`
    try {
      return decodeURIComponent(rawPath)
    } catch {
      return rawPath
    }
  } catch {
    return undefined
  }
}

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

const listExistingPackageFilesByName = async (params: {
  client: GitLabClient
  project: string
  packageName: string
  packageVersion: string
  budget: GitLabRequestBudget
  signal?: AbortSignal
  allowTotalChange?: boolean
}): Promise<Map<string, PackageFileRef[]>> => {
  const byName = new Map<string, PackageFileRef[]>()
  let packages: GitLabPackage[]
  try {
    packages = await params.client.genericPackages(
      params.project,
      params.packageName,
      params.packageVersion,
      params.budget,
      params.signal,
      params.allowTotalChange,
    )
  } catch (error) {
    if (error instanceof GitLabHttpError && error.status === 404) {
      return byName
    }
    if (error instanceof GitLabHttpError && error.status === 403) {
      params.client.logger.warning(
        `Could not list existing GitLab Generic Package files before upload (status 403); continuing with upload. ${error.message}`,
      )
      return byName
    }
    throw error
  }
  for (const pkg of packages) {
    if (params.signal?.aborted) return byName
    if (pkg.id === undefined) continue
    let files: GitLabPackageFile[]
    try {
      files = await params.client.packageFiles(
        params.project,
        pkg.id,
        params.budget,
        params.signal,
        params.allowTotalChange,
      )
    } catch (error) {
      if (error instanceof GitLabHttpError && error.status === 404) {
        continue
      }
      if (error instanceof GitLabHttpError && error.status === 403) {
        params.client.logger.warning(
          `Could not list files for GitLab Generic Package ${pkg.id} before upload (status 403); continuing with upload. ${error.message}`,
        )
        continue
      }
      throw error
    }
    for (const file of files) {
      if (file.id === undefined || !file.file_name) continue
      const key = file.file_name.toLowerCase()
      const entry: PackageFileRef = { packageId: pkg.id, fileId: file.id }
      const existing = byName.get(key)
      if (existing) {
        existing.push(entry)
      } else {
        byName.set(key, [entry])
      }
    }
  }
  return byName
}

const deletePackageFilesIgnoring403And404 = async (params: {
  client: GitLabClient
  project: string
  name: string
  entries: readonly PackageFileRef[]
  budget: GitLabRequestBudget
  signal?: AbortSignal
}): Promise<void> => {
  for (const entry of params.entries) {
    if (params.signal?.aborted) return
    try {
      await params.client.deletePackageFile(
        params.project,
        entry.packageId,
        entry.fileId,
        params.budget,
        params.signal,
      )
    } catch (error) {
      if (error instanceof GitLabHttpError && error.status === 403) {
        params.client.logger.warning(
          `Could not delete existing GitLab Generic Package file for ${params.name} (status 403); continuing with upload. ${error.message}`,
        )
        return
      }
      throw error
    }
  }
}

const formatPackageRegistryUploadError = (
  name: string,
  error: GitLabHttpError,
): Error => {
  if (error.status === 403) {
    return new Error(
      `Failed to upload release asset "${name}" to GitLab Generic Package Registry (status 403). Ensure the Package Registry is enabled for this project and that the token has "api" or "write_package_registry" scope. ${error.message}`,
      { cause: error },
    )
  }
  if (error.status === 404) {
    return new Error(
      `Failed to upload release asset "${name}" to GitLab Generic Package Registry (status 404). Ensure the Package Registry is enabled for this project. ${error.message}`,
      { cause: error },
    )
  }
  return error
}

const getGitLabRetryInfo = (error: unknown) =>
  error instanceof GitLabHttpError
    ? { status: error.status, headers: error.headers }
    : undefined

const uploadPackageFileWithCleanup = async (params: {
  client: GitLabClient
  packageProject: string
  packageName: string
  packageVersion: string
  name: string
  fileName: string
  file: string
  initialPackageFiles: readonly PackageFileRef[]
  budget: GitLabRequestBudget
  maxRetries: number
  retryBaseDelayMs: number
  maxRetryDelayMs: number
  externalSignal?: AbortSignal
  retrySignal: AbortSignal
  isFailed: () => boolean
}): Promise<void> => {
  if (params.initialPackageFiles.length > 0) {
    await deletePackageFilesIgnoring403And404({
      client: params.client,
      project: params.packageProject,
      name: params.name,
      entries: params.initialPackageFiles,
      budget: params.budget,
      signal: params.retrySignal,
    })
  }
  if (params.isFailed()) return

  params.client.logger.info(
    `Uploading ${params.file} as release asset ${params.name}...`,
  )
  await retryAssetOperation({
    description: `Uploading release asset ${params.name}`,
    maxRetries: params.maxRetries,
    retryBaseDelayMs: params.retryBaseDelayMs,
    maxRetryDelayMs: params.maxRetryDelayMs,
    signal: params.retrySignal,
    logger: params.client.logger,
    getRetryInfo: getGitLabRetryInfo,
    transformFinalError: (error) =>
      error instanceof GitLabHttpError
        ? formatPackageRegistryUploadError(params.name, error)
        : error,
    operation: async () => {
      const response = await params.client.uploadGenericPackageFile({
        project: params.packageProject,
        packageName: params.packageName,
        packageVersion: params.packageVersion,
        fileName: params.fileName,
        file: params.file,
        budget: params.budget,
        signal: params.externalSignal,
      })
      if (response.status !== 201) {
        throw new Error(
          `Unexpected status ${response.status} while uploading release asset "${params.name}".`,
        )
      }
    },
    onRetry: async () => {
      await getReadableFileSize(params.file)
      if (params.retrySignal.aborted) return
      const currentPackageFiles = await listExistingPackageFilesByName({
        client: params.client,
        project: params.packageProject,
        packageName: params.packageName,
        packageVersion: params.packageVersion,
        budget: params.budget,
        signal: params.retrySignal,
        allowTotalChange: true,
      })
      if (params.retrySignal.aborted) return
      await deletePackageFilesIgnoring403And404({
        client: params.client,
        project: params.packageProject,
        name: params.name,
        entries: currentPackageFiles.get(params.fileName.toLowerCase()) ?? [],
        budget: params.budget,
        signal: params.retrySignal,
      })
    },
  })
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
