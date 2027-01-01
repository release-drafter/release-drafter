import { evaluateChanges } from '../category-matching.ts'
import { pullRequestsForChange } from '../change.ts'
import type { ForgeAdapter, Logger, Repository } from '../ports.ts'
import type {
  Commit,
  CommitAuthor,
  Issue,
  ParsedConfig,
  PullRequest,
  Release,
  ReleaseInput,
  ReleasePayload,
} from '../types.ts'
import { generateChangeLog } from './generate-changelog.ts'
import {
  generateContributorsSentence,
  generateNewContributorsList,
} from './generate-contributors-sentence.ts'
import { getVersionInfo } from './get-version-info.ts'
import { lastReleaseNotFoundTemplate } from './last-release-not-found.ts'
import { mergeManualContent } from './preserve-manual-content.ts'
import { renderTemplate } from './render-template/index.ts'
import { resolveVersionKeyIncrement } from './resolve-version-increment.ts'
import { selectChanges } from './select-changes.ts'
import { sortChanges } from './sort-changes.ts'

const renderVersionedTemplate = (
  input: string | undefined,
  fallbackTemplate: string | undefined,
  versionInfo: ReturnType<typeof getVersionInfo>,
): string => {
  if (!versionInfo) return input ?? ''
  return renderTemplate({
    template: input ?? (fallbackTemplate || ''),
    object: versionInfo,
  })
}

export type BuildReleasePayloadParams = {
  adapter: Pick<ForgeAdapter, 'resolveCommitish'>
  commits: Commit[]
  config: ParsedConfig
  existingBody?: string | null
  input: ReleaseInput
  issues?: Issue[]
  lastRelease?: Release
  logger: Logger
  newContributorLogins?: ReadonlySet<string>
  newCommitContributors?: readonly CommitAuthor[]
  pullRequests: PullRequest[]
  repository: Repository
}

