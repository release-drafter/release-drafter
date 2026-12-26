import type { GitHubOctokit } from '@release-drafter/github-adapter'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { getGitHubOctokit } from '../github.ts'
import { getConfigFileFromRepo } from './get-config-file-from-repo.ts'

vi.mock(import('../github.ts'), () => ({
  getGitHubOctokit: vi.fn<() => GitHubOctokit>(
    () =>
      ({
        request: vi.fn<GitHubOctokit['request']>().mockResolvedValue({
          data: 'name-template: test',
          headers: { 'content-type': 'text/plain' },
          status: 200,
          url: 'https://api.github.com/repos/release-drafter/release-drafter/contents/.github/release-drafter.yml',
        }),
      }) as unknown as GitHubOctokit,
  ),
}))

describe('remote action config authentication', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
  })

  it('uses the explicit input token instead of an ambient token', async () => {
    vi.stubEnv('GITHUB_TOKEN', 'ambient-token')

    await getConfigFileFromRepo(
      {
        scheme: 'github',
        filepath: '.github/release-drafter.yml',
        repo: { owner: 'release-drafter', repo: 'release-drafter' },
      },
      'explicit-input-token',
    )

    expect(getGitHubOctokit).toHaveBeenCalledWith('explicit-input-token')
  })
})
