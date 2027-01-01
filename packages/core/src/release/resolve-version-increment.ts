import type { IncrementType } from 'verkit'
import {
  type CategoryEvaluation,
  evaluateChanges,
  getVersionResolverCategories,
  highestSemverIncrement,
  type SemverIncrement,
} from '../category-matching.ts'
import type { Logger } from '../ports.ts'
import type { Change, ParsedConfig } from '../types.ts'

type ReleaseType = Exclude<IncrementType, 'release'>

export const resolveVersionKeyIncrement = (params: {
  changes: Change[]
  config: Pick<
    ParsedConfig,
    'categories' | 'prerelease' | 'prerelease-identifier'
  >
  evaluations?: ReadonlyMap<Change, CategoryEvaluation>
  logger: Logger
}): ReleaseType => {
  const { changes, config, evaluations, logger } = params
  const resolvedEvaluations =
    evaluations ?? evaluateChanges(changes, config.categories)
  const changelogIncrements: SemverIncrement[] = []
  const explicitResolverIncrements: SemverIncrement[] = []

  for (const change of changes) {
    const evaluation = resolvedEvaluations.get(change)
    if (!evaluation?.included) continue
    for (const category of evaluation.changelogCategories) {
      changelogIncrements.push(category['semver-increment'])
    }
    if (!evaluation.usedVersionFallback) {
      for (const category of evaluation.versionResolverCategories) {
        explicitResolverIncrements.push(category['semver-increment'])
      }
    }
  }

  // A version-resolver fallback is global: it applies only when no change
  // matched any explicit resolver category. It is not combined with a match.
  const resolverFallback = getVersionResolverCategories(config.categories).find(
    (category) => category.when.length === 0,
  )?.['semver-increment']
  const resolverIncrement =
    highestSemverIncrement(
      explicitResolverIncrements.length > 0
        ? explicitResolverIncrements
        : resolverFallback
          ? [resolverFallback]
          : ['patch'],
    ) ?? 'patch'
  const resolved =
    highestSemverIncrement([...changelogIncrements, resolverIncrement]) ??
    'patch'

  logger.debug(`versionKey: ${resolved}`)
  const versionKeyIncrement: ReleaseType =
    config.prerelease && config['prerelease-identifier']
      ? `pre${resolved}`
      : resolved
  logger.info(`Resolved version increment: ${versionKeyIncrement}`)
  return versionKeyIncrement
}
