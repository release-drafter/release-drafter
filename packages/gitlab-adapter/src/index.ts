import {
  assertUniqueUploadAssetNames,
  type ChangeSet,
  type Commit,
  compareCommitsStably,
  comparePullRequestsStably,
  computeRetryDelayMs,
  type CreateReleaseRequest,
  decodeBase64Content,
  DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS,
  extractLabelNames,
  type FindChangesRequest,
  type ForgeAdapter,
  formatErrorMessage,
  type GetPullRequestRequest,
  getReadableFileSize,
  isAbortError,
  isRetryableUploadStatus,
  type ListReleasesRequest,
  mapConcurrent,
  normalizeDelayMs,
  normalizeRetries,
  parseRateLimitDelayMs,
  type PullRequest,
  type PullRequestReader,
  type PullRequestValidationData,
  type Release,
  type ResolveCommitishRequest,
  runConcurrentAssetUploads,
  stripBranchRefPrefix,
  trimTrailingSlashes,
  type UpdateReleaseRequest,
  type UploadReleaseAssetsRequest,
  waitForRetry,
} from '@release-drafter/core'
import {
  GitLabClient,
  type GitLabCommit,
  GitLabHttpError,
  type GitLabMergeRequest,
  type GitLabRelease,
  type GitLabReleaseAssetLink,
} from './gitlab-client.ts'
import {
  defaultGitLabAdapterLimits,
  type GitLabAdapterOptions,
} from './types.ts'

export {
  defaultGitLabAdapterLimits,
  type GitLabAdapterLimits,
  type GitLabAdapterOptions,
  type GitLabFetch,
} from './types.ts'
export const GITLAB_ADAPTER_PACKAGE_NAME =
  '@release-drafter/gitlab-adapter' as const
export const GITLAB_RELEASE_ASSETS_PACKAGE_NAME = 'release-assets' as const

/**
 * Sanitize a release tag for GitLab Generic Packages `package_version`
 * (`\A(\.?[\w+-]+\.?)+\z` without consecutive dots).
 */
export const sanitizeGitLabPackageVersion = (tagName: string): string => {
  const normalized = tagName.normalize('NFD').replace(/\p{Mn}/gu, '')
  let value = normalized.replace(/[^a-zA-Z0-9._+-]+/g, '-')
  value = value.replace(/\.{2,}/g, '.')
  value = value.replace(/-{2,}/g, '-')
  value = value.replace(/^[.-]+|[.-]+$/g, '')
  if (!value || !/[a-zA-Z0-9_+-]/.test(value)) return '0.0.0'
  return value
}

/**
 * Sanitize a local filename for GitLab Generic Packages `file_name` and
 * Release Links `direct_asset_path` (`[a-zA-Z0-9._-]+`, without `..`).
 */
export const sanitizeGitLabPackageFileName = (name: string): string => {
  const normalized = name.normalize('NFD').replace(/\p{Mn}/gu, '')
  const firstDot = normalized.indexOf('.')
  const needsDefaultPrefix =
    firstDot !== -1 && !/[a-zA-Z0-9_-]/.test(normalized.slice(0, firstDot))
  let value = normalized.replace(/[^a-zA-Z0-9_-]+/g, '.')
  value = value.replace(/\.{2,}/g, '.')
  value = value.replace(/^\.+|\.+$/g, '')
  if (!value) return 'default'
  return needsDefaultPrefix ? `default.${value}` : value
}

const findMatchingLinkIds = (
  links: readonly GitLabReleaseAssetLink[],
  target: {
    name: string
    fileName: string
    packageUrl: string
    directAssetPath: string
  },
): number[] => {
  const targetNames = new Set([
    target.name.toLowerCase(),
    target.fileName.toLowerCase(),
  ])
  const matched = new Set<number>()
  for (const link of links) {
    if (link.id === undefined) continue
    const linkName = link.name?.toLowerCase()
    if (
      (linkName !== undefined && targetNames.has(linkName)) ||
      link.url === target.packageUrl ||
      link.direct_asset_path === target.directAssetPath
    ) {
      matched.add(link.id)
    }
  }
  return [...matched]
}

