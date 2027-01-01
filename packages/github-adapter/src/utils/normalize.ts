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
} from '#/types/github.ts'

const normalizeGraphAuthor = (
  author:
    | { __typename?: string; login: string; url?: string }
    | null
    | undefined,
): ReleaseAuthor | null | undefined =>
  author
    ? {
        login: author.login,
        ...(author.url !== undefined ? { url: author.url } : {}),
        ...(author.__typename !== undefined ? { type: author.__typename } : {}),
      }
    : author

const normalizeGraphCommitAuthor = (
  author: GraphCommit['author'],
): CommitAuthor | null | undefined =>
  author
    ? {
        ...(author.name !== undefined ? { name: author.name } : {}),
        ...(author.user?.login !== undefined
          ? { login: author.user.login }
          : {}),
        ...(author.email !== undefined ? { email: author.email } : {}),
        ...(author.avatarUrl !== undefined
          ? { avatarUrl: author.avatarUrl }
          : {}),
        ...(author.user?.url !== undefined ? { url: author.user.url } : {}),
        ...(author.user?.__typename !== undefined
          ? { type: author.user.__typename }
          : {}),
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
  ...(release.name !== undefined ? { name: release.name } : {}),
  ...(release.body !== undefined ? { body: release.body } : {}),
  ...(release.target_commitish !== undefined
    ? { targetCommitish: release.target_commitish }
    : {}),
  ...(release.created_at !== undefined
    ? { createdAt: release.created_at }
    : {}),
  ...(release.published_at ? { publishedAt: release.published_at } : {}),
  ...(release.draft !== undefined ? { draft: release.draft } : {}),
  ...(release.prerelease !== undefined
    ? { prerelease: release.prerelease }
    : {}),
  ...(release.html_url !== undefined ? { url: release.html_url } : {}),
  ...(release.upload_url !== undefined
    ? { uploadUrl: release.upload_url }
    : {}),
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
  const author = normalizeGraphAuthor(issue.author)
  return {
    number: issue.number,
    title: issue.title,
    ...(issue.body !== undefined ? { body: issue.body } : {}),
    ...(issue.url ? { url: issue.url } : {}),
    ...(issue.createdAt !== undefined ? { createdAt: issue.createdAt } : {}),
    ...(issue.closedAt !== undefined ? { closedAt: issue.closedAt } : {}),
    repository,
    ...(author !== undefined ? { author } : {}),
    labels: extractLabelNames(issue.labels?.nodes),
  }
}

export const normalizePullRequest = (
  pullRequest: GraphPullRequest,
): PullRequest => {
  const author = normalizeGraphAuthor(pullRequest.author)
  return {
    number: pullRequest.number,
    title: pullRequest.title,
    ...(pullRequest.body !== undefined ? { body: pullRequest.body } : {}),
    ...(pullRequest.url !== undefined ? { url: pullRequest.url } : {}),
    ...(pullRequest.mergedAt !== undefined
      ? { mergedAt: pullRequest.mergedAt }
      : {}),
    ...(pullRequest.baseRefName !== undefined
      ? { baseRefName: pullRequest.baseRefName }
      : {}),
    ...(pullRequest.headRefName !== undefined
      ? { headRefName: pullRequest.headRefName }
      : {}),
    baseRepository: pullRequest.baseRepository?.nameWithOwner ?? null,
    ...(pullRequest.isCrossRepository !== undefined
      ? { isCrossRepository: pullRequest.isCrossRepository }
      : {}),
    ...(author !== undefined ? { author } : {}),
    labels: extractLabelNames(pullRequest.labels?.nodes),
    ...(pullRequest.mergeCommit?.oid !== undefined
      ? { mergeCommitOid: pullRequest.mergeCommit.oid }
      : {}),
  }
}

export const normalizeCommit = (commit: GraphCommit): Commit => {
  const author = normalizeGraphCommitAuthor(commit.author)
  return {
    ...(commit.id !== undefined ? { id: commit.id } : {}),
    oid: commit.oid,
    ...(commit.url !== undefined ? { url: commit.url } : {}),
    ...(commit.authoredDate !== undefined
      ? { authoredAt: commit.authoredDate }
      : {}),
    ...(commit.committedDate !== undefined
      ? { committedAt: commit.committedDate }
      : {}),
    ...(commit.message !== undefined ? { message: commit.message } : {}),
    ...(typeof commit.parents?.totalCount === 'number'
      ? { parentCount: commit.parents.totalCount }
      : {}),
    ...(author !== undefined ? { author } : {}),
    ...(commit.authors !== undefined
      ? {
          authors: commit.authors
            ? (commit.authors.nodes ?? []).map(
                (entry) => normalizeGraphCommitAuthor(entry) ?? null,
              )
            : null,
        }
      : {}),
    associationStatus:
      (commit.associatedPullRequests?.totalCount ?? 0) > 0 ||
      (commit.associatedPullRequests?.nodes?.length ?? 0) > 0
        ? 'associated'
        : 'unresolved',
    ...(commit.associatedPullRequests !== undefined
      ? {
          associatedPullRequests: commit.associatedPullRequests
            ? (commit.associatedPullRequests.nodes ?? []).map((pullRequest) =>
                pullRequest
                  ? {
                      number: pullRequest.number,
                      baseRepository:
                        pullRequest.baseRepository?.nameWithOwner ?? null,
                    }
                  : pullRequest,
              )
            : null,
        }
      : {}),
  }
}
