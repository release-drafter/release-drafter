import { compareVersions } from 'compare-versions'
import { coerce, normalizeRange, satisfies } from 'verkit'
import { stripBranchRefPrefix, stripTagPrefix } from './adapter-utils.ts'
import { needsPullRequestChangedFiles } from './category-matching.ts'
import type { ForgeAdapter, Logger } from './ports.ts'
import { buildReleasePayloadWithLabels } from './release/build-release-payload.ts'
import type {
  ChangeSet,
  DraftReleaseResult,
  ParsedConfig,
  PreviousReleaseConfig,
  PreviousReleases,
  Release,
  ReleaseInput,
  ReleasePayload,
  ReleasePlan,
  Repository,
} from './types.ts'

const compareReleases = (
  first: Release,
  second: Release,
  tagPrefix?: string,
) => {
  try {
    const semverOrder = compareVersions(
      stripTagPrefix(first.tagName, tagPrefix),
      stripTagPrefix(second.tagName, tagPrefix),
    )
    if (semverOrder !== 0) return semverOrder
  } catch {
    const firstCreatedAt = Date.parse(first.createdAt ?? '')
    const secondCreatedAt = Date.parse(second.createdAt ?? '')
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
  const tagPrefix = config['tag-prefix']

  let draftRelease: Release | undefined
  let lastRelease: Release | undefined

  for (const release of params.releases) {
    if (
      config['filter-by-commitish'] &&
      targetCommitish !== stripBranchRefPrefix(release.targetCommitish ?? '')
    ) {
      continue
    }
    if (tagPrefix && !release.tagName.startsWith(tagPrefix)) {
      continue
    }
    if (shouldFilterByRange) {
      if (!parsedRange) continue
      const coercedVersion = coerce(release.tagName, { loose: true })
      if (!coercedVersion) {
        logger.warning(
          `Failed to coerce semver version for "${release.tagName}" : will be excluded from releases considered for drafting.`,
        )
        continue
      }
      if (!satisfies(coercedVersion, parsedRange, { loose: true })) {
        continue
      }
    }

    if (release.draft) {
      if (
        draftRelease === undefined &&
        (config.prerelease ? release.prerelease : !release.prerelease)
      ) {
        draftRelease = release
      }
    } else if (
      config.prerelease ||
      config['include-pre-releases'] ||
      !release.prerelease
    ) {
      if (
        lastRelease === undefined ||
        compareReleases(lastRelease, release, tagPrefix) <= 0
      ) {
        lastRelease = release
      }
    }
  }

  return {
    draftRelease,
    lastRelease,
  }
}

export const protectReleaseInput = (params: {
  commitish: string
  input: ReleaseInput
  logger: Logger
}) => {
  const { commitish, input, logger } = params
  if (!/^refs\/pull\/\d+\/merge$/.test(commitish)) return input
  if (!input.dryRun) {
    logger.warning(
      `${commitish} points to an ephemeral pull request merge commit; forcing dry-run mode and disabling publish. Set dry-run: true explicitly to suppress this warning.`,
    )
  }
  return { ...input, dryRun: true, publish: false }
}

export const executeReleasePlan = async (params: {
  adapter: Pick<ForgeAdapter, 'createRelease' | 'updateRelease'>
  logger: Logger
  plan: ReleasePlan
  repository: Repository
}): Promise<Release | undefined> => {
  const { adapter, logger, plan, repository } = params
  if (plan.action === 'dry-run') {
    logger.info(
      plan.draftRelease
        ? `[dry-run] Would update existing release (id: ${plan.draftRelease.id}) with payload: ${JSON.stringify(plan.releasePayload, null, 2)}`
        : `[dry-run] Would create a new release with payload: ${JSON.stringify(plan.releasePayload, null, 2)}`,
    )
    return undefined
  }
  if (plan.action === 'update') {
    logger.info('Updating existing release...')
    const release = await adapter.updateRelease({
      repository,
      release: plan.draftRelease,
      payload: plan.releasePayload,
    })
    logger.info('Release updated!')
    return release
  }
  logger.info('Creating new release...')
  const release = await adapter.createRelease({
    repository,
    payload: plan.releasePayload,
  })
  logger.info('Release created!')
  return release
}

export const buildReleasePlan = (params: {
  draftRelease?: Release
  input: Pick<ReleaseInput, 'dryRun'>
  releasePayload: ReleasePayload
}) => {
  const { draftRelease, input, releasePayload } = params
  if (input.dryRun) {
    return { action: 'dry-run' as const, draftRelease, releasePayload }
  }
  return draftRelease
    ? { action: 'update' as const, draftRelease, releasePayload }
    : { action: 'create' as const, releasePayload }
}

export const draftRelease = async (params: {
  adapter: ForgeAdapter
  config: ParsedConfig
  input: ReleaseInput
  logger: Logger
  repository: Repository
}): Promise<DraftReleaseResult> => {
  const { adapter, config, logger, repository } = params
  let input = protectReleaseInput({
    commitish: config.commitish,
    input: params.input,
    logger,
  })
  if (!adapter.capabilities.draftReleases && !input.publish) {
    if (!input.dryRun) {
      logger.info(
        'This forge does not support draft releases. Because publish is false, Release Drafter will calculate the release but will not write it.',
      )
    }
    input = { ...input, dryRun: true }
  }
  const pullRequestTemplate = config['pr-template'] ?? config['change-template']
  const findChangesForBase = (baseRef: string) =>
    adapter.findChanges({
      repository,
      comparison: {
        baseRef,
        headRef: config.commitish,
      },
      pullRequestFields: {
        body:
          pullRequestTemplate.includes('$CHANGE_BODY') ||
          pullRequestTemplate.includes('$PR_BODY'),
        url:
          pullRequestTemplate.includes('$CHANGE_URL') ||
          pullRequestTemplate.includes('$PR_URL') ||
          config['new-contributor-template'].includes('$CHANGE_URL'),
        baseRefName: pullRequestTemplate.includes('$PR_BASE_REF_NAME'),
        headRefName: pullRequestTemplate.includes('$PR_HEAD_REF_NAME'),
      },
      pullRequestLimit: config['pull-request-limit'],
      historyLimit: config['history-limit'],
      includeChangedFiles: needsPullRequestChangedFiles(config.categories),
      includeNewContributors: [
        config.header,
        config.template,
        config.footer,
      ].some((template) => template?.includes('$NEW_CONTRIBUTORS')),
      includeCommits: config['include-commits'],
    })

  let releases: Release[]
  let draftRelease: Release | undefined
  let lastRelease: Release | undefined
  let changeSet: ChangeSet
  let targetCommitish: string | undefined

  if (input.from) {
    ;[releases, changeSet, targetCommitish] = await Promise.all([
      adapter.listReleases({ repository }),
      findChangesForBase(input.from),
      adapter.resolveCommitish({ repository, commitish: config.commitish }),
    ])
    ;({ draftRelease, lastRelease } = selectPreviousReleases({
      config,
      logger,
      releases,
    }))
  } else {
    releases = await adapter.listReleases({ repository })
    ;({ draftRelease, lastRelease } = selectPreviousReleases({
      config,
      logger,
      releases,
    }))
    const comparisonBase =
      input.from ??
      (lastRelease ? `refs/tags/${lastRelease.tagName}` : undefined)
    if (comparisonBase) {
      ;[changeSet, targetCommitish] = await Promise.all([
        findChangesForBase(comparisonBase),
        adapter.resolveCommitish({ repository, commitish: config.commitish }),
      ])
    } else {
      logger.warning(
        'A previous (published) release is required to find changes',
      )
      changeSet = {
        commits: [],
        newContributorLogins: new Set<string>(),
        newCommitContributors: [],
        pullRequests: [],
      }
    }
  }

  const {
    commits,
    newContributorLogins,
    newCommitContributors = [],
    pullRequests,
  } = changeSet
  if (pullRequests.length > 0) {
    logger.info(
      `Found ${pullRequests.length} merged pull requests targeting ${repository.owner}/${repository.name}: ${pullRequests.map(({ number }) => `#${number}`).join(', ')}`,
    )
  }
  if (config['include-commits']) {
    const directCommitCount = commits.filter(
      (commit) => commit.associationStatus === 'unassociated',
    ).length
    if (directCommitCount > 0) {
      logger.info(
        `Found ${directCommitCount} commit${directCommitCount === 1 ? '' : 's'} without pull request associations.`,
      )
    }
  }
  const { releasePayload, labels } = await buildReleasePayloadWithLabels({
    adapter,
    commits,
    config,
    input,
    lastRelease,
    logger,
    newContributorLogins,
    newCommitContributors,
    pullRequests,
    repository,
    targetCommitish,
  })
  const plan = buildReleasePlan({
    draftRelease: adapter.capabilities.draftReleases
      ? draftRelease
      : releases.find(
          (release) => !release.draft && release.tagName === releasePayload.tag,
        ),
    input,
    releasePayload,
  })
  const release = await executeReleasePlan({
    adapter,
    logger,
    plan,
    repository,
  })
  return { plan, release, releasePayload, labels }
}
