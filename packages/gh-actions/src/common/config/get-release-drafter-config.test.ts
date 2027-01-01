import * as core from '@actions/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { ConfigError } from './config-error.ts'
import { getReleaseDrafterConfig } from './get-release-drafter-config.ts'
import { composeConfigGet, logFetchedConfigs } from './index.ts'

vi.mock(import('./index.ts'), async (importOriginal) => ({
  ...(await importOriginal()),
  composeConfigGet: vi.fn<typeof composeConfigGet>(),
}))

const currentContext = { repo: { owner: 'acme', repo: 'widgets' }, ref: 'main' }
const contexts = [
  {
    repository: {
      owner: 'acme',
      name: 'widgets',
      serverUrl: 'https://github.com',
    },
    ref: 'main',
    scheme: 'github' as const,
    path: '.github/release-drafter.yml',
  },
  {
    repository: {
      owner: 'acme',
      name: '.github',
      serverUrl: 'https://github.com',
    },
    ref: 'v1',
    scheme: 'github' as const,
    path: '.github/base.yml',
  },
]

describe('composed config diagnostics', () => {
  it('names all sources and identifies the failing schema field', async () => {
    vi.mocked(composeConfigGet).mockResolvedValue({
      config: { categories: 'invalid' },
      contexts,
    })
    const error = await getReleaseDrafterConfig(
      'release-drafter.yml',
      currentContext,
    ).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(ConfigError)
    expect((error as ConfigError).message).toContain('acme/widgets@main')
    expect((error as ConfigError).message).toContain('acme/.github@v1')
    expect((error as ConfigError).message).toContain('categories')
    expect(
      (error as ConfigError).annotation(currentContext.repo, 'main').file,
    ).toBeUndefined()
  })

  it('throws a ConfigError for invalid category label regular expressions', async () => {
    vi.mocked(composeConfigGet).mockResolvedValue({
      config: {
        categories: [{ title: 'UI', when: { labels: ['/[unclosed/'] } }],
      },
      contexts: [contexts[0]],
    })
    const error = await getReleaseDrafterConfig(
      'release-drafter.yml',
      currentContext,
    ).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(ConfigError)
    expect((error as ConfigError).message).toContain(
      'categories[0].when.labels[0]: Invalid label regular expression "/[unclosed/"',
    )
    expect(
      (error as ConfigError).annotation(currentContext.repo, 'main').file,
    ).toBe('.github/release-drafter.yml')

    vi.mocked(composeConfigGet).mockResolvedValue({
      config: { 'change-template': '* $TITLE' },
      contexts: [contexts[0]],
    })
    const templateError = await getReleaseDrafterConfig(
      'release-drafter.yml',
      currentContext,
    ).catch((err: unknown) => err)
    expect(templateError).toBeInstanceOf(ConfigError)
    expect((templateError as ConfigError).message).toContain(
      "'change-template' uses variables removed from change-entry templates: $TITLE",
    )
    expect(
      (templateError as ConfigError).annotation(currentContext.repo, 'main')
        .file,
    ).toBe('.github/release-drafter.yml')
  })

  it('logs local, ref-pinned remote, and default-branch remote config sources', () => {
    logFetchedConfigs([
      {
        path: 'config/release-drafter.yml',
        scheme: 'file',
        ref: 'main',
        repository: {
          owner: 'octocat',
          name: 'hello-world',
          serverUrl: 'https://github.com',
        },
      },
      {
        path: '.github/release-drafter.yml',
        scheme: 'github',
        ref: 'main',
        repository: {
          owner: 'octocat',
          name: 'hello-world',
          serverUrl: 'https://github.com',
        },
      },
      {
        path: '.github/base.yml',
        scheme: 'github',
        ref: undefined,
        repository: {
          owner: 'octocat',
          name: '.github',
          serverUrl: 'https://github.com',
        },
      },
    ])

    expect(core.info).toHaveBeenCalledWith(
      'Config fetched locally from "config/release-drafter.yml".',
    )
    expect(core.info).toHaveBeenCalledWith(
      'Config fetched from "octocat/hello-world/.github/release-drafter.yml@main".',
    )
    expect(core.info).toHaveBeenCalledWith(
      'Config fetched from "octocat/.github/.github/base.yml" on the default branch.',
    )
  })
})
