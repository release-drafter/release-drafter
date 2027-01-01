import { formatErrorMessage, stripBranchRefPrefix } from '@release-drafter/core'
import {
  decodeBase64Content,
  ForgeHttpError,
} from '@release-drafter/core/adapter'
import type { RepositoryConfigRequest } from './types/github.ts'
import type { GitHubOctokit } from './utils/octokit.ts'
import { getErrorStatus } from './utils/retry.ts'

/**
 * Fetches a repository configuration file using REST raw mode with base64
 * fallback.
 */
export const fetchGitHubRepositoryConfig = async (
  octokit: GitHubOctokit,
  { repository, path, ref }: RepositoryConfigRequest,
): Promise<string> => {
  // GraphQL Blob.text can be null or truncated. It cannot return the exact raw
  // bytes. REST raw mode provides the required 404 and content-type checks. It
  // also supports the GHES base64 fallback below.
  const target = `${repository.owner}/${repository.name}:${path}${ref ? `@${ref}` : ''}`
  const canonicalRef = ref ? stripBranchRefPrefix(ref) : undefined
  const fetchConfig = () =>
    octokit.request('GET /repos/{owner}/{repo}/contents/{path}', {
      owner: repository.owner,
      repo: repository.name,
      path,
      ...(canonicalRef ? { ref: canonicalRef } : {}),
      mediaType: { format: 'raw' },
    })
  let response: Awaited<ReturnType<typeof fetchConfig>>
  try {
    response = await fetchConfig()
  } catch (error) {
    const status = getErrorStatus(error)
    if (status === 404) {
      throw new ForgeHttpError(
        `Config file not found with error 404. (target: ${target})`,
        404,
        {},
        { cause: error },
      )
    }
    const message = `Failed to fetch config from repo: ${formatErrorMessage(error)}`
    throw status === undefined
      ? new Error(message, { cause: error })
      : new ForgeHttpError(message, status, {}, { cause: error })
  }
  const data: unknown = response.data
  if (data == null)
    throw new Error(
      `Fetched content is null, expected a file. (target: ${target})`,
    )
  if (Array.isArray(data))
    throw new Error(
      `Fetched content is a directory (array), expected a file. (target: ${target})`,
    )
  const headers = response.headers as
    | Record<string, string | undefined>
    | undefined
  const contentType = headers?.['content-type']
  const isContentObject = typeof data === 'object' && 'content' in data
  if (
    contentType &&
    !contentType.startsWith('application/vnd.github.v3.raw') &&
    !contentType.startsWith('text/plain') &&
    !isContentObject
  ) {
    throw new Error(
      `Fetched content has wrong content-type (${contentType}), expected a raw file. (target: ${target})`,
    )
  }
  if (typeof data === 'string') {
    return data
  }
  if (typeof data === 'object') {
    const file = data as {
      type?: unknown
      content?: unknown
      encoding?: unknown
    }
    if ('type' in file && file.type !== 'file') {
      throw new Error(
        `Fetched content has wrong type (${String(file.type)}), expected a file. (target: ${target})`,
      )
    }
    if (typeof file.content === 'string') {
      return file.encoding === 'base64'
        ? decodeBase64Content(file.content)
        : file.content
    }
  }
  throw new Error(`Fetched content is not a string. (target: ${target})`)
}
