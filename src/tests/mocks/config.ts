import { readFileSync } from 'node:fs'
import path from 'node:path'
import { load as parseYaml } from 'js-yaml'
import type { composeConfigGet } from '#gh-actions/common/config/index.ts'
import { mocks } from './hoisted.ts'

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

export const mockedConfigModule = async (
  iom: () => Promise<{ composeConfigGet: typeof composeConfigGet }>,
) => {
  const om = await iom()

  const mockedComposeConfigGet: typeof composeConfigGet = async () => {
    const mockedConfig = mocks.config()
    if (mockedConfig) {
      const p = path.resolve(
        import.meta.dirname,
        '../fixtures',
        'config',
        `${mockedConfig}.yml`,
      )
      return {
        config: parseYaml(readFileSync(p, 'utf-8')) as Record<string, unknown>,
        contexts: mocks.getContextsConfigWasFetchedFrom(),
      }
    } else {
      // will throw inside test-suites
      throw new Error(
        "composeConfigGet was called without an associated mocked config. Please use mocks.config.mockReturnValue('config')",
      )
    }
  }

  return {
    ...om,
    composeConfigGet: mockedComposeConfigGet,
  }
}
