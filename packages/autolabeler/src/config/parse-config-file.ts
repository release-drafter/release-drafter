import { parseYamlDocument } from '@release-drafter/core'
import {
  applyAutolabelerDefaults,
  type Config,
  configSchema,
} from './config.schema.ts'
import { validateConfig } from './validate-config.ts'

/** Parses and validates an autolabeler YAML document. */
export const parseConfigFile = async (configFile: string): Promise<Config> => {
  const config = applyAutolabelerDefaults(
    configSchema.assert(parseYamlDocument(configFile)),
  )
  validateConfig(config)
  return config
}
