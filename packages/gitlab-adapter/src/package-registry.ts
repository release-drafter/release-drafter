import { getReadableFileSize } from '@release-drafter/core'
import {
  ForgeHttpError,
  retryAssetOperation,
} from '@release-drafter/core/adapter'
import type { GitLabClient } from './gitlab-client.ts'
import type { GitLabPackage, GitLabPackageFile } from './types.ts'

export type PackageFileRef = { packageId: number; fileId: number }

export const getGitLabRetryInfo = (error: unknown) =>
  error instanceof ForgeHttpError
    ? { status: error.status, headers: error.headers }
    : undefined

export const listExistingPackageFilesByName = async (params: {
  client: GitLabClient
  project: string
  packageName: string
  packageVersion: string
  serverUrl?: string
  signal?: AbortSignal
}): Promise<Map<string, PackageFileRef[]>> => {
  const byName = new Map<string, PackageFileRef[]>()
  const projectPath = params.client.projectPath(params.project)
  let packages: GitLabPackage[]
  try {
    const rawPackages = await params.client.paginated<GitLabPackage>(
      `${projectPath}/packages`,
      {
        serverUrl: params.serverUrl,
        signal: params.signal,
        searchParams: {
          package_type: 'generic',
          package_name: params.packageName,
          package_version: params.packageVersion,
        },
      },
    )
    packages = rawPackages.filter(
      (pkg) =>
        pkg.id !== undefined &&
        (pkg.package_type === undefined || pkg.package_type === 'generic') &&
        pkg.name === params.packageName &&
        pkg.version === params.packageVersion,
    )
  } catch (error) {
    if (error instanceof ForgeHttpError && error.status === 404) {
      return byName
    }
    if (error instanceof ForgeHttpError && error.status === 403) {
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
      files = await params.client.paginated<GitLabPackageFile>(
        `${projectPath}/packages/${encodeURIComponent(String(pkg.id))}/package_files`,
        {
          serverUrl: params.serverUrl,
          signal: params.signal,
        },
      )
    } catch (error) {
      if (error instanceof ForgeHttpError && error.status === 404) {
        continue
      }
      if (error instanceof ForgeHttpError && error.status === 403) {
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
  serverUrl?: string
  signal?: AbortSignal
}): Promise<void> => {
  const projectPath = params.client.projectPath(params.project)
  for (const entry of params.entries) {
    if (params.signal?.aborted) return
    try {
      await params.client.request<void>(
        'DELETE',
        `${projectPath}/packages/${encodeURIComponent(String(entry.packageId))}/package_files/${encodeURIComponent(String(entry.fileId))}`,
        {
          serverUrl: params.serverUrl,
          signal: params.signal,
          notFound: 'return-undefined',
        },
      )
    } catch (error) {
      if (error instanceof ForgeHttpError && error.status === 403) {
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
  client: GitLabClient
  packageProject: string
  packageName: string
  packageVersion: string
  name: string
  fileName: string
  file: string
  initialPackageFiles: readonly PackageFileRef[]
  maxRetries: number
  retryBaseDelayMs: number
  maxRetryDelayMs: number
  serverUrl?: string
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
      serverUrl: params.serverUrl,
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
      error instanceof ForgeHttpError
        ? formatPackageRegistryUploadError(params.name, error)
        : error,
    operation: async () => {
      const response = await params.client.uploadGenericPackageFile({
        project: params.packageProject,
        packageName: params.packageName,
        packageVersion: params.packageVersion,
        fileName: params.fileName,
        file: params.file,
        serverUrl: params.serverUrl,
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
        serverUrl: params.serverUrl,
        signal: params.retrySignal,
      })
      if (params.retrySignal.aborted) return
      await deletePackageFilesIgnoring403And404({
        client: params.client,
        project: params.packageProject,
        name: params.name,
        entries: currentPackageFiles.get(params.fileName.toLowerCase()) ?? [],
        serverUrl: params.serverUrl,
        signal: params.retrySignal,
      })
    },
  })
}
