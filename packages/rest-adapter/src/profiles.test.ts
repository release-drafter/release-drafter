import type { Repository } from '@release-drafter/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { requestUrl } from '../../../src/tests/fetch.ts'
import {
  ForgejoAdapter,
  forgejoProfile,
  GiteaAdapter,
  giteaProfile,
} from './index.ts'

describe.each([
  {
    name: 'Gitea',
    Adapter: GiteaAdapter,
    profile: giteaProfile,
    expectedQualifiedRefMode: 'normalize',
    serverUrl: 'https://gitea.example',
    token: 'gitea-token',
  },
  {
    name: 'Forgejo',
    Adapter: ForgejoAdapter,
    profile: forgejoProfile,
    expectedQualifiedRefMode: 'preserve',
    serverUrl: 'https://forgejo.example',
    token: 'forgejo-token',
  },
] as const)(
  '$name profile',
  ({ Adapter, profile, expectedQualifiedRefMode, serverUrl, token }) => {
    it('is an explicit draft-capable ForgeAdapter profile with expected endpoints and auth', async () => {
      const repository: Repository = {
        owner: 'owner',
        name: 'repo',
        serverUrl,
      }
      const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
        expect(requestUrl(input)).toBe(
          `${serverUrl}/api/v1/repos/owner/repo/compare/v1...main`,
        )
        expect(new Headers(init?.headers).get('authorization')).toBe(
          `token ${token}`,
        )
        return new Response(JSON.stringify({ total_commits: 0, commits: [] }))
      })
      const adapter = new Adapter({ token, fetch })
      expect(adapter.capabilities).toEqual({
        draftReleases: true,
        releaseAssets: true,
        releaseDiscussions: false,
        linkedIssues: false,
        issues: true,
      })
      expect(profile.qualifiedRefMode).toBe(expectedQualifiedRefMode)
      expect(profile.response.pullRequestList.authorParameter).toBe('poster')
      await expect(
        adapter.findChanges({
          repository,
          comparison: { baseRef: 'v1', headRef: 'main' },
          pullRequestFields: {
            body: false,
            url: false,
            baseRefName: false,
            headRefName: false,
          },
          pullRequestLimit: 5,
          historyLimit: 100,
          includeChangedFiles: false,
          includeNewContributors: false,
        }),
      ).resolves.toEqual({
        commits: [],
        pullRequests: [],
        newContributorLogins: new Set(),
      })
    })
  },
)
