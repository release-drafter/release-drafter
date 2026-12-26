import process from 'node:process'
import * as core from '@actions/core'
import type { Repository } from '@release-drafter/core'
import {
  createGitHubAdapter,
  type GitHubAdapter,
  type GitHubAdapterOptions,
  type GitHubOctokit,
} from '@release-drafter/github-adapter'

import { context } from './context.ts'
import { warnIfEnvProxyDisabled } from './github-fetch.ts'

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
): GitHubAdapterOptions => {
  if (!octokit) warnIfEnvProxyDisabled(process.env)
  return {
    token,
    serverUrl: process.env.GITHUB_SERVER_URL,
    apiUrl: process.env.GITHUB_API_URL,
    graphqlUrl: process.env.GITHUB_GRAPHQL_URL,
    logger: actionLogger,
    octokit,
  }
}

let defaultAdapter: { token: string; adapter: GitHubAdapter } | undefined

export const getGitHubAdapter = (
  token: string,
  octokit?: GitHubOctokit,
  factory: (
    options: GitHubAdapterOptions,
  ) => GitHubAdapter = createGitHubAdapter,
): GitHubAdapter => {
  if (octokit || factory !== createGitHubAdapter)
    return factory(getGitHubAdapterOptions(token, octokit))

  if (defaultAdapter?.token !== token) {
    defaultAdapter = {
      token,
      adapter: factory(getGitHubAdapterOptions(token)),
    }
  }

  return defaultAdapter.adapter
}
