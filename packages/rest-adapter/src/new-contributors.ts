import {
  type Commit,
  commitAuthorKey,
  type FindChangesRequest,
  formatErrorMessage,
  type Repository,
} from '@release-drafter/core'
import { mapConcurrent } from '@release-drafter/core/adapter'
import { type RestClient, repoPath } from './client.ts'
import { normalizeCommit, pullRequestKey } from './normalize.ts'
import type { PullRequestEntry, RestCommit, RestPullRequest } from './types.ts'

const hasPriorMergedPullRequest = async (
  client: RestClient,
  params: {
    repository: Repository
    login: string
    isPriorMerged: (pullRequest: RestPullRequest | null) => boolean
  },
): Promise<boolean> => {
  let foundPrior = false
  await client.paginate<RestPullRequest | null>({
    repository: params.repository,
    path: `${repoPath(params.repository)}/pulls`,
    query: {
      poster: params.login,
      state: 'closed',
      sort: 'oldest',
    },
    shouldStop: (pageItems) => {
      if (pageItems.some(params.isPriorMerged)) {
        foundPrior = true
        return true
      }
      return false
    },
  })
  return foundPrior
}

export const findRestNewCommitContributors = async (
  client: RestClient,
  params: FindChangesRequest,
  commits: Commit[],
) => {
  const candidates = new Map<
    string,
    { author: NonNullable<Commit['author']>; committedAt?: string }
  >()
  for (const commit of commits) {
    if (commit.associationStatus !== 'unassociated' || !commit.author) continue
    const key = commitAuthorKey(commit.author)
    if (!key) continue
    const previous = candidates.get(key)
    if (
      !previous ||
      (commit.committedAt ?? '') < (previous.committedAt ?? '')
    ) {
      candidates.set(key, {
        author: commit.author,
        committedAt: commit.committedAt,
      })
    }
  }
  if (candidates.size === 0) return []

  try {
    const remaining = new Set(candidates.keys())
    await client.paginate<RestCommit>({
      repository: params.repository,
      path: `${repoPath(params.repository)}/commits`,
      query: {
        sha: params.comparison.baseRef,
        stat: false,
        verification: false,
        files: false,
      },
      shouldStop: (pageItems) => {
        for (const commit of pageItems) {
          try {
            const key = commitAuthorKey(normalizeCommit(commit).author)
            if (key) remaining.delete(key)
          } catch {
            // Ignore malformed historical commits when checking prior authorship.
          }
        }
        return remaining.size === 0
      },
    })
    if (remaining.size === 0) return []
    const commitFirst = [...candidates].filter(([key]) => remaining.has(key))
    const verified = await mapConcurrent(
      commitFirst,
      client.limits.concurrency,
      async ([key, candidate]) => {
        const login = candidate.author.login
        if (!login) return key
        const priorMerged = await hasPriorMergedPullRequest(client, {
          repository: params.repository,
          login,
          isPriorMerged: (pullRequest) =>
            Boolean(
              pullRequest?.merged_at &&
              pullRequest.merged_at < (candidate.committedAt ?? ''),
            ),
        })
        return priorMerged ? '' : key
      },
    )
    return verified.flatMap((key) => {
      const author = candidates.get(key)?.author
      return key && author ? [author] : []
    })
  } catch (error) {
    client.logger.warning(
      `Could not prove whether direct commit authors are new contributors within the bounded commit history. They will not be labeled new. ${formatErrorMessage(error)}`,
    )
    return []
  }
}

export const findRestNewContributors = async (
  client: RestClient,
  params: FindChangesRequest,
  entries: PullRequestEntry[],
) => {
  const earliestByLogin = new Map<string, PullRequestEntry>()
  for (const entry of entries) {
    const login = entry.normalized.author?.login
    if (!login || !entry.normalized.mergedAt) continue
    const previous = earliestByLogin.get(login)
    if (
      !previous ||
      (entry.normalized.mergedAt ?? '') < (previous.normalized.mergedAt ?? '')
    ) {
      earliestByLogin.set(login, entry)
    }
  }
  const currentKeys = new Set(entries.map((entry) => entry.key))
  const results = await mapConcurrent(
    [...earliestByLogin],
    client.limits.concurrency,
    async ([login, earliest]) => {
      try {
        const priorMerged = await hasPriorMergedPullRequest(client, {
          repository: params.repository,
          login,
          isPriorMerged: (pullRequest) => {
            if (!pullRequest?.merged_at || !pullRequest.number) return false
            return (
              pullRequest.merged_at < (earliest.normalized.mergedAt ?? '') &&
              !currentKeys.has(
                pullRequestKey(params.repository, pullRequest.number),
              )
            )
          },
        })
        return priorMerged ? undefined : login
      } catch (error) {
        client.logger.warning(
          `Could not prove whether ${login} is a new contributor within the bounded pull-request history. The contributor will not be labeled new. ${formatErrorMessage(error)}`,
        )
        return undefined
      }
    },
  )
  return new Set(results.flatMap((login) => (login ? [login] : [])))
}
