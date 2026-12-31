import type { FindChangesRequest, Repository } from '@release-drafter/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { requestUrl } from '../../../src/tests/fetch.ts'
import { GitLabAdapter } from './index.ts'

const repository: Repository = {
  owner: 'group',
  name: 'project',
  serverUrl: 'https://gitlab.example',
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

describe('GitLabAdapter closed issues', () => {
  it('makes zero issue requests when includeIssues is false or omitted', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      expect(url.pathname).toBe(
        '/api/v4/projects/group%2Fproject/repository/compare',
      )
      return json({ commits: [] })
    })
    const adapter = new GitLabAdapter({ token: 'token', fetch })

    await expect(adapter.findChanges(findChangesRequest())).resolves.toEqual({
      commits: [],
      pullRequests: [],
      newContributorLogins: new Set(),
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('fetches closed issues with updated_after and filters client-side by closed_at window', async () => {
    const requestedUrls: URL[] = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      requestedUrls.push(url)
      if (url.pathname.endsWith('/repository/compare')) {
        return json({ commits: [] })
      }
      if (url.pathname.endsWith('/issues')) {
        return json(
          [
            {
              iid: 12,
              title: 'In window issue',
              description: 'Details',
              state: 'closed',
              created_at: '2025-12-30T00:00:00Z',
              closed_at: '2026-01-03T00:00:00Z',
              web_url: 'https://gitlab.example/group/project/-/issues/12',
              author: {
                username: 'alice',
                web_url: 'https://gitlab.example/alice',
                bot: false,
              },
              labels: ['bug'],
            },
            {
              iid: 12,
              title: 'Duplicate iid ignored',
              state: 'closed',
              closed_at: '2026-01-03T00:00:00Z',
            },
            {
              iid: 11,
              title: 'Bot issue in window',
              description: null,
              state: 'closed',
              created_at: '2026-01-01T01:00:00Z',
              closed_at: '2026-01-02T00:00:00Z',
              author: { username: 'bot-user', bot: true },
              labels: [{ name: 'feature' }],
            },
            {
              iid: 10,
              title: 'Closed at boundary (excluded)',
              state: 'closed',
              closed_at: '2026-01-01T00:00:00Z',
            },
            {
              iid: 13,
              title: 'Closed after until (excluded)',
              state: 'closed',
              closed_at: '2026-01-05T00:00:01Z',
            },
            {
              iid: 14,
              title: 'Opened issue (excluded)',
              state: 'opened',
              closed_at: '2026-01-03T00:00:00Z',
            },
            {
              iid: 15,
              title: 'Confidential security issue (excluded)',
              description: 'Private vulnerability details',
              state: 'closed',
              confidential: true,
              closed_at: '2026-01-03T00:00:00Z',
            },
          ],
          { 'x-total': '7' },
        )
      }
      throw new Error(`Unexpected URL: ${url.toString()}`)
    })

    const adapter = new GitLabAdapter({ token: 'token', fetch })
    const result = await adapter.findChanges(
      findChangesRequest({
        includeIssues: true,
        issueFields: { body: true, url: true },
        since: '2026-01-01T00:00:00Z',
        until: '2026-01-05T00:00:00Z',
      }),
    )

    expect(result.issues).toEqual([
      {
        number: 11,
        title: 'Bot issue in window',
        body: null,
        repository: 'group/project',
        createdAt: '2026-01-01T01:00:00Z',
        closedAt: '2026-01-02T00:00:00Z',
        labels: ['feature'],
        author: { login: 'bot-user', type: 'Bot' },
      },
      {
        number: 12,
        title: 'In window issue',
        body: 'Details',
        url: 'https://gitlab.example/group/project/-/issues/12',
        repository: 'group/project',
        createdAt: '2025-12-30T00:00:00Z',
        closedAt: '2026-01-03T00:00:00Z',
        labels: ['bug'],
        author: { login: 'alice', url: 'https://gitlab.example/alice' },
      },
    ])
    expect(requestedUrls).toHaveLength(2)
    expect(requestedUrls[1]?.searchParams.get('state')).toBe('closed')
    expect(requestedUrls[1]?.searchParams.get('confidential')).toBe('false')
    expect(requestedUrls[1]?.searchParams.get('updated_after')).toBe(
      '2026-01-01T00:00:00Z',
    )
  })

  it('resolves baseline timestamp from tag or commit when since is omitted and fetches alongside commits', async () => {
    let issuesUrl: URL | undefined
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      if (url.pathname.endsWith('/repository/compare')) {
        return json({
          commits: [
            {
              id: 'sha1',
              title: 'fix #5',
              committed_date: '2026-01-02T00:00:00Z',
            },
          ],
        })
      }
      if (url.pathname.endsWith('/merge_requests')) {
        return json([], { 'x-total': '0' })
      }
      if (url.pathname.endsWith('/repository/tags/v1.0.0')) {
        return json({ commit: { committed_date: '2026-01-01T00:00:00Z' } })
      }
      if (url.pathname.endsWith('/issues')) {
        issuesUrl = url
        return json(
          [
            {
              iid: 5,
              title: 'Fixed by commit',
              state: 'closed',
              closed_at: '2026-01-02T00:00:05Z',
            },
          ],
          { 'x-total': '1' },
        )
      }
      throw new Error(`Unexpected URL: ${url.toString()}`)
    })

    const adapter = new GitLabAdapter({ token: 'token', fetch })
    const result = await adapter.findChanges(
      findChangesRequest({
        includeIssues: true,
        issueFields: { body: false, url: false },
      }),
    )

    expect(issuesUrl?.searchParams.get('updated_after')).toBe(
      '2026-01-01T00:00:00Z',
    )
    expect(result.issues).toEqual([
      {
        number: 5,
        title: 'Fixed by commit',
        repository: 'group/project',
        createdAt: null,
        closedAt: '2026-01-02T00:00:05Z',
        labels: [],
      },
    ])
  })

  it('short-circuits empty windows and validates malformed GitLab issue payloads', async () => {
    const fetchEmpty = vi.fn<typeof globalThis.fetch>(async () =>
      json({ commits: [] }),
    )
    const emptyResult = await new GitLabAdapter({
      token: 'token',
      fetch: fetchEmpty,
    }).findChanges(
      findChangesRequest({
        includeIssues: true,
        since: '2026-01-02T00:00:00Z',
        until: '2026-01-01T00:00:00Z',
      }),
    )
    expect(emptyResult.issues).toEqual([])
    expect(fetchEmpty).toHaveBeenCalledTimes(1)

    const fetchMalformed = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      if (url.pathname.endsWith('/repository/compare')) {
        return json({ commits: [] })
      }
      return json(
        [
          {
            iid: 0,
            title: 'Bad iid',
            state: 'closed',
            closed_at: '2026-01-02T00:00:00Z',
          },
        ],
        { 'x-total': '1' },
      )
    })
    await expect(
      new GitLabAdapter({ token: 'token', fetch: fetchMalformed }).findChanges(
        findChangesRequest({
          includeIssues: true,
          since: '2026-01-01T00:00:00Z',
        }),
      ),
    ).rejects.toThrow('GitLab issue omitted a valid iid')
  })

  it('fails closed with a warning and zero issue queries when baseline timestamp lookup fails', async () => {
    const requestedPaths: string[] = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      requestedPaths.push(url.pathname)
      if (url.pathname.endsWith('/repository/compare')) {
        return json({ commits: [] })
      }
      if (url.pathname.endsWith('/repository/tags/v1.0.0')) {
        return new Response('Not Found', { status: 404 })
      }
      throw new Error(`Unexpected URL: ${url.toString()}`)
    })
    const warning = vi.fn<(error: string | Error) => void>()
    const adapter = new GitLabAdapter({
      token: 'token',
      fetch,
      logger: { debug() {}, info() {}, warning, error() {} },
    })

    const result = await adapter.findChanges(
      findChangesRequest({ includeIssues: true }),
    )
    expect(result.issues).toEqual([])
    expect(requestedPaths.some((path) => path.endsWith('/issues'))).toBe(false)
    expect(warning).toHaveBeenCalledWith(
      'Skipping closed issues because no baseline timestamp could be determined for refs/tags/v1.0.0.',
    )
  })

  it('aborts an in-flight baseline timestamp lookup when a sibling diff lookup fails', async () => {
    let baselineAborted = false
    let notifyBaselineStarted!: () => void
    const baselineStarted = new Promise<void>((resolve) => {
      notifyBaselineStarted = resolve
    })
    const requestedPaths: string[] = []

    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = new URL(requestUrl(input))
      requestedPaths.push(url.pathname)
      if (url.pathname.endsWith('/repository/compare')) {
        return json({
          commits: [
            {
              id: 'sha1',
              title: 'feat: change',
              committed_date: '2026-01-02T00:00:00Z',
            },
          ],
        })
      }
      if (url.pathname.endsWith('/merge_requests')) {
        return json(
          [
            {
              iid: 1,
              title: 'PR 1',
              state: 'merged',
              merged_at: '2026-01-02T00:00:00Z',
            },
          ],
          { 'x-total': '1' },
        )
      }
      if (url.pathname.endsWith('/merge_requests/1/diffs')) {
        await baselineStarted
        return new Response('Bad Request', { status: 400 })
      }
      if (url.pathname.endsWith('/repository/tags/v1.0.0')) {
        notifyBaselineStarted()
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => {
              baselineAborted = true
              reject(
                Object.assign(new Error('Aborted'), { name: 'AbortError' }),
              )
            },
            { once: true },
          )
        })
      }
      throw new Error(`Unexpected URL: ${url.toString()}`)
    })

    const adapter = new GitLabAdapter({
      token: 'token',
      fetch,
      limits: { retries: 0 },
    })

    await expect(
      adapter.findChanges(
        findChangesRequest({
          includeChangedFiles: true,
          includeIssues: true,
        }),
      ),
    ).rejects.toThrow(/400/)
    expect(baselineAborted).toBe(true)
    expect(requestedPaths.some((path) => path.endsWith('/issues'))).toBe(false)
  })
})
