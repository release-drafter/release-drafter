import { readFileSync } from 'node:fs'
import path from 'node:path'
import nock from 'nock'
import { context } from '#gh-actions/common/context.ts'

export type AvailableConfigs =
  | 'config-autolabeler'
  | 'config-autolabeler-fallback-only'
  | 'config-autolabeler-no-match'
  | 'config-autolabeler-sync-files'
  | 'config-autolabeler-sync-labels'
  | 'config-autolabeler-sync-no-match'
  | 'config-autolabeler-sync-disabled'
  | 'config-with-schema-error'
  | 'config'

export const readFixtureConfig = (name: AvailableConfigs): string =>
  readFileSync(
    path.resolve(import.meta.dirname, '../fixtures', 'config', `${name}.yml`),
    'utf-8',
  )

export const nockConfig = (
  name: AvailableConfigs,
  options?: { owner?: string; repo?: string; path?: string },
) => {
  const owner = options?.owner ?? context.repo.owner
  const repo = options?.repo ?? context.repo.repo
  const configPath = options?.path ?? '.github/release-drafter.yml'
  return nock('https://api.github.com')
    .get(`/repos/${owner}/${repo}/contents/${encodeURIComponent(configPath)}`)
    .query(true)
    .reply(200, readFixtureConfig(name), { 'content-type': 'text/plain' })
}
