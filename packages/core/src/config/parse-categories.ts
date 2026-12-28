import { createLabelMatcher } from '../label-matcher.ts'
import type { Logger } from '../ports.ts'
import {
  type CategoryConfig,
  type ChangeConditionConfig,
  categorySchemaDefaults,
  changeConditionSchemaDefaults,
  type RawConfig,
  versionResolverDefaults,
} from './config.schema.ts'

type RawCategory = CategoryConfig

const categoryMigrationDocumentationUrl =
  'https://github.com/release-drafter/release-drafter/pull/1558'

const withMigrationDocumentationLink = (message: string) =>
  `${message} Migration documentation: ${categoryMigrationDocumentationUrl}`

const normalizeConventional = (
  conventional: ChangeConditionConfig['conventional'],
  logger: Logger,
) => {
  if (!conventional) {
    return undefined
  }

  if (conventional === true) {
    return { types: [], scopes: [], breaking: undefined }
  }

  const types = [
    ...(conventional.types || []),
    ...(conventional.type ? [conventional.type] : []),
  ]
  const scopes = [
    ...(conventional.scopes || []),
    ...(conventional.scope ? [conventional.scope] : []),
  ]
  const breaking = conventional.breaking

  if (types.length === 0 && scopes.length === 0 && breaking === undefined) {
    logger.warning(
      "Use 'conventional: true' instead of 'conventional: {}' to match any conventional title.",
    )
  }

  return {
    types,
    scopes,
    breaking,
  }
}

/**
 * Parses all categories from the config, normalizing conditions and
 * handling backward compatibility with deprecated fields.
 *
 * This function:
 * - Normalizes a missing `type` to `changelog` to match schema defaults
 * - Normalizes the `when` field to always be an array of conditions
 * - Applies deprecated category-level `label`/`labels` shorthands to every
 *   normalized `when` condition
 * - Warns when deprecated compatibility fields are used
 * - Preserves all other category fields as-is
 *
 * Accepts both fully-typed and partial category objects for flexibility.
 *
 * @param categories - Categories from the raw config
 * @returns Array of fully parsed categories with normalized conditions
 */
