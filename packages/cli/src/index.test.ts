import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  type DraftReleaseResult,
  draftRelease,
  type LocalConfigFileReader,
  type PullRequestValidationData,
} from '@release-drafter/core'
import { beforeAll, describe, expect, it, vi } from 'vite-plus/test'
import type {
  CliAdapter,
  CliDependencies,
  DraftFunction,
  WritableStream,
} from './index.ts'

const BASE_CONFIG = 'template: "$CHANGES"\n'
const CONVENTIONAL_CONFIG = `${BASE_CONFIG}categories:\n  - title: Features\n    when:\n      conventional:\n        type: feat\n`
const LABEL_CONFIG = `${BASE_CONFIG}categories:\n  - title: Features\n    when:\n      label: feature\n`

const localConfigReader = (contents = BASE_CONFIG): LocalConfigFileReader =>
  vi.fn<LocalConfigFileReader>(async (path, cwd) => ({
    contents,
    canonicalCwd: cwd,
    canonicalPath: path,
  }))

const payload = {
  name: 'Release 2.0.0',
  tag: 'v2.0.0',
  body: 'Changes',
  targetCommitish: 'main',
  prerelease: false,
  makeLatest: true,
  draft: true,
  resolvedVersion: '2.0.0',
  majorVersion: '2',
  minorVersion: '0',
  patchVersion: '0',
}

const createResult = (): DraftReleaseResult => ({
  plan: { action: 'create', releasePayload: payload },
  release: {
    id: 42,
    tagName: payload.tag,
    name: payload.name,
    url: 'https://github.example/acme/widgets/releases/tag/v2.0.0',
    uploadUrl: 'https://uploads.github.example/releases/42/assets',
  },
  releasePayload: payload,
  labels: [],
  pullRequests: [],
  issues: [],
})

const capture = () => {
  const chunks: string[] = []
  const stream: WritableStream = {
    write(chunk) {
      chunks.push(chunk)
    },
  }
  return { chunks, stream, text: () => chunks.join('') }
}

const createAdapter = (options?: {
  defaultBranch?: string
  pullRequest?: PullRequestValidationData
  getConfig?: (request: {
    repository: { owner: string; name: string; serverUrl: string }
    path: string
    ref?: string
  }) => Promise<string>
}) => {
  const get = vi.fn<
    (_params?: unknown) => Promise<{ data: { default_branch: string } }>
  >(async (_params?: unknown) => ({
    data: { default_branch: options?.defaultBranch ?? 'main' },
  }))
  const getRepositoryConfig = vi.fn<CliAdapter['getRepositoryConfig']>(
    options?.getConfig ?? (async () => BASE_CONFIG),
  )
  const getPullRequest = vi.fn<() => Promise<PullRequestValidationData>>(
    async () =>
      options?.pullRequest ?? {
        number: 42,
        title: 'feat: add search',
        labels: [],
        baseRefName: 'main',
      },
  )
  const adapter = {
    capabilities: { draftReleases: true },
    getDefaultBranch: vi.fn<NonNullable<CliAdapter['getDefaultBranch']>>(
      async (repository) => {
        const response = await get({
          owner: repository.owner,
          repo: repository.name,
        })
        return response.data.default_branch
      },
    ),
    getRepositoryConfig,
    getPullRequest,
    listReleases:
      vi.fn<import('@release-drafter/core').ForgeAdapter['listReleases']>(),
    findChanges:
      vi.fn<import('@release-drafter/core').ForgeAdapter['findChanges']>(),
    resolveCommitish:
      vi.fn<import('@release-drafter/core').ForgeAdapter['resolveCommitish']>(),
    createRelease:
      vi.fn<import('@release-drafter/core').ForgeAdapter['createRelease']>(),
    updateRelease:
      vi.fn<import('@release-drafter/core').ForgeAdapter['updateRelease']>(),
  } as unknown as CliAdapter
  return { adapter, get, getPullRequest, getRepositoryConfig }
}

let runCli: typeof import('./index.ts').runCli

beforeAll(async () => {
  ;({ runCli } = await import('./index.ts'))
})

const invoke = async (
  argv: readonly string[],
  overrides: Partial<CliDependencies> & {
    adapter?: CliAdapter
    draftResult?: DraftReleaseResult
  } = {},
) => {
  const stdout = capture()
  const stderr = capture()
  const adapterState = overrides.adapter
    ? { adapter: overrides.adapter }
    : createAdapter()
  const adapterFactory = vi.fn<(_params?: unknown) => CliAdapter>(
    (_params?: unknown) => adapterState.adapter,
  )
  const draft = vi.fn<DraftFunction>(async () => createResult())
  if (overrides.draftResult) draft.mockResolvedValue(overrides.draftResult)
  const code = await runCli(argv, {
    stdout: stdout.stream,
    stderr: stderr.stream,
    env: {
      GITHUB_TOKEN: 'github-token',
      GH_ENTERPRISE_TOKEN: 'enterprise-token',
      GITEA_TOKEN: 'gitea-token',
      FORGEJO_TOKEN: 'forgejo-token',
      GITLAB_TOKEN: 'gitlab-token',
    },
    cwd: '/workspace',
    readLocalFile: localConfigReader(),
    adapterFactory: (params) => {
      adapterFactory(params)
      return adapterState.adapter
    },
    draft,
    ...overrides,
  })

  return {
    code,
    stdout,
    stderr,
    adapter: adapterState.adapter,
    adapterFactory,
    draft,
  }
}

