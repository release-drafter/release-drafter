import { createGitHubAdapter } from '@release-drafter/github-adapter'
import nock from 'nock'
import { describe, expect, it, vi } from 'vite-plus/test'
import {
  ensureReleaseLabels,
  findReleaseCandidate,
} from '#src/scripts/release-candidate.ts'

const repository = 'release-drafter/release-drafter'
const mergeSha = 'a'.repeat(40)
const workflowSha = 'b'.repeat(40)
const options = {
  owner: 'release-drafter',
  repo: 'release-drafter',
  sha: workflowSha,
  version: '7.9.0',
}
const notFound = () => Object.assign(new Error('Not found'), { status: 404 })
const pull = () => ({
  number: 1790,
  merged_at: '2026-10-02T01:26:53Z',
  merge_commit_sha: mergeSha,
  base: { ref: 'main', repo: { full_name: repository } },
  head: { ref: 'release/v7.9.0', repo: { full_name: repository } },
  user: { login: 'release-drafter-releaser[bot]' },
  labels: [{ name: 'autorelease: pending' }],
  title: 'No structured title is required',
  body: 'No structured body is required',
})
const content = (version = '7.9.0') => ({
  data: {
    type: 'file',
    encoding: 'base64',
    content: Buffer.from(JSON.stringify({ version })).toString('base64'),
  },
})

const fixture = (pages = [[pull()]]) => {
  const iteratorImplementation = () =>
    (async function* () {
      for (const data of pages) yield { data }
    })()
  const routes = {
    'GET /repos/{owner}/{repo}/git/ref/{ref}': vi
      .fn<(params: Record<string, unknown>) => Promise<unknown>>()
      .mockRejectedValue(notFound()),
    'GET /repos/{owner}/{repo}/labels/{name}': vi
      .fn<(params: Record<string, unknown>) => Promise<unknown>>()
      .mockResolvedValue({}),
    'POST /repos/{owner}/{repo}/labels': vi
      .fn<(params: Record<string, unknown>) => Promise<unknown>>()
      .mockResolvedValue({}),
    'GET /repos/{owner}/{repo}/releases/tags/{tag}': vi
      .fn<(params: Record<string, unknown>) => Promise<unknown>>()
      .mockRejectedValue(notFound()),
    'GET /repos/{owner}/{repo}/compare/{basehead}': vi
      .fn<(params: Record<string, unknown>) => Promise<unknown>>()
      .mockResolvedValue({ data: { status: 'ahead' } }),
    'GET /repos/{owner}/{repo}/contents/{path}': vi
      .fn<(params: Record<string, unknown>) => Promise<unknown>>()
      .mockResolvedValue(content()),
    'GET /repos/{owner}/{repo}/commits/{ref}': vi
      .fn<(params: Record<string, unknown>) => Promise<unknown>>()
      .mockRejectedValue(
        Object.assign(new Error('No commit found for SHA: refs/tags/v7.9.0'), {
          status: 422,
        }),
      ),
  }
  const github = {
    paginate: {
      iterator: vi.fn<typeof iteratorImplementation>(iteratorImplementation),
    },
    request: vi.fn<
      (route: keyof typeof routes, params: Record<string, unknown>) => unknown
    >((route, params) => {
      const handler = routes[route] as
        | ((params: Record<string, unknown>) => unknown)
        | undefined
      if (!handler) throw new Error(`Unexpected route: ${route}`)
      return handler(params)
    }),
    routes,
  }
  return {
    github,
    ensureLabels: () =>
      ensureReleaseLabels(
        github as unknown as Parameters<typeof ensureReleaseLabels>[0],
        { owner: options.owner, repo: options.repo },
      ),
    find: (overrides = {}) =>
      findReleaseCandidate(
        github as unknown as Parameters<typeof findReleaseCandidate>[0],
        { ...options, ...overrides },
      ),
  }
}