const formatPackageRegistryUploadError = (
  name: string,
  error: GitLabHttpError,
): Error => {
  if (error.status === 403) {
    return new Error(
      `Failed to upload release asset "${name}" to GitLab Generic Package Registry (status 403). Ensure the Package Registry is enabled for this project and that the token has "api" or "write_package_registry" scope. ${error.message}`,
      { cause: error },
    )
  }
  if (error.status === 404) {
    return new Error(
      `Failed to upload release asset "${name}" to GitLab Generic Package Registry (status 404). Ensure the Package Registry is enabled for this project. ${error.message}`,
      { cause: error },
    )
  }
  return error
}

const repositoryKey = (request: FindChangesRequest) =>
  `${request.repository.owner}/${request.repository.name}`
const mergeRequestKey = (repository: string, iid: number) =>
  `${repository}#${iid}`

const normalizeCommit = (
  repository: FindChangesRequest['repository'],
  commit: GitLabCommit,
): Commit => {
  if (!commit.id)
    throw new Error('GitLab comparison contained a commit without an id')
  const committedAt = commit.committed_date ?? commit.created_at
  const serverUrl = trimTrailingSlashes(repository.serverUrl)
  const repositoryPath = `${repository.owner}/${repository.name}`
  return {
    id: commit.id,
    oid: commit.id,
    url:
      commit.web_url ??
      `${serverUrl}/${repositoryPath
        .split('/')
        .map(encodeURIComponent)
        .join('/')}/-/commit/${encodeURIComponent(commit.id)}`,
    ...(commit.authored_date ? { authoredAt: commit.authored_date } : {}),
    ...(commit.message || commit.title
      ? { message: commit.message ?? commit.title }
      : {}),
    ...(committedAt ? { committedAt } : {}),
    ...(commit.author_name || commit.author_email
      ? {
          author: {
            ...(commit.author_name ? { name: commit.author_name } : {}),
            ...(commit.author_email ? { email: commit.author_email } : {}),
          },
        }
      : {}),
    associationStatus: 'unresolved',
  }
}

const normalizeMergeRequest = (
  request: FindChangesRequest,
  mergeRequest: GitLabMergeRequest,
): PullRequest => {
  if (!Number.isSafeInteger(mergeRequest.iid) || (mergeRequest.iid ?? 0) <= 0) {
    throw new Error('Associated GitLab merge request omitted a valid iid')
  }
  if (!mergeRequest.title) {
    throw new Error(
      `Associated GitLab merge request !${mergeRequest.iid} omitted its title`,
    )
  }
  const authorLogin = mergeRequest.author?.username?.trim()
  const baseRepository = repositoryKey(request)
  return {
    number: mergeRequest.iid as number,
    title: mergeRequest.title,
    baseRepository,
    isCrossRepository:
      mergeRequest.source_project_id !== undefined &&
      mergeRequest.target_project_id !== undefined &&
      mergeRequest.source_project_id !== mergeRequest.target_project_id,
    mergedAt: mergeRequest.merged_at ?? null,
    mergeCommitOid:
      mergeRequest.merge_commit_sha ?? mergeRequest.squash_commit_sha ?? null,
    labels: extractLabelNames(mergeRequest.labels),
    ...(authorLogin
      ? {
          author: {
            login: authorLogin,
            ...(mergeRequest.author?.web_url
              ? { url: mergeRequest.author.web_url }
              : {}),
            ...(mergeRequest.author?.bot ? { type: 'Bot' as const } : {}),
          },
        }
      : {}),
    ...(request.pullRequestFields.body
      ? { body: mergeRequest.description ?? null }
      : {}),
    ...(request.pullRequestFields.url && mergeRequest.web_url
      ? { url: mergeRequest.web_url }
      : {}),
    ...(request.pullRequestFields.baseRefName && mergeRequest.target_branch
      ? { baseRefName: mergeRequest.target_branch }
      : {}),
    ...(request.pullRequestFields.headRefName && mergeRequest.source_branch
      ? { headRefName: mergeRequest.source_branch }
      : {}),
  }
}

const normalizeRelease = (release: GitLabRelease): Release => {
  if (!release.tag_name)
    throw new Error('GitLab release response omitted its tag name')
  return {
    id: release.tag_name,
    tagName: release.tag_name,
    ...(release.name !== undefined ? { name: release.name } : {}),
    ...(release.commit?.id ? { targetCommitish: release.commit.id } : {}),
    ...(release.released_at || release.created_at
      ? { createdAt: release.released_at ?? release.created_at }
      : {}),
    draft: false,
    prerelease: false,
    ...(release._links?.self || release.tag_path
      ? { url: release._links?.self ?? release.tag_path }
      : {}),
  }
}

