import { CommitParser } from 'conventional-commits-parser'
import type { IncrementType } from 'verkit'
import { changeForCategory } from './change.ts'
import { createPathMatcher } from './path-matcher.ts'
import type { Change, ParsedConfig, PullRequest } from './types.ts'

type ReleaseType = Exclude<IncrementType, 'release'>
type ParsedCategory = ParsedConfig['categories'][number]
type ParsedCondition = ParsedCategory['when'][number]
type LabelsMode = ParsedCondition['labels-mode']

export type PullRequestLike = Partial<
  Pick<PullRequest, 'title' | 'labels' | 'changedFiles'>
>
export type ChangelogCategory = Extract<ParsedCategory, { type: 'changelog' }>
export type VersionResolverCategory = Extract<
  ParsedCategory,
  { type: 'version-resolver' }
>

const conventionalParser = new CommitParser({
  headerPattern: /^(\w*)(?:\((.*)\))?!?: (.*)$/,
  breakingHeaderPattern: /^(\w*)(?:\((.*)\))?!: (.*)$/,
})

export const semverIncrementPriority = {
  patch: 1,
  minor: 2,
  major: 3,
} as const
export type SemverIncrement = keyof typeof semverIncrementPriority

export const highestSemverIncrement = (
  increments: readonly SemverIncrement[],
): SemverIncrement | undefined =>
  increments.reduce<SemverIncrement | undefined>(
    (current, increment) =>
      !current ||
      semverIncrementPriority[increment] > semverIncrementPriority[current]
        ? increment
        : current,
    undefined,
  )

const unique = (values: string[]) => [...new Set(values)]

type PartitionedCategories = {
  preIncludes: ParsedCategory[]
  preExcludes: ParsedCategory[]
  changelogCategories: ChangelogCategory[]
  versionResolverCategories: VersionResolverCategory[]
}

const partitionCategories = (
  categories: ParsedConfig['categories'],
): PartitionedCategories => {
  const preIncludes: ParsedCategory[] = []
  const preExcludes: ParsedCategory[] = []
  const changelogCategories: ChangelogCategory[] = []
  const versionResolverCategories: VersionResolverCategory[] = []

  for (const category of categories) {
    if (category.type === 'pre-include') preIncludes.push(category)
    else if (category.type === 'pre-exclude') preExcludes.push(category)
    else if (category.type === 'changelog') changelogCategories.push(category)
    else if (category.type === 'version-resolver')
      versionResolverCategories.push(category)
  }

  return {
    preIncludes,
    preExcludes,
    changelogCategories,
    versionResolverCategories,
  }
}

type PullRequestEvaluationContext = {
  readonly labelSet: ReadonlySet<string>
  getParsedTitle: () => ReturnType<typeof parseConventionalTitle>
  getUniqueChangedFiles: () => string[]
}

const createEvaluationContext = (
  pullRequest: PullRequestLike,
): PullRequestEvaluationContext => {
  let labelSet: Set<string> | undefined
  let parsedTitleLoaded = false
  let parsedTitle: ReturnType<typeof parseConventionalTitle>
  let uniqueChangedFiles: string[] | undefined

  return {
    get labelSet(): ReadonlySet<string> {
      if (labelSet === undefined) {
        labelSet = new Set<string>()
        for (const label of pullRequest.labels ?? []) {
          if (label.length > 0) labelSet.add(label)
        }
      }
      return labelSet
    },
    getParsedTitle: () => {
      if (!parsedTitleLoaded) {
        parsedTitleLoaded = true
        parsedTitle = parseConventionalTitle(pullRequest.title)
      }
      return parsedTitle
    },
    getUniqueChangedFiles: () => {
      if (uniqueChangedFiles === undefined) {
        uniqueChangedFiles = unique(pullRequest.changedFiles ?? [])
      }
      return uniqueChangedFiles
    },
  }
}

const pathMatcherCache = new WeakMap<
  ParsedCondition,
  { paths: readonly string[]; matchers: Array<(path: string) => boolean> }
>()

const getPathMatchers = (
  condition: ParsedCondition,
): Array<(path: string) => boolean> => {
  const cached = pathMatcherCache.get(condition)
  if (
    cached &&
    cached.paths.length === condition.paths.length &&
    cached.paths.every((path, index) => path === condition.paths[index])
  ) {
    return cached.matchers
  }
  const paths = [...condition.paths]
  const matchers = unique(paths).map((path) => createPathMatcher([path]))
  pathMatcherCache.set(condition, { paths, matchers })
  return matchers
}

const matchesValues = (
  context: PullRequestEvaluationContext,
  expectedValues: string[],
  mode: LabelsMode,
) => {
  if (expectedValues.length === 0) return true
  const actual = context.labelSet

  switch (mode) {
    case 'all':
      return expectedValues.every((value) => actual.has(value))
    case 'only': {
      if (actual.size === 0) return false
      const expected = new Set(expectedValues)
      for (const value of actual) {
        if (!expected.has(value)) return false
      }
      return true
    }
    case 'exactly': {
      const expected = new Set(expectedValues)
      if (actual.size !== expected.size) return false
      for (const value of actual) {
        if (!expected.has(value)) return false
      }
      return true
    }
    default:
      return expectedValues.some((value) => actual.has(value))
  }
}

