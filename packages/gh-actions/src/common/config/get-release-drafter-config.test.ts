import * as core from '@actions/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { ConfigError } from './config-error.ts'
import {
  getReleaseDrafterConfig,
  logFetchedConfigs,
} from './get-release-drafter-config.ts'
import { composeConfigGet } from './index.ts'

vi.mock(import('./index.ts'), () => ({
  composeConfigGet: vi.fn<typeof composeConfigGet>(),
}))

const currentContext = { repo: { owner: 'acme', repo: 'widgets' }, ref: 'main' }
const contexts = [
  {
    ...currentContext,
    scheme: 'github' as const,
    filepath: '.github/release-drafter.yml',
  },
  {
    repo: { owner: 'acme', repo: '.github' },
    ref: 'v1',
    scheme: 'github' as const,
    filepath: '.github/base.yml',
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
  })

  it('logs local, ref-pinned remote, and default-branch remote config sources', () => {
    logFetchedConfigs([
      {
        filepath: 'config/release-drafter.yml',
        scheme: 'file',
        ref: 'main',
        repo: { owner: 'octocat', repo: 'hello-world' },
      },
      {
        filepath: '.github/release-drafter.yml',
        scheme: 'github',
        ref: 'main',
        repo: { owner: 'octocat', repo: 'hello-world' },
      },
      {
        filepath: '.github/base.yml',
        scheme: 'github',
        ref: undefined,
        repo: { owner: 'octocat', repo: '.github' },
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
