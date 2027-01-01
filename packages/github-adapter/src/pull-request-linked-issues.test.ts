import type {
  FindChangesRequest,
  Logger,
  Repository,
} from '@release-drafter/core'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { GitHubAdapter, type GitHubOctokit } from './index.ts'

afterEach(() => vi.restoreAllMocks())

const repository: Repository = {
  owner: 'release-drafter',
  name: 'release-drafter',
  serverUrl: 'https://github.com',
}

const mockOctokit = () =>
  ({
    request: vi.fn<GitHubOctokit['request']>(),
    paginate: Object.assign(vi.fn(), {
      iterator: vi.fn<GitHubOctokit['paginate']['iterator']>(),
    }),
    graphql: vi.fn<GitHubOctokit['graphql']>(),
  }) as unknown as GitHubOctokit

const findChangesRequest = (
  overrides: Partial<FindChangesRequest> = {},
): FindChangesRequest => ({
  repository,
  comparison: { baseRef: 'v1.0.0', headRef: 'main' },
  pullRequestFields: {
    body: false,
    url: false,
    baseRefName: false,
    headRefName: false,
  },
  pullRequestLimit: 20,
  historyLimit: 100,
  includeChangedFiles: false,
  includeNewContributors: false,
  ...overrides,
})

const graphPullRequest = (number: number, oid = `sha-${number}`) => ({
  number,
  title: `PR #${number}`,
  merged: true,
  mergedAt: '2026-01-05T00:00:00Z',
  baseRepository: {
    nameWithOwner: `${repository.owner}/${repository.name}`,
  },
  mergeCommit: { oid },
})

const setupComparison = (
  octokit: GitHubOctokit,
  pullRequests: ReturnType<typeof graphPullRequest>[],
) => {
  const commits = pullRequests.map((pr) => ({ sha: pr.mergeCommit.oid }))
  vi.mocked(octokit.paginate.iterator).mockReturnValue(
    (async function* () {
      yield { data: { commits } }
    })() as never,
  )
  vi.mocked(octokit.graphql)
    .mockResolvedValueOnce({
      repository: {
        object: {
          __typename: 'Commit',
          history: {
            pageInfo: { hasNextPage: false },
            nodes: pullRequests.map((pr) => ({
              oid: pr.mergeCommit.oid,
              associatedPullRequests: { nodes: [pr] },
            })),
          },
        },
      },
    })
    .mockResolvedValueOnce({
      repository: {
        pullRequests: { nodes: [], pageInfo: { hasNextPage: false } },
      },
    })
    .mockResolvedValueOnce({
      repository: {},
    })
}

