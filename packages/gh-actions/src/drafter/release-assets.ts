import { glob, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import * as core from '@actions/core'
import type { Release, Repository } from '@release-drafter/core'
import type { GitHubOctokit } from '@release-drafter/github-adapter'

/** Split the multiline `files` input into glob patterns. */
export const parseFilePatterns = (files?: string): string[] =>
  (files ?? '')
    .split(/\r?\n/)
    .map((pattern) => pattern.trim())
    .filter(Boolean)

/**
 * Resolve glob patterns to files, keyed by the asset name they upload as.
 * Directories are skipped. Two different files with the same base name fail,
 * because a release cannot hold two assets with the same name.
 */
export const resolveReleaseAssets = async (
  patterns: string[],
): Promise<Map<string, string>> => {
  const assets = new Map<string, string>()
  for (const pattern of patterns) {
    const matches: string[] = []
    for await (const match of glob(pattern)) {
      if ((await stat(match)).isFile()) matches.push(match)
    }
    if (matches.length === 0) {
      core.warning(`No files matched "${pattern}".`)
      continue
    }
    for (const file of matches.sort()) {
      const name = path.basename(file)
      const existing = assets.get(name)
      if (existing && path.resolve(existing) !== path.resolve(file)) {
        throw new Error(
          `Release assets must have unique names: "${existing}" and "${file}" both upload as "${name}".`,
        )
      }
      assets.set(name, file)
    }
  }
  return assets
}

/**
 * Upload files to a release. An existing asset with the same name is replaced,
 * so later runs can refresh the assets of the same draft release.
 */
export const uploadReleaseAssets = async (params: {
  assets: Map<string, string>
  octokit: GitHubOctokit
  release: Release
  repository: Repository
}): Promise<void> => {
  const { assets, octokit, release, repository } = params
  if (!release.uploadUrl) {
    throw new Error(`Release ${release.id} has no upload URL.`)
  }
  const owner = repository.owner
  const repo = repository.name
  const existingAssets = await octokit.paginate(
    'GET /repos/{owner}/{repo}/releases/{release_id}/assets',
    { owner, repo, release_id: Number(release.id), per_page: 100 },
  )
  for (const [name, file] of assets) {
    // Read first, so an unreadable file never removes the asset it replaces.
    const data = await readFile(file)
    const existing = existingAssets.find((asset) => asset.name === name)
    if (existing) {
      core.info(`Replacing release asset ${name}...`)
      await octokit.request(
        'DELETE /repos/{owner}/{repo}/releases/assets/{asset_id}',
        { owner, repo, asset_id: existing.id },
      )
    }
    core.info(`Uploading ${file} as release asset ${name}...`)
    await octokit.request({
      method: 'POST',
      url: release.uploadUrl,
      name,
      data,
      headers: {
        'content-type': 'application/octet-stream',
        'content-length': data.byteLength,
      },
    })
  }
}
