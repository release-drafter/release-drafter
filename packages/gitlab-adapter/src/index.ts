import {
  assertUniqueUploadAssetNames,
  type ChangeSet,
  type Commit,
  compareCommitsStably,
  comparePullRequestsStably,
  type CreateReleaseRequest,
  decodeBase64Content,
  extractLabelNames,
  type FindChangesRequest,
  type ForgeAdapter,
  formatErrorMessage,
  type GetPullRequestRequest,
  getReadableFileSize,
  type ListReleasesRequest,
  mapConcurrent,
  normalizeDelayMs,
  normalizeRetries,
  type PullRequest,
  type PullRequestReader,
  type PullRequestValidationData,
  type Release,
  type ResolveCommitishRequest,
  retryAssetOperation,
  runConcurrentAssetUploads,
  stripBranchRefPrefix,
  trimTrailingSlashes,
  type UpdateReleaseRequest,
  type UploadReleaseAssetsRequest,
} from '@release-drafter/core'
import {
  GitLabClient,
  type GitLabCommit,
  GitLabHttpError,
  type GitLabMergeRequest,
  type GitLabPackage,
  type GitLabPackageFile,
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
const GITLAB_MAX_PACKAGE_SEGMENT_LENGTH = 255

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
  if (value.length > GITLAB_MAX_PACKAGE_SEGMENT_LENGTH) {
    value = value
      .slice(0, GITLAB_MAX_PACKAGE_SEGMENT_LENGTH)
      .replace(/[.-]+$/g, '')
  }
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
  value = needsDefaultPrefix ? `default.${value}` : value
  if (value.length > GITLAB_MAX_PACKAGE_SEGMENT_LENGTH) {
    value = value
      .slice(0, GITLAB_MAX_PACKAGE_SEGMENT_LENGTH)
      .replace(/\.+$/g, '')
  }
  return value || 'default'
}

const extractDirectAssetPath = (
  directAssetUrl: string | null | undefined,
): string | undefined => {
  if (!directAssetUrl) return undefined
  try {
    const { pathname } = new URL(directAssetUrl)
    const releasesMarker = '/-/releases/'
    const releasesIndex = pathname.indexOf(releasesMarker)
    if (releasesIndex === -1) return undefined
    const afterReleases = pathname.slice(releasesIndex + releasesMarker.length)
    const downloadsMarker = '/downloads/'
    const downloadsIndex = afterReleases.indexOf(downloadsMarker)
    if (downloadsIndex === -1) return undefined
    const rawPath = afterReleases.slice(downloadsIndex + '/downloads'.length)
    if (!rawPath) return undefined
    try {
      return decodeURIComponent(rawPath)
    } catch {
      return rawPath
    }
  } catch {
    return undefined
  }
}

const findMatchingLinkIds = (
  links: readonly GitLabReleaseAssetLink[],
  target: {
    name: string
    fileName: string
    packageUrls: ReadonlySet<string>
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
      (link.url != null && target.packageUrls.has(link.url)) ||
      link.direct_asset_path === target.directAssetPath ||
      extractDirectAssetPath(link.direct_asset_url) === target.directAssetPath
    ) {
      matched.add(link.id)
    }
  }
  return [...matched]
}

type PackageFileRef = { packageId: number; fileId: number }

const listExistingPackageFilesByName = async (params: {
  client: GitLabClient
  project: string
  packageName: string
  packageVersion: string
  budget: ReturnType<GitLabClient['budget']>
  signal?: AbortSignal
  allowTotalChange?: boolean
}): Promise<Map<string, PackageFileRef[]>> => {
  const byName = new Map<string, PackageFileRef[]>()
  let packages: GitLabPackage[]
  try {
    packages = await params.client.genericPackages(
      params.project,
      params.packageName,
      params.packageVersion,
      params.budget,
      params.signal,
      params.allowTotalChange,
    )
  } catch (error) {
    if (error instanceof GitLabHttpError && error.status === 404) {
      return byName
    }
    if (error instanceof GitLabHttpError && error.status === 403) {
      params.client.logger.warning(
        `Could not list existing GitLab Generic Package files before upload (status 403); continuing with upload. ${error.message}`,
      )
      return byName
    }
    throw error
  }
  for (const pkg of packages) {
    if (params.signal?.aborted) return byName
    if (pkg.id === undefined) continue
    let files: GitLabPackageFile[]
    try {
      files = await params.client.packageFiles(
        params.project,
        pkg.id,
        params.budget,
        params.signal,
        params.allowTotalChange,
      )
    } catch (error) {
      if (error instanceof GitLabHttpError && error.status === 404) {
        continue
      }
      if (error instanceof GitLabHttpError && error.status === 403) {
        params.client.logger.warning(
          `Could not list files for GitLab Generic Package ${pkg.id} before upload (status 403); continuing with upload. ${error.message}`,
        )
        continue
      }
      throw error
    }
    for (const file of files) {
      if (file.id === undefined || !file.file_name) continue
      const key = file.file_name.toLowerCase()
      const entry: PackageFileRef = { packageId: pkg.id, fileId: file.id }
      const existing = byName.get(key)
      if (existing) {
        existing.push(entry)
      } else {
        byName.set(key, [entry])
      }
    }
  }
  return byName
}