describe('module boundary', () => {
  it('has no observable import side effects', async () => {
    vi.resetModules()
    const stdout = vi.spyOn(process.stdout, 'write')
    const stderr = vi.spyOn(process.stderr, 'write')

    await import('./index.ts')

    expect(stdout).not.toHaveBeenCalled()
    expect(stderr).not.toHaveBeenCalled()
    stdout.mockRestore()
    stderr.mockRestore()
  })
})

describe('usage and informational commands', () => {
  it('handles --help and --version without resolving a token or creating an adapter', async () => {
    for (const { argv, expected } of [
      { argv: ['--help'], expected: 'Usage: release-drafter' },
      { argv: ['--version'], expected: 'test-version' },
    ]) {
      const adapterFactory =
        vi.fn<NonNullable<CliDependencies['adapterFactory']>>()
      const readLocalFile = vi.fn<LocalConfigFileReader>()
      const draft = vi.fn<DraftFunction>()
      const stdout = capture()
      const stderr = capture()

      const code = await runCli(argv, {
        version: 'test-version',
        stdout: stdout.stream,
        stderr: stderr.stream,
        env: {},
        adapterFactory,
        readLocalFile,
        draft,
      })

      expect(code).toBe(0)
      expect(stdout.text()).toContain(expected)
      expect(stderr.text()).toBe('')
      expect(adapterFactory).not.toHaveBeenCalled()
      expect(readLocalFile).not.toHaveBeenCalled()
      expect(draft).not.toHaveBeenCalled()
    }

    const stdout = capture()
    const stderr = capture()
    const code = await runCli(
      [process.execPath, '/usr/bin/release-drafter', '--version'],
      { stdout: stdout.stream, stderr: stderr.stream, env: {} },
    )
    expect(code).toBe(0)
    expect(stdout.text()).toMatch(/^release-drafter \d+\.\d+\.\d+/u)
    expect(stderr.text()).toBe('')

    const nodeRepoState = createAdapter({ getConfig: async () => LABEL_CONFIG })
    const nodeRepoResult = await invoke(['nodejs/node', '--dry-run'], {
      adapter: nodeRepoState.adapter,
    })
    expect(nodeRepoResult.code).toBe(0)
    expect(nodeRepoResult.draft).toHaveBeenCalledWith(
      expect.objectContaining({
        repository: expect.objectContaining({ owner: 'nodejs', name: 'node' }),
      }),
    )
  })

  it('returns usage code 2 for invalid repositories, unknown options, and invalid flag values', async () => {
    for (const argv of [
      [],
      ['acme'],
      ['acme/widgets/extra'],
      ['/widgets'],
      ['acme/'],
      ['acme/widgets', '--wat'],
      ['acme/widgets', '--publish=maybe'],
      ['acme/widgets', '--prerelease=1'],
      ['acme/widgets', '--latest=yes'],
      ['acme/widgets', '--if-no-files-found', 'skip'],
    ]) {
      const result = await invoke(argv)

      expect(result.code).toBe(2)
      expect(result.stdout.text()).toBe('')
      expect(result.stderr.text()).toContain('error:')
      expect(result.stderr.text()).toContain('Usage: release-drafter')
      expect(result.adapterFactory).not.toHaveBeenCalled()
    }
  })
})

