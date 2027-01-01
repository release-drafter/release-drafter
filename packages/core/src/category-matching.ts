import { CommitParser } from 'conventional-commits-parser'
import type { IncrementType } from 'verkit'
import { changeForCategory } from './change.ts'
import { createLabelMatcher, type LabelMatcher } from './label-matcher.ts'
import { createPathMatcher } from './path-matcher.ts'
import type { Change, ParsedConfig, PullRequest } from './types.ts'

type ReleaseType = Exclude<IncrementType, 'release'>
type ParsedCategory = ParsedConfig['categories'][number]
type ParsedCondition = ParsedCategory['when'][number]

export type PullRequestLike = Partial<
  Pick<PullRequest, 'title' | 'labels' | 'changedFiles'>
> & {
  changeType?: Change['type']
}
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
const getPullRequestLabels = (pullRequest: PullRequestLike) =>
  (pullRequest.labels ?? []).filter((label) => label.length > 0)

type Matcher = (value: string) => boolean
type CompiledConditionMatchers = {
  labels: LabelMatcher[]
  excludeLabels: LabelMatcher[]
  paths: Matcher[]
}

const compilePathMatcher = (path: string) => createPathMatcher([path])

const compileConditionMatchers = (
  condition: ParsedCondition,
): CompiledConditionMatchers => ({
  labels: unique(condition.labels).map(createLabelMatcher),
  excludeLabels: unique(condition['exclude-labels'] ?? []).map(
    createLabelMatcher,
  ),
  paths: unique(condition.paths).map(compilePathMatcher),
})

const getConditionMatchers = (
  condition: ParsedCondition,
  cache?: ReadonlyMap<ParsedCondition, CompiledConditionMatchers>,
): CompiledConditionMatchers =>
  cache?.get(condition) ?? compileConditionMatchers(condition)

const matchesMode = (
  values: readonly string[],
  matchers: readonly Matcher[],
  mode: 'any' | 'all' | 'only' | 'exactly',
) => {
  switch (mode) {
    case 'all':
      return matchers.every((matcher) => values.some(matcher))
    case 'only':
      return values.every((value) => matchers.some((matcher) => matcher(value)))
    case 'exactly':
      return (
        matchers.every((matcher) => values.some(matcher)) &&
        values.every((value) => matchers.some((matcher) => matcher(value)))
      )
    default:
      return values.some((value) => matchers.some((matcher) => matcher(value)))
  }
}

const matchesPullRequestLabels = (
  condition: ParsedCondition,
  actualLabels: readonly string[],
  matchers: CompiledConditionMatchers,
) => {
  if (condition.labels.length === 0) return true
  if (actualLabels.length === 0) return false
  return matchesMode(actualLabels, matchers.labels, condition['labels-mode'])
}

const matchesExcludedLabels = (
  condition: ParsedCondition,
  actualLabels: readonly string[],
  matchers: CompiledConditionMatchers,
) => {
  const excludedLabels = condition['exclude-labels'] ?? []
  if (excludedLabels.length === 0 || actualLabels.length === 0) return true
  return !matchesMode(
    actualLabels,
    matchers.excludeLabels,
    condition['exclude-labels-mode'] ?? 'any',
  )
}

const matchesPullRequestPaths = (
  condition: ParsedCondition,
  pullRequest: PullRequestLike,
  matchers: CompiledConditionMatchers,
) => {
  if (condition.paths.length === 0) return true
  const changedFiles = unique(pullRequest.changedFiles ?? [])
  if (changedFiles.length === 0) return false
  return matchesMode(changedFiles, matchers.paths, condition['paths-mode'])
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
  pullRequest: PullRequestLike,
) => {
  if (!condition.conventional) return true
  const parsed = parseConventionalTitle(pullRequest.title)
  if (!parsed) return false
  const { types, scopes, breaking } = condition.conventional
  return (
    (types.length === 0 || types.includes(parsed.type)) &&
    (scopes.length === 0 ||
      (parsed.scope !== undefined && scopes.includes(parsed.scope))) &&
    (breaking === undefined || breaking === parsed.breaking)
  )
}

const matchesChangeType = (
  condition: ParsedCondition,
  pullRequest: PullRequestLike,
) => {
  const expectedTypes = condition['change-types']
  if (!expectedTypes || expectedTypes.length === 0) return true
  const actualType = pullRequest.changeType ?? 'pull-request'
  return expectedTypes.includes(actualType)
}

const matchesConditionWithMatchers = (
  condition: ParsedCondition,
  pullRequest: PullRequestLike,
  cache?: ReadonlyMap<ParsedCondition, CompiledConditionMatchers>,
) => {
  const actualLabels = unique(getPullRequestLabels(pullRequest))
  const matchers = getConditionMatchers(condition, cache)
  return (
    matchesChangeType(condition, pullRequest) &&
    matchesPullRequestLabels(condition, actualLabels, matchers) &&
    matchesExcludedLabels(condition, actualLabels, matchers) &&
    matchesPullRequestPaths(condition, pullRequest, matchers) &&
    matchesConventionalTitle(condition, pullRequest)
  )
}

export const matchesCategoryCondition = (
  condition: ParsedCondition,
  pullRequest: PullRequestLike,
) => matchesConditionWithMatchers(condition, pullRequest)

