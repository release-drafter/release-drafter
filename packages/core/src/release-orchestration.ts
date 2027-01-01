import { needsPullRequestChangedFiles } from './category-matching.ts'
import type { ForgeAdapter, Logger } from './ports.ts'
import { stripTagRefPrefix } from './refs.ts'
import { buildReleasePayload } from './release/build-release-payload.ts'
import { hasTemplateVariable } from './release/render-template/render-template.ts'
import { selectPreviousReleases } from './release/select-previous-releases.ts'
import type {
  ChangeSet,
  DraftReleaseResult,
  FindChangesRequest,
  ParsedConfig,
  Release,
  ReleaseInput,
  ReleasePayload,
  ReleasePlan,
  Repository,
} from './types.ts'

export { selectPreviousReleases } from './release/select-previous-releases.ts'

const isPullRequestMergeRef = (commitish: string): boolean =>
  /^refs\/(?:pull|merge-requests)\/\d+\/merge$/.test(commitish)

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
  draftRelease?: Release | undefined
  input: Pick<ReleaseInput, 'dryRun'>
  releasePayload: ReleasePayload
}): ReleasePlan => {
  const { draftRelease, input, releasePayload } = params
  if (input.dryRun) {
    return {
      action: 'dry-run' as const,
      ...(draftRelease !== undefined ? { draftRelease } : {}),
      releasePayload,
    }
  }
  return draftRelease
    ? { action: 'update' as const, draftRelease, releasePayload }
    : { action: 'create' as const, releasePayload }
}

const RELEASE_LIST_LOOKUP_THRESHOLD = 1000

const isNonTagRef = (ref: string) =>
  ref.startsWith('refs/heads/') ||
  ref.startsWith('refs/pull/') ||
  ref.startsWith('refs/merge-requests/')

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

const resolveEffectiveReleaseSettings = (params: {
  adapter: ForgeAdapter
  config: ParsedConfig
  input: ReleaseInput
  hasAssets: boolean
  logger: Logger
}) => {
  const { adapter, config, hasAssets, logger } = params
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
  const activeDiscussionCategoryName = unsupportedDiscussionCategory
    ? undefined
    : configuredDiscussionCategoryName
  let effectiveConfig: ParsedConfig
  if (
    useLinkedIssues === Boolean(config['use-linked-issues']) &&
    activeDiscussionCategoryName === config['discussion-category-name']
  ) {
    effectiveConfig = config
  } else {
    const { 'discussion-category-name': _discussionCategoryName, ...rest } =
      config
    effectiveConfig = {
      ...rest,
      'use-linked-issues': useLinkedIssues,
      ...(activeDiscussionCategoryName !== undefined
        ? { 'discussion-category-name': activeDiscussionCategoryName }
        : {}),
    }
  }

  return {
    input,
    draftInput: publishAfterUpload ? { ...input, publish: false } : input,
    effectiveConfig,
    publishAfterUpload,
    publishDiscussionCategoryName: publishAfterUpload
      ? activeDiscussionCategoryName
      : undefined,
  }
}

const buildFindChangesRequest = (params: {
  repository: Repository
  baseRef: string
  config: ParsedConfig
  window?:
    | { since?: string | undefined; until?: string | undefined }
    | undefined
}): FindChangesRequest => {
  const { repository, baseRef, config, window } = params
  const includeIssues = Boolean(config['include-issues'])
  const useLinkedIssues = Boolean(config['use-linked-issues'])
  const pullRequestTemplate = config['pr-template'] ?? config['change-template']
  const issueTemplate = config['issue-template'] ?? config['change-template']
  return {
    repository,
    comparison: {
      baseRef,
      headRef: config.commitish,
    },
    pullRequestFields: {
      body: hasTemplateVariable(pullRequestTemplate, {
        $CHANGE_BODY: true,
        $PR_BODY: true,
      }),
      url:
        hasTemplateVariable(pullRequestTemplate, {
          $CHANGE_URL: true,
          $PR_URL: true,
        }) ||
        hasTemplateVariable(config['new-contributor-template'], {
          $CHANGE_URL: true,
        }),
      baseRefName: hasTemplateVariable(pullRequestTemplate, {
        $PR_BASE_REF_NAME: true,
      }),
      headRefName: hasTemplateVariable(pullRequestTemplate, {
        $PR_HEAD_REF_NAME: true,
      }),
    },
    pullRequestLimit: config['pull-request-limit'],
    historyLimit: config['history-limit'],
    includeChangedFiles: needsPullRequestChangedFiles(config.categories),
    includeNewContributors: [
      config.header,
      config.template,
      config.footer,
    ].some((template) =>
      template
        ? hasTemplateVariable(template, { $NEW_CONTRIBUTORS: true })
        : false,
    ),
    includeCommits: config['include-commits'],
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
            body: hasTemplateVariable(issueTemplate, {
              $CHANGE_BODY: true,
              $ISSUE_BODY: true,
            }),
            ...(includeIssues
              ? {
                  url: hasTemplateVariable(issueTemplate, {
                    $CHANGE_URL: true,
                    $ISSUE_URL: true,
                  }),
                }
              : {}),
          },
        }
      : {}),
  }
}