describe('check-pr', () => {
  it('checks the title against config loaded from the pull request base branch', async () => {
    const state = createAdapter({
      getConfig: async () => CONVENTIONAL_CONFIG,
      pullRequest: {
        number: 17,
        title: 'feat(api): add search',
        labels: [],
        baseRefName: 'release/2.x',
      },
    })
    const result = await invoke(['check-pr', 'acme/widgets', '17'], {
      adapter: state.adapter,
    })

    expect(result.code).toBe(0)
    expect(state.getPullRequest).toHaveBeenCalledWith({
      repository: {
        owner: 'acme',
        name: 'widgets',
        serverUrl: 'https://github.com',
      },
      number: 17,
    })
    expect(state.getRepositoryConfig).toHaveBeenCalledWith(
      expect.objectContaining({ ref: 'release/2.x' }),
    )
    expect(state.get).not.toHaveBeenCalled()
    expect(result.draft).not.toHaveBeenCalled()
    expect(result.stdout.text()).toBe('')
    expect(result.stderr.text()).toBe('valid: pull request #17\n')
  })

  it('checks labels and writes a single JSON result document', async () => {
    const state = createAdapter({
      getConfig: async () => LABEL_CONFIG,
      pullRequest: {
        number: 18,
        title: 'Add search',
        labels: ['feature'],
        baseRefName: 'main',
      },
    })
    const result = await invoke(
      [
        process.execPath,
        'release-drafter',
        'check-pr',
        'acme/widgets',
        '18',
        '--json',
      ],
      { adapter: state.adapter },
    )

    expect(result.code).toBe(0)
    expect(result.stderr.text()).toBe('')
    expect(result.stdout.chunks).toHaveLength(1)
    expect(JSON.parse(result.stdout.text())).toEqual({
      action: 'check-pr',
      number: 18,
      title: 'Add search',
      status: 'valid',
      labels: ['feature'],
      valid: true,
      skipped: false,
      selected_category_count: 1,
    })
  })

  it('outputs only configured matching PR labels in JSON output', async () => {
    for (const { labels, expected } of [
      {
        labels: ['z', 'api/user', 'z', 'comma,quote"'],
        expected: ['api/user', 'comma,quote"'],
      },
      { labels: [], expected: [] },
    ]) {
      const state = createAdapter({
        getConfig: async () => `categories:
  - title: Features
    when:
      labels: [api/user, 'comma,quote"']
  - title: Other
    when:
      conventional:
        type: feat
`,
        pullRequest: {
          number: 18,
          title: 'feat: search',
          labels,
          baseRefName: 'main',
        },
      })
      const result = await invoke(
        ['check-pr', 'acme/widgets', '18', '--json'],
        { adapter: state.adapter },
      )
      expect(result.code).toBe(0)
      expect(JSON.parse(result.stdout.text()).labels).toEqual(expected)
    }
  })

  it('includes labels when check-pr skips an excluded pull request', async () => {
    const state = createAdapter({
      getConfig: async () =>
        'categories:\n  - type: pre-exclude\n    when:\n      label: skip\n',
      pullRequest: {
        number: 18,
        title: 'Old title',
        labels: ['skip', 'api/user'],
        baseRefName: 'main',
      },
    })
    const result = await invoke(['check-pr', 'acme/widgets', '18', '--json'], {
      adapter: state.adapter,
    })
    expect(result.code).toBe(0)
    expect(JSON.parse(result.stdout.text())).toMatchObject({
      status: 'skipped',
      labels: ['skip'],
    })
  })

  it('supports nested GitLab namespaces when checking a merge request', async () => {
    const state = createAdapter({
      getConfig: async () => CONVENTIONAL_CONFIG,
      pullRequest: {
        number: 20,
        title: 'feat: add search',
        labels: [],
        baseRefName: 'main',
      },
    })
    const result = await invoke(
      ['check-pr', 'group/subgroup/project', '20', '--forge', 'gitlab'],
      { adapter: state.adapter },
    )

    expect(result.code).toBe(0)
    expect(result.adapterFactory).toHaveBeenCalledWith(
      expect.objectContaining({
        forge: 'gitlab',
      }),
    )
    expect(state.getPullRequest).toHaveBeenCalledWith({
      repository: {
        owner: 'group/subgroup',
        name: 'project',
        serverUrl: 'https://gitlab.com',
      },
      number: 20,
    })
  })

  it('returns one when neither the title nor labels match', async () => {
    const state = createAdapter({
      getConfig: async () => CONVENTIONAL_CONFIG,
      pullRequest: {
        number: 19,
        title: 'Add search',
        labels: ['feature'],
        baseRefName: 'main',
      },
    })
    const result = await invoke(['check-pr', 'acme/widgets', '19', '--json'], {
      adapter: state.adapter,
    })

    expect(result.code).toBe(1)
    expect(JSON.parse(result.stdout.text())).toEqual(
      expect.objectContaining({
        action: 'check-pr',
        number: 19,
        status: 'invalid',
        labels: [],
        valid: false,
        skipped: false,
        selected_category_count: 0,
      }),
    )
    expect(result.draft).not.toHaveBeenCalled()
  })

  it('rejects invalid pull request numbers and release-only options before creating an adapter', async () => {
    for (const argv of [
      ['check-pr', 'acme/widgets'],
      ['check-pr', 'acme/widgets', '0'],
      ['check-pr', 'acme/widgets', 'abc'],
      ['check-pr', 'acme/widgets', '17', '--dry-run'],
      ['check-pr', 'acme/widgets', '17', '--files', 'dist/*.zip'],
      ['check-pr', 'acme/widgets', '17', '--if-no-files-found', 'error'],
      [
        'check-pr',
        'acme/widgets',
        '42',
        '--discussion-category-name',
        'Announcements',
      ],
    ]) {
      const result = await invoke(argv)

      expect(result.code).toBe(2)
      expect(result.stderr.text()).toContain('error:')
      expect(result.stderr.text()).toContain('Usage: release-drafter')
      expect(result.adapterFactory).not.toHaveBeenCalled()
    }
  })
})

describe('option mapping', () => {
  it('maps short aliases and all release/config options to public inputs', async () => {
    const state = createAdapter()
    const result = await invoke(
      [
        'acme/widgets',
        '-f',
        'v1.0.0',
        '-t',
        'release/2.x',
        '-c',
        'release.yml',
        '-n',
        'Two',
        '--tag',
        'v2',
        '-r',
        '2.0.0',
        '--dry-run',
        '--publish',
        'true',
        '--prerelease',
        'true',
        '--latest',
        'false',
      ],
      { adapter: state.adapter },
    )

    expect(result.code).toBe(0)
    expect(result.draft).toHaveBeenCalledOnce()
    expect(state.getRepositoryConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '.github/release.yml',
        ref: 'release/2.x',
      }),
    )
    expect(result.draft).toHaveBeenCalledWith(
      expect.objectContaining({
        repository: {
          owner: 'acme',
          name: 'widgets',
          serverUrl: 'https://github.com',
        },
        config: expect.objectContaining({
          commitish: 'release/2.x',
          prerelease: true,
          latest: false,
        }),
        input: {
          from: 'v1.0.0',
          name: 'Two',
          tag: 'v2',
          version: '2.0.0',
          dryRun: true,
          publish: true,
        },
      }),
    )
  })

  it('maps boolean and tri-state release mode flags exactly', async () => {
    for (const [option, value] of [
      ['publish', true],
      ['publish', false],
      ['prerelease', true],
      ['prerelease', false],
      ['latest', true],
      ['latest', false],
      ['latest', 'legacy'],
    ] as const) {
      const result = await invoke([
        'acme/widgets',
        '--to',
        'main',
        `--${option}=${String(value)}`,
      ])

      expect(result.code).toBe(0)
      const call = result.draft.mock.calls[0][0]
      const forwarded =
        option === 'publish' ? call.input.publish : call.config[option]
      expect(forwarded).toBe(value)
    }
  })

  it('accepts space-separated --latest legacy and stops option normalization after --', async () => {
    const result = await invoke([
      'acme/widgets',
      '--to',
      'main',
      '--latest',
      'legacy',
    ])

    expect(result.code).toBe(0)
    expect(result.draft.mock.calls[0][0].config.latest).toBe('legacy')

    const beforeSeparator = await invoke([
      '--to',
      'main',
      '--latest',
      '--',
      'acme/widgets',
    ])
    expect(beforeSeparator.code).toBe(0)
    expect(beforeSeparator.draft.mock.calls[0][0].config.latest).toBe(true)
    expect(beforeSeparator.draft.mock.calls[0][0].repository).toMatchObject({
      owner: 'acme',
      name: 'widgets',
    })

    // Options after -- stay raw positionals rather than collapsing --latest legacy.
    const afterSeparator = await invoke([
      '--to',
      'main',
      '--',
      '--latest',
      'legacy',
    ])
    expect(afterSeparator.code).toBe(2)
    expect(afterSeparator.stderr.text()).toContain(
      'Exactly one repository argument is required.',
    )
  })

  it('forwards --discussion-category-name and emits discussion_category_name in JSON output when publishing', async () => {
    const result = await invoke(
      [
        'acme/widgets',
        '--to',
        'main',
        '--publish',
        'true',
        '--discussion-category-name',
        'Announcements',
        '--json',
      ],
      {
        draftResult: {
          plan: {
            action: 'create',
            releasePayload: {
              ...payload,
              draft: false,
              discussionCategoryName: 'Announcements',
            },
          },
          release: { id: 1, tagName: 'v1.0.0', draft: false },
          releasePayload: {
            ...payload,
            draft: false,
            discussionCategoryName: 'Announcements',
          },
          labels: [],
          pullRequests: [],
          issues: [],
        },
      },
    )

    expect(result.code).toBe(0)
    expect(
      result.draft.mock.calls[0][0].config['discussion-category-name'],
    ).toBe('Announcements')
    expect(JSON.parse(result.stdout.text())).toMatchObject({
      draft: false,
      discussion_category_name: 'Announcements',
    })
  })
})