describe('GitHubAdapter linked issues', () => {
  it('makes zero linked-issue queries and omits linkedIssues when disabled', async () => {
    const octokit = mockOctokit()
    setupComparison(octokit, [graphPullRequest(1)])

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest({ includeLinkedIssues: false }))

    expect(octokit.graphql).toHaveBeenCalledTimes(3)
    for (const [query] of vi.mocked(octokit.graphql).mock.calls) {
      expect(String(query)).not.toContain('closingIssuesReferences')
    }
    expect(result.pullRequests).toHaveLength(1)
    expect(result.pullRequests[0]).not.toHaveProperty('linkedIssues')
  })

  it('batches linked issue queries under the GraphQL node budget and normalizes same-repo and cross-repo issues', async () => {
    const octokit = mockOctokit()
    const prs = Array.from({ length: 21 }, (_, index) =>
      graphPullRequest(index + 1),
    )
    setupComparison(octokit, prs)

    vi.mocked(octokit.graphql)
      .mockResolvedValueOnce({
        repository: Object.fromEntries(
          Array.from({ length: 20 }, (_, index) => [
            `pr${index}`,
            {
              closingIssuesReferences: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes:
                  index === 0
                    ? [
                        {
                          number: 100,
                          title: 'Same-repo bug',
                          url: 'https://github.com/release-drafter/release-drafter/issues/100',
                          body: 'Body text',
                          createdAt: '2026-01-01T00:00:00Z',
                          closedAt: '2026-01-05T00:00:00Z',
                          repository: {
                            nameWithOwner: 'release-drafter/release-drafter',
                          },
                          author: {
                            __typename: 'User',
                            login: 'reporter',
                            url: 'https://github.com/reporter',
                          },
                          labels: { nodes: [{ name: 'bug' }] },
                        },
                      ]
                    : [],
              },
            },
          ]),
        ),
      })
      .mockResolvedValueOnce({
        repository: {
          pr0: {
            closingIssuesReferences: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  number: 200,
                  title: 'Cross-repo issue',
                  url: 'https://github.com/other-org/tracker/issues/200',
                  body: 'Cross body',
                  createdAt: '2026-01-02T00:00:00Z',
                  closedAt: '2026-01-05T00:00:00Z',
                  repository: { nameWithOwner: 'other-org/tracker' },
                  author: {
                    __typename: 'User',
                    login: 'external',
                    url: 'https://github.com/external',
                  },
                  labels: { nodes: [{ name: 'enhancement' }] },
                },
              ],
            },
          },
        },
      })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(
      findChangesRequest({
        includeLinkedIssues: true,
        issueFields: { body: true },
      }),
    )

    // 3 calls for comparison + recent PRs + stack probe, plus 2 batched linked-issues calls (20 + 1)
    expect(octokit.graphql).toHaveBeenCalledTimes(5)
    const [firstBatchQuery, firstBatchVars] =
      vi.mocked(octokit.graphql).mock.calls[3] ?? []
    expect(String(firstBatchQuery)).toContain('findPullRequestsLinkedIssues')
    expect(firstBatchVars).toMatchObject({
      owner: repository.owner,
      name: repository.name,
      withIssueBody: true,
      number0: 1,
      number19: 20,
    })
    const [, secondBatchVars] = vi.mocked(octokit.graphql).mock.calls[4] ?? []
    expect(secondBatchVars).toMatchObject({ number0: 21, withIssueBody: true })

    expect(result.pullRequests[0]?.linkedIssues).toEqual([
      {
        number: 100,
        title: 'Same-repo bug',
        body: 'Body text',
        url: 'https://github.com/release-drafter/release-drafter/issues/100',
        createdAt: '2026-01-01T00:00:00Z',
        closedAt: '2026-01-05T00:00:00Z',
        repository: 'release-drafter/release-drafter',
        author: {
          login: 'reporter',
          url: 'https://github.com/reporter',
          type: 'User',
        },
        labels: ['bug'],
      },
    ])
    expect(result.pullRequests[1]?.linkedIssues).toEqual([])
    expect(result.pullRequests[20]?.linkedIssues).toEqual([
      expect.objectContaining({
        number: 200,
        title: 'Cross-repo issue',
        repository: 'other-org/tracker',
        labels: ['enhancement'],
      }),
    ])
  })

  it('follows cursor pagination when a PR has multiple pages of closing issues', async () => {
    const octokit = mockOctokit()
    setupComparison(octokit, [graphPullRequest(7)])

    vi.mocked(octokit.graphql)
      .mockResolvedValueOnce({
        repository: {
          pr0: {
            closingIssuesReferences: {
              pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
              nodes: [
                {
                  number: 1,
                  title: 'First page issue',
                  repository: {
                    nameWithOwner: 'release-drafter/release-drafter',
                  },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          pullRequest: {
            closingIssuesReferences: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  number: 2,
                  title: 'Second page issue',
                  repository: {
                    nameWithOwner: 'release-drafter/release-drafter',
                  },
                },
              ],
            },
          },
        },
      })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(
      findChangesRequest({
        includeLinkedIssues: true,
        issueFields: { body: false },
      }),
    )

    expect(octokit.graphql).toHaveBeenCalledTimes(5)
    expect(vi.mocked(octokit.graphql).mock.calls[4]?.[1]).toEqual({
      owner: repository.owner,
      name: repository.name,
      number: 7,
      cursor: 'cursor-1',
      withIssueBody: false,
    })
    expect(
      result.pullRequests[0]?.linkedIssues?.map((issue) => issue.number),
    ).toEqual([1, 2])
  })

  it('gracefully skips inaccessible cross-repo issues returned as null or partial GraphQL FORBIDDEN/NOT_FOUND errors', async () => {
    const octokit = mockOctokit()
    const warning = vi.fn<Logger['warning']>()
    setupComparison(octokit, [graphPullRequest(9)])

    vi.mocked(octokit.graphql)
      .mockRejectedValueOnce({
        errors: [
          {
            type: 'FORBIDDEN',
            path: ['repository', 'pr0', 'closingIssuesReferences', 'nodes', 0],
            message: 'Resource not accessible by integration',
          },
        ],
        data: {
          repository: {
            pr0: {
              closingIssuesReferences: {
                pageInfo: { hasNextPage: true, endCursor: 'cursor-next' },
                nodes: [
                  null,
                  {
                    number: 55,
                    title: 'Accessible issue',
                    repository: {
                      nameWithOwner: 'release-drafter/release-drafter',
                    },
                  },
                ],
              },
            },
          },
        },
      })
      .mockRejectedValueOnce({
        errors: [
          {
            type: 'NOT_FOUND',
            path: [
              'repository',
              'pullRequest',
              'closingIssuesReferences',
              'nodes',
              0,
            ],
            message: 'Could not resolve to a node',
          },
        ],
        data: {
          repository: {
            pullRequest: {
              closingIssuesReferences: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  null,
                  {
                    number: 56,
                    title: 'Second accessible issue',
                    repository: {
                      nameWithOwner: 'release-drafter/release-drafter',
                    },
                  },
                ],
              },
            },
          },
        },
      })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
      logger: { debug() {}, info() {}, warning, error() {} },
    }).findChanges(findChangesRequest({ includeLinkedIssues: true }))

    expect(
      result.pullRequests[0]?.linkedIssues?.map((issue) => issue.number),
    ).toEqual([55, 56])
    expect(warning).toHaveBeenCalledTimes(2)
    expect(warning).toHaveBeenCalledWith(
      'Skipped 1 inaccessible or incomplete linked issue for pull request #9.',
    )
  })

  it('does not silently swallow FORBIDDEN errors on nullable subfields of surviving issue nodes', async () => {
    const octokit = mockOctokit()
    setupComparison(octokit, [graphPullRequest(11)])

    vi.mocked(octokit.graphql).mockRejectedValueOnce({
      errors: [
        {
          type: 'FORBIDDEN',
          path: [
            'repository',
            'pr0',
            'closingIssuesReferences',
            'nodes',
            0,
            'labels',
          ],
          message: 'Resource not accessible by integration',
        },
      ],
      data: {
        repository: {
          pr0: {
            closingIssuesReferences: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  number: 60,
                  title: 'Surviving issue with missing labels',
                  repository: {
                    nameWithOwner: 'release-drafter/release-drafter',
                  },
                  labels: null,
                },
              ],
            },
          },
        },
      },
    })

    await expect(
      new GitHubAdapter({ token: 'token', octokit }).findChanges(
        findChangesRequest({ includeLinkedIssues: true }),
      ),
    ).rejects.toThrow('Failed to list linked issues for pull request #11.')
  })

  it('rethrows non-recoverable GraphQL errors with the affected pull request number', async () => {
    const octokit = mockOctokit()
    setupComparison(octokit, [graphPullRequest(12), graphPullRequest(13)])

    vi.mocked(octokit.graphql).mockRejectedValueOnce({
      errors: [
        {
          type: 'INTERNAL',
          path: ['repository', 'pr1', 'closingIssuesReferences'],
          message: 'Internal error',
        },
      ],
      data: { repository: { pr0: null, pr1: null } },
    })

    await expect(
      new GitHubAdapter({ token: 'token', octokit }).findChanges(
        findChangesRequest({ includeLinkedIssues: true }),
      ),
    ).rejects.toThrow('Failed to list linked issues for pull request #13.')
  })

  it('throws when the closing issues connection or pagination endCursor is missing', async () => {
    const octokitMissingConnection = mockOctokit()
    setupComparison(octokitMissingConnection, [graphPullRequest(14)])
    vi.mocked(octokitMissingConnection.graphql).mockResolvedValueOnce({
      repository: { pr0: { closingIssuesReferences: null } },
    })

    await expect(
      new GitHubAdapter({
        token: 'token',
        octokit: octokitMissingConnection,
      }).findChanges(findChangesRequest({ includeLinkedIssues: true })),
    ).rejects.toThrow('Failed to list linked issues for pull request #14.')

    const octokitMissingCursor = mockOctokit()
    setupComparison(octokitMissingCursor, [graphPullRequest(15)])
    vi.mocked(octokitMissingCursor.graphql).mockResolvedValueOnce({
      repository: {
        pr0: {
          closingIssuesReferences: {
            pageInfo: { hasNextPage: true, endCursor: null },
            nodes: [],
          },
        },
      },
    })

    await expect(
      new GitHubAdapter({
        token: 'token',
        octokit: octokitMissingCursor,
      }).findChanges(findChangesRequest({ includeLinkedIssues: true })),
    ).rejects.toThrow('Failed to list linked issues for pull request #15.')
  })

  it('defaults withIssueBody to true when issueFields is omitted', async () => {
    const octokit = mockOctokit()
    setupComparison(octokit, [graphPullRequest(16)])
    vi.mocked(octokit.graphql).mockResolvedValueOnce({
      repository: {
        pr0: {
          closingIssuesReferences: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [],
          },
        },
      },
    })

    await new GitHubAdapter({ token: 'token', octokit }).findChanges(
      findChangesRequest({ includeLinkedIssues: true }),
    )

    expect(vi.mocked(octokit.graphql).mock.calls[3]?.[1]).toMatchObject({
      withIssueBody: true,
    })
  })
})
