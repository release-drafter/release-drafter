import {
  type ChangeSet,
  type FindChangesRequest,
  formatErrorMessage,
  type Logger,
  type Repository,
} from '@release-drafter/core'
import { mapConcurrent } from '@release-drafter/core/adapter'
import type { GraphPullRequest } from './types/github.ts'
import { chunkItems } from './utils/graphql.ts'
import type { GitHubOctokit } from './utils/octokit.ts'

const CONTRIBUTOR_SEARCH_BATCH_SIZE = 20

const searchPreviousContributions = async (params: {
  graphql: GitHubOctokit['graphql']
  repository: Repository
  entries: ReadonlyArray<readonly [login: string, cutoff: string]>
  concurrency: number
}): Promise<boolean[]> => {
  const { graphql, repository, entries, concurrency } = params
  const chunks = chunkItems(entries, CONTRIBUTOR_SEARCH_BATCH_SIZE)
  const results = await mapConcurrent(chunks, concurrency, async (chunk) => {
    const variables = Object.fromEntries(
      chunk.map(([login, cutoff], index) => [
        `query${index}`,
        `repo:${repository.owner}/${repository.name} is:pr is:merged author:${login} merged:<${cutoff}`,
      ]),
    )
    const data = await graphql<Record<string, { issueCount?: number }>>(
      `query findPreviousContributions(${chunk.map((_, index) => `$query${index}: String!`).join(', ')}) {
          ${chunk.map((_, index) => `author${index}: search(query: $query${index}, type: ISSUE, first: 1) { issueCount }`).join('\n')}
        }`,
      variables,
    )
    return chunk.map((_, index) => data[`author${index}`]?.issueCount === 0)
  })
  return results.flat()
}

/**
 * Checks PR authors and (when commits are enabled) proven direct commit authors
 * in a single deduplicated GraphQL search pass. Prior merged PRs and commits
 * reachable from the base disqualify candidates; limits and failed checks omit
 * them.
 */
export const findGitHubNewContributors = async (params: {
  graphql: GitHubOctokit['graphql']
  octokit: GitHubOctokit
  logger: Logger
  concurrency: number
  request: FindChangesRequest
  pullRequests: GraphPullRequest[]
  commits: ChangeSet['commits']
}): Promise<{
  newContributorLogins: Set<string>
  newCommitContributors: NonNullable<ChangeSet['newCommitContributors']>
}> => {
  const {
    graphql,
    octokit,
    logger,
    concurrency,
    request,
    pullRequests,
    commits,
  } = params
  const firstMergedAtByLogin = new Map<string, string>()
  for (const pullRequest of pullRequests) {
    if (pullRequest.author?.__typename !== 'User' || !pullRequest.mergedAt)
      continue
    const previous = firstMergedAtByLogin.get(pullRequest.author.login)
    if (!previous || pullRequest.mergedAt < previous)
      firstMergedAtByLogin.set(pullRequest.author.login, pullRequest.mergedAt)
  }

  const earliestCommitByLogin = new Map<string, string>()
  if (request.includeCommits) {
    for (const commit of commits) {
      if (
        commit.associationStatus !== 'unassociated' ||
        !commit.author?.login ||
        !commit.committedAt
      ) {
        continue
      }
      const previous = earliestCommitByLogin.get(commit.author.login)
      if (!previous || commit.committedAt < previous) {
        earliestCommitByLogin.set(commit.author.login, commit.committedAt)
      }
    }
  }

  const searchEntries: Array<readonly [login: string, cutoff: string]> = []
  const prSearchIndex = new Map<string, number>()
  for (const [login, mergedAt] of firstMergedAtByLogin) {
    prSearchIndex.set(login, searchEntries.length)
    searchEntries.push([login, mergedAt])
  }
  const commitSearchIndex = new Map<string, number>()
  for (const [login, committedAt] of earliestCommitByLogin) {
    const firstMergedAt = firstMergedAtByLogin.get(login)
    if (firstMergedAt && firstMergedAt < committedAt) continue
    if (firstMergedAt === committedAt) {
      commitSearchIndex.set(login, prSearchIndex.get(login) as number)
      continue
    }
    commitSearchIndex.set(login, searchEntries.length)
    searchEntries.push([login, committedAt])
  }

  const hasZeroPrior = await searchPreviousContributions({
    graphql,
    repository: request.repository,
    entries: searchEntries,
    concurrency,
  })

  const newContributorLogins = new Set(
    [...prSearchIndex].flatMap(([login, index]) =>
      hasZeroPrior[index] ? [login] : [],
    ),
  )

  if (!request.includeCommits || commitSearchIndex.size === 0) {
    return { newContributorLogins, newCommitContributors: [] }
  }

  const noPriorPullRequest = [...commitSearchIndex].flatMap(([login, index]) =>
    hasZeroPrior[index] ? [login] : [],
  )

  const candidates = noPriorPullRequest.slice(0, request.historyLimit)
  if (noPriorPullRequest.length > candidates.length) {
    logger.warning(
      `Skipped new-contributor checks for ${noPriorPullRequest.length - candidates.length} direct commit authors beyond the history-limit of ${request.historyLimit}.`,
    )
  }
  const results = await mapConcurrent(
    candidates,
    concurrency,
    async (login) => {
      try {
        const response = await octokit.request(
          'GET /repos/{owner}/{repo}/commits',
          {
            owner: request.repository.owner,
            repo: request.repository.name,
            sha: request.comparison.baseRef,
            author: login,
            per_page: 1,
          },
        )
        return response.data.length === 0 ? { login } : undefined
      } catch (error) {
        logger.warning(
          `Could not determine whether ${login} is a new commit contributor. The contributor will not be labeled new. ${formatErrorMessage(error)}`,
        )
        return undefined
      }
    },
  )
  return {
    newContributorLogins,
    newCommitContributors: results.filter((author) => author !== undefined),
  }
}
