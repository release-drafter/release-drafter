import {
  comparePullRequestsByMergeOrder,
  issueKey,
  pullRequestKey,
} from '../change.ts'
import type { Logger } from '../ports.ts'
import type {
  Change,
  Commit,
  Issue,
  ParsedConfig,
  PullRequest,
  Repository,
} from '../types.ts'

const mergeReleaseAuthor = (
  primary: Issue['author'],
  fallback: Issue['author'],
): Issue['author'] => {
  if (!primary) return fallback
  if (
    !fallback ||
    primary.login.toLowerCase() !== fallback.login.toLowerCase()
  ) {
    return primary
  }
  return {
    login: primary.login,
    ...(primary.url
      ? { url: primary.url }
      : fallback.url
        ? { url: fallback.url }
        : {}),
    ...(primary.type
      ? { type: primary.type }
      : fallback.type
        ? { type: fallback.type }
        : {}),
  }
}

const mergeIssueMetadata = (primary: Issue, fallback: Issue): Issue => ({
  number: primary.number,
  title: primary.title || fallback.title,
  ...(primary.body != null
    ? { body: primary.body }
    : fallback.body !== undefined
      ? { body: fallback.body }
      : primary.body !== undefined
        ? { body: primary.body }
        : {}),
  ...(primary.url
    ? { url: primary.url }
    : fallback.url
      ? { url: fallback.url }
      : {}),
  ...(primary.createdAt != null
    ? { createdAt: primary.createdAt }
    : fallback.createdAt !== undefined
      ? { createdAt: fallback.createdAt }
      : {}),
  ...(primary.closedAt != null
    ? { closedAt: primary.closedAt }
    : fallback.closedAt !== undefined
      ? { closedAt: fallback.closedAt }
      : {}),
  repository: primary.repository ?? fallback.repository,
  author: mergeReleaseAuthor(primary.author, fallback.author),
  labels:
    primary.labels && primary.labels.length > 0
      ? primary.labels
      : (fallback.labels ?? primary.labels),
})

const hasLocalPrAssociation = (
  commit: Commit,
  mergeCommitOids: ReadonlySet<string>,
) =>
  mergeCommitOids.has(commit.oid) ||
  Boolean(commit.associatedPullRequests?.some(Boolean))

const hasExplicitForgePrAssociation = (commit: Commit) =>
  commit.associationStatus === 'associated'

const hasUnresolvedForgePrAssociation = (commit: Commit) =>
  commit.associationStatus === 'unresolved'

const associationRank = { unresolved: 0, unassociated: 1, associated: 2 }

/** Selects the deduplicated release entries, omitting commits represented by PRs. */
export const selectChanges = (params: {
  commits: Commit[]
  pullRequests: PullRequest[]
  issues?: Issue[]
  repository?: Pick<Repository, 'owner' | 'name'>
  config: Pick<
    ParsedConfig,
    'include-commits' | 'use-linked-issues' | 'include-issues'
  >
  logger?: Logger
}) => {
  const defaultRepository = params.repository
    ? `${params.repository.owner}/${params.repository.name}`
    : undefined

  // Deduplicate PRs by PR number and repo
  const pullRequests = new Map<string, PullRequest>()
  for (const pullRequest of params.pullRequests) {
    const key = pullRequestKey(pullRequest)
    if (!pullRequests.has(key)) pullRequests.set(key, pullRequest)
  }

  const changes: Change[] = []
  const issueChanges = new Map<string, Extract<Change, { type: 'issue' }>>()
  if (params.config['use-linked-issues']) {
    for (const pullRequest of pullRequests.values()) {
      const linkedIssues = pullRequest.linkedIssues ?? []
      if (linkedIssues.length === 0) {
        changes.push({ type: 'pull-request', pullRequest })
        continue
      }
      const prKey = pullRequestKey(pullRequest)
      for (const issue of linkedIssues) {
        const key = issueKey(
          issue,
          pullRequest.baseRepository ?? defaultRepository,
        )
        const existing = issueChanges.get(key)
        if (existing) {
          existing.issue = mergeIssueMetadata(existing.issue, issue)
          if (
            !existing.pullRequests.some(
              (existingPr) => pullRequestKey(existingPr) === prKey,
            )
          ) {
            existing.pullRequests.push(pullRequest)
            existing.pullRequests.sort(comparePullRequestsByMergeOrder)
          }
          continue
        }
        const change = {
          type: 'issue' as const,
          issue,
          pullRequests: [pullRequest],
        }
        issueChanges.set(key, change)
        changes.push(change)
      }
    }
  } else {
    for (const pullRequest of pullRequests.values()) {
      changes.push({ type: 'pull-request', pullRequest })
    }
  }

  if (params.config['include-commits']) {
    const mergeCommitOids = new Set(
      [...pullRequests.values()].flatMap((pullRequest) =>
        pullRequest.mergeCommitOid ? [pullRequest.mergeCommitOid] : [],
      ),
    )

    // Duplicate adapter records can carry different association evidence. Prefer
    // the strongest evidence so an early unassociated record cannot render a PR
    // commit as an individual change.
    const commits = new Map<string, Commit>()
    for (const commit of params.commits) {
      const existing = commits.get(commit.oid)
      if (
        !existing ||
        associationRank[commit.associationStatus] >
          associationRank[existing.associationStatus] ||
        (!existing.associatedPullRequests?.some(Boolean) &&
          commit.associatedPullRequests?.some(Boolean))
      ) {
        commits.set(commit.oid, commit)
      }
    }

    let unresolvedCount = 0
    for (const commit of commits.values()) {
      if (hasUnresolvedForgePrAssociation(commit)) {
        unresolvedCount += 1
        continue
      }
      if (
        hasLocalPrAssociation(commit, mergeCommitOids) ||
        hasExplicitForgePrAssociation(commit)
      ) {
        continue
      }
      changes.push({ type: 'commit', commit })
    }
    if (unresolvedCount > 0) {
      params.logger?.warning(
        unresolvedCount === 1
          ? 'Skipped 1 commit because the forge could not determine its pull request association. It was omitted to prevent a potential duplicate release entry.'
          : `Skipped ${unresolvedCount} commits because the forge could not determine their pull request associations. They were omitted to prevent potential duplicate release entries.`,
      )
    }
  }

  if (params.config['include-issues']) {
    let fallbackRepository = defaultRepository
    if (!fallbackRepository) {
      const baseRepositories = new Set(
        [...pullRequests.values()]
          .map((pullRequest) => pullRequest.baseRepository?.toLowerCase())
          .filter((repository): repository is string => Boolean(repository)),
      )
      if (baseRepositories.size === 1) {
        fallbackRepository = [...baseRepositories][0]
      }
    }
    for (const issue of params.issues ?? []) {
      const key = issueKey(issue, fallbackRepository)
      const existing = issueChanges.get(key)
      if (existing) {
        existing.issue = mergeIssueMetadata(existing.issue, issue)
        continue
      }
      const change = {
        type: 'issue' as const,
        issue,
        pullRequests: [] as PullRequest[],
      }
      issueChanges.set(key, change)
      changes.push(change)
    }
  }

  return changes
}
