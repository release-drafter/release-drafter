import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { requestUrl, requestBody } from '../../../src/tests/fetch.ts'
import type { FindChangesRequest, Repository } from '@release-drafter/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { GitLabAdapter } from './index.ts'

const repository: Repository = {
  owner: 'group/subgroup',
  name: 'project',
  serverUrl: 'https://gitlab.example/',
}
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
  historyLimit: 100,
  includeChangedFiles: false,
  includeNewContributors: false,
  ...overrides,
})
const json = (
  body: unknown,
  init: ResponseInit = {},
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status: 200,
    ...init,
    headers: { 'content-type': 'application/json', ...headers },
  })
const pathOf = (input: Parameters<typeof globalThis.fetch>[0]) => {
  const url = new URL(requestUrl(input))
  return `${url.pathname}${url.search}`
}
const adapter = (
  fetch: typeof globalThis.fetch,
  limits: ConstructorParameters<typeof GitLabAdapter>[0]['limits'] = {},
) => new GitLabAdapter({ token: 'gitlab-token', fetch, limits })

const commit = (id: string, date: string, name = 'Commit Person') => ({
  id,
  title: `commit ${id}`,
  message: `commit ${id}`,
  author_name: name,
  author_email: `${id}@example.com`,
  authored_date: date,
  committed_date: date,
  web_url: `https://gitlab.example/group/subgroup/project/-/commit/${id}`,
})
const mergeRequest = (
  iid: number,
  overrides: Record<string, unknown> = {},
) => ({
  iid,
  project_id: 10,
  source_project_id: 10,
  target_project_id: 10,
  title: `MR ${iid}`,
  description: `body ${iid}`,
  state: 'merged',
  merged_at: `2026-01-0${iid}T00:00:00Z`,
  target_branch: 'main',
  source_branch: `feature-${iid}`,
  web_url: `https://gitlab.example/group/subgroup/project/-/merge_requests/${iid}`,
  author: {
    username: `user${iid}`,
    name: `Display ${iid}`,
    web_url: `https://gitlab.example/user${iid}`,
  },
  labels: ['feature'],
  merge_commit_sha: `merge-${iid}`,
  ...overrides,
})