const fetchReleaseContext = async (params: {
  adapter: ForgeAdapter
  config: ParsedConfig
  input: ReleaseInput
  logger: Logger
  repository: Repository
}): Promise<{
  releases: Release[]
  draftRelease: Release | undefined
  lastRelease: Release | undefined
  changeSet: ChangeSet
  targetCommitish: string
}> => {
  const { adapter, config, input, logger, repository } = params
  const includeIssues = Boolean(config['include-issues'])
  const findChangesForBase = (
    baseRef: string,
    window?: { since?: string | undefined; until?: string | undefined },
  ) =>
    adapter.findChanges(
      buildFindChangesRequest({
        repository,
        baseRef,
        config,
        window,
      }),
    )

  if (input.from && !includeIssues) {
    const [releases, changeSet, targetCommitish] = await Promise.all([
      adapter.listReleases({ repository }),
      findChangesForBase(input.from),
      adapter.resolveCommitish({ repository, commitish: config.commitish }),
    ])
    const { draftRelease, lastRelease } = selectPreviousReleases({
      config,
      logger,
      releases,
    })
    return { releases, draftRelease, lastRelease, changeSet, targetCommitish }
  }

  const releases = await adapter.listReleases({ repository })
  const { draftRelease, lastRelease } = selectPreviousReleases({
    config,
    logger,
    releases,
  })
  const comparisonBase =
    input.from || (lastRelease ? `refs/tags/${lastRelease.tagName}` : undefined)
  if (!comparisonBase) {
    logger.warning('A previous (published) release is required to find changes')
    const targetCommitish = await adapter.resolveCommitish({
      repository,
      commitish: config.commitish,
    })
    return {
      releases,
      draftRelease,
      lastRelease,
      changeSet: {
        commits: [],
        issues: [],
        newContributorLogins: new Set<string>(),
        newCommitContributors: [],
        pullRequests: [],
      },
      targetCommitish,
    }
  }

  const resolveTimestamp = (ref: string) =>
    resolvePublishedReleaseTimestamp({
      adapter,
      repository,
      releases,
      ref,
    })
  let window:
    | { since?: string | undefined; until?: string | undefined }
    | undefined
  if (includeIssues) {
    const [since, until] = await Promise.all([
      input.from
        ? resolveTimestamp(input.from)
        : Promise.resolve(releaseTimestamp(lastRelease)),
      resolveTimestamp(config.commitish),
    ])
    window = { since, until }
  }
  const [changeSet, targetCommitish] = await Promise.all([
    findChangesForBase(comparisonBase, window),
    adapter.resolveCommitish({ repository, commitish: config.commitish }),
  ])
  return { releases, draftRelease, lastRelease, changeSet, targetCommitish }
}

const logDiscoveredChanges = (params: {
  changeSet: ChangeSet
  config: ParsedConfig
  logger: Logger
  repository: Repository
}) => {
  const { changeSet, config, logger, repository } = params
  const { commits, issues = [], pullRequests } = changeSet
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
  if (config['include-issues'] && issues.length > 0) {
    logger.info(
      `Found ${issues.length} closed issue${issues.length === 1 ? '' : 's'} in ${repository.owner}/${repository.name}: ${issues.map(({ number }) => `#${number}`).join(', ')}`,
    )
  }
}