const matchesPullRequestPaths = (
  condition: ParsedCondition,
  context: PullRequestEvaluationContext,
) => {
  if (condition.paths.length === 0) return true
  const changedFiles = context.getUniqueChangedFiles()
  if (changedFiles.length === 0) return false
  const matchers = getPathMatchers(condition)

  switch (condition['paths-mode']) {
    case 'all':
      return matchers.every((matcher) => changedFiles.some(matcher))
    case 'only':
      return changedFiles.every((file) =>
        matchers.some((matcher) => matcher(file)),
      )
    case 'exactly': {
      const matchedMatchers = new Uint8Array(matchers.length)
      let matchedMatcherCount = 0
      for (const file of changedFiles) {
        let fileMatched = false
        for (let index = 0; index < matchers.length; index++) {
          if (fileMatched && matchedMatchers[index]) continue
          if (matchers[index](file)) {
            fileMatched = true
            if (!matchedMatchers[index]) {
              matchedMatchers[index] = 1
              matchedMatcherCount++
            }
          }
        }
        if (!fileMatched) return false
      }
      return matchedMatcherCount === matchers.length
    }
    default:
      return changedFiles.some((file) =>
        matchers.some((matcher) => matcher(file)),
      )
  }
}

export const parseConventionalTitle = (title?: string) => {
  if (!title) return undefined
  const parsed = conventionalParser.parse(title)
  if (typeof parsed.type !== 'string') return undefined
  return {
    type: parsed.type,
    scope: typeof parsed.scope === 'string' ? parsed.scope : undefined,
    breaking: parsed.notes.length > 0,
  }
}

const matchesConventionalTitle = (
  condition: ParsedCondition,
  context: PullRequestEvaluationContext,
) => {
  if (!condition.conventional) return true
  const parsed = context.getParsedTitle()
  if (!parsed) return false
  const { types, scopes, breaking } = condition.conventional
  return (
    (types.length === 0 || types.includes(parsed.type)) &&
    (scopes.length === 0 ||
      (parsed.scope !== undefined && scopes.includes(parsed.scope))) &&
    (breaking === undefined || breaking === parsed.breaking)
  )
}

const matchesCategoryConditionWithContext = (
  condition: ParsedCondition,
  context: PullRequestEvaluationContext,
) =>
  matchesValues(context, condition.labels, condition['labels-mode']) &&
  matchesPullRequestPaths(condition, context) &&
  matchesConventionalTitle(condition, context)

export const matchesCategoryCondition = (
  condition: ParsedCondition,
  pullRequest: PullRequestLike,
) =>
  matchesCategoryConditionWithContext(
    condition,
    createEvaluationContext(pullRequest),
  )

const matchesCategoryWithContext = (
  category: ParsedCategory,
  context: PullRequestEvaluationContext,
) =>
  category.when.length === 0 ||
  category.when.some((condition) =>
    matchesCategoryConditionWithContext(condition, context),
  )

export const matchesCategory = (
  category: ParsedCategory,
  pullRequest: PullRequestLike,
) =>
  category.when.length === 0 ||
  matchesCategoryWithContext(category, createEvaluationContext(pullRequest))

const matchCategoryConditions = (
  category: ParsedCategory,
  context: PullRequestEvaluationContext,
) => {
  if (category.when.length === 0) {
    return { matched: true, matchedConditions: [] as ParsedCondition[] }
  }
  const matchedConditions = category.when.filter((condition) =>
    matchesCategoryConditionWithContext(condition, context),
  )
  return { matched: matchedConditions.length > 0, matchedConditions }
}

const selectCategories = <
  Category extends ChangelogCategory | VersionResolverCategory,
>(
  categories: Category[],
  context: PullRequestEvaluationContext,
) => {
  const matched: Category[] = []
  const matchedConditions: ParsedCondition[] = []
  let fallback: Category | undefined

  for (const category of categories) {
    if (category.when.length === 0) {
      fallback ??= category
      continue
    }
    const result = matchCategoryConditions(category, context)
    if (!result.matched) continue
    matched.push(category)
    matchedConditions.push(...result.matchedConditions)
    if (category.exclusive) break
  }

  return {
    categories: matched.length > 0 ? matched : fallback ? [fallback] : [],
    matchedConditions,
    usedFallback: matched.length === 0 && fallback !== undefined,
  }
}

