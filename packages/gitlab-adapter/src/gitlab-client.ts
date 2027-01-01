import { openAsBlob } from 'node:fs'
import {
  type Logger,
  noopLogger,
  type Repository,
  trimTrailingSlashes,
} from '@release-drafter/core'
import {
  createAbortError,
  executeBoundedHttpRequest,
  ForgeHttpError,
  ForgeTransportError,
  paginateBounded,
  parseRateLimitDelayMs,
  redactToken,
  resolveAdapterLimits,
  waitWithAbort,
} from '@release-drafter/core/adapter'
import {
  type ActiveGitLabAdapterLimits,
  defaultGitLabAdapterLimits,
  type GitLabAdapterOptions,
  type GitLabCommit,
  type GitLabComparison,
  type GitLabDiff,
  type GitLabIssue,
  type GitLabMergeRequest,
  type GitLabPackage,
  type GitLabPackageFile,
  type GitLabProjectDetails,
  type GitLabRelease,
  type GitLabReleaseAssetLink,
  type GitLabTag,
} from './types.ts'

type HeadersRecord = Record<string, string>
type Expanded<T> = { data: T; headers: HeadersRecord; status: number }
type RequestOptions = {
  body?: Record<string, unknown>
  notFound?: 'return-undefined' | 'throw'
  searchParams?: Record<string, unknown>
  serverUrl?: string
  signal?: AbortSignal
}

const retryable = (status: number) => [429, 502, 503, 504].includes(status)
const requestMetadataFromRecord = (headers: HeadersRecord) => {
  const requestId = headers['x-request-id']
  const remaining = headers['ratelimit-remaining']
  const reset = headers['ratelimit-reset']
  return [
    requestId ? `request id: ${requestId}` : '',
    remaining ? `rate limit remaining: ${remaining}` : '',
    reset ? `rate limit reset: ${reset}` : '',
  ]
    .filter(Boolean)
    .join(', ')
}

const hasNextPage = (response: Expanded<unknown[]>) =>
  Boolean(response.headers['x-next-page']?.trim())

const GITLAB_MAX_PAGE_SIZE = 100
const NON_NEGATIVE_GITLAB_LIMITS = new Set(['retries'])

export class GitLabClient {
  readonly limits: ActiveGitLabAdapterLimits
  readonly effectivePageSize: number
  readonly logger: Logger
  private readonly fetch: typeof globalThis.fetch
  private readonly configuredApiUrl?: string
  private readonly configuredServerUrl?: string
  private readonly defaultServerUrl?: string
  private readonly token: string

  constructor(
    options: GitLabAdapterOptions & {
      defaults?: ActiveGitLabAdapterLimits
    },
    repository?: Repository,
  ) {
    if (!options.token.trim())
      throw new Error('GitLab authentication token is required')
    this.fetch = options.fetch ?? globalThis.fetch
    if (typeof this.fetch !== 'function')
      throw new Error('An injected native fetch implementation is required')
    this.configuredApiUrl = options.apiUrl
      ? trimTrailingSlashes(options.apiUrl)
      : undefined
    this.configuredServerUrl = options.serverUrl
      ? trimTrailingSlashes(options.serverUrl)
      : undefined
    this.defaultServerUrl = repository?.serverUrl
      ? trimTrailingSlashes(repository.serverUrl)
      : undefined
    this.token = options.token
    this.logger = options.logger ?? noopLogger
    this.limits = resolveAdapterLimits(
      options.defaults ?? defaultGitLabAdapterLimits,
      options.limits,
      NON_NEGATIVE_GITLAB_LIMITS,
    )
    this.effectivePageSize = Math.min(
      this.limits.pageSize,
      GITLAB_MAX_PAGE_SIZE,
    )
  }

  private apiUrl(serverUrl?: string) {
    if (this.configuredApiUrl) return this.configuredApiUrl
    const host = trimTrailingSlashes(
      this.configuredServerUrl ??
        serverUrl ??
        this.defaultServerUrl ??
        'https://gitlab.com',
    )
    return `${host}/api/v4`
  }

  project(repository: Repository) {
    return `${repository.owner}/${repository.name}`
  }

  private projectPath(project: string) {
    return `projects/${encodeURIComponent(project)}`
  }

  genericPackageUrl(
    project: string,
    packageName: string,
    packageVersion: string,
    fileName: string,
    serverUrl?: string,
  ): string {
    return `${this.apiUrl(serverUrl)}/${this.projectPath(project)}/packages/generic/${encodeURIComponent(packageName)}/${encodeURIComponent(packageVersion)}/${encodeURIComponent(fileName)}`
  }