const matchCategoryConditions = (
  category: ParsedCategory,
  pullRequest: PullRequestLike,
  cache: ReadonlyMap<ParsedCondition, CompiledConditionMatchers>,
) => {
  if (category.when.length === 0) {
    return { matched: true, matchedConditions: [] as ParsedCondition[] }
  }
  const matchedConditions = category.when.filter((condition) =>
    matchesConditionWithMatchers(condition, pullRequest, cache),
  )
  return { matched: matchedConditions.length > 0, matchedConditions }
}

const selectCategories = <
  Category extends ChangelogCategory | VersionResolverCategory,
>(
  categories: Category[],
  pullRequest: PullRequestLike,
  cache: ReadonlyMap<ParsedCondition, CompiledConditionMatchers>,
) => {
  const matched: Category[] = []
  const matchedConditions: ParsedCondition[] = []
  let fallback: Category | undefined

  for (const category of categories) {
    if (category.when.length === 0) {
      fallback ??= category
      continue
    }
    const result = matchCategoryConditions(category, pullRequest, cache)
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

type PartitionedCategories = {
  preIncludes: ParsedCategory[]
  preExcludes: ParsedCategory[]
  changelogCategories: ChangelogCategory[]
  versionResolverCategories: VersionResolverCategory[]
  compiledMatchers: Map<ParsedCondition, CompiledConditionMatchers>
}

const partitionCategories = (
  categories: ParsedConfig['categories'],
): PartitionedCategories => {
  const preIncludes: ParsedCategory[] = []
  const preExcludes: ParsedCategory[] = []
  const changelogCategories: ChangelogCategory[] = []
  const versionResolverCategories: VersionResolverCategory[] = []
  const compiledMatchers = new Map<ParsedCondition, CompiledConditionMatchers>()

  for (const category of categories) {
    for (const condition of category.when) {
      if (!compiledMatchers.has(condition)) {
        compiledMatchers.set(condition, compileConditionMatchers(condition))
      }
    }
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
    compiledMatchers,
  }
}

const evaluatePreCategories = (
  pullRequest: PullRequestLike,
  preIncludes: readonly ParsedCategory[],
  preExcludes: readonly ParsedCategory[],
  cache: ReadonlyMap<ParsedCondition, CompiledConditionMatchers>,
) => {
  const matchedConditions: ParsedCondition[] = []
  let matchedPreIncludeCount = 0
  for (const category of preIncludes) {
    const result = matchCategoryConditions(category, pullRequest, cache)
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
      const result = matchCategoryConditions(category, pullRequest, cache)
      if (result.matched) {
        excluded = true
        matchedConditions.push(...result.matchedConditions)
      }
    }
  }

  return {
    included: includedByPrecondition && !excluded,
    excluded,
    matchedConditions,
  }
}

const evaluatePartitionedCategories = (
  pullRequest: PullRequestLike,
  partitioned: PartitionedCategories,
) => {
  const {
    preIncludes,
    preExcludes,
    changelogCategories,
    versionResolverCategories,
    compiledMatchers,
  } = partitioned

  const { included, excluded, matchedConditions } = evaluatePreCategories(
    pullRequest,
    preIncludes,
    preExcludes,
    compiledMatchers,
  )
  const changelog = included
    ? selectCategories(changelogCategories, pullRequest, compiledMatchers)
    : { categories: [], matchedConditions: [], usedFallback: false }
  const version = included
    ? selectCategories(versionResolverCategories, pullRequest, compiledMatchers)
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

  const actualLabels = unique(getPullRequestLabels(pullRequest))
  const matchedLabels = unique(
    matchedConditions.flatMap((condition) => {
      if (condition.labels.length === 0) return []
      const matchers = getConditionMatchers(condition, compiledMatchers).labels
      return actualLabels.filter((label) =>
        matchers.some((matcher) => matcher(label)),
      )
    }),
  ).sort()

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
) => evaluatePartitionedCategories(pullRequest, partitionCategories(categories))

export type CategoryEvaluation = ReturnType<typeof evaluateCategories>

export const evaluateChanges = (
  changes: readonly Change[],
  categories: ParsedConfig['categories'],
): Map<Change, CategoryEvaluation> => {
  const partitioned = partitionCategories(categories)
  return new Map(
    changes.map((change) => [
      change,
      evaluatePartitionedCategories(changeForCategory(change), partitioned),
    ]),
  )
}

export const isIncludedByPreCategories = (
  pullRequest: PullRequestLike,
  categories: ParsedConfig['categories'],
): boolean => {
  const { preIncludes, preExcludes, compiledMatchers } =
    partitionCategories(categories)
  return evaluatePreCategories(
    pullRequest,
    preIncludes,
    preExcludes,
    compiledMatchers,
  ).included
}

export const filterChangesByPreCategories = (
  changes: Change[],
  categories: ParsedConfig['categories'],
) => {
  const { preIncludes, preExcludes, compiledMatchers } =
    partitionCategories(categories)
  return changes.filter(
    (change) =>
      evaluatePreCategories(
        changeForCategory(change),
        preIncludes,
        preExcludes,
        compiledMatchers,
      ).included,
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
