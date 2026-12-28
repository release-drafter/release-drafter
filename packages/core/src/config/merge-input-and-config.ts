import { normalizeRange } from 'verkit'
import type { Logger } from '../ports.ts'
import { stringToRegex } from '../string-to-regex.ts'
import type { ParsedConfig } from '../types.ts'
import type { CommonConfig } from './common-config.schema.ts'
import { applyConfigDefaults, type Config } from './config-defaults.ts'
import type { RawConfig } from './config.schema.ts'
import { parseCategories } from './parse-categories.ts'
import { parseGroupChanges } from './parse-group-changes.ts'

type DeprecatedCategoryConfig = Pick<
  Config,
  | 'exclude-labels'
  | 'include-labels'
  | 'include-paths'
  | 'exclude-paths'
  | 'version-resolver'
>
type MutableConfig = Omit<Config, keyof DeprecatedCategoryConfig>
type SharedConfigKey = keyof CommonConfig & keyof MutableConfig
type SharedKeysByValue<Value> = {
  [Key in SharedConfigKey]: Exclude<CommonConfig[Key], undefined> extends Value
    ? Exclude<MutableConfig[Key], undefined> extends Value
      ? Key
      : never
    : never
}[SharedConfigKey]
type SharedStringKey = SharedKeysByValue<string>
type SharedBooleanKey = SharedKeysByValue<boolean>

export const mergeInputAndConfig = (params: {
  config: RawConfig
  input: CommonConfig
  defaultCommitish?: string
  logger: Logger
}): ParsedConfig => {
  const { config: originalConfig, input, defaultCommitish, logger } = params
  const {
    'exclude-labels': excludeLabels,
    'include-labels': includeLabels,
    'include-paths': includePaths,
    'exclude-paths': excludePaths,
    'version-resolver': versionResolver,
    ...config
  } = applyConfigDefaults(originalConfig)
  const deprecatedCategoryConfig: DeprecatedCategoryConfig = {
    'exclude-labels': excludeLabels,
    'include-labels': includeLabels,
    'include-paths': includePaths,
    'exclude-paths': excludePaths,
    'version-resolver': versionResolver,
  }

  applyOverrides(config, input, logger)
  const commitish = config.commitish || defaultCommitish || ''
  const latest = config.latest ?? true
  const prerelease =
    typeof config.prerelease !== 'boolean' ? false : config.prerelease
  const replacers = config.replacers
    .map((replacer) => {
      if (replacer.section !== undefined) return replacer
      try {
        return { ...replacer, search: stringToRegex(replacer.search) }
      } catch {
        logger.warning(`Bad replacer regex: '${replacer.search}'`)
        return false
      }
    })
    .filter((replacer) => !!replacer)
  const categories = parseCategories(config, deprecatedCategoryConfig, logger)
  const groupChanges = parseGroupChanges({
    groupChanges: config['group-changes'],
    logger,
  })
  const parsedConfig = {
    ...config,
    commitish,
    latest,
    prerelease,
    replacers,
    categories,
    'group-changes': groupChanges,
  }

  validateParsedConfig(parsedConfig)
  return parsedConfig
}

const applyOverrides = (
  config: MutableConfig,
  input: CommonConfig,
  logger: Logger,
) => {
  applyStringOverride(config, input, 'commitish', logger)
  applyStringOverride(config, input, 'header', logger)
  applyStringOverride(config, input, 'footer', logger)
  applyStringOverride(config, input, 'prerelease-identifier', logger)
  applyBooleanOverride(config, input, 'prerelease', logger)
  applyBooleanOverride(config, input, 'include-pre-releases', logger)
  // Existing override handling for a mixed-type input (`boolean | 'legacy'`).
  // Generalize if another input needs the same pattern.
  applyLatestOverride(config, input, logger)
  applyDiscussionCategoryNameOverride(config, input, logger)
  applyStringOverride(config, input, 'filter-by-range', logger)
  applyReleaseModeOverrides(config, input, logger)
}

const applyLatestOverride = (
  config: MutableConfig,
  input: CommonConfig,
  logger: Logger,
) => {
  const inputValue = input.latest
  if (inputValue === undefined) return
  const configValue = config.latest
  if (configValue !== undefined && configValue !== inputValue) {
    logger.info(
      `Input's latest "${inputValue}" overrides config's latest "${configValue}"`,
    )
  }
  config.latest = inputValue
}

const applyDiscussionCategoryNameOverride = (
  config: MutableConfig,
  input: CommonConfig,
  logger: Logger,
) => {
  const configValue = config['discussion-category-name']?.trim() || undefined
  const inputValue = input['discussion-category-name']?.trim() || undefined
  const resolved = inputValue ?? configValue
  if (inputValue && configValue && configValue !== inputValue) {
    logger.info(
      `Input's discussion-category-name "${inputValue}" overrides config's discussion-category-name "${configValue}"`,
    )
  }
  if (resolved) {
    config['discussion-category-name'] = resolved
  } else {
    delete config['discussion-category-name']
  }
}