describe('release candidate discovery', () => {
  it('recovers a pending merged PR across pages, draft releases, and workflow-identical commits', async () => {
    const { github, find } = fixture()
    await expect(find()).resolves.toEqual({
      number: 1790,
      version: '7.9.0',
      sha: mergeSha,
      major: '7',
      published: false,
    })
    expect(github.paginate.iterator).toHaveBeenCalledWith(
      'GET /repos/{owner}/{repo}/pulls',
      expect.objectContaining({ state: 'closed', base: 'main', per_page: 100 }),
    )
    expect(
      github.routes['GET /repos/{owner}/{repo}/compare/{basehead}'],
    ).toHaveBeenCalledWith({
      owner: options.owner,
      repo: options.repo,
      basehead: `${mergeSha}...${workflowSha}`,
    })
    for (const path of [
      'package.json',
      'packages/release-drafter/package.json',
    ]) {
      expect(
        github.routes['GET /repos/{owner}/{repo}/contents/{path}'],
      ).toHaveBeenCalledWith({
        owner: options.owner,
        repo: options.repo,
        path,
        ref: mergeSha,
      })
    }
    expect(
      github.routes['GET /repos/{owner}/{repo}/git/ref/{ref}'],
    ).toHaveBeenCalledWith({
      owner: options.owner,
      repo: options.repo,
      ref: 'tags/v7.9.0',
    })
    expect(
      github.routes['GET /repos/{owner}/{repo}/commits/{ref}'],
    ).not.toHaveBeenCalled()

    // Later API page
    await expect(fixture([[], [pull()]]).find()).resolves.toMatchObject({
      number: 1790,
    })

    // Existing draft release
    const draftFixture = fixture()
    draftFixture.github.routes[
      'GET /repos/{owner}/{repo}/releases/tags/{tag}'
    ].mockResolvedValue({ data: { draft: true } })
    await expect(draftFixture.find()).resolves.toMatchObject({ sha: mergeSha })

    // Release merge commit itself as workflow commit
    const identicalFixture = fixture()
    identicalFixture.github.routes[
      'GET /repos/{owner}/{repo}/compare/{basehead}'
    ].mockResolvedValue({ data: { status: 'identical' } })
    await expect(
      identicalFixture.find({ sha: mergeSha }),
    ).resolves.toMatchObject({ sha: mergeSha })
  })

  it('handles published releases and existing or missing version tags', async () => {
    // Published release with matching tag
    const published = fixture()
    published.github.routes[
      'GET /repos/{owner}/{repo}/git/ref/{ref}'
    ].mockResolvedValue({ data: { ref: 'refs/tags/v7.9.0' } })
    published.github.routes[
      'GET /repos/{owner}/{repo}/releases/tags/{tag}'
    ].mockResolvedValue({ data: { draft: false } })
    published.github.routes[
      'GET /repos/{owner}/{repo}/commits/{ref}'
    ].mockResolvedValue({ data: { sha: mergeSha } })
    await expect(published.find()).resolves.toMatchObject({
      published: true,
      sha: mergeSha,
      major: '7',
    })

    // Published release whose tag is missing
    const missingTag = fixture()
    missingTag.github.routes[
      'GET /repos/{owner}/{repo}/releases/tags/{tag}'
    ].mockResolvedValue({ data: { draft: false } })
    await expect(missingTag.find()).rejects.toThrow('has no version tag')

    // Existing tag at intended merge commit vs different commit
    const matchedTag = fixture()
    matchedTag.github.routes[
      'GET /repos/{owner}/{repo}/git/ref/{ref}'
    ].mockResolvedValue({ data: { ref: 'refs/tags/v7.9.0' } })
    matchedTag.github.routes[
      'GET /repos/{owner}/{repo}/commits/{ref}'
    ].mockResolvedValue({ data: { sha: mergeSha } })
    await expect(matchedTag.find()).resolves.toMatchObject({ sha: mergeSha })
    expect(
      matchedTag.github.routes['GET /repos/{owner}/{repo}/commits/{ref}'],
    ).toHaveBeenCalledWith({
      owner: options.owner,
      repo: options.repo,
      ref: 'refs/tags/v7.9.0',
    })

    const mismatchedTag = fixture()
    mismatchedTag.github.routes[
      'GET /repos/{owner}/{repo}/git/ref/{ref}'
    ].mockResolvedValue({ data: { ref: 'refs/tags/v7.9.0' } })
    mismatchedTag.github.routes[
      'GET /repos/{owner}/{repo}/commits/{ref}'
    ].mockResolvedValue({ data: { sha: workflowSha } })
    await expect(mismatchedTag.find()).rejects.toThrow(
      'points to a different commit',
    )

    // Existing tag whose commit resolution fails
    const brokenTag = fixture()
    brokenTag.github.routes[
      'GET /repos/{owner}/{repo}/git/ref/{ref}'
    ].mockResolvedValue({ data: { ref: 'refs/tags/v7.9.0' } })
    await expect(brokenTag.find()).rejects.toThrow('No commit found for SHA')
  })

  it('skips ineligible PRs without querying releases', async () => {
    for (const overrides of [
      { merged_at: null },
      { base: { ref: 'other', repo: { full_name: repository } } },
      { base: { ref: 'main', repo: { full_name: 'other/repo' } } },
      { head: { ref: 'release/v7.9.0', repo: { full_name: 'other/repo' } } },
      { head: { ref: 'release/v7.9.0', repo: null } },
      { head: { ref: 'release/v7.8.0', repo: { full_name: repository } } },
      { user: { login: 'other[bot]' } },
      { labels: [{ name: 'autorelease: tagged' }] },
      { labels: [] },
    ]) {
      const { github, find } = fixture([
        [{ ...pull(), ...overrides } as ReturnType<typeof pull>],
      ])
      await expect(find()).resolves.toBeUndefined()
      expect(
        github.routes['GET /repos/{owner}/{repo}/releases/tags/{tag}'],
      ).not.toHaveBeenCalled()
    }
  })

  it('rejects invalid versions, merge SHAs, and non-ancestor commits', async () => {
    for (const version of ['7.9.0-beta.1', '07.9.0', '7.9', '7.9.0/other']) {
      const { github, find } = fixture()
      await expect(find({ version })).rejects.toThrow(
        'Invalid stable release version',
      )
      expect(github.paginate.iterator).not.toHaveBeenCalled()
    }

    for (const sha of ['', 'not-a-sha']) {
      const { find } = fixture([[{ ...pull(), merge_commit_sha: sha }]])
      await expect(find()).rejects.toThrow('no valid merge commit')
    }

    for (const status of ['behind', 'diverged']) {
      const { github, find } = fixture()
      github.routes[
        'GET /repos/{owner}/{repo}/compare/{basehead}'
      ].mockResolvedValue({ data: { status } })
      await expect(find()).rejects.toThrow('not an ancestor')
    }
  })

  it('rejects mismatched or unreadable manifests and propagates authorization failures', async () => {
    for (const index of [0, 1]) {
      const { github, find } = fixture()
      if (index === 1)
        github.routes[
          'GET /repos/{owner}/{repo}/contents/{path}'
        ].mockResolvedValueOnce(content())
      github.routes[
        'GET /repos/{owner}/{repo}/contents/{path}'
      ].mockResolvedValueOnce(content('7.8.0'))
      await expect(find()).rejects.toThrow('unexpected version')
    }

    for (const data of [
      [],
      { type: 'dir' },
      { type: 'file', encoding: 'none', content: '' },
    ]) {
      const { github, find } = fixture()
      github.routes[
        'GET /repos/{owner}/{repo}/contents/{path}'
      ].mockResolvedValue({ data })
      await expect(find()).rejects.toThrow('no readable package.json')
    }

    for (const route of [
      'GET /repos/{owner}/{repo}/releases/tags/{tag}',
      'GET /repos/{owner}/{repo}/commits/{ref}',
      'GET /repos/{owner}/{repo}/git/ref/{ref}',
    ] as const) {
      const { github, find } = fixture()
      if (route === 'GET /repos/{owner}/{repo}/commits/{ref}')
        github.routes[
          'GET /repos/{owner}/{repo}/git/ref/{ref}'
        ].mockResolvedValue({ data: { ref: 'refs/tags/v7.9.0' } })
      github.routes[route].mockRejectedValue(
        Object.assign(new Error('Forbidden'), { status: 403 }),
      )
      await expect(find()).rejects.toThrow('Forbidden')
    }
  })
})

