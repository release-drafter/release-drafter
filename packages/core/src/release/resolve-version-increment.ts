import type { IncrementType } from 'verkit'
import {
  type CategoryEvaluation,
  evaluateCategories,
  getVersionResolverCategories,
  highestSemverIncrement,
  type SemverIncrement,
  semverIncrementPriority,
} from '../category-matching.ts'
import { changeForCategory } from '../change.ts'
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
  const changelogIncrements: SemverIncrement[] = []
  const explicitResolverIncrements: SemverIncrement[] = []

  for (const change of changes) {
    const evaluation =
      evaluations?.get(change) ??
      evaluateCategories(changeForCategory(change), config.categories)
    if (!evaluation.included) continue
    for (const category of evaluation.changelogCategories) {
      if (category['semver-increment'] in semverIncrementPriority) {
        changelogIncrements.push(category['semver-increment'])
      }
    }
    if (!evaluation.usedVersionFallback) {
      for (const category of evaluation.versionResolverCategories) {
        if (category['semver-increment'] in semverIncrementPriority) {
          explicitResolverIncrements.push(category['semver-increment'])
        }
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
        : resolverFallback && resolverFallback in semverIncrementPriority
          ? [resolverFallback]
          : ['patch'],
    ) ?? 'patch'
  const resolved =
    highestSemverIncrement([...changelogIncrements, resolverIncrement]) ??
    'patch'

  logger.debug(`versionKey: ${resolved}`)
  let versionKeyIncrement: ReleaseType = resolved
  if (config.prerelease && config['prerelease-identifier']) {
    versionKeyIncrement = `pre${versionKeyIncrement}` as ReleaseType
  }
  logger.info(`Resolved version increment: ${versionKeyIncrement}`)
  return versionKeyIncrement
}
