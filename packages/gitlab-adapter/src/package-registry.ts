import { getReadableFileSize } from '@release-drafter/core'
import {
  ForgeHttpError,
  retryAssetOperation,
} from '@release-drafter/core/adapter'
import type { GitLabProjectClient } from './gitlab-client.ts'
import { GITLAB_RELEASE_ASSETS_PACKAGE_NAME } from './package-naming.ts'
import type { GitLabPackage, GitLabPackageFile } from './types.ts'

export type PackageFileRef = { packageId: number; fileId: number }

export const getGitLabRetryInfo = (error: unknown) =>
  error instanceof ForgeHttpError
    ? { status: error.status, headers: error.headers }
    : undefined

export const listExistingPackageFilesByName = async (params: {
  project: GitLabProjectClient
  packageVersion: string
  signal?: AbortSignal
}): Promise<Map<string, PackageFileRef[]>> => {
  const { project, packageVersion, signal } = params
  const byName = new Map<string, PackageFileRef[]>()
  let packages: GitLabPackage[]
  try {
    const rawPackages = await project.paginated<GitLabPackage>('packages', {
      signal,
      searchParams: {
        package_type: 'generic',
        package_name: GITLAB_RELEASE_ASSETS_PACKAGE_NAME,
        package_version: packageVersion,
      },
    })
    packages = rawPackages.filter(
      (pkg) =>
        pkg.id !== undefined &&
        (pkg.package_type === undefined || pkg.package_type === 'generic') &&
        pkg.name === GITLAB_RELEASE_ASSETS_PACKAGE_NAME &&
        pkg.version === packageVersion,
    )
  } catch (error) {
    if (error instanceof ForgeHttpError && error.status === 404) {
      return byName
    }
    if (error instanceof ForgeHttpError && error.status === 403) {
      project.logger.warning(
        `Could not list existing GitLab Generic Package files before upload (status 403); continuing with upload. ${error.message}`,
      )
      return byName
    }
    throw error
  }
  for (const pkg of packages) {
    if (signal?.aborted) return byName
    if (pkg.id === undefined) continue
    let files: GitLabPackageFile[]
    try {
      files = await project.paginated<GitLabPackageFile>(
        `packages/${encodeURIComponent(String(pkg.id))}/package_files`,
        { signal },
      )
    } catch (error) {
      if (error instanceof ForgeHttpError && error.status === 404) {
        continue
      }
      if (error instanceof ForgeHttpError && error.status === 403) {
        project.logger.warning(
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
  project: GitLabProjectClient
  name: string
  entries: readonly PackageFileRef[]
  signal?: AbortSignal
}): Promise<void> => {
  const { project, name, entries, signal } = params
  for (const entry of entries) {
    if (signal?.aborted) return
    try {
      await project.request<void>(
        'DELETE',
        `packages/${encodeURIComponent(String(entry.packageId))}/package_files/${encodeURIComponent(String(entry.fileId))}`,
        { signal, notFound: 'return-undefined' },
      )
    } catch (error) {
      if (error instanceof ForgeHttpError && error.status === 403) {
        project.logger.warning(
          `Could not delete existing GitLab Generic Package file for ${name} (status 403); continuing with upload. ${error.message}`,
        )
        return
      }
      throw error
    }
  }
}

const formatPackageRegistryUploadError = (
  name: string,
  error: ForgeHttpError,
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

export const uploadPackageFileWithCleanup = async (params: {
  project: GitLabProjectClient
  packageVersion: string
  name: string
  fileName: string
  file: string
  initialPackageFiles: readonly PackageFileRef[]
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
  if (params.initialPackageFiles.length > 0) {
    await deletePackageFilesIgnoring403And404({
      project,
      name: params.name,
      entries: params.initialPackageFiles,
      signal: params.retrySignal,
    })
  }
  if (params.isFailed()) return

  project.logger.info(
    `Uploading ${params.file} as release asset ${params.name}...`,
  )
  await retryAssetOperation({
    description: `Uploading release asset ${params.name}`,
    ...retry,
    signal: params.retrySignal,
    logger: project.logger,
    getRetryInfo: getGitLabRetryInfo,
    transformFinalError: (error) =>
      error instanceof ForgeHttpError
        ? formatPackageRegistryUploadError(params.name, error)
        : error,
    operation: async () => {
      const response = await project.uploadGenericPackageFile({
        packageVersion: params.packageVersion,
        fileName: params.fileName,
        file: params.file,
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
        project,
        packageVersion: params.packageVersion,
        signal: params.retrySignal,
      })
      if (params.retrySignal.aborted) return
      await deletePackageFilesIgnoring403And404({
        project,
        name: params.name,
        entries: currentPackageFiles.get(params.fileName.toLowerCase()) ?? [],
        signal: params.retrySignal,
      })
    },
  })
}