export function parseCategories(
  categories: { categories?: RawCategory[] },
  deprecatedConfig: Pick<
    RawConfig,
    | 'exclude-labels'
    | 'include-labels'
    | 'include-paths'
    | 'exclude-paths'
    | 'version-resolver'
  >,
  logger: Logger,
) {
  const _categories = structuredClone(categories.categories ?? [])

  const parsedCategories = _categories.map((cat) => {
    const {
      // Deprecated fields
      labels,
      label,

      when: _when,

      // Potentially removed, depends on type
      'collapse-after': rawCollapseAfter,
      'semver-increment': rawSemverIncrement,
      exclusive: rawExclusive,
      title,

      // Rest
      ..._cat
    } = cat

    const collapseAfter =
      rawCollapseAfter ?? categorySchemaDefaults['collapse-after']
    const semverIncrement =
      rawSemverIncrement ?? categorySchemaDefaults['semver-increment']
    const exclusive = rawExclusive ?? categorySchemaDefaults.exclusive

    const deprecatedLabels = [...(labels || []), ...(label ? [label] : [])]

    if (deprecatedLabels.length > 0) {
      logger.warning(
        withMigrationDocumentationLink(
          `Use of deprecated 'categories[*].label' or 'categories[*].labels' field detected${title ? ` on category "${title}"` : ''}. Please migrate. This field will be removed in a future release. To migrate, move the labels into the category's 'when' condition.`,
        ),
      )
    }

    const whenConditions =
      _when !== undefined
        ? Array.isArray(_when)
          ? _when.length > 0 || deprecatedLabels.length === 0
            ? _when
            : [{}]
          : [_when]
        : deprecatedLabels.length > 0
          ? [{}]
          : []

    const parsedWhenConditions = whenConditions
      .map((condition) => {
        const {
          path,
          label,
          'exclude-label': excludeLabel,
          conventional,
          'change-type': changeType,
          'change-types': rawChangeTypes,
          ..._cond
        } = condition
        const normalizedConventional = normalizeConventional(
          conventional,
          logger,
        )
        const changeTypes = [
          ...new Set([
            ...(rawChangeTypes ?? []),
            ...(changeType ? [changeType] : []),
          ]),
        ]

        // Deprecated category-level labels are shorthand for adding the same
        // label predicate to every `when` branch
        return {
          ..._cond,
          'labels-mode':
            condition['labels-mode'] ??
            changeConditionSchemaDefaults['labels-mode'],
          'exclude-labels-mode':
            condition['exclude-labels-mode'] ??
            changeConditionSchemaDefaults['exclude-labels-mode'],
          'paths-mode':
            condition['paths-mode'] ??
            changeConditionSchemaDefaults['paths-mode'],
          paths: [...(condition.paths || []), ...(path ? [path] : [])],
          labels: [
            ...deprecatedLabels,
            ...(condition.labels || []),
            ...(label ? [label] : []),
          ],
          'exclude-labels': [
            ...(condition['exclude-labels'] || []),
            ...(excludeLabel ? [excludeLabel] : []),
          ],
          ...(changeTypes.length > 0 ? { 'change-types': changeTypes } : {}),
          ...(normalizedConventional
            ? { conventional: normalizedConventional }
            : {}),
        }
      })
      // Filter-out empty conditions
      .filter(
        (condition) =>
          condition.paths.length > 0 ||
          condition.labels.length > 0 ||
          condition['exclude-labels'].length > 0 ||
          !!condition.conventional ||
          (condition['change-types']?.length ?? 0) > 0,
      )

    const categoryType = _cat.type ?? categorySchemaDefaults.type

    switch (categoryType) {
      case 'changelog':
        return {
          type: 'changelog' as const,
          when: parsedWhenConditions,
          'collapse-after': collapseAfter,
          'semver-increment': semverIncrement,
          exclusive,
          title,
        }
      case 'version-resolver':
        if (title) {
          logger.warning(
            `Title "${title}" ignored for category of type "${categoryType}"`,
          )
        }
        if (collapseAfter !== -1) {
          logger.warning(
            `"collapse-after" "${collapseAfter}" ignored for category of type "${categoryType}"`,
          )
        }
        return {
          type: 'version-resolver' as const,
          when: parsedWhenConditions,
          'semver-increment': semverIncrement,
          exclusive,
        }
      case 'pre-exclude':
      case 'pre-include':
        if (title) {
          logger.warning(
            `Title "${title}" ignored for category of type "${categoryType}"`,
          )
        }
        if (collapseAfter !== -1) {
          logger.warning(
            `"collapse-after" "${collapseAfter}" ignored for category of type "${categoryType}"`,
          )
        }
        if (exclusive) {
          throw new Error(
            `"exclusive" can only be set on categories of type "changelog" or "version-resolver"; it cannot be used on category of type "${categoryType}".`,
          )
        }
        if (semverIncrement !== 'patch') {
          logger.warning(
            `"semver-increment" "${semverIncrement}" ignored for category of type "${categoryType}"`,
          )
        }
        return {
          type: categoryType,
          when: parsedWhenConditions,
        }
      default:
        throw new Error(`Unsupported category type: ${String(categoryType)}`)
    }
  })

  // Handle top_level deprecated configs
  const deprecatedPreFilters = [
    {
      type: 'pre-exclude',
      labelsKey: 'exclude-labels',
      pathsKey: 'exclude-paths',
    },
    {
      type: 'pre-include',
      labelsKey: 'include-labels',
      pathsKey: 'include-paths',
    },
  ] as const

  for (const { type, labelsKey, pathsKey } of deprecatedPreFilters) {
    const labels = deprecatedConfig[labelsKey] ?? []
    const paths = deprecatedConfig[pathsKey] ?? []
    if (labels.length === 0 && paths.length === 0) continue

    logger.warning(
      withMigrationDocumentationLink(
        `Use of deprecated '${labelsKey}' or '${pathsKey}' field detected. Please migrate. This field will be removed in a future release. To migrate, add the corresponding labels or paths to a 'type: "${type}"' category.`,
      ),
    )
    if (parsedCategories.some((cat) => cat.type === type)) {
      throw new Error(
        `A '${type}' category already exists. Cannot migrate deprecated ${labelsKey} or ${pathsKey} fields. Please either remove the deprecated fields or remove the existing '${type}' category to resolve this conflict.`,
      )
    }
    parsedCategories.push({
      type,
      when: [
        {
          labels,
          'labels-mode': 'any',
          'exclude-labels': [],
          'exclude-labels-mode': 'any',
          paths,
          'paths-mode': 'any',
        },
      ],
    })
  }
  const versionResolverDefault =
    deprecatedConfig['version-resolver']?.default ??
    versionResolverDefaults.default
  if (versionResolverDefault !== versionResolverDefaults.default) {
    logger.warning(
      withMigrationDocumentationLink(
        `Use of deprecated 'version-resolver.default' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: "${versionResolverDefault}"' to 'type: changelog' category with no 'when' condition (uncategorized changes), or move the default resolver to a new category with type 'version-resolver' and 'semver-increment' set to "${versionResolverDefault}" - also without 'when' conditions.`,
      ),
    )
    if (
      parsedCategories.findIndex(
        (cat) => cat.type === 'version-resolver' && cat.when.length === 0,
      ) !== -1
    ) {
      throw new Error(
        "A 'version-resolver' category with no 'when' condition already exists. Cannot migrate deprecated 'version-resolver.default' field. Please either remove the deprecated field or remove the existing 'version-resolver' category to resolve this conflict.",
      )
    }
    parsedCategories.push({
      type: 'version-resolver',
      'semver-increment': versionResolverDefault,
      when: [],
      exclusive: false,
    })
  }
  for (const increment of ['major', 'minor', 'patch'] as const) {
    const labels =
      deprecatedConfig['version-resolver']?.[increment]?.labels ?? []
    if (labels.length === 0) continue
    logger.warning(
      withMigrationDocumentationLink(
        `Use of deprecated 'version-resolver.${increment}.labels' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: "${increment}"' to a pre-existing 'type: changelog' category, or move the labels from 'version-resolver.${increment}.labels' to a new category with type 'version-resolver' and 'semver-increment' set to '${increment}'.`,
      ),
    )
    parsedCategories.push({
      type: 'version-resolver',
      'semver-increment': increment,
      when: [
        {
          labels,
          'labels-mode': 'any',
          'exclude-labels': [],
          'exclude-labels-mode': 'any',
          paths: [],
          'paths-mode': 'any',
        },
      ],
      exclusive: false,
    })
  }

  for (const category of parsedCategories) {
    for (const condition of category.when) {
      for (const label of condition.labels) {
        createLabelMatcher(label)
      }
      for (const label of condition['exclude-labels']) {
        createLabelMatcher(label)
      }
    }
  }

  return parsedCategories
}