  private async executeAttempt(params: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE'
    url: URL
    headers?: Record<string, string>
    body?: string | Blob
    timeoutMs: number
    notFound?: 'return-undefined' | 'throw'
    signal?: AbortSignal
  }): Promise<{
    notFound?: true
    text: string
    headers: HeadersRecord
    status: number
  }> {
    const result = await executeBoundedHttpRequest({
      label: 'GitLab',
      fetch: this.fetch,
      url: params.url,
      method: params.method,
      redirect: 'manual',
      headers: {
        Accept: 'application/json',
        'PRIVATE-TOKEN': this.token,
        ...params.headers,
      },
      body: params.body,
      token: this.token,
      timeoutMs: params.timeoutMs,
      notFound: params.notFound,
      signal: params.signal,
      formatErrorMetadata: requestMetadataFromRecord,
    })
    return {
      ...(result.notFound ? { notFound: true as const } : {}),
      text: result.text,
      headers: result.headersRecord,
      status: result.status,
    }
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    endpoint: string,
    options: RequestOptions = {},
  ): Promise<Expanded<T>> {
    if (options.signal?.aborted) {
      throw createAbortError(options.signal)
    }
    const url = new URL(
      `${this.apiUrl(options.serverUrl)}/${endpoint.replace(/^\/+/, '')}`,
    )
    for (const [key, value] of Object.entries(options.searchParams ?? {})) {
      if (value === undefined || value === null) continue
      if (Array.isArray(value)) {
        for (const item of value)
          url.searchParams.append(`${key}[]`, String(item))
      } else {
        if (
          typeof value !== 'string' &&
          typeof value !== 'number' &&
          typeof value !== 'boolean' &&
          typeof value !== 'bigint' &&
          typeof value !== 'symbol'
        ) {
          throw new TypeError(
            `GitLab query parameter "${key}" must be a primitive value or array`,
          )
        }
        url.searchParams.set(key, String(value))
      }
    }

    const body =
      options.body === undefined ? undefined : JSON.stringify(options.body)
    let lastError: unknown
    const retries = method === 'POST' ? 0 : this.limits.retries
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      let attemptError: unknown
      let retryWaitMs: number | undefined
      try {
        const result = await this.executeAttempt({
          method,
          url,
          headers:
            body === undefined ? {} : { 'Content-Type': 'application/json' },
          body,
          timeoutMs: this.limits.timeoutMs,
          notFound: options.notFound,
          signal: options.signal,
        })
        if (result.notFound) {
          return {
            data: undefined as T,
            headers: result.headers,
            status: result.status,
          }
        }
        let data: T
        try {
          data = result.text ? (JSON.parse(result.text) as T) : (null as T)
        } catch {
          throw new Error(`GitLab ${method} response was not valid JSON`)
        }
        return {
          data,
          headers: result.headers,
          status: result.status,
        }
      } catch (error) {
        if (error instanceof ForgeHttpError) {
          if (retryable(error.status) && attempt < retries) {
            const rateLimitDelay = parseRateLimitDelayMs(
              error.headers,
              error.status,
            )
            if (
              rateLimitDelay !== undefined &&
              rateLimitDelay > this.limits.maxRetryDelayMs
            ) {
              this.logger.debug(
                `GitLab ${method} request rate-limited with delay ${rateLimitDelay}ms exceeding max retry delay ${this.limits.maxRetryDelayMs}ms; not retrying.`,
              )
              throw error
            }
            attemptError = error
            retryWaitMs =
              rateLimitDelay !== undefined
                ? rateLimitDelay
                : Math.min(
                    this.limits.retryBaseDelayMs * 2 ** attempt,
                    this.limits.maxRetryDelayMs,
                  )
            const metadata = redactToken(
              requestMetadataFromRecord(error.headers),
              this.token,
            )
            this.logger.debug(
              `Retrying GitLab ${method} request after ${retryWaitMs}ms${metadata ? ` (${metadata})` : ''}`,
            )
          } else {
            throw error
          }
        } else if (options.signal?.aborted) {
          throw createAbortError(options.signal)
        } else if (error instanceof ForgeTransportError) {
          if (!error.retryable || attempt >= retries) throw error
          attemptError = error
          retryWaitMs = Math.min(
            this.limits.retryBaseDelayMs * 2 ** attempt,
            this.limits.maxRetryDelayMs,
          )
        } else {
          throw error
        }
      }
      lastError = attemptError
      await waitWithAbort(retryWaitMs, options.signal)
    }
    throw lastError
  }

  async uploadGenericPackageFile(params: {
    project: string
    packageName: string
    packageVersion: string
    fileName: string
    file: string
    serverUrl?: string
    signal?: AbortSignal
  }): Promise<{ status: number; headers: HeadersRecord }> {
    if (params.signal?.aborted) {
      throw createAbortError(params.signal)
    }
    const url = new URL(
      this.genericPackageUrl(
        params.project,
        params.packageName,
        params.packageVersion,
        params.fileName,
        params.serverUrl,
      ),
    )
    const blob = await openAsBlob(params.file)
    const result = await this.executeAttempt({
      method: 'PUT',
      url,
      body: blob,
      timeoutMs: this.limits.uploadTimeoutMs,
      signal: params.signal,
    })
    return { status: result.status, headers: result.headers }
  }

  projectDetails(
    project: string,
    signal?: AbortSignal,
    serverUrl?: string,
  ): Promise<Expanded<GitLabProjectDetails>> {
    return this.request<GitLabProjectDetails>(
      'GET',
      this.projectPath(project),
      {
        serverUrl,
        signal,
      },
    )
  }

  repositoryFile(
    project: string,
    path: string,
    ref: string,
    serverUrl?: string,
  ) {
    return this.request<{ content?: string; encoding?: string }>(
      'GET',
      `${this.projectPath(project)}/repository/files/${encodeURIComponent(path)}`,
      { searchParams: { ref }, serverUrl },
    )
  }

  compare(project: string, from: string, to: string, serverUrl?: string) {
    return this.request<GitLabComparison>(
      'GET',
      `${this.projectPath(project)}/repository/compare`,
      { searchParams: { from, to }, serverUrl },
    )
  }

  async associatedMergeRequests(
    project: string,
    sha: string,
    limit: number,
    serverUrl?: string,
  ) {
    const limitError = `GitLab commit ${sha} has more than the ${limit} associated merge-request limit`
    const pageSize = Math.min(this.effectivePageSize, limit)
    return this.paginated(
      (page) =>
        this.request<GitLabMergeRequest[]>(
          'GET',
          `${this.projectPath(project)}/repository/commits/${encodeURIComponent(sha)}/merge_requests`,
          { searchParams: { page, per_page: pageSize }, serverUrl },
        ),
      limit,
      pageSize,
      limitError,
    )
  }

  paginated<T>(
    fetchPage: (page: number) => Promise<Expanded<T[]>>,
    maximum = this.limits.maxItemsPerList,
    pageSize = this.effectivePageSize,
    overflowMessage?: string,
  ) {
    return paginateBounded({
      label: 'GitLab',
      maxPages: this.limits.maxPages,
      maxItems: maximum,
      pageSize,
      overflowMessage,
      fetchPage: async (page) => {
        const response = await fetchPage(page)
        return {
          items: response.data,
          totalHeader: response.headers['x-total'],
          hasNextPage: hasNextPage(response),
        }
      },
    })
  }

  diffs(
    project: string,
    iid: number,
    serverUrl?: string,
    signal?: AbortSignal,
  ) {
    return this.paginated(
      (page) =>
        this.request<GitLabDiff[]>(
          'GET',
          `${this.projectPath(project)}/merge_requests/${encodeURIComponent(String(iid))}/diffs`,
          {
            searchParams: { page, per_page: this.effectivePageSize },
            serverUrl,
            signal,
          },
        ),
      this.limits.maxChangedFiles,
    )
  }

  mergeRequest(
    project: string,
    iid: number,
    serverUrl?: string,
    signal?: AbortSignal,
  ) {
    return this.request<GitLabMergeRequest>(
      'GET',
      `${this.projectPath(project)}/merge_requests/${encodeURIComponent(String(iid))}`,
      { serverUrl, signal },
    )
  }

  issues(
    project: string,
    options: {
      updatedAfter?: string
      serverUrl?: string
      signal?: AbortSignal
    } = {},
  ) {
    return this.paginated((page) =>
      this.request<GitLabIssue[]>(
        'GET',
        `${this.projectPath(project)}/issues`,
        {
          serverUrl: options.serverUrl,
          searchParams: {
            state: 'closed',
            confidential: false,
            order_by: 'updated_at',
            sort: 'desc',
            ...(options.updatedAfter
              ? { updated_after: options.updatedAfter }
              : {}),
            page,
            per_page: this.effectivePageSize,
          },
          signal: options.signal,
        },
      ),
    )
  }

  commit(
    project: string,
    ref: string,
    serverUrl?: string,
    signal?: AbortSignal,
  ) {
    return this.request<GitLabCommit>(
      'GET',
      `${this.projectPath(project)}/repository/commits/${encodeURIComponent(ref)}`,
      { serverUrl, signal },
    )
  }

  tag(project: string, name: string, serverUrl?: string, signal?: AbortSignal) {
    return this.request<GitLabTag>(
      'GET',
      `${this.projectPath(project)}/repository/tags/${encodeURIComponent(name)}`,
      { serverUrl, signal },
    )
  }

  releases(project: string, serverUrl?: string) {
    return this.paginated((page) =>
      this.request<GitLabRelease[]>(
        'GET',
        `${this.projectPath(project)}/releases`,
        { searchParams: { page, per_page: this.effectivePageSize }, serverUrl },
      ),
    )
  }

  createRelease(
    project: string,
    body: {
      name?: string
      tag_name: string
      description?: string
      ref?: string
    },
    serverUrl?: string,
  ) {
    return this.request<GitLabRelease>(
      'POST',
      `${this.projectPath(project)}/releases`,
      { body, serverUrl },
    )
  }

  updateRelease(
    project: string,
    tag: string,
    body: { name?: string; description?: string },
    serverUrl?: string,
  ) {
    return this.request<GitLabRelease>(
      'PUT',
      `${this.projectPath(project)}/releases/${encodeURIComponent(tag)}`,
      { body, serverUrl },
    )
  }

  releaseAssetLinks(
    project: string,
    tag: string,
    signal?: AbortSignal,
    serverUrl?: string,
  ) {
    return this.paginated((page) =>
      this.request<GitLabReleaseAssetLink[]>(
        'GET',
        `${this.projectPath(project)}/releases/${encodeURIComponent(tag)}/assets/links`,
        {
          searchParams: { page, per_page: this.effectivePageSize },
          serverUrl,
          signal,
        },
      ),
    )
  }

  async genericPackages(
    project: string,
    packageName: string,
    packageVersion: string,
    signal?: AbortSignal,
    serverUrl?: string,
  ): Promise<GitLabPackage[]> {
    const packages = await this.paginated((page) =>
      this.request<GitLabPackage[]>(
        'GET',
        `${this.projectPath(project)}/packages`,
        {
          searchParams: {
            package_type: 'generic',
            package_name: packageName,
            package_version: packageVersion,
            page,
            per_page: this.effectivePageSize,
          },
          serverUrl,
          signal,
        },
      ),
    )
    return packages.filter(
      (pkg) =>
        pkg.id !== undefined &&
        (pkg.package_type === undefined || pkg.package_type === 'generic') &&
        pkg.name === packageName &&
        pkg.version === packageVersion,
    )
  }

  packageFiles(
    project: string,
    packageId: number,
    signal?: AbortSignal,
    serverUrl?: string,
  ) {
    return this.paginated((page) =>
      this.request<GitLabPackageFile[]>(
        'GET',
        `${this.projectPath(project)}/packages/${encodeURIComponent(String(packageId))}/package_files`,
        {
          searchParams: { page, per_page: this.effectivePageSize },
          serverUrl,
          signal,
        },
      ),
    )
  }

  deletePackageFile(
    project: string,
    packageId: number,
    packageFileId: number,
    signal?: AbortSignal,
    serverUrl?: string,
  ) {
    return this.request<void>(
      'DELETE',
      `${this.projectPath(project)}/packages/${encodeURIComponent(String(packageId))}/package_files/${encodeURIComponent(String(packageFileId))}`,
      { notFound: 'return-undefined', serverUrl, signal },
    )
  }

  deleteReleaseAssetLink(
    project: string,
    tag: string,
    linkId: number,
    signal?: AbortSignal,
    serverUrl?: string,
  ) {
    return this.request<void>(
      'DELETE',
      `${this.projectPath(project)}/releases/${encodeURIComponent(tag)}/assets/links/${encodeURIComponent(String(linkId))}`,
      { notFound: 'return-undefined', serverUrl, signal },
    )
  }

  createReleaseAssetLink(
    project: string,
    tag: string,
    body: {
      name: string
      url: string
      link_type: 'package'
      direct_asset_path?: string
    },
    signal?: AbortSignal,
    serverUrl?: string,
  ) {
    return this.request<GitLabReleaseAssetLink>(
      'POST',
      `${this.projectPath(project)}/releases/${encodeURIComponent(tag)}/assets/links`,
      { body, serverUrl, signal },
    )
  }
}
