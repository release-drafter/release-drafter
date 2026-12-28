import { requestUrl, requestBody } from '../../../src/tests/fetch.ts'
import type {
  FindChangesRequest,
  Logger,
  Repository,
} from '@release-drafter/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { mapConcurrent, RequestBudget } from './client.ts'
import {
  createGiteaCompatibleRestProfile,
  createGitHubCompatibleRestAdapter,
  createRestEndpoints,
  defaultRestAdapterLimits,
  type RestForgeProfile,
} from './index.ts'

const repository: Repository = {
  owner: 'octo',
  name: 'project',
  serverUrl: 'https://forge.example',
}
const profile = {
  capabilities: { draftReleases: true },
  qualifiedRefMode: 'normalize',
  apiPath: '/api/v1',
  authHeader: (token: string) => `token ${token}`,
  endpoints: createRestEndpoints(),
  response: {
    comparison: { commits: 'commits', totalCommits: 'total_commits' },
    pagination: {
      pageParameter: 'page',
      limitParameter: 'limit',
      totalCountHeader: 'x-total-count',
    },
    pullRequestList: {
      authorParameter: 'poster',
      stateParameter: 'state',
      closedState: 'closed',
      sortParameter: 'sort',
      oldestSort: 'oldest',
    },
  },
} as const satisfies RestForgeProfile

const json = (
  value: unknown,
  init: ResponseInit = {},
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(value), {
    status: 200,
    ...init,
    headers: { 'content-type': 'application/json', ...headers },
  })

const commit = (sha: string, date: string, login?: string) => ({
  sha,
  html_url: `https://forge.example/octo/project/commit/${sha}`,
  ...(login
    ? {
        author: {
          login,
          html_url: `https://forge.example/${login}`,
          avatar_url: `https://forge.example/${login}.png`,
          type: 'User',
        },
      }
    : {}),
  commit: {
    message: `commit ${sha}`,
    author: { name: `Git ${sha}`, email: `${sha}@example.com`, date },
    committer: { date },
  },
})
const pull = (number: number, overrides: Record<string, unknown> = {}) => ({
  number,
  title: `Pull ${number}`,
  body: `Body ${number}`,
  html_url: `https://forge.example/octo/project/pulls/${number}`,
  merged: true,
  merged_at: `2026-01-${String(number).padStart(2, '0')}T00:00:00Z`,
  merge_commit_sha: `sha-${number}`,
  changed_files: 0,
  user: {
    login: `user-${number}`,
    html_url: `https://forge.example/user-${number}`,
  },
  labels: [{ name: 'feature' }],
  base: { ref: 'main', repo: { full_name: 'octo/project' } },
  head: { ref: `feature-${number}`, repo: { full_name: 'octo/project' } },
  ...overrides,
})

const request = (
  overrides: Partial<FindChangesRequest> = {},
): FindChangesRequest => ({
  repository,
  comparison: { baseRef: 'v1', headRef: 'main' },
  pullRequestFields: {
    body: true,
    url: true,
    baseRefName: true,
    headRefName: true,
  },
  pullRequestLimit: 20,
  historyLimit: 20,
  includeChangedFiles: false,
  includeNewContributors: false,
  ...overrides,
})

const routeFetch = (
  route: (url: URL, init: RequestInit) => Response | Promise<Response>,
) =>
  vi.fn<typeof fetch>(async (input, init = {}) =>
    route(new URL(requestUrl(input)), init),
  )

const createAdapter = (
  fetch: typeof globalThis.fetch,
  options: {
    logger?: Logger
    apiUrl?: string
    limits?: Record<string, number>
    token?: string
  } = {},
) =>
  createGitHubCompatibleRestAdapter(profile, {
    token: options.token ?? 'secret-token',
    fetch,
    apiUrl: options.apiUrl,
    logger: options.logger,
    limits: options.limits,
  })

