import * as core from '@actions/core'
import type {
  GitHubAdapter,
  GitHubAdapterOptions,
} from '@release-drafter/github-adapter'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { getGitHubAdapter } from '../drafter/github-adapter.ts'
import {
  getGitHubAdapterOptions,
  getGitHubGraphql,
  getGitHubOctokit,
} from './github.ts'
import { resetEnvProxyWarning } from './github-fetch.ts'

describe('Action GitHub adapter composition', () => {
  beforeEach(() => {
    resetEnvProxyWarning()
    vi.mocked(core.warning).mockClear()
  })

  afterEach(() => vi.unstubAllEnvs())

  it('uses runtime fetch without a custom proxy wrapper and warns when NODE_USE_ENV_PROXY is unset', () => {
    vi.stubEnv('HTTPS_PROXY', 'http://proxy.example.com:8080')
    vi.stubEnv('NODE_USE_ENV_PROXY', '')

    const options = getGitHubAdapterOptions('action-token')

    expect(options.fetch).toBeUndefined()
    expect(options.requestRetries).toBeUndefined()
    expect(options.requestAgent).toBeUndefined()
    expect(core.warning).toHaveBeenCalledTimes(1)
    expect(core.warning).toHaveBeenCalledWith(
      expect.stringContaining('NODE_USE_ENV_PROXY=1'),
    )
  })

  it('does not warn when NODE_USE_ENV_PROXY=1 is set', () => {
    vi.stubEnv('HTTPS_PROXY', 'http://proxy.example.com:8080')
    vi.stubEnv('NODE_USE_ENV_PROXY', '1')

    const options = getGitHubAdapterOptions('action-token')

    expect(options.fetch).toBeUndefined()
    expect(core.warning).not.toHaveBeenCalled()
  })

  it('reuses the adapter for one action token', () => {
    const first = getGitHubAdapter('shared-action-token')
    const second = getGitHubAdapter('shared-action-token')

    expect(second).toBe(first)
  })

  it('creates a new adapter when the action token changes', () => {
    const first = getGitHubAdapter('first-action-token')
    const second = getGitHubAdapter('second-action-token')

    expect(second).not.toBe(first)
  })

  it('passes the explicit token and GHES endpoints to createGitHubAdapter', () => {
    vi.stubEnv('GITHUB_SERVER_URL', 'https://github.example.test')
    vi.stubEnv('GITHUB_API_URL', 'https://github.example.test/api/v3')
    vi.stubEnv('GITHUB_GRAPHQL_URL', 'https://github.example.test/api/graphql')
    const factory = vi.fn<(_options: GitHubAdapterOptions) => GitHubAdapter>(
      (_options: GitHubAdapterOptions) => ({}) as GitHubAdapter,
    )

    getGitHubAdapter('explicit-action-token', undefined, factory)

    expect(factory).toHaveBeenCalledWith(
      expect.objectContaining({
        token: 'explicit-action-token',
        serverUrl: 'https://github.example.test',
        apiUrl: 'https://github.example.test/api/v3',
        graphqlUrl: 'https://github.example.test/api/graphql',
      }),
    )
  })

  it('reuses cached Octokit/GraphQL clients for one token+endpoint and invalidates on endpoint change', () => {
    const firstOctokit = getGitHubOctokit('shared-octokit-token')
    const secondOctokit = getGitHubOctokit('shared-octokit-token')
    const firstGraphql = getGitHubGraphql('shared-octokit-token')
    const adapter = getGitHubAdapter('shared-octokit-token')

    expect(secondOctokit).toBe(firstOctokit)
    expect(adapter.octokit).toBe(firstOctokit)
    expect(getGitHubGraphql('shared-octokit-token')).toBe(firstGraphql)

    vi.stubEnv('GITHUB_SERVER_URL', 'https://github.example.test')
    const ghesOctokit = getGitHubOctokit('shared-octokit-token')
    const ghesGraphql = getGitHubGraphql('shared-octokit-token')
    const ghesAdapter = getGitHubAdapter('shared-octokit-token')

    expect(ghesOctokit).not.toBe(firstOctokit)
    expect(ghesGraphql).not.toBe(firstGraphql)
    expect(ghesAdapter).not.toBe(adapter)
    expect(ghesAdapter.octokit).toBe(ghesOctokit)
    expect(ghesAdapter.serverUrl).toBe('https://github.example.test')
  })
})
