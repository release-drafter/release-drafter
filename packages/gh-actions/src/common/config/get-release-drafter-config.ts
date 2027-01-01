import * as core from '@actions/core'
import {
  type Config,
  ConfigLoadError,
  type ConfigTarget,
  validateDrafterConfig,
} from '@release-drafter/core'
import type { GitHubOctokit } from '@release-drafter/github-adapter'
import { ConfigError, describeConfigTarget } from './config-error.ts'
import { composeConfigGet } from './index.ts'

/** Log each resolved configuration source fetched for an action run. */
export const logFetchedConfigs = (contexts: readonly ConfigTarget[]): void => {
  for (const { path: filepath, ref, repository, scheme } of contexts) {
    const remotePath = `${repository.owner}/${repository.name}/${filepath}${ref ? `@${ref}` : ''}`
    const location =
      scheme === 'file'
        ? `locally from "${filepath}"`
        : `from "${remotePath}"${ref ? '' : ' on the default branch'}`
    core.info(`Config fetched ${location}.`)
  }
}

/** Load and validate the standard Release Drafter configuration. */
export const getReleaseDrafterConfig = async (
  configName: string,
  currentContext: {
    repo: { owner: string; repo: string }
    ref: string
  },
  token?: string,
  octokit?: GitHubOctokit,
): Promise<Config> => {
  const { config, contexts } = await composeConfigGet(
    configName,
    currentContext,
    token,
    octokit,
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