describe('forge and endpoint selection', () => {
  it('selects defaults and forwards endpoints for every supported forge', async () => {
    for (const { argv, expected } of [
      {
        argv: ['acme/widgets', '--to', 'main'],
        expected: { serverUrl: 'https://github.com' },
      },
      {
        argv: ['acme/widgets', '--to', 'main', '--forge', 'github'],
        expected: { serverUrl: 'https://github.com' },
      },
      {
        argv: ['acme/widgets', '--to', 'main', '--forge', 'gitea'],
        expected: {
          forge: 'gitea',
          serverUrl: 'https://gitea.com',
          token: 'gitea-token',
        },
      },
      {
        argv: ['acme/widgets', '--to', 'main', '--forge', 'forgejo'],
        expected: {
          forge: 'forgejo',
          serverUrl: 'https://codeberg.org',
          token: 'forgejo-token',
        },
      },
      {
        argv: ['acme/widgets', '--to', 'main', '--forge', 'gitlab'],
        expected: {
          forge: 'gitlab',
          serverUrl: 'https://gitlab.com',
          token: 'gitlab-token',
        },
      },
      {
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--server-url',
          'https://github.corp',
          '--api-url',
          'https://github.corp/api/v3',
        ],
        expected: {
          serverUrl: 'https://github.corp',
          apiUrl: 'https://github.corp/api/v3',
        },
      },
      {
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--server-url',
          'https://git.example/',
          '--api-url',
          'https://git.example/custom/rest/',
          '--graphql-url',
          'https://git.example/custom/graphql/',
        ],
        expected: {
          serverUrl: 'https://git.example',
          apiUrl: 'https://git.example/custom/rest',
          graphqlUrl: 'https://git.example/custom/graphql',
        },
      },
    ]) {
      const result = await invoke(argv)

      expect(result.code).toBe(0)
      expect(result.adapterFactory).toHaveBeenCalledWith(
        expect.objectContaining(expected),
      )
      const adapterOptions = result.adapterFactory.mock.calls[0][0] as Record<
        string,
        unknown
      >
      expect(Object.hasOwn(adapterOptions, 'apiUrl')).toBe('apiUrl' in expected)
      expect(Object.hasOwn(adapterOptions, 'graphqlUrl')).toBe(
        'graphqlUrl' in expected,
      )
    }
  })

  it('accepts a GitLab repository in a nested namespace', async () => {
    const result = await invoke([
      'group/subgroup/project',
      '--to',
      'main',
      '--forge',
      'gitlab',
    ])

    expect(result.code).toBe(0)
    expect(result.adapterFactory).toHaveBeenCalledWith(
      expect.objectContaining({
        forge: 'gitlab',
      }),
    )
    expect(result.draft.mock.calls[0][0].repository).toEqual({
      owner: 'group/subgroup',
      name: 'project',
      serverUrl: 'https://gitlab.com',
    })
  })

  it('rejects malformed GitLab repository paths and nested namespaces on non-GitLab forges', async () => {
    for (const repository of [
      'group//project',
      '/group/project',
      'group/project/',
      'group /project',
    ]) {
      const result = await invoke([repository, '--forge', 'gitlab'])

      expect(result.code).toBe(2)
      expect(result.stderr.text()).toContain(
        'Repository must use the form namespace/project.',
      )
      expect(result.adapterFactory).not.toHaveBeenCalled()
    }

    for (const forge of ['github', 'gitea', 'forgejo'] as const) {
      const result = await invoke(['group/subgroup/project', '--forge', forge])

      expect(result.code).toBe(2)
      expect(result.stderr.text()).toContain(
        'Repository must use the form owner/name.',
      )
      expect(result.adapterFactory).not.toHaveBeenCalled()
    }
  })

  it('rejects an arbitrary /api/v1 endpoint as ambiguous without inferring a forge', async () => {
    const result = await invoke([
      'acme/widgets',
      '--api-url',
      'https://git.example/api/v1',
    ])

    expect(result.code).toBe(2)
    expect(result.stderr.text()).toContain('ambiguous')
    expect(result.stderr.text()).toContain('--forge')
    expect(result.adapterFactory).not.toHaveBeenCalled()
  })

  it('rejects unsupported forge unknown clearly', async () => {
    const forge = 'unknown'
    const result = await invoke(['acme/widgets', '--forge', forge])

    expect(result.code).toBe(2)
    expect(result.stderr.text()).toContain(`Forge '${forge}' is not supported`)
    expect(result.adapterFactory).not.toHaveBeenCalled()
  })

  it('rejects GraphQL endpoints for REST-only forges', async () => {
    const result = await invoke([
      'acme/widgets',
      '--forge',
      'gitlab',
      '--graphql-url',
      'https://gitlab.com/api/graphql',
    ])

    expect(result.code).toBe(2)
    expect(result.stderr.text()).toContain(
      '--graphql-url is supported only for the github forge',
    )
    expect(result.adapterFactory).not.toHaveBeenCalled()
  })

  it('keeps GitLab publish false as a calculation-only core input', async () => {
    const result = await invoke([
      'acme/widgets',
      '--forge',
      'gitlab',
      '--to',
      'main',
      '--publish',
      'false',
    ])

    expect(result.code).toBe(0)
    expect(result.draft.mock.calls[0][0].input.publish).toBe(false)
  })
})

