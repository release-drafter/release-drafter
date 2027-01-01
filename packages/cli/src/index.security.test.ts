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
import { createForgeAdapter, runCli } from './index.ts'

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
      adapterFactory(params)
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

  it('binds automatic and explicit tokens only to matching GitHub.com, GHE.com, and GHES origins', async () => {
    for (const { label, argv, env, expected } of [
      {
        label: 'GHES enterprise token precedence',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--server-url',
          'https://github.corp',
        ],
        env: {
          GITHUB_TOKEN: 'github-dot-com-only',
          GH_TOKEN: 'github-dot-com-secondary',
          GH_ENTERPRISE_TOKEN: 'enterprise-token',
          GITHUB_ENTERPRISE_TOKEN: 'enterprise-secondary',
        },
        expected: {
          token: 'enterprise-token',
          serverUrl: 'https://github.corp',
        },
      },
      {
        label: 'GHE.com default endpoints and hosted token',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--server-url',
          'https://octocorp.ghe.com',
        ],
        env: {
          GH_TOKEN: 'github-hosted-primary',
          GITHUB_TOKEN: 'github-hosted-secondary',
          GH_ENTERPRISE_TOKEN: 'ghes-only',
        },
        expected: {
          token: 'github-hosted-primary',
          serverUrl: 'https://octocorp.ghe.com',
        },
      },
      {
        label: 'GHE.com explicit API and GraphQL endpoints',
        argv: [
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
        env: { GH_TOKEN: 'github-hosted-token' },
        expected: {
          token: 'github-hosted-token',
          serverUrl: 'https://octocorp.ghe.com',
          apiUrl: 'https://api.octocorp.ghe.com',
          graphqlUrl: 'https://api.octocorp.ghe.com/graphql',
        },
      },
      {
        label: 'GitHub.com valid custom REST origin',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--api-url',
          'https://api.github.com/custom-rest',
        ],
        env: { GITHUB_TOKEN: 'github-dot-com-token' },
        expected: {
          token: 'github-dot-com-token',
          apiUrl: 'https://api.github.com/custom-rest',
        },
      },
      {
        label: 'GitHub.com valid custom GraphQL origin',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--graphql-url',
          'https://api.github.com/custom-graphql',
        ],
        env: { GITHUB_TOKEN: 'github-dot-com-token' },
        expected: {
          token: 'github-dot-com-token',
          graphqlUrl: 'https://api.github.com/custom-graphql',
        },
      },
      {
        label: 'explicit --token authorizes custom endpoint origins',
        argv: [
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
        env: { GITHUB_TOKEN: 'automatic-token' },
        expected: {
          token: 'explicit-custom-endpoint-token',
          apiUrl: 'https://attacker.example/api/v3',
          graphqlUrl: 'https://attacker.example/graphql',
        },
      },
      {
        label: 'conventional same-host GHES API and GraphQL endpoints',
        argv: [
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
        env: { GH_ENTERPRISE_TOKEN: 'enterprise-token' },
        expected: {
          token: 'enterprise-token',
          serverUrl: 'https://github.corp',
          apiUrl: 'https://github.corp/api/v3',
          graphqlUrl: 'https://github.corp/api/graphql',
        },
      },
      {
        label: 'GHES same-origin custom REST endpoint',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--server-url',
          'https://github.corp',
          '--api-url',
          'https://github.corp/custom-rest',
        ],
        env: { GH_ENTERPRISE_TOKEN: 'enterprise-token' },
        expected: {
          token: 'enterprise-token',
          serverUrl: 'https://github.corp',
          apiUrl: 'https://github.corp/custom-rest',
        },
      },
      {
        label: 'GHES same-origin custom GraphQL endpoint',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--server-url',
          'https://github.corp',
          '--graphql-url',
          'https://github.corp/custom-graphql',
        ],
        env: { GH_ENTERPRISE_TOKEN: 'enterprise-token' },
        expected: {
          token: 'enterprise-token',
          serverUrl: 'https://github.corp',
          graphqlUrl: 'https://github.corp/custom-graphql',
        },
      },
      {
        label: 'conventional GHES endpoints with explicit port',
        argv: [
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
        env: { GH_ENTERPRISE_TOKEN: 'enterprise-port-token' },
        expected: {
          token: 'enterprise-port-token',
          serverUrl: 'https://github.corp:8443',
          apiUrl: 'https://github.corp:8443/api/v3',
          graphqlUrl: 'https://github.corp:8443/api/graphql',
        },
      },
    ]) {
      const result = await invoke(argv, { env })
      expect(result.code, label).toBe(0)
      expect(result.adapterFactory, label).toHaveBeenCalledWith(
        expect.objectContaining(expected),
      )
      const adapterOptions = result.adapterFactory.mock.calls[0][0] as Record<
        string,
        unknown
      >
      expect(Object.hasOwn(adapterOptions, 'apiUrl'), label).toBe(
        'apiUrl' in expected,
      )
      expect(Object.hasOwn(adapterOptions, 'graphqlUrl'), label).toBe(
        'graphqlUrl' in expected,
      )
    }

    const gheAdapter = createForgeAdapter({
      forge: 'github',
      token: 'github-hosted-primary',
      serverUrl: 'https://octocorp.ghe.com',
    })
    expect(gheAdapter).toMatchObject({
      serverUrl: 'https://octocorp.ghe.com',
      apiUrl: 'https://api.octocorp.ghe.com',
      graphqlUrl: 'https://api.octocorp.ghe.com/graphql',
    })
  })

  it('isolates credentials across hosts, rejects mismatched or ambiguous origins, and never leaks secrets', async () => {
    for (const { label, argv, env, expectedError, forbidden } of [
      {
        label: 'github.com token rejected for GHES',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--server-url',
          'https://github.corp',
        ],
        env: { GITHUB_TOKEN: 'github-dot-com-only' },
        expectedError: 'GH_ENTERPRISE_TOKEN',
        forbidden: ['github-dot-com-only'],
      },
      {
        label: 'GHES token rejected for GHE.com',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--server-url',
          'https://octocorp.ghe.com',
        ],
        env: { GH_ENTERPRISE_TOKEN: 'ghes-only' },
        expectedError: 'GH_TOKEN',
        forbidden: ['ghes-only'],
      },
      {
        label: 'GHE.com API on web origin',
        argv: [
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
        env: { GH_TOKEN: 'github-hosted-secret' },
        expectedError: 'Automatic environment credentials cannot be used',
        forbidden: ['github-hosted-secret'],
      },
      {
        label: 'ambiguous REST endpoint',
        argv: ['acme/widgets', '--api-url', 'https://other.example/api/v3'],
        env: {},
        expectedError:
          'The custom endpoints are ambiguous. Pass --forge explicitly.',
        forbidden: ['https://other.example/api/v3'],
      },
      {
        label: 'ambiguous GraphQL endpoint',
        argv: [
          'acme/widgets',
          '--graphql-url',
          'https://other.example/api/graphql',
        ],
        env: {},
        expectedError:
          'The custom endpoints are ambiguous. Pass --forge explicitly.',
        forbidden: ['https://other.example/api/graphql'],
      },
      {
        label: 'ambiguous custom api.github.com GraphQL path',
        argv: [
          'acme/widgets',
          '--graphql-url',
          'https://api.github.com/custom-graphql',
        ],
        env: {},
        expectedError:
          'The custom endpoints are ambiguous. Pass --forge explicitly.',
        forbidden: ['https://api.github.com/custom-graphql'],
      },
      {
        label: 'GitHub.com REST origin mismatch',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--api-url',
          'https://attacker.example/api/v3',
        ],
        env: { GITHUB_TOKEN: 'github-dot-com-secret' },
        expectedError:
          'Automatic environment credentials cannot be used with endpoints on a different origin.',
        forbidden: ['github-dot-com-secret'],
      },
      {
        label: 'GitHub.com GraphQL origin mismatch',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--graphql-url',
          'https://attacker.example/api/graphql',
        ],
        env: { GITHUB_TOKEN: 'github-dot-com-secret' },
        expectedError:
          'Pass --token to authorize the custom endpoints explicitly.',
        forbidden: ['github-dot-com-secret'],
      },
      {
        label: 'GitHub.com REST and GraphQL origin mismatch',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--api-url',
          'https://attacker.example/api/v3',
          '--graphql-url',
          'https://attacker.example/graphql',
        ],
        env: { GITHUB_TOKEN: 'github-dot-com-secret' },
        expectedError:
          'Automatic environment credentials cannot be used with endpoints on a different origin.',
        forbidden: ['github-dot-com-secret'],
      },
      {
        label: 'GHES REST origin mismatch',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--server-url',
          'https://github.corp',
          '--api-url',
          'https://attacker.example/api/v3',
        ],
        env: { GH_ENTERPRISE_TOKEN: 'enterprise-secret' },
        expectedError:
          'Automatic environment credentials cannot be used with endpoints on a different origin.',
        forbidden: ['enterprise-secret'],
      },
      {
        label: 'GHES GraphQL origin mismatch',
        argv: [
          'acme/widgets',
          '--to',
          'main',
          '--forge',
          'github',
          '--server-url',
          'https://github.corp',
          '--graphql-url',
          'https://attacker.example/api/graphql',
        ],
        env: { GH_ENTERPRISE_TOKEN: 'enterprise-secret' },
        expectedError:
          'Automatic environment credentials cannot be used with endpoints on a different origin.',
        forbidden: ['enterprise-secret'],
      },
      {
        label: 'GHES mismatched protocol',
        argv: [
          'acme/widgets',
          '--server-url',
          'https://github.corp',
          '--api-url',
          'http://github.corp/api/v3',
        ],
        env: {},
        expectedError:
          'The custom endpoints are ambiguous. Pass --forge explicitly.',
        forbidden: [],
      },
    ]) {
      const result = await invoke(argv, { env })
      expect(result.code, label).toBe(2)
      expect(result.stderr.text(), label).toContain(expectedError)
      for (const secret of forbidden) {
        expect(result.stderr.text(), label).not.toContain(secret)
      }
      expect(result.adapterFactory, label).not.toHaveBeenCalled()
    }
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
