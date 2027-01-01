import {
  configSchema,
  type ParsedConfig,
  parseConfig,
} from '@release-drafter/autolabeler'
import type { GitHubOctokit } from '@release-drafter/github-adapter'
import { composeConfigGet, logFetchedConfigs } from '#/common/config/index.ts'
import { actionLogger } from '#/common/github.ts'

export const getConfig = async (
  configName: string,
  currentContext: {
    repo: { owner: string; repo: string }
    ref?: string | undefined
  },
  auth?: string | GitHubOctokit,
): Promise<ParsedConfig> => {
  const { config, contexts } = await composeConfigGet(
    configName,
    currentContext,
    auth,
  )
  logFetchedConfigs(contexts)
  return parseConfig({
    config: configSchema.assert(config),
    logger: actionLogger,
  })
}