describe('authentication and default branch resolution', () => {
  it('prefers an explicit token over environment tokens', async () => {
    const result = await invoke(
      ['acme/widgets', '--to', 'main', '--token', 'explicit-token'],
      {
        env: { GITHUB_TOKEN: 'github-first', GH_TOKEN: 'gh-second' },
      },
    )

    expect(result.adapterFactory).toHaveBeenCalledWith(
      expect.objectContaining({ token: 'explicit-token' }),
    )
  })

  it('prefers GH_TOKEN over GITHUB_TOKEN for github.com', async () => {
    const result = await invoke(['acme/widgets', '--to', 'main'], {
      env: { GITHUB_TOKEN: 'github-first', GH_TOKEN: 'gh-second' },
    })

    expect(result.adapterFactory).toHaveBeenCalledWith(
      expect.objectContaining({ token: 'gh-second' }),
    )
  })

  it('uses GITHUB_TOKEN when GH_TOKEN is blank', async () => {
    const result = await invoke(['acme/widgets', '--to', 'main'], {
      env: { GH_TOKEN: '  ', GITHUB_TOKEN: 'github-token' },
    })

    expect(result.adapterFactory).toHaveBeenCalledWith(
      expect.objectContaining({ token: 'github-token' }),
    )
  })

  it('reports a usage error when no github.com token is available', async () => {
    const result = await invoke(['acme/widgets', '--to', 'main'], { env: {} })

    expect(result.code).toBe(2)
    expect(result.stderr.text()).toContain('Set GH_TOKEN or GITHUB_TOKEN')
    expect(result.stderr.text()).toContain('pass --token')
    expect(result.stderr.text()).toContain(
      'GH_TOKEN="$(gh auth token)" release-drafter ...',
    )
    expect(result.stderr.text()).toContain('Usage: release-drafter')
    expect(result.adapterFactory).not.toHaveBeenCalled()
  })

  it('looks up the default branch only when --to is absent', async () => {
    const withoutTo = createAdapter({ defaultBranch: 'trunk' })
    const defaulted = await invoke(['acme/widgets'], {
      adapter: withoutTo.adapter,
    })
    const withTo = createAdapter({ defaultBranch: 'should-not-be-read' })
    const explicit = await invoke(['acme/widgets', '--to', 'release'], {
      adapter: withTo.adapter,
    })

    expect(defaulted.code).toBe(0)
    expect(withoutTo.get).toHaveBeenCalledOnce()
    expect(defaulted.draft.mock.calls[0][0].config.commitish).toBe('trunk')
    expect(explicit.code).toBe(0)
    expect(withTo.get).not.toHaveBeenCalled()
    expect(explicit.draft.mock.calls[0][0].config.commitish).toBe('release')
  })
})

describe('config loading', () => {
  it('loads repository and local file: config targets relative to cwd', async () => {
    const repoState = createAdapter({
      getConfig: async () => 'template: YAML\n',
    })
    const repoResult = await invoke(
      [
        'acme/widgets',
        '--to',
        'main',
        '--config',
        '.github/release-drafter.yml',
      ],
      { adapter: repoState.adapter },
    )

    expect(repoResult.code).toBe(0)
    expect(repoState.getRepositoryConfig).toHaveBeenCalledWith({
      repository: {
        owner: 'acme',
        name: 'widgets',
        serverUrl: 'https://github.com',
      },
      path: '.github/release-drafter.yml',
      ref: 'main',
    })
    expect(repoResult.draft.mock.calls[0][0].config.template).toBe('YAML')

    const readLocalFile = localConfigReader('{"template":"local"}')
    const localState = createAdapter()
    const localResult = await invoke(
      ['acme/widgets', '--to', 'main', '--config', 'file:configs/release.json'],
      { adapter: localState.adapter, cwd: '/checkout', readLocalFile },
    )

    expect(localResult.code).toBe(0)
    expect(readLocalFile).toHaveBeenCalledWith(
      '/checkout/configs/release.json',
      '/checkout',
    )
    expect(localState.getRepositoryConfig).not.toHaveBeenCalled()
    expect(localResult.draft.mock.calls[0][0].config.template).toBe('local')
  })

  it('surfaces config loading and validation failures with exit code 1 and empty stdout', async () => {
    const state = createAdapter({
      getConfig: async () => 'pull-request-limit: 0\n',
    })
    const result = await invoke(
      [
        'acme/widgets',
        '--to',
        'main',
        '--config',
        'release-drafter.yml',
        '--json',
      ],
      { adapter: state.adapter },
    )

    expect(result.code).toBe(1)
    expect(result.stdout.text()).toBe('')
    expect(result.stderr.text()).toContain('error:')
    expect(result.draft).not.toHaveBeenCalled()
  })
})

