import type { ForgeAdapter, Release, Repository } from '@release-drafter/core'
import { createForgeAdapter } from 'release-drafter'
import { inject } from 'vite-plus/test'
import { defineForgeAdapterConformance } from './contract.ts'
import { forgeApi, type RestForgeFixture } from './gitea-forgejo-container.ts'

type RestForgeExtension = ForgeAdapter & {
  getDefaultBranch(repository: Repository): Promise<string>
  getRepositoryConfig(options: {
    repository: Repository
    path: string
    ref?: string
  }): Promise<string>
}

for (const fixture of Object.values(inject('restForgeFixtures'))) {
  if (!fixture) continue
  const adapter = createForgeAdapter({
    forge: fixture.flavor,
    token: fixture.token,
    serverUrl: fixture.serverUrl,
  }) as RestForgeExtension
  const repoPath = `/repos/${fixture.repository.owner}/${fixture.repository.name}`

  defineForgeAdapterConformance({
    name: `${fixture.flavor} ${fixture.version}`,
    adapter,
    fixture,
    extensions: {
      getDefaultBranch: () => adapter.getDefaultBranch(fixture.repository),
      expectedDefaultBranch: 'main',
      getRepositoryConfig: () =>
        adapter.getRepositoryConfig({
          repository: fixture.repository,
          path: '.github/release-drafter.yml',
          ref: 'main',
        }),
      expectedRepositoryConfig: fixture.config,
      inspectReleaseBody: async (release) =>
        (
          await forgeApi<{ body: string }>(
            fixture,
            `${repoPath}/releases/${release.id}`,
          )
        ).body,
      inspectReleaseAssets: async (release) => {
        const assets = await forgeApi<
          Array<{ name: string; browser_download_url: string }>
        >(fixture, `${repoPath}/releases/${release.id}/assets`)
        return Promise.all(
          assets.map(async (asset) => {
            const parsed = new URL(asset.browser_download_url)
            const downloadUrl = new URL(
              `${parsed.pathname}${parsed.search}`,
              fixture.serverUrl,
            )
            const response = await fetch(downloadUrl, {
              headers: { Authorization: `token ${fixture.token}` },
              signal: AbortSignal.timeout(30_000),
            })
            if (!response.ok) {
              throw new Error(
                `${fixture.flavor} download ${asset.name} failed with ${response.status}`,
              )
            }
            return { name: asset.name, content: await response.text() }
          }),
        )
      },
      deleteRelease: (release: Release) =>
        forgeApi<undefined>(
          fixture as RestForgeFixture,
          `${repoPath}/releases/${release.id}`,
          {
            method: 'DELETE',
          },
        ),
    },
  })
}
