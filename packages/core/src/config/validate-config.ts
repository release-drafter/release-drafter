import { TraversalError, type } from 'arktype'
import { validateConfigLabelPatterns } from '../label-matcher.ts'
import { applyConfigDefaults, type Config } from './config-defaults.ts'
import { configSchema } from './config.schema.ts'
import { ConfigLoadError } from './parse-config-document.ts'
import { type ConfigTarget, describeTarget } from './parse-config-target.ts'

const REMOVED_CHANGE_TEMPLATE_VARIABLES =
  /\$(?:CATEGORY|TITLE|NUMBERS|NUMBER|AUTHORS|AUTHOR|AUTHOR_URL|BODY|URL|BASE_REF_NAME|HEAD_REF_NAME)\b/g
const REMOVED_NEW_CONTRIBUTOR_VARIABLES = /\$(?:NUMBER|URL)\b/g

type ValidatableCondition = {
  path?: string
  paths?: readonly string[]
  label?: string
  labels?: readonly string[]
  'exclude-label'?: string
  'exclude-labels'?: readonly string[]
  conventional?: unknown
  'change-type'?: string
  'change-types'?: readonly string[]
}

type ValidatableCategory = {
  type?: string
  title?: string
  when?: ValidatableCondition | readonly ValidatableCondition[]
  label?: string
  labels?: readonly string[]
}

const hasConditionPredicate = (condition: ValidatableCondition): boolean =>
  Boolean(condition.path) ||
  (condition.paths?.length ?? 0) > 0 ||
  Boolean(condition.label) ||
  (condition.labels?.length ?? 0) > 0 ||
  Boolean(condition['exclude-label']) ||
  (condition['exclude-labels']?.length ?? 0) > 0 ||
  Boolean(condition.conventional) ||
  Boolean(condition['change-type']) ||
  (condition['change-types']?.length ?? 0) > 0

/**
 * Validates pure config-file invariants shared by schema validation and runtime
 * config merging.
 */
export const collectConfigSemanticErrors = (config: {
  categories?: readonly ValidatableCategory[]
  'change-template'?: string
  'pr-template'?: string
  'commit-template'?: string
  'issue-template'?: string
  'new-contributor-template'?: string
}): string[] => {
  const errors: string[] = []
  const categories = config.categories ?? []
  const changelogCategories = categories.filter(
    (category) => (category.type ?? 'changelog') === 'changelog',
  )
  if (changelogCategories.some((category) => !category.title)) {
    errors.push(
      "Every 'type: \"changelog\"' category must define a non-empty 'title'.",
    )
  }
  const uncategorizedChangelogCount = changelogCategories.filter((category) => {
    const hasDeprecatedLabels =
      Boolean(category.label) || (category.labels?.length ?? 0) > 0
    const conditions =
      category.when === undefined
        ? []
        : Array.isArray(category.when)
          ? category.when
          : [category.when]
    const hasWhen = conditions.some(hasConditionPredicate)
    return !hasWhen && !hasDeprecatedLabels
  }).length
  if (uncategorizedChangelogCount > 1) {
    errors.push(
      "Multiple 'type: \"changelog\"' categories detected with no 'when' condition. Only one such category is supported for uncategorized changes.",
    )
  }
  for (const key of [
    'change-template',
    'pr-template',
    'commit-template',
    'issue-template',
  ] as const) {
    const template = config[key]
    if (!template) continue
    const legacyVariables = [
      ...template.matchAll(REMOVED_CHANGE_TEMPLATE_VARIABLES),
    ].map(([variable]) => variable)
    if (legacyVariables.length > 0) {
      errors.push(
        `'${key}' uses variables removed from change-entry templates: ${[...new Set(legacyVariables)].join(', ')}. Use the namespaced $CHANGE_* variables, plus $PR_* in 'pr-template', $COMMIT_* in 'commit-template', or $ISSUE_* in 'issue-template'.`,
      )
    }
  }
  if (config['new-contributor-template']) {
    const legacyNewContributorVariables = [
      ...config['new-contributor-template'].matchAll(
        REMOVED_NEW_CONTRIBUTOR_VARIABLES,
      ),
    ].map(([variable]) => variable)
    if (legacyNewContributorVariables.length > 0) {
      errors.push(
        `'new-contributor-template' uses removed variables: ${[...new Set(legacyNewContributorVariables)].join(', ')}. Use $CHANGE_REFERENCE or $CHANGE_URL instead.`,
      )
    }
  }
  return errors
}

/**
 * Validates a merged raw Release Drafter configuration against the ArkType
 * schema, label pattern rules, and pure config-file invariants, then applies
 * defaults.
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
  const semanticErrors = [
    ...validateConfigLabelPatterns(parsed),
    ...collectConfigSemanticErrors(parsed),
  ]
  if (semanticErrors.length > 0) {
    const summary = semanticErrors.join('\n')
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