export const buildReleasePayloadWithMetadata = async (
  params: BuildReleasePayloadParams & {
    resolveExistingBody?: (tag: string) => string | null | undefined
    suppressDraftDiscussionCategoryNotice?: boolean
    targetCommitish?: string
  },
): Promise<{
  releasePayload: ReleasePayload
  labels: string[]
  pullRequests: number[]
  issues: number[]
}> => {
  const {
    adapter,
    commits,
    config,
    input,
    issues = [],
    lastRelease,
    logger,
    newContributorLogins = new Set<string>(),
    newCommitContributors = [],
    pullRequests,
    repository,
  } = params
  logger.info('Building release payload and body...')
  const changes = sortChanges({
    changes: selectChanges({
      commits,
      pullRequests,
      issues,
      repository,
      config,
      logger,
    }),
    config,
    logger,
  })
  const evaluations = evaluateChanges(changes, config.categories)
  let body =
    (config.header || '') +
    config.template +
    // An explicit `from` is a comparison baseline, so only warn without one.
    (!lastRelease && !input.from
      ? `\n---\n${renderTemplate({ template: lastReleaseNotFoundTemplate, object: { $OWNER: repository.owner, $REPOSITORY: repository.name } })}\n---\n`
      : '') +
    (config.footer || '')

  body = renderTemplate({
    template: body,
    object: {
      $PREVIOUS_TAG: lastRelease?.tagName ?? '',
      $CHANGES: body.includes('$CHANGES')
        ? generateChangeLog({
            commits,
            evaluations,
            logger,
            changes,
            serverUrl: repository.serverUrl,
            config,
          })
        : undefined,
      $CONTRIBUTORS: body.includes('$CONTRIBUTORS')
        ? generateContributorsSentence({
            commits,
            changes,
            evaluations,
            serverUrl: repository.serverUrl,
            config,
          })
        : undefined,
      $NEW_CONTRIBUTORS: body.includes('$NEW_CONTRIBUTORS')
        ? generateNewContributorsList({
            changes,
            evaluations,
            newContributorLogins,
            newCommitContributors,
            config,
          })
        : undefined,
      $OWNER: repository.owner,
      $REPOSITORY: repository.name,
    },
    replacers: config.replacers,
  })

  const versionKeyIncrement = resolveVersionKeyIncrement({
    changes,
    config,
    evaluations,
    logger,
  })
  const versionInfo = getVersionInfo({
    lastRelease,
    config,
    input,
    versionKeyIncrement,
    logger,
  })
  logger.debug(`versionInfo: ${JSON.stringify(versionInfo, null, 2)}`)
  const tag = renderVersionedTemplate(
    input.tag,
    config['tag-template'],
    versionInfo,
  )
  logger.debug(`tag: ${tag}`)
  body = renderTemplate({
    template: body,
    object: { ...versionInfo, $RESOLVED_TAG: tag },
  })

  if (config['preserve-manual-content']) {
    const existingBody =
      params.existingBody !== undefined
        ? params.existingBody
        : params.resolveExistingBody?.(tag)
    body = mergeManualContent({
      generatedBody: body,
      existingBody,
      logger,
    })
  }

  const draft = !input.publish
  const configuredDiscussionCategoryName =
    config['discussion-category-name']?.trim() || undefined
  const discussionCategoryName = draft
    ? undefined
    : configuredDiscussionCategoryName
  if (
    configuredDiscussionCategoryName &&
    draft &&
    !params.suppressDraftDiscussionCategoryNotice
  ) {
    logger.info(
      `Ignoring 'discussion-category-name' ("${configuredDiscussionCategoryName}") because this release is a draft; GitHub only creates a linked discussion when 'publish' is true.`,
    )
  }
  const name = renderVersionedTemplate(
    input.name,
    config['name-template'],
    versionInfo,
  )
  logger.debug(`name: ${name}`)
  const releasePayload: ReleasePayload = {
    name,
    tag,
    body,
    targetCommitish:
      params.targetCommitish ??
      (await adapter.resolveCommitish({
        repository,
        commitish: config.commitish,
      })),
    prerelease: config.prerelease,
    makeLatest: config.latest,
    draft,
    ...(discussionCategoryName ? { discussionCategoryName } : {}),
    resolvedVersion: versionInfo?.$RESOLVED_VERSION,
    majorVersion: versionInfo?.$RESOLVED_VERSION_MAJOR,
    minorVersion: versionInfo?.$RESOLVED_VERSION_MINOR,
    patchVersion: versionInfo?.$RESOLVED_VERSION_PATCH,
    prereleaseVersion: versionInfo?.$RESOLVED_VERSION_PRERELEASE,
  }

  logger.info('Release payload built successfully')
  logger.info(`  name:                        ${releasePayload.name}`)
  logger.info(`  tag:                         ${releasePayload.tag}`)
  logger.info(
    `  body:                        ${releasePayload.body.length} characters long`,
  )
  logger.info(
    `  targetCommitish:             ${releasePayload.targetCommitish}`,
  )
  logger.info(`  prerelease:                  ${releasePayload.prerelease}`)
  logger.info(`  make_latest:                 ${releasePayload.makeLatest}`)
  if (releasePayload.discussionCategoryName) {
    logger.info(
      `  discussion_category_name:    ${releasePayload.discussionCategoryName}`,
    )
  }
  logger.info(
    `  draft:                       ${releasePayload.draft}${!releasePayload.draft ? ' (will be published !)' : ''}`,
  )
  logger.info(
    `  RESOLVED_VERSION:            ${releasePayload.resolvedVersion}`,
  )
  logger.info(`  RESOLVED_VERSION_MAJOR:      ${releasePayload.majorVersion}`)
  logger.info(`  RESOLVED_VERSION_MINOR:      ${releasePayload.minorVersion}`)
  logger.info(`  RESOLVED_VERSION_PATCH:      ${releasePayload.patchVersion}`)
  logger.info(
    `  RESOLVED_VERSION_PRERELEASE: ${releasePayload.prereleaseVersion}`,
  )

  const expectedRepository =
    `${repository.owner}/${repository.name}`.toLowerCase()
  const matchedLabels = new Set<string>()
  const includedPullRequestNumbers = new Set<number>()
  const includedIssueNumbers = new Set<number>()
  for (const change of changes) {
    if (change.type === 'commit') continue
    const evaluation = evaluations.get(change)
    if (!evaluation?.included) continue
    for (const label of evaluation.matchedLabels) matchedLabels.add(label)
    for (const pullRequest of pullRequestsForChange(change)) {
      includedPullRequestNumbers.add(pullRequest.number)
    }
    if (
      change.type === 'issue' &&
      (!change.issue.repository ||
        change.issue.repository.toLowerCase() === expectedRepository)
    ) {
      includedIssueNumbers.add(change.issue.number)
    }
  }
  const labels = [...matchedLabels].sort()
  const includedPullRequests = [...includedPullRequestNumbers].sort(
    (first, second) => first - second,
  )
  const includedIssues = [...includedIssueNumbers].sort(
    (first, second) => first - second,
  )

  return {
    releasePayload,
    labels,
    pullRequests: includedPullRequests,
    issues: includedIssues,
  }
}

export const buildReleasePayload = async (
  params: BuildReleasePayloadParams,
): Promise<ReleasePayload> =>
  (await buildReleasePayloadWithMetadata(params)).releasePayload
