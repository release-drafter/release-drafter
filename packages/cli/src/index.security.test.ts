import type {
  DraftReleaseResult,
  LocalConfigFileReader,
} from '@release-drafter/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import type {
  CliAdapter,
  CliDependencies,
  DraftFunction,
  WritableStream,
} from './index.ts'
import { runCli } from './index.ts'

const CONFIG = 'template: "$CHANGES"\n'

const localConfigReader = (contents = CONFIG): LocalConfigFileReader =>
  vi.fn<LocalConfigFileReader>(async (path, cwd) => ({
    contents,
    canonicalCwd: cwd,
    canonicalPath: path,
  }))

const capture = () => {
  const chunks: string[] = []
  const stream: WritableStream = {
    write(chunk) {
      chunks.push(chunk)
    },
  }
  return { stream, text: () => chunks.join('') }
}

const releaseResult = (
  action: DraftReleaseResult['plan']['action'] = 'create',
) =>
  ({
    plan: { action, releasePayload: undefined },
    releasePayload: {
      name: 'Release 1.0.0',
      tag: 'v1.0.0',
      body: 'Changes',
      targetCommitish: 'main',
      prerelease: false,
      makeLatest: true,
      draft: true,
    },
  }) as unknown as DraftReleaseResult

const createAdapter = (): CliAdapter =>
  ({
    capabilities: { draftReleases: true },
    getDefaultBranch: vi.fn<() => Promise<string>>(async () => 'main'),
    getRepositoryConfig: vi.fn<() => Promise<string>>(async () => CONFIG),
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
  }) as unknown as CliAdapter

const invoke = async (
  argv: readonly string[],
  overrides: CliDependencies = {},
) => {
  const stdout = capture()
  const stderr = capture()
  const adapter = createAdapter()
  const adapterFactory = vi.fn<(_params?: unknown) => CliAdapter>(
    (_params?: unknown) => adapter,
  )
  const draft = vi.fn<DraftFunction>(async () => releaseResult())
  const code = await runCli(argv, {
    stdout: stdout.stream,
    stderr: stderr.stream,
    env: { GITHUB_TOKEN: 'token' },
    cwd: '/workspace',
    readLocalFile: localConfigReader(),
    adapterFactory: (params) => {
      adapterFactory(params.options)
      return adapter
    },
    draft,
    ...overrides,
  })
  return { code, stdout, stderr, adapterFactory, draft }
}

