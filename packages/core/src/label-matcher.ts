import type { RawConfig } from './config/config.schema.ts'
import { formatErrorMessage } from './errors.ts'
import { parseRegexLiteral } from './string-to-regex.ts'

export type LabelMatcher = (label: string) => boolean

/**
 * Compiles a configured label pattern into a stateless predicate.
 *
 * Supported forms:
 *
 * - Regex literal (`/pattern/flags`): compiles with stateful `g` and `y` flags
 *   removed.
 * - Wildcard (`*`): escapes all other regex metacharacters and anchors `^...$`.
 * - Exact string: matches only when `label === pattern`.
 */
export const createLabelMatcher = (pattern: string): LabelMatcher => {
  const literal = parseRegexLiteral(pattern)
  if (literal) {
    const flags = literal.flags.replace(/[gy]/g, '')
    let regex: RegExp
    try {
      regex = new RegExp(literal.source, flags)
    } catch (error) {
      throw new Error(
        `Invalid label regular expression "${pattern}": ${formatErrorMessage(error)}`,
        { cause: error },
      )
    }
    return (label: string) => regex.test(label)
  }

  if (pattern.includes('*')) {
    const source = pattern
      .replace(/\*+/g, '*')
      .split('*')
      .map((segment) => RegExp.escape(segment))
      .join('.*')
    const regex = new RegExp(`^${source}$`, 's')
    return (label: string) => regex.test(label)
  }

  return (label: string) => label === pattern
}

const collectLabelPatternError = (
  errors: string[],
  fieldPath: string,
  pattern: string,
) => {
  try {
    createLabelMatcher(pattern)
  } catch (error) {
    errors.push(`${fieldPath}: ${formatErrorMessage(error)}`)
  }
}

const collectLabelPatternList = (
  errors: string[],
  fieldPath: string,
  patterns: readonly string[] | undefined,
) => {
  patterns?.forEach((pattern, index) => {
    collectLabelPatternError(errors, `${fieldPath}[${index}]`, pattern)
  })
}

/**
 * Validates every label pattern in a raw configuration, returning
 * human-readable errors.
 */
export const validateConfigLabelPatterns = (config: RawConfig): string[] => {
  const errors: string[] = []

  config.categories?.forEach((category, categoryIndex) => {
    const prefix = `categories[${categoryIndex}]`
    if (category.label !== undefined) {
      collectLabelPatternError(errors, `${prefix}.label`, category.label)
    }
    collectLabelPatternList(errors, `${prefix}.labels`, category.labels)

    const when = category.when
    if (!when) return
    const conditions = Array.isArray(when)
      ? when.map((condition, whenIndex) => ({
          condition,
          path: `${prefix}.when[${whenIndex}]`,
        }))
      : [{ condition: when, path: `${prefix}.when` }]

    for (const { condition, path } of conditions) {
      if (condition.label !== undefined) {
        collectLabelPatternError(errors, `${path}.label`, condition.label)
      }
      collectLabelPatternList(errors, `${path}.labels`, condition.labels)
      if (condition['exclude-label'] !== undefined) {
        collectLabelPatternError(
          errors,
          `${path}.exclude-label`,
          condition['exclude-label'],
        )
      }
      collectLabelPatternList(
        errors,
        `${path}.exclude-labels`,
        condition['exclude-labels'],
      )
    }
  })

  collectLabelPatternList(errors, 'exclude-labels', config['exclude-labels'])
  collectLabelPatternList(errors, 'include-labels', config['include-labels'])

  for (const increment of ['major', 'minor', 'patch'] as const) {
    collectLabelPatternList(
      errors,
      `version-resolver.${increment}.labels`,
      config['version-resolver']?.[increment]?.labels,
    )
  }

  return errors
}
