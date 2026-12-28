import type {
  ForgeAdapter,
  PullRequestReader,
  Repository,
  RepositoryConfigReader,
} from '@release-drafter/core'
import {
  sanitizeReleaseAssetName,
  trimTrailingSlashes,
} from '@release-drafter/core'
import { ForgejoAdapter } from '@release-drafter/forgejo-adapter'
import { GiteaAdapter } from '@release-drafter/gitea-adapter'
import {
  GitHubAdapter,
  type GitHubAdapterOptions,
} from '@release-drafter/github-adapter'
import {
  GitLabAdapter,
  type GitLabAdapterLimits,
  type GitLabAdapterOptions,
  sanitizeGitLabPackageFileName,
} from '@release-drafter/gitlab-adapter'
import type {
  RestAdapterLimits,
  RestAdapterOptions,
} from '@release-drafter/rest-adapter'

export type { GitLabAdapterLimits, RestAdapterLimits }

export class UsageError extends Error {}

export type ForgeName = 'github' | 'gitea' | 'forgejo' | 'gitlab'

export type CliAdapter = ForgeAdapter &
  PullRequestReader &
  RepositoryConfigReader

export type AdapterOptions =
  | GitHubAdapterOptions
  | RestAdapterOptions
  | GitLabAdapterOptions

export const DEFAULT_SERVER_URLS: Record<ForgeName, string> = {
  github: 'https://github.com',
  gitea: 'https://gitea.com',
  forgejo: 'https://codeberg.org',
  gitlab: 'https://gitlab.com',
}

const matchesEndpoint = (
  endpoint: string,
  expectedProtocol: string,
  expectedHost: string,
  expectedPath: string,
): boolean => {
  const url = new URL(endpoint)
  return (
    url.protocol === expectedProtocol &&
    url.host.toLowerCase() === expectedHost &&
    trimTrailingSlashes(url.pathname) === expectedPath
  )
}

export const selectForge = (params: {
  forge?: string
  serverUrl?: string
  apiUrl?: string
  graphqlUrl?: string
}): ForgeName => {
  if (params.forge) {
    const forge = params.forge.toLowerCase()
    if (!['github', 'gitea', 'forgejo', 'gitlab'].includes(forge)) {
      throw new UsageError(
        `Forge '${params.forge}' is not supported. Choose github, gitea, forgejo, or gitlab.`,
      )
    }
    if (forge !== 'github' && params.graphqlUrl) {
      throw new UsageError(
        '--graphql-url is supported only for the github forge.',
      )
    }
    return forge as ForgeName
  }
  if (!params.serverUrl && !params.apiUrl && !params.graphqlUrl) return 'github'

  const serverUrl = params.serverUrl ?? 'https://github.com'
  const server = new URL(serverUrl)
  const serverHost = server.hostname.toLowerCase()
  const serverAuthority = server.host.toLowerCase()
  const serverIsGitHub =
    serverHost === 'github.com' &&
    server.port === '' &&
    trimTrailingSlashes(server.pathname) === ''
  const apiIsGitHub =
    params.apiUrl === undefined ||
    matchesEndpoint(
      params.apiUrl,
      serverIsGitHub ? 'https:' : server.protocol,
      serverIsGitHub ? 'api.github.com' : serverAuthority,
      serverIsGitHub ? '' : '/api/v3',
    )
  const graphqlIsGitHub =
    params.graphqlUrl === undefined ||
    matchesEndpoint(
      params.graphqlUrl,
      serverIsGitHub ? 'https:' : server.protocol,
      serverIsGitHub ? 'api.github.com' : serverAuthority,
      serverIsGitHub ? '/graphql' : '/api/graphql',
    )
  if (apiIsGitHub && graphqlIsGitHub) return 'github'

  throw new UsageError(
    'The custom endpoints are ambiguous. Pass --forge explicitly.',
  )
}

const getGitHubHostedApiOrigin = (
  forge: ForgeName,
  serverUrl: string,
): string | undefined => {
  if (forge !== 'github') return undefined
  const server = new URL(serverUrl)
  if (
    server.protocol !== 'https:' ||
    server.port !== '' ||
    trimTrailingSlashes(server.pathname) !== ''
  )
    return undefined

  const hostname = server.hostname.toLowerCase()
  if (hostname === 'github.com') return 'https://api.github.com'
  if (hostname.endsWith('.ghe.com')) return `https://api.${hostname}`
  return undefined
}

