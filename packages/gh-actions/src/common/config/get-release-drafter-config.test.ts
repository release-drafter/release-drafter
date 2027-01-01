import * as core from '@actions/core'
import type { GitHubOctokit } from '@release-drafter/github-adapter'
import { describe, expect, it, vi } from 'vite-plus/test'
import { ConfigError } from './config-error.ts'
import { getReleaseDrafterConfig } from './get-release-drafter-config.ts'
import { logFetchedConfigs } from './index.ts'

const currentContext = { repo: { owner: 'acme', repo: 'widgets' }, ref: 'main' }

const mockOctokit = (files: Record<string, string | undefined>) =>
  ({
    request: vi.fn<
      (
        route: string,
        params: {
          owner: string
          repo: string
          path: string
          ref?: string
        },
      ) => Promise<{ data: string; headers: Record<string, string> }>
    >(async (_route, { owner, repo, path, ref }) => {
      const key = `${owner}/${repo}:${path}${ref ? `@${ref}` : ''}`
      const content = files[key]
      if (content === undefined) {
        throw Object.assign(new Error(`Not Found: ${key}`), { status: 404 })
      }
      return {
        data: content,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      }
    }),
  }) as unknown as GitHubOctokit

describe('composed config diagnostics', () => {
  it('names all sources and identifies the failing schema field', async () => {
    const octokit = mockOctokit({
      'acme/widgets:.github/release-drafter.yml@main':
        '_extends: acme/.github:base.yml@v1\ncategories: invalid\n',
      'acme/.github:.github/base.yml@v1': 'template: "$CHANGES"\n',
    })
    const error = await getReleaseDrafterConfig(
      'release-drafter.yml',
      currentContext,
      octokit,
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
    const error = await getReleaseDrafterConfig(
      'release-drafter.yml',
      currentContext,
      mockOctokit({
        'acme/widgets:.github/release-drafter.yml@main':
          'categories:\n  - title: UI\n    when:\n      labels:\n        - "/[unclosed/"\n',
      }),
    ).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(ConfigError)
    expect((error as ConfigError).message).toContain(
      'categories[0].when.labels[0]: Invalid label regular expression "/[unclosed/"',
    )
    expect(
      (error as ConfigError).annotation(currentContext.repo, 'main').file,
    ).toBe('.github/release-drafter.yml')

    const templateError = await getReleaseDrafterConfig(
      'release-drafter.yml',
      currentContext,
      mockOctokit({
        'acme/widgets:.github/release-drafter.yml@main':
          'change-template: "* $TITLE"\n',
      }),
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