describe('GitLab response fallbacks', () => {
  it('rejects a list whose advertised total changes between pages', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const page = new URL(requestUrl(input)).searchParams.get('page')
      return json(
        [{ tag_name: `v${page}` }],
        {},
        { 'x-total': page === '1' ? '3' : '4', 'x-next-page': '2' },
      )
    })
    await expect(adapter(fetch).listReleases({ repository })).rejects.toThrow(
      'total changed from 3 to 4',
    )
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it.each([true, false])(
    'rejects an empty final page before the advertised total, with total header: %s',
    async (keepTotal) => {
      const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
        const first =
          new URL(requestUrl(input)).searchParams.get('page') === '1'
        return json(
          first ? [{ tag_name: 'v1' }] : [],
          {},
          first
            ? { 'x-total': '3', 'x-next-page': '2' }
            : keepTotal
              ? { 'x-total': '3' }
              : {},
        )
      })
      await expect(adapter(fetch).listReleases({ repository })).rejects.toThrow(
        'expected 3 items but received 1',
      )
      expect(fetch).toHaveBeenCalledTimes(2)
    },
  )

  it('rejects lists exceeding the advertised total', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json([{ tag_name: 'v1' }, { tag_name: 'v2' }], {}, { 'x-total': '1' }),
    )
    await expect(adapter(fetch).listReleases({ repository })).rejects.toThrow(
      'received 2 items, above the advertised total of 1',
    )
  })

  it('rejects an advertised total above the operation item limit before fetching another page', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json([], {}, { 'x-total': '3' }),
    )
    await expect(
      adapter(fetch, { maxItemsPerList: 2 }).listReleases({ repository }),
    ).rejects.toThrow('advertised 3 items, above the 2 item limit')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('rejects an unadvertised list that grows beyond the item limit', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const page = new URL(requestUrl(input)).searchParams.get('page')
      return json(
        [{ tag_name: `v${page}` }],
        {},
        { 'x-next-page': String(Number(page) + 1) },
      )
    })
    await expect(
      adapter(fetch, { maxItemsPerList: 1, pageSize: 1 }).listReleases({
        repository,
      }),
    ).rejects.toThrow('exceeded the 1 item limit')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('rejects a response whose advertised byte size exceeds the limit', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json([], {}, { 'content-length': '1000' }),
    )
    await expect(
      adapter(fetch, { maxResponseBytes: 100 }).listReleases({ repository }),
    ).rejects.toThrow('100 byte response-size limit')
  })

  it.each([
    { maxPages: 0 },
    { concurrency: -1 },
    { pageSize: 1.5 },
    { retries: -1 },
    { retries: Number.NaN },
  ])(
    'rejects invalid operation limits before making requests: %j',
    async (limits) => {
      const fetch = vi.fn<typeof globalThis.fetch>()
      await expect(
        adapter(fetch, limits).listReleases({ repository }),
      ).rejects.toThrow('safe integer')
      expect(fetch).not.toHaveBeenCalled()
    },
  )

  it('rejects blank authentication before making requests', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    await expect(
      new GitLabAdapter({ token: '  ', fetch }).listReleases({ repository }),
    ).rejects.toThrow('authentication token is required')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('orders undated commits without substituting authored dates for committed dates', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) =>
      pathOf(input).includes('/compare?')
        ? json({
            commits: [
              { id: 'b' },
              { id: 'a' },
              { id: 'c', authored_date: '2026-01-01' },
              { id: 'd', created_at: '2026-01-02' },
            ],
          })
        : json([]),
    )
    const result = await adapter(fetch).findChanges(request())
    expect(result.commits).toEqual(
      [
        { id: 'a', oid: 'a' },
        { id: 'b', oid: 'b' },
        { id: 'c', oid: 'c', authoredAt: '2026-01-01' },
        { id: 'd', oid: 'd', committedAt: '2026-01-02' },
      ].map((commit) => ({
        ...commit,
        url: `https://gitlab.example/group/subgroup/project/-/commit/${commit.oid}`,
        associationStatus: 'unassociated',
        associatedPullRequests: [],
      })),
    )
  })

  it('normalizes sparse merged requests and skips unrelated or unmerged requests', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) =>
      pathOf(input).includes('/compare?')
        ? json({ commits: [{ id: 'a' }] })
        : json([
            mergeRequest(5, { state: 'opened' }),
            mergeRequest(6, { merged_at: null }),
            mergeRequest(7, { iid: undefined }),
            mergeRequest(8, { target_project_id: 20 }),
            ...[2, 1].map((iid) =>
              mergeRequest(iid, {
                merged_at: '2026-01-01',
                source_project_id: undefined,
                target_project_id: undefined,
                description: undefined,
                web_url: undefined,
                source_branch: undefined,
                target_branch: undefined,
                author: undefined,
                labels: undefined,
                merge_commit_sha: undefined,
              }),
            ),
          ]),
    )
    const result = await adapter(fetch).findChanges(
      request({ includeNewContributors: true }),
    )
    expect(result.pullRequests).toEqual(
      [1, 2].map((number) => ({
        number,
        title: `MR ${number}`,
        baseRepository: 'group/subgroup/project',
        isCrossRepository: false,
        mergedAt: '2026-01-01',
        mergeCommitOid: null,
        labels: [],
        body: null,
      })),
    )
    expect(result.commits[0]?.authors).toBeUndefined()
    expect(result.newContributorLogins).toEqual(new Set())
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('honors field selection, bot identity, labels and squash merge SHAs', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) =>
      pathOf(input).includes('/compare?')
        ? json({ commits: [{ id: 'a' }] })
        : json([
            mergeRequest(1, {
              author: { username: ' bot ', bot: true },
              labels: ['feature', '', { name: 'fix' }, {}],
              merge_commit_sha: null,
              squash_commit_sha: 'squashed',
              source_project_id: 20,
            }),
          ]),
    )
    const result = await adapter(fetch).findChanges(
      request({
        pullRequestFields: {
          body: false,
          url: false,
          baseRefName: false,
          headRefName: false,
        },
      }),
    )
    expect(result.pullRequests).toEqual([
      {
        number: 1,
        title: 'MR 1',
        baseRepository: 'group/subgroup/project',
        isCrossRepository: true,
        mergedAt: '2026-01-01T00:00:00Z',
        mergeCommitOid: 'squashed',
        labels: ['feature', 'fix'],
        author: { login: 'bot', type: 'Bot' },
      },
    ])
  })

  it('uses old paths and ignores empty diffs when no file count was advertised', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/compare?')) return json({ commits: [{ id: 'a' }] })
      if (path.includes('/diffs?'))
        return json([
          {},
          { new_path: '' },
          { old_path: 'deleted.ts' },
          { new_path: 'added.ts' },
          { old_path: 'deleted.ts' },
        ])
      return json([mergeRequest(1)])
    })
    const result = await adapter(fetch).findChanges(
      request({ includeChangedFiles: true }),
    )
    expect(result.pullRequests[0]?.changedFiles).toEqual([
      'added.ts',
      'deleted.ts',
    ])
  })

  it.each([
    ['9007199254740992', 'invalid or capped'],
    ['3', 'above the 2 file limit'],
  ])(
    'rejects unsafe or excessive changed-file counts: %s',
    async (changes_count, message) => {
      const fetch = vi.fn<typeof globalThis.fetch>(async (input) =>
        pathOf(input).includes('/compare?')
          ? json({ commits: [{ id: 'a' }] })
          : json([mergeRequest(1, { changes_count })]),
      )
      await expect(
        adapter(fetch, { maxChangedFiles: 2 }).findChanges(
          request({ includeChangedFiles: true }),
        ),
      ).rejects.toThrow(message)
      expect(fetch).toHaveBeenCalledTimes(2)
    },
  )

  it.each(['existing', 'unknown', 'failed'])(
    'keeps contributors conservative when first contribution is %s',
    async (state) => {
      const warning = vi.fn<(message: string | Error) => void>()
      const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
        const path = pathOf(input)
        if (path.includes('/compare?')) return json({ commits: [{ id: 'a' }] })
        if (path.includes('/commits/a/merge_requests?'))
          return json([mergeRequest(1)])
        if (state === 'failed')
          return json({ message: 'Forbidden' }, { status: 403 })
        return json(
          mergeRequest(
            1,
            state === 'existing' ? { first_contribution: false } : {},
          ),
        )
      })
      const result = await new GitLabAdapter({
        token: 'gitlab-token',
        fetch,
        logger: {
          debug: vi.fn<(message: string) => void>(),
          info: vi.fn<(message: string) => void>(),
          warning,
          error: vi.fn<(error: string | Error) => void>(),
        },
      }).findChanges(request({ includeNewContributors: true }))
      expect(result.newContributorLogins).toEqual(new Set())
      expect(warning).toHaveBeenCalledTimes(state === 'existing' ? 0 : 1)
      const warningMessage = expect.stringContaining('will not be labeled new')
      expect(warning.mock.calls).toEqual(
        state === 'existing' ? [] : [[warningMessage]],
      )
    },
  )

  it('retains minimal release data and created-date and tag-URL fallbacks', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json([
        { tag_name: 'v1' },
        {
          tag_name: 'v2',
          created_at: '2026-01-01',
          tag_path: 'https://gitlab.example/v2',
        },
        { tag_name: 'v3', upcoming_release: true },
      ]),
    )
    await expect(adapter(fetch).listReleases({ repository })).resolves.toEqual([
      { id: 'v1', tagName: 'v1', draft: false, prerelease: false },
      {
        id: 'v2',
        tagName: 'v2',
        createdAt: '2026-01-01',
        url: 'https://gitlab.example/v2',
        draft: false,
        prerelease: false,
      },
    ])
  })

  it('maps GitLab release descriptions onto normalized release bodies', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json([
        {
          tag_name: 'v1.1.0',
          description:
            'Manual note\n\n<!-- release-drafter:start -->\n* MR !1\n<!-- release-drafter:end -->',
        },
        { tag_name: 'v1.0.1', description: '' },
        { tag_name: 'v1.0.0', description: null },
      ]),
    )
    await expect(adapter(fetch).listReleases({ repository })).resolves.toEqual([
      {
        id: 'v1.1.0',
        tagName: 'v1.1.0',
        body: 'Manual note\n\n<!-- release-drafter:start -->\n* MR !1\n<!-- release-drafter:end -->',
        draft: false,
        prerelease: false,
      },
      {
        id: 'v1.0.1',
        tagName: 'v1.0.1',
        body: '',
        draft: false,
        prerelease: false,
      },
      {
        id: 'v1.0.0',
        tagName: 'v1.0.0',
        body: null,
        draft: false,
        prerelease: false,
      },
    ])
  })

  it.each([{}, { default_branch: '  ' }])(
    'rejects absent or blank default branches: %j',
    async (response) => {
      const fetch = vi.fn<typeof globalThis.fetch>(async () => json(response))
      await expect(adapter(fetch).getDefaultBranch(repository)).rejects.toThrow(
        'blank default branch',
      )
      await expect(
        adapter(fetch).getRepositoryConfig({ repository, path: 'config.yml' }),
      ).rejects.toThrow('blank default branch')
    },
  )

  it('uses an explicit config ref without loading the default branch', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      expect(pathOf(input)).toContain(
        '/repository/files/config.yml?ref=release',
      )
      return json({
        encoding: 'base64',
        content: Buffer.from('template: ok').toString('base64'),
      })
    })
    await expect(
      adapter(fetch).getRepositoryConfig({
        repository,
        path: 'config.yml',
        ref: ' release ',
      }),
    ).resolves.toBe('template: ok')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it.each([{ content: 'text' }, { encoding: 'base64' }])(
    'rejects invalid config content: %j',
    async (response) => {
      await expect(
        adapter(
          vi.fn<typeof globalThis.fetch>(async () => json(response)),
        ).getRepositoryConfig({ repository, path: 'config.yml', ref: 'main' }),
      ).rejects.toThrow('not base64 content')
    },
  )

  it('defaults validation labels to an empty list', async () => {
    await expect(
      adapter(
        vi.fn<typeof globalThis.fetch>(async () =>
          json(mergeRequest(1, { labels: undefined })),
        ),
      ).getPullRequest({ repository, number: 1 }),
    ).resolves.toEqual({
      number: 1,
      title: 'MR 1',
      labels: [],
      baseRefName: 'main',
    })
  })

  it.each([
    'refs/merge-requests/no/head',
    'refs/merge-requests/1/head',
    'refs/merge-requests/1/merge',
    'refs/tags/v1',
  ])(
    'falls back when a ref is malformed or its commit is absent: %s',
    async (commitish) => {
      const warning = vi.fn<(message: string | Error) => void>()
      const fetch = vi.fn<typeof globalThis.fetch>(async () => json({}))
      const gitlab = new GitLabAdapter({
        token: 'gitlab-token',
        fetch,
        logger: {
          debug: vi.fn<(message: string) => void>(),
          info: vi.fn<(message: string) => void>(),
          warning,
          error: vi.fn<(error: string | Error) => void>(),
        },
      })
      await expect(
        gitlab.resolveCommitish({ repository, commitish }),
      ).resolves.toBe('')
      expect(warning).toHaveBeenCalledOnce()
      expect(fetch).toHaveBeenCalledTimes(
        commitish.includes('/no/') ? 0 : commitish.endsWith('/merge') ? 2 : 1,
      )
    },
  )

  it('uses a squash SHA for a merge ref', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json({ squash_commit_sha: 'squashed' }),
    )
    await expect(
      adapter(fetch).resolveCommitish({
        repository,
        commitish: 'refs/merge-requests/1/merge',
      }),
    ).resolves.toBe('squashed')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('passes an unqualified commit reference through without a request', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    await expect(
      adapter(fetch).resolveCommitish({ repository, commitish: 'abc123' }),
    ).resolves.toBe('abc123')
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('GitLabAdapter', () => {
  it('loads the default branch and repository config over GitLab REST v4', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path === '/api/v4/projects/group%2Fsubgroup%2Fproject') {
        return json({ default_branch: 'trunk' })
      }
      expect(path).toBe(
        '/api/v4/projects/group%2Fsubgroup%2Fproject/repository/files/.github%2Frelease-drafter.yml?ref=trunk',
      )
      return json({
        encoding: 'base64',
        content: Buffer.from('template: "$CHANGES"\n').toString('base64'),
      })
    })
    const gitlab = adapter(fetch)

    await expect(
      gitlab.getRepositoryConfig({
        repository,
        path: '.github/release-drafter.yml',
      }),
    ).resolves.toBe('template: "$CHANGES"\n')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('shares the GitLab request budget while resolving a config default branch', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json({ default_branch: 'trunk' }),
    )

    await expect(
      adapter(fetch, { maxRequestsPerOperation: 1 }).getRepositoryConfig({
        repository,
        path: '.github/release-drafter.yml',
      }),
    ).rejects.toThrow('request limit of 1 was exceeded')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('uses normalized self-managed host, encoded project id, and private-token auth', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      expect(requestUrl(input)).toContain(
        'https://gitlab.example/api/v4/projects/group%2Fsubgroup%2Fproject/repository/compare',
      )
      expect(new Headers(init?.headers).get('private-token')).toBe(
        'gitlab-token',
      )
      return json({ compare_timeout: false, commits: [] })
    })
    const result = await adapter(fetch).findChanges(request())
    expect(result).toEqual({
      commits: [],
      pullRequests: [],
      newContributorLogins: new Set(),
    })
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('reads merge request validation data from the project endpoint', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      expect(pathOf(input)).toBe(
        '/api/v4/projects/group%2Fsubgroup%2Fproject/merge_requests/12',
      )
      return json(
        mergeRequest(12, {
          title: '  feat: add search  ',
          target_branch: '  release/2.x  ',
          labels: ['feature', { name: 'approved' }, '', {}],
        }),
      )
    })

    await expect(
      adapter(fetch).getPullRequest({ repository, number: 12 }),
    ).resolves.toEqual({
      number: 12,
      title: 'feat: add search',
      labels: ['feature', 'approved'],
      baseRefName: 'release/2.x',
    })
  })

  it.each([
    {
      name: 'different iid',
      response: mergeRequest(13),
      expected: 'different iid',
    },
    {
      name: 'blank title',
      response: mergeRequest(12, { title: '  ' }),
      expected: 'blank title',
    },
    {
      name: 'blank target branch',
      response: mergeRequest(12, { target_branch: '  ' }),
      expected: 'blank target branch',
    },
  ])('rejects a merge request with a $name', async ({ response, expected }) => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => json(response))

    await expect(
      adapter(fetch).getPullRequest({ repository, number: 12 }),
    ).rejects.toThrow(expected)
  })

  it('rejects comparison request timeouts using only the transport deadline', async () => {
    let signalAborted = false
    const timeoutFetch = vi.fn<typeof globalThis.fetch>(
      async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            signalAborted = true
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        }),
    )
    await expect(
      adapter(timeoutFetch, { timeoutMs: 1 }).findChanges(request()),
    ).rejects.toThrow('timed out after 1ms')
    expect(signalAborted).toBe(true)
    expect(timeoutFetch).toHaveBeenCalledOnce()
  })

  it('rejects comparisons without a complete commits array', async () => {
    await expect(
      adapter(vi.fn(async () => json({ compare_timeout: false }))).findChanges(
        request(),
      ),
    ).rejects.toThrow('complete commits array')
  })

  it('rejects comparisons above the configured commit limit', async () => {
    await expect(
      adapter(
        vi.fn(async () =>
          json({
            compare_timeout: false,
            commits: [commit('a', '2026-01-01'), commit('b', '2026-01-02')],
          }),
        ),
        { maxComparisonCommits: 1 },
      ).findChanges(request()),
    ).rejects.toThrow('above the 1 commit limit')
  })

  it('rejects comparisons above the configured byte limit', async () => {
    await expect(
      adapter(
        vi.fn(async () => json({ compare_timeout: false, commits: [] })),
        {
          maxComparisonBytes: 10,
        },
      ).findChanges(request()),
    ).rejects.toThrow('10 byte response-size limit')
  })

  it('rejects comparison commits without an id', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json({ compare_timeout: false, commits: [{ message: 'missing id' }] }),
    )

    await expect(adapter(fetch).findChanges(request())).rejects.toThrow(
      'GitLab comparison contained a commit without an id',
    )
  })

  it.each([
    {
      name: 'invalid iid',
      mergeRequest: mergeRequest(-1),
      error: 'Associated GitLab merge request omitted a valid iid',
    },
    {
      name: 'missing title',
      mergeRequest: mergeRequest(1, { title: undefined }),
      error: 'Associated GitLab merge request !1 omitted its title',
    },
  ])(
    'rejects an associated merge request with $name',
    async ({ mergeRequest: malformedMergeRequest, error }) => {
      const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
        const path = pathOf(input)
        if (path.includes('/repository/compare')) {
          return json({
            compare_timeout: false,
            commits: [commit('a', '2026-01-01')],
          })
        }
        if (path.includes('/commits/a/merge_requests')) {
          return json([malformedMergeRequest])
        }
        throw new Error(`Unexpected ${path}`)
      })

      await expect(adapter(fetch).findChanges(request())).rejects.toThrow(error)
    },
  )

  it('continues merge-request discovery when only comparison diffs timed out', async () => {
    const debug = vi.fn<(message: string) => void>()
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: true,
          commits: [commit('a', '2026-01-01')],
        })
      }
      if (path.includes('/commits/a/merge_requests')) {
        return json([mergeRequest(1)])
      }
      throw new Error(`Unexpected ${path}`)
    })
    const result = await new GitLabAdapter({
      token: 'gitlab-token',
      fetch,
      logger: { debug, info() {}, error() {}, warning() {} },
    }).findChanges(request())
    expect(result.commits.map(({ oid }) => oid)).toEqual(['a'])
    expect(result.pullRequests.map(({ number }) => number)).toEqual([1])
    expect(debug).toHaveBeenCalledWith(
      expect.stringContaining('merge-request discovery will continue'),
    )
  })

  it('discovers zero, one, and multiple merged MRs independent of response order', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [
            commit('c', '2026-01-03'),
            commit('a', '2026-01-01'),
            commit('b', '2026-01-02'),
          ],
        })
      }
      if (path.includes('/commits/a/merge_requests')) return json([])
      if (path.includes('/commits/b/merge_requests'))
        return json([mergeRequest(2)])
      if (path.includes('/commits/c/merge_requests')) {
        return json([mergeRequest(3), mergeRequest(1), mergeRequest(2)])
      }
      throw new Error(`Unexpected ${path}`)
    })
    const result = await adapter(fetch).findChanges(request())
    expect(result.commits.map(({ oid }) => oid)).toEqual(['a', 'b', 'c'])
    expect(result.pullRequests.map(({ number }) => number)).toEqual([1, 2, 3])
    expect(
      result.commits.map(({ associationStatus, associatedPullRequests }) => ({
        associationStatus,
        associatedPullRequests,
      })),
    ).toEqual([
      { associationStatus: 'unassociated', associatedPullRequests: [] },
      {
        associationStatus: 'associated',
        associatedPullRequests: [
          { number: 2, baseRepository: 'group/subgroup/project' },
        ],
      },
      {
        associationStatus: 'associated',
        associatedPullRequests: [
          { number: 1, baseRepository: 'group/subgroup/project' },
          { number: 2, baseRepository: 'group/subgroup/project' },
          { number: 3, baseRepository: 'group/subgroup/project' },
        ],
      },
    ])
    expect(result.commits[0]).toMatchObject({
      url: 'https://gitlab.example/group/subgroup/project/-/commit/a',
      authoredAt: '2026-01-01',
      committedAt: '2026-01-01',
      author: { name: 'Commit Person', email: 'a@example.com' },
    })
    expect(result.commits[1]?.authors).toBeUndefined()
    expect(result.pullRequests[0]).toMatchObject({
      body: 'body 1',
      url: expect.stringContaining('/merge_requests/1'),
      baseRefName: 'main',
      headRefName: 'feature-1',
      author: { login: 'user1' },
    })
  })

  it('keeps non-renderable merge requests as commit association evidence', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [commit('a', '2026-01-01')],
        })
      }
      if (path.includes('/commits/a/merge_requests')) {
        return json([
          mergeRequest(1),
          mergeRequest(2, { state: 'opened', merged_at: null }),
        ])
      }
      throw new Error(`Unexpected ${path}`)
    })

    const result = await adapter(fetch).findChanges(request())

    expect(result.pullRequests.map(({ number }) => number)).toEqual([1])
    expect(result.commits[0]).toMatchObject({
      associationStatus: 'associated',
      associatedPullRequests: [
        { number: 1, baseRepository: 'group/subgroup/project' },
        { number: 2, baseRepository: 'group/subgroup/project' },
      ],
    })
  })

  it("paginates associated merge requests above GitLab's 100-item page cap", async () => {
    const mergeRequests = Array.from({ length: 150 }, (_, index) =>
      mergeRequest(index + 1),
    )
    const pages: number[] = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      if (url.pathname.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [commit('a', '2026-01-01')],
        })
      }
      if (url.pathname.includes('/commits/a/merge_requests')) {
        const page = Number(url.searchParams.get('page'))
        pages.push(page)
        return json(
          page === 1 ? mergeRequests.slice(0, 100) : mergeRequests.slice(100),
          {},
          {
            'x-next-page': page === 1 ? '2' : '',
            'x-total': String(mergeRequests.length),
          },
        )
      }
      throw new Error(`Unexpected ${url.href}`)
    })

    const result = await adapter(fetch, {
      maxAssociatedMergeRequests: 150,
      pageSize: 150,
    }).findChanges(request({ pullRequestLimit: 150 }))

    expect(result.pullRequests).toHaveLength(150)
    expect(pages).toEqual([1, 2])

    const verifiedRequests1 = fetch.mock.calls
      .map(([input]) => new URL(requestUrl(input)))
      .filter((url) => url.pathname.includes('/commits/a/merge_requests'))
    expect(verifiedRequests1).not.toHaveLength(0)
    for (const url of verifiedRequests1) {
      expect(url.searchParams.get('per_page')).toBe('100')
    }
  })

  it('loads bounded changed files and rejects advertised incompleteness', async () => {
    const makeFetch = (diffs: unknown[]) =>
      vi.fn<typeof globalThis.fetch>(async (input) => {
        const path = pathOf(input)
        if (path.includes('/repository/compare')) {
          return json({
            compare_timeout: false,
            commits: [commit('a', '2026-01-01')],
          })
        }
        if (path.includes('/commits/a/merge_requests')) {
          return json([mergeRequest(1, { changes_count: '2' })])
        }
        if (path.includes('/merge_requests/1/diffs')) {
          return json(diffs, {}, { 'x-total': String(diffs.length) })
        }
        throw new Error(`Unexpected ${path}`)
      })
    await expect(
      adapter(
        makeFetch([{ new_path: 'b.ts' }, { old_path: 'a.ts' }]),
      ).findChanges(request({ includeChangedFiles: true })),
    ).resolves.toMatchObject({
      pullRequests: [{ changedFiles: ['a.ts', 'b.ts'] }],
    })
    await expect(
      adapter(makeFetch([{ new_path: 'only.ts' }])).findChanges(
        request({ includeChangedFiles: true }),
      ),
    ).rejects.toThrow('incomplete: expected 2 files but received 1')
  })

  it.each(['1000+', 'unknown'])(
    'rejects invalid or capped changed-file count %s before loading diffs',
    async (changesCount) => {
      const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
        const path = pathOf(input)
        if (path.includes('/repository/compare')) {
          return json({
            compare_timeout: false,
            commits: [commit('a', '2026-01-01')],
          })
        }
        if (path.includes('/commits/a/merge_requests')) {
          return json([mergeRequest(1, { changes_count: changesCount })])
        }
        throw new Error(`Unexpected ${path}`)
      })
      await expect(
        adapter(fetch).findChanges(request({ includeChangedFiles: true })),
      ).rejects.toThrow(`invalid or capped changed-file count: ${changesCount}`)
      expect(
        fetch.mock.calls.some(([input]) =>
          pathOf(input).includes('/merge_requests/1/diffs'),
        ),
      ).toBe(false)
    },
  )

  it('uses GitLab first_contribution without confusing display names for usernames', async () => {
    const warning = vi.fn<(message: string | Error) => void>()
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [commit('a', '2026-01-01', 'shared-name')],
        })
      }
      if (path.includes('/commits/a/merge_requests')) {
        return json([
          mergeRequest(1, {
            author: { username: 'actual-user', name: 'shared-name' },
          }),
        ])
      }
      if (path.includes('/merge_requests/1')) {
        return json(
          mergeRequest(1, {
            author: { username: 'actual-user', name: 'shared-name' },
            first_contribution: true,
          }),
        )
      }
      throw new Error(`Unexpected ${path}`)
    })
    const result = await new GitLabAdapter({
      token: 'gitlab-token',
      fetch,
      logger: { debug() {}, info() {}, error() {}, warning },
    }).findChanges(request({ includeNewContributors: true }))
    expect(result.newContributorLogins).toEqual(new Set(['actual-user']))
    expect(result.commits[0]?.author).toEqual({
      name: 'shared-name',
      email: 'a@example.com',
    })
    expect(result.commits[0]?.authors).toBeUndefined()
    expect(warning).not.toHaveBeenCalled()
  })

  it('bounds pagination, associated MRs, requests, and retries', async () => {
    const pageFetch = vi.fn<typeof globalThis.fetch>(async () =>
      json([], {}, { 'x-next-page': '2' }),
    )
    await expect(
      adapter(pageFetch, { maxPages: 1 }).listReleases({ repository }),
    ).rejects.toThrow('1 page limit')

    const associatedFetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [commit('a', '2026-01-01')],
        })
      }
      return json([mergeRequest(1), mergeRequest(2)])
    })
    await expect(
      adapter(associatedFetch, { maxAssociatedMergeRequests: 1 }).findChanges(
        request({ pullRequestLimit: 10 }),
      ),
    ).rejects.toThrow('1 associated merge-request limit')

    const retryFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        json({ message: 'busy' }, { status: 429 }, { 'retry-after': '0' }),
      )
      .mockResolvedValueOnce(json([]))
    await expect(
      adapter(retryFetch, {
        retries: 1,
        retryBaseDelayMs: 1,
        maxRetryDelayMs: 1,
      }).listReleases({ repository }),
    ).resolves.toEqual([])
    expect(retryFetch).toHaveBeenCalledTimes(2)

    await expect(
      adapter(
        vi.fn(async () => json([], {}, { 'x-next-page': '2' })),
        {
          maxRequestsPerOperation: 1,
          maxPages: 2,
        },
      ).listReleases({ repository }),
    ).rejects.toThrow('request limit of 1')
  })

  it.each<{
    name: string
    headers: Record<string, string>
    expectedWait: number
  }>([
    { name: 'absent', headers: {}, expectedWait: 2 },
    { name: 'valid', headers: { 'retry-after': '0.001' }, expectedWait: 1 },
    { name: 'malformed', headers: { 'retry-after': 'later' }, expectedWait: 2 },
  ])(
    'uses the correct retry delay for a $name Retry-After header',
    async ({ headers, expectedWait }) => {
      const debug = vi.fn<(message: string) => void>()
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(
          json({ message: 'busy' }, { status: 429 }, headers),
        )
        .mockResolvedValueOnce(json([]))
      await expect(
        new GitLabAdapter({
          token: 'gitlab-token',
          fetch,
          logger: { debug, info() {}, error() {}, warning() {} },
          limits: {
            retries: 1,
            retryBaseDelayMs: 2,
            maxRetryDelayMs: 10,
          },
        }).listReleases({ repository }),
      ).resolves.toEqual([])
      expect(debug).toHaveBeenCalledWith(
        expect.stringContaining(`after ${expectedWait}ms`),
      )
      expect(fetch).toHaveBeenCalledTimes(2)
    },
  )

  it('performs only one POST attempt for transient HTTP and network failures', async () => {
    const payload = {
      name: 'Two',
      tag: 'v2',
      body: 'notes',
      targetCommitish: 'main',
      prerelease: false,
      makeLatest: true,
      draft: false,
      discussionCategoryName: 'Announcements',
    }
    const transientFetch = vi.fn<typeof globalThis.fetch>(async () =>
      json({ message: 'busy' }, { status: 503 }),
    )
    await expect(
      adapter(transientFetch, { retries: 3 }).createRelease({
        repository,
        payload,
      }),
    ).rejects.toThrow('GitLab POST request failed with 503')
    expect(transientFetch).toHaveBeenCalledOnce()

    const networkFetch = vi.fn<typeof globalThis.fetch>(async () => {
      throw new Error('socket reset')
    })
    await expect(
      adapter(networkFetch, { retries: 3 }).createRelease({
        repository,
        payload,
      }),
    ).rejects.toThrow('GitLab POST request failed: socket reset')
    expect(networkFetch).toHaveBeenCalledOnce()
  })

  it('does not follow cross-origin redirects or forward the private token', async () => {
    const firstOrigin = 'https://gitlab.example'
    const secondOrigin = 'https://redirect.example'
    let secondOriginToken: string | undefined
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      if (init?.redirect !== 'manual') {
        secondOriginToken =
          new Headers(init?.headers).get('private-token') ?? undefined
        return json([])
      }
      return new Response(null, {
        status: 302,
        headers: { location: `${secondOrigin}/redirected` },
      })
    })

    await expect(
      adapter(fetch).listReleases({
        repository: { ...repository, serverUrl: firstOrigin },
      }),
    ).rejects.toThrow('GitLab GET request failed with 302')
    expect(fetch).toHaveBeenCalledOnce()
    expect(secondOriginToken).toBeUndefined()
  })

  it('redacts tokens and reports request and rate-limit metadata', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response('failure gitlab-token', {
          status: 500,
          headers: {
            'x-request-id': 'req-123',
            'ratelimit-remaining': '0',
            'ratelimit-reset': '12345',
          },
        }),
    )
    const error = await adapter(fetch, { retries: 0 })
      .listReleases({ repository })
      .catch((caught: unknown) => caught)
    expect(String(error)).not.toContain('gitlab-token')
    expect(String(error)).toContain('[REDACTED]')
    expect(String(error)).toContain('request id: req-123')
    expect(String(error)).toContain('rate limit remaining: 0')
  })

  it('resolves branches, GitLab MR refs, tags, and gracefully falls back', async () => {
    const warning = vi.fn<(message: string | Error) => void>()
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/merge_requests/7')) {
        return json({ sha: 'head-sha', merge_commit_sha: 'merge-sha' })
      }
      if (path.includes('/repository/tags/v1')) {
        return json({ commit: { id: 'tag-sha' } })
      }
      return json({ message: 'missing' }, { status: 404 })
    })
    const instance = new GitLabAdapter({
      token: 'gitlab-token',
      fetch,
      logger: { debug() {}, info() {}, error() {}, warning },
      limits: { retries: 0 },
    })
    await expect(
      instance.resolveCommitish({ repository, commitish: 'refs/heads/main' }),
    ).resolves.toBe('main')
    await expect(
      instance.resolveCommitish({
        repository,
        commitish: 'refs/merge-requests/7/head',
      }),
    ).resolves.toBe('head-sha')
    await expect(
      instance.resolveCommitish({
        repository,
        commitish: 'refs/merge-requests/7/merge',
      }),
    ).resolves.toBe('merge-sha')
    await expect(
      instance.resolveCommitish({
        repository,
        commitish: 'refs/merge-requests/9/merge',
      }),
    ).resolves.toBe('')
    await expect(
      instance.resolveCommitish({ repository, commitish: 'refs/tags/v1' }),
    ).resolves.toBe('tag-sha')
    await expect(
      instance.resolveCommitish({ repository, commitish: 'refs/tags/missing' }),
    ).resolves.toBe('')
    expect(warning).toHaveBeenCalled()
  })

  it('resolves an open MR synthetic merge ref when merge SHAs are unavailable', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = decodeURIComponent(pathOf(input))
      if (path.includes('/merge_requests/8')) {
        return json({
          state: 'opened',
          sha: 'head-sha',
          merge_commit_sha: null,
          squash_commit_sha: null,
        })
      }
      if (path.includes('/repository/commits/refs/merge-requests/8/merge')) {
        return json({ id: 'synthetic-merge-sha' })
      }
      throw new Error(`Unexpected ${path}`)
    })

    await expect(
      adapter(fetch).resolveCommitish({
        repository,
        commitish: 'refs/merge-requests/8/merge',
      }),
    ).resolves.toBe('synthetic-merge-sha')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('lists, creates, and updates normalized no-draft releases', async () => {
    const methods: string[] = []
    const bodies: unknown[] = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      methods.push(init?.method ?? 'GET')
      if (init?.body) bodies.push(JSON.parse(requestBody(init)))
      const isWrite = init?.method === 'POST' || init?.method === 'PUT'
      const tag = init?.method === 'POST' ? 'v2' : 'v1'
      const release = {
        name: tag === 'v2' ? 'Two' : 'One',
        tag_name: tag,
        created_at: '2026-01-01T00:00:00Z',
        released_at: '2026-01-02T00:00:00Z',
        commit: { id: 'main-sha' },
        _links: { self: `https://gitlab.example/releases/${tag}` },
      }
      return json(
        isWrite
          ? release
          : [
              { ...release, tag_name: 'future', upcoming_release: true },
              release,
            ],
        { status: init?.method === 'POST' ? 201 : 200 },
        isWrite ? {} : { 'x-total': '2' },
      )
    })
    const instance = adapter(fetch)
    expect(instance.capabilities).toEqual({
      draftReleases: false,
      releaseAssets: true,
      releaseDiscussions: false,
      linkedIssues: false,
      issues: true,
    })
    await expect(instance.listReleases({ repository })).resolves.toEqual([
      expect.objectContaining({
        id: 'v1',
        tagName: 'v1',
        createdAt: '2026-01-02T00:00:00Z',
        draft: false,
        prerelease: false,
      }),
    ])
    const payload = {
      name: 'Two',
      tag: 'v2',
      body: 'notes',
      targetCommitish: 'main',
      prerelease: false,
      makeLatest: true,
      draft: false,
      discussionCategoryName: 'Announcements',
    }
    await expect(
      instance.createRelease({ repository, payload }),
    ).resolves.toMatchObject({ tagName: 'v2', draft: false })
    await expect(
      instance.updateRelease({
        repository,
        release: { id: 'v1', tagName: 'v1' },
        payload,
      }),
    ).resolves.toMatchObject({ tagName: 'v1', draft: false })
    expect(methods).toEqual(['GET', 'POST', 'PUT'])
    expect(bodies).toEqual([
      { name: 'Two', tag_name: 'v2', description: 'notes', ref: 'main' },
      { name: 'Two', description: 'notes' },
    ])
  })

  it.each(['creation', 'update'] as const)(
    'rejects prerelease %s before constructing or sending a request',
    async (operation) => {
      const fetch = vi.fn<typeof globalThis.fetch>()
      const instance = new GitLabAdapter({ token: '', fetch })
      const payload = {
        name: 'Two',
        tag: 'v2',
        body: 'notes',
        targetCommitish: 'main',
        prerelease: true,
        makeLatest: true,
        draft: false,
      }
      const result =
        operation === 'creation'
          ? instance.createRelease({ repository, payload })
          : instance.updateRelease({
              repository,
              release: { id: 'v1', tagName: 'v1' },
              payload,
            })

      await expect(result).rejects.toThrow(
        'GitLab does not support prerelease releases',
      )
      expect(fetch).not.toHaveBeenCalled()
    },
  )

  it('rejects draft creation and updates before constructing or sending a request', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    const instance = new GitLabAdapter({ token: '', fetch })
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
      instance.createRelease({ repository, payload }),
    ).rejects.toThrow('GitLab does not support draft releases')
    await expect(
      instance.updateRelease({
        repository,
        release: { id: 'v1', tagName: 'v1' },
        payload,
      }),
    ).rejects.toThrow('GitLab does not support draft releases')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('rejects releases without a tag name', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json([{ name: 'Malformed release' }], {}, { 'x-total': '1' }),
    )

    await expect(adapter(fetch).listReleases({ repository })).rejects.toThrow(
      'GitLab release response omitted its tag name',
    )
  })

  it('uses per_page=100 by default', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json([], {}, { 'x-total': '0' }),
    )

    await adapter(fetch).listReleases({ repository })

    const url = new URL(requestUrl(fetch.mock.calls[0]?.[0] as string))
    expect(url.searchParams.get('per_page')).toBe('100')
  })

  it('deduplicates contributor checks to the earliest MR per author and skips fetch when first_contribution is already present', async () => {
    const mergeRequestDetailCalls: string[] = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [
            commit('a', '2026-01-01'),
            commit('b', '2026-01-02'),
            commit('c', '2026-01-03'),
            commit('d', '2026-01-04'),
          ],
        })
      }
      if (path.includes('/commits/a/merge_requests')) {
        return json([
          mergeRequest(2, {
            merged_at: '2026-01-02T00:00:00Z',
            author: { username: 'alice' },
          }),
        ])
      }
      if (path.includes('/commits/b/merge_requests')) {
        return json([
          mergeRequest(1, {
            merged_at: '2026-01-01T00:00:00Z',
            author: { username: 'alice' },
          }),
        ])
      }
      if (path.includes('/commits/c/merge_requests')) {
        return json([
          mergeRequest(3, {
            merged_at: '2026-01-03T00:00:00Z',
            author: { username: 'bob' },
            first_contribution: true,
          }),
        ])
      }
      if (path.includes('/commits/d/merge_requests')) {
        return json([
          mergeRequest(4, {
            merged_at: '2026-01-04T00:00:00Z',
            author: { username: 'carol' },
            first_contribution: false,
          }),
        ])
      }
      if (/\/merge_requests\/\d+$/.test(path)) {
        mergeRequestDetailCalls.push(path)
        return json(
          mergeRequest(1, {
            author: { username: 'alice' },
            first_contribution: true,
          }),
        )
      }
      throw new Error(`Unexpected ${path}`)
    })

    const result = await adapter(fetch).findChanges(
      request({ includeNewContributors: true }),
    )

    expect(result.newContributorLogins).toEqual(new Set(['alice', 'bob']))
    expect(mergeRequestDetailCalls).toEqual([
      '/api/v4/projects/group%2Fsubgroup%2Fproject/merge_requests/1',
    ])
  })

  it('recognizes already-loaded first_contribution=true on a later MR by the same author and checks tied earliest MRs', async () => {
    const mergeRequestDetailCalls: string[] = []
    const warning = vi.fn<(message: string | Error) => void>()
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [
            commit('a', '2026-01-01'),
            commit('b', '2026-01-02'),
            commit('c', '2026-01-03'),
            commit('d', '2026-01-04'),
          ],
        })
      }
      if (path.includes('/commits/a/merge_requests')) {
        return json([
          mergeRequest(1, {
            merged_at: '2026-01-01T00:00:00Z',
            author: { username: 'alice' },
            first_contribution: false,
          }),
        ])
      }
      if (path.includes('/commits/b/merge_requests')) {
        return json([
          mergeRequest(2, {
            merged_at: '2026-01-01T00:00:00Z',
            author: { username: 'alice' },
            first_contribution: true,
          }),
        ])
      }
      if (path.includes('/commits/c/merge_requests')) {
        return json([
          mergeRequest(3, {
            merged_at: '2026-01-02T00:00:00Z',
            author: { username: 'bob' },
          }),
        ])
      }
      if (path.includes('/commits/d/merge_requests')) {
        return json([
          mergeRequest(4, {
            merged_at: '2026-01-02T00:00:00Z',
            author: { username: 'bob' },
          }),
        ])
      }
      if (path.endsWith('/merge_requests/3')) {
        mergeRequestDetailCalls.push(path)
        return json(mergeRequest(3, { author: { username: 'bob' } }))
      }
      if (path.endsWith('/merge_requests/4')) {
        mergeRequestDetailCalls.push(path)
        return json(
          mergeRequest(4, {
            author: { username: 'bob' },
            first_contribution: true,
          }),
        )
      }
      throw new Error(`Unexpected ${path}`)
    })

    const result = await new GitLabAdapter({
      token: 'gitlab-token',
      fetch,
      logger: {
        debug: vi.fn<(message: string) => void>(),
        info: vi.fn<(message: string) => void>(),
        warning,
        error: vi.fn<(error: string | Error) => void>(),
      },
    }).findChanges(request({ includeNewContributors: true }))

    expect(result.newContributorLogins).toEqual(new Set(['alice', 'bob']))
    expect(mergeRequestDetailCalls.sort()).toEqual([
      '/api/v4/projects/group%2Fsubgroup%2Fproject/merge_requests/3',
      '/api/v4/projects/group%2Fsubgroup%2Fproject/merge_requests/4',
    ])
    expect(warning).not.toHaveBeenCalled()
  })

  it('overlaps changed-file diff and new-contributor MR lookups in findChanges', async () => {
    let inFlight = 0
    let releaseBarrier!: () => void
    const bothStarted = new Promise<void>((resolve) => {
      releaseBarrier = resolve
    })

    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [commit('a', '2026-01-01')],
        })
      }
      if (path.includes('/commits/a/merge_requests')) {
        return json([mergeRequest(1, { changes_count: '1' })])
      }
      if (path.includes('/merge_requests/1/diffs')) {
        inFlight += 1
        if (inFlight >= 2) releaseBarrier()
        await Promise.race([
          bothStarted,
          new Promise<never>((_, reject) => {
            setTimeout(
              () => reject(new Error('diffs and contributor did not overlap')),
              1_000,
            )
          }),
        ])
        return json([{ new_path: 'src/a.ts' }], {}, { 'x-total': '1' })
      }
      if (path.endsWith('/merge_requests/1')) {
        inFlight += 1
        if (inFlight >= 2) releaseBarrier()
        await Promise.race([
          bothStarted,
          new Promise<never>((_, reject) => {
            setTimeout(
              () => reject(new Error('diffs and contributor did not overlap')),
              1_000,
            )
          }),
        ])
        return json(mergeRequest(1, { first_contribution: true }))
      }
      throw new Error(`Unexpected ${path}`)
    })

    const result = await adapter(fetch).findChanges(
      request({ includeChangedFiles: true, includeNewContributors: true }),
    )

    expect(result.pullRequests[0]?.changedFiles).toEqual(['src/a.ts'])
    expect(result.newContributorLogins).toEqual(new Set(['user1']))
  })

  it('enforces the shared concurrency limit across overlapped diff and contributor lookups', async () => {
    let active = 0
    let peakActive = 0
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [
            commit('a', '2026-01-01'),
            commit('b', '2026-01-02'),
            commit('c', '2026-01-03'),
          ],
        })
      }
      if (path.includes('/commits/a/merge_requests')) {
        return json([mergeRequest(1, { changes_count: '1' })])
      }
      if (path.includes('/commits/b/merge_requests')) {
        return json([mergeRequest(2, { changes_count: '1' })])
      }
      if (path.includes('/commits/c/merge_requests')) {
        return json([mergeRequest(3, { changes_count: '1' })])
      }
      if (path.includes('/diffs') || /\/merge_requests\/\d+$/.test(path)) {
        active += 1
        peakActive = Math.max(peakActive, active)
        await new Promise((resolve) => setTimeout(resolve, 10))
        active -= 1
        if (path.includes('/diffs')) {
          return json([{ new_path: 'file.ts' }], {}, { 'x-total': '1' })
        }
        const match = /\/merge_requests\/(\d+)$/.exec(path)
        const iid = Number(match?.[1] ?? 1)
        return json(mergeRequest(iid, { first_contribution: iid === 1 }))
      }
      throw new Error(`Unexpected ${path}`)
    })

    const result = await adapter(fetch, { concurrency: 2 }).findChanges(
      request({ includeChangedFiles: true, includeNewContributors: true }),
    )

    expect(peakActive).toBe(2)
    expect(result.pullRequests.map(({ changedFiles }) => changedFiles)).toEqual(
      [['file.ts'], ['file.ts'], ['file.ts']],
    )
    expect(result.newContributorLogins).toEqual(new Set(['user1']))
  })

  it('enforces the shared concurrency limit across diffs, contributors, and closed issues', async () => {
    let active = 0
    let peakActive = 0
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [commit('a', '2026-01-02T00:00:00Z')],
        })
      }
      if (path.includes('/commits/a/merge_requests')) {
        return json([mergeRequest(1, { changes_count: '1' })])
      }
      if (
        path.includes('/diffs') ||
        /\/merge_requests\/\d+$/.test(path) ||
        path.includes('/issues')
      ) {
        active += 1
        peakActive = Math.max(peakActive, active)
        await new Promise((resolve) => setTimeout(resolve, 10))
        active -= 1
        if (path.includes('/diffs')) {
          return json([{ new_path: 'file.ts' }], {}, { 'x-total': '1' })
        }
        if (path.includes('/issues')) {
          return json(
            [
              {
                iid: 10,
                title: 'Closed issue',
                state: 'closed',
                confidential: false,
                created_at: '2026-01-01T00:00:00Z',
                closed_at: '2026-01-02T12:00:00Z',
                labels: ['bug'],
              },
            ],
            {},
            { 'x-total': '1' },
          )
        }
        return json(mergeRequest(1, { first_contribution: true }))
      }
      throw new Error(`Unexpected ${path}`)
    })

    const result = await adapter(fetch, { concurrency: 1 }).findChanges(
      request({
        includeChangedFiles: true,
        includeNewContributors: true,
        includeIssues: true,
        since: '2026-01-01T00:00:00Z',
      }),
    )

    expect(peakActive).toBe(1)
    expect(result.pullRequests[0]?.changedFiles).toEqual(['file.ts'])
    expect(result.newContributorLogins).toEqual(new Set(['user1']))
    expect(result.issues?.map(({ number }) => number)).toEqual([10])
  })

  it('stops queued contributor lookups and suppresses contributor warnings when diff loading fails', async () => {
    const warning = vi.fn<(message: string | Error) => void>()
    const contributorCalls: string[] = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [commit('a', '2026-01-01'), commit('b', '2026-01-02')],
        })
      }
      if (path.includes('/commits/a/merge_requests')) {
        return json([mergeRequest(1, { changes_count: '2' })])
      }
      if (path.includes('/commits/b/merge_requests')) {
        return json([mergeRequest(2, { changes_count: '1' })])
      }
      if (path.includes('/merge_requests/1/diffs')) {
        return json([{ new_path: 'only.ts' }], {}, { 'x-total': '1' })
      }
      if (path.includes('/merge_requests/2/diffs')) {
        return json([{ new_path: 'ok.ts' }], {}, { 'x-total': '1' })
      }
      if (/\/merge_requests\/\d+$/.test(path)) {
        contributorCalls.push(path)
        return json({ message: 'Forbidden' }, { status: 403 })
      }
      throw new Error(`Unexpected ${path}`)
    })

    await expect(
      new GitLabAdapter({
        token: 'gitlab-token',
        fetch,
        limits: { concurrency: 1, retries: 0 },
        logger: {
          debug: vi.fn<(message: string) => void>(),
          info: vi.fn<(message: string) => void>(),
          warning,
          error: vi.fn<(error: string | Error) => void>(),
        },
      }).findChanges(
        request({ includeChangedFiles: true, includeNewContributors: true }),
      ),
    ).rejects.toThrow('incomplete: expected 2 files but received 1')

    expect(contributorCalls).toEqual([])
    expect(warning).not.toHaveBeenCalled()
  })

  it('caches project details across getDefaultBranch and getRepositoryConfig on one adapter instance', async () => {
    let projectDetailCalls = 0
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path === '/api/v4/projects/group%2Fsubgroup%2Fproject') {
        projectDetailCalls += 1
        return json({ id: 42, default_branch: 'trunk' })
      }
      if (
        path ===
        '/api/v4/projects/group%2Fsubgroup%2Fproject/repository/files/.github%2Frelease-drafter.yml?ref=trunk'
      ) {
        return json({
          encoding: 'base64',
          content: Buffer.from('template: "$CHANGES"\n').toString('base64'),
        })
      }
      throw new Error(`Unexpected ${path}`)
    })

    const gitlab = adapter(fetch)
    await expect(gitlab.getDefaultBranch(repository)).resolves.toBe('trunk')
    await expect(
      gitlab.getRepositoryConfig({
        repository,
        path: '.github/release-drafter.yml',
      }),
    ).resolves.toBe('template: "$CHANGES"\n')
    await expect(gitlab.getDefaultBranch(repository)).resolves.toBe('trunk')

    expect(projectDetailCalls).toBe(1)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('does not cache failed project details lookups on GitLabAdapter', async () => {
    let attempts = 0
    const fetch = vi.fn<typeof globalThis.fetch>(async () => {
      attempts += 1
      if (attempts === 1) {
        return json({ message: 'Service Unavailable' }, { status: 503 })
      }
      return json({ id: 42, default_branch: 'main' })
    })

    const gitlab = adapter(fetch, { retries: 0 })
    await expect(gitlab.getDefaultBranch(repository)).rejects.toThrow(
      'GitLab GET request failed with 503',
    )
    await expect(gitlab.getDefaultBranch(repository)).resolves.toBe('main')
    expect(attempts).toBe(2)
  })

  it('reuses cached numeric project id across getDefaultBranch and uploadReleaseAssets', async () => {
    let projectDetailCalls = 0
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = new URL(requestUrl(input))
      const method = init?.method ?? 'GET'
      if (
        method === 'GET' &&
        url.pathname === '/api/v4/projects/group%2Fsubgroup%2Fproject'
      ) {
        projectDetailCalls += 1
        return json({ id: 42, default_branch: 'main' })
      }
      if (method === 'GET' && url.pathname.endsWith('/packages')) {
        return json([])
      }
      if (
        method === 'PUT' &&
        url.pathname ===
          '/api/v4/projects/42/packages/generic/release-assets/v1.0.0/notes.txt'
      ) {
        return json({ message: '201 Created' }, { status: 201 })
      }
      if (method === 'POST' && url.pathname.endsWith('/assets/links')) {
        return json({ id: 1 }, { status: 201 })
      }
      throw new Error(`Unexpected ${method} ${url.pathname}`)
    })

    const dir = await mkdtemp(path.join(tmpdir(), 'gitlab-cache-test-'))
    try {
      const file = path.join(dir, 'notes.txt')
      await writeFile(file, 'hello')
      const gitlab = adapter(fetch)
      await expect(gitlab.getDefaultBranch(repository)).resolves.toBe('main')
      await gitlab.uploadReleaseAssets({
        repository,
        release: {
          id: 'v1.0.0',
          tagName: 'v1.0.0',
          draft: false,
          prerelease: false,
        },
        assets: new Map([['notes.txt', file]]),
        isNewRelease: true,
      })
      expect(projectDetailCalls).toBe(1)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('prioritizes mandatory multi-page diff lookups ahead of best-effort contributor lookups under a tight request budget', async () => {
    const warning = vi.fn<(message: string) => void>()
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const urlPath = pathOf(input)
      if (urlPath.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [commit('a', '2026-01-01')],
        })
      }
      if (urlPath.includes('/commits/a/merge_requests')) {
        // Omit changes_count so page count is unknown before fetching diffs.
        return json([mergeRequest(1)], {}, { 'x-total': '1' })
      }
      if (urlPath.includes('/merge_requests/1/diffs?page=1')) {
        return json(
          [{ new_path: 'a.ts' }],
          {},
          { 'x-total': '2', 'x-next-page': '2' },
        )
      }
      if (urlPath.includes('/merge_requests/1/diffs?page=2')) {
        return json([{ new_path: 'b.ts' }], {}, { 'x-total': '2' })
      }
      if (urlPath.endsWith('/merge_requests/1')) {
        return json(mergeRequest(1, { first_contribution: true }))
      }
      throw new Error(`Unexpected ${urlPath}`)
    })

    // compare (1) + associated MRs (1) + diffs page 1 (1) + diffs page 2 (1) = 4;
    // contributor lookup (5th) hits the budget limit and degrades to a warning
    // instead of starving diff page 2.
    const result = await new GitLabAdapter({
      token: 'test-token',
      fetch,
      limits: {
        concurrency: 4,
        pageSize: 1,
        maxRequestsPerOperation: 4,
      },
      logger: { debug() {}, info() {}, warning, error() {} },
    }).findChanges(
      request({ includeChangedFiles: true, includeNewContributors: true }),
    )
    expect(result.pullRequests[0]?.changedFiles).toEqual(['a.ts', 'b.ts'])
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('request limit of 4 was exceeded'),
    )
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it('clamps GitLab diff per_page requests to 100', async () => {
    const requestedPerPages: string[] = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(requestUrl(input))
      if (url.pathname.endsWith('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [commit('a', '2026-01-01')],
        })
      }
      if (url.pathname.endsWith('/commits/a/merge_requests')) {
        return json([mergeRequest(1)], {}, { 'x-total': '1' })
      }
      if (url.pathname.endsWith('/merge_requests/1/diffs')) {
        requestedPerPages.push(url.searchParams.get('per_page') ?? '')
        return json([{ new_path: 'a.ts' }], {}, { 'x-total': '1' })
      }
      throw new Error(`Unexpected ${url.pathname}${url.search}`)
    })

    const result = await new GitLabAdapter({
      token: 'test-token',
      fetch,
      limits: { pageSize: 300 },
    }).findChanges(request({ includeChangedFiles: true }))
    expect(result.pullRequests[0]?.changedFiles).toEqual(['a.ts'])
    expect(requestedPerPages).toEqual(['100'])
  })

  it('skips malformed out-of-window closed issues while still rejecting malformed in-window issues', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const path = pathOf(input)
      if (path.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [commit('a', '2026-01-02T00:00:00Z')],
        })
      }
      if (path.includes('/commits/a/merge_requests')) return json([])
      if (path.includes('/issues')) {
        return json(
          [
            {
              iid: 1,
              title: '',
              state: 'closed',
              confidential: false,
              closed_at: '2025-12-31T00:00:00Z',
            },
            {
              iid: 2,
              title: '',
              state: 'closed',
              confidential: false,
              closed_at: null,
            },
            {
              iid: 3,
              title: 'Valid in-window issue',
              state: 'closed',
              confidential: false,
              closed_at: '2026-01-02T12:00:00Z',
            },
          ],
          {},
          { 'x-total': '3' },
        )
      }
      throw new Error(`Unexpected ${path}`)
    })

    const result = await adapter(fetch).findChanges(
      request({
        includeIssues: true,
        since: '2026-01-01T00:00:00Z',
        until: '2026-01-03T00:00:00Z',
      }),
    )
    expect(result.issues?.map(({ number }) => number)).toEqual([3])

    const invalidInWindowFetch = vi.fn<typeof globalThis.fetch>(
      async (input) => {
        const path = pathOf(input)
        if (path.includes('/repository/compare')) {
          return json({
            compare_timeout: false,
            commits: [commit('a', '2026-01-02T00:00:00Z')],
          })
        }
        if (path.includes('/commits/a/merge_requests')) return json([])
        if (path.includes('/issues')) {
          return json(
            [
              {
                iid: 4,
                title: '',
                state: 'closed',
                confidential: false,
                closed_at: '2026-01-02T12:00:00Z',
              },
            ],
            {},
            { 'x-total': '1' },
          )
        }
        throw new Error(`Unexpected ${path}`)
      },
    )
    await expect(
      adapter(invalidInWindowFetch).findChanges(
        request({
          includeIssues: true,
          since: '2026-01-01T00:00:00Z',
          until: '2026-01-03T00:00:00Z',
        }),
      ),
    ).rejects.toThrow('GitLab issue #4 omitted its title')
  })

  it('populates parentCount from commit parent_ids when present', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const urlPath = pathOf(input)
      if (urlPath.includes('/repository/compare')) {
        return json({
          compare_timeout: false,
          commits: [
            { ...commit('root', '2026-01-01'), parent_ids: [] },
            { ...commit('single', '2026-01-02'), parent_ids: ['root'] },
            {
              ...commit('merge', '2026-01-03'),
              parent_ids: ['single', 'branch'],
            },
            { ...commit('unknown', '2026-01-04'), parent_ids: null },
          ],
        })
      }
      if (urlPath.includes('/merge_requests')) {
        return json([])
      }
      throw new Error(`Unexpected ${urlPath}`)
    })

    const result = await adapter(fetch).findChanges(request())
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
})