describe('GitHub release discovery HTTP contract', () => {
  it('handles missing and annotated tags through the real Octokit client', async () => {
    for (const tagState of ['missing', 'annotated'] as const) {
      try {
        const scope = nock('https://api.github.com')
          .get(`/repos/${repository}/pulls`)
          .query({
            state: 'closed',
            base: 'main',
            per_page: 100,
            sort: 'updated',
            direction: 'desc',
          })
          .reply(200, [pull()])
          .get(`/repos/${repository}/releases/tags/v7.9.0`)
          .reply(404, { message: 'Not Found' })
          .get(`/repos/${repository}/compare/${mergeSha}...${workflowSha}`)
          .reply(200, { status: 'ahead' })
          .get(`/repos/${repository}/contents/package.json`)
          .query({ ref: mergeSha })
          .reply(200, content().data)
          .get(
            `/repos/${repository}/contents/packages%2Frelease-drafter%2Fpackage.json`,
          )
          .query({ ref: mergeSha })
          .reply(200, content().data)
          .get(
            new RegExp(`/repos/${repository}/git/ref/tags(?:%2F|/)v7\\.9\\.0$`),
          )
          .reply(
            tagState === 'missing' ? 404 : 200,
            tagState === 'missing'
              ? { message: 'Not Found' }
              : {
                  ref: 'refs/tags/v7.9.0',
                  object: { type: 'tag', sha: 'c'.repeat(40) },
                },
          )

        if (tagState === 'annotated') {
          scope
            .get(`/repos/${repository}/commits/refs%2Ftags%2Fv7.9.0`)
            .reply(200, { sha: mergeSha })
        } else {
          scope
            .get(`/repos/${repository}/commits/refs%2Ftags%2Fv7.9.0`)
            .optionally()
            .reply(422, {
              message: 'No commit found for SHA: refs/tags/v7.9.0',
            })
        }

        await expect(
          findReleaseCandidate(
            createGitHubAdapter({
              token: 'test',
              fetch: globalThis.fetch,
              requestRetries: 0,
            }).octokit,
            options,
          ),
        ).resolves.toMatchObject({ sha: mergeSha, published: false })
        expect(scope.isDone()).toBe(true)
      } finally {
        nock.cleanAll()
      }
    }
  })
})

