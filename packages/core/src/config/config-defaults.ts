import type { CommonConfig } from './common-config.schema.ts'
import type {
  CategoryConfig,
  ChangeConditionConfig,
  GroupChangeConfig,
  RawConfig,
  RawConventionalObject,
  ReplacerConfig,
} from './config.schema.ts'

type ConventionalObject = Omit<RawConventionalObject, 'types' | 'scopes'> & {
  types: string[]
  scopes: string[]
}

export const conventionalObjectDefaults = {
  types: [] as string[],
  scopes: [] as string[],
}

type ResolvedChangeCondition = Omit<
  ChangeConditionConfig,
  | 'conventional'
  | 'labels'
  | 'labels-mode'
  | 'exclude-labels'
  | 'exclude-labels-mode'
  | 'paths'
  | 'paths-mode'
> & {
  conventional?: true | ConventionalObject
  labels: string[]
  'labels-mode': 'any' | 'all' | 'only' | 'exactly'
  'exclude-labels': string[]
  'exclude-labels-mode': 'any' | 'all'
  paths: string[]
  'paths-mode': 'any' | 'all' | 'only' | 'exactly'
}

export const changeConditionSchemaDefaults: ResolvedChangeCondition = {
  labels: [],
  'labels-mode': 'any',
  'exclude-labels': [],
  'exclude-labels-mode': 'any',
  paths: [],
  'paths-mode': 'any',
}

type ResolvedCategory = Omit<
  CategoryConfig,
  | 'type'
  | 'exclusive'
  | 'collapse-after'
  | 'semver-increment'
  | 'labels'
  | 'when'
> & {
  type: 'changelog' | 'pre-include' | 'pre-exclude' | 'version-resolver'
  exclusive: boolean
  'collapse-after': number
  'semver-increment': 'major' | 'minor' | 'patch'
  labels: string[]
  when: ResolvedChangeCondition[]
}

export const categorySchemaDefaults: ResolvedCategory = {
  type: 'changelog',
  exclusive: false,
  'collapse-after': -1,
  'semver-increment': 'patch',
  labels: [],
  when: [],
}

type ResolvedVersionResolver = {
  major: { labels: string[] }
  minor: { labels: string[] }
  patch: { labels: string[] }
  default: 'major' | 'minor' | 'patch'
}

export const versionResolverDefaults: ResolvedVersionResolver = {
  major: { labels: [] },
  minor: { labels: [] },
  patch: { labels: [] },
  default: 'patch',
}

export const configSchemaDefaults = {
  'include-commits': false,
  'use-linked-issues': false,
  'include-issues': false,
  'change-template': '* $CHANGE_TITLE ($CHANGE_REFERENCE) $CHANGE_AUTHORS',
  'change-author-template': '$AUTHOR_MENTION',
  'change-authors-exclude-bots': false,
  'change-authors-exclude-merge-commits': false,
  'change-authors-separator': ', ',
  'no-changes-template': '* No changes',
  'version-template': '$MAJOR.$MINOR.$PATCH$PRERELEASE',
  'exclude-labels': [] as string[],
  'include-labels': [] as string[],
  'include-paths': [] as string[],
  'exclude-paths': [] as string[],
  'exclude-contributors': [] as string[],
  'new-contributor-template':
    '* $AUTHOR_MENTION made their first contribution in $CHANGE_REFERENCE',
  'no-new-contributor-template': '* No new contributors',
  'no-contributors-template': 'No contributors',
  'sort-by': 'date' as const,
  'sort-direction': 'descending' as const,
  'filter-by-commitish': false,
  'pull-request-limit': 5,
  'history-limit': 15,
  replacers: [] as ReplacerConfig[],
  'group-changes': [] as GroupChangeConfig[],
  categories: [] as ResolvedCategory[],
  'version-resolver': versionResolverDefaults,
  'category-template': '## $TITLE',
  template: '',
  'preserve-manual-content': false,
}

const applyConditionDefaults = (
  condition: ChangeConditionConfig,
): ResolvedChangeCondition => {
  const { conventional, ...rest } = condition
  return {
    ...rest,
    ...(conventional !== undefined
      ? {
          conventional:
            conventional === true
              ? true
              : {
                  ...conventional,
                  types: [
                    ...(conventional.types ?? conventionalObjectDefaults.types),
                  ],
                  scopes: [
                    ...(conventional.scopes ??
                      conventionalObjectDefaults.scopes),
                  ],
                },
        }
      : {}),
    labels: [...(condition.labels ?? changeConditionSchemaDefaults.labels)],
    'labels-mode':
      condition['labels-mode'] ?? changeConditionSchemaDefaults['labels-mode'],
    'exclude-labels': [
      ...(condition['exclude-labels'] ??
        changeConditionSchemaDefaults['exclude-labels']),
    ],
    'exclude-labels-mode':
      condition['exclude-labels-mode'] ??
      changeConditionSchemaDefaults['exclude-labels-mode'],
    paths: [...(condition.paths ?? changeConditionSchemaDefaults.paths)],
    'paths-mode':
      condition['paths-mode'] ?? changeConditionSchemaDefaults['paths-mode'],
  }
}