describe('REST response fallbacks', () => {
  it('rejects changing pagination totals', async () => {
    const fetch = routeFetch((url) => {
      const page = url.searchParams.get('page')
      return json(
        [{ id: Number(page), tag_name: `v${page}` }],
        {},
        { 'x-total-count': page === '1' ? '3' : '4' },
      )
    })
    await expect(
      createAdapter(fetch).listReleases({ repository }),
    ).rejects.toThrow('total changed from 3 to 4')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('rejects an advertised total above the operation item limit', async () => {
    const fetch = routeFetch(() => json([], {}, { 'x-total-count': '3' }))
    await expect(
      createAdapter(fetch, { limits: { maxItemsPerList: 2 } }).listReleases({
        repository,
      }),
    ).rejects.toThrow('advertised 3 items, above the 2 item limit')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it.each([{}, null])(
    'rejects a non-list response from a paginated endpoint: %j',
    async (response) => {
      await expect(
        createAdapter(routeFetch(() => json(response))).listReleases({
          repository,
        }),
      ).rejects.toThrow('paginated response was not an array')
    },
  )

  it('rejects an empty successful response from a list endpoint', async () => {
    await expect(
      createAdapter(routeFetch(() => new Response(null))).listReleases({
        repository,
      }),
    ).rejects.toThrow('paginated response was not an array')
  })

  it.each<Record<string, number>>([
    { maxPages: 0 },
    { concurrency: -1 },
    { pageSize: 1.5 },
  ])(
    'rejects invalid operation limits before making requests: %j',
    (limits) => {
      const fetch = routeFetch(() => json([]))
      expect(() => createAdapter(fetch, { limits })).toThrow(
        'positive safe integer',
      )
      expect(fetch).not.toHaveBeenCalled()
    },
  )

  it('rejects blank authentication before making requests', () => {
    const fetch = routeFetch(() => json([]))
    expect(() => createAdapter(fetch, { token: '  ' })).toThrow(
      'authentication token is required',
    )
    expect(fetch).not.toHaveBeenCalled()
  })

  it('orders undated commits and preserves available author and date fields', async () => {
    const fetch = routeFetch((url) =>
      url.pathname.endsWith('/compare/v1...main')
        ? json({
            total_commits: 5,
            commits: [
              { sha: 'b' },
              { sha: 'a', author: { username: ' alias ' } },
              { sha: 'c', created: '2026-01-01' },
              { sha: 'd', commit: { author: { date: '2026-01-02' } } },
              { sha: 'e', commit: { author: { name: 'Person' } } },
            ],
          })
        : json({}, { status: 404 }),
    )

    const result = await createAdapter(fetch).findChanges(request())
    expect(result.commits).toEqual(
      [
        { id: 'a', oid: 'a', author: { login: 'alias' } },
        { id: 'b', oid: 'b' },
        { id: 'd', oid: 'd', authoredAt: '2026-01-02' },
        { id: 'e', oid: 'e', author: { name: 'Person' } },
        { id: 'c', oid: 'c', committedAt: '2026-01-01' },
      ].map((commit) => ({ ...commit, associationStatus: 'unassociated' })),
    )
  })

  it.each([
    [{}, 'without a SHA'],
    [{ sha: 'a' }, 'valid number'],
  ])(
    'rejects incomplete comparison or association data: %j',
    async (item, message) => {
      const fetch = routeFetch((url) =>
        url.pathname.includes('/compare/')
          ? json({ commits: [item], total_commits: 1 })
          : json(pull(1, { number: undefined })),
      )
      await expect(createAdapter(fetch).findChanges(request())).rejects.toThrow(
        message,
      )
    },
  )

  it.each([
    [{ number: 0 }, 'valid number'],
    [{ title: '' }, 'did not contain a title'],
  ])(
    'rejects invalid associated pull requests: %j',
    async (overrides, message) => {
      const fetch = routeFetch((url) =>
        url.pathname.includes('/compare/')
          ? json({ commits: [{ sha: 'a' }], total_commits: 1 })
          : json(pull(1, overrides)),
      )
      await expect(createAdapter(fetch).findChanges(request())).rejects.toThrow(
        message,
      )
    },
  )

  it('normalizes sparse pull requests and skips unmerged associations', async () => {
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          commits: ['a', 'b', 'c', 'd'].map((sha) => ({ sha })),
          total_commits: 4,
        })
      }
      if (url.pathname.endsWith('/a/pull'))
        return json(pull(3, { merged: false }))
      if (url.pathname.endsWith('/b/pull'))
        return json(pull(4, { merged_at: null }))
      return json(
        pull(url.pathname.endsWith('/c/pull') ? 2 : 1, {
          merged_at: '2026-01-01',
          base: undefined,
          head: undefined,
          user: undefined,
          labels: undefined,
          body: undefined,
          html_url: undefined,
          merge_commit_sha: undefined,
        }),
      )
    })

    const result = await createAdapter(fetch).findChanges(
      request({ includeNewContributors: true }),
    )
    expect(result.pullRequests).toEqual(
      [1, 2].map((number) => ({
        number,
        title: `Pull ${number}`,
        baseRepository: 'octo/project',
        isCrossRepository: false,
        mergedAt: '2026-01-01',
        mergeCommitOid: null,
        labels: [],
        body: null,
      })),
    )
    expect(result.commits.slice(2).map((item) => item.authors)).toEqual([
      undefined,
      undefined,
    ])
    expect(result.newContributorLogins).toEqual(new Set())
    expect(fetch).toHaveBeenCalledTimes(5)
  })

  it('honors field selection and keeps commit and pull author metadata separate', async () => {
    const fetch = routeFetch((url) =>
      url.pathname.includes('/compare/')
        ? json({
            commits: [commit('a', '2026-01-01', 'same')],
            total_commits: 1,
          })
        : json(
            pull(1, {
              user: { login: 'same', type: 'Bot' },
              labels: ['feature', '', null, {}, { name: 'fix' }],
            }),
          ),
    )
    const result = await createAdapter(fetch).findChanges(
      request({
        pullRequestFields: {
          body: false,
          url: false,
          baseRefName: false,
          headRefName: false,
        },
      }),
    )
    expect(result.pullRequests[0]).toEqual({
      number: 1,
      title: 'Pull 1',
      baseRepository: 'octo/project',
      isCrossRepository: false,
      mergedAt: '2026-01-01T00:00:00Z',
      mergeCommitOid: 'sha-1',
      labels: ['feature', 'fix'],
      author: { login: 'same', type: 'Bot' },
    })
    expect(result.commits[0]?.authors).toBeUndefined()
    expect(result.commits[0]?.author).toMatchObject({
      login: 'same',
      type: 'User',
    })
  })

  it('preserves bot metadata for a commit author distinct from the human PR author', async () => {
    const fetch = routeFetch((url) =>
      url.pathname.includes('/compare/')
        ? json({
            commits: [
              {
                ...commit('a', '2026-01-01'),
                author: { login: 'automation', type: 'Bot' },
              },
            ],
            total_commits: 1,
          })
        : json(pull(1, { user: { login: 'alice', type: 'User' } })),
    )
    const result = await createAdapter(fetch).findChanges(request())
    const botAuthor = {
      name: 'Git a',
      email: 'a@example.com',
      login: 'automation',
      type: 'Bot',
    }
    expect(result.commits[0]?.author).toEqual(botAuthor)
    expect(result.commits[0]?.authors).toBeUndefined()
    expect(result.pullRequests[0]?.author).toMatchObject({
      login: 'alice',
      type: 'User',
    })
  })

  it('ignores unusable file records when no file count was advertised', async () => {
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/'))
        return json({ commits: [{ sha: 'a' }], total_commits: 1 })
      if (url.pathname.endsWith('/files'))
        return json([null, {}, { filename: '' }, { filename: 'src/a.ts' }])
      return json(pull(1, { changed_files: undefined }))
    })
    const result = await createAdapter(fetch).findChanges(
      request({ includeChangedFiles: true }),
    )
    expect(result.pullRequests[0]?.changedFiles).toEqual(['src/a.ts'])
  })

  it('uses the earliest current merge and ignores incomplete or current history entries', async () => {
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/'))
        return json({
          commits: ['a', 'b', 'c'].map((sha) => ({ sha })),
          total_commits: 3,
        })
      if (url.pathname.endsWith('/pulls')) {
        return json([
          null,
          {},
          { merged_at: '2025-01-01' },
          pull(2, { merged_at: '2025-01-01' }),
        ])
      }
      const number = url.pathname.endsWith('/a/pull')
        ? 3
        : url.pathname.endsWith('/b/pull')
          ? 1
          : 2
      return json(pull(number, { user: { username: 'same' } }))
    })
    const result = await createAdapter(fetch).findChanges(
      request({ includeNewContributors: true }),
    )
    expect(result.newContributorLogins).toEqual(new Set(['same']))
    expect(fetch).toHaveBeenCalledTimes(5)

    const verifiedRequests1 = fetch.mock.calls
      .map(([input]) => new URL(requestUrl(input)))
      .filter((url) => url.pathname.endsWith('/pulls'))
    expect(verifiedRequests1).not.toHaveLength(0)
    for (const url of verifiedRequests1) {
      expect(url.searchParams.get('poster')).toBe('same')
    }
  })

  it('retains minimal release data and alternate release URLs', async () => {
    const fetch = routeFetch(() =>
      json([
        { id: 1, tag_name: 'v1' },
        {
          id: 2,
          tag_name: 'v2',
          created_at: '2026-01-01',
          prerelease: true,
          url: 'https://forge.example/v2',
          upload_url: 'https://forge.example/upload',
        },
      ]),
    )
    await expect(
      createAdapter(fetch).listReleases({ repository }),
    ).resolves.toEqual([
      { id: 1, tagName: 'v1' },
      {
        id: 2,
        tagName: 'v2',
        createdAt: '2026-01-01',
        prerelease: true,
        url: 'https://forge.example/v2',
        uploadUrl: 'https://forge.example/upload',
      },
    ])
  })

  it('preserves release body values on normalized REST releases', async () => {
    const fetch = routeFetch(() =>
      json([
        {
          id: 1,
          tag_name: 'v1.1.0',
          draft: true,
          body: 'Manual note\n\n<!-- release-drafter:start -->\n* PR #1\n<!-- release-drafter:end -->',
        },
        { id: 2, tag_name: 'v1.0.1', body: '' },
        { id: 3, tag_name: 'v1.0.0', body: null },
      ]),
    )
    await expect(
      createAdapter(fetch).listReleases({ repository }),
    ).resolves.toEqual([
      {
        id: 1,
        tagName: 'v1.1.0',
        draft: true,
        body: 'Manual note\n\n<!-- release-drafter:start -->\n* PR #1\n<!-- release-drafter:end -->',
      },
      { id: 2, tagName: 'v1.0.1', body: '' },
      { id: 3, tagName: 'v1.0.0', body: null },
    ])
  })

  it.each([{ tag_name: 'v1' }, { id: 1 }])(
    'rejects malformed releases: %j',
    async (release) => {
      await expect(
        createAdapter(routeFetch(() => json([release]))).listReleases({
          repository,
        }),
      ).rejects.toThrow('omitted its id or tag name')
    },
  )

  it.each([{}, { default_branch: '  ' }])(
    'rejects an absent or blank default branch: %j',
    async (response) => {
      await expect(
        createAdapter(routeFetch(() => json(response))).getDefaultBranch(
          repository,
        ),
      ).rejects.toThrow('blank default branch')
    },
  )

  it.each([{ encoding: 'utf-8', content: 'text' }, { encoding: 'base64' }])(
    'rejects unusable config content without a ref: %j',
    async (response) => {
      const fetch = routeFetch((url) => {
        expect(url.searchParams.has('ref')).toBe(false)
        return json(response)
      })
      await expect(
        createAdapter(fetch).getRepositoryConfig({
          repository,
          path: 'config.yml',
        }),
      ).rejects.toThrow('not base64 content')
    },
  )

  it.each([
    'refs/pull/no/head',
    'refs/pull/1/head',
    'refs/pull/1/merge',
    'refs/tags/v1',
  ])('falls back for malformed refs or missing SHAs: %s', async (commitish) => {
    const warning = vi.fn<(message: string | Error) => void>()
    const fetch = routeFetch(() => json({}))
    await expect(
      createAdapter(fetch, {
        logger: {
          debug: vi.fn<(message: string) => void>(),
          info: vi.fn<(message: string) => void>(),
          warning,
          error: vi.fn<(error: string | Error) => void>(),
        },
      }).resolveCommitish({ repository, commitish }),
    ).resolves.toBe('')
    expect(warning).toHaveBeenCalledOnce()
    expect(fetch).toHaveBeenCalledTimes(commitish.includes('/no/') ? 0 : 1)
  })

  it('passes unqualified commit references through without a request', async () => {
    const fetch = routeFetch(() => json({}))
    await expect(
      createAdapter(fetch).resolveCommitish({
        repository,
        commitish: 'abc123',
      }),
    ).resolves.toBe('abc123')
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each(['Existing', undefined])(
    'preserves release tag and optional existing name: %s',
    async (name) => {
      const fetch = routeFetch((_url, init) => {
        expect(JSON.parse(requestBody(init))).toEqual({
          body: 'Updated',
          draft: false,
          prerelease: false,
          tag_name: 'v1',
          target_commitish: 'main',
          ...(name ? { name } : {}),
        })
        return json({ id: 1, tag_name: 'v1' })
      })
      await createAdapter(fetch).updateRelease({
        repository,
        release: { id: 1, tagName: 'v1', ...(name ? { name } : {}) },
        payload: {
          name: '',
          tag: '',
          body: 'Updated',
          draft: false,
          prerelease: false,
          targetCommitish: 'main',
          makeLatest: false,
          discussionCategoryName: 'Announcements',
        },
      })
    },
  )
})

