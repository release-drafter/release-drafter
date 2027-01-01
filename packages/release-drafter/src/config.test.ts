import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type * as CliTypes from '@release-drafter/cli'
import type * as CoreTypes from '@release-drafter/core'
import {
  afterEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from 'vite-plus/test'
import {
  type DraftReleaseConfig,
  type LoadConfigOptions,
  loadConfig,
  type RepositoryConfigReader,
} from './index.ts'
import type * as PublicTypes from './types.ts'

const repository = {
  owner: 'acme',
  name: 'widgets',
  serverUrl: 'https://forge.example',
}

const reader = (files: Record<string, string | undefined>) =>
  ({
    getDefaultBranch: vi.fn<() => Promise<string>>(async () => 'main'),
    getRepositoryConfig: vi.fn<RepositoryConfigReader['getRepositoryConfig']>(
      async ({ repository, path }) => {
        const contents = files[`${repository.name}/${path}`]
        if (contents === undefined)
          throw Object.assign(new Error(), { status: 404 })
        return contents
      },
    ),
  }) satisfies RepositoryConfigReader

describe('public configuration loader', () => {
  const directories: string[] = []
  afterEach(async () => {
    await Promise.all(
      directories
        .splice(0)
        .map((path) => rm(path, { recursive: true, force: true })),
    )
  })

  it('returns the public parsed config with defaults, inheritance, and normalization', async () => {
    expectTypeOf(loadConfig).parameter(0).toEqualTypeOf<LoadConfigOptions>()
    expectTypeOf(loadConfig).returns.toEqualTypeOf<
      Promise<DraftReleaseConfig>
    >()
    const adapter = reader({
      'widgets/.github/release-drafter.yml': `
_extends:
  from: base.yml
  strategy:
    exclude-contributors: append
exclude-contributors: [bot]
replacers:
  - search: '/bug/g'
    replace: fix
  - target: change-body
    search: '/<!--.*?-->/gs'
    replace: ''
    not-found: empty
  - target: change-title
    search: '/^feat: /'
    replace: ''
  - target: change-body
    section: '## Release information'
    not-found: empty
categories:
  - title: Features
    label: feature
`,
      'widgets/.github/base.yml':
        'template: $CHANGES\nexclude-contributors: [owner]\n',
    })
    const config = await loadConfig({ adapter, repository })

    expect(config).toMatchObject({
      template: '$CHANGES',
      commitish: 'main',
      latest: true,
      prerelease: false,
      'exclude-contributors': ['owner', 'bot'],
      replacers: [
        { search: /bug/g, replace: 'fix' },
        {
          target: 'change-body',
          search: /<!--.*?-->/gs,
          replace: '',
          'not-found': 'empty',
        },
        { target: 'change-title', search: /^feat: /, replace: '' },
        {
          target: 'change-body',
          section: '## Release information',
          'not-found': 'empty',
        },
      ],
      categories: [
        expect.objectContaining({
          title: 'Features',
          when: [expect.objectContaining({ labels: ['feature'] })],
        }),
      ],
    })
    expect(config).not.toHaveProperty('_extends')
    expect(config['change-template']).toBe(
      '* $CHANGE_TITLE ($CHANGE_REFERENCE) $CHANGE_AUTHORS',
    )
    expect(adapter.getDefaultBranch).toHaveBeenCalledWith(repository)
    expect(adapter.getRepositoryConfig).toHaveBeenCalledWith({
      repository,
      path: '.github/base.yml',
      ref: 'main',
    })
  })

  it('uses an explicit ref and applies common overrides', async () => {
    const adapter = reader({
      'widgets/.github/custom.json':
        '{"template":"$CHANGES","commitish":"old"}',
    })
    const config = await loadConfig({
      adapter,
      repository,
      target: 'custom.json',
      ref: 'release',
      overrides: {
        commitish: 'next',
        prerelease: true,
        latest: false,
        'discussion-category-name': 'Announcements',
      },
    })

    expect(config).toMatchObject({
      commitish: 'next',
      prerelease: true,
      latest: false,
      'discussion-category-name': 'Announcements',
    })
    expect(adapter.getDefaultBranch).not.toHaveBeenCalled()
    expect(adapter.getRepositoryConfig).toHaveBeenCalledWith({
      repository,
      path: '.github/custom.json',
      ref: 'release',
    })
  })

  it('falls back to the shared configuration repository when the file is missing', async () => {
    const adapter = reader({
      '.github/.github/release-drafter.yml': 'template: shared\n',
    })
    await expect(loadConfig({ adapter, repository })).resolves.toMatchObject({
      template: 'shared',
      commitish: 'main',
    })
    expect(adapter.getRepositoryConfig).toHaveBeenLastCalledWith({
      repository: { ...repository, name: '.github' },
      path: '.github/release-drafter.yml',
      ref: undefined,
    })
  })

  it('rejects invalid configuration without falling back', async () => {
    const adapter = reader({
      'widgets/.github/release-drafter.yml': 'template: []\n',
    })
    await expect(loadConfig({ adapter, repository })).rejects.toThrow(
      'Invalid merged config',
    )
    expect(adapter.getRepositoryConfig).toHaveBeenCalledOnce()
  })

  it('loads local inheritance and rejects a symlink outside cwd', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'release-drafter-config-'))
    const outside = await mkdtemp(join(tmpdir(), 'release-drafter-outside-'))
    directories.push(cwd, outside)
    await writeFile(
      join(cwd, 'config.yml'),
      '_extends: file:base.yml\nheader: local\n',
    )
    await writeFile(join(cwd, 'base.yml'), 'template: $CHANGES\n')
    await writeFile(join(outside, 'config.yml'), 'template: outside\n')
    await symlink(join(outside, 'config.yml'), join(cwd, 'escape.yml'))
    const adapter = reader({})

    await expect(
      loadConfig({
        adapter,
        repository,
        ref: 'main',
        cwd,
        target: 'file:config.yml',
      }),
    ).resolves.toMatchObject({
      template: '$CHANGES',
      header: 'local',
      commitish: 'main',
    })
    await expect(
      loadConfig({
        adapter,
        repository,
        ref: 'main',
        cwd,
        target: 'file:escape.yml',
      }),
    ).rejects.toThrow('Local config path must remain within cwd')
    expect(adapter.getRepositoryConfig).not.toHaveBeenCalled()
  })

  it('keeps public facade contract types bidirectionally aligned with core and cli', () => {
    expectTypeOf<PublicTypes.Logger>().toEqualTypeOf<CoreTypes.Logger>()
    expectTypeOf<PublicTypes.Repository>().toEqualTypeOf<CoreTypes.Repository>()
    expectTypeOf<PublicTypes.RepositoryConfigReader>().toEqualTypeOf<CoreTypes.RepositoryConfigReader>()
    expectTypeOf<PublicTypes.ConfigOverrides>().toEqualTypeOf<CoreTypes.CommonConfig>()
    expectTypeOf<PublicTypes.ReleaseAuthor>().toEqualTypeOf<CoreTypes.ReleaseAuthor>()
    expectTypeOf<PublicTypes.Issue>().toEqualTypeOf<CoreTypes.Issue>()
    expectTypeOf<PublicTypes.PullRequest>().toEqualTypeOf<CoreTypes.PullRequest>()
    expectTypeOf<PublicTypes.CommitAuthor>().toEqualTypeOf<CoreTypes.CommitAuthor>()
    expectTypeOf<PublicTypes.Commit>().toEqualTypeOf<CoreTypes.Commit>()
    expectTypeOf<PublicTypes.Change>().toEqualTypeOf<CoreTypes.Change>()
    expectTypeOf<PublicTypes.Release>().toEqualTypeOf<CoreTypes.Release>()
    expectTypeOf<PublicTypes.ChangeSet>().toEqualTypeOf<CoreTypes.ChangeSet>()
    expectTypeOf<PublicTypes.ReleasePayload>().toEqualTypeOf<CoreTypes.ReleasePayload>()
    expectTypeOf<PublicTypes.IssueFieldSelection>().toEqualTypeOf<CoreTypes.IssueFieldSelection>()
    expectTypeOf<PublicTypes.FindChangesRequest>().toEqualTypeOf<CoreTypes.FindChangesRequest>()
    expectTypeOf<PublicTypes.ListReleasesRequest>().toEqualTypeOf<CoreTypes.ListReleasesRequest>()
    expectTypeOf<PublicTypes.GetReleaseByTagRequest>().toEqualTypeOf<CoreTypes.GetReleaseByTagRequest>()
    expectTypeOf<PublicTypes.ResolveCommitishRequest>().toEqualTypeOf<CoreTypes.ResolveCommitishRequest>()
    expectTypeOf<PublicTypes.CreateReleaseRequest>().toEqualTypeOf<CoreTypes.CreateReleaseRequest>()
    expectTypeOf<PublicTypes.UpdateReleaseRequest>().toEqualTypeOf<CoreTypes.UpdateReleaseRequest>()
    expectTypeOf<PublicTypes.UploadReleaseAssetsRequest>().toEqualTypeOf<CoreTypes.UploadReleaseAssetsRequest>()
    expectTypeOf<PublicTypes.ForgeAdapter>().toEqualTypeOf<CoreTypes.ForgeAdapter>()
    type CliGitHubAdapterOptions = Omit<
      Extract<CliTypes.CreateForgeAdapterParams, { forge: 'github' }>,
      'forge'
    >
    type CliGiteaAdapterOptions = Omit<
      Extract<CliTypes.CreateForgeAdapterParams, { forge: 'gitea' }>,
      'forge'
    >
    type CliForgejoAdapterOptions = Omit<
      Extract<CliTypes.CreateForgeAdapterParams, { forge: 'forgejo' }>,
      'forge'
    >
    type CliGitLabAdapterOptions = Omit<
      Extract<CliTypes.CreateForgeAdapterParams, { forge: 'gitlab' }>,
      'forge'
    >
    expectTypeOf<PublicTypes.ForgeName>().toEqualTypeOf<
      CliTypes.CreateForgeAdapterParams['forge']
    >()
    expectTypeOf<Partial<PublicTypes.RestForgeAdapterLimits>>().toEqualTypeOf<
      NonNullable<CliGiteaAdapterOptions['limits']>
    >()
    expectTypeOf<Partial<PublicTypes.GitLabForgeAdapterLimits>>().toEqualTypeOf<
      NonNullable<CliGitLabAdapterOptions['limits']>
    >()
    expectTypeOf<
      Omit<PublicTypes.GitHubForgeAdapterOptions, 'forge'>
    >().toEqualTypeOf<Omit<CliGitHubAdapterOptions, 'octokit' | 'graphql'>>()
    expectTypeOf<
      Omit<PublicTypes.GiteaForgeAdapterOptions, 'forge'>
    >().toEqualTypeOf<CliGiteaAdapterOptions>()
    expectTypeOf<
      Omit<PublicTypes.ForgejoForgeAdapterOptions, 'forge'>
    >().toEqualTypeOf<CliForgejoAdapterOptions>()
    expectTypeOf<
      Omit<PublicTypes.GitLabForgeAdapterOptions, 'forge'>
    >().toEqualTypeOf<CliGitLabAdapterOptions>()
    expectTypeOf<PublicTypes.ParsedChangeCondition>().toEqualTypeOf<CoreTypes.ParsedChangeCondition>()
    expectTypeOf<PublicTypes.ParsedCategory>().toEqualTypeOf<CoreTypes.ParsedCategory>()
    expectTypeOf<PublicTypes.ParsedReplacer>().toEqualTypeOf<CoreTypes.ParsedReplacer>()
    expectTypeOf<PublicTypes.ParsedGroupChange>().toEqualTypeOf<CoreTypes.ParsedGroupChange>()
    expectTypeOf<PublicTypes.DraftReleaseConfig>().toExtend<CoreTypes.ParsedConfig>()
    expectTypeOf<CoreTypes.ParsedConfig>().toExtend<PublicTypes.DraftReleaseConfig>()
    expectTypeOf<PublicTypes.ReleaseInput>().toEqualTypeOf<CoreTypes.ReleaseInput>()
    expectTypeOf<PublicTypes.ReleasePlan>().toEqualTypeOf<CoreTypes.ReleasePlan>()
    expectTypeOf<PublicTypes.DraftReleaseResult>().toEqualTypeOf<CoreTypes.DraftReleaseResult>()
  })
})
