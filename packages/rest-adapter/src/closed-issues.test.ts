import type { FindChangesRequest, Repository } from '@release-drafter/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { requestUrl } from '../../../src/tests/fetch.ts'
import {
  createGiteaCompatibleRestProfile,
  createGitHubCompatibleRestAdapter,
} from './index.ts'

const repository: Repository = {
  owner: 'octo',
  name: 'project',
  serverUrl: 'https://gitea.example',
}

const json = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json', ...headers },
  })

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
  pullRequestLimit: 5,
  historyLimit: 100,
  includeChangedFiles: false,
  includeNewContributors: false,
  ...overrides,
})

const createAdapter = (
  fetch: typeof globalThis.fetch,
  qualifiedRefMode: 'normalize' | 'preserve' = 'normalize',
) =>
  createGitHubCompatibleRestAdapter(
    createGiteaCompatibleRestProfile(qualifiedRefMode),
    { token: 'token', fetch },
  )

describe('GitHubCompatibleRestAdapter closed issues', () => {
  it('makes zero issue requests when includeIssues is false or omitted', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json({ total_commits: 0, commits: [] }),
    )
    const adapter = createAdapter(fetch)

    await expect(adapter.findChanges(findChangesRequest())).resolves.toEqual({
      commits: [],
      pullRequests: [],
      newContributorLogins: new Set(),
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('fetches closed issues with state=closed&type=issues&since, strictly excludes PRs, and filters by closed_at', async () => {
    let issuesUrl: URL | undefined
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      if (url.pathname.endsWith('/compare/refs%2Ftags%2Fv1.0.0...main')) {
        return json({ total_commits: 0, commits: [] })
      }
      if (url.pathname.endsWith('/issues')) {
        issuesUrl = url
        return json(
          [
            {
              number: 20,
              title: 'Real closed issue',
              body: 'Issue details',
              html_url: 'https://gitea.example/octo/project/issues/20',
              state: 'closed',
              created_at: '2025-12-20T00:00:00Z',
              closed_at: '2026-01-03T00:00:00Z',
              user: {
                login: 'alice',
                html_url: 'https://gitea.example/alice',
                type: 'User',
              },
              labels: [{ name: 'bug' }],
              pull_request: null,
            },
            {
              number: 20,
              title: 'Duplicate number ignored',
              state: 'closed',
              closed_at: '2026-01-03T00:00:00Z',
            },
            {
              number: 21,
              title: 'Pull request disguised in issues list (excluded)',
              state: 'closed',
              closed_at: '2026-01-03T01:00:00Z',
              pull_request: { merged: true },
            },
            {
              number: 22,
              title: 'Closed at boundary (excluded)',
              state: 'closed',
              closed_at: '2026-01-01T00:00:00Z',
            },
            {
              number: 23,
              title: 'Closed after until (excluded)',
              state: 'closed',
              closed_at: '2026-01-05T00:00:01Z',
            },
            {
              number: 24,
              title: 'Open issue (excluded)',
              state: 'open',
              closed_at: '2026-01-03T00:00:00Z',
            },
          ],
          { 'x-total-count': '6' },
        )
      }
      throw new Error(`Unexpected URL: ${url.toString()}`)
    })

    const adapter = createAdapter(fetch, 'preserve')
    const result = await adapter.findChanges(
      findChangesRequest({
        includeIssues: true,
        issueFields: { body: true, url: true },
        since: '2026-01-01T00:00:00Z',
        until: '2026-01-05T00:00:00Z',
      }),
    )

    expect(issuesUrl?.searchParams.get('state')).toBe('closed')
    expect(issuesUrl?.searchParams.get('type')).toBe('issues')
    expect(issuesUrl?.searchParams.get('since')).toBe('2026-01-01T00:00:00Z')
    expect(result.issues).toEqual([
      {
        number: 20,
        title: 'Real closed issue',
        body: 'Issue details',
        url: 'https://gitea.example/octo/project/issues/20',
        repository: 'octo/project',
        createdAt: '2025-12-20T00:00:00Z',
        closedAt: '2026-01-03T00:00:00Z',
        labels: ['bug'],
        author: {
          login: 'alice',
          url: 'https://gitea.example/alice',
          type: 'User',
        },
      },
    ])
  })

  it('resolves baseline timestamp via gitCommit when since is omitted and fetches issues alongside commits', async () => {
    let issuesUrl: URL | undefined
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [
            {
              sha: 'abc123',
              commit: {
                message: 'fix #9',
                committer: { date: '2026-01-02T00:00:00Z' },
              },
            },
          ],
        })
      }
      if (url.pathname.endsWith('/commits/abc123/pull')) {
        return new Response('', { status: 404 })
      }
      if (url.pathname.endsWith('/git/commits/v1.0.0')) {
        return json({
          sha: 'base-sha',
          commit: { committer: { date: '2026-01-01T00:00:00Z' } },
        })
      }
      if (url.pathname.endsWith('/issues')) {
        issuesUrl = url
        return json(
          [
            {
              number: 9,
              title: 'Closed via direct commit',
              state: 'closed',
              closed_at: '2026-01-02T00:00:05Z',
            },
          ],
          { 'x-total-count': '1' },
        )
      }
      throw new Error(`Unexpected URL: ${url.toString()}`)
    })

    const adapter = createAdapter(fetch)
    const result = await adapter.findChanges(
      findChangesRequest({
        includeIssues: true,
        issueFields: { body: false, url: false },
      }),
    )

    expect(issuesUrl?.searchParams.get('since')).toBe('2026-01-01T00:00:00Z')
    expect(result.issues).toEqual([
      {
        number: 9,
        title: 'Closed via direct commit',
        repository: 'octo/project',
        createdAt: null,
        closedAt: '2026-01-02T00:00:05Z',
        labels: [],
      },
    ])
  })

  it('short-circuits empty windows and validates malformed issue payloads', async () => {
    const fetchEmpty = vi.fn<typeof globalThis.fetch>(async () =>
      json({ total_commits: 0, commits: [] }),
    )
    const empty = await createAdapter(fetchEmpty).findChanges(
      findChangesRequest({
        includeIssues: true,
        since: '2026-01-03T00:00:00Z',
        until: '2026-01-02T00:00:00Z',
      }),
    )
    expect(empty.issues).toEqual([])
    expect(fetchEmpty).toHaveBeenCalledTimes(1)

    const fetchInvalid = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      if (url.pathname.includes('/compare/')) {
        return json({ total_commits: 0, commits: [] })
      }
      return json(
        [
          {
            number: 5,
            title: '',
            state: 'closed',
            closed_at: '2026-01-02T00:00:00Z',
          },
        ],
        { 'x-total-count': '1' },
      )
    })
    await expect(
      createAdapter(fetchInvalid).findChanges(
        findChangesRequest({
          includeIssues: true,
          since: '2026-01-01T00:00:00Z',
        }),
      ),
    ).rejects.toThrow('Closed issue #5 did not contain a title')
  })

  it('fails closed with a warning and zero issue queries when baseline timestamp lookup fails', async () => {
    const requestedPaths: string[] = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      requestedPaths.push(url.pathname)
      if (url.pathname.includes('/compare/')) {
        return json({ total_commits: 0, commits: [] })
      }
      if (url.pathname.endsWith('/git/commits/v1.0.0')) {
        return new Response('Not Found', { status: 404 })
      }
      throw new Error(`Unexpected URL: ${url.toString()}`)
    })
    const warning = vi.fn<(error: string | Error) => void>()
    const adapter = createGitHubCompatibleRestAdapter(
      createGiteaCompatibleRestProfile('normalize'),
      {
        token: 'token',
        fetch,
        logger: { debug() {}, info() {}, warning, error() {} },
      },
    )

    const result = await adapter.findChanges(
      findChangesRequest({ includeIssues: true }),
    )
    expect(result.issues).toEqual([])
    expect(requestedPaths.some((path) => path.endsWith('/issues'))).toBe(false)
    expect(warning).toHaveBeenCalledWith(
      'Skipping closed issues because no baseline timestamp could be determined for refs/tags/v1.0.0.',
    )
  })

  it('does not reserve extra request budget for provably empty issue windows', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [{ sha: 'abc123', commit: { message: 'chore: noop' } }],
        })
      }
      if (url.pathname.endsWith('/commits/abc123/pull')) {
        return new Response('', { status: 404 })
      }
      throw new Error(`Unexpected URL: ${url.toString()}`)
    })
    const adapter = createGitHubCompatibleRestAdapter(
      createGiteaCompatibleRestProfile('normalize'),
      {
        token: 'token',
        fetch,
        limits: { maxRequestsPerOperation: 2 },
      },
    )

    const result = await adapter.findChanges(
      findChangesRequest({
        includeIssues: true,
        since: '2026-01-02T00:00:00Z',
        until: '2026-01-02T00:00:00Z',
      }),
    )
    expect(result.issues).toEqual([])
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