const applyCategoryDefaults = (category: CategoryConfig): ResolvedCategory => {
  const rawWhen = category.when
  const when =
    rawWhen === undefined
      ? []
      : (Array.isArray(rawWhen) ? rawWhen : [rawWhen]).map(
          applyConditionDefaults,
        )
  return {
    ...category,
    type: category.type ?? categorySchemaDefaults.type,
    exclusive: category.exclusive ?? categorySchemaDefaults.exclusive,
    'collapse-after':
      category['collapse-after'] ?? categorySchemaDefaults['collapse-after'],
    'semver-increment':
      category['semver-increment'] ??
      categorySchemaDefaults['semver-increment'],
    labels: [...(category.labels ?? categorySchemaDefaults.labels)],
    when,
  }
}

/** Applies default values to a validated Release Drafter configuration. */
export const applyConfigDefaults = (raw: RawConfig) => {
  const versionResolver = raw['version-resolver']
  return {
    ...raw,
    'include-commits':
      raw['include-commits'] ?? configSchemaDefaults['include-commits'],
    'use-linked-issues':
      raw['use-linked-issues'] ?? configSchemaDefaults['use-linked-issues'],
    'include-issues':
      raw['include-issues'] ?? configSchemaDefaults['include-issues'],
    'change-template':
      raw['change-template'] ?? configSchemaDefaults['change-template'],
    'change-author-template':
      raw['change-author-template'] ??
      configSchemaDefaults['change-author-template'],
    'change-authors-exclude-bots':
      raw['change-authors-exclude-bots'] ??
      configSchemaDefaults['change-authors-exclude-bots'],
    'change-authors-exclude-merge-commits':
      raw['change-authors-exclude-merge-commits'] ??
      configSchemaDefaults['change-authors-exclude-merge-commits'],
    'change-authors-separator':
      raw['change-authors-separator'] ??
      configSchemaDefaults['change-authors-separator'],
    'no-changes-template':
      raw['no-changes-template'] ?? configSchemaDefaults['no-changes-template'],
    'version-template':
      raw['version-template'] ?? configSchemaDefaults['version-template'],
    'exclude-labels': [
      ...(raw['exclude-labels'] ?? configSchemaDefaults['exclude-labels']),
    ],
    'include-labels': [
      ...(raw['include-labels'] ?? configSchemaDefaults['include-labels']),
    ],
    'include-paths': [
      ...(raw['include-paths'] ?? configSchemaDefaults['include-paths']),
    ],
    'exclude-paths': [
      ...(raw['exclude-paths'] ?? configSchemaDefaults['exclude-paths']),
    ],
    'exclude-contributors': [
      ...(raw['exclude-contributors'] ??
        configSchemaDefaults['exclude-contributors']),
    ],
    'new-contributor-template':
      raw['new-contributor-template'] ??
      configSchemaDefaults['new-contributor-template'],
    'no-new-contributor-template':
      raw['no-new-contributor-template'] ??
      configSchemaDefaults['no-new-contributor-template'],
    'no-contributors-template':
      raw['no-contributors-template'] ??
      configSchemaDefaults['no-contributors-template'],
    'sort-by': raw['sort-by'] ?? configSchemaDefaults['sort-by'],
    'sort-direction':
      raw['sort-direction'] ?? configSchemaDefaults['sort-direction'],
    'filter-by-commitish':
      raw['filter-by-commitish'] ?? configSchemaDefaults['filter-by-commitish'],
    'pull-request-limit':
      raw['pull-request-limit'] ?? configSchemaDefaults['pull-request-limit'],
    'history-limit':
      raw['history-limit'] ?? configSchemaDefaults['history-limit'],
    replacers: (raw.replacers ?? configSchemaDefaults.replacers).map(
      (replacer) => ({ ...replacer }),
    ),
    'group-changes': (
      raw['group-changes'] ?? configSchemaDefaults['group-changes']
    ).map((group) => ({ ...group })),
    categories: (raw.categories ?? []).map(applyCategoryDefaults),
    'version-resolver': {
      major: {
        labels: [
          ...(versionResolver?.major?.labels ??
            versionResolverDefaults.major.labels),
        ],
      },
      minor: {
        labels: [
          ...(versionResolver?.minor?.labels ??
            versionResolverDefaults.minor.labels),
        ],
      },
      patch: {
        labels: [
          ...(versionResolver?.patch?.labels ??
            versionResolverDefaults.patch.labels),
        ],
      },
      default: versionResolver?.default ?? versionResolverDefaults.default,
    },
    'category-template':
      raw['category-template'] ?? configSchemaDefaults['category-template'],
    template: raw.template ?? configSchemaDefaults.template,
    'preserve-manual-content':
      raw['preserve-manual-content'] ??
      configSchemaDefaults['preserve-manual-content'],
  }
}

/**
 * Full config params (from the config-file)
 *
 * For the config params exclusive to the config-file, see `ExclusiveConfig`
 *
 * For the config params that can be overwritten by the action's input, see `CommonConfig`
 */
export type Config = ReturnType<typeof applyConfigDefaults>

/**
 * Configs exclusive to the config-file
 *
 * For the full config params, see `Config`
 *
 * For the config params that can be overwritten by the action's input, see `CommonConfig`
 */
export type ExclusiveConfig = Omit<Config, keyof CommonConfig>
