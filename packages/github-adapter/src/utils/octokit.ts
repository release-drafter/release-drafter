import { Octokit as OctokitCore } from '@octokit/core'
import { paginateRest } from '@octokit/plugin-paginate-rest'
import { noopLogger, trimTrailingSlashes } from '@release-drafter/core'
import type { GitHubAdapterOptions } from '../types/github.ts'
import { retryPlugin } from './retry.ts'

export const GitHubOctokitClient = OctokitCore.plugin(paginateRest, retryPlugin)

export type GitHubOctokit = InstanceType<typeof GitHubOctokitClient>

export const deriveEndpoints = (options: {
  serverUrl?: string
  apiUrl?: string
  graphqlUrl?: string
}) => {
  const serverUrl = trimTrailingSlashes(
    options.serverUrl ?? 'https://github.com',
  )
  const githubDotCom = serverUrl === 'https://github.com'
  const apiUrl = trimTrailingSlashes(
    options.apiUrl ??
      (githubDotCom ? 'https://api.github.com' : `${serverUrl}/api/v3`),
  )
  const graphqlUrl = trimTrailingSlashes(
    options.graphqlUrl ??
      (githubDotCom
        ? 'https://api.github.com/graphql'
        : `${serverUrl}/api/graphql`),
  )
  return { serverUrl, apiUrl, graphqlUrl }
}

export const createGitHubOctokit = (
  options: GitHubAdapterOptions,
): GitHubOctokit => {
  if (!options.token?.trim())
    throw new Error('GitHub authentication token is required')
  if (options.octokit) return options.octokit
  const endpoints = deriveEndpoints(options)
  const logger = options.logger ?? noopLogger
  return new GitHubOctokitClient({
    auth: options.token,
    baseUrl: endpoints.apiUrl,
    log: { ...logger, warn: logger.warning.bind(logger) },
    request: {
      fetch: options.fetch ?? globalThis.fetch,
      ...(options.requestAgent ? { agent: options.requestAgent } : {}),
      ...(options.requestRetries === undefined
        ? {}
        : { retries: options.requestRetries }),
    },
    graphql: { baseUrl: endpoints.graphqlUrl },
  })
}

export const createGitHubGraphql = (
  octokit: GitHubOctokit,
  graphqlUrl: string,
): GitHubOctokit['graphql'] => {
  const graphqlEndpoint = new URL(graphqlUrl)
  return octokit.graphql.defaults
    ? (octokit.graphql.defaults({
        baseUrl: graphqlEndpoint.origin,
        url: `${graphqlEndpoint.pathname}${graphqlEndpoint.search}`,
      }) as GitHubOctokit['graphql'])
    : octokit.graphql
}
