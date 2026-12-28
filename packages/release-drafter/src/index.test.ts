import { requestUrl } from '../../../src/tests/fetch.ts'
import {
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from 'vite-plus/test'

const { coreDraftRelease } = vi.hoisted(() => ({
  coreDraftRelease:
    vi.fn<typeof import('@release-drafter/core').draftRelease>(),
}))

vi.mock('@release-drafter/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@release-drafter/core')>()),
  draftRelease: coreDraftRelease,
  noopLogger: {
    debug() {},
    info() {},
    warning() {},
    error() {},
  },
}))

import {
  type BundledForgeAdapter,
  type CreateForgeAdapterOptions,
  createForgeAdapter,
  type DraftReleaseConfig,
  type DraftReleaseOptions,
  type DraftReleaseResult,
  draftRelease,
  type ForgeAdapter,
  type ForgejoForgeAdapterOptions,
  type GiteaForgeAdapterOptions,
  type GitHubForgeAdapterOptions,
  type GitLabForgeAdapterOptions,
  type Logger,
  type ReleasePayload,
} from './index.ts'

const repository = {
  owner: 'release-drafter',
  name: 'release-drafter',
  serverUrl: 'https://example.test',
}

const config = {
  'include-commits': false,
  'change-template': '* $CHANGE_TITLE',
  'change-author-template': '$AUTHOR_MENTION',
  'change-authors-separator': ', ',
  'no-changes-template': '* No changes',
  'version-template': '$MAJOR.$MINOR.$PATCH$PRERELEASE',
  'exclude-contributors': [],
  'new-contributor-template': '* $AUTHOR_MENTION',
  'no-new-contributor-template': '* No new contributors',
  'no-contributors-template': 'No contributors',
  'sort-by': 'date',
  'sort-direction': 'descending',
  'filter-by-commitish': false,
  'pull-request-limit': 5,
  'history-limit': 15,
  replacers: [],
  categories: [],
  'category-template': '## $TITLE',
  template: '$CHANGES',
  latest: true,
  prerelease: false,
  commitish: 'main',
} satisfies DraftReleaseConfig

const payload: ReleasePayload = {
  name: 'v1.0.0',
  tag: 'v1.0.0',
  body: 'notes',
  targetCommitish: 'main',
  prerelease: false,
  makeLatest: true,
  draft: true,
}

const adapter: ForgeAdapter = {
  capabilities: { draftReleases: true },
  listReleases: vi
    .fn<import('@release-drafter/core').ForgeAdapter['listReleases']>()
    .mockResolvedValue([]),
  findChanges: vi
    .fn<import('@release-drafter/core').ForgeAdapter['findChanges']>()
    .mockResolvedValue({
      commits: [],
      pullRequests: [],
      newContributorLogins: new Set<string>(),
    }),
  resolveCommitish: vi
    .fn<import('@release-drafter/core').ForgeAdapter['resolveCommitish']>()
    .mockResolvedValue('main'),
  createRelease: vi
    .fn<import('@release-drafter/core').ForgeAdapter['createRelease']>()
    .mockResolvedValue({ id: 1, tagName: 'v1.0.0' }),
  updateRelease: vi
    .fn<import('@release-drafter/core').ForgeAdapter['updateRelease']>()
    .mockResolvedValue({ id: 1, tagName: 'v1.0.0' }),
}

const options: DraftReleaseOptions = {
  adapter,
  config,
  input: { publish: false, dryRun: true },
  repository,
}

const result: DraftReleaseResult = {
  labels: ['api/user'],
  pullRequests: [2, 10],
  issues: [12, 34],
  plan: { action: 'dry-run', releasePayload: payload },
  releasePayload: payload,
}

describe('draftRelease', () => {
  beforeEach(() => {
    coreDraftRelease.mockReset()
    coreDraftRelease.mockResolvedValue(result)
  })

  it('delegates to the core contract and supplies a safe default logger', async () => {
    await expect(draftRelease(options)).resolves.toEqual(result)

    expect(coreDraftRelease).toHaveBeenCalledOnce()
    expect(coreDraftRelease).toHaveBeenCalledWith({
      ...options,
      logger: expect.objectContaining({
        debug: expect.any(Function),
        info: expect.any(Function),
        warning: expect.any(Function),
        error: expect.any(Function),
      }),
    })

    const [{ logger }] = coreDraftRelease.mock.calls[0]
    expect(() => {
      logger.debug('debug')
      logger.info('info')
      logger.warning('warning')
      logger.error(new Error('error'))
    }).not.toThrow()
  })

  it('passes an injected logger through unchanged', async () => {
    const logger: Logger = {
      debug: vi.fn<(message: string) => void>(),
      info: vi.fn<(message: string) => void>(),
      warning: vi.fn<(error: string | Error) => void>(),
      error: vi.fn<(error: string | Error) => void>(),
    }

    await draftRelease({ ...options, logger })

    expect(coreDraftRelease).toHaveBeenCalledWith({ ...options, logger })
  })

  it('forwards optional release assets when provided', async () => {
    const assets = new Map([['app.zip', '/tmp/app.zip']])

    await draftRelease({ ...options, assets })

    expect(coreDraftRelease).toHaveBeenCalledWith(
      expect.objectContaining({ assets }),
    )
  })

  it('exposes self-contained forge-neutral input and output types', () => {
    expectTypeOf(draftRelease).parameter(0).toEqualTypeOf<DraftReleaseOptions>()
    expectTypeOf(draftRelease).returns.toEqualTypeOf<
      Promise<DraftReleaseResult>
    >()
    expectTypeOf(options.adapter).toEqualTypeOf<ForgeAdapter>()
    expectTypeOf(result.releasePayload).toEqualTypeOf<ReleasePayload>()
    expectTypeOf(result.pullRequests).toEqualTypeOf<number[]>()
    expectTypeOf(result.issues).toEqualTypeOf<number[]>()
  })
})

