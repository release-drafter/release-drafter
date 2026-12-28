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
  comparison: { baseRef: 'refs/tags/v1.0.0', headRef: 'main' },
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

const mockEmptyComparison = (
  octokit: GitHubOctokit,
  baseCommitDate?: string,
) => {
  vi.mocked(octokit.paginate.iterator).mockReturnValue(
    (async function* () {
      yield {
        data: {
          ...(baseCommitDate
            ? {
                base_commit: {
                  commit: { committer: { date: baseCommitDate } },
                },
              }
            : {}),
          commits: [],
        },
      }
    })() as never,
  )
}

describe('GitHubAdapter closed issues', () => {
  it('makes zero issue GraphQL requests when includeIssues is false or omitted', async () => {
    const octokit = mockOctokit()
    mockEmptyComparison(octokit)
    const adapter = new GitHubAdapter({ token: 'token', octokit })

    const result = await adapter.findChanges(findChangesRequest())
    expect(result).toEqual({
      commits: [],
      pullRequests: [],
      newContributorLogins: new Set(),
    })
    expect(octokit.graphql).not.toHaveBeenCalled()
  })

  it('fetches closed issues even when comparison has zero commits and filters by stateReason and closedAt window', async () => {
    const octokit = mockOctokit()
    mockEmptyComparison(octokit)
    vi.mocked(octokit.graphql).mockResolvedValueOnce({
      repository: {
        issues: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [
            null,
            {
              number: 10,
              title: 'Completed issue in window',
              body: 'Issue body',
              url: 'https://github.com/release-drafter/release-drafter/issues/10',
              createdAt: '2026-01-01T00:00:00Z',
              closedAt: '2026-01-03T10:00:00Z',
              stateReason: 'COMPLETED',
              author: {
                __typename: 'User',
                login: 'alice',
                url: 'https://github.com/alice',
              },
              labels: { nodes: [{ name: 'bug' }, null, { name: '' }] },
            },
            {
              number: 11,
              title: 'Legacy closed issue with null stateReason',
              createdAt: '2026-01-01T00:00:00Z',
              closedAt: '2026-01-02T10:00:00Z',
              stateReason: null,
              author: null,
              labels: { nodes: [{ name: 'enhancement' }] },
            },
            {
              number: 12,
              title: 'Not planned issue excluded',
              createdAt: '2026-01-01T00:00:00Z',
              closedAt: '2026-01-03T12:00:00Z',
              stateReason: 'NOT_PLANNED',
              author: { __typename: 'User', login: 'bob' },
              labels: { nodes: [] },
            },
            {
              number: 13,
              title: 'Duplicate issue excluded',
              createdAt: '2026-01-01T00:00:00Z',
              closedAt: '2026-01-03T13:00:00Z',
              stateReason: 'DUPLICATE',
              author: { __typename: 'User', login: 'bob' },
              labels: { nodes: [] },
            },
            {
              number: 14,
              title: 'Closed exactly at since boundary (excluded)',
              createdAt: '2026-01-01T00:00:00Z',
              closedAt: '2026-01-02T00:00:00Z',
              stateReason: 'COMPLETED',
              author: null,
              labels: { nodes: [] },
            },
            {
              number: 15,
              title: 'Closed after until boundary (excluded)',
              createdAt: '2026-01-01T00:00:00Z',
              closedAt: '2026-01-05T00:00:01Z',
              stateReason: 'COMPLETED',
              author: null,
              labels: { nodes: [] },
            },
          ],
        },
      },
    })

    const adapter = new GitHubAdapter({ token: 'token', octokit })
    const result = await adapter.findChanges(
      findChangesRequest({
        includeIssues: true,
        issueFields: { body: true, url: true },
        since: '2026-01-02T00:00:00Z',
        until: '2026-01-05T00:00:00Z',
      }),
    )

    expect(octokit.graphql).toHaveBeenCalledTimes(1)
    expect(octokit.graphql).toHaveBeenCalledWith(
      expect.stringContaining('findClosedIssues'),
      expect.objectContaining({
        owner: 'release-drafter',
        name: 'release-drafter',
        since: '2026-01-02T00:00:00Z',
        withIssueBody: true,
        withIssueURL: true,
      }),
    )
    expect(result.newCommitContributors).toEqual([])
    expect(result.issues).toEqual([
      {
        number: 11,
        title: 'Legacy closed issue with null stateReason',
        createdAt: '2026-01-01T00:00:00Z',
        closedAt: '2026-01-02T10:00:00Z',
        repository: 'release-drafter/release-drafter',
        author: null,
        labels: ['enhancement'],
      },
      {
        number: 10,
        title: 'Completed issue in window',
        body: 'Issue body',
        url: 'https://github.com/release-drafter/release-drafter/issues/10',
        createdAt: '2026-01-01T00:00:00Z',
        closedAt: '2026-01-03T10:00:00Z',
        repository: 'release-drafter/release-drafter',
        author: {
          login: 'alice',
          url: 'https://github.com/alice',
          type: 'User',
        },
        labels: ['bug'],
      },
    ])
  })

  it('falls back to comparison base_commit timestamp when since is omitted and fetches issues alongside commits', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate.iterator).mockReturnValue(
      (async function* () {
        yield {
          data: {
            base_commit: {
              commit: { committer: { date: '2026-01-01T00:00:00Z' } },
            },
            commits: [{ sha: 'abc123' }],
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
              pageInfo: { hasNextPage: false },
              nodes: [{ oid: 'abc123', associatedPullRequests: { nodes: [] } }],
            },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: { pullRequests: { nodes: [] } },
      })
      .mockResolvedValueOnce({
        repository: {
          issues: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [
              {
                number: 7,
                title: 'Closed by direct commit',
                createdAt: '2026-01-01T00:00:00Z',
                closedAt: '2026-01-02T00:00:00Z',
                stateReason: 'COMPLETED',
                author: { __typename: 'User', login: 'solo' },
                labels: { nodes: [] },
              },
            ],
          },
        },
      })

    const adapter = new GitHubAdapter({ token: 'token', octokit })
    const result = await adapter.findChanges(
      findChangesRequest({ includeIssues: true }),
    )

    expect(result.issues?.map((issue) => issue.number)).toEqual([7])
    expect(vi.mocked(octokit.graphql).mock.calls[2]?.[1]).toMatchObject({
      since: '2026-01-01T00:00:00Z',
      withIssueBody: true,
      withIssueURL: true,
    })
  })

  it('paginates across pages, deduplicates issues, and short-circuits empty windows', async () => {
    const octokit = mockOctokit()
    mockEmptyComparison(octokit)
    const adapter = new GitHubAdapter({ token: 'token', octokit })

    const empty = await adapter.findChanges(
      findChangesRequest({
        includeIssues: true,
        since: '2026-01-05T00:00:00Z',
        until: '2026-01-05T00:00:00Z',
      }),
    )
    expect(empty.issues).toEqual([])
    expect(octokit.graphql).not.toHaveBeenCalled()

    mockEmptyComparison(octokit)
    vi.mocked(octokit.graphql)
      .mockResolvedValueOnce({
        repository: {
          issues: {
            pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
            nodes: [
              {
                number: 2,
                title: 'Page 1 issue',
                createdAt: '2026-01-01T00:00:00Z',
                closedAt: '2026-01-03T00:00:00Z',
                stateReason: 'COMPLETED',
                labels: { nodes: [] },
              },
            ],
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          issues: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [
              {
                number: 2,
                title: 'Duplicate across pages',
                createdAt: '2026-01-01T00:00:00Z',
                closedAt: '2026-01-03T00:00:00Z',
                stateReason: 'COMPLETED',
                labels: { nodes: [] },
              },
              {
                number: 1,
                title: 'Page 2 issue',
                createdAt: '2026-01-01T00:00:00Z',
                closedAt: '2026-01-02T00:00:00Z',
                stateReason: 'COMPLETED',
                labels: { nodes: [] },
              },
            ],
          },
        },
      })

    const paginated = await adapter.findChanges(
      findChangesRequest({
        includeIssues: true,
        since: '2026-01-01T00:00:00Z',
      }),
    )
    expect(paginated.issues?.map((issue) => issue.number)).toEqual([1, 2])
    expect(octokit.graphql).toHaveBeenCalledTimes(2)
  })

  it('rejects missing issue connections or missing endCursor and warns at the page limit', async () => {
    const octokit = mockOctokit()
    const warning = vi.fn<Logger['warning']>()
    const adapter = new GitHubAdapter({
      token: 'token',
      octokit,
      logger: {
        debug() {},
        info() {},
        warning,
        error() {},
      },
    })

    mockEmptyComparison(octokit)
    vi.mocked(octokit.graphql).mockResolvedValueOnce({ repository: {} })
    await expect(
      adapter.findChanges(
        findChangesRequest({
          includeIssues: true,
          since: '2026-01-01T00:00:00Z',
        }),
      ),
    ).rejects.toThrow('Query returned no closed issues connection')

    mockEmptyComparison(octokit)
    vi.mocked(octokit.graphql).mockResolvedValueOnce({
      repository: {
        issues: {
          pageInfo: { hasNextPage: true, endCursor: null },
          nodes: [],
        },
      },
    })
    await expect(
      adapter.findChanges(
        findChangesRequest({
          includeIssues: true,
          since: '2026-01-01T00:00:00Z',
        }),
      ),
    ).rejects.toThrow(
      'Query returned no end cursor for the next closed issues page',
    )

    mockEmptyComparison(octokit)
    vi.mocked(octokit.graphql).mockResolvedValue({
      repository: {
        issues: {
          pageInfo: { hasNextPage: true, endCursor: 'next' },
          nodes: [],
        },
      },
    })
    await adapter.findChanges(
      findChangesRequest({
        includeIssues: true,
        since: '2026-01-01T00:00:00Z',
      }),
    )
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('Closed issues query reached the 20 page limit'),
    )
  })

  it('normalizes publishedAt on listReleases when present', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.paginate).mockResolvedValueOnce([
      {
        id: 1,
        tag_name: 'v1.0.0',
        created_at: '2026-01-01T00:00:00Z',
        published_at: '2026-01-02T00:00:00Z',
        draft: false,
      },
    ] as never)

    const adapter = new GitHubAdapter({ token: 'token', octokit })
    await expect(adapter.listReleases({ repository })).resolves.toEqual([
      expect.objectContaining({
        tagName: 'v1.0.0',
        createdAt: '2026-01-01T00:00:00Z',
        publishedAt: '2026-01-02T00:00:00Z',
      }),
    ])
  })

  it('fails closed with a warning and zero issue queries when no baseline timestamp can be resolved', async () => {
    const octokit = mockOctokit()
    mockEmptyComparison(octokit)
    const warning = vi.fn<Logger['warning']>()
    const adapter = new GitHubAdapter({
      token: 'token',
      octokit,
      logger: { debug() {}, info() {}, warning, error() {} },
    })

    const result = await adapter.findChanges(
      findChangesRequest({ includeIssues: true }),
    )
    expect(result.newCommitContributors).toEqual([])
    expect(result.issues).toEqual([])
    expect(octokit.graphql).not.toHaveBeenCalled()
    expect(warning).toHaveBeenCalledWith(
      'Skipping closed issues because no baseline timestamp could be determined for refs/tags/v1.0.0.',
    )
  })

  it('fetches a release by tag and returns undefined on 404', async () => {
    const octokit = mockOctokit()
    vi.mocked(octokit.request)
      .mockResolvedValueOnce({
        data: {
          id: 7,
          tag_name: 'v0.1.0',
          created_at: '2020-01-01T00:00:00Z',
          published_at: '2020-01-02T00:00:00Z',
          draft: false,
        },
      } as never)
      .mockRejectedValueOnce(
        Object.assign(new Error('Not Found'), { status: 404 }),
      )
      .mockRejectedValueOnce(
        Object.assign(new Error('Server Error'), { status: 500 }),
      )

    const adapter = new GitHubAdapter({ token: 'token', octokit })
    await expect(
      adapter.getReleaseByTag({ repository, tag: 'v0.1.0' }),
    ).resolves.toMatchObject({
      tagName: 'v0.1.0',
      publishedAt: '2020-01-02T00:00:00Z',
    })
    await expect(
      adapter.getReleaseByTag({ repository, tag: 'missing' }),
    ).resolves.toBeUndefined()
    await expect(
      adapter.getReleaseByTag({ repository, tag: 'boom' }),
    ).rejects.toThrow('Server Error')
  })
})
