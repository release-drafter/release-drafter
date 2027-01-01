import * as core from '@actions/core'
import type {
  GitHubAdapter,
  GitHubAdapterOptions,
} from '@release-drafter/github-adapter'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { resetEnvProxy } from './env-proxy.ts'
import {
  createActionGitHubAdapter,
  createActionGitHubClient,
  getGitHubAdapterOptions,
} from './github.ts'

describe('Action GitHub adapter composition', () => {
  beforeEach(() => {
    resetEnvProxy()
    vi.mocked(core.warning).mockClear()
  })

  afterEach(() => vi.unstubAllEnvs())

  it('uses runtime fetch without a custom proxy wrapper and respects NODE_USE_ENV_PROXY=0 without warning', () => {
    vi.stubEnv('HTTPS_PROXY', 'http://proxy.example.com:8080')
    vi.stubEnv('NODE_USE_ENV_PROXY', '0')

    const options = getGitHubAdapterOptions('action-token')

    expect(options.fetch).toBeUndefined()
    expect(options.requestRetries).toBeUndefined()
    expect(options.requestAgent).toBeUndefined()
    expect(core.warning).not.toHaveBeenCalled()
  })

  it('passes the explicit token and GHES endpoints to createGitHubAdapter', () => {
    vi.stubEnv('GITHUB_SERVER_URL', 'https://github.example.test')
    vi.stubEnv('GITHUB_API_URL', 'https://github.example.test/api/v3')
    vi.stubEnv('GITHUB_GRAPHQL_URL', 'https://github.example.test/api/graphql')
    const factory = vi.fn<(_options: GitHubAdapterOptions) => GitHubAdapter>(
      (_options: GitHubAdapterOptions) => ({}) as GitHubAdapter,
    )

    createActionGitHubAdapter('explicit-action-token', undefined, factory)

    expect(factory).toHaveBeenCalledWith(
      expect.objectContaining({
        token: 'explicit-action-token',
        serverUrl: 'https://github.example.test',
        apiUrl: 'https://github.example.test/api/v3',
        graphqlUrl: 'https://github.example.test/api/graphql',
      }),
    )
  })

  it('creates fresh stateless Octokit/GraphQL clients and adapters using the current environment', () => {
    const defaultClient = createActionGitHubClient('action-token')
    const defaultAdapter = createActionGitHubAdapter(
      'action-token',
      defaultClient.octokit,
    )

    expect(defaultAdapter.octokit).toBe(defaultClient.octokit)
    expect(defaultAdapter.serverUrl).toBe('https://github.com')

    vi.stubEnv('GITHUB_SERVER_URL', 'https://github.example.test')
    const ghesClient = createActionGitHubClient('action-token')
    const ghesAdapter = createActionGitHubAdapter(
      'action-token',
      ghesClient.octokit,
    )

    expect(ghesClient.octokit).not.toBe(defaultClient.octokit)
    expect(ghesClient.graphql).not.toBe(defaultClient.graphql)
    expect(ghesAdapter.octokit).toBe(ghesClient.octokit)
    expect(ghesAdapter.serverUrl).toBe('https://github.example.test')
  })
})
