import process from 'node:process'
import * as core from '@actions/core'
import type { Repository } from '@release-drafter/core'
import {
  createGitHubGraphql,
  createGitHubOctokit,
  deriveEndpoints,
  type GitHubAdapter,
  type GitHubAdapterOptions,
  type GitHubOctokit,
} from '@release-drafter/github-adapter'

import { context } from './context.ts'
import { warnIfEnvProxyDisabled } from './env-proxy.ts'

export const actionLogger = {
  debug: core.debug,
  info: core.info,
  warning: core.warning,
  error: core.error,
}

export const getRepository = (): Repository => ({
  owner: context.repo.owner,
  name: context.repo.repo,
  serverUrl: process.env.GITHUB_SERVER_URL ?? 'https://github.com',
})

export const getGitHubAdapterOptions = (
  token: string,
  octokit?: GitHubOctokit,
  graphql?: GitHubOctokit['graphql'],
): GitHubAdapterOptions => {
  if (!octokit) warnIfEnvProxyDisabled(process.env)
  return {
    token,
    serverUrl: process.env.GITHUB_SERVER_URL,
    apiUrl: process.env.GITHUB_API_URL,
    graphqlUrl: process.env.GITHUB_GRAPHQL_URL,
    logger: actionLogger,
    octokit,
    ...(graphql ? { graphql } : {}),
  }
}

const getGitHubClientCacheKey = (
  options: Pick<
    GitHubAdapterOptions,
    'token' | 'serverUrl' | 'apiUrl' | 'graphqlUrl'
  >,
): string => {
  const { serverUrl, apiUrl, graphqlUrl } = deriveEndpoints(options)
  return `${options.token}\0${serverUrl}\0${apiUrl}\0${graphqlUrl}`
}

let defaultClient:
  | {
      key: string
      octokit: GitHubOctokit
      graphql: GitHubOctokit['graphql']
      adapter?: GitHubAdapter
    }
  | undefined

const getDefaultGitHubClient = (token: string) => {
  const options = getGitHubAdapterOptions(token)
  const key = getGitHubClientCacheKey(options)
  if (defaultClient?.key !== key) {
    const octokit = createGitHubOctokit(options)
    const { graphqlUrl } = deriveEndpoints(options)
    defaultClient = {
      key,
      octokit,
      graphql: createGitHubGraphql(octokit, graphqlUrl),
    }
  }
  return defaultClient
}

export const getCachedGitHubAdapter = (
  token: string,
  create: (options: GitHubAdapterOptions) => GitHubAdapter,
): GitHubAdapter => {
  const client = getDefaultGitHubClient(token)
  client.adapter ??= create(
    getGitHubAdapterOptions(token, client.octokit, client.graphql),
  )
  return client.adapter
}

export const getGitHubOctokit = (
  token: string,
  factory: (
    options: GitHubAdapterOptions,
  ) => GitHubOctokit = createGitHubOctokit,
): GitHubOctokit => {
  if (factory !== createGitHubOctokit)
    return factory(getGitHubAdapterOptions(token))

  return getDefaultGitHubClient(token).octokit
}

export const getGitHubGraphql = (token: string): GitHubOctokit['graphql'] =>
  getDefaultGitHubClient(token).graphql
