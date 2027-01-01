import type { Repository } from '@release-drafter/core'
import {
  findErroredPullRequestNumbers,
  loadPullRequestConnection,
  wrapPullRequestResourceError,
} from './pull-request-connection.ts'
import { FindPullRequestChangedFilesDocument } from './types/github.graphql.generated.ts'
import type { GraphPullRequest } from './types/github.ts'
import { buildBatchedPullRequestQuery } from './utils/graphql.ts'
import type { GitHubOctokit } from './utils/octokit.ts'

const CHANGED_FILES_BATCH_SIZE = 20

type PullRequestFilesConnection = {
  pageInfo: { hasNextPage: boolean; endCursor?: string | null }
  nodes?: Array<{ path?: string | null } | null> | null
}

/** Lists changed file paths for a pull request using paginated GraphQL. */
export const findGitHubPullRequestChangedFiles = async (
  graphql: GitHubOctokit['graphql'],
  params: {
    repository: Repository
    number: number
    initialCursor?: string | null
  },
): Promise<string[]> => {
  const paths: string[] = []
  let cursor: string | null = params.initialCursor ?? null
  let shouldContinue = true
  while (shouldContinue) {
    const data: {
      repository?: {
        pullRequest?: {
          files?: PullRequestFilesConnection | null
        } | null
      } | null
    } = await graphql(FindPullRequestChangedFilesDocument.toString(), {
      name: params.repository.name,
      owner: params.repository.owner,
      number: params.number,
      cursor,
    })
    const files = data.repository?.pullRequest?.files
    if (!files) {
      throw new Error('Query returned no pull request file connection')
    }
    paths.push(
      ...(files.nodes ?? []).flatMap((file) => (file?.path ? [file.path] : [])),
    )
    if (files.pageInfo.hasNextPage && !files.pageInfo.endCursor) {
      throw new Error(
        'Query returned no end cursor for the next pull request file page',
      )
    }
    cursor = files.pageInfo.endCursor ?? null
    shouldContinue = files.pageInfo.hasNextPage && Boolean(cursor)
  }
  return paths
}

const fetchChangedFilesBatch = async (
  graphql: GitHubOctokit['graphql'],
  repository: Repository,
  numbers: readonly number[],
): Promise<Array<{ number: number; items: string[]; nextCursor?: string }>> => {
  const { query, variables } = buildBatchedPullRequestQuery({
    operationName: 'findPullRequestsChangedFiles',
    repository,
    numbers,
    selection:
      'files(first: 100) { pageInfo { hasNextPage endCursor } nodes { path } }',
  })
  let data:
    | {
        repository?: Record<
          string,
          { files?: PullRequestFilesConnection | null } | null
        > | null
      }
    | null
    | undefined
  try {
    data = await graphql(query, variables)
  } catch (error) {
    const failedNumbers = findErroredPullRequestNumbers(error, numbers)
    throw wrapPullRequestResourceError(
      'changed files',
      failedNumbers.length > 0 ? failedNumbers : numbers,
      error,
    )
  }
  return numbers.map((number, index) => {
    const files = data?.repository?.[`pr${index}`]?.files
    if (!files) {
      throw wrapPullRequestResourceError(
        'changed files',
        [number],
        new Error('Query returned no pull request file connection'),
      )
    }
    const items = (files.nodes ?? []).flatMap((file) =>
      file?.path ? [file.path] : [],
    )
    if (files.pageInfo.hasNextPage) {
      if (!files.pageInfo.endCursor) {
        throw wrapPullRequestResourceError(
          'changed files',
          [number],
          new Error(
            'Query returned no end cursor for the next pull request file page',
          ),
        )
      }
      return { number, items, nextCursor: files.pageInfo.endCursor }
    }
    return { number, items }
  })
}

export const loadGitHubChangedFiles = (params: {
  graphql: GitHubOctokit['graphql']
  repository: Repository
  pullRequests: readonly GraphPullRequest[]
  concurrency: number
}): Promise<Map<number, string[]>> =>
  loadPullRequestConnection({
    pullRequests: params.pullRequests,
    batchSize: CHANGED_FILES_BATCH_SIZE,
    concurrency: params.concurrency,
    resource: 'changed files',
    fetchFirstPageBatch: (chunk) =>
      fetchChangedFilesBatch(params.graphql, params.repository, chunk),
    fetchRemainingPages: (number, nextCursor) =>
      findGitHubPullRequestChangedFiles(params.graphql, {
        repository: params.repository,
        number,
        initialCursor: nextCursor,
      }),
  })
