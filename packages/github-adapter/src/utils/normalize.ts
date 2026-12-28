import type {
  Commit,
  CommitAuthor,
  Issue,
  PullRequest,
  Release,
  ReleaseAuthor,
} from '@release-drafter/core'
import { extractLabelNames } from '@release-drafter/core/adapter'
import type {
  GraphCommit,
  GraphIssue,
  GraphLinkedIssue,
  GraphPullRequest,
} from '../types/github.ts'

const normalizeGraphAuthor = (
  author:
    | { __typename?: string; login: string; url?: string }
    | null
    | undefined,
): ReleaseAuthor | null | undefined =>
  author
    ? {
        login: author.login,
        url: author.url,
        type: author.__typename,
      }
    : author

const normalizeGraphCommitAuthor = (
  author: GraphCommit['author'],
): CommitAuthor | null | undefined =>
  author
    ? {
        name: author.name,
        login: author.user?.login,
        email: author.email,
        avatarUrl: author.avatarUrl,
        url: author.user?.url,
        type: author.user?.__typename,
      }
    : author

export const normalizeRelease = (release: {
  id: string | number
  tag_name: string
  name?: string | null
  body?: string | null
  target_commitish?: string
  created_at?: string
  published_at?: string | null
  draft?: boolean
  prerelease?: boolean
  html_url?: string
  upload_url?: string
}): Release => ({
  id: release.id,
  tagName: release.tag_name,
  name: release.name,
  ...(release.body !== undefined ? { body: release.body } : {}),
  targetCommitish: release.target_commitish,
  createdAt: release.created_at,
  ...(release.published_at ? { publishedAt: release.published_at } : {}),
  draft: release.draft,
  prerelease: release.prerelease,
  url: release.html_url,
  uploadUrl: release.upload_url,
})

export const normalizeIssue = (
  issue: GraphLinkedIssue | GraphIssue,
  fallbackRepository?: string,
): Issue | undefined => {
  if (
    typeof issue.number !== 'number' ||
    !Number.isSafeInteger(issue.number) ||
    issue.number <= 0 ||
    !issue.title
  ) {
    return undefined
  }
  const repository =
    'repository' in issue
      ? (issue.repository?.nameWithOwner ?? fallbackRepository ?? null)
      : (fallbackRepository ?? null)
  return {
    number: issue.number,
    title: issue.title,
    ...(issue.body !== undefined ? { body: issue.body } : {}),
    ...(issue.url ? { url: issue.url } : {}),
    ...(issue.createdAt !== undefined ? { createdAt: issue.createdAt } : {}),
    ...(issue.closedAt !== undefined ? { closedAt: issue.closedAt } : {}),
    repository,
    author: normalizeGraphAuthor(issue.author),
    labels: extractLabelNames(issue.labels?.nodes),
  }
}

export const normalizePullRequest = (
  pullRequest: GraphPullRequest,
): PullRequest => ({
  number: pullRequest.number,
  title: pullRequest.title,
  body: pullRequest.body,
  url: pullRequest.url,
  mergedAt: pullRequest.mergedAt,
  baseRefName: pullRequest.baseRefName,
  headRefName: pullRequest.headRefName,
  baseRepository: pullRequest.baseRepository?.nameWithOwner ?? null,
  isCrossRepository: pullRequest.isCrossRepository,
  author: normalizeGraphAuthor(pullRequest.author),
  labels: extractLabelNames(pullRequest.labels?.nodes),
  mergeCommitOid: pullRequest.mergeCommit?.oid,
})

export const normalizeCommit = (commit: GraphCommit): Commit => ({
  id: commit.id,
  oid: commit.oid,
  url: commit.url,
  authoredAt: commit.authoredDate,
  committedAt: commit.committedDate,
  message: commit.message,
  ...(typeof commit.parents?.totalCount === 'number'
    ? { parentCount: commit.parents.totalCount }
    : {}),
  author: normalizeGraphCommitAuthor(commit.author),
  authors: commit.authors
    ? (commit.authors.nodes ?? []).map(
        (author) => normalizeGraphCommitAuthor(author) ?? null,
      )
    : commit.authors,
  associationStatus:
    (commit.associatedPullRequests?.totalCount ?? 0) > 0 ||
    (commit.associatedPullRequests?.nodes?.length ?? 0) > 0
      ? 'associated'
      : 'unresolved',
  associatedPullRequests: commit.associatedPullRequests
    ? (commit.associatedPullRequests.nodes ?? []).map((pullRequest) =>
        pullRequest
          ? {
              number: pullRequest.number,
              baseRepository: pullRequest.baseRepository?.nameWithOwner ?? null,
            }
          : pullRequest,
      )
    : commit.associatedPullRequests,
})
