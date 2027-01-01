import { readFileSync } from 'node:fs'
import path from 'node:path'
import nock from 'nock'

/**
 * Available files in fixtures/graphql
 */
type Payload = 'graphql-comparison-merge-commit' | 'graphql-comparison-no-prs'

const getGqlPayload = (payload: Payload) =>
  JSON.parse(
    readFileSync(
      path.join(
        path.dirname(import.meta.filename),
        '../fixtures/graphql',
        `${payload}.json`,
      ),
      { encoding: 'utf8' },
    ),
  )

const commitOid = (commit: { id?: string; oid?: string }) => {
  if (commit.oid) return commit.oid
  const decodedId = Buffer.from(commit.id || '', 'base64').toString('utf8')
  return decodedId.slice(decodedId.lastIndexOf(':') + 1)
}

export const mockGraphqlQuery = (params: {
  payload: Payload
  includeRecentPullRequests?: boolean
}) => {
  let scope = nock('https://api.github.com')
  const comparisonPayload = getGqlPayload(params.payload)
  const history = comparisonPayload.data.repository.ref.compare.commits
  const commits = history.nodes
    .filter(Boolean)
    .map((commit: { id?: string; oid?: string }) => ({
      ...commit,
      oid: commitOid(commit),
    }))

  scope = scope
    .get(/\/repos\/[^/]+\/[^/]+\/compare\//)
    .query(true)
    .reply(200, {
      commits: commits.map((commit: { oid: string }) => ({ sha: commit.oid })),
    })

  if (commits.length === 0) return scope

  const discoveredMergedPrNumbers = new Set<number>()
  for (const commit of history.nodes.filter(Boolean)) {
    for (const pr of commit.associatedPullRequests?.nodes ?? []) {
      if (pr?.merged && typeof pr.number === 'number') {
        discoveredMergedPrNumbers.add(pr.number)
      }
    }
  }

  scope = scope
    .post('/graphql', (body) =>
      body?.query?.includes('query hydrateComparisonCommits'),
    )
    .reply(200, {
      data: {
        repository: {
          object: {
            __typename: 'Commit',
            history: {
              ...history,
              nodes: history.nodes.filter(Boolean).map(
                (commit: {
                  id?: string
                  oid?: string
                  associatedPullRequests?: {
                    nodes?: unknown[] | null
                  } | null
                }) => ({
                  ...commit,
                  oid: commitOid(commit),
                  associatedPullRequests: commit.associatedPullRequests
                    ? {
                        ...commit.associatedPullRequests,
                        totalCount:
                          commit.associatedPullRequests.nodes?.filter(Boolean)
                            .length ?? 0,
                      }
                    : commit.associatedPullRequests,
                }),
              ),
            },
          },
        },
      },
    })

  if (params.includeRecentPullRequests !== false) {
    scope = scope
      .post('/graphql', (body) =>
        body?.query?.includes('query findRecentMergedPullRequests'),
      )
      .reply(200, {
        data: {
          repository: {
            pullRequests: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [],
            },
          },
        },
      })
  }

  if (discoveredMergedPrNumbers.size > 0) {
    const stackProbeBatches = Math.ceil(discoveredMergedPrNumbers.size / 100)
    scope = scope
      .post('/graphql', (body) =>
        body?.query?.includes('query probePullRequestStacks'),
      )
      .times(stackProbeBatches)
      .reply(200, { data: { repository: {} } })
  }

  return scope
}
