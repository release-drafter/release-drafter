import { stripTagRefPrefix } from './adapter/refs.ts'
import { needsPullRequestChangedFiles } from './category-matching.ts'
import type { ForgeAdapter, Logger } from './ports.ts'
import { buildReleasePayloadWithMetadata } from './release/build-release-payload.ts'
import { selectPreviousReleases } from './release/select-previous-releases.ts'
import type {
  DraftReleaseResult,
  ParsedConfig,
  Release,
  ReleaseInput,
  ReleasePayload,
  ReleasePlan,
  Repository,
} from './types.ts'

export { selectPreviousReleases } from './release/select-previous-releases.ts'

export const isPullRequestMergeRef = (commitish: string): boolean =>
  /^refs\/pull\/\d+\/merge$/.test(commitish)

export const protectReleaseInput = (params: {
  commitish: string
  input: ReleaseInput
  logger: Logger
}) => {
  const { commitish, input, logger } = params
  if (!isPullRequestMergeRef(commitish)) return input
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

const RELEASE_LIST_LOOKUP_THRESHOLD = 1000

const isNonTagRef = (ref: string) =>
  ref.startsWith('refs/heads/') || ref.startsWith('refs/pull/')

const findPublishedReleaseByRef = (
  releases: readonly Release[],
  ref: string,
): Release | undefined => {
  const normalizedTag = stripTagRefPrefix(ref)
  return releases.find(
    (release) => !release.draft && release.tagName === normalizedTag,
  )
}

const releaseTimestamp = (release: Release | undefined) =>
  release?.publishedAt ?? release?.createdAt

const resolvePublishedReleaseTimestamp = async (params: {
  adapter: Pick<ForgeAdapter, 'getReleaseByTag'>
  repository: Repository
  releases: readonly Release[]
  ref: string
}): Promise<string | undefined> => {
  const existing = findPublishedReleaseByRef(params.releases, params.ref)
  if (existing) return releaseTimestamp(existing)
  if (
    params.releases.length < RELEASE_LIST_LOOKUP_THRESHOLD ||
    !params.adapter.getReleaseByTag ||
    isNonTagRef(params.ref)
  ) {
    return undefined
  }
  const tag = stripTagRefPrefix(params.ref)
  if (!tag) return undefined
  const fetched = await params.adapter.getReleaseByTag({
    repository: params.repository,
    tag,
  })
  return fetched && !fetched.draft ? releaseTimestamp(fetched) : undefined
}

export const draftRelease = async (params: {
  adapter: ForgeAdapter
  config: ParsedConfig
  input: ReleaseInput
  logger: Logger
  repository: Repository
  assets?: ReadonlyMap<string, string>
}): Promise<DraftReleaseResult> => {
  const { adapter, assets, config, logger, repository } = params
  const hasAssets = Boolean(assets && assets.size > 0)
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
  if (
    hasAssets &&
    !input.dryRun &&
    (adapter.capabilities.releaseAssets === false ||
      !adapter.uploadReleaseAssets)
  ) {
    throw new Error(
      'This forge adapter does not support uploading release assets.',
    )
  }
  const includeIssues = Boolean(config['include-issues'])
  if (includeIssues && adapter.capabilities.issues !== true) {
    throw new Error(
      'This forge adapter does not support including closed issues.',
    )
  }
  const publishAfterUpload =
    hasAssets &&
    adapter.capabilities.draftReleases &&
    input.publish &&
    !input.dryRun
  if (publishAfterUpload) {
    logger.info('Drafting release before uploading assets and publishing...')
  }
  const useLinkedIssues = Boolean(
    config['use-linked-issues'] && adapter.capabilities.linkedIssues,
  )
  if (config['use-linked-issues'] && !adapter.capabilities.linkedIssues) {
    logger.warning(
      'This forge adapter does not support linked issues. Falling back to listing pull requests instead.',
    )
  }
  const configuredDiscussionCategoryName =
    config['discussion-category-name']?.trim() || undefined
  const unsupportedDiscussionCategory =
    configuredDiscussionCategoryName !== undefined &&
    adapter.capabilities.releaseDiscussions === false
  if (unsupportedDiscussionCategory) {
    logger.warning(
      `Ignoring 'discussion-category-name' ("${configuredDiscussionCategoryName}") because this forge adapter does not support release discussions.`,
    )
  }
  const effectiveConfig =
    useLinkedIssues === Boolean(config['use-linked-issues']) &&
    !unsupportedDiscussionCategory
      ? config
      : {
          ...config,
          'use-linked-issues': useLinkedIssues,
          ...(unsupportedDiscussionCategory
            ? { 'discussion-category-name': undefined }
            : {}),
        }
  const draftInput = publishAfterUpload ? { ...input, publish: false } : input
  const pullRequestTemplate =
    effectiveConfig['pr-template'] ?? effectiveConfig['change-template']
  const issueTemplate =
    effectiveConfig['issue-template'] ?? effectiveConfig['change-template']
  const findChangesForBase = (
    baseRef: string,
    window?: { since?: string; until?: string },
  ) =>
    adapter.findChanges({
      repository,
      comparison: {
        baseRef,
        headRef: effectiveConfig.commitish,
      },
      pullRequestFields: {
        body:
          pullRequestTemplate.includes('$CHANGE_BODY') ||
          pullRequestTemplate.includes('$PR_BODY'),
        url:
          pullRequestTemplate.includes('$CHANGE_URL') ||
          pullRequestTemplate.includes('$PR_URL') ||
          effectiveConfig['new-contributor-template'].includes('$CHANGE_URL'),
        baseRefName: pullRequestTemplate.includes('$PR_BASE_REF_NAME'),
        headRefName: pullRequestTemplate.includes('$PR_HEAD_REF_NAME'),
      },
      pullRequestLimit: effectiveConfig['pull-request-limit'],
      historyLimit: effectiveConfig['history-limit'],
      includeChangedFiles: needsPullRequestChangedFiles(
        effectiveConfig.categories,
      ),
      includeNewContributors: [
        effectiveConfig.header,
        effectiveConfig.template,
        effectiveConfig.footer,
      ].some((template) => template?.includes('$NEW_CONTRIBUTORS')),
      includeCommits: effectiveConfig['include-commits'],
      includeLinkedIssues: useLinkedIssues,
      ...(includeIssues
        ? {
            includeIssues: true,
            ...(window?.since !== undefined ? { since: window.since } : {}),
            ...(window?.until !== undefined ? { until: window.until } : {}),
          }
        : {}),
      ...(useLinkedIssues || includeIssues
        ? {
            issueFields: {
              body:
                issueTemplate.includes('$CHANGE_BODY') ||
                issueTemplate.includes('$ISSUE_BODY'),
              ...(includeIssues
                ? {
                    url:
                      issueTemplate.includes('$CHANGE_URL') ||
                      issueTemplate.includes('$ISSUE_URL'),
                  }
                : {}),
            },
          }
        : {}),
    })

  let releases: Release[]
  let draftRelease: Release | undefined
  let lastRelease: Release | undefined
  let changeSet: Awaited<ReturnType<ForgeAdapter['findChanges']>>
  let targetCommitish: string | undefined

  if (input.from && !includeIssues) {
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
      input.from ||
      (lastRelease ? `refs/tags/${lastRelease.tagName}` : undefined)
    if (comparisonBase) {
      const resolveTimestamp = (ref: string) =>
        resolvePublishedReleaseTimestamp({
          adapter,
          repository,
          releases,
          ref,
        })
      const window = includeIssues
        ? await (async () => {
            const [since, until] = await Promise.all([
              input.from
                ? resolveTimestamp(input.from)
                : Promise.resolve(releaseTimestamp(lastRelease)),
              resolveTimestamp(config.commitish),
            ])
            return { since, until }
          })()
        : undefined
      ;[changeSet, targetCommitish] = await Promise.all([
        findChangesForBase(comparisonBase, window),
        adapter.resolveCommitish({ repository, commitish: config.commitish }),
      ])
    } else {
      logger.warning(
        'A previous (published) release is required to find changes',
      )
      changeSet = {
        commits: [],
        issues: [],
        newContributorLogins: new Set<string>(),
        newCommitContributors: [],
        pullRequests: [],
      }
    }
  }

  const {
    commits,
    issues = [],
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
  const resolveTargetRelease = (tag: string) =>
    adapter.capabilities.draftReleases
      ? draftRelease
      : releases.find((release) => !release.draft && release.tagName === tag)

  if (includeIssues && issues.length > 0) {
    logger.info(
      `Found ${issues.length} closed issue${issues.length === 1 ? '' : 's'} in ${repository.owner}/${repository.name}: ${issues.map(({ number }) => `#${number}`).join(', ')}`,
    )
  }
  const {
    releasePayload,
    labels,
    pullRequests: includedPullRequests,
  } = await buildReleasePayloadWithMetadata({
    adapter,
    commits,
    config: effectiveConfig,
    input: draftInput,
    issues,
    lastRelease,
    logger,
    newContributorLogins,
    newCommitContributors,
    pullRequests,
    repository,
    resolveExistingBody: (tag) => resolveTargetRelease(tag)?.body,
    targetCommitish,
    suppressDraftDiscussionCategoryNotice: publishAfterUpload,
  })
  const plan = buildReleasePlan({
    draftRelease: resolveTargetRelease(releasePayload.tag),
    input: draftInput,
    releasePayload,
  })
  let release = await executeReleasePlan({
    adapter,
    logger,
    plan,
    repository,
  })
  let finalPlan: ReleasePlan = plan
  let finalReleasePayload = releasePayload
  if (hasAssets && assets) {
    if (!release) {
      logger.info(
        `[dry-run] Would upload release assets: ${[...assets.values()].join(', ')}`,
      )
    } else {
      await adapter.uploadReleaseAssets!({
        assets,
        release,
        repository,
        isNewRelease: plan.action === 'create',
      })
      if (publishAfterUpload) {
        logger.info('Publishing release...')
        const discussionCategoryName =
          effectiveConfig['discussion-category-name']?.trim() || undefined
        if (discussionCategoryName) {
          logger.info(
            `  discussion_category_name:    ${discussionCategoryName}`,
          )
        }
        finalReleasePayload = {
          ...releasePayload,
          draft: false,
          ...(discussionCategoryName ? { discussionCategoryName } : {}),
        }
        finalPlan = {
          ...plan,
          releasePayload: finalReleasePayload,
        }
        release = await adapter.updateRelease({
          repository,
          release,
          payload: finalReleasePayload,
        })
      }
    }
  }
  return {
    plan: finalPlan,
    release,
    releasePayload: finalReleasePayload,
    labels,
    pullRequests: includedPullRequests,
  }
}
