import type {
  FindChangesRequest,
  Logger,
  Repository,
} from '@release-drafter/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { GitHubAdapter, type GitHubOctokit } from './index.ts'
import { sleep } from './utils/sleep.ts'

vi.mock('./utils/sleep.ts', () => ({
  sleep: vi.fn<typeof sleep>().mockResolvedValue(undefined),
}))

afterEach(() => vi.restoreAllMocks())
beforeEach(() => vi.mocked(sleep).mockClear())

const repository: Repository = {
  owner: 'release-drafter',
  name: 'release-drafter',
  serverUrl: 'https://github.com',
}

const mockOctokit = (overrides: Record<string, unknown> = {}) =>
  ({
    request: vi.fn<GitHubOctokit['request']>(),
    paginate: Object.assign(vi.fn(), {
      iterator: vi.fn<GitHubOctokit['paginate']['iterator']>(),
    }),
    graphql: vi.fn<GitHubOctokit['graphql']>(),
    ...overrides,
  }) as unknown as GitHubOctokit

const adapter = (octokit: GitHubOctokit) =>
  new GitHubAdapter({ token: 'token', octokit })

const findChangesRequest = (
  overrides: Partial<FindChangesRequest> = {},
): FindChangesRequest => ({
  repository,
  comparison: { baseRef: 'base', headRef: 'main' },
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

const comparisonWithPullRequests = (
  octokit: GitHubOctokit,
  pullRequests: unknown[],
) => {
  vi.mocked(octokit.paginate.iterator).mockReturnValue(
    (async function* () {
      yield { data: { commits: [{ sha: 'commit' }] } }
    })() as never,
  )
  vi.mocked(octokit.graphql).mockResolvedValueOnce({
    repository: {
      object: {
        __typename: 'Commit',
        history: {
          pageInfo: { hasNextPage: false },
          nodes: [
            { oid: 'commit', associatedPullRequests: { nodes: pullRequests } },
          ],
        },
      },
    },
  })
}

const pullRequest = (number: number, oid: string) => ({
  number,
  title: `Pull request ${number}`,
  merged: true,
  baseRepository: {
    nameWithOwner: `${repository.owner}/${repository.name}`,
  },
  mergeCommit: { oid },
})

describe('GitHubAdapter', () => {
  it.each([undefined, null, [null, { number: 1, title: 'Unresolved merge' }]])(
    'keeps comparison commits when recent PR nodes are incomplete: %j',
    async (nodes) => {
      const octokit = mockOctokit()
      comparisonWithPullRequests(octokit, [])
      vi.mocked(octokit.graphql).mockReset()
      vi.mocked(octokit.graphql)
        .mockResolvedValueOnce({
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false },
                nodes: [
                  { oid: 'commit', associatedPullRequests: { nodes: null } },
                ],
              },
            },
          },
        })
        .mockResolvedValueOnce({
          repository: {
            pullRequests: { nodes, pageInfo: { hasNextPage: false } },
          },
        })
      const result = await adapter(octokit).findChanges(
        findChangesRequest({ comparison: { baseRef: 'v1', headRef: 'main' } }),
      )
      expect(result.commits.map(({ oid }) => oid)).toEqual(['commit'])
      expect(result.pullRequests).toEqual([])
      expect(octokit.graphql).toHaveBeenCalledTimes(2)
    },
  )

  it.each([undefined, null, [null, {}, { path: '' }, { path: 'src/a.ts' }]])(
    'handles incomplete file nodes without inventing paths: %j',
    async (nodes) => {
      const octokit = mockOctokit()
      vi.mocked(octokit.graphql).mockResolvedValueOnce({
        repository: {
          pullRequest: { files: { nodes, pageInfo: { hasNextPage: false } } },
        },
      })
      await expect(
        adapter(octokit).findPullRequestChangedFiles({ repository, number: 1 }),
      ).resolves.toEqual(nodes ? ['src/a.ts'] : [])
    },
  )

  it.each(['text/plain; charset=utf-8', 'application/vnd.github.v3.raw'])(
    'accepts raw config media types: %s',
    async (contentType) => {
      const octokit = mockOctokit()
      vi.mocked(octokit.request).mockResolvedValueOnce({
        data: 'template: "$CHANGES"',
        headers: { 'content-type': contentType },
      } as never)
      await expect(
        adapter(octokit).getRepositoryConfig({
          repository,
          path: 'config.yml',
        }),
      ).resolves.toBe('template: "$CHANGES"')
    },
  )

  it('decodes a UTF-8 file response without treating it as base64', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.request).mockResolvedValueOnce({
      data: { type: 'file', encoding: 'utf-8', content: 'template: "Résumé"' },
    } as never)
    await expect(
      adapter(octokit).getRepositoryConfig({ repository, path: 'config.yml' }),
    ).resolves.toBe('template: "Résumé"')
  })

  it.each(['create', 'update'] as const)(
    'passes latest false for stable release %s requests',
    async (operation) => {
      const octokit = mockOctokit()
      const route =
        operation === 'create'
          ? 'POST /repos/{owner}/{repo}/releases'
          : 'PATCH /repos/{owner}/{repo}/releases/{release_id}'
      vi.mocked(octokit.request).mockResolvedValueOnce({
        data: { id: 1, tag_name: 'v1' },
      } as never)
      const payload = {
        name: '',
        tag: '',
        body: 'Notes',
        targetCommitish: '',
        prerelease: false,
        makeLatest: false,
        draft: false,
      }
      if (operation === 'create')
        await adapter(octokit).createRelease({ repository, payload })
      else
        await adapter(octokit).updateRelease({
          repository,
          release: { id: 1, tagName: 'v1' },
          payload,
        })
      expect(octokit.request).toHaveBeenCalledWith(
        route,
        expect.objectContaining({ make_latest: 'false' }),
      )
      const sent = vi.mocked(octokit.request).mock.calls[0]?.[1] as
        | Record<string, unknown>
        | undefined
      expect(Object.hasOwn(sent ?? {}, 'name')).toBe(operation === 'create')
      expect(sent?.name).toBe(operation === 'create' ? payload.name : undefined)
      expect(sent).toHaveProperty(
        'tag_name',
        operation === 'update' ? 'v1' : payload.tag,
      )
    },
  )

  it.each(['create', 'update'] as const)(
    'passes latest legacy for stable release %s requests',
    async (operation) => {
      const octokit = mockOctokit()
      const route =
        operation === 'create'
          ? 'POST /repos/{owner}/{repo}/releases'
          : 'PATCH /repos/{owner}/{repo}/releases/{release_id}'
      vi.mocked(octokit.request).mockResolvedValueOnce({
        data: { id: 1, tag_name: 'v1' },
      } as never)
      const payload = {
        name: '',
        tag: '',
        body: 'Notes',
        targetCommitish: '',
        prerelease: false,
        makeLatest: 'legacy' as const,
        draft: false,
      }
      if (operation === 'create')
        await adapter(octokit).createRelease({ repository, payload })
      else
        await adapter(octokit).updateRelease({
          repository,
          release: { id: 1, tagName: 'v1' },
          payload,
        })
      expect(octokit.request).toHaveBeenCalledWith(
        route,
        expect.objectContaining({ make_latest: 'legacy' }),
      )
    },
  )

  it.each(['create', 'update'] as const)(
    'sends discussion_category_name only for non-draft release %s requests',
    async (operation) => {
      const octokit = mockOctokit()
      const route =
        operation === 'create'
          ? 'POST /repos/{owner}/{repo}/releases'
          : 'PATCH /repos/{owner}/{repo}/releases/{release_id}'
      vi.mocked(octokit.request).mockResolvedValue({
        data: { id: 1, tag_name: 'v1' },
      } as never)

      const send = async (draft: boolean, discussionCategoryName?: string) => {
        const payload = {
          name: 'v1',
          tag: 'v1',
          body: 'Notes',
          targetCommitish: 'main',
          prerelease: false,
          makeLatest: true,
          draft,
          ...(discussionCategoryName !== undefined
            ? { discussionCategoryName }
            : {}),
        }
        if (operation === 'create')
          await adapter(octokit).createRelease({ repository, payload })
        else
          await adapter(octokit).updateRelease({
            repository,
            release: { id: 1, tagName: 'v1' },
            payload,
          })
      }

      await send(false, '  Announcements  ')
      expect(octokit.request).toHaveBeenLastCalledWith(
        route,
        expect.objectContaining({ discussion_category_name: 'Announcements' }),
      )

      await send(true, 'Announcements')
      const draftCall = vi.mocked(octokit.request).mock.lastCall?.[1] as
        | Record<string, unknown>
        | undefined
      expect(Object.hasOwn(draftCall ?? {}, 'discussion_category_name')).toBe(
        false,
      )

      await send(false, '   ')
      const blankCall = vi.mocked(octokit.request).mock.lastCall?.[1] as
        | Record<string, unknown>
        | undefined
      expect(Object.hasOwn(blankCall ?? {}, 'discussion_category_name')).toBe(
        false,
      )
    },
  )

  it('reads normalized pull request validation data', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.request).mockResolvedValue({
      data: {
        title: 'feat: validate pull requests',
        base: { ref: 'main' },
        labels: [{ name: 'feature' }, { name: '' }, 'approved'],
      },
    } as never)

    await expect(
      adapter(octokit).getPullRequest({ repository, number: 42 }),
    ).resolves.toEqual({
      number: 42,
      title: 'feat: validate pull requests',
      baseRefName: 'main',
      labels: ['feature', 'approved'],
    })
    expect(octokit.request).toHaveBeenCalledWith(
      'GET /repos/{owner}/{repo}/pulls/{pull_number}',
      {
        owner: repository.owner,
        repo: repository.name,
        pull_number: 42,
      },
    )
  })

  it('requires authentication and derives GitHub.com and GHES endpoints', () => {
    expect(() => new GitHubAdapter({ token: '' })).toThrow(
      'GitHub authentication token is required',
    )
    const github = new GitHubAdapter({
      token: 'token',
      fetch: vi.fn<typeof globalThis.fetch>(),
    })
    expect(github.apiUrl).toBe('https://api.github.com')
    expect(github.graphqlUrl).toBe('https://api.github.com/graphql')

    const ghes = new GitHubAdapter({
      token: 'token',
      serverUrl: 'https://github.example.com/',
      graphqlUrl: 'https://graphql.example.com/custom',
      fetch: vi.fn<typeof globalThis.fetch>(),
    })
    expect(ghes.apiUrl).toBe('https://github.example.com/api/v3')
    expect(ghes.graphqlUrl).toBe('https://graphql.example.com/custom')
  })

  it('retries transient server failures but not exempt 404 responses', async () => {
    vi.useFakeTimers()
    try {
      const transientFetch = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response('temporary', { status: 500 }))
        .mockResolvedValueOnce(
          Response.json({ id: 1, name: 'release-drafter' }),
        )
      const transient = new GitHubAdapter({
        token: 'token',
        fetch: transientFetch,
      })

      await Promise.all([
        expect(
          transient.octokit.request('GET /repos/{owner}/{repo}', {
            owner: 'release-drafter',
            repo: 'release-drafter',
          }),
        ).resolves.toMatchObject({ status: 200 }),
        vi.runAllTimersAsync(),
      ])
      expect(transientFetch).toHaveBeenCalledTimes(2)

      const missingFetch = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('missing', { status: 404 }))
      const missing = new GitHubAdapter({ token: 'token', fetch: missingFetch })
      await Promise.all([
        expect(
          missing.octokit.request('GET /repos/{owner}/{repo}', {
            owner: 'release-drafter',
            repo: 'missing',
          }),
        ).rejects.toMatchObject({ status: 404 }),
        vi.runAllTimersAsync(),
      ])
      expect(missingFetch).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not retry transient failures when request retries are zero', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response('temporary', { status: 500 }))
    const github = new GitHubAdapter({
      token: 'token',
      fetch,
      requestRetries: 0,
    })

    await expect(
      github.octokit.request('GET /repos/{owner}/{repo}', {
        owner: 'release-drafter',
        repo: 'release-drafter',
      }),
    ).rejects.toMatchObject({ status: 500 })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('uses the runtime fetch without adding a proxy dispatcher', async () => {
    const runtimeFetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ default_branch: 'main' }))
    const github = new GitHubAdapter({ token: 'token' })

    await expect(github.getDefaultBranch(repository)).resolves.toBe('main')
    expect(runtimeFetch).toHaveBeenCalledOnce()
    expect(runtimeFetch).toHaveBeenCalledWith(
      'https://api.github.com/repos/release-drafter/release-drafter',
      expect.not.objectContaining({ dispatcher: expect.anything() }),
    )
  })

  it('short-circuits an empty REST comparison before GraphQL or fan-out', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [] } }
      })() as never,
    )

    const result = await adapter(octokit).findChanges({
      repository,
      comparison: { baseRef: 'v1', headRef: 'main' },
      pullRequestFields: {
        body: false,
        url: false,
        baseRefName: false,
        headRefName: false,
      },
      pullRequestLimit: 20,
      historyLimit: 100,
      includeChangedFiles: true,
      includeNewContributors: true,
    })

    expect(result).toEqual({
      commits: [],
      pullRequests: [],
      newContributorLogins: new Set(),
    })
    expect(octokit.graphql).not.toHaveBeenCalled()
    expect(octokit.paginate).not.toHaveBeenCalled()
  })

  it('preserves REST comparison order across paginated GraphQL hydration', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'b' }, { sha: 'a' }] } }
      })() as never,
    )
    vi.mocked(octokit.graphql)
      .mockResolvedValueOnce({
        repository: {
          object: {
            __typename: 'Commit',
            history: {
              pageInfo: { hasNextPage: true, endCursor: 'next' },
              nodes: [
                {
                  oid: 'a',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          object: {
            __typename: 'Commit',
            history: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  oid: 'b',
                  url: 'https://github.example/commit/b',
                  authoredDate: '2026-01-01T00:00:00Z',
                  committedDate: '2026-01-02T00:00:00Z',
                  message: 'feat: direct change',
                  author: {
                    name: 'Commit Author',
                    email: 'author@example.com',
                    avatarUrl: 'https://github.example/avatar',
                    user: {
                      __typename: 'User',
                      login: 'author',
                      url: 'https://github.example/author',
                    },
                  },
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          pullRequests: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [],
          },
        },
      })

    const result = await adapter(octokit).findChanges({
      repository,
      comparison: { baseRef: 'arbitrary-sha', headRef: 'refs/tags/v2' },
      pullRequestFields: {
        body: false,
        url: false,
        baseRefName: false,
        headRefName: false,
      },
      pullRequestLimit: 20,
      historyLimit: 1,
      includeChangedFiles: false,
      includeNewContributors: false,
    })

    expect(result.commits.map((commit) => commit.oid)).toEqual(['b', 'a'])
    expect(result.commits[0]).toMatchObject({
      url: 'https://github.example/commit/b',
      authoredAt: '2026-01-01T00:00:00Z',
      committedAt: '2026-01-02T00:00:00Z',
      message: 'feat: direct change',
      associationStatus: 'unassociated',
      author: {
        name: 'Commit Author',
        login: 'author',
        email: 'author@example.com',
        avatarUrl: 'https://github.example/avatar',
        url: 'https://github.example/author',
        type: 'User',
      },
    })
    expect(octokit.graphql).toHaveBeenCalledTimes(3)
    expect(octokit.graphql).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('hydrateComparisonCommits'),
      expect.objectContaining({ headRef: 'refs/tags/v2^{commit}' }),
    )
  })

  it('finds direct commit authors with no history before the comparison base', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'direct' }] } }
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
                  oid: 'direct',
                  committedDate: '2026-01-02T00:00:00Z',
                  author: { user: { login: 'new-user' } },
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: { pullRequests: { nodes: [] } },
      })
      .mockResolvedValueOnce({ author0: { issueCount: 0 } })
    vi.mocked(octokit.request).mockResolvedValue({
      data: [],
    } as never)

    const result = await adapter(octokit).findChanges({
      repository,
      comparison: { baseRef: 'v1', headRef: 'main' },
      pullRequestFields: {
        body: false,
        url: false,
        baseRefName: false,
        headRefName: false,
      },
      pullRequestLimit: 20,
      historyLimit: 100,
      includeChangedFiles: false,
      includeNewContributors: true,
      includeCommits: true,
    })

    expect(result.commits[0]?.associationStatus).toBe('unassociated')
    expect(result.newCommitContributors).toEqual([{ login: 'new-user' }])
    expect(octokit.request).toHaveBeenCalledWith(
      'GET /repos/{owner}/{repo}/commits',
      {
        owner: repository.owner,
        repo: repository.name,
        sha: 'v1',
        author: 'new-user',
        per_page: 1,
      },
    )
    expect(octokit.graphql).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('query findPreviousContributions'),
      expect.objectContaining({
        query0: expect.stringContaining('author:new-user merged:<'),
      }),
    )
  })

  it.each([
    {
      name: 'an earlier merged pull request exists',
      issueCount: 1,
      previousCommits: [] as unknown[],
      historyError: undefined,
      warning: false,
    },
    {
      name: 'an earlier commit is reachable from the base',
      issueCount: 0,
      previousCommits: [{ sha: 'earlier' }],
      historyError: undefined,
      warning: false,
    },
    {
      name: 'commit history cannot be loaded',
      issueCount: 0,
      previousCommits: [] as unknown[],
      historyError: new Error('history unavailable'),
      warning: true,
    },
  ])(
    'does not label a direct commit author new when $name',
    async ({
      issueCount,
      previousCommits,
      historyError,
      warning: shouldWarn,
    }) => {
      const octokit = mockOctokit()
      const warning = vi.fn<Logger['warning']>()
      vi.mocked(octokit.paginate.iterator).mockReturnValue(
        (async function* () {
          yield { data: { commits: [{ sha: 'direct' }] } }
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
                    oid: 'direct',
                    committedDate: '2026-01-02T00:00:00Z',
                    author: { user: { login: 'candidate' } },
                    associatedPullRequests: { totalCount: 0, nodes: [] },
                  },
                ],
              },
            },
          },
        })
        .mockResolvedValueOnce({
          repository: { pullRequests: { nodes: [] } },
        })
        .mockResolvedValueOnce({ author0: { issueCount } })
      if (historyError) {
        vi.mocked(octokit.request).mockRejectedValue(historyError)
      } else {
        vi.mocked(octokit.request).mockResolvedValue({
          data: previousCommits,
        } as never)
      }

      const result = await new GitHubAdapter({
        token: 'token',
        octokit,
        logger: { debug() {}, info() {}, error() {}, warning },
      }).findChanges({
        repository,
        comparison: { baseRef: 'v1', headRef: 'main' },
        pullRequestFields: {
          body: false,
          url: false,
          baseRefName: false,
          headRefName: false,
        },
        pullRequestLimit: 20,
        historyLimit: 100,
        includeChangedFiles: false,
        includeNewContributors: true,
        includeCommits: true,
      })

      expect(result.newCommitContributors).toEqual([])
      expect(octokit.request).toHaveBeenCalledTimes(issueCount > 0 ? 0 : 1)
      expect(warning).toHaveBeenCalledTimes(shouldWarn ? 1 : 0)
    },
  )

  it('checks recent pull requests even when commit associations are already populated', async () => {
    const octokit = mockOctokit()
    const associatedPullRequest = pullRequest(1, 'matching-oid')
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'matching-oid' }] } }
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
                  id: 'commit-id',
                  oid: 'matching-oid',
                  associatedPullRequests: {
                    totalCount: 1,
                    nodes: [associatedPullRequest],
                  },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: { pullRequests: { nodes: [] } },
      })
      .mockResolvedValueOnce({
        repository: { pr0: { stack: null } },
      })

    const result = await adapter(octokit).findChanges(findChangesRequest())

    expect(result.commits[0]?.associationStatus).toBe('associated')
    expect(octokit.graphql).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('findRecentMergedPullRequests'),
      expect.objectContaining({ limit: 5 }),
    )
  })

  it('skips recent pull request recovery for ephemeral pull request refs', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'pull-ref-oid' }] } }
      })() as never,
    )
    vi.mocked(octokit.graphql).mockResolvedValueOnce({
      repository: {
        object: {
          __typename: 'Commit',
          history: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [
              {
                id: 'pull-ref-id',
                oid: 'pull-ref-oid',
                associatedPullRequests: { totalCount: 0, nodes: [] },
              },
            ],
          },
        },
      },
    })

    const result = await adapter(octokit).findChanges(
      findChangesRequest({
        comparison: {
          baseRef: 'base',
          headRef: 'refs/pull/42/merge',
        },
        includeCommits: true,
      }),
    )

    expect(result.commits[0]?.associationStatus).toBe('unresolved')
    expect(octokit.graphql).toHaveBeenCalledTimes(1)
  })

  it('keeps polling until the expected pull request association appears', async () => {
    const octokit = mockOctokit()
    const otherPullRequest = pullRequest(99, 'other-oid')
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'matching-oid' }] } }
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
                  id: 'commit-id',
                  oid: 'matching-oid',
                  associatedPullRequests: {
                    totalCount: 1,
                    nodes: [otherPullRequest],
                  },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          pullRequests: { nodes: [pullRequest(1, 'matching-oid')] },
        },
      })
      .mockResolvedValueOnce({
        repository: { pr0: { stack: null }, pr1: { stack: null } },
      })
      .mockResolvedValueOnce({
        nodes: [
          {
            id: 'commit-id',
            associatedPullRequests: {
              totalCount: 1,
              nodes: [otherPullRequest],
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        nodes: [
          {
            id: 'commit-id',
            associatedPullRequests: {
              totalCount: 1,
              nodes: [pullRequest(1, 'matching-oid')],
            },
          },
        ],
      })

    const result = await adapter(octokit).findChanges(
      findChangesRequest({ includeCommits: true }),
    )

    expect(result.pullRequests.map(({ number }) => number)).toEqual([1])
    expect(octokit.graphql).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('pollCommitAssociations'),
      expect.objectContaining({
        ids: ['commit-id'],
        request: { signal: expect.any(AbortSignal) },
      }),
    )
  })

  it('polls a contradictory merge commit and performs a final sibling refresh', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [{ sha: 'matching-oid' }, { sha: 'sibling-oid' }],
          },
        }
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
                  id: 'commit-id',
                  oid: 'matching-oid',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
                {
                  id: 'sibling-id',
                  oid: 'sibling-oid',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          pullRequests: {
            nodes: [
              pullRequest(2, 'unrelated-oid'),
              pullRequest(1, 'matching-oid'),
            ],
          },
        },
      })
      .mockResolvedValueOnce({
        repository: { pr0: { stack: null } },
      })
      .mockResolvedValueOnce({
        nodes: [
          {
            id: 'commit-id',
            associatedPullRequests: {
              totalCount: 1,
              nodes: [pullRequest(1, 'matching-oid')],
            },
          },
          {
            id: 'sibling-id',
            associatedPullRequests: { totalCount: 0, nodes: [] },
          },
        ],
      })
      .mockResolvedValueOnce({
        nodes: [
          {
            id: 'sibling-id',
            associatedPullRequests: {
              totalCount: 1,
              nodes: [pullRequest(1, 'matching-oid')],
            },
          },
        ],
      })

    const result = await adapter(octokit).findChanges({
      repository,
      comparison: { baseRef: 'base', headRef: 'main' },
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
      includeCommits: true,
    })

    expect(result.pullRequests.map(({ number }) => number)).toEqual([1])
    expect(result.commits[0]).toMatchObject({
      associationStatus: 'associated',
      associatedPullRequests: [
        { number: 1, baseRepository: 'release-drafter/release-drafter' },
      ],
    })
    expect(octokit.graphql).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('findRecentMergedPullRequests'),
      expect.objectContaining({ limit: 5 }),
    )
    expect(octokit.graphql).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('probePullRequestStacks'),
      expect.objectContaining({ number0: 1 }),
    )
    expect(octokit.graphql).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('pollCommitAssociations'),
      expect.objectContaining({
        ids: ['commit-id'],
        request: { signal: expect.any(AbortSignal) },
      }),
    )
    expect(octokit.graphql).toHaveBeenNthCalledWith(
      5,
      expect.stringContaining('pollCommitAssociations'),
      expect.objectContaining({ ids: ['sibling-id'] }),
    )
    expect(octokit.graphql).toHaveBeenCalledTimes(5)
    expect(result.commits[1]).toMatchObject({
      associationStatus: 'associated',
      associatedPullRequests: [
        { number: 1, baseRepository: 'release-drafter/release-drafter' },
      ],
    })
    expect(sleep).toHaveBeenNthCalledWith(1, 15_000)
    expect(sleep).toHaveBeenNthCalledWith(2, 2_500)
  })

  it('leaves commits unresolved when a poll response omits a contradictory merge commit', async () => {
    const octokit = mockOctokit()
    const warning = vi.fn<Logger['warning']>()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [{ sha: 'matching-oid' }, { sha: 'direct-oid' }],
          },
        }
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
                  id: 'commit-id',
                  oid: 'matching-oid',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
                {
                  id: 'direct-id',
                  oid: 'direct-oid',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          pullRequests: { nodes: [pullRequest(1, 'matching-oid')] },
        },
      })
      .mockResolvedValueOnce({ repository: { pr0: { stack: null } } })
      .mockResolvedValueOnce({ nodes: [] })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
      logger: { debug() {}, info() {}, error() {}, warning },
    }).findChanges(findChangesRequest({ includeCommits: true }))

    expect(result.commits[1]?.associationStatus).toBe('unresolved')
    expect(warning).toHaveBeenCalledWith(
      'GitHub omitted 1 contradictory merge commit from the association response. Release Drafter cannot continue polling safely.',
    )
  })

  it('leaves commits unresolved when the final sibling refresh is incomplete', async () => {
    const octokit = mockOctokit()
    const warning = vi.fn<Logger['warning']>()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [{ sha: 'matching-oid' }, { sha: 'sibling-oid' }],
          },
        }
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
                  id: 'commit-id',
                  oid: 'matching-oid',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
                {
                  id: 'sibling-id',
                  oid: 'sibling-oid',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          pullRequests: { nodes: [pullRequest(1, 'matching-oid')] },
        },
      })
      .mockResolvedValueOnce({ repository: { pr0: { stack: null } } })
      .mockResolvedValueOnce({
        nodes: [
          {
            id: 'commit-id',
            associatedPullRequests: {
              totalCount: 1,
              nodes: [pullRequest(1, 'matching-oid')],
            },
          },
        ],
      })
      .mockResolvedValueOnce({ nodes: [] })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
      logger: { debug() {}, info() {}, error() {}, warning },
    }).findChanges(findChangesRequest({ includeCommits: true }))

    expect(result.commits[1]?.associationStatus).toBe('unresolved')
    expect(warning).toHaveBeenCalledWith(
      'GitHub omitted 1 commit from the final association response. Release Drafter cannot safely classify their empty associations.',
    )
  })

  it('leaves unresolved commits unresolved after polling timeout', async () => {
    const octokit = mockOctokit()
    const debug = vi.fn<Logger['debug']>()
    const info = vi.fn<Logger['info']>()
    const warning = vi.fn<Logger['warning']>()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: { commits: [{ sha: 'matching-oid' }, { sha: 'direct-oid' }] },
        }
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
                  id: 'commit-id',
                  oid: 'matching-oid',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
                {
                  id: 'direct-id',
                  oid: 'direct-oid',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          pullRequests: {
            nodes: [pullRequest(1, 'matching-oid')],
          },
        },
      })
      .mockResolvedValueOnce({ repository: { pr0: { stack: null } } })
      .mockResolvedValue({
        nodes: [
          {
            id: 'commit-id',
            oid: 'matching-oid',
            associatedPullRequests: { totalCount: 0, nodes: [] },
          },
          {
            id: 'direct-id',
            oid: 'direct-oid',
            associatedPullRequests: { totalCount: 0, nodes: [] },
          },
        ],
      })

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
      logger: { debug, info, error() {}, warning },
    }).findChanges({
      repository,
      comparison: { baseRef: 'base', headRef: 'main' },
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
      includeCommits: true,
    })

    // It still backfills the exact match despite the timeout
    expect(result.pullRequests.map(({ number }) => number)).toEqual([1])
    expect(result.commits[0]).toMatchObject({
      associationStatus: 'associated',
      associatedPullRequests: [
        { number: 1, baseRepository: 'release-drafter/release-drafter' },
      ],
    })
    // The direct commit stays unresolved while GitHub returns contradictory data.
    expect(result.commits[1]?.associationStatus).toBe('unresolved')
    expect(sleep).toHaveBeenCalledTimes(9)
    expect(sleep).toHaveBeenNthCalledWith(1, 15_000)
    expect(sleep).toHaveBeenLastCalledWith(5_000)
    expect(info).toHaveBeenCalledWith(
      'GitHub returned contradictory pull request data for 1 merge commit. Polling commit associations for up to 60 seconds before classifying individual commits.',
    )
    expect(warning).toHaveBeenCalledWith(
      'GitHub still returned contradictory pull request data after 60 seconds. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.',
    )
    expect(debug).toHaveBeenCalledWith(
      'Refreshing 1 contradictory merge commit association (attempt 9).',
    )
  })

  it('paginates changed files through GraphQL without REST file calls', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'commit' }] } }
      })() as never,
    )
    const pullRequest = {
      number: 7,
      title: 'Change files',
      merged: true,
      baseRepository: {
        nameWithOwner: `${repository.owner}/${repository.name}`,
      },
      associatedPullRequests: undefined,
    }
    vi.mocked(octokit.graphql)
      .mockResolvedValueOnce({
        repository: {
          object: {
            __typename: 'Commit',
            history: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  oid: 'commit',
                  associatedPullRequests: {
                    totalCount: 1,
                    nodes: [pullRequest],
                  },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: { pullRequests: { nodes: [] } },
      })
      .mockResolvedValueOnce({
        repository: { pr0: { stack: null } },
      })
      .mockResolvedValueOnce({
        repository: {
          pr0: {
            files: {
              pageInfo: { hasNextPage: true, endCursor: 'next' },
              nodes: [{ path: 'a.ts' }],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          pullRequest: {
            files: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [{ path: 'b.ts' }],
            },
          },
        },
      })

    const result = await adapter(octokit).findChanges({
      repository,
      comparison: { baseRef: 'base', headRef: 'main' },
      pullRequestFields: {
        body: false,
        url: false,
        baseRefName: false,
        headRefName: false,
      },
      pullRequestLimit: 20,
      historyLimit: 100,
      includeChangedFiles: true,
      includeNewContributors: false,
    })

    expect(result.pullRequests[0]?.changedFiles).toEqual(['a.ts', 'b.ts'])
    expect(octokit.request).not.toHaveBeenCalled()
    expect(octokit.graphql).toHaveBeenCalledWith(
      expect.stringContaining('findPullRequestChangedFiles'),
      expect.objectContaining({ cursor: 'next', number: 7 }),
    )
  })

  it('rejects changed-file pagination without a required end cursor', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.graphql).mockResolvedValueOnce({
      repository: {
        pullRequest: {
          files: {
            pageInfo: { hasNextPage: true, endCursor: null },
            nodes: [{ path: 'partial.ts' }],
          },
        },
      },
    })

    await expect(
      adapter(octokit).findPullRequestChangedFiles({
        repository,
        number: 7,
      }),
    ).rejects.toThrow(
      'Query returned no end cursor for the next pull request file page',
    )
    expect(octokit.graphql).toHaveBeenCalledTimes(1)
  })

  it('stops release pagination at the 1000 release safety cap', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate).mockImplementation((async (
      ...args: unknown[]
    ) => {
      const map = args[2] as (
        response: { data: Array<{ id: number; tag_name: string }> },
        done: () => void,
      ) => Array<{ id: number; tag_name: string }>
      const releases: unknown[] = []
      let stopped = false
      for (let page = 0; page < 11 && !stopped; page++) {
        releases.push(
          ...map(
            {
              data: Array.from({ length: 100 }, (_, index) => ({
                id: page * 100 + index,
                tag_name: `v${page}-${index}`,
              })),
            } as never,
            () => {
              stopped = true
            },
          ),
        )
      }
      return releases as never
    }) as never)
    const releases = await adapter(octokit).listReleases({ repository })
    expect(octokit.paginate).toHaveBeenCalledWith(
      'GET /repos/{owner}/{repo}/releases',
      { owner: repository.owner, repo: repository.name, per_page: 100 },
      expect.any(Function),
    )
    expect(releases).toHaveLength(1000)
    expect(releases.at(-1)?.tagName).toBe('v9-99')
  })

  it('preserves existing release bodies when listing releases', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate).mockResolvedValue([
      {
        id: 10,
        tag_name: 'v1.1.0',
        draft: true,
        body: 'Intro\n\n<!-- release-drafter:start -->\n* Change\n<!-- release-drafter:end -->',
      },
      {
        id: 11,
        tag_name: 'v1.0.0',
        draft: false,
        body: null,
      },
    ] as never)

    const releases = await adapter(octokit).listReleases({ repository })
    expect(releases[0]?.body).toBe(
      'Intro\n\n<!-- release-drafter:start -->\n* Change\n<!-- release-drafter:end -->',
    )
    expect(releases[1]?.body).toBeNull()
  })

  it('preserves legacy create release fields and normalizes the response', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.request).mockResolvedValue({
      data: {
        id: 42,
        tag_name: 'v2',
        name: null,
        target_commitish: 'main',
        html_url: 'https://github.com/o/r/releases/42',
        upload_url: 'https://uploads.github.com/42',
      },
    } as never)
    const release = await adapter(octokit).createRelease({
      repository,
      payload: {
        name: '',
        tag: 'v2',
        body: 'notes',
        targetCommitish: '',
        prerelease: true,
        makeLatest: true,
        draft: false,
      },
    })
    expect(octokit.request).toHaveBeenCalledWith(
      'POST /repos/{owner}/{repo}/releases',
      {
        owner: repository.owner,
        repo: repository.name,
        name: '',
        tag_name: 'v2',
        target_commitish: '',
        body: 'notes',
        draft: false,
        prerelease: true,
        make_latest: 'false',
      },
    )
    expect(release).toMatchObject({
      id: 42,
      tagName: 'v2',
      url: 'https://github.com/o/r/releases/42',
      uploadUrl: 'https://uploads.github.com/42',
    })
  })

  it('falls back on update release fields and omits an empty target', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.request).mockResolvedValue({
      data: {
        id: 43,
        tag_name: 'v2',
        name: 'Existing release',
        target_commitish: 'main',
        html_url: 'https://github.com/o/r/releases/43',
        upload_url: 'https://uploads.github.com/43',
      },
    } as never)

    const release = await adapter(octokit).updateRelease({
      repository,
      release: {
        id: '43',
        tagName: 'v2',
        name: 'Existing release',
      },
      payload: {
        name: '',
        tag: '',
        body: 'updated notes',
        targetCommitish: '',
        prerelease: false,
        makeLatest: true,
        draft: true,
      },
    })

    expect(octokit.request).toHaveBeenCalledWith(
      'PATCH /repos/{owner}/{repo}/releases/{release_id}',
      {
        owner: repository.owner,
        repo: repository.name,
        release_id: 43,
        name: 'Existing release',
        tag_name: 'v2',
        body: 'updated notes',
        draft: true,
        prerelease: false,
        make_latest: 'true',
      },
    )
    expect(release).toMatchObject({
      id: 43,
      tagName: 'v2',
      name: 'Existing release',
      url: 'https://github.com/o/r/releases/43',
      uploadUrl: 'https://uploads.github.com/43',
    })
  })

  it('resolves branch, annotated tag, and pull request refs compatibly', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.graphql)
      .mockResolvedValueOnce({
        repository: { object: { __typename: 'Commit', oid: 'tag-sha' } },
      })
      .mockResolvedValueOnce({
        repository: {
          pullRequest: {
            headRefOid: 'head-sha',
            potentialMergeCommit: { oid: 'merge-sha' },
          },
        },
      })
    const github = adapter(octokit)
    await expect(
      github.resolveCommitish({
        repository,
        commitish: 'refs/heads/feature/test',
      }),
    ).resolves.toBe('feature/test')
    await expect(
      github.resolveCommitish({ repository, commitish: 'refs/tags/v2' }),
    ).resolves.toBe('tag-sha')
    await expect(
      github.resolveCommitish({ repository, commitish: 'refs/pull/42/merge' }),
    ).resolves.toBe('merge-sha')
    expect(octokit.graphql).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('resolveCommitish'),
      expect.objectContaining({ expression: 'refs/tags/v2^{commit}' }),
    )
  })

  it('preserves raw config strings and decodes GHES base64 objects', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.request)
      .mockResolvedValueOnce({ data: 'raw: true\n' } as never)
      .mockResolvedValueOnce({
        data: {
          type: 'file',
          encoding: 'base64',
          content: Buffer.from('ghes: true\n').toString('base64'),
        },
      } as never)
    const github = adapter(octokit)
    await expect(
      github.getRepositoryConfig({
        repository,
        path: '.github/release-drafter.yml',
        ref: 'refs/heads/main',
      }),
    ).resolves.toBe('raw: true\n')
    expect(octokit.request).toHaveBeenNthCalledWith(
      1,
      'GET /repos/{owner}/{repo}/contents/{path}',
      expect.objectContaining({ ref: 'main' }),
    )
    await expect(
      github.getRepositoryConfig({ repository, path: 'config.yml' }),
    ).resolves.toBe('ghes: true\n')
  })

  it('reports null repository config responses clearly', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.request).mockResolvedValue({
      data: null,
      headers: { 'content-type': 'application/json' },
    } as never)
    await expect(
      adapter(octokit).getRepositoryConfig({
        repository,
        path: '.github/release-drafter.yml',
      }),
    ).rejects.toThrow('Fetched content is null, expected a file')
  })
})

