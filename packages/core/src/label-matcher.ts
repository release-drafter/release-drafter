import { formatErrorMessage } from './adapter-utils.ts'
import type { RawConfig } from './config/config.schema.ts'
import { parseRegexLiteral } from './string-to-regex.ts'

export type LabelMatcher = (label: string) => boolean

/**
 * Compiles a configured label pattern into a stateless predicate.
 *
 * Supported forms:
 * - Regex literal (`/pattern/flags`): compiles with stateful `g` and `y` flags removed.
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

/** Validates every label pattern in a raw configuration, returning human-readable errors. */
export const validateConfigLabelPatterns = (config: RawConfig): string[] => {
  const errors: string[] = []

  config.categories?.forEach((category, categoryIndex) => {
    const prefix = `categories[${categoryIndex}]`
    if (category.label !== undefined) {
      collectLabelPatternError(errors, `${prefix}.label`, category.label)
    }
    category.labels?.forEach((label, labelIndex) => {
      collectLabelPatternError(errors, `${prefix}.labels[${labelIndex}]`, label)
    })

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
      condition.labels?.forEach((label, labelIndex) => {
        collectLabelPatternError(errors, `${path}.labels[${labelIndex}]`, label)
      })
      if (condition['exclude-label'] !== undefined) {
        collectLabelPatternError(
          errors,
          `${path}.exclude-label`,
          condition['exclude-label'],
        )
      }
      condition['exclude-labels']?.forEach((label, labelIndex) => {
        collectLabelPatternError(
          errors,
          `${path}.exclude-labels[${labelIndex}]`,
          label,
        )
      })
    }
  })

  config['exclude-labels']?.forEach((label, index) => {
    collectLabelPatternError(errors, `exclude-labels[${index}]`, label)
  })
  config['include-labels']?.forEach((label, index) => {
    collectLabelPatternError(errors, `include-labels[${index}]`, label)
  })

  for (const increment of ['major', 'minor', 'patch'] as const) {
    config['version-resolver']?.[increment]?.labels.forEach((label, index) => {
      collectLabelPatternError(
        errors,
        `version-resolver.${increment}.labels[${index}]`,
        label,
      )
    })
  }

  return errors
}