const uploadAndFinalizeRelease = async (params: {
  adapter: ForgeAdapter
  assets?: ReadonlyMap<string, string> | undefined
  logger: Logger
  plan: ReleasePlan
  publishAfterUpload: boolean
  publishDiscussionCategoryName?: string | undefined
  release: Release | undefined
  repository: Repository
}): Promise<{
  finalPlan: ReleasePlan
  finalReleasePayload: ReleasePayload
  release: Release | undefined
}> => {
  const {
    adapter,
    assets,
    logger,
    plan,
    publishAfterUpload,
    publishDiscussionCategoryName,
    repository,
  } = params
  let { release } = params
  let finalPlan: ReleasePlan = plan
  let finalReleasePayload = plan.releasePayload

  if (!assets || assets.size === 0) {
    return { finalPlan, finalReleasePayload, release }
  }
  if (!release) {
    logger.info(
      `[dry-run] Would upload release assets: ${[...assets.values()].join(', ')}`,
    )
    return { finalPlan, finalReleasePayload, release }
  }

  if (!adapter.uploadReleaseAssets) {
    throw new Error(
      'This forge adapter does not support uploading release assets.',
    )
  }
  await adapter.uploadReleaseAssets({
    assets,
    release,
    repository,
    isNewRelease: plan.action === 'create',
  })
  if (publishAfterUpload) {
    logger.info('Publishing release...')
    if (publishDiscussionCategoryName) {
      logger.info(
        `  discussion_category_name:    ${publishDiscussionCategoryName}`,
      )
    }
    finalReleasePayload = {
      ...plan.releasePayload,
      draft: false,
      ...(publishDiscussionCategoryName
        ? { discussionCategoryName: publishDiscussionCategoryName }
        : {}),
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
  return { finalPlan, finalReleasePayload, release }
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
  const {
    input,
    draftInput,
    effectiveConfig,
    publishAfterUpload,
    publishDiscussionCategoryName,
  } = resolveEffectiveReleaseSettings({
    adapter,
    config,
    input: params.input,
    hasAssets,
    logger,
  })
  const { releases, draftRelease, lastRelease, changeSet, targetCommitish } =
    await fetchReleaseContext({
      adapter,
      config: effectiveConfig,
      input,
      logger,
      repository,
    })
  logDiscoveredChanges({
    changeSet,
    config: effectiveConfig,
    logger,
    repository,
  })

  const resolveTargetRelease = (tag: string) =>
    adapter.capabilities.draftReleases
      ? draftRelease
      : releases.find((release) => !release.draft && release.tagName === tag)

  const {
    commits,
    issues = [],
    newContributorLogins,
    newCommitContributors = [],
    pullRequests,
  } = changeSet
  let draftConfig = effectiveConfig
  if (publishAfterUpload) {
    const { 'discussion-category-name': _discussionCategoryName, ...rest } =
      effectiveConfig
    draftConfig = rest
  }
  const {
    releasePayload,
    labels,
    pullRequests: includedPullRequests,
    issues: includedIssues,
  } = buildReleasePayload({
    commits,
    config: draftConfig,
    input: draftInput,
    issues,
    lastRelease,
    logger,
    newContributorLogins,
    newCommitContributors,
    pullRequests,
    repository,
    existingBody: (tag) => resolveTargetRelease(tag)?.body,
    targetCommitish,
  })
  const plan = buildReleasePlan({
    draftRelease: resolveTargetRelease(releasePayload.tag),
    input: draftInput,
    releasePayload,
  })
  const initialRelease = await executeReleasePlan({
    adapter,
    logger,
    plan,
    repository,
  })
  const { finalPlan, finalReleasePayload, release } =
    await uploadAndFinalizeRelease({
      adapter,
      assets,
      logger,
      plan,
      publishAfterUpload,
      publishDiscussionCategoryName,
      release: initialRelease,
      repository,
    })
  return {
    plan: finalPlan,
    ...(release !== undefined ? { release } : {}),
    releasePayload: finalReleasePayload,
    labels,
    pullRequests: includedPullRequests,
    issues: includedIssues,
  }
}