describe('GitHub adapter response boundaries', () => {
  it('trims the default branch and rejects missing or blank branches', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.request)
      .mockResolvedValueOnce({ data: { default_branch: ' main ' } } as never)
      .mockResolvedValueOnce({ data: { default_branch: ' ' } } as never)
      .mockResolvedValueOnce({ data: {} } as never)
    const github = adapter(octokit)
    await expect(github.getDefaultBranch(repository)).resolves.toBe('main')
    expect(octokit.request).toHaveBeenCalledWith('GET /repos/{owner}/{repo}', {
      owner: repository.owner,
      repo: repository.name,
    })
    for (let index = 0; index < 2; index++) {
      await expect(github.getDefaultBranch(repository)).rejects.toThrow(
        'GitHub returned a blank default branch',
      )
    }
  })

  it.each([
    [{ title: ' ', base: { ref: 'main' } }, 'blank title'],
    [{ title: 'Valid', base: { ref: ' ' } }, 'blank base branch'],
  ])('rejects invalid pull request validation data', async (data, message) => {
    const octokit = mockOctokit()
    vi.mocked(octokit.request).mockResolvedValue({ data } as never)
    await expect(
      adapter(octokit).getPullRequest({ repository, number: 7 }),
    ).rejects.toThrow(`Pull request #7 returned a ${message}`)
  })

  it.each([
    { repository: null },
    { repository: { object: { __typename: 'Tag' } } },
    { repository: { object: { __typename: 'Commit', history: null } } },
  ])('rejects a comparison head without commit history', async (response) => {
    const octokit = mockOctokit()
    comparisonWithPullRequests(octokit, [])
    vi.mocked(octokit.graphql).mockReset().mockResolvedValueOnce(response)
    await expect(
      adapter(octokit).findChanges(findChangesRequest()),
    ).rejects.toThrow(
      'GitHub GraphQL head ref main did not resolve to a commit',
    )
  })

  it.each([false, true])(
    'rejects missing comparison commits with hasNextPage=%s and no cursor',
    async (hasNextPage) => {
      const octokit = mockOctokit()
      comparisonWithPullRequests(octokit, [])
      vi.mocked(octokit.graphql)
        .mockReset()
        .mockResolvedValueOnce({
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage, endCursor: null },
                nodes: [null, { oid: 'unrelated' }],
              },
            },
          },
        })
      await expect(
        adapter(octokit).findChanges(findChangesRequest()),
      ).rejects.toThrow('did not return data for 1 comparison commits: commit')
      expect(octokit.graphql).toHaveBeenCalledTimes(1)
    },
  )

  it('requires a recent pull request connection for branch comparisons', async () => {
    const octokit = mockOctokit()
    comparisonWithPullRequests(octokit, [null])
    vi.mocked(octokit.graphql).mockResolvedValueOnce({ repository: null })
    await expect(
      adapter(octokit).findChanges(
        findChangesRequest({
          comparison: { baseRef: 'v1', headRef: 'refs/heads/main' },
        }),
      ),
    ).rejects.toThrow('Query returned no recent pull request connection')
    expect(octokit.graphql).toHaveBeenLastCalledWith(
      expect.stringContaining('findRecentMergedPullRequests'),
      expect.objectContaining({ baseRefName: 'main' }),
    )
  })

  it('keeps the pull request number and cause when file discovery fails', async () => {
    const octokit = mockOctokit()
    comparisonWithPullRequests(octokit, [
      {
        number: 7,
        title: 'Change',
        merged: true,
        baseRepository: { nameWithOwner: 'release-drafter/release-drafter' },
      },
    ])
    vi.mocked(octokit.graphql)
      .mockResolvedValueOnce({ repository: { pullRequests: { nodes: [] } } })
      .mockResolvedValueOnce({ repository: { pr0: { stack: null } } })
      .mockResolvedValueOnce({ repository: null })
    await expect(
      adapter(octokit).findChanges(
        findChangesRequest({ includeChangedFiles: true }),
      ),
    ).rejects.toMatchObject({
      message: 'Failed to list changed files for pull request #7.',
      cause: new Error('Query returned no pull request file connection'),
    })
  })

  it('finds new human contributors from their earliest merge and batches searches', async () => {
    const octokit = mockOctokit()
    const pullRequest = (
      number: number,
      login: string,
      mergedAt: string | null,
      type = 'User',
    ) => ({
      number,
      title: `Change ${number}`,
      merged: true,
      mergedAt,
      author: { __typename: type, login },
      baseRepository: { nameWithOwner: 'release-drafter/release-drafter' },
    })
    const pullRequests = Array.from({ length: 21 }, (_, index) =>
      pullRequest(index + 1, `user${index}`, '2026-01-02T00:00:00Z'),
    )
    comparisonWithPullRequests(octokit, [
      ...pullRequests,
      pullRequest(22, 'user0', '2026-01-01T00:00:00Z'),
      pullRequest(23, 'user0', '2026-01-03T00:00:00Z'),
      pullRequest(24, 'automation', '2026-01-01T00:00:00Z', 'Bot'),
      pullRequest(25, 'undated', null),
    ])
    vi.mocked(octokit.graphql)
      .mockResolvedValueOnce({ repository: { pullRequests: { nodes: [] } } })
      .mockResolvedValueOnce({ repository: {} })
      .mockResolvedValueOnce(
        Object.fromEntries(
          Array.from({ length: 20 }, (_, index) => [
            `author${index}`,
            { issueCount: index === 1 ? 1 : 0 },
          ]),
        ),
      )
      .mockResolvedValueOnce({ author0: { issueCount: 0 } })
    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
      contributorConcurrency: 1,
    }).findChanges(findChangesRequest({ includeNewContributors: true }))
    expect(result.newContributorLogins).toEqual(
      new Set(
        Array.from({ length: 21 }, (_, index) => `user${index}`).filter(
          (login) => login !== 'user1',
        ),
      ),
    )
    expect(octokit.graphql).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('findPreviousContributions'),
      expect.objectContaining({
        query0:
          'repo:release-drafter/release-drafter is:pr is:merged author:user0 merged:<2026-01-01T00:00:00Z',
      }),
    )
    expect(octokit.graphql).toHaveBeenNthCalledWith(
      5,
      expect.stringContaining('findPreviousContributions'),
      {
        query0:
          'repo:release-drafter/release-drafter is:pr is:merged author:user20 merged:<2026-01-02T00:00:00Z',
      },
    )
  })

  it.each([
    ['refs/tags/missing', { repository: { object: { __typename: 'Tag' } } }],
    ['refs/pull/7/head', { repository: { pullRequest: {} } }],
    ['refs/pull/7/merge', { repository: null }],
  ])(
    'warns and falls back when %s cannot resolve',
    async (commitish, response) => {
      const octokit = mockOctokit()
      vi.mocked(octokit.graphql).mockResolvedValueOnce(response)
      const logger = {
        debug: vi.fn<(message: string) => void>(),
        info: vi.fn<(message: string) => void>(),
        warning: vi.fn<(message: string | Error) => void>(),
        error: vi.fn<(message: string | Error) => void>(),
      }
      const github = new GitHubAdapter({ token: 'token', octokit, logger })
      await expect(
        github.resolveCommitish({ repository, commitish }),
      ).resolves.toBe('')
      expect(logger.warning).toHaveBeenCalledWith(
        `GitHub could not resolve ${commitish} to a commit SHA. Release Drafter will use the default branch.`,
      )
    },
  )

  it('warns about malformed pull refs without querying GitHub', async () => {
    const octokit = mockOctokit()
    const logger = {
      debug: vi.fn<(message: string) => void>(),
      info: vi.fn<(message: string) => void>(),
      warning: vi.fn<(message: string | Error) => void>(),
      error: vi.fn<(message: string | Error) => void>(),
    }
    const github = new GitHubAdapter({ token: 'token', octokit, logger })
    await expect(
      github.resolveCommitish({ repository, commitish: 'refs/pull/7/other' }),
    ).resolves.toBe('')
    expect(logger.warning).toHaveBeenCalledWith(
      expect.stringContaining('is not a supported pull request ref'),
    )
    expect(octokit.graphql).not.toHaveBeenCalled()
  })

  it.each([
    [{ data: [], headers: {} }, 'directory (array)'],
    [
      { data: 'not raw', headers: { 'content-type': 'application/json' } },
      'wrong content-type',
    ],
    [{ data: { type: 'symlink', content: 'target' } }, 'wrong type (symlink)'],
    [{ data: { type: 'file' } }, 'not a string'],
  ])(
    'rejects non-file repository config responses',
    async (response, message) => {
      const octokit = mockOctokit()
      vi.mocked(octokit.request).mockResolvedValueOnce(response as never)
      await expect(
        adapter(octokit).getRepositoryConfig({
          repository,
          path: 'config.yml',
        }),
      ).rejects.toThrow(message)
    },
  )

  it('reports repository config transport failures', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.request).mockRejectedValueOnce(
      new Error('connection lost'),
    )
    await expect(
      adapter(octokit).getRepositoryConfig({ repository, path: 'config.yml' }),
    ).rejects.toThrow('Failed to fetch config from repo: connection lost')

    vi.mocked(octokit.request).mockRejectedValueOnce('socket hang up')
    await expect(
      adapter(octokit).getRepositoryConfig({ repository, path: 'config.yml' }),
    ).rejects.toThrow('Failed to fetch config from repo: socket hang up')
  })

  it.each([
    ['changedFilesConcurrency', 0],
    ['changedFilesConcurrency', -1],
    ['changedFilesConcurrency', 1.5],
    ['contributorConcurrency', 0],
    ['contributorConcurrency', Number.NaN],
  ] as const)(
    'validates %s eagerly in the constructor (%s)',
    (option, value) => {
      expect(
        () => new GitHubAdapter({ token: 'token', [option]: value }),
      ).toThrow(`${option} must be a positive safe integer`)
    },
  )

  it('hydrates comparison commits in batches via nodes(ids) when node_id is present', async () => {
    const octokit = mockOctokit()
    const totalCommits = 55
    const compareCommits = Array.from({ length: totalCommits }, (_, index) => ({
      sha: `sha-${index}`,
      node_id: `C_node_${index}`,
    }))
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: compareCommits } }
      })() as never,
    )
    vi.mocked(octokit.graphql).mockImplementation((async (
      query: string,
      variables?: Record<string, unknown>,
    ) => {
      if (query.includes('hydrateComparisonCommitsByIds')) {
        const ids = (variables?.ids as string[]) ?? []
        return {
          nodes: [
            ...ids.map((id) => {
              const index = id.replace('C_node_', '')
              return {
                __typename: 'Commit',
                id,
                oid: `sha-${index}`,
                associatedPullRequests: { totalCount: 0, nodes: [] },
              }
            }),
            { __typename: 'Tag', id: 'tag-ignored', oid: 'sha-0' },
          ],
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return { repository: { pullRequests: { nodes: [] } } }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    }) as never)

    const result = await adapter(octokit).findChanges(
      findChangesRequest({ pullRequestLimit: 12 }),
    )

    expect(result.commits.map((c) => c.oid)).toEqual(
      compareCommits.map((c) => c.sha),
    )
    const hydrationCalls = vi
      .mocked(octokit.graphql)
      .mock.calls.filter(([query]) =>
        String(query).includes('hydrateComparisonCommitsByIds'),
      )
    expect(hydrationCalls).toHaveLength(2)
    expect(hydrationCalls[0]?.[1]).toMatchObject({
      ids: compareCommits.slice(0, 50).map((c) => c.node_id),
      pullRequestLimit: 12,
    })
    expect(hydrationCalls[1]?.[1]).toMatchObject({
      ids: compareCommits.slice(50).map((c) => c.node_id),
      pullRequestLimit: 12,
    })
  })

  it('batches page 1 of changed files across multiple PRs and paginates only PRs with more pages', async () => {
    const octokit = mockOctokit()
    const prCount = 22
    const prs = Array.from({ length: prCount }, (_, index) => ({
      number: index + 1,
      title: `PR ${index + 1}`,
      merged: true,
      baseRepository: { nameWithOwner: 'release-drafter/release-drafter' },
    }))
    comparisonWithPullRequests(octokit, prs)
    vi.mocked(octokit.graphql)
      .mockResolvedValueOnce({ repository: { pullRequests: { nodes: [] } } })
      .mockImplementation((async (
        query: string,
        variables?: Record<string, unknown>,
      ) => {
        if (query.includes('query probePullRequestStacks')) {
          return { repository: {} }
        }
        if (query.includes('query findPullRequestsChangedFiles')) {
          const repositoryData: Record<string, unknown> = {}
          for (const [key, value] of Object.entries(variables ?? {})) {
            const match = /^number(\d+)$/.exec(key)
            if (!match) continue
            const number = Number(value)
            repositoryData[`pr${match[1]}`] = {
              files: {
                pageInfo:
                  number === 2
                    ? { hasNextPage: true, endCursor: 'cursor-pr-2' }
                    : { hasNextPage: false, endCursor: null },
                nodes: [{ path: `src/pr-${number}-a.ts` }],
              },
            }
          }
          return { repository: repositoryData }
        }
        if (query.includes('findPullRequestChangedFiles')) {
          return {
            repository: {
              pullRequest: {
                files: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [{ path: 'src/pr-2-b.ts' }],
                },
              },
            },
          }
        }
        throw new Error(`Unexpected GraphQL query: ${query}`)
      }) as never)

    const result = await adapter(octokit).findChanges(
      findChangesRequest({ includeChangedFiles: true }),
    )

    expect(result.pullRequests).toHaveLength(prCount)
    expect(
      result.pullRequests.find((pr) => pr.number === 1)?.changedFiles,
    ).toEqual(['src/pr-1-a.ts'])
    expect(
      result.pullRequests.find((pr) => pr.number === 2)?.changedFiles,
    ).toEqual(['src/pr-2-a.ts', 'src/pr-2-b.ts'])
    expect(
      result.pullRequests.find((pr) => pr.number === 22)?.changedFiles,
    ).toEqual(['src/pr-22-a.ts'])

    const batchedCalls = vi
      .mocked(octokit.graphql)
      .mock.calls.filter(([query]) =>
        String(query).includes('query findPullRequestsChangedFiles'),
      )
    const singleCalls = vi
      .mocked(octokit.graphql)
      .mock.calls.filter(([query]) =>
        String(query).includes('query findPullRequestChangedFiles'),
      )
    expect(batchedCalls).toHaveLength(2)
    expect(singleCalls).toHaveLength(1)
    expect(singleCalls[0]?.[1]).toMatchObject({
      number: 2,
      cursor: 'cursor-pr-2',
    })
  })

  it('reports pull request errors when batched changed-files responses omit file connections or cursors', async () => {
    const octokit = mockOctokit()
    comparisonWithPullRequests(octokit, [
      {
        number: 1,
        title: 'PR 1',
        merged: true,
        baseRepository: { nameWithOwner: 'release-drafter/release-drafter' },
      },
      {
        number: 2,
        title: 'PR 2',
        merged: true,
        baseRepository: { nameWithOwner: 'release-drafter/release-drafter' },
      },
    ])
    vi.mocked(octokit.graphql)
      .mockResolvedValueOnce({ repository: { pullRequests: { nodes: [] } } })
      .mockResolvedValueOnce({ repository: {} })
      .mockResolvedValueOnce({
        repository: {
          pr0: {
            files: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [{ path: 'a.ts' }],
            },
          },
          pr1: null,
        },
      })

    await expect(
      adapter(octokit).findChanges(
        findChangesRequest({ includeChangedFiles: true }),
      ),
    ).rejects.toMatchObject({
      message: 'Failed to list changed files for pull request #2.',
      cause: new Error('Query returned no pull request file connection'),
    })

    const octokitMissingCursor = mockOctokit()
    comparisonWithPullRequests(octokitMissingCursor, [
      {
        number: 1,
        title: 'PR 1',
        merged: true,
        baseRepository: { nameWithOwner: 'release-drafter/release-drafter' },
      },
      {
        number: 2,
        title: 'PR 2',
        merged: true,
        baseRepository: { nameWithOwner: 'release-drafter/release-drafter' },
      },
    ])
    vi.mocked(octokitMissingCursor.graphql)
      .mockResolvedValueOnce({ repository: { pullRequests: { nodes: [] } } })
      .mockResolvedValueOnce({ repository: {} })
      .mockResolvedValueOnce({
        repository: {
          pr0: {
            files: {
              pageInfo: { hasNextPage: true, endCursor: null },
              nodes: [{ path: 'a.ts' }],
            },
          },
          pr1: {
            files: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [{ path: 'b.ts' }],
            },
          },
        },
      })

    await expect(
      adapter(octokitMissingCursor).findChanges(
        findChangesRequest({ includeChangedFiles: true }),
      ),
    ).rejects.toMatchObject({
      message: 'Failed to list changed files for pull request #1.',
      cause: new Error(
        'Query returned no end cursor for the next pull request file page',
      ),
    })
  })

  it('passes clamped pullRequestLimit to pollCommitAssociations', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'matching-oid' }] } }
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
                  id: 'commit-id',
                  oid: 'matching-oid',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          pullRequests: { nodes: [pullRequest(1, 'matching-oid')] },
        },
      })
      .mockResolvedValueOnce({ repository: { pr0: { stack: null } } })
      .mockResolvedValueOnce({
        nodes: [
          {
            id: 'commit-id',
            associatedPullRequests: {
              totalCount: 1,
              nodes: [pullRequest(1, 'matching-oid')],
            },
          },
        ],
      })

    await adapter(octokit).findChanges(
      findChangesRequest({ includeCommits: true, pullRequestLimit: 250 }),
    )

    expect(octokit.graphql).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('pollCommitAssociations'),
      expect.objectContaining({
        ids: ['commit-id'],
        pullRequestLimit: 100,
      }),
    )
  })

  it('runs changed-file and contributor lookups concurrently and deduplicates PR and commit searches', async () => {
    const octokit = mockOctokit()
    let activeEnrichment = 0
    let maxActiveEnrichment = 0
    const releaseGates: Array<() => void> = []
    const waitAtBarrier = async () => {
      activeEnrichment += 1
      maxActiveEnrichment = Math.max(maxActiveEnrichment, activeEnrichment)
      await new Promise<void>((resolve) => {
        releaseGates.push(resolve)
        if (releaseGates.length === 2) {
          for (const release of releaseGates) release()
        }
      })
      activeEnrichment -= 1
    }

    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [
              { sha: 'pr-sha' },
              { sha: 'same-time-direct' },
              { sha: 'later-direct' },
              { sha: 'only-direct' },
            ],
          },
        }
      })() as never,
    )
    vi.mocked(octokit.graphql).mockImplementation((async (query: string) => {
      if (query.includes('hydrateComparisonCommits')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    oid: 'pr-sha',
                    associatedPullRequests: {
                      totalCount: 1,
                      nodes: [
                        {
                          number: 1,
                          title: 'PR 1',
                          merged: true,
                          mergedAt: '2026-01-02T00:00:00Z',
                          author: { __typename: 'User', login: 'alice' },
                          baseRepository: {
                            nameWithOwner: 'release-drafter/release-drafter',
                          },
                        },
                        {
                          number: 2,
                          title: 'PR 2',
                          merged: true,
                          mergedAt: '2026-01-01T00:00:00Z',
                          author: { __typename: 'User', login: 'bob' },
                          baseRepository: {
                            nameWithOwner: 'release-drafter/release-drafter',
                          },
                        },
                      ],
                    },
                  },
                  {
                    oid: 'same-time-direct',
                    committedDate: '2026-01-02T00:00:00Z',
                    author: { user: { login: 'alice' } },
                    associatedPullRequests: { totalCount: 0, nodes: [] },
                  },
                  {
                    oid: 'later-direct',
                    committedDate: '2026-01-05T00:00:00Z',
                    author: { user: { login: 'bob' } },
                    associatedPullRequests: { totalCount: 0, nodes: [] },
                  },
                  {
                    oid: 'only-direct',
                    committedDate: '2026-01-03T00:00:00Z',
                    author: { user: { login: 'carol' } },
                    associatedPullRequests: { totalCount: 0, nodes: [] },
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
      if (query.includes('probePullRequestStacks')) {
        return { repository: {} }
      }
      if (query.includes('findPullRequestsChangedFiles')) {
        await waitAtBarrier()
        return {
          repository: {
            pr0: {
              files: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [{ path: 'src/1.ts' }],
              },
            },
            pr1: {
              files: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [{ path: 'src/2.ts' }],
              },
            },
          },
        }
      }
      if (query.includes('findPreviousContributions')) {
        await waitAtBarrier()
        return {
          author0: { issueCount: 0 },
          author1: { issueCount: 0 },
          author2: { issueCount: 0 },
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    }) as never)
    vi.mocked(octokit.request).mockResolvedValue({ data: [] } as never)

    const result = await adapter(octokit).findChanges(
      findChangesRequest({
        includeChangedFiles: true,
        includeNewContributors: true,
        includeCommits: true,
      }),
    )

    expect(maxActiveEnrichment).toBe(2)
    expect(result.newContributorLogins).toEqual(new Set(['alice', 'bob']))
    expect(result.newCommitContributors).toEqual([
      { login: 'alice' },
      { login: 'carol' },
    ])
    const contributionSearches = vi
      .mocked(octokit.graphql)
      .mock.calls.filter(([query]) =>
        String(query).includes('findPreviousContributions'),
      )
    expect(contributionSearches).toHaveLength(1)
    // alice (deduplicated), bob (PR only; later direct commit skipped), carol (direct commit)
    expect(
      Object.keys(
        (contributionSearches[0]?.[1] as Record<string, unknown>) ?? {},
      ),
    ).toEqual(['query0', 'query1', 'query2'])
  })

  it('caps nodes(ids) commit hydration batch size by historyLimit and GraphQL node budget', async () => {
    const octokitSmallHistory = mockOctokit()
    const twelveCommits = Array.from({ length: 12 }, (_, index) => ({
      sha: `sha-${index}`,
      node_id: ` C_node_${index} `,
    }))
    vi.mocked(octokitSmallHistory.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: twelveCommits } }
      })() as never,
    )
    vi.mocked(octokitSmallHistory.graphql).mockImplementation((async (
      query: string,
      variables?: Record<string, unknown>,
    ) => {
      if (query.includes('hydrateComparisonCommitsByIds')) {
        const ids = (variables?.ids as string[]) ?? []
        return {
          nodes: ids.map((id) => ({
            __typename: 'Commit',
            id,
            oid: `sha-${id.replace('C_node_', '')}`,
            associatedPullRequests: { totalCount: 0, nodes: [] },
          })),
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return { repository: { pullRequests: { nodes: [] } } }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    }) as never)

    const smallHistoryResult = await adapter(octokitSmallHistory).findChanges(
      findChangesRequest({ historyLimit: 5, pullRequestLimit: 20 }),
    )
    expect(smallHistoryResult.commits).toHaveLength(12)
    const smallHistoryBatches = vi
      .mocked(octokitSmallHistory.graphql)
      .mock.calls.filter(([query]) =>
        String(query).includes('hydrateComparisonCommitsByIds'),
      )
      .map(([, variables]) => (variables as { ids: string[] }).ids)
    expect(smallHistoryBatches.map((ids) => ids.length)).toEqual([5, 5, 2])
    expect(smallHistoryBatches[0]?.[0]).toBe('C_node_0')

    const octokitHighPrLimit = mockOctokit()
    const fiftyCommits = Array.from({ length: 50 }, (_, index) => ({
      sha: `sha-${index}`,
      node_id: `C_node_${index}`,
    }))
    vi.mocked(octokitHighPrLimit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: fiftyCommits } }
      })() as never,
    )
    vi.mocked(octokitHighPrLimit.graphql).mockImplementation((async (
      query: string,
      variables?: Record<string, unknown>,
    ) => {
      if (query.includes('hydrateComparisonCommitsByIds')) {
        const ids = (variables?.ids as string[]) ?? []
        return {
          nodes: ids.map((id) => ({
            __typename: 'Commit',
            id,
            oid: `sha-${id.replace('C_node_', '')}`,
            associatedPullRequests: { totalCount: 0, nodes: [] },
          })),
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return { repository: { pullRequests: { nodes: [] } } }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    }) as never)

    const highPrLimitResult = await adapter(octokitHighPrLimit).findChanges(
      findChangesRequest({ historyLimit: 100, pullRequestLimit: 100 }),
    )
    expect(highPrLimitResult.commits).toHaveLength(50)
    const highPrBatches = vi
      .mocked(octokitHighPrLimit.graphql)
      .mock.calls.filter(([query]) =>
        String(query).includes('hydrateComparisonCommitsByIds'),
      )
      .map(([, variables]) => (variables as { ids: string[] }).ids.length)
    expect(highPrBatches).toEqual([44, 6])
  })

  it('caps pollCommitAssociations batch size to stay within the GraphQL node budget when pullRequestLimit is 100', async () => {
    const octokit = mockOctokit()
    const fiftyCommits = Array.from({ length: 50 }, (_, index) => ({
      sha: `sha-${index}`,
      node_id: `C_node_${index}`,
    }))
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: fiftyCommits } }
      })() as never,
    )
    vi.mocked(octokit.graphql).mockImplementation((async (
      query: string,
      variables?: Record<string, unknown>,
    ) => {
      if (query.includes('hydrateComparisonCommitsByIds')) {
        const ids = (variables?.ids as string[]) ?? []
        return {
          nodes: ids.map((id) => {
            const index = id.replace('C_node_', '')
            return {
              __typename: 'Commit',
              id,
              oid: `sha-${index}`,
              associatedPullRequests:
                index === '0'
                  ? {
                      totalCount: 1,
                      nodes: [pullRequest(1, 'sha-0')],
                    }
                  : { totalCount: 0, nodes: [] },
            }
          }),
        }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return {
          repository: {
            pullRequests: { nodes: [pullRequest(1, 'sha-0')] },
          },
        }
      }
      if (query.includes('probePullRequestStacks')) {
        return { repository: { pr0: { stack: null } } }
      }
      if (query.includes('pollCommitAssociations')) {
        const ids = (variables?.ids as string[]) ?? []
        return {
          nodes: ids.map((id) => ({
            id,
            associatedPullRequests: { totalCount: 0, nodes: [] },
          })),
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    }) as never)

    await adapter(octokit).findChanges(
      findChangesRequest({
        includeCommits: true,
        historyLimit: 100,
        pullRequestLimit: 100,
      }),
    )

    const pollBatches = vi
      .mocked(octokit.graphql)
      .mock.calls.filter(([query]) =>
        String(query).includes('pollCommitAssociations'),
      )
      .map(([, variables]) => (variables as { ids: string[] }).ids.length)
    // 49 unresolved sibling commits refreshed in chunks of at most 44
    expect(pollBatches).toEqual([44, 5])
  })

  it('recovers partial null or non-Commit nodes via history fallback and skips nodes(ids) for whitespace node_id', async () => {
    const octokitFallback = mockOctokit()
    vi.mocked(octokitFallback.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [
              { sha: 'sha-1', node_id: 'C_1' },
              { sha: 'sha-2', node_id: 'C_2' },
              { sha: 'sha-3', node_id: 'C_3' },
            ],
          },
        }
      })() as never,
    )
    vi.mocked(octokitFallback.graphql).mockImplementation((async (
      query: string,
    ) => {
      if (query.includes('hydrateComparisonCommitsByIds')) {
        return {
          nodes: [
            {
              __typename: 'Commit',
              id: 'C_1',
              oid: 'sha-1',
              associatedPullRequests: { totalCount: 0, nodes: [] },
            },
            null,
            { __typename: 'Tree', id: 'C_3', oid: 'sha-3' },
          ],
        }
      }
      if (query.includes('hydrateComparisonCommits(')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_2',
                    oid: 'sha-2',
                    associatedPullRequests: { totalCount: 0, nodes: [] },
                  },
                  {
                    id: 'C_3',
                    oid: 'sha-3',
                    associatedPullRequests: { totalCount: 0, nodes: [] },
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
      throw new Error(`Unexpected GraphQL query: ${query}`)
    }) as never)

    const fallbackResult =
      await adapter(octokitFallback).findChanges(findChangesRequest())
    expect(fallbackResult.commits.map((commit) => commit.oid)).toEqual([
      'sha-1',
      'sha-2',
      'sha-3',
    ])

    const octokitStillMissing = mockOctokit()
    vi.mocked(octokitStillMissing.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: { commits: [{ sha: 'sha-missing', node_id: 'C_missing' }] },
        }
      })() as never,
    )
    vi.mocked(octokitStillMissing.graphql)
      .mockResolvedValueOnce({ nodes: [null] })
      .mockResolvedValueOnce({
        repository: {
          object: {
            __typename: 'Commit',
            history: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [],
            },
          },
        },
      })
    await expect(
      adapter(octokitStillMissing).findChanges(findChangesRequest()),
    ).rejects.toThrow(
      'GitHub GraphQL did not return data for 1 comparison commits: sha-missing',
    )

    const octokitBlankNodeId = mockOctokit()
    vi.mocked(octokitBlankNodeId.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [
              { sha: 'sha-a', node_id: '   ' },
              { sha: 'sha-b', node_id: 'C_b' },
            ],
          },
        }
      })() as never,
    )
    vi.mocked(octokitBlankNodeId.graphql)
      .mockResolvedValueOnce({
        repository: {
          object: {
            __typename: 'Commit',
            history: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  id: 'C_a',
                  oid: 'sha-a',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
                {
                  id: 'C_b',
                  oid: 'sha-b',
                  associatedPullRequests: { totalCount: 0, nodes: [] },
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({ repository: { pullRequests: { nodes: [] } } })

    const blankResult =
      await adapter(octokitBlankNodeId).findChanges(findChangesRequest())
    expect(blankResult.commits.map((commit) => commit.oid)).toEqual([
      'sha-a',
      'sha-b',
    ])
    expect(
      vi
        .mocked(octokitBlankNodeId.graphql)
        .mock.calls.some(([query]) =>
          String(query).includes('hydrateComparisonCommitsByIds'),
        ),
    ).toBe(false)
  })

  it('wraps GraphQL path errors and transport rejections for batched changed-file queries', async () => {
    const twoPullRequests = [
      {
        number: 10,
        title: 'PR 10',
        merged: true,
        baseRepository: { nameWithOwner: 'release-drafter/release-drafter' },
      },
      {
        number: 20,
        title: 'PR 20',
        merged: true,
        baseRepository: { nameWithOwner: 'release-drafter/release-drafter' },
      },
    ]

    const graphqlError = Object.assign(new Error('Could not resolve PR'), {
      errors: [
        { message: 'ignored', path: ['viewer'] },
        { message: 'Not found', path: ['repository', 'pr1'] },
      ],
    })
    const graphqlErrorOctokit = mockOctokit()
    comparisonWithPullRequests(graphqlErrorOctokit, twoPullRequests)
    vi.mocked(graphqlErrorOctokit.graphql)
      .mockResolvedValueOnce({ repository: { pullRequests: { nodes: [] } } })
      .mockResolvedValueOnce({ repository: {} })
      .mockRejectedValueOnce(graphqlError)
    await expect(
      adapter(graphqlErrorOctokit).findChanges(
        findChangesRequest({ includeChangedFiles: true }),
      ),
    ).rejects.toMatchObject({
      message: 'Failed to list changed files for pull request #20.',
      cause: graphqlError,
    })

    const multiGraphqlError = Object.assign(
      new Error('Could not resolve PRs'),
      {
        errors: [
          { message: 'Not found', path: ['repository', 'pr0'] },
          { message: 'Not found', path: ['repository', 'pr1'] },
        ],
      },
    )
    const multiGraphqlOctokit = mockOctokit()
    comparisonWithPullRequests(multiGraphqlOctokit, twoPullRequests)
    vi.mocked(multiGraphqlOctokit.graphql)
      .mockResolvedValueOnce({ repository: { pullRequests: { nodes: [] } } })
      .mockResolvedValueOnce({ repository: {} })
      .mockRejectedValueOnce(multiGraphqlError)
    await expect(
      adapter(multiGraphqlOctokit).findChanges(
        findChangesRequest({ includeChangedFiles: true }),
      ),
    ).rejects.toMatchObject({
      message: 'Failed to list changed files for pull requests #10, #20.',
      cause: multiGraphqlError,
    })

    const transportError = new Error('socket hang up')
    const transportOctokit = mockOctokit()
    comparisonWithPullRequests(transportOctokit, twoPullRequests)
    vi.mocked(transportOctokit.graphql)
      .mockResolvedValueOnce({ repository: { pullRequests: { nodes: [] } } })
      .mockResolvedValueOnce({ repository: {} })
      .mockRejectedValueOnce(transportError)
    await expect(
      adapter(transportOctokit).findChanges(
        findChangesRequest({ includeChangedFiles: true }),
      ),
    ).rejects.toMatchObject({
      message: 'Failed to list changed files for pull requests #10, #20.',
      cause: transportError,
    })
  })

  it('recovers partial data.nodes from NOT_FOUND GraphQL errors via history fallback and rethrows other errors', async () => {
    const octokitPartial = mockOctokit()
    vi.mocked(octokitPartial.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            commits: [
              { sha: 'sha-1', node_id: 'C_1' },
              { sha: 'sha-2', node_id: 'C_missing' },
            ],
          },
        }
      })() as never,
    )
    vi.mocked(octokitPartial.graphql).mockImplementation((async (
      query: string,
    ) => {
      if (query.includes('hydrateComparisonCommitsByIds')) {
        throw Object.assign(new Error('Could not resolve to a node'), {
          errors: [
            {
              type: 'NOT_FOUND',
              path: ['nodes', 1],
              message:
                'Could not resolve to a node with the global id of C_missing',
            },
          ],
          data: {
            nodes: [
              {
                __typename: 'Commit',
                id: 'C_1',
                oid: 'sha-1',
                associatedPullRequests: { totalCount: 0, nodes: [] },
              },
              null,
            ],
          },
        })
      }
      if (query.includes('hydrateComparisonCommits(')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: 'C_2',
                    oid: 'sha-2',
                    associatedPullRequests: { totalCount: 0, nodes: [] },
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
      throw new Error(`Unexpected GraphQL query: ${query}`)
    }) as never)

    const recovered =
      await adapter(octokitPartial).findChanges(findChangesRequest())
    expect(recovered.commits.map((commit) => commit.oid)).toEqual([
      'sha-1',
      'sha-2',
    ])

    const octokitForbidden = mockOctokit()
    vi.mocked(octokitForbidden.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'sha-1', node_id: 'C_1' }] } }
      })() as never,
    )
    const forbiddenError = Object.assign(new Error('Forbidden'), {
      errors: [{ type: 'FORBIDDEN', path: ['nodes', 0], message: 'Forbidden' }],
      data: { nodes: [null] },
    })
    vi.mocked(octokitForbidden.graphql).mockRejectedValueOnce(forbiddenError)
    await expect(
      adapter(octokitForbidden).findChanges(findChangesRequest()),
    ).rejects.toBe(forbiddenError)
  })

  it('paginates linked issues across multiple pages, recovers partial FORBIDDEN nodes, and rejects missing endCursor', async () => {
    const warnings: string[] = []
    const page2Cursors: unknown[] = []
    const warnLogger: Logger = {
      debug() {},
      info() {},
      warning(message) {
        warnings.push(String(message))
      },
      error() {},
    }

    const octokit = mockOctokit()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'sha-1', node_id: 'C_1' }] } }
      })() as never,
    )
    vi.mocked(octokit.graphql).mockImplementation((async (
      query: string,
      variables?: Record<string, unknown>,
    ) => {
      if (query.includes('hydrateComparisonCommitsByIds')) {
        return {
          nodes: [
            {
              __typename: 'Commit',
              id: 'C_1',
              oid: 'sha-1',
              associatedPullRequests: {
                totalCount: 1,
                nodes: [pullRequest(10, 'sha-1')],
              },
            },
          ],
        }
      }
      if (query.includes('probePullRequestStacks')) {
        return { repository: { pr0: { stack: null } } }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return { repository: { pullRequests: { nodes: [] } } }
      }
      if (query.includes('findPullRequestsLinkedIssues')) {
        throw Object.assign(new Error('Resource not accessible'), {
          errors: [
            {
              type: 'FORBIDDEN',
              path: [
                'repository',
                'pr0',
                'closingIssuesReferences',
                'nodes',
                1,
              ],
              message: 'Forbidden',
            },
          ],
          data: {
            repository: {
              pr0: {
                closingIssuesReferences: {
                  pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
                  nodes: [
                    {
                      number: 101,
                      title: 'Page 1 issue',
                      url: 'https://github.com/release-drafter/release-drafter/issues/101',
                      repository: {
                        nameWithOwner: 'release-drafter/release-drafter',
                      },
                      labels: { nodes: [] },
                    },
                    null,
                  ],
                },
              },
            },
          },
        })
      }
      if (query.includes('findPullRequestLinkedIssues')) {
        page2Cursors.push(variables?.cursor)
        throw Object.assign(new Error('Not found'), {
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
              message: 'Not found',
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
                      number: 102,
                      title: 'Page 2 issue',
                      url: 'https://github.com/release-drafter/release-drafter/issues/102',
                      repository: {
                        nameWithOwner: 'release-drafter/release-drafter',
                      },
                      labels: { nodes: [] },
                    },
                  ],
                },
              },
            },
          },
        })
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    }) as never)

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
      logger: warnLogger,
    }).findChanges(
      findChangesRequest({
        includeLinkedIssues: true,
        issueFields: { body: false, url: true },
      }),
    )

    expect(page2Cursors).toEqual(['cursor-1'])
    expect(
      result.pullRequests[0].linkedIssues?.map((issue) => issue.number),
    ).toEqual([101, 102])
    expect(warnings).toHaveLength(2)
    expect(warnings[0]).toContain(
      'Skipped 1 inaccessible or incomplete linked issue',
    )

    const octokitBadCursor = mockOctokit()
    vi.mocked(octokitBadCursor.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'sha-1', node_id: 'C_1' }] } }
      })() as never,
    )
    vi.mocked(octokitBadCursor.graphql).mockImplementation((async (
      query: string,
    ) => {
      if (query.includes('hydrateComparisonCommitsByIds')) {
        return {
          nodes: [
            {
              __typename: 'Commit',
              id: 'C_1',
              oid: 'sha-1',
              associatedPullRequests: {
                totalCount: 1,
                nodes: [pullRequest(10, 'sha-1')],
              },
            },
          ],
        }
      }
      if (query.includes('probePullRequestStacks')) {
        return { repository: { pr0: { stack: null } } }
      }
      if (query.includes('findRecentMergedPullRequests')) {
        return { repository: { pullRequests: { nodes: [] } } }
      }
      if (query.includes('findPullRequestsLinkedIssues')) {
        return {
          repository: {
            pr0: {
              closingIssuesReferences: {
                pageInfo: { hasNextPage: true, endCursor: null },
                nodes: [],
              },
            },
          },
        }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    }) as never)

    await expect(
      adapter(octokitBadCursor).findChanges(
        findChangesRequest({ includeLinkedIssues: true }),
      ),
    ).rejects.toThrow('Failed to list linked issues for pull request #10.')
  })

  it('omits unresolved commits with a warning when association polling lacks node IDs', async () => {
    const warnings: string[] = []
    const warnLogger: Logger = {
      debug() {},
      info() {},
      warning(message) {
        warnings.push(String(message))
      },
      error() {},
    }
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield { data: { commits: [{ sha: 'merge-sha' }] } }
      })() as never,
    )
    vi.mocked(octokit.graphql).mockImplementation((async (query: string) => {
      if (query.includes('hydrateComparisonCommits(')) {
        return {
          repository: {
            object: {
              __typename: 'Commit',
              history: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    oid: 'merge-sha',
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
            pullRequests: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [pullRequest(77, 'merge-sha')],
            },
          },
        }
      }
      if (query.includes('probePullRequestStacks')) {
        return { repository: { pr0: { stack: null } } }
      }
      throw new Error(`Unexpected GraphQL query: ${query}`)
    }) as never)

    const result = await new GitHubAdapter({
      token: 'token',
      octokit,
      logger: warnLogger,
    }).findChanges(findChangesRequest({ includeCommits: true }))

    expect(result.pullRequests.map((pr) => pr.number)).toEqual([77])
    expect(warnings).toEqual([
      expect.stringContaining(
        'GitHub omitted node IDs for 1 unresolved comparison commit',
      ),
    ])
  })
})
