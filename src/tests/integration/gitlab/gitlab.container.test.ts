import {
  createForgeAdapter,
  type ForgeAdapter,
  type Release,
  type Repository,
} from 'release-drafter'
import { inject } from 'vite-plus/test'
import { defineForgeAdapterConformance } from '../forge-conformance/contract.ts'
import { FORGE_IMAGES } from '../forge-conformance/images.ts'
import type { ProvidedGitLabFixture } from './gitlab-global-setup.ts'

type GitLabExtension = ForgeAdapter & {
  getDefaultBranch(repository: Repository): Promise<string>
  getRepositoryConfig(options: {
    repository: Repository
    path: string
    ref?: string
  }): Promise<string>
}

const fixture = inject('gitlabFixture') as ProvidedGitLabFixture
const gitlabVersion = FORGE_IMAGES.gitlab.match(/:(\d+\.\d+\.\d+)-ce/)?.[1]
const adapter = createForgeAdapter({
  forge: 'gitlab',
  token: fixture.token,
  serverUrl: fixture.serverUrl,
}) as GitLabExtension
const project = encodeURIComponent(
  `${fixture.repository.owner}/${fixture.repository.name}`,
)

const releaseApi = async <T>(release: Release, method = 'GET'): Promise<T> => {
  const response = await fetch(
    `${fixture.serverUrl}/api/v4/projects/${project}/releases/${encodeURIComponent(release.tagName)}`,
    {
      method,
      signal: AbortSignal.timeout(30_000),
      headers: { 'Private-Token': fixture.token, Accept: 'application/json' },
    },
  )
  const text = await response.text()
  if (!response.ok) {
    throw new Error(
      `GitLab ${method} release failed with ${response.status}: ${text}`,
    )
  }
  return (text ? JSON.parse(text) : undefined) as T
}

defineForgeAdapterConformance({
  name: `GitLab CE ${gitlabVersion}`,
  adapter,
  fixture: fixture.conformance,
  extensions: {
    getDefaultBranch: () => adapter.getDefaultBranch(fixture.repository),
    expectedDefaultBranch: 'main',
    getRepositoryConfig: () =>
      adapter.getRepositoryConfig({
        repository: fixture.repository,
        path: fixture.configPath,
        ref: 'main',
      }),
    expectedRepositoryConfig:
      'name-template: "v$RESOLVED_VERSION"\ntemplate: "$CHANGES"\n',
    inspectReleaseBody: async (release) =>
      (await releaseApi<{ description: string }>(release)).description,
    inspectReleaseAssets: async (release) => {
      const linksResponse = await fetch(
        `${fixture.serverUrl}/api/v4/projects/${project}/releases/${encodeURIComponent(release.tagName)}/assets/links`,
        {
          signal: AbortSignal.timeout(30_000),
          headers: {
            'Private-Token': fixture.token,
            Accept: 'application/json',
          },
        },
      )
      if (!linksResponse.ok) {
        throw new Error(
          `GitLab list release links failed with ${linksResponse.status}: ${await linksResponse.text()}`,
        )
      }
      const links = (await linksResponse.json()) as Array<{
        name: string
        url: string
        direct_asset_url?: string
      }>
      const encodedTag = encodeURIComponent(release.tagName)
      for (const link of links) {
        if (!link.direct_asset_url) {
          throw new Error(
            `GitLab release link ${link.name} omitted direct_asset_url`,
          )
        }
        const expectedSuffix = `/-/releases/${encodedTag}/downloads/${link.name}`
        if (!new URL(link.direct_asset_url).pathname.endsWith(expectedSuffix)) {
          throw new Error(
            `GitLab release link ${link.name} had unexpected direct_asset_url ${link.direct_asset_url} (expected suffix ${expectedSuffix})`,
          )
        }
      }

      const packagesResponse = await fetch(
        `${fixture.serverUrl}/api/v4/projects/${project}/packages?package_type=generic&package_name=release-assets&package_version=${encodeURIComponent(release.tagName)}`,
        {
          signal: AbortSignal.timeout(30_000),
          headers: {
            'Private-Token': fixture.token,
            Accept: 'application/json',
          },
        },
      )
      if (!packagesResponse.ok) {
        throw new Error(
          `GitLab list generic packages failed with ${packagesResponse.status}: ${await packagesResponse.text()}`,
        )
      }
      const packages = (await packagesResponse.json()) as Array<{
        id: number
        name: string
        version: string
      }>
      const matchingPackages = packages.filter(
        (pkg) =>
          pkg.name === 'release-assets' && pkg.version === release.tagName,
      )
      if (matchingPackages.length !== 1) {
        throw new Error(
          `Expected 1 GitLab generic package for release-assets@${release.tagName}, found ${matchingPackages.length}`,
        )
      }
      const packageFilesResponse = await fetch(
        `${fixture.serverUrl}/api/v4/projects/${project}/packages/${matchingPackages[0].id}/package_files`,
        {
          signal: AbortSignal.timeout(30_000),
          headers: {
            'Private-Token': fixture.token,
            Accept: 'application/json',
          },
        },
      )
      if (!packageFilesResponse.ok) {
        throw new Error(
          `GitLab list package files failed with ${packageFilesResponse.status}: ${await packageFilesResponse.text()}`,
        )
      }
      const packageFiles = (await packageFilesResponse.json()) as Array<{
        id: number
        file_name: string
      }>
      const countsByFileName = new Map<string, number>()
      for (const file of packageFiles) {
        countsByFileName.set(
          file.file_name,
          (countsByFileName.get(file.file_name) ?? 0) + 1,
        )
      }
      for (const link of links) {
        const count = countsByFileName.get(link.name) ?? 0
        if (count !== 1) {
          throw new Error(
            `Expected exactly 1 GitLab package file for ${link.name}, found ${count}`,
          )
        }
      }
      if (packageFiles.length !== links.length) {
        throw new Error(
          `Expected ${links.length} GitLab package files, found ${packageFiles.length}`,
        )
      }

      return Promise.all(
        links.map(async (link) => {
          const response = await fetch(link.url, {
            signal: AbortSignal.timeout(30_000),
            headers: { 'Private-Token': fixture.token },
          })
          if (!response.ok) {
            throw new Error(
              `GitLab download ${link.name} failed with ${response.status}: ${await response.text()}`,
            )
          }
          return { name: link.name, content: await response.text() }
        }),
      )
    },
    deleteRelease: (release) => releaseApi(release, 'DELETE'),
  },
})
