import type { Repository } from '@release-drafter/core'
import { FindPullRequestChangedFilesDocument } from './types/github.graphql.generated.ts'
import type { GitHubOctokit } from './utils/octokit.ts'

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
          files?: {
            pageInfo: {
              hasNextPage: boolean
              endCursor?: string | null
            }
            nodes?: Array<{ path?: string | null } | null> | null
          } | null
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
