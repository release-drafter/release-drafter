import type {
  FindChangesRequest,
  Logger,
  Repository,
} from '@release-drafter/core'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vite-plus/test'
import { GitHubAdapter, type GitHubOctokit } from './index.ts'
import { isUnsupportedStackSchemaError } from './pull-request-stacks.ts'
import { timers } from './utils/sleep.ts'

let sleep: MockInstance<(milliseconds: number) => Promise<void>>

afterEach(() => vi.restoreAllMocks())
beforeEach(() => {
  sleep = vi.spyOn(timers, 'sleep').mockResolvedValue(undefined)
})

const repository: Repository = {
  owner: 'release-drafter',
  name: 'release-drafter',
  serverUrl: 'https://github.com',
}

const repoName = `${repository.owner}/${repository.name}`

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
  comparison: { baseRef: 'v1.0.0', headRef: 'refs/tags/v1.1.0' },
  pullRequestFields: {
    body: true,
    url: true,
    baseRefName: true,
    headRefName: true,
  },
  pullRequestLimit: 20,
  historyLimit: 100,
  includeChangedFiles: false,
  includeNewContributors: false,
  ...overrides,
})

const makePullRequest = (
  number: number,
  overrides: Record<string, unknown> = {},
) => ({
  number,
  title: `PR #${number}`,
  body: `Body for #${number}`,
  url: `https://github.com/${repoName}/pull/${number}`,
  merged: true,
  mergedAt: `2026-01-01T00:0${number % 10}:00Z`,
  baseRefName: number === 10 ? 'main' : `stack-${number - 1}`,
  headRefName: `stack-${number}`,
  baseRepository: { nameWithOwner: repoName },
  isCrossRepository: false,
  author: {
    __typename: 'User',
    login: `author${number}`,
    url: `https://github.com/author${number}`,
  },
  labels: { nodes: [{ name: `label-${number}` }] },
  ...overrides,
})

