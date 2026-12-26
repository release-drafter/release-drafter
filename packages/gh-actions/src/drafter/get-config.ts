import type { Config } from '@release-drafter/core'
import { getReleaseDrafterConfig } from '../common/config/get-release-drafter-config.ts'
import { context } from '../common/context.ts'

export const getConfig = async (
  configName: string,
  token?: string,
): Promise<Config> => {
  return getReleaseDrafterConfig(configName, context, token)
}
