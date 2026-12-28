import { CommitParser } from 'conventional-commits-parser'
import type { IncrementType } from 'verkit'
import { changeForCategory } from './change.ts'
import { createPathMatcher } from './path-matcher.ts'
import type { Change, ParsedConfig, PullRequest } from './types.ts'

type ReleaseType = Exclude<IncrementType, 'release'>
type ParsedCategory = ParsedConfig['categories'][number]
type ParsedCondition = ParsedCategory['when'][number]
type LabelsMode = ParsedCondition['labels-mode']
type ExcludeLabelsMode = ParsedCondition['exclude-labels-mode']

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
const getPullRequestLabels = (pullRequest: PullRequestLike) =>
  (pullRequest.labels ?? []).filter((label) => label.length > 0)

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
  actualValues: string[],
  expectedValues: string[],
  mode: LabelsMode,
) => {
  const actual = unique(actualValues)
  const expected = unique(expectedValues)
  if (expected.length === 0) return true

  switch (mode) {
    case 'all':
      return expected.every((value) => actual.includes(value))
    case 'only':
      return (
        actual.length > 0 && actual.every((value) => expected.includes(value))
      )
    case 'exactly':
      return (
        actual.length === expected.length &&
        actual.every((value) => expected.includes(value))
      )
    default:
      return expected.some((value) => actual.includes(value))
  }
}

const matchesExcludedLabels = (
  actualValues: string[],
  excludedValues: string[],
  mode: ExcludeLabelsMode,
) => {
  const excluded = unique(excludedValues)
  if (excluded.length === 0) return true
  const actual = unique(actualValues)

  switch (mode) {
    case 'all':
      return !excluded.every((value) => actual.includes(value))
    default:
      return !excluded.some((value) => actual.includes(value))
  }
}

const matchesPullRequestPaths = (
  condition: ParsedCondition,
  pullRequest: PullRequestLike,
) => {
  if (condition.paths.length === 0) return true
  const changedFiles = unique(pullRequest.changedFiles ?? [])
  if (changedFiles.length === 0) return false
  const matchers = getPathMatchers(condition)

  switch (condition['paths-mode']) {
    case 'all':
      return matchers.every((matcher) => changedFiles.some(matcher))
    case 'only':
      return changedFiles.every((file) =>
        matchers.some((matcher) => matcher(file)),
      )
    case 'exactly':
      return (
        matchers.every((matcher) => changedFiles.some(matcher)) &&
        changedFiles.every((file) => matchers.some((matcher) => matcher(file)))
      )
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

export const matchesCategoryCondition = (
  condition: ParsedCondition,
  pullRequest: PullRequestLike,
) => {
  const pullRequestLabels = getPullRequestLabels(pullRequest)
  return (
    matchesValues(
      pullRequestLabels,
      condition.labels,
      condition['labels-mode'],
    ) &&
    matchesExcludedLabels(
      pullRequestLabels,
      condition['exclude-labels'],
      condition['exclude-labels-mode'],
    ) &&
    matchesPullRequestPaths(condition, pullRequest) &&
    matchesConventionalTitle(condition, pullRequest)
  )
}

export const matchesCategory = (
  category: ParsedCategory,
  pullRequest: PullRequestLike,
) =>
  category.when.length === 0 ||
  category.when.some((condition) =>
    matchesCategoryCondition(condition, pullRequest),
  )

const matchCategoryConditions = (
  category: ParsedCategory,
  pullRequest: PullRequestLike,
) => {
  if (category.when.length === 0) {
    return { matched: true, matchedConditions: [] as ParsedCondition[] }
  }
  const matchedConditions = category.when.filter((condition) =>
    matchesCategoryCondition(condition, pullRequest),
  )
  return { matched: matchedConditions.length > 0, matchedConditions }
}

const selectCategories = <
  Category extends ChangelogCategory | VersionResolverCategory,
>(
  categories: Category[],
  pullRequest: PullRequestLike,
) => {
  const matched: Category[] = []
  const matchedConditions: ParsedCondition[] = []
  let fallback: Category | undefined

  for (const category of categories) {
    if (category.when.length === 0) {
      fallback ??= category
      continue
    }
    const result = matchCategoryConditions(category, pullRequest)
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

/**
 * Evaluates every category concern for one change in one deterministic pass.
 */
export const evaluateCategories = (
  pullRequest: PullRequestLike,
  categories: ParsedConfig['categories'],
) => {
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

  const matchedConditions: ParsedCondition[] = []
  let matchedPreIncludeCount = 0
  for (const category of preIncludes) {
    const result = matchCategoryConditions(category, pullRequest)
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
      const result = matchCategoryConditions(category, pullRequest)
      if (result.matched) {
        excluded = true
        matchedConditions.push(...result.matchedConditions)
      }
    }
  }

  const included = includedByPrecondition && !excluded
  const changelog = included
    ? selectCategories(changelogCategories, pullRequest)
    : { categories: [], matchedConditions: [], usedFallback: false }
  const version = included
    ? selectCategories(versionResolverCategories, pullRequest)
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

  const actualLabels = new Set(getPullRequestLabels(pullRequest))
  const matchedLabels = unique(
    matchedConditions.flatMap((condition) =>
      condition.labels.filter((label) => actualLabels.has(label)),
    ),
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

export type CategoryEvaluation = ReturnType<typeof evaluateCategories>

export const evaluateChanges = (
  changes: readonly Change[],
  categories: ParsedConfig['categories'],
): Map<Change, CategoryEvaluation> =>
  new Map(
    changes.map((change) => [
      change,
      evaluateCategories(changeForCategory(change), categories),
    ]),
  )

export const isIncludedByPreCategories = (
  pullRequest: PullRequestLike,
  categories: ParsedConfig['categories'],
): boolean => {
  let hasPreInclude = false
  let matchedPreInclude = false
  for (const category of categories) {
    if (category.type !== 'pre-include') continue
    hasPreInclude = true
    if (!matchedPreInclude && matchesCategory(category, pullRequest)) {
      matchedPreInclude = true
    }
  }
  if (hasPreInclude && !matchedPreInclude) return false

  for (const category of categories) {
    if (
      category.type === 'pre-exclude' &&
      matchesCategory(category, pullRequest)
    ) {
      return false
    }
  }
  return true
}

export const filterPullRequestsByPreCategories = <Pr extends PullRequestLike>(
  pullRequests: Pr[],
  categories: ParsedConfig['categories'],
) =>
  pullRequests.filter((pullRequest) =>
    isIncludedByPreCategories(pullRequest, categories),
  )

export const filterChangesByPreCategories = (
  changes: Change[],
  categories: ParsedConfig['categories'],
) =>
  changes.filter((change) =>
    isIncludedByPreCategories(changeForCategory(change), categories),
  )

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
