import {
  createGitHubAdapter,
  type GitHubAdapter,
  type GitHubAdapterOptions,
  type GitHubOctokit,
} from '@release-drafter/github-adapter'
import {
  getGitHubAdapterOptions,
  getGitHubClientCacheKey,
  getGitHubOctokit,
} from '../common/github.ts'

let defaultAdapter: { key: string; adapter: GitHubAdapter } | undefined

export const getGitHubAdapter = (
  token: string,
  octokit?: GitHubOctokit,
  factory: (
    options: GitHubAdapterOptions,
  ) => GitHubAdapter = createGitHubAdapter,
): GitHubAdapter => {
  if (octokit || factory !== createGitHubAdapter)
    return factory(getGitHubAdapterOptions(token, octokit))

  const sharedOctokit = getGitHubOctokit(token)
  const options = getGitHubAdapterOptions(token, sharedOctokit)
  const key = getGitHubClientCacheKey(options)
  if (defaultAdapter?.key !== key) {
    defaultAdapter = {
      key,
      adapter: factory(options),
    }
  }

  return defaultAdapter.adapter
}