export class GitLabAdapter implements ForgeAdapter, PullRequestReader {
  readonly capabilities = {
    draftReleases: false,
    releaseAssets: true,
  } as const

  constructor(private readonly options: GitLabAdapterOptions) {}

  private client(repository: FindChangesRequest['repository']) {
    return new GitLabClient(
      { ...this.options, defaults: defaultGitLabAdapterLimits },
      repository,
    )
  }

  async getDefaultBranch(repository: FindChangesRequest['repository']) {
    const client = this.client(repository)
    const response = await client.projectDetails(
      client.project(repository),
      client.budget(),
    )
    const branch = response.data.default_branch?.trim()
    if (!branch) throw new Error('GitLab returned a blank default branch')
    return branch
  }

  async getRepositoryConfig({
    repository,
    path,
    ref,
  }: {
    repository: FindChangesRequest['repository']
    path: string
    ref?: string
  }) {
    const client = this.client(repository)
    const project = client.project(repository)
    const budget = client.budget()
    let targetRef = ref?.trim()
    if (!targetRef) {
      const response = await client.projectDetails(project, budget)
      targetRef = response.data.default_branch?.trim()
      if (!targetRef) throw new Error('GitLab returned a blank default branch')
    }
    const response = await client.repositoryFile(
      project,
      path,
      targetRef,
      budget,
    )
    if (response.data.encoding !== 'base64' || !response.data.content) {
      throw new Error(
        'GitLab repository config response was not base64 content',
      )
    }
    return decodeBase64Content(response.data.content)
  }

