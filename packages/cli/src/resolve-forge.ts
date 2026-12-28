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
import {
  getGitHubHostedApiOrigin,
  GitHubAdapter,
  type GitHubAdapterOptions,
} from '@release-drafter/github-adapter'
import {
  GitLabAdapter,
  type GitLabAdapterLimits,
  type GitLabAdapterOptions,
  sanitizeGitLabPackageFileName,
} from '@release-drafter/gitlab-adapter'
import {
  ForgejoAdapter,
  GiteaAdapter,
  type RestAdapterLimits,
  type RestAdapterOptions,
} from '@release-drafter/rest-adapter'

export type {
  GitHubAdapterOptions,
  GitLabAdapterLimits,
  GitLabAdapterOptions,
  RestAdapterLimits,
  RestAdapterOptions,
}

export class UsageError extends Error {}

export type ForgeName = 'github' | 'gitea' | 'forgejo' | 'gitlab'

export type CliAdapter = ForgeAdapter &
  PullRequestReader &
  RepositoryConfigReader

export type CreateForgeAdapterParams =
  | {
      forge: 'github'
      options: GitHubAdapterOptions
      repository?: Repository
    }
  | {
      forge: 'gitea'
      options: RestAdapterOptions
      repository?: Repository
    }
  | {
      forge: 'forgejo'
      options: RestAdapterOptions
      repository?: Repository
    }
  | {
      forge: 'gitlab'
      options: GitLabAdapterOptions
      repository?: Repository
    }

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
  const serverAuthority = server.host.toLowerCase()
  const hostedApiOrigin = getGitHubHostedApiOrigin(serverUrl)
  const hostedApiUrl = hostedApiOrigin ? new URL(hostedApiOrigin) : undefined
  const apiIsGitHub =
    params.apiUrl === undefined ||
    matchesEndpoint(
      params.apiUrl,
      hostedApiUrl ? hostedApiUrl.protocol : server.protocol,
      hostedApiUrl ? hostedApiUrl.host.toLowerCase() : serverAuthority,
      hostedApiUrl ? '' : '/api/v3',
    )
  const graphqlIsGitHub =
    params.graphqlUrl === undefined ||
    matchesEndpoint(
      params.graphqlUrl,
      hostedApiUrl ? hostedApiUrl.protocol : server.protocol,
      hostedApiUrl ? hostedApiUrl.host.toLowerCase() : serverAuthority,
      hostedApiUrl ? '/graphql' : '/api/graphql',
    )
  if (apiIsGitHub && graphqlIsGitHub) return 'github'

  throw new UsageError(
    'The custom endpoints are ambiguous. Pass --forge explicitly.',
  )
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
  const hostedApiOrigin =
    params.forge === 'github'
      ? getGitHubHostedApiOrigin(params.serverUrl)
      : undefined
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
  const hostedGitHubApiOrigin =
    params.forge === 'github'
      ? getGitHubHostedApiOrigin(params.serverUrl)
      : undefined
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

export const createForgeAdapter = (
  params: CreateForgeAdapterParams,
): CliAdapter => {
  switch (params.forge) {
    case 'github':
      return new GitHubAdapter(params.options)
    case 'gitea':
      return new GiteaAdapter(params.options)
    case 'forgejo':
      return new ForgejoAdapter(params.options)
    case 'gitlab':
      return new GitLabAdapter(params.options)
  }
}
