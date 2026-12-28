import type {
  Commit,
  FindChangesRequest,
  Issue,
  PullRequest,
  Release,
  Repository,
} from '@release-drafter/core'
import { extractLabelNames } from '@release-drafter/core/adapter'
import type {
  PullRequestEntry,
  RestCommit,
  RestIssue,
  RestPullRequest,
  RestRelease,
  RestUser,
} from './types.ts'

export const repositoryKey = (repository: Repository) =>
  `${repository.owner}/${repository.name}`

export const pullRequestKey = (repository: Repository, number: number) =>
  `${repositoryKey(repository)}#${number}`

const loginOf = (user: RestUser | null | undefined) =>
  user?.login?.trim() || user?.username?.trim() || undefined

const normalizeRestAuthor = (user: RestUser | null | undefined) => {
  const login = loginOf(user)
  if (!login) return undefined
  return {
    login,
    ...(user?.html_url ? { url: user.html_url } : {}),
    ...(user?.type ? { type: user.type } : {}),
  }
}

export const commitTimestamp = (commit: RestCommit | undefined) =>
  commit?.commit?.committer?.date ??
  commit?.commit?.author?.date ??
  commit?.created ??
  undefined

export const normalizeCommit = (commit: RestCommit): Commit => {
  if (!commit.sha)
    throw new Error('Comparison contained a commit without a SHA')
  const login = loginOf(commit.author)
  const name = commit.commit?.author?.name ?? undefined
  const email = commit.commit?.author?.email ?? undefined
  const committedAt = commit.commit?.committer?.date ?? commit.created
  return {
    id: commit.sha,
    oid: commit.sha,
    ...(commit.html_url ? { url: commit.html_url } : {}),
    ...(commit.commit?.author?.date
      ? { authoredAt: commit.commit.author.date }
      : {}),
    ...(committedAt ? { committedAt } : {}),
    ...(commit.commit?.message ? { message: commit.commit.message } : {}),
    ...(Array.isArray(commit.parents)
      ? { parentCount: commit.parents.length }
      : {}),
    ...(login || name || email
      ? {
          author: {
            ...(name ? { name } : {}),
            ...(login ? { login } : {}),
            ...(email ? { email } : {}),
            ...(commit.author?.avatar_url
              ? { avatarUrl: commit.author.avatar_url }
              : {}),
            ...(commit.author?.html_url ? { url: commit.author.html_url } : {}),
            ...(commit.author?.type ? { type: commit.author.type } : {}),
          },
        }
      : {}),
    associationStatus: 'unresolved',
  }
}

export const normalizePullRequest = (
  repository: Repository,
  pullRequest: RestPullRequest,
  selection: FindChangesRequest['pullRequestFields'],
): PullRequestEntry => {
  if (
    !Number.isSafeInteger(pullRequest.number) ||
    (pullRequest.number ?? 0) <= 0
  ) {
    throw new Error('Associated pull request did not contain a valid number')
  }
  const number = pullRequest.number as number
  if (!pullRequest.title) {
    throw new Error(
      `Associated pull request #${number} did not contain a title`,
    )
  }
  const author = normalizeRestAuthor(pullRequest.user)
  const baseRepository =
    pullRequest.base?.repo?.full_name ?? repositoryKey(repository)
  const headRepository = pullRequest.head?.repo?.full_name
  const normalized: PullRequest = {
    number,
    title: pullRequest.title,
    baseRepository,
    isCrossRepository:
      headRepository !== undefined && headRepository !== baseRepository,
    mergedAt: pullRequest.merged_at ?? null,
    mergeCommitOid: pullRequest.merge_commit_sha ?? null,
    labels: extractLabelNames(pullRequest.labels),
    ...(author ? { author } : {}),
    ...(selection.body ? { body: pullRequest.body ?? null } : {}),
    ...(selection.url && pullRequest.html_url
      ? { url: pullRequest.html_url }
      : {}),
    ...(selection.baseRefName && pullRequest.base?.ref
      ? { baseRefName: pullRequest.base.ref }
      : {}),
    ...(selection.headRefName && pullRequest.head?.ref
      ? { headRefName: pullRequest.head.ref }
      : {}),
  }
  return {
    raw: pullRequest,
    normalized,
    key: `${baseRepository}#${number}`,
  }
}

export const normalizeIssue = (
  repository: Repository,
  issue: RestIssue,
  selection: FindChangesRequest['issueFields'],
): Issue => {
  if (!Number.isSafeInteger(issue.number) || (issue.number ?? 0) <= 0) {
    throw new Error('Closed issue did not contain a valid number')
  }
  const number = issue.number as number
  if (!issue.title) {
    throw new Error(`Closed issue #${number} did not contain a title`)
  }
  const author = normalizeRestAuthor(issue.user)
  const includeBody = selection?.body ?? true
  const includeUrl = selection?.url ?? true
  return {
    number,
    title: issue.title,
    repository: repositoryKey(repository),
    createdAt: issue.created_at ?? null,
    closedAt: issue.closed_at ?? null,
    labels: extractLabelNames(issue.labels),
    ...(author ? { author } : {}),
    ...(includeBody ? { body: issue.body ?? null } : {}),
    ...(includeUrl && issue.html_url ? { url: issue.html_url } : {}),
  }
}

export const normalizeRelease = (release: RestRelease): Release => {
  if (release.id === undefined || !release.tag_name) {
    throw new Error('Release response omitted its id or tag name')
  }
  return {
    id: release.id,
    tagName: release.tag_name,
    ...(release.name !== undefined ? { name: release.name } : {}),
    ...(release.body !== undefined ? { body: release.body } : {}),
    ...(release.target_commitish
      ? { targetCommitish: release.target_commitish }
      : {}),
    ...(release.created_at ? { createdAt: release.created_at } : {}),
    ...(release.published_at ? { publishedAt: release.published_at } : {}),
    ...(release.draft !== undefined ? { draft: release.draft } : {}),
    ...(release.prerelease !== undefined
      ? { prerelease: release.prerelease }
      : {}),
    ...(release.html_url || release.url
      ? { url: release.html_url ?? release.url ?? undefined }
      : {}),
    ...(release.upload_url ? { uploadUrl: release.upload_url } : {}),
  }
}
