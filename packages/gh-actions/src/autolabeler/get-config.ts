import {
  configSchema,
  type ParsedConfig,
  parseConfig,
} from '@release-drafter/autolabeler'
import type { GitHubOctokit } from '@release-drafter/github-adapter'
import { logFetchedConfigs } from '../common/config/get-release-drafter-config.ts'
import { composeConfigGet } from '../common/config/index.ts'
import { context } from '../common/context.ts'
import { actionLogger } from '../common/github.ts'

export const getConfig = async (
  configName: string,
  token?: string,
  options?: { ref?: string; octokit?: GitHubOctokit },
): Promise<ParsedConfig> => {
  const currentContext =
    options && 'ref' in options
      ? { repo: context.repo, ref: options.ref }
      : context
  const { config, contexts } = await composeConfigGet(
    configName,
    currentContext,
    token,
    options?.octokit,
  )
  logFetchedConfigs(contexts)
  return parseConfig({
    config: configSchema.assert(config),
    logger: actionLogger,
  })
}
