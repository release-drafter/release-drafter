import {
  evaluateCategories,
  matchesCategoryCondition,
  type PullRequestLike,
} from './category-matching.ts'
import type { ParsedConfig } from './types.ts'

type Categories = ParsedConfig['categories']
type Category = Categories[number]
type Condition = Category['when'][number]

export type PullRequestValidationConditionDisposition =
  | 'evaluate'
  | 'non-pull-request'
  | 'ignored-path-only'
  | 'ignored-path-gated-exclude'
  | 'ignored-change-type-only'

const excludesPullRequests = (condition: Condition) => {
  const changeTypes = condition['change-types']
  return Boolean(changeTypes?.length && !changeTypes.includes('pull-request'))
}

/**
 * Classifies how one category condition behaves during Check PR validation,
 * where changed files are unavailable.
 */
const classifyPullRequestValidationCondition = (
  categoryType: Category['type'],
  condition: Condition,
): PullRequestValidationConditionDisposition => {
  const excludeLabels = condition['exclude-labels'] ?? []
  const hasPullRequestMetadata =
    condition.conventional !== undefined ||
    condition.labels.length > 0 ||
    (excludeLabels.length > 0 && condition.paths.length === 0)
  const hasChangeTypes = (condition['change-types']?.length ?? 0) > 0

  if (hasPullRequestMetadata) return 'evaluate'
  if (excludesPullRequests(condition)) return 'non-pull-request'
  if (
    (categoryType === 'pre-include' || categoryType === 'pre-exclude') &&
    hasChangeTypes &&
    condition.paths.length === 0
  ) {
    return 'evaluate'
  }
  if (excludeLabels.length > 0 && condition.paths.length > 0) {
    return 'ignored-path-gated-exclude'
  }
  if (hasChangeTypes && condition.paths.length === 0) {
    return 'ignored-change-type-only'
  }
  return 'ignored-path-only'
}

export type PullRequestValidationConditionDiagnosis =
  | {
      disposition: Exclude<
        PullRequestValidationConditionDisposition,
        'evaluate'
      >
    }
  | {
      disposition: 'evaluate'
      changeTypeOnly: true
      changeTypeMatches: boolean
    }
  | {
      disposition: 'evaluate'
      changeTypeOnly: false
      hasChangeTypes: boolean
      changeTypeMatches: boolean
      titleMatches: boolean
      labelsMatch: boolean
    }

/**
 * Evaluates a single category condition for Check PR diagnostics, reporting why
 * a condition was ignored or which predicates matched.
 */
export const diagnosePullRequestValidationCondition = (
  categoryType: Category['type'],
  condition: Condition,
  pullRequest: PullRequestLike,
): PullRequestValidationConditionDiagnosis => {
  const disposition = classifyPullRequestValidationCondition(
    categoryType,
    condition,
  )
  if (disposition !== 'evaluate') return { disposition }

  const changeTypes = condition['change-types']
  const hasChangeTypes = (changeTypes?.length ?? 0) > 0
  const changeTypeMatches =
    !changeTypes?.length || changeTypes.includes('pull-request')
  const excludeLabels = condition['exclude-labels'] ?? []
  if (
    !condition.conventional &&
    condition.labels.length === 0 &&
    excludeLabels.length === 0
  ) {
    return {
      disposition: 'evaluate',
      changeTypeOnly: true,
      changeTypeMatches,
    }
  }

  const { 'change-types': _changeTypes, ...conditionWithoutChangeTypes } =
    condition
  const titleMatches = matchesCategoryCondition(
    {
      ...conditionWithoutChangeTypes,
      paths: [],
      labels: [],
      'exclude-labels': [],
    },
    pullRequest,
  )
  const { conventional: _conventional, ...conditionWithoutConventional } =
    conditionWithoutChangeTypes
  const labelsMatch = matchesCategoryCondition(
    {
      ...conditionWithoutConventional,
      paths: [],
    },
    pullRequest,
  )
  return {
    disposition: 'evaluate',
    changeTypeOnly: false,
    hasChangeTypes,
    changeTypeMatches,
    titleMatches,
    labelsMatch,
  }
}

/**
 * Remove path predicates and drop conditions that cannot be validated without
 * changed files (path-only conditions and path-gated conditions that only add
 * excluded labels).
 */
export const projectPullRequestValidationCategories = (
  categories: Categories,
): Categories => {
  const preIncludeCategories = categories.filter(
    (category) => category.type === 'pre-include',
  )
  const hasUnconditionalPreInclude = preIncludeCategories.some(
    (category) => category.when.length === 0,
  )
  let hasEvaluablePrPreInclude = hasUnconditionalPreInclude
  let hasPathDependentPrPreInclude = false
  if (!hasUnconditionalPreInclude) {
    for (const category of preIncludeCategories) {
      for (const condition of category.when) {
        const disposition = classifyPullRequestValidationCondition(
          category.type,
          condition,
        )
        if (disposition === 'evaluate' && !excludesPullRequests(condition)) {
          hasEvaluablePrPreInclude = true
        } else if (
          disposition === 'ignored-path-only' ||
          disposition === 'ignored-path-gated-exclude'
        ) {
          hasPathDependentPrPreInclude = true
        }
      }
    }
  }
  // When PRs can match pre-include only through path-dependent branches (which
  // Check PR cannot inspect), drop pre-include gates so non-PR pre-includes
  // (such as `change-type: issue`) do not falsely skip all pull requests.
  const dropPathOnlyPreIncludes =
    !hasEvaluablePrPreInclude && hasPathDependentPrPreInclude

  return categories.flatMap((category) => {
    if (category.type === 'pre-include' && dropPathOnlyPreIncludes) {
      return []
    }
    if (category.when.length === 0) return [category]

    const when = category.when.flatMap((condition) => {
      const disposition = classifyPullRequestValidationCondition(
        category.type,
        condition,
      )
      if (disposition === 'evaluate') {
        return [{ ...condition, paths: [] }]
      }
      if (
        category.type === 'pre-include' &&
        disposition === 'non-pull-request'
      ) {
        return [{ ...condition, paths: [] }]
      }
      return []
    })
    return when.length > 0 ? [{ ...category, when }] : []
  })
}

export type PullRequestEvaluation = { labels: string[] } & (
  | { valid: true; skipped: true }
  | {
      valid: boolean
      skipped: false
      selectedCategoryCount: number
    }
)

/**
 * Evaluate whether a pull request's title or labels select a non-fallback
 * category.
 */
export const evaluatePullRequest = (
  pullRequest: PullRequestLike,
  categories: Categories,
): PullRequestEvaluation => {
  const evaluation = evaluateCategories(
    pullRequest,
    projectPullRequestValidationCategories(categories),
  )
  if (!evaluation.included)
    return { valid: true, skipped: true, labels: evaluation.matchedLabels }
  const selectedCount =
    evaluation.changelogCategories.length +
    evaluation.versionResolverCategories.length

  return {
    labels: evaluation.matchedLabels,
    valid: selectedCount > 0 && !evaluation.fallbackOnly,
    skipped: false,
    selectedCategoryCount: selectedCount,
  }
}