describe('output and release result mapping', () => {
  it('writes single-line JSON to stdout on success, keeps stdout empty on failure, and keeps non-JSON concise on stderr', async () => {
    const okJson = await invoke(['acme/widgets', '--to', 'main', '--json'])
    expect(okJson.code).toBe(0)
    expect(okJson.stdout.chunks).toHaveLength(1)
    expect(okJson.stdout.text().trim().split('\n')).toHaveLength(1)
    expect(() => JSON.parse(okJson.stdout.text())).not.toThrow()
    expect(okJson.stderr.text()).not.toContain('{"action"')

    const failedJson = await invoke(
      ['acme/widgets', '--to', 'main', '--json'],
      {
        draft: vi.fn<() => Promise<never>>(async () => {
          throw new Error('draft failed')
        }),
      },
    )
    expect(failedJson.code).toBe(1)
    expect(failedJson.stdout.text()).toBe('')
    expect(failedJson.stderr.text()).toContain('error: draft failed\n')

    const plain = await invoke(['acme/widgets', '--to', 'main'])
    expect(plain.code).toBe(0)
    expect(plain.stdout.text()).toBe('')
    expect(plain.stderr.text().trim().split('\n')).toEqual([
      'create: v2.0.0 (https://github.example/acme/widgets/releases/tag/v2.0.0)',
    ])
  })

  it('uses computed dry-run tag/name with referenced draft metadata and actual server release metadata on create/update', async () => {
    const draftRelease = {
      id: 7,
      tagName: 'v1-draft',
      name: 'Old draft',
      url: 'https://github.example/releases/7',
      uploadUrl: 'https://uploads.github.example/releases/7/assets',
    }
    const dryRun = await invoke(['acme/widgets', '--to', 'main', '--json'], {
      draftResult: {
        plan: {
          action: 'dry-run',
          draftRelease,
          releasePayload: payload,
        },
        releasePayload: payload,
        labels: [],
        pullRequests: [],
        issues: [],
      },
    })
    expect(dryRun.code).toBe(0)
    expect(JSON.parse(dryRun.stdout.text())).toEqual(
      expect.objectContaining({
        tag_name: payload.tag,
        name: payload.name,
        id: String(draftRelease.id),
        html_url: draftRelease.url,
        upload_url: draftRelease.uploadUrl,
      }),
    )

    const actualRelease = {
      id: 42,
      tagName: 'v2.0.0-server',
      name: 'Server-normalized release name',
      url: 'https://github.example/releases/42',
      uploadUrl: 'https://uploads.github.example/releases/42/assets',
    }
    for (const action of ['create', 'update'] as const) {
      const plan =
        action === 'create'
          ? { action, releasePayload: payload }
          : { action, draftRelease, releasePayload: payload }
      const result = await invoke(['acme/widgets', '--to', 'main', '--json'], {
        draftResult: {
          plan,
          release: actualRelease,
          releasePayload: payload,
          labels: [],
          pullRequests: [],
          issues: [],
        },
      })
      expect(result.code).toBe(0)
      expect(JSON.parse(result.stdout.text())).toEqual(
        expect.objectContaining({
          tag_name: actualRelease.tagName,
          name: actualRelease.name,
          id: String(actualRelease.id),
          html_url: actualRelease.url,
          upload_url: actualRelease.uploadUrl,
        }),
      )
    }
  })

  it('maps create, update, and dry-run results with snake_case payload fields and metadata arrays', async () => {
    for (const { action, result: draftResult, expected } of [
      {
        action: 'create' as const,
        result: { ...createResult(), labels: [], pullRequests: [], issues: [] },
        expected: {
          tagName: 'v2.0.0',
          name: 'Release 2.0.0',
          id: '42',
          url: 'https://github.example/acme/widgets/releases/tag/v2.0.0',
          uploadUrl: 'https://uploads.github.example/releases/42/assets',
        },
      },
      {
        action: 'update' as const,
        result: {
          ...createResult(),
          labels: ['api/user', 'comma,quote"'],
          pullRequests: [2, 10],
          issues: [12, 34],
          plan: {
            action: 'update' as const,
            draftRelease: {
              id: 7,
              tagName: 'v1-draft',
              name: 'Old draft',
              url: 'https://github.example/releases/7',
              uploadUrl: 'https://uploads.github.example/releases/7/assets',
            },
            releasePayload: payload,
          },
        },
        expected: {
          tagName: 'v2.0.0',
          name: 'Release 2.0.0',
          id: '42',
          url: 'https://github.example/acme/widgets/releases/tag/v2.0.0',
          uploadUrl: 'https://uploads.github.example/releases/42/assets',
        },
      },
      {
        action: 'dry-run' as const,
        result: {
          plan: { action: 'dry-run' as const, releasePayload: payload },
          releasePayload: payload,
          labels: ['api/user'],
          pullRequests: [42],
          issues: [99],
        },
        expected: undefined,
      },
    ]) {
      const result = await invoke(['acme/widgets', '--to', 'main', '--json'], {
        draftResult,
      })

      expect(result.code).toBe(0)
      const document = JSON.parse(result.stdout.text())
      expect(document).toMatchObject({
        action,
        tag_name: expected?.tagName ?? 'v2.0.0',
        name: expected?.name ?? 'Release 2.0.0',
        resolved_version: '2.0.0',
        major_version: '2',
        minor_version: '0',
        patch_version: '0',
        body: 'Changes',
        labels: draftResult.labels,
        pull_requests: draftResult.pullRequests,
        issues: draftResult.issues,
      })
      for (const key of ['id', 'html_url', 'upload_url']) {
        expect(Object.hasOwn(document, key)).toBe(expected !== undefined)
      }
      expect(document.id).toBe(expected?.id)
      expect(document.html_url).toBe(expected?.url)
      expect(document.upload_url).toBe(expected?.uploadUrl)
    }
  })
})