  async findChanges(request: FindChangesRequest): Promise<ChangeSet> {
    const client = this.client(request.repository)
    const project = client.project(request.repository)
    const budget = client.budget()
    const comparison = (
      await client.compare(
        project,
        request.comparison.baseRef,
        request.comparison.headRef,
        budget,
      )
    ).data
    if (comparison.compare_timeout) {
      client.logger.debug(
        'GitLab comparison timed out; GitLab guarantees the commits array remains complete, so merge-request discovery will continue.',
      )
    }
    if (!Array.isArray(comparison.commits)) {
      throw new Error(
        'GitLab comparison did not include a complete commits array',
      )
    }
    if (comparison.commits.length > client.limits.maxComparisonCommits) {
      throw new Error(
        `GitLab comparison contains ${comparison.commits.length} commits, above the ${client.limits.maxComparisonCommits} commit limit`,
      )
    }
    const commits = comparison.commits
      .map((commit) => normalizeCommit(request.repository, commit))
      .sort(compareCommitsStably)
    if (commits.length === 0) {
      return { commits: [], pullRequests: [], newContributorLogins: new Set() }
    }

    const associated = await mapConcurrent(
      commits,
      client.limits.concurrency,
      (commit) =>
        client.associatedMergeRequests(
          project,
          commit.oid,
          Math.min(
            Math.max(1, request.pullRequestLimit),
            client.limits.maxAssociatedMergeRequests,
          ),
          budget,
        ),
    )
    const mergeRequests = new Map<string, GitLabMergeRequest>()
    for (const [index, candidates] of associated.entries()) {
      const commit = commits[index]
      if (commit) {
        commit.associationStatus =
          candidates.length > 0 ? 'associated' : 'unassociated'
        commit.associatedPullRequests = candidates
          .flatMap((candidate) =>
            Number.isSafeInteger(candidate.iid) && (candidate.iid ?? 0) > 0
              ? [
                  {
                    number: candidate.iid as number,
                    baseRepository: repositoryKey(request),
                  },
                ]
              : [],
          )
          .sort((a, b) => a.number - b.number)
      }
      for (const candidate of candidates) {
        if (
          candidate.state !== 'merged' ||
          !candidate.merged_at ||
          !candidate.iid
        )
          continue
        if (
          candidate.target_project_id !== undefined &&
          candidate.project_id !== undefined &&
          candidate.target_project_id !== candidate.project_id
        ) {
          continue
        }
        const key = mergeRequestKey(repositoryKey(request), candidate.iid)
        mergeRequests.set(key, candidate)
      }
    }

    const normalizedByKey = new Map(
      [...mergeRequests].map(([key, mergeRequest]) => [
        key,
        normalizeMergeRequest(request, mergeRequest),
      ]),
    )
    const pullRequests = [...normalizedByKey.values()].sort(
      comparePullRequestsStably,
    )

    if (request.includeChangedFiles) {
      await mapConcurrent(
        pullRequests,
        client.limits.concurrency,
        async (mergeRequest) => {
          const changesCount = mergeRequests
            .get(mergeRequestKey(repositoryKey(request), mergeRequest.number))
            ?.changes_count?.trim()
          if (changesCount && !/^\d+$/.test(changesCount)) {
            throw new Error(
              `GitLab merge request !${mergeRequest.number} reported an invalid or capped changed-file count: ${changesCount}`,
            )
          }
          const advertised = changesCount ? Number(changesCount) : undefined
          if (advertised !== undefined && !Number.isSafeInteger(advertised)) {
            throw new Error(
              `GitLab merge request !${mergeRequest.number} reported an invalid or capped changed-file count: ${changesCount}`,
            )
          }
          if (
            advertised !== undefined &&
            advertised > client.limits.maxChangedFiles
          ) {
            throw new Error(
              `GitLab merge request !${mergeRequest.number} advertises ${advertised} changed files, above the ${client.limits.maxChangedFiles} file limit`,
            )
          }
          const diffs = await client.diffs(project, mergeRequest.number, budget)
          const files = [
            ...new Set(
              diffs.flatMap((diff) =>
                (diff.new_path ?? diff.old_path)
                  ? [diff.new_path ?? (diff.old_path as string)]
                  : [],
              ),
            ),
          ].sort()
          if (advertised !== undefined && files.length !== advertised) {
            throw new Error(
              `GitLab changed-file response for merge request !${mergeRequest.number} was incomplete: expected ${advertised} files but received ${files.length}`,
            )
          }
          mergeRequest.changedFiles = files
        },
      )
    }

    const newContributorLogins = new Set<string>()
    if (request.includeNewContributors) {
      const pullRequestsByLogin = new Map<string, PullRequest[]>()
      for (const pullRequest of pullRequests) {
        const login = pullRequest.author?.login
        if (!login) continue
        const existing = pullRequestsByLogin.get(login)
        if (existing) {
          existing.push(pullRequest)
        } else {
          pullRequestsByLogin.set(login, [pullRequest])
        }
      }
      const pendingContributorLookups: Array<
        readonly [login: string, number: number]
      > = []
      for (const [login, authorPullRequests] of pullRequestsByLogin) {
        const hasKnownFirstContribution = authorPullRequests.some(
          (pullRequest) =>
            mergeRequests.get(
              mergeRequestKey(repositoryKey(request), pullRequest.number),
            )?.first_contribution === true,
        )
        if (hasKnownFirstContribution) {
          newContributorLogins.add(login)
          continue
        }
        const earliestMergedAt = authorPullRequests[0]?.mergedAt
        for (const pullRequest of authorPullRequests) {
          if (pullRequest.mergedAt !== earliestMergedAt) break
          const firstContribution = mergeRequests.get(
            mergeRequestKey(repositoryKey(request), pullRequest.number),
          )?.first_contribution
          if (firstContribution === undefined) {
            pendingContributorLookups.push([login, pullRequest.number])
          }
        }
      }

      const contributorWarnings = new Map<string, string>()
      await mapConcurrent(
        pendingContributorLookups,
        client.limits.concurrency,
        async ([login, number]) => {
          try {
            const expanded = (
              await client.mergeRequest(project, number, budget)
            ).data
            if (expanded.first_contribution === true) {
              newContributorLogins.add(login)
            } else if (
              expanded.first_contribution === undefined &&
              !contributorWarnings.has(login)
            ) {
              contributorWarnings.set(
                login,
                `GitLab did not report first_contribution for ${login}; the contributor will not be labeled new.`,
              )
            }
          } catch (error) {
            if (!contributorWarnings.has(login)) {
              contributorWarnings.set(
                login,
                `Could not determine whether ${login} is a new contributor. The contributor will not be labeled new. ${formatErrorMessage(error)}`,
              )
            }
          }
        },
      )
      for (const [login, message] of contributorWarnings) {
        if (!newContributorLogins.has(login)) {
          client.logger.warning(message)
        }
      }
    }
    return {
      commits,
      pullRequests,
      newContributorLogins,
      newCommitContributors: [],
    }
  }

  async listReleases({ repository }: ListReleasesRequest): Promise<Release[]> {
    const client = this.client(repository)
    const releases = await client.releases(
      client.project(repository),
      client.budget(),
    )
    return releases
      .filter((release) => release.upcoming_release !== true)
      .map(normalizeRelease)
  }