describe('GitHub-compatible REST mechanics', () => {
  it('defines the shared Gitea-compatible endpoint map', () => {
    const endpoints = createGiteaCompatibleRestProfile('normalize').endpoints

    expect({
      commitPull: endpoints.commitPull(repository, 'a/b'),
      commits: endpoints.commits(repository),
      pullFiles: endpoints.pullFiles(repository, 7),
      pulls: endpoints.pulls(repository),
      issues: endpoints.issues(repository),
      gitCommit: endpoints.gitCommit(repository, 'refs/tags/v1'),
      pull: endpoints.pull(repository, 7),
      releases: endpoints.releases(repository),
      release: endpoints.release(repository, 9),
      releaseAssets: endpoints.releaseAssets(repository, 9),
      releaseAsset: endpoints.releaseAsset(repository, 9, 12),
    }).toEqual({
      commitPull: '/repos/octo/project/commits/a%2Fb/pull',
      commits: '/repos/octo/project/commits',
      pullFiles: '/repos/octo/project/pulls/7/files',
      pulls: '/repos/octo/project/pulls',
      issues: '/repos/octo/project/issues',
      gitCommit: '/repos/octo/project/git/commits/refs%2Ftags%2Fv1',
      pull: '/repos/octo/project/pulls/7',
      releases: '/repos/octo/project/releases',
      release: '/repos/octo/project/releases/9',
      releaseAssets: '/repos/octo/project/releases/9/assets',
      releaseAsset: '/repos/octo/project/releases/9/assets/12',
    })
  })

  it('loads the default branch and repository config through bounded REST operations', async () => {
    const fetch = routeFetch((url) => {
      if (url.pathname.endsWith('/repos/octo/project')) {
        return json({ default_branch: 'trunk' })
      }
      expect(url.pathname).toBe(
        '/api/v1/repos/octo/project/contents/.github/release-drafter.yml',
      )
      expect(url.searchParams.get('ref')).toBe('trunk')
      return json({
        encoding: 'base64',
        content: Buffer.from('template: "$CHANGES"\n').toString('base64'),
      })
    })
    const adapter = createAdapter(fetch)

    await expect(adapter.getDefaultBranch(repository)).resolves.toBe('trunk')
    await expect(
      adapter.getRepositoryConfig({
        repository,
        path: '.github/release-drafter.yml',
        ref: 'trunk',
      }),
    ).resolves.toBe('template: "$CHANGES"\n')
  })

  it('keeps default comparison, request, item, and pagination limits coherent', () => {
    expect(
      defaultRestAdapterLimits.maxComparisonCommits + 1,
    ).toBeLessThanOrEqual(defaultRestAdapterLimits.maxRequestsPerOperation)
    expect(defaultRestAdapterLimits.maxChangedFiles).toBeLessThanOrEqual(
      defaultRestAdapterLimits.maxItemsPerList,
    )
    expect(defaultRestAdapterLimits.maxChangedFiles).toBeLessThanOrEqual(
      defaultRestAdapterLimits.maxPages * defaultRestAdapterLimits.pageSize,
    )
  })

  it('reads pull request validation data from the shared pull endpoint', async () => {
    const fetch = routeFetch((url) => {
      expect(url.pathname).toBe('/api/v1/repos/octo/project/pulls/12')
      return json(
        pull(12, {
          title: '  feat: add search  ',
          labels: ['feature', { name: 'approved' }, null, { name: null }],
          base: { ref: '  release/2.x  ' },
        }),
      )
    })

    await expect(
      createAdapter(fetch).getPullRequest({ repository, number: 12 }),
    ).resolves.toEqual({
      number: 12,
      title: 'feat: add search',
      labels: ['feature', 'approved'],
      baseRefName: 'release/2.x',
    })
  })

  it.each([
    {
      name: 'different number',
      response: pull(13),
      expected: 'different number',
    },
    {
      name: 'blank title',
      response: pull(12, { title: '  ' }),
      expected: 'blank title',
    },
    {
      name: 'blank base branch',
      response: pull(12, { base: { ref: '  ' } }),
      expected: 'blank base branch',
    },
  ])('rejects a pull request with a $name', async ({ response, expected }) => {
    const fetch = routeFetch(() => json(response))

    await expect(
      createAdapter(fetch).getPullRequest({ repository, number: 12 }),
    ).rejects.toThrow(expected)
  })

  it('reserves changed-file capacity before commit association fan-out', async () => {
    const commits = Array.from({ length: 499 }, (_, index) =>
      commit(String(index), '2026-01-01T00:00:00Z'),
    )
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({ total_commits: commits.length, commits })
      }
      throw new Error(`Unexpected ${url.href}`)
    })

    await expect(
      createAdapter(fetch).findChanges(request({ includeChangedFiles: true })),
    ).rejects.toThrow('cannot satisfy 500 more requests')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('uses configured API URLs, explicit authentication, and treats commit-pull 404 as no PR', async () => {
    const fetch = routeFetch((url, init) => {
      expect(url.origin).toBe('https://api.example')
      expect(new Headers(init.headers).get('authorization')).toBe(
        'token secret-token',
      )
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [commit('a', '2026-01-01T00:00:00Z')],
        })
      }
      return json({ message: 'not found' }, { status: 404 })
    })
    const result = await createAdapter(fetch, {
      apiUrl: 'https://api.example/custom',
    }).findChanges(request())
    expect(result.commits).toHaveLength(1)
    expect(result.commits[0]?.associationStatus).toBe('unassociated')
    expect(result.pullRequests).toEqual([])
    expect(fetch.mock.calls.map(([input]) => requestUrl(input))).toEqual([
      'https://api.example/custom/repos/octo/project/compare/v1...main',
      'https://api.example/custom/repos/octo/project/commits/a/pull',
    ])

    const verifiedRequests2 = fetch.mock.calls
      .map(([input]) => new URL(requestUrl(input)))
      .filter((url) => url.pathname.includes('/compare/'))
    expect(verifiedRequests2).not.toHaveLength(0)
    for (const url of verifiedRequests2) {
      expect(url.pathname).toContain('v1...main')
    }
  })

  it('normalizes independently of comparison response ordering and deduplicates PRs by repository and number', async () => {
    const associated = new Map([
      [
        'a',
        pull(2, { merge_commit_sha: 'a', merged_at: '2026-01-03T00:00:00Z' }),
      ],
      [
        'b',
        pull(2, { merge_commit_sha: 'b', merged_at: '2026-01-03T00:00:00Z' }),
      ],
      [
        'c',
        pull(1, { merge_commit_sha: 'c', merged_at: '2026-01-02T00:00:00Z' }),
      ],
    ])
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 3,
          commits: [
            commit('c', '2026-01-03T00:00:00Z'),
            commit('a', '2026-01-01T00:00:00Z'),
            commit('b', '2026-01-02T00:00:00Z'),
          ],
        })
      }
      const sha = /\/commits\/([^/]+)\/pull$/.exec(url.pathname)?.[1]
      return json(associated.get(sha ?? '') ?? {})
    })
    const result = await createAdapter(fetch).findChanges(request())
    expect(result.commits.map(({ oid }) => oid)).toEqual(['a', 'b', 'c'])
    expect(result.pullRequests.map(({ number }) => number)).toEqual([1, 2])
    expect(result.commits[0]?.associatedPullRequests).toEqual([
      { number: 2, baseRepository: 'octo/project' },
    ])
    expect(result.commits[1]?.associatedPullRequests).toEqual([
      { number: 2, baseRepository: 'octo/project' },
    ])
    expect(result.commits[0]).toMatchObject({
      url: 'https://forge.example/octo/project/commit/a',
      authoredAt: '2026-01-01T00:00:00Z',
      committedAt: '2026-01-01T00:00:00Z',
      associationStatus: 'associated',
      author: { name: 'Git a', email: 'a@example.com' },
    })
    expect(result.commits[0]?.authors).toBeUndefined()
  })

  it.each([
    [{ commits: [commit('a', '2026-01-01T00:00:00Z')] }, 'prove completeness'],
    [
      { total_commits: 2, commits: [commit('a', '2026-01-01T00:00:00Z')] },
      'incomplete or truncated',
    ],
  ])('rejects incomplete comparison payloads', async (comparison, message) => {
    const fetch = routeFetch(() => json(comparison))
    await expect(createAdapter(fetch).findChanges(request())).rejects.toThrow(
      message,
    )
  })

  it('rejects oversized comparison bodies before consuming advertised payloads', async () => {
    const fetch = routeFetch(
      () =>
        new Response('ignored', {
          headers: { 'content-length': '1000' },
        }),
    )
    await expect(
      createAdapter(fetch, { limits: { maxComparisonBytes: 100 } }).findChanges(
        request(),
      ),
    ).rejects.toThrow('100 byte response-size limit')
  })

  it('rejects comparisons above the configured commit-count bound', async () => {
    const fetch = routeFetch(() =>
      json({
        total_commits: 2,
        commits: [
          commit('a', '2026-01-01T00:00:00Z'),
          commit('b', '2026-01-02T00:00:00Z'),
        ],
      }),
    )
    await expect(
      createAdapter(fetch, { limits: { maxComparisonCommits: 1 } }).findChanges(
        request(),
      ),
    ).rejects.toThrow('above the 1 commit limit')
  })

  it('preflights commit lookup requests before starting concurrent fan-out', async () => {
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 2,
          commits: [
            commit('a', '2026-01-01T00:00:00Z'),
            commit('b', '2026-01-02T00:00:00Z'),
          ],
        })
      }
      throw new Error(`Commit lookup should not have started: ${url.href}`)
    })
    await expect(
      createAdapter(fetch, {
        limits: { maxComparisonCommits: 2, maxRequestsPerOperation: 2 },
      }).findChanges(request()),
    ).rejects.toThrow('cannot satisfy 2 more requests')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('bounds unadvertised streamed response bodies', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(80))
        controller.enqueue(new Uint8Array(80))
        controller.close()
      },
    })
    const fetch = routeFetch(() => new Response(stream))
    await expect(
      createAdapter(fetch, { limits: { maxComparisonBytes: 100 } }).findChanges(
        request(),
      ),
    ).rejects.toThrow('100 byte response-size limit')
  })

  it('keeps timeout active while response bodies are being read', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      const signal = init?.signal
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          signal?.addEventListener('abort', () =>
            controller.error(new DOMException('aborted', 'AbortError')),
          )
        },
      })
      return new Response(stream)
    })
    await expect(
      createAdapter(fetch, { limits: { timeoutMs: 10 } }).findChanges(
        request(),
      ),
    ).rejects.toThrow('timed out after 10ms')
  })

  it('loads changed files through bounded pagination and rejects incomplete file lists', async () => {
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [commit('a', '2026-01-01T00:00:00Z')],
        })
      }
      if (url.pathname.endsWith('/commits/a/pull')) {
        return json(pull(1, { merge_commit_sha: 'a', changed_files: 3 }))
      }
      if (url.pathname.endsWith('/pulls/1/files')) {
        return url.searchParams.get('page') === '1'
          ? json(
              [{ filename: 'b.ts' }, { filename: 'a.ts' }],
              {},
              { 'x-total-count': '3' },
            )
          : json([{ filename: 'c.ts' }], {}, { 'x-total-count': '3' })
      }
      throw new Error(`Unexpected ${url.href}`)
    })
    const result = await createAdapter(fetch, {
      limits: { pageSize: 2 },
    }).findChanges(request({ includeChangedFiles: true }))
    expect(result.pullRequests[0]?.changedFiles).toEqual([
      'a.ts',
      'b.ts',
      'c.ts',
    ])
  })

  it('rejects changed-file responses that disagree with the advertised count', async () => {
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [commit('a', '2026-01-01T00:00:00Z')],
        })
      }
      if (url.pathname.endsWith('/commits/a/pull')) {
        return json(pull(1, { changed_files: 2 }))
      }
      if (url.pathname.endsWith('/pulls/1/files')) {
        return json([{ filename: 'only.ts' }])
      }
      throw new Error(`Unexpected ${url.href}`)
    })
    await expect(
      createAdapter(fetch).findChanges(request({ includeChangedFiles: true })),
    ).rejects.toThrow('expected 2 files but received 1')
  })

  it('rejects changed-file advertised and returned item counts above configured bounds', async () => {
    const advertisedFetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [commit('a', '2026-01-01T00:00:00Z')],
        })
      }
      if (url.pathname.endsWith('/commits/a/pull')) {
        return json(pull(1, { changed_files: 2 }))
      }
      throw new Error(`File pagination should not have started: ${url.href}`)
    })
    await expect(
      createAdapter(advertisedFetch, {
        limits: { maxChangedFiles: 1 },
      }).findChanges(request({ includeChangedFiles: true })),
    ).rejects.toThrow('above the 1 file limit')
    expect(advertisedFetch).toHaveBeenCalledTimes(2)

    const itemFetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [commit('a', '2026-01-01T00:00:00Z')],
        })
      }
      if (url.pathname.endsWith('/commits/a/pull')) {
        return json(pull(1, { changed_files: null }))
      }
      if (url.pathname.endsWith('/pulls/1/files')) {
        return json([{ filename: 'one.ts' }, { filename: 'two.ts' }])
      }
      throw new Error(`Unexpected ${url.href}`)
    })
    await expect(
      createAdapter(itemFetch, { limits: { maxChangedFiles: 1 } }).findChanges(
        request({ includeChangedFiles: true }),
      ),
    ).rejects.toThrow('exceeded the 1 item limit')
  })

  it('continues short server-capped pages when a valid total proves more items exist', async () => {
    const fetch = routeFetch((url) => {
      const page = Number(url.searchParams.get('page'))
      expect(url.searchParams.get('limit')).toBe('5')
      return json(
        page === 1
          ? [
              { id: 1, tag_name: 'v1' },
              { id: 2, tag_name: 'v2' },
            ]
          : [
              { id: 3, tag_name: 'v3' },
              { id: 4, tag_name: 'v4' },
            ],
        {},
        { 'x-total-count': '4' },
      )
    })
    await expect(
      createAdapter(fetch, { limits: { pageSize: 5 } }).listReleases({
        repository,
      }),
    ).resolves.toHaveLength(4)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('rejects paginated rows above the advertised total count', async () => {
    const fetch = routeFetch(() =>
      json(
        [
          { id: 1, tag_name: 'v1' },
          { id: 2, tag_name: 'v2' },
        ],
        {},
        { 'x-total-count': '1' },
      ),
    )
    await expect(
      createAdapter(fetch).listReleases({ repository }),
    ).rejects.toThrow('above the advertised total of 1')
  })

  it('rejects pagination that cannot prove completion within its page bound', async () => {
    const fetch = routeFetch(() => json([{ id: 1, tag_name: 'v1' }]))
    await expect(
      createAdapter(fetch, {
        limits: { pageSize: 1, maxPages: 2 },
      }).listReleases({ repository }),
    ).rejects.toThrow('2 page limit')
  })

  it('resolves lightweight and annotated tag refs to commits', async () => {
    const fetch = routeFetch((url) => {
      if (url.pathname.endsWith('/git/commits/lightweight'))
        return json({ sha: 'commit-sha' })
      if (url.pathname.endsWith('/git/commits/annotated'))
        return json({ sha: 'peeled-sha' })
      throw new Error(`Unexpected ${url.href}`)
    })
    const adapter = createAdapter(fetch)
    await expect(
      adapter.resolveCommitish({
        repository,
        commitish: 'refs/tags/lightweight',
      }),
    ).resolves.toBe('commit-sha')
    await expect(
      adapter.resolveCommitish({
        repository,
        commitish: 'refs/tags/annotated',
      }),
    ).resolves.toBe('peeled-sha')
  })

  it('applies the profile qualified-ref policy to release targets', async () => {
    await expect(
      createAdapter(vi.fn()).resolveCommitish({
        repository,
        commitish: 'refs/heads/feature/test',
      }),
    ).resolves.toBe('feature/test')
    const preserveFetch = vi.fn<typeof globalThis.fetch>()
    const preservingAdapter = createGitHubCompatibleRestAdapter(
      { ...profile, qualifiedRefMode: 'preserve' },
      { token: 'secret-token', fetch: preserveFetch },
    )
    await expect(
      preservingAdapter.resolveCommitish({
        repository,
        commitish: 'refs/heads/feature/test',
      }),
    ).resolves.toBe('refs/heads/feature/test')
    await expect(
      preservingAdapter.resolveCommitish({
        repository,
        commitish: 'refs/tags/v1.0.0',
      }),
    ).resolves.toBe('refs/tags/v1.0.0')
    expect(preserveFetch).not.toHaveBeenCalled()
  })

  it('resolves pull refs and filters associated PRs from another base repository', async () => {
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [commit('a', '2026-01-01T00:00:00Z')],
        })
      }
      if (url.pathname.endsWith('/commits/a/pull')) {
        return json(
          pull(7, {
            merge_commit_sha: 'a',
            base: { ref: 'main', repo: { full_name: 'other/repo' } },
          }),
        )
      }
      if (url.pathname.endsWith('/pulls/9')) {
        return json({
          head: { sha: 'head-sha' },
          merge_commit_sha: 'merge-sha',
        })
      }
      throw new Error(`Unexpected ${url.href}`)
    })
    const adapter = createAdapter(fetch)
    const changes = await adapter.findChanges(request())
    expect(changes.pullRequests).toEqual([])
    await expect(
      adapter.resolveCommitish({ repository, commitish: 'refs/pull/9/head' }),
    ).resolves.toBe('head-sha')
    await expect(
      adapter.resolveCommitish({ repository, commitish: 'refs/pull/9/merge' }),
    ).resolves.toBe('merge-sha')
  })

  it('normalizes list/create/update release operations and preserves drafts', async () => {
    const methods: string[] = []
    const bodies: unknown[] = []
    const fetch = routeFetch(async (_url, init) => {
      methods.push(init.method ?? 'GET')
      if (init.body) bodies.push(JSON.parse(requestBody(init)))
      if ((init.method ?? 'GET') === 'GET') {
        return json([
          {
            id: 1,
            tag_name: 'v1',
            name: 'One',
            draft: true,
            target_commitish: 'main',
            html_url: 'https://forge.example/release/1',
          },
        ])
      }
      return json(
        {
          id: init.method === 'POST' ? 2 : 1,
          tag_name: 'v2',
          name: 'Two',
          draft: true,
        },
        { status: init.method === 'POST' ? 201 : 200 },
      )
    })
    const adapter = createAdapter(fetch)
    const releases = await adapter.listReleases({ repository })
    expect(releases[0]).toMatchObject({ id: 1, tagName: 'v1', draft: true })
    const payload = {
      name: 'Two',
      tag: 'v2',
      body: 'notes',
      targetCommitish: 'main',
      prerelease: false,
      makeLatest: true,
      draft: true,
    }
    await expect(
      adapter.createRelease({ repository, payload }),
    ).resolves.toMatchObject({
      id: 2,
      tagName: 'v2',
      draft: true,
    })
    const existingRelease = releases[0]
    expect(existingRelease).toBeDefined()
    if (!existingRelease) throw new Error('Expected one release')
    await expect(
      adapter.updateRelease({ repository, release: existingRelease, payload }),
    ).resolves.toMatchObject({ id: 1, tagName: 'v2', draft: true })
    expect(methods).toEqual(['GET', 'POST', 'PATCH'])
    expect(bodies).toEqual([
      {
        body: 'notes',
        draft: true,
        name: 'Two',
        prerelease: false,
        tag_name: 'v2',
        target_commitish: 'main',
      },
      {
        body: 'notes',
        draft: true,
        name: 'Two',
        prerelease: false,
        tag_name: 'v2',
        target_commitish: 'main',
      },
    ])
  })

  it('redacts tokens from transport and HTTP errors', async () => {
    const transport = routeFetch(() => {
      throw new Error('secret-token escaped')
    })
    await expect(
      createAdapter(transport).listReleases({ repository }),
    ).rejects.toThrow('[REDACTED] escaped')

    const http = routeFetch(() =>
      json({ message: 'secret-token rejected' }, { status: 500 }),
    )
    const error = await createAdapter(http)
      .listReleases({ repository })
      .catch((caught: unknown) => caught)
    expect(String(error)).not.toContain('secret-token')
    expect(String(error)).toContain('[REDACTED]')
  })

  it('redacts the complete HTTP body before truncating boundary-crossing tokens', async () => {
    const token = 'SECRET_TOKEN_BOUNDARY'
    const http = routeFetch(
      () => new Response(`${'x'.repeat(495)}${token}`, { status: 500 }),
    )
    const error = await createAdapter(http, { token })
      .listReleases({ repository })
      .catch((caught: unknown) => caught)
    expect(String(error)).not.toContain('SECRET')
    expect(String(error)).not.toContain(token)
  })

  it('prefers PR login identity, never invents an email user, and labels new only with bounded proof', async () => {
    const logger = {
      debug: vi.fn<(message: string) => void>(),
      info: vi.fn<(message: string) => void>(),
      warning: vi.fn<(error: string | Error) => void>(),
      error: vi.fn<(error: string | Error) => void>(),
    } satisfies Logger
    let bounded = false
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [commit('a', '2026-01-01T00:00:00Z')],
        })
      }
      if (url.pathname.endsWith('/commits/a/pull')) {
        return json(
          pull(1, {
            merge_commit_sha: 'a',
            merged_at: '2026-01-02T00:00:00Z',
            user: { login: 'pr-user' },
          }),
        )
      }
      if (url.pathname.endsWith('/pulls')) {
        return bounded
          ? json([pull(1)], {}, { 'x-total-count': '100' })
          : json([
              pull(1, {
                user: { login: 'pr-user' },
                merged_at: '2026-01-02T00:00:00Z',
              }),
            ])
      }
      throw new Error(`Unexpected ${url.href}`)
    })
    const adapter = createAdapter(fetch, { logger })
    const proven = await adapter.findChanges(
      request({ includeNewContributors: true, historyLimit: 2 }),
    )
    expect(proven.newContributorLogins).toEqual(new Set(['pr-user']))
    expect(proven.commits[0]?.authors).toBeUndefined()
    expect(proven.commits[0]?.author).toEqual({
      name: 'Git a',
      email: 'a@example.com',
    })

    bounded = true
    const uncertain = await adapter.findChanges(
      request({ includeNewContributors: true, historyLimit: 2 }),
    )
    expect(uncertain.newContributorLogins).toEqual(new Set())
    expect(logger.warning).toHaveBeenCalledWith(
      expect.stringContaining('will not be labeled new'),
    )

    const verifiedRequests3 = fetch.mock.calls
      .map(([input]) => new URL(requestUrl(input)))
      .filter((url) => url.pathname.endsWith('/pulls'))
    expect(verifiedRequests3).not.toHaveLength(0)
    for (const url of verifiedRequests3) {
      expect(url.searchParams.get('poster')).toBe('pr-user')
      expect(url.searchParams.get('limit')).toBe(
        String(defaultRestAdapterLimits.pageSize),
      )
    }
  })

  it('uses configured pageSize while searching later pages and stops once a prior merged PR is found', async () => {
    const historyPages: number[] = []
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [commit('a', '2026-01-03T00:00:00Z')],
        })
      }
      if (url.pathname.endsWith('/commits/a/pull')) {
        return json(
          pull(3, {
            merge_commit_sha: 'a',
            merged_at: '2026-01-03T00:00:00Z',
            user: { login: 'history-user' },
          }),
        )
      }
      if (url.pathname.endsWith('/pulls')) {
        const page = Number(url.searchParams.get('page'))
        historyPages.push(page)
        return page === 1
          ? json(
              [
                pull(3, {
                  merged_at: '2026-01-03T00:00:00Z',
                  user: { login: 'history-user' },
                }),
                pull(4, {
                  merged_at: '2026-01-04T00:00:00Z',
                  user: { login: 'history-user' },
                }),
              ],
              {},
              { 'x-total-count': '10' },
            )
          : json(
              [
                pull(1, {
                  merged_at: '2026-01-01T00:00:00Z',
                  user: { login: 'history-user' },
                }),
              ],
              {},
              { 'x-total-count': '10' },
            )
      }
      throw new Error(`Unexpected ${url.href}`)
    })
    const result = await createAdapter(fetch, {
      limits: { pageSize: 2 },
    }).findChanges(request({ includeNewContributors: true, historyLimit: 15 }))
    expect(result.newContributorLogins).toEqual(new Set())
    expect(historyPages).toEqual([1, 2])

    const verifiedRequests4 = fetch.mock.calls
      .map(([input]) => new URL(requestUrl(input)))
      .filter((url) => url.pathname.endsWith('/pulls'))
    expect(verifiedRequests4).not.toHaveLength(0)
    for (const url of verifiedRequests4) {
      expect(url.searchParams.get('limit')).toBe('2')
    }
  })

  it('stops PR history pagination on page 1 when a prior merged PR is found even above maxItemsPerList', async () => {
    const historyPages: number[] = []
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [commit('a', '2026-01-05T00:00:00Z')],
        })
      }
      if (url.pathname.endsWith('/commits/a/pull')) {
        return json(
          pull(5, {
            merge_commit_sha: 'a',
            merged_at: '2026-01-05T00:00:00Z',
            user: { login: 'veteran' },
          }),
        )
      }
      if (url.pathname.endsWith('/pulls')) {
        const page = Number(url.searchParams.get('page'))
        historyPages.push(page)
        return json(
          [
            pull(1, {
              merged_at: '2025-01-01T00:00:00Z',
              user: { login: 'veteran' },
            }),
          ],
          {},
          { 'x-total-count': '5000' },
        )
      }
      throw new Error(`Unexpected ${url.href}`)
    })

    const result = await createAdapter(fetch).findChanges(
      request({ includeNewContributors: true, historyLimit: 15 }),
    )
    expect(result.newContributorLogins).toEqual(new Set())
    expect(historyPages).toEqual([1])
  })

  it('stops pre-base commit pagination early once all direct commit candidates are eliminated', async () => {
    const commitPages: number[] = []
    const warning = vi.fn<(message: string | Error) => void>()
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [commit('direct', '2026-01-05T00:00:00Z', 'veteran')],
        })
      }
      if (url.pathname.endsWith('/commits/direct/pull')) {
        return json({ message: 'not found' }, { status: 404 })
      }
      if (url.pathname.endsWith('/commits')) {
        const page = Number(url.searchParams.get('page'))
        commitPages.push(page)
        return json(
          [commit('older', '2025-12-01T00:00:00Z', 'veteran')],
          {},
          { 'x-total-count': '5000' },
        )
      }
      throw new Error(`Unexpected ${url.href}`)
    })

    const result = await createAdapter(fetch, {
      logger: {
        debug: vi.fn<(message: string) => void>(),
        info: vi.fn<(message: string) => void>(),
        warning,
        error: vi.fn<(error: string | Error) => void>(),
      },
    }).findChanges(
      request({ includeCommits: true, includeNewContributors: true }),
    )

    expect(result.newCommitContributors).toEqual([])
    expect(commitPages).toEqual([1])
    expect(warning).not.toHaveBeenCalled()
  })

  it('conservatively warns when commit history overflows after only partial candidate elimination', async () => {
    const warning = vi.fn<(message: string | Error) => void>()
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 2,
          commits: [
            commit('direct-1', '2026-01-05T00:00:00Z', 'veteran'),
            commit('direct-2', '2026-01-06T00:00:00Z', 'unknown-user'),
          ],
        })
      }
      if (
        url.pathname.includes('/commits/') &&
        url.pathname.endsWith('/pull')
      ) {
        return json({ message: 'not found' }, { status: 404 })
      }
      if (url.pathname.endsWith('/commits')) {
        return json(
          [commit('older', '2025-12-01T00:00:00Z', 'veteran')],
          {},
          { 'x-total-count': '100' },
        )
      }
      throw new Error(`Unexpected ${url.href}`)
    })

    const result = await createAdapter(fetch, {
      limits: { maxPages: 1, pageSize: 1 },
      logger: {
        debug: vi.fn<(message: string) => void>(),
        info: vi.fn<(message: string) => void>(),
        warning,
        error: vi.fn<(error: string | Error) => void>(),
      },
    }).findChanges(
      request({ includeCommits: true, includeNewContributors: true }),
    )

    expect(result.newCommitContributors).toEqual([])
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('direct commit authors'),
    )
  })

  it('finds direct commit authors with no history before the comparison base', async () => {
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 1,
          commits: [commit('direct', '2026-01-02T00:00:00Z', 'new-user')],
        })
      }
      if (url.pathname.endsWith('/commits/direct/pull')) {
        return json({ message: 'not found' }, { status: 404 })
      }
      if (url.pathname.endsWith('/commits')) {
        return json([], {}, { 'x-total-count': '0' })
      }
      if (url.pathname.endsWith('/pulls')) {
        return json([], {}, { 'x-total-count': '0' })
      }
      throw new Error(`Unexpected ${url.href}`)
    })

    const result = await createAdapter(fetch).findChanges(
      request({ includeCommits: true, includeNewContributors: true }),
    )

    expect(result.newCommitContributors).toEqual([
      expect.objectContaining({ login: 'new-user' }),
    ])
    const requests = fetch.mock.calls.map(
      ([input]) => new URL(requestUrl(input)),
    )
    expect(
      requests
        .filter((url) => url.pathname.endsWith('/commits'))
        .map((url) => url.searchParams.get('sha')),
    ).toEqual(['v1'])
    expect(
      requests
        .filter((url) => url.pathname.endsWith('/pulls'))
        .map((url) => url.searchParams.get('poster')),
    ).toEqual(['new-user'])
  })

  it('populates parentCount from commit parents when present', async () => {
    const fetch = routeFetch((url) => {
      if (url.pathname.includes('/compare/')) {
        return json({
          total_commits: 4,
          commits: [
            { ...commit('root', '2026-01-01T00:00:00Z', 'alice'), parents: [] },
            {
              ...commit('single', '2026-01-02T00:00:00Z', 'alice'),
              parents: [{ sha: 'root' }],
            },
            {
              ...commit('merge', '2026-01-03T00:00:00Z', 'maintainer'),
              parents: [{ sha: 'single' }, { sha: 'branch' }],
            },
            {
              ...commit('unknown', '2026-01-04T00:00:00Z', 'bob'),
              parents: null,
            },
          ],
        })
      }
      if (
        url.pathname.includes('/commits/') &&
        url.pathname.endsWith('/pull')
      ) {
        return json({ message: 'not found' }, { status: 404 })
      }
      throw new Error(`Unexpected ${url.href}`)
    })

    const result = await createAdapter(fetch).findChanges(request())
    const byOid = new Map(
      result.commits.map((entry) => [entry.oid, entry.parentCount]),
    )
    expect(byOid.get('root')).toBe(0)
    expect(byOid.get('single')).toBe(1)
    expect(byOid.get('merge')).toBe(2)
    expect(byOid.get('unknown')).toBeUndefined()
    expect(
      'parentCount' in
        (result.commits.find((entry) => entry.oid === 'unknown') ?? {}),
    ).toBe(false)
  })

  it('skips malformed out-of-window closed issues while still rejecting malformed in-window issues', async () => {
    const validFetch = routeFetch((url) => {
      const path = url.pathname
      if (path.includes('/compare/')) {
        return json({
          commits: [commit('a', '2026-01-02T00:00:00Z')],
          total_commits: 1,
        })
      }
      if (path.endsWith('/pull'))
        return json({ message: 'not found' }, { status: 404 })
      if (path.endsWith('/issues')) {
        return json(
          [
            {
              number: 1,
              title: '',
              state: 'closed',
              closed_at: '2025-12-31T00:00:00Z',
            },
            {
              number: 2,
              title: '',
              state: 'closed',
              closed_at: null,
            },
            {
              number: 3,
              title: 'Valid in-window issue',
              state: 'closed',
              closed_at: '2026-01-02T12:00:00Z',
            },
          ],
          {},
          { 'x-total-count': '3' },
        )
      }
      throw new Error(`Unexpected ${path}`)
    })

    const result = await createAdapter(validFetch).findChanges(
      request({
        includeIssues: true,
        since: '2026-01-01T00:00:00Z',
        until: '2026-01-03T00:00:00Z',
      }),
    )
    expect(result.issues?.map(({ number }) => number)).toEqual([3])

    const invalidInWindowFetch = routeFetch((url) => {
      const path = url.pathname
      if (path.includes('/compare/')) {
        return json({
          commits: [commit('a', '2026-01-02T00:00:00Z')],
          total_commits: 1,
        })
      }
      if (path.endsWith('/pull'))
        return json({ message: 'not found' }, { status: 404 })
      if (path.endsWith('/issues')) {
        return json(
          [
            {
              number: 4,
              title: '',
              state: 'closed',
              closed_at: '2026-01-02T12:00:00Z',
            },
          ],
          {},
          { 'x-total-count': '1' },
        )
      }
      throw new Error(`Unexpected ${path}`)
    })
    await expect(
      createAdapter(invalidInWindowFetch).findChanges(
        request({
          includeIssues: true,
          since: '2026-01-01T00:00:00Z',
          until: '2026-01-03T00:00:00Z',
        }),
      ),
    ).rejects.toThrow('Closed issue #4 did not contain a title')
  })

  it('verifies direct-commit and multi-PR new contributors with bounded history and error fallbacks', async () => {
    const warnings: string[] = []
    const warnLogger: Logger = {
      debug() {},
      info() {},
      warning(message) {
        warnings.push(String(message))
      },
      error() {},
    }
    const fetchDirect = routeFetch((url) => {
      const path = url.pathname
      if (path.includes('/compare/')) {
        return json({
          commits: [
            commit('c-new-login', '2026-01-05T00:00:00Z', 'alice'),
            commit('c-prior-commit', '2026-01-05T01:00:00Z', 'bob'),
            commit('c-prior-pr', '2026-01-05T02:00:00Z', 'carol'),
            commit('c-email-only', '2026-01-05T03:00:00Z'),
            commit('c-pr-later', '2026-01-06T00:00:00Z', 'dana'),
            commit('c-pr-earlier', '2026-01-04T00:00:00Z', 'dana'),
          ],
          total_commits: 6,
        })
      }
      if (path.endsWith('/commits/c-pr-later/pull')) {
        return json(
          pull(20, {
            merged_at: '2026-01-06T00:00:00Z',
            merge_commit_sha: 'c-pr-later',
            user: { login: 'dana', html_url: 'https://forge.example/dana' },
          }),
        )
      }
      if (path.endsWith('/commits/c-pr-earlier/pull')) {
        return json(
          pull(19, {
            merged_at: '2026-01-04T00:00:00Z',
            merge_commit_sha: 'c-pr-earlier',
            user: { login: 'dana', html_url: 'https://forge.example/dana' },
          }),
        )
      }
      if (path.endsWith('/pull')) {
        return json({ message: 'not found' }, { status: 404 })
      }
      if (path.endsWith('/commits')) {
        return json(
          [
            { sha: '', commit: {} }, // malformed historical commit is ignored
            commit('c-base', '2025-12-01T00:00:00Z', 'bob'),
          ],
          {},
          { 'x-total-count': '2' },
        )
      }
      if (path.endsWith('/pulls')) {
        const poster = url.searchParams.get('poster')
        if (poster === 'carol') {
          return json(
            [
              pull(3, {
                merged_at: '2025-11-01T00:00:00Z',
                user: { login: 'carol' },
              }),
            ],
            {},
            { 'x-total-count': '1' },
          )
        }
        if (poster === 'dana') {
          return json({ message: 'upstream error' }, { status: 403 })
        }
        return json([], {}, { 'x-total-count': '0' })
      }
      throw new Error(`Unexpected ${path}`)
    })

    const changes = await createGitHubCompatibleRestAdapter(profile, {
      token: 'secret',
      serverUrl: repository.serverUrl,
      fetch: fetchDirect,
      logger: warnLogger,
    }).findChanges(
      request({
        includeNewContributors: true,
        includeCommits: true,
      }),
    )

    expect(
      (changes.newCommitContributors ?? []).map(
        (author) => author.login ?? author.email,
      ),
    ).toEqual(['alice', 'c-email-only@example.com'])
    expect([...changes.newContributorLogins]).toEqual([])
    expect(warnings).toEqual([
      expect.stringContaining(
        'Could not prove whether dana is a new contributor',
      ),
    ])

    warnings.length = 0
    const fetchHistoryError = routeFetch((url) => {
      const path = url.pathname
      if (path.includes('/compare/')) {
        return json({
          commits: [commit('c-only', '2026-01-05T00:00:00Z', 'alice')],
          total_commits: 1,
        })
      }
      if (path.endsWith('/pull')) {
        return json({ message: 'not found' }, { status: 404 })
      }
      if (path.endsWith('/commits')) {
        return json({ message: 'history unavailable' }, { status: 403 })
      }
      throw new Error(`Unexpected ${path}`)
    })

    const fallbackChanges = await createGitHubCompatibleRestAdapter(profile, {
      token: 'secret',
      serverUrl: repository.serverUrl,
      fetch: fetchHistoryError,
      logger: warnLogger,
    }).findChanges(
      request({
        includeNewContributors: true,
        includeCommits: true,
      }),
    )

    expect(fallbackChanges.newCommitContributors).toEqual([])
    expect(warnings).toEqual([
      expect.stringContaining(
        'Could not prove whether direct commit authors are new contributors',
      ),
    ])
  })
})

describe('bounded request helpers', () => {
  it('accepts the exact request budget and rejects bound plus one', () => {
    const budget = new RequestBudget(2)
    expect(() => budget.take()).not.toThrow()
    expect(() => budget.take()).not.toThrow()
    expect(() => budget.take()).toThrow('request limit of 2')
  })

  it('honors maximum concurrency and preserves output order', async () => {
    let active = 0
    let maximumActive = 0
    const releases = new Map<number, () => void>()
    const resultPromise = mapConcurrent([3, 1, 2, 0], 2, async (value) => {
      active += 1
      maximumActive = Math.max(maximumActive, active)
      await new Promise<void>((resolve) => releases.set(value, resolve))
      active -= 1
      return `result-${value}`
    })

    await vi.waitFor(() => expect(active).toBe(2))
    releases.get(1)?.()
    await vi.waitFor(() => expect(releases.has(2)).toBe(true))
    releases.get(3)?.()
    await vi.waitFor(() => expect(releases.has(0)).toBe(true))
    releases.get(0)?.()
    releases.get(2)?.()

    await expect(resultPromise).resolves.toEqual([
      'result-3',
      'result-1',
      'result-2',
      'result-0',
    ])
    expect(maximumActive).toBe(2)
  })
})
