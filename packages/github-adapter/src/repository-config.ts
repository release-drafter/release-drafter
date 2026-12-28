import { formatErrorMessage, stripBranchRefPrefix } from '@release-drafter/core'
import { decodeBase64Content } from '@release-drafter/core/adapter'
import type { RepositoryConfigRequest } from './types/github.ts'
import type { GitHubOctokit } from './utils/octokit.ts'

/** Fetches a repository configuration file using REST raw mode with base64 fallback. */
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
    if (
      typeof error === 'object' &&
      error !== null &&
      'status' in error &&
      error.status === 404
    ) {
      throw new Error(
        `Config file not found with error 404. (target: ${target})`,
      )
    }
    throw new Error(
      `Failed to fetch config from repo: ${formatErrorMessage(error)}`,
    )
  }
  if (response.data == null)
    throw new Error(
      `Fetched content is null, expected a file. (target: ${target})`,
    )
  if (Array.isArray(response.data))
    throw new Error(
      `Fetched content is a directory (array), expected a file. (target: ${target})`,
    )
  const contentType = response.headers?.['content-type']
  const isContentObject =
    typeof response.data === 'object' &&
    response.data !== null &&
    !Array.isArray(response.data) &&
    'content' in response.data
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
  if (typeof response.data === 'string') {
    if (
      contentType &&
      !contentType.startsWith('application/vnd.github.v3.raw') &&
      !contentType.startsWith('text/plain')
    ) {
      throw new Error(
        `Fetched content has wrong content-type (${contentType}), expected a raw file. (target: ${target})`,
      )
    }
    return response.data
  }
  if ('type' in response.data && response.data.type !== 'file') {
    throw new Error(
      `Fetched content has wrong type (${response.data.type}), expected a file. (target: ${target})`,
    )
  }
  if ('content' in response.data && typeof response.data.content === 'string') {
    return response.data.encoding === 'base64'
      ? decodeBase64Content(response.data.content)
      : response.data.content
  }
  throw new Error(`Fetched content is not a string. (target: ${target})`)
}