const applyReleaseModeOverrides = (
  config: MutableConfig,
  input: CommonConfig,
  logger: Logger,
) => {
  const hasInputPrerelease = typeof input.prerelease === 'boolean'
  const hasInputPrereleaseIdentifier = !!input['prerelease-identifier']
  if (
    config['prerelease-identifier'] &&
    !config.prerelease &&
    (!hasInputPrerelease || hasInputPrereleaseIdentifier)
  ) {
    logger.warning(
      `You specified a 'prerelease-identifier' (${config['prerelease-identifier']}), but 'prerelease' is set to false. Switching to true.`,
    )
    config.prerelease = true
  }
  if (config.prerelease) {
    if (config.latest === true) {
      logger.warning(
        "'prerelease' and 'latest' cannot be both true. Switch 'latest' to false - release will be a pre-release.",
      )
    } else if (config.latest === 'legacy') {
      logger.warning(
        "'latest' cannot be 'legacy' when 'prerelease' is true. Switch 'latest' to false - release will be a pre-release.",
      )
    }
    config.latest = false
  }
}

const applyBooleanOverride = (
  config: MutableConfig,
  input: CommonConfig,
  key: SharedBooleanKey,
  logger: Logger,
) => {
  const inputValue = input[key]
  if (typeof inputValue !== 'boolean') return
  const configValue = config[key]
  if (typeof configValue === 'boolean' && configValue !== inputValue) {
    logger.info(
      `Input's ${key} "${inputValue}" overrides config's ${key} "${configValue}"`,
    )
  }
  config[key] = inputValue
}

const applyStringOverride = (
  config: MutableConfig,
  input: CommonConfig,
  key: SharedStringKey,
  logger: Logger,
) => {
  const inputValue = input[key]
  if (!inputValue) return
  const configValue = config[key]
  if (configValue && configValue !== inputValue) {
    logger.info(
      `Input's ${key} "${inputValue}" overrides config's ${key} "${configValue}"`,
    )
  }
  config[key] = inputValue
}

const validateParsedConfig = (parsedConfig: {
  commitish: string
  categories: ReturnType<typeof parseCategories>
  'filter-by-range'?: string
  'change-template': string
  'pr-template'?: string
  'commit-template'?: string
  'issue-template'?: string
  'new-contributor-template': string
}) => {
  if (!parsedConfig.commitish) {
    throw new Error(
      "'commitish' is required. Please set 'commitish' to a valid value. (defaults to the current ref, but it seems to be undefined in this context)",
    )
  }
  if (
    parsedConfig.categories.some(
      (category) => category.type === 'changelog' && !category.title,
    )
  ) {
    throw new Error(
      "Every 'type: \"changelog\"' category must define a non-empty 'title'.",
    )
  }
  if (
    parsedConfig.categories.filter(
      (category) => category.type === 'changelog' && category.when.length === 0,
    ).length > 1
  ) {
    throw new Error(
      "Multiple 'type: \"changelog\"' categories detected with no 'when' condition. Only one such category is supported for uncategorized changes.",
    )
  }
  if (
    parsedConfig['filter-by-range'] &&
    !normalizeRange(parsedConfig['filter-by-range'])
  ) {
    throw new Error(
      `'filter-by-range' value "${parsedConfig['filter-by-range']}" could not be parsed as a valid semver range.`,
    )
  }
  for (const key of [
    'change-template',
    'pr-template',
    'commit-template',
    'issue-template',
  ] as const) {
    const template = parsedConfig[key]
    if (!template) continue
    const legacyVariables = [
      ...template.matchAll(
        /\$(?:CATEGORY|TITLE|NUMBERS|NUMBER|AUTHORS|AUTHOR|AUTHOR_URL|BODY|URL|BASE_REF_NAME|HEAD_REF_NAME)\b/g,
      ),
    ].map(([variable]) => variable)
    if (legacyVariables.length > 0) {
      throw new Error(
        `'${key}' uses variables removed from change-entry templates: ${[...new Set(legacyVariables)].join(', ')}. Use the namespaced $CHANGE_* variables, plus $PR_* in 'pr-template', $COMMIT_* in 'commit-template', or $ISSUE_* in 'issue-template'.`,
      )
    }
  }
  const legacyNewContributorVariables = [
    ...parsedConfig['new-contributor-template'].matchAll(/\$(?:NUMBER|URL)\b/g),
  ].map(([variable]) => variable)
  if (legacyNewContributorVariables.length > 0) {
    throw new Error(
      `'new-contributor-template' uses removed variables: ${[...new Set(legacyNewContributorVariables)].join(', ')}. Use $CHANGE_REFERENCE or $CHANGE_URL instead.`,
    )
  }
}