describe('GitHubAdapter stacked pull requests', () => {
  it('discovers all merged PRs in a 3-PR stack merged as a single commit, including changed files and new contributors', async () => {
    const octokit = mockOctokit()
    const mergeOid = 'stack-merge-oid'
    const prA = makePullRequest(10)
    const prB = makePullRequest(11, { mergeCommit: { oid: mergeOid } })
    const prC = makePullRequest(12, { mergeCommit: { oid: mergeOid } })
    const prAWithMergeCommit = { ...prA, mergeCommit: { oid: mergeOid } }

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [
              { sha: 'commit-a' },
              { sha: 'commit-b' },
              { sha: 'commit-c' },
              { sha: mergeOid },
            ],
          },
        }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_a',
                    oid: 'commit-a',
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                  {
                    id: 'C_b',
                    oid: 'commit-b',
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                  {
                    id: 'C_c',
                    oid: 'commit-c',
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                  {
                    id: 'C_merge',
                    oid: mergeOid,
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return { repository: { pullRequests: { nodes: [] } } }
      }
      if (query.includes('query probePullRequestStacks')) {
        return {
          repository: {
            pr0: { stack: { id: 'ST_1' } },
          },
        }
      }
      if (query.includes('query findPullRequestStack(')) {
        return {
          repository: {
            pullRequest: {
              stack: {
                id: 'ST_1',
                entries: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  // Returned out of position order to verify deterministic sorting.
                  nodes: [
                    { position: 3, pullRequest: prC },
                    { position: 1, pullRequest: prAWithMergeCommit },
                    { position: 2, pullRequest: prB },
                  ],
                },
              },
            },
          },
        }
      }
      if (query.includes('query findPullRequestsChangedFiles')) {
        return {
          repository: {
            pr0: {
              files: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [{ path: 'src/a.ts' }],
              },
            },
            pr1: {
              files: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [{ path: 'src/b.ts' }],
              },
            },
            pr2: {
              files: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [{ path: 'src/c.ts' }],
              },
            },
          },
        }
      }
      if (query.includes('query findPreviousContributions')) {
        return {
          author0: { issueCount: 0 },
          author1: { issueCount: 1 },
          author2: { issueCount: 0 },
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(
      findChangesRequest({
        includeChangedFiles: true,
        includeNewContributors: true,
      }),
    )

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10, 11, 12])
    expect(result.pullRequests).toEqual([
      expect.objectContaining({
        number: 10,
        title: 'PR #10',
        labels: ['label-10'],
        mergeCommitOid: mergeOid,
        changedFiles: ['src/a.ts'],
      }),
      expect.objectContaining({
        number: 11,
        title: 'PR #11',
        labels: ['label-11'],
        mergeCommitOid: mergeOid,
        changedFiles: ['src/b.ts'],
      }),
      expect.objectContaining({
        number: 12,
        title: 'PR #12',
        labels: ['label-12'],
        mergeCommitOid: mergeOid,
        changedFiles: ['src/c.ts'],
      }),
    ])
    expect(result.newContributorLogins).toEqual(
      new Set(['author10', 'author12']),
    )
    expect(
      result.commits
        .find((commit) => commit.oid === mergeOid)
        ?.associatedPullRequests?.map((pr) => pr?.number),
    ).toEqual([10, 11, 12])

    // Verify Stage 1 probe is lightweight (no optional PR variables or fragments).
    const probeCall = vi
      .mocked(octokit.graphql)
      .mock.calls.find(([query]) =>
        String(query).includes('query probePullRequestStacks'),
      )
    expect(probeCall?.[0]).not.toContain('AdapterPullRequestFields')
    expect(probeCall?.[1]).toEqual({
      owner: repository.owner,
      name: repository.name,
      number0: 10,
    })

    expect(octokit.graphql).toHaveBeenCalledWith(
      expect.stringContaining('query findPullRequestStack('),
      expect.objectContaining({
        owner: repository.owner,
        name: repository.name,
        number: 10,
        cursor: null,
        withPullRequestBody: true,
        withPullRequestURL: true,
        withBaseRefName: true,
        withHeadRefName: true,
      }),
    )
  })

  it('probes up to 100 PRs per lightweight batch and hydrates each unique stack ID only once across multiple stacks', async () => {
    const octokit = mockOctokit()
    const mergeOid1 = 'stack-1-merge-oid'
    const mergeOid2 = 'stack-2-merge-oid'
    const pr1 = makePullRequest(1, { mergeCommit: { oid: mergeOid1 } })
    const pr2 = makePullRequest(2, { mergeCommit: { oid: mergeOid1 } })
    const pr3 = makePullRequest(3, { mergeCommit: { oid: mergeOid1 } })
    const pr4 = makePullRequest(4, { mergeCommit: { oid: mergeOid2 } })
    const pr5 = makePullRequest(5, { mergeCommit: { oid: mergeOid2 } })
    const ordinaryPrs = Array.from({ length: 25 }, (_, index) =>
      makePullRequest(100 + index),
    )

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [
              { sha: mergeOid1 },
              { sha: mergeOid2 },
              { sha: 'ordinary-oid' },
            ],
          },
        }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(
      async (query: string, variables?: Record<string, unknown>) => {
        if (query.includes('hydrateComparisonCommits')) {
          return {
            repository: {
              object: {
                __typename: 'Commit',
                history: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    {
                      id: 'C_1',
                      oid: mergeOid1,
                      associatedPullRequests: { totalCount: 1, nodes: [pr1] },
                    },
                    {
                      id: 'C_2',
                      oid: mergeOid2,
                      associatedPullRequests: { totalCount: 1, nodes: [pr4] },
                    },
                    {
                      id: 'C_ord',
                      oid: 'ordinary-oid',
                      associatedPullRequests: {
                        totalCount: ordinaryPrs.length,
                        nodes: ordinaryPrs,
                      },
                    },
                  ],
                },
              },
            },
          }
        }
        if (query.includes('findRecentMergedPullRequests')) {
          return {
            repository: {
              pullRequests: { nodes: [pr3, pr2, pr5] },
            },
          }
        }
        if (query.includes('query probePullRequestStacks')) {
          const repoData: Record<string, { stack: { id: string } | null }> = {}
          for (const [key, value] of Object.entries(variables ?? {})) {
            const match = /^number(\d+)$/.exec(key)
            if (!match) continue
            const prNumber = Number(value)
            if (prNumber >= 1 && prNumber <= 3) {
              repoData[`pr${match[1]}`] = { stack: { id: 'ST_1' } }
            } else if (prNumber === 4 || prNumber === 5) {
              repoData[`pr${match[1]}`] = { stack: { id: 'ST_2' } }
            } else {
              repoData[`pr${match[1]}`] = { stack: null }
            }
          }
          return { repository: repoData }
        }
        if (query.includes('query findPullRequestStack(')) {
          if (variables?.number === 1) {
            return {
              repository: {
                pullRequest: {
                  stack: {
                    id: 'ST_1',
                    entries: {
                      pageInfo: { hasNextPage: false, endCursor: null },
                      nodes: [
                        { position: 1, pullRequest: pr1 },
                        { position: 2, pullRequest: pr2 },
                        { position: 3, pullRequest: pr3 },
                      ],
                    },
                  },
                },
              },
            }
          }
          return {
            repository: {
              pullRequest: {
                stack: {
                  id: 'ST_2',
                  entries: {
                    pageInfo: { hasNextPage: false, endCursor: null },
                    nodes: [
                      { position: 1, pullRequest: pr4 },
                      { position: 2, pullRequest: pr5 },
                    ],
                  },
                },
              },
            },
          }
        }
        throw new Error(`Unexpected GraphQL query: ${query}`)
      },
    )

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest({ includeCommits: true }))

    expect(result.pullRequests.slice(0, 5).map((pr) => pr.number)).toEqual([
      1, 2, 3, 4, 5,
    ])
    expect(result.pullRequests).toHaveLength(30)
    expect(sleep).not.toHaveBeenCalled()

    const probeCalls = vi
      .mocked(octokit.graphql)
      .mock.calls.filter(([query]) =>
        String(query).includes('query probePullRequestStacks'),
      )
    const hydrateCalls = vi
      .mocked(octokit.graphql)
      .mock.calls.filter(([query]) =>
        String(query).includes('query findPullRequestStack('),
      )
    // All 30 PRs probed in 1 lightweight query; only 2 unique stacks hydrated once each.
    expect(probeCalls).toHaveLength(1)
    expect(hydrateCalls).toHaveLength(2)
    expect(
      hydrateCalls.map(([, vars]) => (vars as { number: number }).number),
    ).toEqual([1, 4])
  })

  it('strictly filters stack entries to merged same-repository PRs within the comparison commit range', async () => {
    const octokit = mockOctokit()
    const mergeOid = 'partial-stack-merge-oid'
    const prA = makePullRequest(10, { mergeCommit: { oid: mergeOid } })
    const prB = makePullRequest(11, { mergeCommit: { oid: mergeOid } })
    const prOpen = makePullRequest(12, {
      merged: false,
      mergedAt: null,
      mergeCommit: null,
    })
    const prOutOfRange = makePullRequest(13, {
      mergeCommit: { oid: 'outside-range-oid' },
    })
    const prOtherRepo = makePullRequest(14, {
      baseRepository: { nameWithOwner: 'other-org/other-repo' },
      mergeCommit: { oid: mergeOid },
    })
    const prMissingMergeCommit = makePullRequest(15, { mergeCommit: null })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: mergeOid }] } }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_merge',
                    oid: mergeOid,
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return { repository: { pullRequests: { nodes: [] } } }
      }
      if (query.includes('query probePullRequestStacks')) {
        return {
          repository: { pr0: { stack: { id: 'ST_partial' } } },
        }
      }
      if (query.includes('query findPullRequestStack(')) {
        return {
          repository: {
            pullRequest: {
              stack: {
                id: 'ST_partial',
                entries: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    null,
                    { position: 1, pullRequest: prA },
                    { position: 2, pullRequest: prB },
                    { position: 3, pullRequest: prOpen },
                    { position: 4, pullRequest: prOutOfRange },
                    { position: 5, pullRequest: prOtherRepo },
                    { position: 6, pullRequest: prMissingMergeCommit },
                    { position: 7, pullRequest: null },
                  ],
                },
              },
            },
          },
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest())

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10, 11])
  })

  it('does not trigger false-positive contradictory-association polling when include-commits is enabled on a tag ref with stacked PRs', async () => {
    const octokit = mockOctokit()
    const mergeOid = 'stack-merge-oid'
    const prA = makePullRequest(10, { mergeCommit: { oid: mergeOid } })
    const prB = makePullRequest(11, { mergeCommit: { oid: mergeOid } })
    const prC = makePullRequest(12, { mergeCommit: { oid: mergeOid } })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [{ sha: 'commit-b' }, { sha: mergeOid }],
          },
        }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_b',
                    oid: 'commit-b',
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                  {
                    id: 'C_merge',
                    oid: mergeOid,
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        // On a tag ref (baseRefName: null), GitHub returns upper stack PRs too.
        return {
          repository: {
            pullRequests: { nodes: [prC, prB, prA] },
          },
        }
      }
      if (query.includes('query probePullRequestStacks')) {
        return {
          repository: {
            pr0: { stack: { id: 'ST_tag' } },
            pr1: { stack: { id: 'ST_tag' } },
            pr2: { stack: { id: 'ST_tag' } },
          },
        }
      }
      if (query.includes('query findPullRequestStack(')) {
        return {
          repository: {
            pullRequest: {
              stack: {
                id: 'ST_tag',
                entries: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    { position: 1, pullRequest: prA },
                    { position: 2, pullRequest: prB },
                    { position: 3, pullRequest: prC },
                  ],
                },
              },
            },
          },
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(
      findChangesRequest({
        comparison: { baseRef: 'v1.0.0', headRef: 'refs/tags/v1.1.0' },
        includeCommits: true,
      }),
    )

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10, 11, 12])
    expect(sleep).not.toHaveBeenCalled()
    expect(
      vi
        .mocked(octokit.graphql)
        .mock.calls.some(([query]) =>
          String(query).includes('pollCommitAssociations'),
        ),
    ).toBe(false)
  })

  it('preserves stack position order when backfilling an initially empty merge commit with default include-commits=false', async () => {
    const octokit = mockOctokit()
    const mergeOid = 'stack-merge-oid'
    const prA = makePullRequest(10, { mergeCommit: { oid: mergeOid } })
    const prB = makePullRequest(11, { mergeCommit: { oid: mergeOid } })
    const prC = makePullRequest(12, { mergeCommit: { oid: mergeOid } })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: mergeOid }] } }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_merge',
                    oid: mergeOid,
                    associatedPullRequests: { totalCount: 0, nodes: [] },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        // Returned in UPDATED_AT DESC order (reversed relative to stack position).
        return {
          repository: {
            pullRequests: { nodes: [prC, prB, prA] },
          },
        }
      }
      if (query.includes('query probePullRequestStacks')) {
        return {
          repository: {
            pr0: { stack: { id: 'ST_order' } },
            pr1: { stack: { id: 'ST_order' } },
            pr2: { stack: { id: 'ST_order' } },
          },
        }
      }
      if (query.includes('query findPullRequestStack(')) {
        return {
          repository: {
            pullRequest: {
              stack: {
                id: 'ST_order',
                entries: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    { position: 1, pullRequest: prA },
                    { position: 2, pullRequest: prB },
                    { position: 3, pullRequest: prC },
                  ],
                },
              },
            },
          },
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest({ includeCommits: false }))

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10, 11, 12])
    expect(
      result.commits[0]?.associatedPullRequests?.map((pr) => pr?.number),
    ).toEqual([10, 11, 12])
  })

  it('does not treat a distinct-OID stack sibling (squash-merged stack) as satisfying another sibling merge commit during polling', async () => {
    const octokit = mockOctokit()
    const oidA = 'oid-pr-a'
    const oidB = 'oid-pr-b'
    const prA = makePullRequest(10, { mergeCommit: { oid: oidA } })
    const prB = makePullRequest(11, { mergeCommit: { oid: oidB } })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: oidA }, { sha: oidB }] } }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_a',
                    oid: oidA,
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                  {
                    // Commit for PR B erroneously/temporarily only lists PR A,
                    // which has a different mergeCommit OID (oidA !== oidB).
                    id: 'C_b',
                    oid: oidB,
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return {
          repository: {
            pullRequests: { nodes: [prB, prA] },
          },
        }
      }
      if (query.includes('query probePullRequestStacks')) {
        return {
          repository: {
            pr0: { stack: { id: 'ST_distinct' } },
            pr1: { stack: { id: 'ST_distinct' } },
          },
        }
      }
      if (query.includes('query findPullRequestStack(')) {
        return {
          repository: {
            pullRequest: {
              stack: {
                id: 'ST_distinct',
                entries: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    { position: 1, pullRequest: prA },
                    { position: 2, pullRequest: prB },
                  ],
                },
              },
            },
          },
        }
      }
      if (query.includes('pollCommitAssociations')) {
        return {
          nodes: [
            {
              id: 'C_b',
              associatedPullRequests: { totalCount: 1, nodes: [prB] },
            },
          ],
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest({ includeCommits: true }))

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10, 11])
    // Polling MUST have run for C_b because prA has mergeCommit oidA !== oidB.
    expect(sleep).toHaveBeenCalledTimes(1)
    expect(octokit.graphql).toHaveBeenCalledWith(
      expect.stringContaining('pollCommitAssociations'),
      expect.objectContaining({ ids: ['C_b'] }),
    )
  })

  it('prefers a confirmed merged PR over an earlier stale merged=false commit association', async () => {
    const octokit = mockOctokit()
    const mergeOid = 'merge-oid'
    const staleUnmergedPr = makePullRequest(10, {
      merged: false,
      mergedAt: null,
      labels: { nodes: [{ name: 'stale-label' }] },
    })
    const confirmedMergedPr = makePullRequest(10, {
      merged: true,
      mergedAt: '2026-01-02T00:00:00Z',
      labels: { nodes: [{ name: 'confirmed-label' }] },
      mergeCommit: { oid: mergeOid },
    })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: mergeOid }] } }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_merge',
                    oid: mergeOid,
                    associatedPullRequests: {
                      totalCount: 1,
                      nodes: [staleUnmergedPr],
                    },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return {
          repository: {
            pullRequests: { nodes: [confirmedMergedPr] },
          },
        }
      }
      if (query.includes('query probePullRequestStacks')) {
        return {
          repository: { pr0: { stack: null } },
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest())

    expect(result.pullRequests).toHaveLength(1)
    expect(result.pullRequests[0]).toMatchObject({
      number: 10,
      labels: ['confirmed-label'],
      mergedAt: '2026-01-02T00:00:00Z',
      mergeCommitOid: mergeOid,
    })
  })

  it('lets fresher confirmed recent PR metadata replace earlier merged commit association metadata', async () => {
    const octokit = mockOctokit()
    const mergeOid = 'merge-oid'
    const olderPr = makePullRequest(10, {
      title: 'Old title',
      merged: true,
      labels: { nodes: [{ name: 'patch' }] },
      mergeCommit: { oid: mergeOid },
    })
    const fresherPr = makePullRequest(10, {
      title: 'Updated title',
      merged: true,
      labels: { nodes: [{ name: 'skip-changelog' }] },
      mergeCommit: { oid: mergeOid },
    })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: mergeOid }] } }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_merge',
                    oid: mergeOid,
                    associatedPullRequests: {
                      totalCount: 1,
                      nodes: [olderPr],
                    },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return {
          repository: {
            pullRequests: { nodes: [fresherPr] },
          },
        }
      }
      if (query.includes('query probePullRequestStacks')) {
        return { repository: { pr0: { stack: null } } }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest())

    expect(result.pullRequests).toHaveLength(1)
    expect(result.pullRequests[0]).toMatchObject({
      number: 10,
      title: 'Updated title',
      labels: ['skip-changelog'],
      mergeCommitOid: mergeOid,
    })
  })

  it('appends confirmed recent PRs missing from partial stack hydration on initially empty merge commits', async () => {
    const octokit = mockOctokit()
    const mergeOid = 'stack-merge-oid'
    const pr1 = makePullRequest(10, { mergeCommit: { oid: mergeOid } })
    const pr2 = makePullRequest(11, { mergeCommit: { oid: mergeOid } })
    const pr3Recent = makePullRequest(12, { mergeCommit: { oid: mergeOid } })
    const pr3MissingMergeCommit = makePullRequest(12, { mergeCommit: null })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: mergeOid }] } }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_merge',
                    oid: mergeOid,
                    associatedPullRequests: { totalCount: 0, nodes: [] },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return {
          repository: {
            pullRequests: { nodes: [pr3Recent, pr2, pr1] },
          },
        }
      }
      if (query.includes('query probePullRequestStacks')) {
        return {
          repository: {
            pr0: { stack: { id: 'ST_partial_hydrate' } },
            pr1: { stack: { id: 'ST_partial_hydrate' } },
            pr2: { stack: { id: 'ST_partial_hydrate' } },
          },
        }
      }
      if (query.includes('query findPullRequestStack(')) {
        return {
          repository: {
            pullRequest: {
              stack: {
                id: 'ST_partial_hydrate',
                entries: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    { position: 1, pullRequest: pr1 },
                    { position: 2, pullRequest: pr2 },
                    { position: 3, pullRequest: pr3MissingMergeCommit },
                  ],
                },
              },
            },
          },
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest({ includeCommits: false }))

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10, 11, 12])
    expect(
      result.commits[0]?.associatedPullRequests?.map((pr) => pr?.number),
    ).toEqual([10, 11, 12])
  })

  it('reconciles stack position order on partially populated commit associations while preserving unrelated associations', async () => {
    const octokit = mockOctokit()
    const mergeOid = 'stack-merge-oid'
    const prUnrelated = makePullRequest(99)
    const pr1 = makePullRequest(10, { mergeCommit: { oid: mergeOid } })
    const pr2 = makePullRequest(11, { mergeCommit: { oid: mergeOid } })
    const pr3 = makePullRequest(12, { mergeCommit: { oid: mergeOid } })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: mergeOid }] } }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_merge',
                    oid: mergeOid,
                    associatedPullRequests: {
                      totalCount: 2,
                      nodes: [prUnrelated, pr2],
                    },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return { repository: { pullRequests: { nodes: [] } } }
      }
      if (query.includes('query probePullRequestStacks')) {
        return {
          repository: {
            pr0: { stack: null },
            pr1: { stack: { id: 'ST_reconcile' } },
          },
        }
      }
      if (query.includes('query findPullRequestStack(')) {
        return {
          repository: {
            pullRequest: {
              stack: {
                id: 'ST_reconcile',
                entries: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    { position: 1, pullRequest: pr1 },
                    { position: 2, pullRequest: pr2 },
                    { position: 3, pullRequest: pr3 },
                  ],
                },
              },
            },
          },
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest())

    expect(
      result.commits[0]?.associatedPullRequests?.map((pr) => pr?.number),
    ).toEqual([99, 10, 11, 12])
    expect(result.pullRequests.map((pr) => pr.number)).toEqual([99, 10, 11, 12])
  })

  it('settles delayed stack merge polling as soon as the bottom PR appears on the merge commit', async () => {
    const octokit = mockOctokit()
    const mergeOid = 'stack-merge-oid'
    const prA = makePullRequest(10, { mergeCommit: { oid: mergeOid } })
    const prB = makePullRequest(11, { mergeCommit: { oid: mergeOid } })
    const prC = makePullRequest(12, { mergeCommit: { oid: mergeOid } })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [{ sha: mergeOid }],
          },
        }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_merge',
                    oid: mergeOid,
                    associatedPullRequests: { totalCount: 0, nodes: [] },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return {
          repository: {
            pullRequests: { nodes: [prC, prB] },
          },
        }
      }
      if (query.includes('query probePullRequestStacks')) {
        return {
          repository: {
            pr0: { stack: { id: 'ST_lag' } },
            pr1: { stack: { id: 'ST_lag' } },
          },
        }
      }
      if (query.includes('query findPullRequestStack(')) {
        return {
          repository: {
            pullRequest: {
              stack: {
                id: 'ST_lag',
                entries: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    { position: 1, pullRequest: prA },
                    { position: 2, pullRequest: prB },
                    { position: 3, pullRequest: prC },
                  ],
                },
              },
            },
          },
        }
      }
      if (query.includes('pollCommitAssociations')) {
        // GitHub eventually indexes only the bottom PR (#10), never #11 or #12.
        return {
          nodes: [
            {
              id: 'C_merge',
              associatedPullRequests: { totalCount: 1, nodes: [prA] },
            },
          ],
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const info = vi.fn<Logger['info']>()
    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
      logger: { debug() {}, info, warning() {}, error() {} },
    }).findChanges(
      findChangesRequest({
        includeCommits: true,
      }),
    )

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10, 11, 12])
    expect(sleep).toHaveBeenCalledTimes(1)
    expect(sleep).toHaveBeenCalledWith(15_000)
    expect(info).toHaveBeenCalledWith(
      'GitHub returned contradictory pull request data for 1 merge commit. Polling commit associations for up to 60 seconds before classifying individual commits.',
    )
    expect(info).toHaveBeenCalledWith(
      "GitHub's delayed merge commit association became available after 1 refresh attempt.",
    )
  })

  it('falls back gracefully on GHES schemas without PullRequest.stack and caches the unsupported state', async () => {
    const octokit = mockOctokit()
    const debug = vi.fn<Logger['debug']>()
    const prA = makePullRequest(10)

    vi.mocked(octokit.paginate.iterator).mockImplementation(
      () =>
        (async function* () {
          yield { data: { commits: [{ sha: 'merge-oid' }] } }
        })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_merge',
                    oid: 'merge-oid',
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return { repository: { pullRequests: { nodes: [] } } }
      }
      if (query.includes('query probePullRequestStacks')) {
        throw Object.assign(
          new Error("Field 'stack' doesn't exist on type 'PullRequest'"),
          {
            errors: [
              {
                type: 'FIELD_NOT_FOUND',
                message: "Field 'stack' doesn't exist on type 'PullRequest'",
              },
            ],
          },
        )
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const github = new GitHubAdapter({
      token: 'token',
      octokit,
      logger: { debug, info() {}, warning() {}, error() {} },
    })

    const first = await github.findChanges(findChangesRequest())
    expect(first.pullRequests.map((pr) => pr.number)).toEqual([10])
    expect(debug).toHaveBeenCalledWith(
      'GitHub GraphQL schema does not support PullRequest.stack; skipping stacked pull request discovery.',
    )

    const second = await github.findChanges(findChangesRequest())
    expect(second.pullRequests.map((pr) => pr.number)).toEqual([10])

    const probeCalls = vi
      .mocked(octokit.graphql)
      .mock.calls.filter(([query]) =>
        String(query).includes('query probePullRequestStacks'),
      )
    expect(probeCalls).toHaveLength(1)
  })

  it('falls back gracefully when Stage 2 hydration hits a real GitHub validator error array with cascading variableNotUsed and useAndDefineFragment errors', async () => {
    const octokit = mockOctokit()
    const debug = vi.fn<Logger['debug']>()
    const prA = makePullRequest(10)

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'merge-oid' }] } }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_merge',
                    oid: 'merge-oid',
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return { repository: { pullRequests: { nodes: [] } } }
      }
      if (query.includes('query probePullRequestStacks')) {
        return { repository: { pr0: { stack: { id: 'ST_partial_ghes' } } } }
      }
      if (query.includes('query findPullRequestStack(')) {
        throw Object.assign(
          new Error("Field 'entries' doesn't exist on type 'PullRequestStack'"),
          {
            errors: [
              {
                extensions: {
                  code: 'undefinedField',
                  typeName: 'PullRequestStack',
                  fieldName: 'entries',
                },
                message:
                  "Field 'entries' doesn't exist on type 'PullRequestStack'",
              },
              {
                extensions: { code: 'variableNotUsed' },
                message:
                  'Variable $withPullRequestBody is declared by findPullRequestStack but not used',
              },
              {
                extensions: { code: 'variableNotUsed' },
                message:
                  'Variable $withPullRequestURL is declared by findPullRequestStack but not used',
              },
              {
                extensions: { code: 'variableNotUsed' },
                message:
                  'Variable $withBaseRefName is declared by findPullRequestStack but not used',
              },
              {
                extensions: { code: 'variableNotUsed' },
                message:
                  'Variable $withHeadRefName is declared by findPullRequestStack but not used',
              },
              {
                extensions: { code: 'useAndDefineFragment' },
                message:
                  'Fragment AdapterPullRequestFields was defined, but not used',
              },
            ],
          },
        )
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
      logger: { debug, info() {}, warning() {}, error() {} },
    }).findChanges(findChangesRequest())

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10])
    expect(debug).toHaveBeenCalledWith(
      'GitHub GraphQL schema does not support PullRequest.stack; skipping stacked pull request discovery.',
    )
  })

  it('leaves non-stacked PRs unaffected when stack is null', async () => {
    const octokit = mockOctokit()
    const prA = makePullRequest(10)

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'merge-oid' }] } }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_merge',
                    oid: 'merge-oid',
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return { repository: { pullRequests: { nodes: [] } } }
      }
      if (query.includes('query probePullRequestStacks')) {
        return { repository: { pr0: { stack: null } } }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest())

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10])
    expect(result.commits[0]?.associatedPullRequests).toEqual([
      { number: 10, baseRepository: repoName },
    ])
    expect(
      vi
        .mocked(octokit.graphql)
        .mock.calls.some(([query]) =>
          String(query).includes('query findPullRequestStack('),
        ),
    ).toBe(false)
  })

  it('paginates stack entries across multiple pages and recovers partial NOT_FOUND probe errors', async () => {
    const octokit = mockOctokit()
    const mergeOid = 'stack-merge-oid'
    const prA = makePullRequest(10, { mergeCommit: { oid: mergeOid } })
    const prMissing = makePullRequest(99)
    const prB = makePullRequest(11, { mergeCommit: { oid: mergeOid } })
    const prC = makePullRequest(12, { mergeCommit: { oid: mergeOid } })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: mergeOid }] } }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(
      async (query: string, variables?: Record<string, unknown>) => {
        if (query.includes('hydrateComparisonCommits')) {
          return {
            repository: {
              object: {
                __typename: 'Commit',
                history: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    {
                      id: 'C_merge',
                      oid: mergeOid,
                      associatedPullRequests: {
                        totalCount: 2,
                        nodes: [prA, prMissing],
                      },
                    },
                  ],
                },
              },
            },
          }
        }
        if (query.includes('findRecentMergedPullRequests')) {
          return { repository: { pullRequests: { nodes: [] } } }
        }
        if (query.includes('query probePullRequestStacks')) {
          throw Object.assign(new Error('Could not resolve PR #99'), {
            errors: [
              {
                type: 'NOT_FOUND',
                path: ['repository', 'pr1'],
                message:
                  'Could not resolve to a PullRequest with the number 99.',
              },
            ],
            data: {
              repository: {
                pr0: { stack: { id: 'ST_paginated' } },
                pr1: null,
              },
            },
          })
        }
        if (query.includes('query findPullRequestStack(')) {
          if (variables?.cursor === null) {
            return {
              repository: {
                pullRequest: {
                  stack: {
                    id: 'ST_paginated',
                    entries: {
                      pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
                      nodes: [
                        { position: 1, pullRequest: prA },
                        { position: 2, pullRequest: prB },
                      ],
                    },
                  },
                },
              },
            }
          }
          return {
            repository: {
              pullRequest: {
                stack: {
                  id: 'ST_paginated',
                  entries: {
                    pageInfo: { hasNextPage: false, endCursor: null },
                    nodes: [{ position: 3, pullRequest: prC }],
                  },
                },
              },
            },
          }
        }
        throw new Error(`Unexpected GraphQL query: ${query}`)
      },
    )

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest())

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10, 11, 12, 99])
    expect(octokit.graphql).toHaveBeenCalledWith(
      expect.stringContaining('query findPullRequestStack('),
      expect.objectContaining({
        owner: repository.owner,
        name: repository.name,
        number: 10,
        cursor: 'cursor-1',
      }),
    )
  })

  it('discovers stacks for PRs found on ephemeral pull request refs and rethrows non-schema errors', async () => {
    const octokit = mockOctokit()
    const mergeOid = 'stack-merge-oid'
    const prA = makePullRequest(10, { mergeCommit: { oid: mergeOid } })
    const prB = makePullRequest(11, { mergeCommit: { oid: mergeOid } })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: mergeOid }] } }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_merge',
                    oid: mergeOid,
                    associatedPullRequests: { totalCount: 1, nodes: [prA] },
                  },
                ],
              },
            },
          },
        }
      }
      if (query.includes('query probePullRequestStacks')) {
        return {
          repository: { pr0: { stack: { id: 'ST_pr_ref' } } },
        }
      }
      if (query.includes('query findPullRequestStack(')) {
        return {
          repository: {
            pullRequest: {
              stack: {
                id: 'ST_pr_ref',
                entries: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    { position: 1, pullRequest: prA },
                    { position: 2, pullRequest: prB },
                  ],
                },
              },
            },
          },
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(
      findChangesRequest({
        comparison: { baseRef: 'base', headRef: 'refs/pull/42/merge' },
      }),
    )
    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10, 11])

    const forbiddenOctokit = mockOctokit()
    const forbiddenError = Object.assign(new Error('Forbidden'), {
      errors: [{ type: 'FORBIDDEN', message: 'Resource not accessible' }],
    })
    vi.mocked(forbiddenOctokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: mergeOid }] } }
      })() as never,
    )
    vi.mocked(forbiddenOctokit.graphql)
      .mockResolvedValueOnce({
        repository: {
          object: {
            __typename: 'Commit',
            history: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  id: 'C_merge',
                  oid: mergeOid,
                  associatedPullRequests: { totalCount: 1, nodes: [prA] },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({ repository: { pullRequests: { nodes: [] } } })
      .mockRejectedValueOnce(forbiddenError)

    await expect(
      new GitHubAdapter({
        token: 'token',
        octokit: forbiddenOctokit,
      }).findChanges(findChangesRequest()),
    ).rejects.toBe(forbiddenError)
  })

  it('discovers stacks for PRs newly resolved during the final association refresh', async () => {
    const octokit = mockOctokit()
    const recentOid = 'recent-oid'
    const stackMergeOid = 'stack-merge-oid'
    const prRecent = makePullRequest(50, {
      baseRefName: 'main',
      mergeCommit: { oid: recentOid },
    })
    const prA = makePullRequest(10, { mergeCommit: { oid: stackMergeOid } })
    const prB = makePullRequest(11, { mergeCommit: { oid: stackMergeOid } })
    const prC = makePullRequest(12, { mergeCommit: { oid: stackMergeOid } })

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [{ sha: stackMergeOid }, { sha: recentOid }],
          },
        }
      })() as never,
    )

    vi.mocked(octokit.graphql).mockImplementation(
      async (query: string, variables?: Record<string, unknown>) => {
        if (query.includes('hydrateComparisonCommits')) {
          return {
            repository: {
              object: {
                __typename: 'Commit',
                history: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    {
                      id: 'C_stack',
                      oid: stackMergeOid,
                      associatedPullRequests: { totalCount: 0, nodes: [] },
                    },
                    {
                      id: 'C_recent',
                      oid: recentOid,
                      associatedPullRequests: {
                        totalCount: 1,
                        nodes: [prRecent],
                      },
                    },
                  ],
                },
              },
            },
          }
        }
        if (query.includes('findRecentMergedPullRequests')) {
          return {
            repository: {
              pullRequests: { nodes: [prRecent] },
            },
          }
        }
        if (query.includes('query probePullRequestStacks')) {
          if (variables?.number0 === 50) {
            return { repository: { pr0: { stack: null } } }
          }
          return { repository: { pr0: { stack: { id: 'ST_post_refresh' } } } }
        }
        if (query.includes('query findPullRequestStack(')) {
          return {
            repository: {
              pullRequest: {
                stack: {
                  id: 'ST_post_refresh',
                  entries: {
                    pageInfo: { hasNextPage: false, endCursor: null },
                    nodes: [
                      { position: 1, pullRequest: prA },
                      { position: 2, pullRequest: prB },
                      { position: 3, pullRequest: prC },
                    ],
                  },
                },
              },
            },
          }
        }
        if (query.includes('pollCommitAssociations')) {
          return {
            nodes: [
              {
                id: 'C_stack',
                associatedPullRequests: { totalCount: 1, nodes: [prA] },
              },
            ],
          }
        }
        throw new Error(`Unexpected GraphQL query: ${query}`)
      },
    )

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
    }).findChanges(findChangesRequest({ includeCommits: true }))

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([10, 11, 12, 50])
    const probeCalls = vi
      .mocked(octokit.graphql)
      .mock.calls.filter(([query]) =>
        String(query).includes('query probePullRequestStacks'),
      )
    expect(probeCalls).toHaveLength(2)
    expect(probeCalls[0]?.[1]).toMatchObject({ number0: 50 })
    expect(probeCalls[1]?.[1]).toMatchObject({ number0: 10 })
    expect(
      Object.keys(probeCalls[1]?.[1] ?? {}).filter((key) =>
        key.startsWith('number'),
      ),
    ).toEqual(['number0'])
  })

  it('classifies GraphQL schema errors for PullRequest.stack accurately, including real cascading validator errors', () => {
    expect(
      isUnsupportedStackSchemaError({
        errors: [
          {
            type: 'FIELD_NOT_FOUND',
            message: "Field 'stack' doesn't exist on type 'PullRequest'",
          },
        ],
      }),
    ).toBe(true)
    expect(
      isUnsupportedStackSchemaError({
        errors: [
          {
            extensions: {
              code: 'undefinedField',
              typeName: 'PullRequest',
              fieldName: 'stack',
            },
            message: "Field 'stack' doesn't exist on type 'PullRequest'",
          },
          {
            extensions: { code: 'variableNotUsed' },
            message:
              'Variable $withPullRequestBody is declared by findPullRequestStack but not used',
          },
          {
            extensions: { code: 'variableNotUsed' },
            message:
              'Variable $withPullRequestURL is declared by findPullRequestStack but not used',
          },
          {
            extensions: { code: 'variableNotUsed' },
            message:
              'Variable $withBaseRefName is declared by findPullRequestStack but not used',
          },
          {
            extensions: { code: 'variableNotUsed' },
            message:
              'Variable $withHeadRefName is declared by findPullRequestStack but not used',
          },
          {
            extensions: { code: 'useAndDefineFragment' },
            message:
              'Fragment AdapterPullRequestFields was defined, but not used',
          },
        ],
      }),
    ).toBe(true)
    expect(
      isUnsupportedStackSchemaError(
        new Error("Field 'stack' doesn't exist on type 'PullRequest'"),
      ),
    ).toBe(true)
    expect(
      isUnsupportedStackSchemaError({
        errors: [
          {
            type: 'FIELD_NOT_FOUND',
            message:
              "Field 'position' doesn't exist on type 'PullRequestStackEntry'",
          },
        ],
      }),
    ).toBe(true)
    expect(
      isUnsupportedStackSchemaError({
        errors: [
          {
            extensions: {
              code: 'undefinedField',
              typeName: 'PullRequest',
              fieldName: 'merged',
            },
            message: "Field 'merged' doesn't exist on type 'PullRequest'",
          },
          {
            extensions: { code: 'variableNotUsed' },
            message:
              'Variable $withPullRequestBody is declared by findPullRequestStack but not used',
          },
        ],
      }),
    ).toBe(false)
    expect(
      isUnsupportedStackSchemaError({
        errors: [
          {
            extensions: { code: 'variableNotUsed' },
            message:
              'Variable $withPullRequestBody is declared by findPullRequestStack but not used',
          },
        ],
      }),
    ).toBe(false)
    expect(
      isUnsupportedStackSchemaError({
        errors: [
          {
            extensions: {
              code: 'undefinedField',
              typeName: 'PullRequest',
              fieldName: 'stack',
            },
            message: "Field 'stack' doesn't exist on type 'PullRequest'",
          },
          {
            type: 'FORBIDDEN',
            message: 'Resource not accessible',
          },
        ],
      }),
    ).toBe(false)
    expect(
      isUnsupportedStackSchemaError({
        errors: [{ type: 'FIELD_NOT_FOUND' }],
      }),
    ).toBe(false)
    expect(
      isUnsupportedStackSchemaError({
        errors: [
          {
            type: 'FIELD_NOT_FOUND',
            message: "Field 'other' doesn't exist on type 'Repository'",
          },
        ],
      }),
    ).toBe(false)
    expect(
      isUnsupportedStackSchemaError({
        errors: [{ type: 'FORBIDDEN', message: 'Forbidden' }],
      }),
    ).toBe(false)
    expect(isUnsupportedStackSchemaError(null)).toBe(false)
  })

  it('throws when stack pagination reports hasNextPage without an endCursor', async () => {
    const octokit = mockOctokit()
    const pr = makePullRequest(10, { mergeCommit: { oid: 'sha-10' } })
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'sha-10' }] } }
      })() as never,
    )
    vi.mocked(octokit.graphql)
      .mockResolvedValueOnce({
        repository: {
          object: {
            __typename: 'Commit',
            history: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  id: 'C_10',
                  oid: 'sha-10',
                  associatedPullRequests: { totalCount: 1, nodes: [pr] },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({ repository: { pullRequests: { nodes: [] } } })
      .mockResolvedValueOnce({
        repository: { pr0: { stack: { id: 'ST_1' } } },
      })
      .mockResolvedValueOnce({
        repository: {
          pullRequest: {
            stack: {
              id: 'ST_1',
              entries: {
                pageInfo: { hasNextPage: true, endCursor: null },
                nodes: [{ position: 1, pullRequest: pr }],
              },
            },
          },
        },
      })

    await expect(
      new GitHubAdapter({ token: 'token', octokit }).findChanges(
        findChangesRequest(),
      ),
    ).rejects.toThrow(
      'Query returned no end cursor for the next pull request stack page',
    )
  })
})
