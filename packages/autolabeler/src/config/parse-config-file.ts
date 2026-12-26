import { load as parseYaml } from 'js-yaml'
import { type Config, configSchema } from './config.schema.ts'
import { validateConfig } from './validate-config.ts'

/** Parses and validates an autolabeler YAML document. */
export const parseConfigFile = async (configFile: string): Promise<Config> => {
  const config = configSchema.assert(parseYaml(configFile, { maxAliases: 25 }))
  validateConfig(config)
  return config
}