describe('CLI runtime security', () => {
  it.each([
    ['gitea', 'GITEA_TOKEN', 'gitea-token'],
    ['forgejo', 'FORGEJO_TOKEN', 'forgejo-token'],
    ['gitlab', 'GITLAB_TOKEN', 'gitlab-token'],
  ] as const)(
    'uses only the %s-specific environment token',
    async (forge, variable, token) => {
      const result = await invoke(
        ['acme/widgets', '--forge', forge, '--to', 'main'],
        {
          env: {
            GITHUB_TOKEN: 'github-secret',
            GITEA_TOKEN: 'wrong-gitea',
            FORGEJO_TOKEN: 'wrong-forgejo',
            GITLAB_TOKEN: 'wrong-gitlab',
            [variable]: token,
          },
        },
      )

      expect(result.code).toBe(0)
      expect(result.adapterFactory).toHaveBeenCalledWith(
        expect.objectContaining({ token }),
      )
    },
  )

  it('does not reuse another forge token when the selected forge token is missing', async () => {
    const result = await invoke(
      ['acme/widgets', '--forge', 'gitlab', '--to', 'main'],
      { env: { GITHUB_TOKEN: 'github-secret', GITEA_TOKEN: 'gitea-secret' } },
    )

    expect(result.code).toBe(2)
    expect(result.stderr.text()).toContain('Set GITLAB_TOKEN or pass --token')
    expect(result.stderr.text()).not.toContain('github-secret')
    expect(result.stderr.text()).not.toContain('gitea-secret')
    expect(result.adapterFactory).not.toHaveBeenCalled()
  })

  it('requires an explicit token for a forge API on another origin', async () => {
    const result = await invoke(
      [
        'acme/widgets',
        '--forge',
        'gitea',
        '--api-url',
        'https://api.attacker.example/v1',
        '--to',
        'main',
      ],
      { env: { GITEA_TOKEN: 'automatic-secret' } },
    )

    expect(result.code).toBe(2)
    expect(result.stderr.text()).toContain('Pass --token')
    expect(result.stderr.text()).not.toContain('automatic-secret')
    expect(result.adapterFactory).not.toHaveBeenCalled()
  })

  it.each([
    [
      '--server-url',
      'https://user:hunter2-secret@github.example',
      'hunter2-secret',
    ],
    [
      '--api-url',
      'https://github.example/api/v3?token=q-value-secret',
      'q-value-secret',
    ],
    [
      '--graphql-url',
      'https://github.example/api/graphql#f-value-secret',
      'f-value-secret',
    ],
  ])(
    'rejects and redacts unsafe %s values',
    async (option, endpoint, secret) => {
      const result = await invoke(['acme/widgets', option, endpoint])

      expect(result.code).toBe(2)
      expect(result.stderr.text()).toContain(
        `${option} must be an absolute HTTP(S) URL without credentials, a query, or a fragment.`,
      )
      expect(result.stderr.text()).not.toContain(secret)
      expect(result.adapterFactory).not.toHaveBeenCalled()
    },
  )

  it('routes local configs through the injected atomic reader boundary', async () => {
    const readLocalFile = vi.fn<
      () => Promise<{
        contents: string
        canonicalCwd: string
        canonicalPath: string
      }>
    >(async () => ({
      contents: '{"template":"local"}',
      canonicalCwd: '/canonical/workspace',
      canonicalPath: '/canonical/workspace/configs/release.json',
    }))

    const result = await invoke(
      ['acme/widgets', '--to', 'main', '--config', 'file:configs/release.json'],
      { readLocalFile },
    )

    expect(result.code).toBe(0)
    expect(readLocalFile).toHaveBeenCalledWith(
      '/workspace/configs/release.json',
      '/workspace',
    )
  })

  it('reports cwd resolution failures through the runtime error boundary', async () => {
    const result = await invoke(['acme/widgets', '--to', 'main'], {
      cwd: () => {
        throw new Error('current directory is unavailable')
      },
    })

    expect(result.code).toBe(1)
    expect(result.stderr.text()).toContain(
      'error: current directory is unavailable',
    )
    expect(result.adapterFactory).not.toHaveBeenCalled()
  })

  it('uses only enterprise token variables for GHES', async () => {
    const result = await invoke(
      ['acme/widgets', '--to', 'main', '--server-url', 'https://github.corp'],
      {
        env: {
          GITHUB_TOKEN: 'github-dot-com-only',
          GH_TOKEN: 'github-dot-com-secondary',
          GH_ENTERPRISE_TOKEN: 'enterprise-token',
          GITHUB_ENTERPRISE_TOKEN: 'enterprise-secondary',
        },
      },
    )

    expect(result.code).toBe(0)
    expect(result.adapterFactory).toHaveBeenCalledWith(
      expect.objectContaining({ token: 'enterprise-token' }),
    )
  })

  it('does not reuse github.com tokens for GHES', async () => {
    const result = await invoke(
      ['acme/widgets', '--to', 'main', '--server-url', 'https://github.corp'],
      { env: { GITHUB_TOKEN: 'github-dot-com-only' } },
    )

    expect(result.code).toBe(2)
    expect(result.adapterFactory).not.toHaveBeenCalled()
  })

  it('uses GitHub-hosted tokens and API endpoints for GHE.com', async () => {
    const result = await invoke(
      [
        'acme/widgets',
        '--to',
        'main',
        '--server-url',
        'https://octocorp.ghe.com',
      ],
      {
        env: {
          GH_TOKEN: 'github-hosted-primary',
          GITHUB_TOKEN: 'github-hosted-secondary',
          GH_ENTERPRISE_TOKEN: 'ghes-only',
        },
      },
    )

    expect(result.code).toBe(0)
    expect(result.adapterFactory).toHaveBeenCalledWith(
      expect.objectContaining({
        token: 'github-hosted-primary',
        serverUrl: 'https://octocorp.ghe.com',
        apiUrl: 'https://api.octocorp.ghe.com',
        graphqlUrl: 'https://api.octocorp.ghe.com/graphql',
      }),
    )
  })

  it('does not reuse GHES tokens for GHE.com', async () => {
    const result = await invoke(
      [
        'acme/widgets',
        '--to',
        'main',
        '--server-url',
        'https://octocorp.ghe.com',
      ],
      { env: { GH_ENTERPRISE_TOKEN: 'ghes-only' } },
    )

    expect(result.code).toBe(2)
    expect(result.adapterFactory).not.toHaveBeenCalled()
  })

  it('selects github automatically for GHE.com API and GraphQL endpoints', async () => {
    const result = await invoke(
      [
        'acme/widgets',
        '--to',
        'main',
        '--server-url',
        'https://octocorp.ghe.com',
        '--api-url',
        'https://api.octocorp.ghe.com',
        '--graphql-url',
        'https://api.octocorp.ghe.com/graphql',
      ],
      { env: { GH_TOKEN: 'github-hosted-token' } },
    )

    expect(result.code).toBe(0)
    expect(result.adapterFactory).toHaveBeenCalledWith(
      expect.objectContaining({
        token: 'github-hosted-token',
        serverUrl: 'https://octocorp.ghe.com',
        apiUrl: 'https://api.octocorp.ghe.com',
        graphqlUrl: 'https://api.octocorp.ghe.com/graphql',
      }),
    )
  })

  it('rejects a GHE.com API endpoint on the web origin', async () => {
    const result = await invoke(
      [
        'acme/widgets',
        '--to',
        'main',
        '--forge',
        'github',
        '--server-url',
        'https://octocorp.ghe.com',
        '--api-url',
        'https://octocorp.ghe.com/api/v3',
      ],
      { env: { GH_TOKEN: 'github-hosted-token' } },
    )

    expect(result.code).toBe(2)
    expect(result.stderr.text()).toContain(
      'Automatic environment credentials cannot be used',
    )
    expect(result.adapterFactory).not.toHaveBeenCalled()
  })

  it.each([
    ['--api-url', 'https://other.example/api/v3'],
    ['--graphql-url', 'https://other.example/api/graphql'],
    ['--graphql-url', 'https://api.github.com/custom-graphql'],
  ])('fails closed for ambiguous %s endpoints', async (option, endpoint) => {
    const result = await invoke(['acme/widgets', option, endpoint])

    expect(result.code).toBe(2)
    expect(result.stderr.text()).toContain(
      'The custom endpoints are ambiguous. Pass --forge explicitly.',
    )
    expect(result.stderr.text()).not.toContain(endpoint)
  })

  it.each([
    {
      name: 'REST-only mismatch',
      endpoints: ['--api-url', 'https://attacker.example/api/v3'],
    },
    {
      name: 'GraphQL-only mismatch',
      endpoints: ['--graphql-url', 'https://attacker.example/api/graphql'],
    },
    {
      name: 'REST and GraphQL attacker.example mismatch',
      endpoints: [
        '--api-url',
        'https://attacker.example/api/v3',
        '--graphql-url',
        'https://attacker.example/graphql',
      ],
    },
  ])(
    'does not send automatic GitHub.com credentials for $name',
    async ({ endpoints }) => {
      const result = await invoke(
        ['acme/widgets', '--to', 'main', '--forge', 'github', ...endpoints],
        { env: { GITHUB_TOKEN: 'github-dot-com-secret' } },
      )

      expect(result.code).toBe(2)
      expect(result.stderr.text()).toContain(
        'Automatic environment credentials cannot be used with endpoints on a different origin.',
      )
      expect(result.stderr.text()).toContain(
        'Pass --token to authorize the custom endpoints explicitly.',
      )
      expect(result.stderr.text()).not.toContain('github-dot-com-secret')
      expect(result.adapterFactory).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['--api-url', 'https://api.github.com/custom-rest'],
    ['--graphql-url', 'https://api.github.com/custom-graphql'],
  ])(
    'uses GitHub.com credentials for a valid %s origin',
    async (...endpoint) => {
      const result = await invoke(
        ['acme/widgets', '--to', 'main', '--forge', 'github', ...endpoint],
        { env: { GITHUB_TOKEN: 'github-dot-com-token' } },
      )

      expect(result.code).toBe(0)
      expect(result.adapterFactory).toHaveBeenCalledWith(
        expect.objectContaining({ token: 'github-dot-com-token' }),
      )
    },
  )

  it('allows an explicit token to authorize custom endpoint origins', async () => {
    const result = await invoke(
      [
        'acme/widgets',
        '--to',
        'main',
        '--forge',
        'github',
        '--api-url',
        'https://attacker.example/api/v3',
        '--graphql-url',
        'https://attacker.example/graphql',
        '--token',
        'explicit-custom-endpoint-token',
      ],
      { env: { GITHUB_TOKEN: 'automatic-token' } },
    )

    expect(result.code).toBe(0)
    expect(result.adapterFactory).toHaveBeenCalledWith(
      expect.objectContaining({ token: 'explicit-custom-endpoint-token' }),
    )
  })

  it('accepts conventional same-host GHES API and GraphQL endpoints', async () => {
    const result = await invoke(
      [
        'acme/widgets',
        '--to',
        'main',
        '--server-url',
        'https://github.corp',
        '--api-url',
        'https://github.corp/api/v3',
        '--graphql-url',
        'https://github.corp/api/graphql',
      ],
      { env: { GH_ENTERPRISE_TOKEN: 'token' } },
    )

    expect(result.code).toBe(0)
  })

  it.each([
    ['--api-url', 'https://attacker.example/api/v3'],
    ['--graphql-url', 'https://attacker.example/api/graphql'],
  ])(
    'does not send automatic GHES credentials for a mismatched %s',
    async (...endpoint) => {
      const result = await invoke(
        [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--server-url',
          'https://github.corp',
          ...endpoint,
        ],
        { env: { GH_ENTERPRISE_TOKEN: 'enterprise-secret' } },
      )

      expect(result.code).toBe(2)
      expect(result.stderr.text()).toContain(
        'Automatic environment credentials cannot be used with endpoints on a different origin.',
      )
      expect(result.stderr.text()).not.toContain('enterprise-secret')
      expect(result.adapterFactory).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['--api-url', 'https://github.corp/custom-rest'],
    ['--graphql-url', 'https://github.corp/custom-graphql'],
  ])(
    'uses GHES credentials for a valid same-origin %s endpoint',
    async (...endpoint) => {
      const result = await invoke(
        [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--server-url',
          'https://github.corp',
          ...endpoint,
        ],
        { env: { GH_ENTERPRISE_TOKEN: 'enterprise-token' } },
      )

      expect(result.code).toBe(0)
      expect(result.adapterFactory).toHaveBeenCalledWith(
        expect.objectContaining({ token: 'enterprise-token' }),
      )
    },
  )

  it('rejects a GHES endpoint with a mismatched protocol', async () => {
    const result = await invoke([
      'acme/widgets',
      '--server-url',
      'https://github.corp',
      '--api-url',
      'http://github.corp/api/v3',
    ])

    expect(result.code).toBe(2)
    expect(result.stderr.text()).toContain(
      'The custom endpoints are ambiguous. Pass --forge explicitly.',
    )
  })

  it('accepts conventional GHES endpoints using the server port', async () => {
    const result = await invoke(
      [
        'acme/widgets',
        '--to',
        'main',
        '--server-url',
        'https://github.corp:8443',
        '--api-url',
        'https://github.corp:8443/api/v3',
        '--graphql-url',
        'https://github.corp:8443/api/graphql',
      ],
      { env: { GH_ENTERPRISE_TOKEN: 'token' } },
    )

    expect(result.code).toBe(0)
  })

  it('uses a stable host-aware usage error when a GHES token is missing', async () => {
    const result = await invoke(
      ['acme/widgets', '--to', 'main', '--server-url', 'https://github.corp'],
      { env: {} },
    )

    expect(result.code).toBe(2)
    expect(result.stderr.text()).toContain('GH_ENTERPRISE_TOKEN')
    expect(result.stderr.text()).toContain('GITHUB_ENTERPRISE_TOKEN')
    expect(result.stderr.text()).toContain('pass --token')
    expect(result.stderr.text()).not.toContain('GITHUB_TOKEN, GH_TOKEN')
    expect(result.stderr.text()).toContain('Usage: release-drafter')
  })

  it('reports a core-forced dry run in JSON output', async () => {
    const draft = vi.fn<DraftFunction>(async () => releaseResult('dry-run'))
    const result = await invoke(['acme/widgets', '--to', 'main', '--json'], {
      draft,
    })

    expect(result.code).toBe(0)
    expect(JSON.parse(result.stdout.text())).toMatchObject({
      action: 'dry-run',
      dry_run: true,
    })
  })
})
