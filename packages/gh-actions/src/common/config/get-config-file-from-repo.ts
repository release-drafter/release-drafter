import process from 'node:process'
import { fetchGitHubRepositoryConfig } from '@release-drafter/github-adapter'
import { getGitHubOctokit } from '../github.ts'
import type { ConfigTarget } from './config-error.ts'

export const getConfigFileFromRepo = async (
  configTarget: ConfigTarget,
  token = process.env.GITHUB_TOKEN ?? '',
): Promise<string> =>
  fetchGitHubRepositoryConfig(getGitHubOctokit(token), {
    repository: {
      owner: configTarget.repo.owner,
      name: configTarget.repo.repo,
      serverUrl: process.env.GITHUB_SERVER_URL ?? 'https://github.com',
    },
    path: configTarget.filepath,
    ref: configTarget.ref,
  })