const deletePackageFilesIgnoring403And404 = async (params: {
  client: GitLabClient
  project: string
  name: string
  entries: readonly PackageFileRef[]
  budget: ReturnType<GitLabClient['budget']>
  signal?: AbortSignal
}): Promise<void> => {
  for (const entry of params.entries) {
    if (params.signal?.aborted) return
    try {
      await params.client.deletePackageFile(
        params.project,
        entry.packageId,
        entry.fileId,
        params.budget,
        params.signal,
      )
    } catch (error) {
      if (error instanceof GitLabHttpError && error.status === 403) {
        params.client.logger.warning(
          `Could not delete existing GitLab Generic Package file for ${params.name} (status 403); continuing with upload. ${error.message}`,
        )
        return
      }
      throw error
    }
  }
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
    const budget = client.budget(
      client.limits.maxRequestsPerOperation + (entries.length - 1) * 10,
    )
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

    // GitLab Workhorse only intercepts Generic Package PUT uploads reliably
    // when the route uses the numeric project ID (URL-encoded slashes in
    // namespace paths can bypass Workhorse). Resolve lazily so unreadable local
    // files or pre-aborted signals fail before making any network request.
    let packageProjectPromise: Promise<string> | undefined
    const getPackageProject = () => {
      packageProjectPromise ??= client
        .projectDetails(project, budget, signal)
        .then((response) => {
          const projectId = response.data.id
          if (!Number.isSafeInteger(projectId) || (projectId ?? 0) <= 0) {
            throw new Error(
              'GitLab project response omitted a valid numeric id',
            )
          }
          return String(projectId)
        })
      return packageProjectPromise
    }

    const existingLinks = isNewRelease
      ? []
      : await client.releaseAssetLinks(project, release.tagName, budget, signal)
    const existingPackageFiles = isNewRelease
      ? new Map<string, PackageFileRef[]>()
      : await listExistingPackageFilesByName({
          client,
          project: await getPackageProject(),
          packageName,
          packageVersion,
          budget,
          signal,
        })

    await runConcurrentAssetUploads({
      items: entries,
      concurrency,
      signal,
      worker: async ([name, file], _index, context) => {
        await getReadableFileSize(file)
        if (context.isFailed()) return

        const packageProject = await getPackageProject()
        if (context.isFailed()) return

        const fileName = sanitizeGitLabPackageFileName(name)
        const packageUrl = client.genericPackageUrl(
          packageProject,
          packageName,
          packageVersion,
          fileName,
        )
        const packageUrls = new Set([
          packageUrl,
          client.genericPackageUrl(
            project,
            packageName,
            packageVersion,
            fileName,
          ),
        ])
        const directAssetPath = `/${fileName}`

        const initialPackageFiles =
          existingPackageFiles.get(fileName.toLowerCase()) ?? []
        if (initialPackageFiles.length > 0) {
          await deletePackageFilesIgnoring403And404({
            client,
            project: packageProject,
            name,
            entries: initialPackageFiles,
            budget,
            signal: context.signal,
          })
        }
        if (context.isFailed()) return

        client.logger.info(`Uploading ${file} as release asset ${name}...`)
        await retryAssetOperation({
          description: `Uploading release asset ${name}`,
          maxRetries,
          retryBaseDelayMs,
          signal: context.signal,
          logger: client.logger,
          getRetryInfo: (error) =>
            error instanceof GitLabHttpError
              ? { status: error.status, headers: error.headers }
              : undefined,
          transformFinalError: (error) =>
            error instanceof GitLabHttpError
              ? formatPackageRegistryUploadError(name, error)
              : error,
          operation: async () => {
            const response = await client.uploadGenericPackageFile({
              project: packageProject,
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
          },
          onRetry: async () => {
            await getReadableFileSize(file)
            if (context.signal.aborted) return
            const currentPackageFiles = await listExistingPackageFilesByName({
              client,
              project: packageProject,
              packageName,
              packageVersion,
              budget,
              signal: context.signal,
              allowTotalChange: true,
            })
            if (context.signal.aborted) return
            await deletePackageFilesIgnoring403And404({
              client,
              project: packageProject,
              name,
              entries: currentPackageFiles.get(fileName.toLowerCase()) ?? [],
              budget,
              signal: context.signal,
            })
          },
        })

        if (context.isFailed()) return

        const initialMatchingIds = findMatchingLinkIds(existingLinks, {
          name,
          fileName,
          packageUrls,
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

        await retryAssetOperation({
          description: `Attaching release asset link ${name}`,
          maxRetries,
          retryBaseDelayMs,
          signal: context.signal,
          logger: client.logger,
          getRetryInfo: (error) =>
            error instanceof GitLabHttpError
              ? { status: error.status, headers: error.headers }
              : undefined,
          operation: async () => {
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
          },
          onRetry: async () => {
            const currentLinks = await client.releaseAssetLinks(
              project,
              release.tagName,
              budget,
              context.signal,
              true,
            )
            for (const linkId of findMatchingLinkIds(currentLinks, {
              name,
              fileName,
              packageUrls,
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
          },
        })
      },
    })
  }
}
