import * as core from '@actions/core'
import {
  type Config,
  ConfigLoadError,
  validateDrafterConfig,
} from '@release-drafter/core'
import { ConfigError, describeConfigTarget } from './config-error.ts'
import { composeConfigGet } from './index.ts'

/** Load and validate the standard Release Drafter configuration. */
export const getReleaseDrafterConfig = async (
  configName: string,
  currentContext: {
    repo: { owner: string; repo: string }
    ref: string
  },
  token?: string,
): Promise<Config> => {
  const { config, contexts } = await composeConfigGet(
    configName,
    currentContext,
    token,
  )
  contexts.forEach(({ filepath, ref, repo, scheme }) => {
    const remotePath = `${repo.owner}/${repo.repo}/${filepath}${ref ? `@${ref}` : ''}`
    const location =
      scheme === 'file'
        ? `locally from "${filepath}"`
        : `from "${remotePath}"${ref ? '' : ' on the default branch'}`
    core.info(`Config fetched ${location}.`)
  })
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
