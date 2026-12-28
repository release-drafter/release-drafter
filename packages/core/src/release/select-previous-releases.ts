import { compareVersions } from 'compare-versions'
import { coerce, normalizeRange, satisfies } from 'verkit'
import { stripBranchRefPrefix, stripTagPrefix } from '../adapter/refs.ts'
import type { Logger } from '../ports.ts'
import type {
  PreviousReleaseConfig,
  PreviousReleases,
  Release,
} from '../types.ts'

const compareCodeUnitsDesc = (first: string, second: string): number =>
  first === second ? 0 : first > second ? -1 : 1

const compareReleaseIdsDesc = (
  first: Release['id'],
  second: Release['id'],
): number => {
  const firstIsNumber = typeof first === 'number' && Number.isFinite(first)
  const secondIsNumber = typeof second === 'number' && Number.isFinite(second)
  if (firstIsNumber && secondIsNumber) {
    return Number(second) - Number(first)
  }
  if (firstIsNumber !== secondIsNumber) {
    return secondIsNumber ? 1 : -1
  }
  return compareCodeUnitsDesc(String(first), String(second))
}

const sortDraftReleases = (releases: Release[]): Release[] =>
  [...releases].sort((first, second) => {
    const firstCreatedAt = Date.parse(first.createdAt ?? '')
    const secondCreatedAt = Date.parse(second.createdAt ?? '')
    const firstHasCreatedAt = Number.isFinite(firstCreatedAt)
    const secondHasCreatedAt = Number.isFinite(secondCreatedAt)
    if (firstHasCreatedAt !== secondHasCreatedAt) {
      return secondHasCreatedAt ? 1 : -1
    }
    if (firstHasCreatedAt && firstCreatedAt !== secondCreatedAt) {
      return secondCreatedAt - firstCreatedAt
    }

    const idOrder = compareReleaseIdsDesc(first.id, second.id)
    if (idOrder !== 0) return idOrder

    const tagOrder = compareCodeUnitsDesc(first.tagName, second.tagName)
    if (tagOrder !== 0) return tagOrder

    return compareCodeUnitsDesc(first.name ?? '', second.name ?? '')
  })

const sortReleases = (params: { releases: Release[]; tagPrefix?: string }) => {
  return [...params.releases].sort((first, second) => {
    try {
      const semverOrder = compareVersions(
        stripTagPrefix(first.tagName, params.tagPrefix),
        stripTagPrefix(second.tagName, params.tagPrefix),
      )
      if (semverOrder !== 0) return semverOrder
    } catch {
      const firstCreatedAt = new Date(first.createdAt ?? '').getTime()
      const secondCreatedAt = new Date(second.createdAt ?? '').getTime()
      if (
        Number.isFinite(firstCreatedAt) &&
        Number.isFinite(secondCreatedAt) &&
        firstCreatedAt !== secondCreatedAt
      ) {
        return firstCreatedAt - secondCreatedAt
      }
    }

    const tagOrder = first.tagName.localeCompare(second.tagName)
    return tagOrder || String(first.id).localeCompare(String(second.id))
  })
}

export const selectPreviousReleases = (params: {
  config: PreviousReleaseConfig
  logger: Logger
  releases: Release[]
}): PreviousReleases => {
  const { config, logger } = params
  const targetCommitish = stripBranchRefPrefix(config.commitish ?? '')
  const filterByRange = config['filter-by-range']
  const shouldFilterByRange = Boolean(filterByRange) && filterByRange !== '*'
  const parsedRange =
    shouldFilterByRange && filterByRange ? normalizeRange(filterByRange) : null
  const releases = params.releases.filter((release) => {
    if (
      config['filter-by-commitish'] &&
      targetCommitish !== stripBranchRefPrefix(release.targetCommitish ?? '')
    ) {
      return false
    }
    if (
      config['tag-prefix'] &&
      !release.tagName.startsWith(config['tag-prefix'])
    ) {
      return false
    }
    if (shouldFilterByRange) {
      if (!parsedRange) return false
      const coercedVersion = coerce(release.tagName, { loose: true })
      if (!coercedVersion) {
        logger.warning(
          `Failed to coerce semver version for "${release.tagName}" : will be excluded from releases considered for drafting.`,
        )
        return false
      }
      return satisfies(coercedVersion, parsedRange, { loose: true })
    }
    return true
  })
  const draftReleases = releases.filter(
    (release) =>
      release.draft &&
      (config.prerelease ? release.prerelease : !release.prerelease),
  )
  const publishedReleases = releases.filter(
    (release) =>
      !release.draft &&
      (config.prerelease ||
        config['include-pre-releases'] ||
        !release.prerelease),
  )

  let draftRelease: Release | undefined
  if (draftReleases.length > 1) {
    const [selectedDraft, ...duplicateDrafts] = sortDraftReleases(draftReleases)
    draftRelease = selectedDraft
    const duplicateIds = duplicateDrafts
      .map((release) => String(release.id))
      .join(', ')
    logger.warning(
      `Found ${draftReleases.length} matching draft releases. Selecting release id ${selectedDraft.id} and leaving the remaining draft release${duplicateDrafts.length === 1 ? '' : 's'} (${duplicateIds}) untouched. Delete duplicate drafts manually and configure workflow concurrency with cancel-in-progress: false to prevent concurrent runs from creating duplicate drafts.`,
    )
  } else {
    draftRelease = draftReleases[0]
  }

  return {
    draftRelease,
    lastRelease: sortReleases({
      releases: publishedReleases,
      tagPrefix: config['tag-prefix'],
    }).at(-1),
  }
}
