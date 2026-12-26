import { stringToRegex } from '@release-drafter/core'
import type { Logger } from '../util.ts'
import { applyAutolabelerDefaults, type RawConfig } from './config.schema.ts'
import { validateConfig } from './validate-config.ts'

/** Normalizes defaults, label shorthand, and compiles configured regex matchers. */
export const parseConfig = (params: { config: RawConfig; logger: Logger }) => {
  const config = structuredClone(applyAutolabelerDefaults(params.config))
  validateConfig(config)
  const autolabeler = config.autolabeler
    .map((rule) => {
      try {
        return {
          ...rule,
          labels: [
            ...(rule.labels ?? []),
            ...(rule.label !== undefined ? [rule.label] : []),
          ],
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
