import {
  type Commit,
  type FindChangesRequest,
  type Issue,
  type PullRequest,
  type Release,
  trimTrailingSlashes,
} from '@release-drafter/core'
import { extractLabelNames } from '@release-drafter/core/adapter'
import type {
  GitLabCommit,
  GitLabIssue,
  GitLabMergeRequest,
  GitLabRelease,
} from './types.ts'

export const repositoryKey = (request: FindChangesRequest) =>
  `${request.repository.owner}/${request.repository.name}`

export const mergeRequestKey = (repository: string, iid: number) =>
  `${repository}#${iid}`

export const commitTimestamp = (commit: GitLabCommit | null | undefined) =>
  commit?.committed_date ?? commit?.created_at

const normalizeGitLabAuthor = (author: GitLabMergeRequest['author']) => {
  const login = author?.username?.trim()
  if (!login) return undefined
  return {
    login,
    ...(author?.web_url ? { url: author.web_url } : {}),
    ...(author?.bot ? { type: 'Bot' as const } : {}),
  }
}

export const normalizeCommit = (
  repository: FindChangesRequest['repository'],
  commit: GitLabCommit,
): Commit => {
  if (!commit.id)
    throw new Error('GitLab comparison contained a commit without an id')
  const committedAt = commitTimestamp(commit)
  const serverUrl = trimTrailingSlashes(repository.serverUrl)
  const repositoryPath = `${repository.owner}/${repository.name}`
  return {
    id: commit.id,
    oid: commit.id,
    url:
      commit.web_url ??
      `${serverUrl}/${repositoryPath
        .split('/')
        .map(encodeURIComponent)
        .join('/')}/-/commit/${encodeURIComponent(commit.id)}`,
    ...(commit.authored_date ? { authoredAt: commit.authored_date } : {}),
    ...(commit.message || commit.title
      ? { message: commit.message ?? commit.title }
      : {}),
    ...(committedAt ? { committedAt } : {}),
    ...(Array.isArray(commit.parent_ids)
      ? { parentCount: commit.parent_ids.length }
      : {}),
    ...(commit.author_name || commit.author_email
      ? {
          author: {
            ...(commit.author_name ? { name: commit.author_name } : {}),
            ...(commit.author_email ? { email: commit.author_email } : {}),
          },
        }
      : {}),
    associationStatus: 'unresolved',
  }
}

export const normalizeMergeRequest = (
  request: FindChangesRequest,
  mergeRequest: GitLabMergeRequest,
): PullRequest => {
  if (!Number.isSafeInteger(mergeRequest.iid) || (mergeRequest.iid ?? 0) <= 0) {
    throw new Error('Associated GitLab merge request omitted a valid iid')
  }
  if (!mergeRequest.title) {
    throw new Error(
      `Associated GitLab merge request !${mergeRequest.iid} omitted its title`,
    )
  }
  const author = normalizeGitLabAuthor(mergeRequest.author)
  const baseRepository = repositoryKey(request)
  return {
    number: mergeRequest.iid as number,
    title: mergeRequest.title,
    baseRepository,
    isCrossRepository:
      mergeRequest.source_project_id !== undefined &&
      mergeRequest.target_project_id !== undefined &&
      mergeRequest.source_project_id !== mergeRequest.target_project_id,
    mergedAt: mergeRequest.merged_at ?? null,
    mergeCommitOid:
      mergeRequest.merge_commit_sha ?? mergeRequest.squash_commit_sha ?? null,
    labels: extractLabelNames(mergeRequest.labels),
    ...(author ? { author } : {}),
    ...(request.pullRequestFields.body
      ? { body: mergeRequest.description ?? null }
      : {}),
    ...(request.pullRequestFields.url && mergeRequest.web_url
      ? { url: mergeRequest.web_url }
      : {}),
    ...(request.pullRequestFields.baseRefName && mergeRequest.target_branch
      ? { baseRefName: mergeRequest.target_branch }
      : {}),
    ...(request.pullRequestFields.headRefName && mergeRequest.source_branch
      ? { headRefName: mergeRequest.source_branch }
      : {}),
  }
}

export const normalizeIssue = (
  request: FindChangesRequest,
  issue: GitLabIssue,
): Issue => {
  if (!Number.isSafeInteger(issue.iid) || (issue.iid ?? 0) <= 0) {
    throw new Error('GitLab issue omitted a valid iid')
  }
  if (!issue.title) {
    throw new Error(`GitLab issue #${issue.iid} omitted its title`)
  }
  const author = normalizeGitLabAuthor(issue.author)
  const includeBody = request.issueFields?.body ?? true
  const includeUrl = request.issueFields?.url ?? true
  return {
    number: issue.iid as number,
    title: issue.title,
    repository: repositoryKey(request),
    createdAt: issue.created_at ?? null,
    closedAt: issue.closed_at ?? null,
    labels: extractLabelNames(issue.labels),
    ...(author ? { author } : {}),
    ...(includeBody ? { body: issue.description ?? null } : {}),
    ...(includeUrl && issue.web_url ? { url: issue.web_url } : {}),
  }
}

export const normalizeRelease = (release: GitLabRelease): Release => {
  if (!release.tag_name)
    throw new Error('GitLab release response omitted its tag name')
  return {
    id: release.tag_name,
    tagName: release.tag_name,
    ...(release.name !== undefined ? { name: release.name } : {}),
    ...(release.description !== undefined ? { body: release.description } : {}),
    ...(release.commit?.id ? { targetCommitish: release.commit.id } : {}),
    ...(release.released_at || release.created_at
      ? { createdAt: release.released_at ?? release.created_at }
      : {}),
    ...(release.released_at ? { publishedAt: release.released_at } : {}),
    draft: false,
    prerelease: false,
    ...(release._links?.self || release.tag_path
      ? { url: release._links?.self ?? release.tag_path }
      : {}),
  }
}