describe('createForgeAdapter', () => {
  it('exposes only structural public factory options', () => {
    expectTypeOf(createForgeAdapter)
      .parameter(0)
      .toEqualTypeOf<CreateForgeAdapterOptions>()
    expectTypeOf(
      createForgeAdapter,
    ).returns.toEqualTypeOf<BundledForgeAdapter>()

    const github = {
      forge: 'github',
      token: 'token',
      requestRetries: 1,
    } satisfies GitHubForgeAdapterOptions
    const gitea = {
      forge: 'gitea',
      token: 'token',
      limits: { maxPages: 2 },
    } satisfies GiteaForgeAdapterOptions
    const forgejo = {
      forge: 'forgejo',
      token: 'token',
      limits: { maxRequestsPerOperation: 3 },
    } satisfies ForgejoForgeAdapterOptions
    const gitlab = {
      forge: 'gitlab',
      token: 'token',
      limits: { retries: 0, maxAssociatedMergeRequests: 4 },
    } satisfies GitLabForgeAdapterOptions
    expectTypeOf(github).toExtend<CreateForgeAdapterOptions>()
    expectTypeOf(gitea).toExtend<CreateForgeAdapterOptions>()
    expectTypeOf(forgejo).toExtend<CreateForgeAdapterOptions>()
    expectTypeOf(gitlab).toExtend<CreateForgeAdapterOptions>()

    // @ts-expect-error GitHub has no structural REST or GitLab limits.
    createForgeAdapter({ forge: 'github', token: 'token', limits: {} })
  })

  it.each([
    {
      forge: 'github',
      draftReleases: true,
      url: 'https://api.github.com/repos/release-drafter/release-drafter/releases?per_page=100',
      header: 'authorization',
      authorization: 'token facade-token',
    },
    {
      forge: 'gitea',
      draftReleases: true,
      url: 'https://gitea.com/api/v1/repos/release-drafter/release-drafter/releases?page=1&limit=50',
      header: 'authorization',
      authorization: 'token facade-token',
    },
    {
      forge: 'forgejo',
      draftReleases: true,
      url: 'https://codeberg.org/api/v1/repos/release-drafter/release-drafter/releases?page=1&limit=50',
      header: 'authorization',
      authorization: 'token facade-token',
    },
    {
      forge: 'gitlab',
      draftReleases: false,
      url: 'https://gitlab.com/api/v4/projects/release-drafter%2Frelease-drafter/releases?page=1&per_page=100',
      header: 'private-token',
      authorization: 'facade-token',
    },
  ] as const)(
    'wires the default $forge endpoint and authentication',
    async ({ forge, draftReleases, url, header, authorization }) => {
      const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
        expect(requestUrl(input)).toBe(url)
        expect(new Headers(init?.headers).get(header)).toBe(authorization)
        return new Response('[]', {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'x-total': '0',
          },
        })
      })
      const created = createForgeAdapter({
        forge,
        token: 'facade-token',
        fetch,
      })

      expect(created.capabilities.draftReleases).toBe(draftReleases)
      expect(created.capabilities.releaseAssets).toBe(true)
      expect(created.capabilities.linkedIssues).toBe(forge === 'github')
      await expect(created.listReleases({ repository })).resolves.toEqual([])
      expect(fetch).toHaveBeenCalledOnce()
    },
  )

  it.each([
    {
      forge: 'gitea',
      expectedCommitish: 'main',
    },
    {
      forge: 'forgejo',
      expectedCommitish: 'refs/heads/main',
    },
  ] as const)(
    'selects $forge qualified-ref behavior',
    async ({ forge, expectedCommitish }) => {
      const created = createForgeAdapter({
        forge,
        token: 'facade-token',
        fetch: vi.fn<typeof globalThis.fetch>(),
      })

      await expect(
        created.resolveCommitish({
          repository,
          commitish: 'refs/heads/main',
        }),
      ).resolves.toBe(expectedCommitish)
    },
  )

  it('derives api.<tenant>.ghe.com endpoints for GitHub Enterprise Cloud Data Residency', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      expect(requestUrl(input)).toBe(
        'https://api.octocorp.ghe.com/repos/release-drafter/release-drafter/releases?per_page=100',
      )
      return new Response('[]', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })
    const created = createForgeAdapter({
      forge: 'github',
      token: 'ghe-token',
      serverUrl: 'https://octocorp.ghe.com',
      fetch,
    })

    await expect(created.listReleases({ repository })).resolves.toEqual([])
    expect(fetch).toHaveBeenCalledOnce()
  })
})
