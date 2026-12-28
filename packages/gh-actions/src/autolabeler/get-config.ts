import * as core from '@actions/core'
import {
  configSchema,
  type ParsedConfig,
  parseConfig,
} from '@release-drafter/autolabeler'
import { composeConfigGet } from '../common/config/index.ts'
import { context } from '../common/context.ts'
import { actionLogger } from '../common/github.ts'

export const getConfig = async (
  configName: string,
  token?: string,
  options?: { ref?: string },
): Promise<ParsedConfig> => {
  const currentContext =
    options && 'ref' in options
      ? { repo: context.repo, ref: options.ref }
      : context
  const { config, contexts } = await composeConfigGet(
    configName,
    currentContext,
    token,
  )
  if (contexts.length > 1) {
    core.info(`Config was fetched from ${contexts.length} different contexts.`)
  } else if (contexts.length === 1) {
    const source = contexts[0]
    core.info(
      `Config fetched ${source.scheme === 'file' ? 'locally' : `on remote "${source.repo.owner}/${source.repo.repo}${source.ref ? `@${source.ref}` : ''}"${source.ref ? '' : ' on the default branch'}`}.`,
    )
  }
  return parseConfig({
    config: configSchema.assert(config),
    logger: actionLogger,
  })
}
