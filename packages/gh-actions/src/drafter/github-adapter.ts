import {
  createGitHubAdapter,
  type GitHubAdapter,
  type GitHubAdapterOptions,
  type GitHubOctokit,
} from '@release-drafter/github-adapter'
import {
  getCachedGitHubAdapter,
  getGitHubAdapterOptions,
} from '../common/github.ts'

export const getGitHubAdapter = (
  token: string,
  octokit?: GitHubOctokit,
  factory: (
    options: GitHubAdapterOptions,
  ) => GitHubAdapter = createGitHubAdapter,
): GitHubAdapter => {
  if (octokit || factory !== createGitHubAdapter)
    return factory(getGitHubAdapterOptions(token, octokit))

  return getCachedGitHubAdapter(token, createGitHubAdapter)
}