describe('release label setup', () => {
  it('leaves existing labels unchanged, creates missing labels, and accepts concurrent 422', async () => {
    const existing = fixture()
    await existing.ensureLabels()
    expect(
      existing.github.routes['GET /repos/{owner}/{repo}/labels/{name}'],
    ).toHaveBeenCalledTimes(3)
    expect(
      existing.github.routes['POST /repos/{owner}/{repo}/labels'],
    ).not.toHaveBeenCalled()

    const missing = fixture()
    missing.github.routes[
      'GET /repos/{owner}/{repo}/labels/{name}'
    ].mockRejectedValue(notFound())
    await missing.ensureLabels()
    expect(
      missing.github.routes['POST /repos/{owner}/{repo}/labels'],
    ).toHaveBeenCalledTimes(3)
    for (const name of [
      'autorelease: pending',
      'autorelease: tagged',
      'skip-changelog',
    ]) {
      expect(
        missing.github.routes['POST /repos/{owner}/{repo}/labels'],
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          owner: options.owner,
          repo: options.repo,
          name,
        }),
      )
    }

    const concurrent = fixture()
    concurrent.github.routes[
      'GET /repos/{owner}/{repo}/labels/{name}'
    ].mockRejectedValueOnce(notFound())
    concurrent.github.routes[
      'POST /repos/{owner}/{repo}/labels'
    ].mockRejectedValueOnce(
      Object.assign(new Error('Already exists'), { status: 422 }),
    )
    await expect(concurrent.ensureLabels()).resolves.toBeUndefined()
    expect(
      concurrent.github.routes['GET /repos/{owner}/{repo}/labels/{name}'],
    ).toHaveBeenCalledTimes(4)
  })

  it('propagates lookup authorization failures and label creation errors', async () => {
    const forbidden = fixture()
    forbidden.github.routes[
      'GET /repos/{owner}/{repo}/labels/{name}'
    ].mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }))
    await expect(forbidden.ensureLabels()).rejects.toThrow('Forbidden')
    expect(
      forbidden.github.routes['POST /repos/{owner}/{repo}/labels'],
    ).not.toHaveBeenCalled()

    const failedCreate = fixture()
    failedCreate.github.routes[
      'GET /repos/{owner}/{repo}/labels/{name}'
    ].mockRejectedValueOnce(notFound())
    failedCreate.github.routes[
      'POST /repos/{owner}/{repo}/labels'
    ].mockRejectedValueOnce(
      Object.assign(new Error('Unavailable'), { status: 503 }),
    )
    await expect(failedCreate.ensureLabels()).rejects.toThrow('Unavailable')
  })
})
