import {
  type Config,
  ConfigLoadError,
  validateDrafterConfig,
} from '@release-drafter/core'
import type { GitHubOctokit } from '@release-drafter/github-adapter'
import { ConfigError, describeConfigTarget } from './config-error.ts'
import { composeConfigGet, logFetchedConfigs } from './index.ts'

/** Load and validate the standard Release Drafter configuration. */
export const getReleaseDrafterConfig = async (
  configName: string,
  currentContext: {
    repo: { owner: string; repo: string }
    ref?: string | undefined
  },
  auth?: string | GitHubOctokit,
): Promise<Config> => {
  const { config, contexts } = await composeConfigGet(
    configName,
    currentContext,
    auth,
  )
  logFetchedConfigs(contexts)
  try {
    return validateDrafterConfig(config)
  } catch (error) {
    if (error instanceof ConfigLoadError && error.kind === 'schema') {
      throw new ConfigError(
        `Invalid Release Drafter config composed from ${contexts.map(describeConfigTarget).join(', ')}:\n${error.detail ?? error.message}`,
        contexts,
        undefined,
        error.cause !== undefined ? { cause: error.cause } : undefined,
      )
    }
    throw error
  }
}