const evaluateCategoriesWithPartition = (
  pullRequest: PullRequestLike,
  partitioned: PartitionedCategories,
) => {
  const {
    preIncludes,
    preExcludes,
    changelogCategories,
    versionResolverCategories,
  } = partitioned
  const context = createEvaluationContext(pullRequest)

  const matchedConditions: ParsedCondition[] = []
  let matchedPreIncludeCount = 0
  for (const category of preIncludes) {
    const result = matchCategoryConditions(category, context)
    if (result.matched) {
      matchedPreIncludeCount += 1
      matchedConditions.push(...result.matchedConditions)
    }
  }
  const includedByPrecondition =
    preIncludes.length === 0 || matchedPreIncludeCount > 0

  let excluded = false
  if (includedByPrecondition) {
    for (const category of preExcludes) {
      const result = matchCategoryConditions(category, context)
      if (result.matched) {
        excluded = true
        matchedConditions.push(...result.matchedConditions)
      }
    }
  }

  const included = includedByPrecondition && !excluded
  const changelog = included
    ? selectCategories(changelogCategories, context)
    : { categories: [], matchedConditions: [], usedFallback: false }
  const version = included
    ? selectCategories(versionResolverCategories, context)
    : { categories: [], matchedConditions: [], usedFallback: false }

  matchedConditions.push(
    ...changelog.matchedConditions,
    ...version.matchedConditions,
  )

  const increments = [...changelog.categories, ...version.categories]
    .map((category) => category['semver-increment'])
    .filter(
      (increment): increment is SemverIncrement =>
        increment in semverIncrementPriority,
    )
  const highest = highestSemverIncrement(increments)

  const matchedLabelSet = new Set<string>()
  for (const condition of matchedConditions) {
    if (condition.labels.length === 0) continue
    const actualLabels = context.labelSet
    for (const label of condition.labels) {
      if (actualLabels.has(label)) matchedLabelSet.add(label)
    }
  }
  const matchedLabels = [...matchedLabelSet].sort()

  return {
    included,
    excluded,
    matchedLabels,
    changelogCategories: changelog.categories,
    versionResolverCategories: version.categories,
    usedChangelogFallback: changelog.usedFallback,
    usedVersionFallback: version.usedFallback,
    fallbackOnly:
      included &&
      (changelog.categories.length > 0 || version.categories.length > 0) &&
      changelog.categories.every((category) => category.when.length === 0) &&
      version.categories.every((category) => category.when.length === 0),
    versionIncrement: highest as ReleaseType | undefined,
  }
}

/**
 * Evaluates every category concern for one change in one deterministic pass.
 */
export const evaluateCategories = (
  pullRequest: PullRequestLike,
  categories: ParsedConfig['categories'],
) =>
  evaluateCategoriesWithPartition(pullRequest, partitionCategories(categories))

export type CategoryEvaluation = ReturnType<typeof evaluateCategories>

export const evaluateChanges = (
  changes: readonly Change[],
  categories: ParsedConfig['categories'],
): Map<Change, CategoryEvaluation> => {
  const partitioned = partitionCategories(categories)
  return new Map(
    changes.map((change) => [
      change,
      evaluateCategoriesWithPartition(changeForCategory(change), partitioned),
    ]),
  )
}

const isIncludedByPartitionedPreCategories = (
  pullRequest: PullRequestLike,
  partitioned: Pick<PartitionedCategories, 'preIncludes' | 'preExcludes'>,
): boolean => {
  if (
    partitioned.preIncludes.length === 0 &&
    partitioned.preExcludes.length === 0
  ) {
    return true
  }
  const context = createEvaluationContext(pullRequest)
  if (
    partitioned.preIncludes.length > 0 &&
    !partitioned.preIncludes.some((category) =>
      matchesCategoryWithContext(category, context),
    )
  ) {
    return false
  }
  return !partitioned.preExcludes.some((category) =>
    matchesCategoryWithContext(category, context),
  )
}

export const isIncludedByPreCategories = (
  pullRequest: PullRequestLike,
  categories: ParsedConfig['categories'],
): boolean =>
  isIncludedByPartitionedPreCategories(
    pullRequest,
    partitionCategories(categories),
  )

export const filterPullRequestsByPreCategories = <Pr extends PullRequestLike>(
  pullRequests: Pr[],
  categories: ParsedConfig['categories'],
) => {
  const partitioned = partitionCategories(categories)
  return pullRequests.filter((pullRequest) =>
    isIncludedByPartitionedPreCategories(pullRequest, partitioned),
  )
}

export const filterChangesByPreCategories = (
  changes: Change[],
  categories: ParsedConfig['categories'],
) => {
  const partitioned = partitionCategories(categories)
  return changes.filter((change) =>
    isIncludedByPartitionedPreCategories(
      changeForCategory(change),
      partitioned,
    ),
  )
}

export const needsPullRequestChangedFiles = (
  categories: ParsedConfig['categories'],
) =>
  categories.some((category) =>
    category.when.some((condition) => condition.paths.length > 0),
  )

export const getChangelogCategories = (
  categories: ParsedConfig['categories'],
): ChangelogCategory[] =>
  categories.filter(
    (category): category is ChangelogCategory => category.type === 'changelog',
  )

export const getVersionResolverCategories = (
  categories: ParsedConfig['categories'],
): VersionResolverCategory[] =>
  categories.filter(
    (category): category is VersionResolverCategory =>
      category.type === 'version-resolver',
  )
