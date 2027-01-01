import process from 'node:process'
import * as core from '@actions/core'
import type { Repository } from '@release-drafter/core'
import {
  createGitHubAdapter,
  createGitHubGraphql,
  createGitHubOctokit,
  deriveEndpoints,
  type GitHubAdapter,
  type GitHubAdapterOptions,
  type GitHubOctokit,
} from '@release-drafter/github-adapter'
import { context } from './context.ts'
import { configureEnvProxy } from './env-proxy.ts'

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
): GitHubAdapterOptions => {
  configureEnvProxy(process.env)
  return {
    token,
    ...(process.env.GITHUB_SERVER_URL !== undefined
      ? { serverUrl: process.env.GITHUB_SERVER_URL }
      : {}),
    ...(process.env.GITHUB_API_URL !== undefined
      ? { apiUrl: process.env.GITHUB_API_URL }
      : {}),
    ...(process.env.GITHUB_GRAPHQL_URL !== undefined
      ? { graphqlUrl: process.env.GITHUB_GRAPHQL_URL }
      : {}),
    logger: actionLogger,
  }
}

export const createActionGitHubClient = (
  token: string,
): { octokit: GitHubOctokit; graphql: GitHubOctokit['graphql'] } => {
  const options = getGitHubAdapterOptions(token)
  const octokit = createGitHubOctokit(options)
  const { graphqlUrl } = deriveEndpoints(options)
  return {
    octokit,
    graphql: createGitHubGraphql(octokit, graphqlUrl),
  }
}

export const createActionGitHubAdapter = (token: string): GitHubAdapter =>
  createGitHubAdapter(getGitHubAdapterOptions(token))
