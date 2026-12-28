import {
  evaluateCategories,
  type PullRequestLike,
} from './category-matching.ts'
import type { ParsedConfig } from './types.ts'

type Categories = ParsedConfig['categories']

const excludesPullRequests = (condition: Categories[number]['when'][number]) =>
  (condition['change-types']?.length ?? 0) > 0 &&
  !condition['change-types']!.includes('pull-request')

/**
 * Remove path predicates and drop conditions that cannot be validated without
 * changed files (path-only conditions and path-gated conditions that only add
 * excluded labels).
 */
export const projectPullRequestValidationCategories = (
  categories: Categories,
): Categories => {
  const hasNonPullRequestPreInclude = categories.some(
    (category) =>
      category.type === 'pre-include' &&
      category.when.some(excludesPullRequests),
  )
  return categories.flatMap((category) => {
    if (category.when.length === 0) return [category]

    const when = category.when.flatMap((condition) => {
      const hasPullRequestMetadata =
        condition.conventional !== undefined ||
        condition.labels.length > 0 ||
        (condition['exclude-labels'].length > 0 && condition.paths.length === 0)
      const hasChangeTypes = (condition['change-types']?.length ?? 0) > 0
      const isPreIncludeWithTypeFilter =
        category.type === 'pre-include' && hasNonPullRequestPreInclude
      const isTypeOnlyPreCategory =
        (category.type === 'pre-include' || category.type === 'pre-exclude') &&
        hasChangeTypes &&
        condition.paths.length === 0
      if (
        !hasPullRequestMetadata &&
        !isPreIncludeWithTypeFilter &&
        !isTypeOnlyPreCategory
      ) {
        return []
      }
      return [{ ...condition, paths: [] }]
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

/** Evaluate whether a pull request's title or labels select a non-fallback category. */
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