  async getPullRequest({
    repository,
    number,
  }: GetPullRequestRequest): Promise<PullRequestValidationData> {
    const client = this.client(repository)
    const mergeRequest = (
      await client.mergeRequest(
        client.project(repository),
        number,
        client.budget(),
      )
    ).data
    const title = mergeRequest.title?.trim()
    const baseRefName = mergeRequest.target_branch?.trim()
    if (mergeRequest.iid !== number)
      throw new Error(`Merge request !${number} returned a different iid`)
    if (!title)
      throw new Error(`Merge request !${number} returned a blank title`)
    if (!baseRefName)
      throw new Error(`Merge request !${number} returned a blank target branch`)

    return {
      number,
      title,
      baseRefName,
      labels: extractLabelNames(mergeRequest.labels),
    }
  }

  async resolveCommitish({
    repository,
    commitish,
  }: ResolveCommitishRequest): Promise<string> {
    if (commitish.startsWith('refs/heads/'))
      return stripBranchRefPrefix(commitish)
    const client = this.client(repository)
    const project = client.project(repository)
    const mergeRequest = /^refs\/merge-requests\/(\d+)\/(head|merge)$/.exec(
      commitish,
    )
    if (commitish.startsWith('refs/merge-requests/')) {
      if (!mergeRequest) {
        client.logger.warning(
          `${commitish} is not a supported GitLab merge request ref, falling back to default branch`,
        )
        return ''
      }
      try {
        const budget = client.budget()
        const response = (
          await client.mergeRequest(project, Number(mergeRequest[1]), budget)
        ).data
        const sha = response.sha
        if (mergeRequest[2] === 'head') {
          if (!sha) throw new Error('merge request omitted the requested SHA')
          return sha
        }
        const mergeSha = response.merge_commit_sha ?? response.squash_commit_sha
        if (mergeSha) return mergeSha
        const syntheticCommit = await client.commit(project, commitish, budget)
        if (!syntheticCommit.data.id)
          throw new Error('synthetic merge ref omitted its commit id')
        return syntheticCommit.data.id
      } catch {
        client.logger.warning(
          `${commitish} could not be resolved to a commit SHA, falling back to default branch`,
        )
        return ''
      }
    }
    if (!commitish.startsWith('refs/tags/')) return commitish
    try {
      const response = await client.tag(
        project,
        commitish.slice('refs/tags/'.length),
        client.budget(),
      )
      if (!response.data.commit?.id)
        throw new Error('tag omitted its commit id')
      return response.data.commit.id
    } catch {
      client.logger.warning(
        `${commitish} could not be resolved to a commit SHA, falling back to default branch`,
      )
      return ''
    }
  }

  async createRelease({ repository, payload }: CreateReleaseRequest) {
    if (payload.prerelease)
      throw new Error('GitLab does not support prerelease releases')
    if (payload.draft) throw new Error('GitLab does not support draft releases')
    const client = this.client(repository)
    const response = await client.createRelease(
      client.project(repository),
      {
        name: payload.name,
        tag_name: payload.tag,
        description: payload.body,
        ref: payload.targetCommitish,
      },
      client.budget(),
    )
    return normalizeRelease(response.data)
  }

  async updateRelease({ repository, release, payload }: UpdateReleaseRequest) {
    if (payload.prerelease)
      throw new Error('GitLab does not support prerelease releases')
    if (payload.draft) throw new Error('GitLab does not support draft releases')
    const client = this.client(repository)
    const response = await client.updateRelease(
      client.project(repository),
      release.tagName,
      { name: payload.name, description: payload.body },
      client.budget(),
    )
    return normalizeRelease(response.data)
  }