describe('release asset options', () => {
  it('resolves repeatable and multiline --files against cwd and forwards assets to draft', async () => {
    const dir = await mkdtemp(
      path.join(tmpdir(), 'release-drafter-cli-assets-'),
    )
    try {
      await mkdir(path.join(dir, 'dist'), { recursive: true })
      const zipPath = path.join(dir, 'dist', 'app.zip')
      const txtPath = path.join(dir, 'checksums.txt')
      await writeFile(zipPath, 'zip')
      await writeFile(txtPath, 'sha256')

      const result = await invoke(
        [
          'acme/widgets',
          '--to',
          'main',
          '--files',
          'dist/*.zip\n\n',
          '--files',
          'checksums.txt',
        ],
        { cwd: dir },
      )

      expect(result.code).toBe(0)
      expect(result.draft).toHaveBeenCalledOnce()
      const forwardedAssets = result.draft.mock.calls[0][0].assets
      expect(forwardedAssets).toBeInstanceOf(Map)
      expect([...(forwardedAssets?.entries() ?? [])]).toEqual([
        ['app.zip', zipPath],
        ['checksums.txt', txtPath],
      ])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('honors --if-no-files-found warn, ignore, and error modes', async () => {
    const dir = await mkdtemp(
      path.join(tmpdir(), 'release-drafter-cli-missing-'),
    )
    try {
      const warned = await invoke(
        ['acme/widgets', '--to', 'main', '--files', 'missing/*.zip'],
        { cwd: dir },
      )
      expect(warned.code).toBe(0)
      expect(warned.stderr.text()).toContain(
        'warning: No files matched "missing/*.zip".',
      )
      expect(warned.draft.mock.calls[0][0].assets).toBeUndefined()

      const ignored = await invoke(
        [
          'acme/widgets',
          '--to',
          'main',
          '--files',
          'missing/*.zip',
          '--if-no-files-found',
          'ignore',
        ],
        { cwd: dir },
      )
      expect(ignored.code).toBe(0)
      expect(ignored.stderr.text()).not.toContain('No files matched')

      const errored = await invoke(
        [
          'acme/widgets',
          '--to',
          'main',
          '--files',
          'missing/*.zip',
          '--if-no-files-found',
          'error',
        ],
        { cwd: dir },
      )
      expect(errored.code).toBe(1)
      expect(errored.stderr.text()).toContain(
        'error: No files matched "missing/*.zip".',
      )
      expect(errored.draft).not.toHaveBeenCalled()

      const upperWarn = await invoke(
        [
          'acme/widgets',
          '--to',
          'main',
          '--files',
          'missing/*.zip',
          '--if-no-files-found',
          'WARN',
        ],
        { cwd: dir },
      )
      expect(upperWarn.code).toBe(0)
      expect(upperWarn.stderr.text()).toContain(
        'warning: No files matched "missing/*.zip".',
      )

      const upperIgnore = await invoke(
        [
          'acme/widgets',
          '--to',
          'main',
          '--files',
          'missing/*.zip',
          '--if-no-files-found',
          'IGNORE',
        ],
        { cwd: dir },
      )
      expect(upperIgnore.code).toBe(0)
      expect(upperIgnore.stderr.text()).not.toContain('No files matched')

      const upperError = await invoke(
        [
          'acme/widgets',
          '--to',
          'main',
          '--files',
          'missing/*.zip',
          '--if-no-files-found',
          'ERROR',
        ],
        { cwd: dir },
      )
      expect(upperError.code).toBe(1)
      expect(upperError.stderr.text()).toContain(
        'error: No files matched "missing/*.zip".',
      )
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('applies forge-specific asset filename sanitizers for collision detection', async () => {
    const dir = await mkdtemp(
      path.join(tmpdir(), 'release-drafter-cli-sanitizer-'),
    )
    try {
      await mkdir(path.join(dir, 'plus'), { recursive: true })
      await mkdir(path.join(dir, 'space'), { recursive: true })
      await writeFile(path.join(dir, 'plus', 'app+1.zip'), 'plus')
      await writeFile(path.join(dir, 'plus', 'app.1.zip'), 'dot')
      await writeFile(path.join(dir, 'space', 'My App.zip'), 'space')
      await writeFile(path.join(dir, 'space', 'My.App.zip'), 'dot')

      // app+1.zip + app.1.zip collides on gitlab only
      const plusResults = await Promise.all(
        (['github', 'gitea', 'forgejo', 'gitlab'] as const).map(
          async (forge) => {
            const result = await invoke(
              [
                'acme/widgets',
                '--forge',
                forge,
                '--to',
                'main',
                '--files',
                'plus/*.zip',
              ],
              { cwd: dir },
            )
            return {
              forge,
              code: result.code,
              draftCalls: result.draft.mock.calls.length,
              hasCollision: result.stderr
                .text()
                .includes('both normalize to "app.1.zip"'),
            }
          },
        ),
      )
      expect(plusResults).toEqual([
        { forge: 'github', code: 0, draftCalls: 1, hasCollision: false },
        { forge: 'gitea', code: 0, draftCalls: 1, hasCollision: false },
        { forge: 'forgejo', code: 0, draftCalls: 1, hasCollision: false },
        { forge: 'gitlab', code: 1, draftCalls: 0, hasCollision: true },
      ])

      // My App.zip + My.App.zip collides on github and gitlab only
      const spaceResults = await Promise.all(
        (['github', 'gitea', 'forgejo', 'gitlab'] as const).map(
          async (forge) => {
            const result = await invoke(
              [
                'acme/widgets',
                '--forge',
                forge,
                '--to',
                'main',
                '--files',
                'space/*.zip',
              ],
              { cwd: dir },
            )
            return {
              forge,
              code: result.code,
              draftCalls: result.draft.mock.calls.length,
              hasCollision: result.stderr
                .text()
                .includes('both normalize to "My.App.zip"'),
            }
          },
        ),
      )
      expect(spaceResults).toEqual([
        { forge: 'github', code: 1, draftCalls: 0, hasCollision: true },
        { forge: 'gitea', code: 0, draftCalls: 1, hasCollision: false },
        { forge: 'forgejo', code: 0, draftCalls: 1, hasCollision: false },
        { forge: 'gitlab', code: 1, draftCalls: 0, hasCollision: true },
      ])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('wires --files with --publish and --dry-run through core draftRelease for draft and non-draft forges', async () => {
    for (const { forge, draftReleases } of [
      { forge: 'github' as const, draftReleases: true },
      { forge: 'gitea' as const, draftReleases: true },
      { forge: 'forgejo' as const, draftReleases: true },
      { forge: 'gitlab' as const, draftReleases: false },
    ]) {
      const dir = await mkdtemp(
        path.join(tmpdir(), `release-drafter-cli-${forge}-`),
      )
      try {
        const assetFile = path.join(dir, 'artifact.bin')
        await writeFile(assetFile, 'binary')

        const makeForgeAdapter = () => {
          const uploadReleaseAssets = vi.fn<
            NonNullable<CliAdapter['uploadReleaseAssets']>
          >(async () => {})
          const createRelease = vi.fn<CliAdapter['createRelease']>(
            async ({ payload: releasePayload }) => ({
              id: forge === 'gitlab' ? releasePayload.tag : 101,
              tagName: releasePayload.tag,
              name: releasePayload.name,
              draft: releasePayload.draft,
            }),
          )
          const updateRelease = vi.fn<CliAdapter['updateRelease']>(
            async ({ release, payload: releasePayload }) => ({
              ...release,
              draft: releasePayload.draft,
            }),
          )
          const adapter = {
            capabilities: { draftReleases, releaseAssets: true },
            getDefaultBranch: vi.fn<() => Promise<string>>(async () => 'main'),
            getRepositoryConfig: vi.fn<() => Promise<string>>(
              async () => BASE_CONFIG,
            ),
            getPullRequest: vi.fn<CliAdapter['getPullRequest']>(),
            listReleases: vi.fn<CliAdapter['listReleases']>(async () => []),
            findChanges: vi.fn<CliAdapter['findChanges']>(async () => ({
              commits: [],
              pullRequests: [],
              newContributorLogins: new Set<string>(),
            })),
            resolveCommitish: vi.fn<CliAdapter['resolveCommitish']>(
              async ({ commitish }) => commitish,
            ),
            createRelease,
            updateRelease,
            uploadReleaseAssets,
          } satisfies CliAdapter
          return { adapter, createRelease, updateRelease, uploadReleaseAssets }
        }

        // Publish run
        const publishState = makeForgeAdapter()
        const publishResult = await invoke(
          [
            'acme/widgets',
            '--forge',
            forge,
            '--to',
            'main',
            '--tag',
            'v1.0.0',
            '--publish',
            'true',
            '--files',
            'artifact.bin',
            '--json',
          ],
          {
            cwd: dir,
            adapter: publishState.adapter,
            draft: draftRelease,
          },
        )
        expect(publishResult.code).toBe(0)
        expect(publishState.uploadReleaseAssets).toHaveBeenCalledOnce()
        expect(publishState.createRelease).toHaveBeenCalledWith(
          expect.objectContaining({
            payload: expect.objectContaining({ draft: draftReleases }),
          }),
        )
        expect(publishState.updateRelease).toHaveBeenCalledTimes(
          draftReleases ? 1 : 0,
        )
        expect(JSON.parse(publishResult.stdout.text()).draft).toBe(false)

        // Dry-run
        const dryRunState = makeForgeAdapter()
        const dryRunResult = await invoke(
          [
            'acme/widgets',
            '--forge',
            forge,
            '--to',
            'main',
            '--tag',
            'v1.0.0',
            '--dry-run',
            '--files',
            'artifact.bin',
          ],
          {
            cwd: dir,
            adapter: dryRunState.adapter,
            draft: draftRelease,
          },
        )
        expect(dryRunResult.code).toBe(0)
        expect(dryRunState.uploadReleaseAssets).not.toHaveBeenCalled()
        expect(dryRunResult.stderr.text()).toContain(
          `[dry-run] Would upload release assets: ${assetFile}`,
        )
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    }
  })
})
