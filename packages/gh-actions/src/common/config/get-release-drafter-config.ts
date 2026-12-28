import * as core from '@actions/core'
import {
  applyConfigDefaults,
  type Config,
  configSchema,
  validateConfigLabelPatterns,
} from '@release-drafter/core'
import { TraversalError, type } from 'arktype'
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
  const result = configSchema(config)
  if (result instanceof type.errors) {
    throw new ConfigError(
      `Invalid Release Drafter config composed from ${contexts.map(describeConfigTarget).join(', ')}:\n${result.summary}`,
      contexts,
      undefined,
      { cause: new TraversalError(result) },
    )
  }
  const labelPatternErrors = validateConfigLabelPatterns(result)
  if (labelPatternErrors.length > 0) {
    throw new ConfigError(
      `Invalid Release Drafter config composed from ${contexts.map(describeConfigTarget).join(', ')}:\n${labelPatternErrors.join('\n')}`,
      contexts,
    )
  }
  return applyConfigDefaults(result)
}