  async uploadReleaseAssets(params: UploadReleaseAssetsRequest): Promise<void> {
    const { assets, release, repository, isNewRelease = false, signal } = params
    const entries = [...assets]
    if (entries.length === 0) return
    assertUniqueUploadAssetNames(entries, sanitizeGitLabPackageFileName)

    const client = this.client(repository)
    const project = client.project(repository)
    const budget = client.budget()
    const packageName = GITLAB_RELEASE_ASSETS_PACKAGE_NAME
    const packageVersion = sanitizeGitLabPackageVersion(release.tagName)
    const concurrency = params.concurrency ?? client.limits.concurrency
    const maxRetries = normalizeRetries(
      params.maxRetries,
      client.limits.retries,
    )
    const retryBaseDelayMs = normalizeDelayMs(
      params.retryBaseDelayMs,
      client.limits.retryBaseDelayMs,
    )

    const existingLinks = isNewRelease
      ? []
      : await client.releaseAssetLinks(project, release.tagName, budget, signal)

    await runConcurrentAssetUploads({
      items: entries,
      concurrency,
      signal,
      worker: async ([name, file], _index, context) => {
        await getReadableFileSize(file)
        if (context.isFailed()) return

        const fileName = sanitizeGitLabPackageFileName(name)
        const packageUrl = client.genericPackageUrl(
          project,
          packageName,
          packageVersion,
          fileName,
        )
        const directAssetPath = `/${fileName}`

        client.logger.info(`Uploading ${file} as release asset ${name}...`)
        for (let attempt = 0; ; attempt += 1) {
          try {
            const response = await client.uploadGenericPackageFile({
              project,
              packageName,
              packageVersion,
              fileName,
              file,
              budget,
              signal,
            })
            if (response.status !== 201) {
              throw new Error(
                `Unexpected status ${response.status} while uploading release asset "${name}".`,
              )
            }
            break
          } catch (error) {
            const retryable =
              !isAbortError(error) &&
              error instanceof GitLabHttpError &&
              isRetryableUploadStatus(error.status, error.headers)
            if (!retryable || attempt >= maxRetries) {
              if (error instanceof GitLabHttpError) {
                throw formatPackageRegistryUploadError(name, error)
              }
              throw error
            }
            if (context.signal.aborted) return
            const delayMs = computeRetryDelayMs({
              attempt,
              retryAfterMs: parseRateLimitDelayMs(error.headers, error.status),
              baseDelayMs: retryBaseDelayMs,
              maxDelayMs: DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS,
            })
            client.logger.warning(
              `Uploading release asset ${name} failed (status ${error.status}); retrying in ${delayMs}ms (attempt ${attempt + 1}/${maxRetries})...`,
            )
            const shouldContinue = await waitForRetry(delayMs, context.signal)
            if (!shouldContinue) return
            await getReadableFileSize(file)
            if (context.signal.aborted) return
          }
        }

        if (context.isFailed()) return

        const initialMatchingIds = findMatchingLinkIds(existingLinks, {
          name,
          fileName,
          packageUrl,
          directAssetPath,
        })
        if (initialMatchingIds.length > 0) {
          client.logger.info(`Replacing release asset ${name}...`)
          for (const linkId of initialMatchingIds) {
            if (context.isFailed()) return
            await client.deleteReleaseAssetLink(
              project,
              release.tagName,
              linkId,
              budget,
              context.signal,
            )
          }
        }
        if (context.isFailed()) return

        for (let attempt = 0; ; attempt += 1) {
          try {
            const response = await client.createReleaseAssetLink(
              project,
              release.tagName,
              {
                name,
                url: packageUrl,
                link_type: 'package',
                direct_asset_path: directAssetPath,
              },
              budget,
              signal,
            )
            if (response.status !== 201) {
              throw new Error(
                `Unexpected status ${response.status} while attaching release asset link "${name}".`,
              )
            }
            return
          } catch (error) {
            const retryable =
              !isAbortError(error) &&
              error instanceof GitLabHttpError &&
              isRetryableUploadStatus(error.status, error.headers)
            if (!retryable || attempt >= maxRetries) {
              throw error
            }
            if (context.signal.aborted) return
            const delayMs = computeRetryDelayMs({
              attempt,
              retryAfterMs: parseRateLimitDelayMs(error.headers, error.status),
              baseDelayMs: retryBaseDelayMs,
              maxDelayMs: DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS,
            })
            client.logger.warning(
              `Attaching release asset link ${name} failed (status ${error.status}); retrying in ${delayMs}ms (attempt ${attempt + 1}/${maxRetries})...`,
            )
            const shouldContinue = await waitForRetry(delayMs, context.signal)
            if (!shouldContinue) return
            const currentLinks = await client.releaseAssetLinks(
              project,
              release.tagName,
              budget,
              context.signal,
            )
            for (const linkId of findMatchingLinkIds(currentLinks, {
              name,
              fileName,
              packageUrl,
              directAssetPath,
            })) {
              if (context.signal.aborted) return
              await client.deleteReleaseAssetLink(
                project,
                release.tagName,
                linkId,
                budget,
                context.signal,
              )
            }
            if (context.signal.aborted) return
          }
        }
      },
    })
  }
}