export const resolveToken = (params: {
  forge: ForgeName
  env: NodeJS.ProcessEnv
  serverUrl: string
  apiUrl?: string
  graphqlUrl?: string
  token?: string
}): string => {
  const explicitToken = params.token?.trim()
  if (explicitToken) return explicitToken

  const server = new URL(params.serverUrl)
  const hostedApiOrigin = getGitHubHostedApiOrigin(
    params.forge,
    params.serverUrl,
  )
  const expectedEndpointOrigin = hostedApiOrigin ?? server.origin.toLowerCase()
  const endpointsMatchCredentialOrigin = [params.apiUrl, params.graphqlUrl]
    .filter((endpoint): endpoint is string => endpoint !== undefined)
    .every(
      (endpoint) =>
        new URL(endpoint).origin.toLowerCase() === expectedEndpointOrigin,
    )
  if (!endpointsMatchCredentialOrigin) {
    throw new UsageError(
      'Automatic environment credentials cannot be used with endpoints on a different origin. Pass --token to authorize the custom endpoints explicitly.',
    )
  }

  const environmentToken =
    params.forge === 'github'
      ? hostedApiOrigin
        ? params.env.GH_TOKEN?.trim() || params.env.GITHUB_TOKEN?.trim()
        : params.env.GH_ENTERPRISE_TOKEN?.trim() ||
          params.env.GITHUB_ENTERPRISE_TOKEN?.trim()
      : params.forge === 'gitea'
        ? params.env.GITEA_TOKEN?.trim()
        : params.forge === 'forgejo'
          ? params.env.FORGEJO_TOKEN?.trim()
          : params.env.GITLAB_TOKEN?.trim()
  if (environmentToken) return environmentToken

  throw new UsageError(
    params.forge === 'github'
      ? hostedApiOrigin
        ? 'No GitHub token is available. Set GH_TOKEN or GITHUB_TOKEN, or pass --token. To use GitHub CLI credentials safely, run `GH_TOKEN="$(gh auth token)" release-drafter ...`.'
        : 'No GitHub Enterprise Server token is available. Set GH_ENTERPRISE_TOKEN or GITHUB_ENTERPRISE_TOKEN, or pass --token.'
      : `No ${params.forge} token is available. Set ${params.forge.toUpperCase()}_TOKEN or pass --token.`,
  )
}

export const resolveForgeEndpoints = (params: {
  forge: ForgeName
  serverUrl: string
  apiUrl?: string
  graphqlUrl?: string
}): { apiUrl?: string; graphqlUrl?: string } => {
  const hostedGitHubApiOrigin = getGitHubHostedApiOrigin(
    params.forge,
    params.serverUrl,
  )
  const isGheCom =
    hostedGitHubApiOrigin !== undefined &&
    new URL(params.serverUrl).hostname.toLowerCase() !== 'github.com'
  return {
    apiUrl: params.apiUrl ?? (isGheCom ? hostedGitHubApiOrigin : undefined),
    graphqlUrl:
      params.graphqlUrl ??
      (isGheCom && hostedGitHubApiOrigin
        ? `${hostedGitHubApiOrigin}/graphql`
        : undefined),
  }
}

export const getForgeAssetNameSanitizer = (
  forge: ForgeName,
): ((name: string) => string) =>
  forge === 'gitlab'
    ? sanitizeGitLabPackageFileName
    : forge === 'github'
      ? sanitizeReleaseAssetName
      : (name: string) => name

export const createForgeAdapter = ({
  forge,
  options,
}: {
  forge: ForgeName
  options: AdapterOptions
  repository?: Repository
}): CliAdapter => {
  switch (forge) {
    case 'github':
      return new GitHubAdapter(options as GitHubAdapterOptions)
    case 'gitea':
      return new GiteaAdapter(options as RestAdapterOptions)
    case 'forgejo':
      return new ForgejoAdapter(options as RestAdapterOptions)
    case 'gitlab':
      return new GitLabAdapter(options as GitLabAdapterOptions)
  }
}
