import { Octokit as OctokitCore } from '@octokit/core'
import { paginateRest } from '@octokit/plugin-paginate-rest'
import { noopLogger, trimTrailingSlashes } from '@release-drafter/core'
import type { GitHubAdapterOptions } from '#/types/github.ts'
import { retryPlugin } from './retry.ts'

const GitHubOctokitClient = OctokitCore.plugin(paginateRest, retryPlugin)

export type GitHubOctokit = InstanceType<typeof GitHubOctokitClient>

export const getGitHubHostedApiOrigin = (
  serverUrl: string,
): string | undefined => {
  try {
    const server = new URL(serverUrl)
    if (
      server.protocol !== 'https:' ||
      server.port !== '' ||
      trimTrailingSlashes(server.pathname) !== ''
    ) {
      return undefined
    }
    const hostname = server.hostname.toLowerCase()
    if (hostname === 'github.com') return 'https://api.github.com'
    if (hostname.endsWith('.ghe.com')) return `https://api.${hostname}`
    return undefined
  } catch {
    return undefined
  }
}

export const deriveEndpoints = (options: {
  serverUrl?: string | undefined
  apiUrl?: string | undefined
  graphqlUrl?: string | undefined
}) => {
  const serverUrl = trimTrailingSlashes(
    options.serverUrl ?? 'https://github.com',
  )
  const hostedApiOrigin = getGitHubHostedApiOrigin(serverUrl)
  const apiUrl = trimTrailingSlashes(
    options.apiUrl ?? hostedApiOrigin ?? `${serverUrl}/api/v3`,
  )
  const graphqlUrl = trimTrailingSlashes(
    options.graphqlUrl ??
      (hostedApiOrigin
        ? `${hostedApiOrigin}/graphql`
        : `${serverUrl}/api/graphql`),
  )
  return { serverUrl, apiUrl, graphqlUrl }
}

export const createGitHubOctokit = (
  options: GitHubAdapterOptions,
): GitHubOctokit => {
  if (!options.token.trim())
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
  })
}

export const createGitHubGraphql = (
  octokit: GitHubOctokit,
  graphqlUrl: string,
): GitHubOctokit['graphql'] => {
  const graphqlEndpoint = new URL(graphqlUrl)
  const graphqlWithDefaults = octokit.graphql as Partial<
    Pick<GitHubOctokit['graphql'], 'defaults'>
  >
  return graphqlWithDefaults.defaults
    ? graphqlWithDefaults.defaults({
        baseUrl: graphqlEndpoint.origin,
        url: `${graphqlEndpoint.pathname}${graphqlEndpoint.search}`,
      })
    : octokit.graphql
}
