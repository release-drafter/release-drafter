import { TraversalError, type } from 'arktype'
import { validateConfigLabelPatterns } from '../label-matcher.ts'
import { applyConfigDefaults, type Config } from './config-defaults.ts'
import { configSchema } from './config.schema.ts'
import { ConfigLoadError } from './parse-config-document.ts'
import { type ConfigTarget, describeTarget } from './parse-config-target.ts'

/**
 * Validates a merged raw Release Drafter configuration against the ArkType
 * schema and label pattern rules, then applies defaults.
 */
export const validateDrafterConfig = (
  rawConfig: Record<string, unknown>,
  targets: ConfigTarget[] = [],
): Config => {
  const rootTarget = targets.at(0)
  const location = rootTarget ? ` rooted at ${describeTarget(rootTarget)}` : ''
  const parsed = configSchema(rawConfig)
  if (parsed instanceof type.errors) {
    throw new ConfigLoadError(
      `Invalid merged config${location}:\n${parsed.summary}`,
      'schema',
      targets,
      undefined,
      parsed.summary,
      { cause: new TraversalError(parsed) },
    )
  }
  const labelPatternErrors = validateConfigLabelPatterns(parsed)
  if (labelPatternErrors.length > 0) {
    const summary = labelPatternErrors.join('\n')
    throw new ConfigLoadError(
      `Invalid merged config${location}:\n${summary}`,
      'schema',
      targets,
      undefined,
      summary,
    )
  }
  return applyConfigDefaults(parsed)
}
