import {
  type Logger as CoreLogger,
  mergeSingularAndPlural,
  stringToRegex,
} from '@release-drafter/core'
import { applyAutolabelerDefaults, type RawConfig } from './config.schema.ts'
import { validateConfig } from './validate-config.ts'

type AutolabelerLogger = Pick<CoreLogger, 'warning'>

/** Normalizes defaults, label shorthand, and compiles configured regex matchers. */
export const parseConfig = (params: {
  config: RawConfig
  logger: AutolabelerLogger
}) => {
  const config = applyAutolabelerDefaults(params.config)
  validateConfig(config)
  const autolabeler = config.autolabeler
    .map((rule) => {
      try {
        return {
          ...rule,
          labels: mergeSingularAndPlural(rule.labels, rule.label),
          branch: rule.branch.map(stringToRegex),
          title: rule.title.map(stringToRegex),
          body: rule.body.map(stringToRegex),
        }
      } catch {
        params.logger.warning(
          `Bad autolabeler regex: '${rule.branch.join(',')}', '${rule.title.join(',')}' or '${rule.body.join(',')}'`,
        )
        return false
      }
    })
    .filter((rule) => !!rule)
  return { ...config, autolabeler }
}

/** Autolabeler config with branch, title, and body matchers compiled to regexes. */
export type ParsedConfig = ReturnType<typeof parseConfig>
