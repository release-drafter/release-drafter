import { openAsBlob } from 'node:fs'
import {
  formatErrorMessage,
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
  RequestBudget,
  redactToken,
  waitWithAbort,
} from '@release-drafter/core/adapter'
import {
  type GitLabProjectDetailsCache,
  getOrLoadProjectDetails,
} from './project-details-cache.ts'
import type {
  GitLabAdapterLimits,
  GitLabAdapterOptions,
  GitLabCommit,
  GitLabComparison,
  GitLabDiff,
  GitLabIssue,
  GitLabMergeRequest,
  GitLabPackage,
  GitLabPackageFile,
  GitLabProjectDetails,
  GitLabRelease,
  GitLabReleaseAssetLink,
  GitLabTag,
} from './types.ts'

type HeadersRecord = Record<string, string>
type Expanded<T> = { data: T; headers: HeadersRecord; status: number }
type RequestOptions = {
  body?: Record<string, unknown>
  maxBytes?: number
  notFound?: 'return-undefined' | 'throw'
  searchParams?: Record<string, unknown>
  signal?: AbortSignal
}

export class GitLabHttpError extends ForgeHttpError {
  constructor(message: string, status: number, headers: HeadersRecord) {
    super(message, status, headers)
    this.name = 'GitLabHttpError'
  }
}

export type { GitLabProjectDetailsCache } from './project-details-cache.ts'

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

class GitLabAttemptError extends ForgeTransportError {
  constructor(message: string, retryableError: boolean, timedOut = false) {
    super(message, timedOut, retryableError)
    this.name = 'GitLabAttemptError'
  }
}

const hasNextPage = (response: Expanded<unknown[]>) =>
  Boolean(response.headers['x-next-page']?.trim())

const GITLAB_MAX_PAGE_SIZE = 100

export class GitLabClient {
  readonly limits: GitLabAdapterLimits
  readonly effectivePageSize: number
  readonly logger: Logger
  private readonly fetch: typeof globalThis.fetch
  private readonly apiUrl: string
  private readonly token: string
  private readonly projectDetailsCache: GitLabProjectDetailsCache

  constructor(
    options: GitLabAdapterOptions & {
      defaults: GitLabAdapterLimits
      projectDetailsCache?: GitLabProjectDetailsCache
    },
    repository: Repository,
  ) {
    if (!options.token.trim())
      throw new Error('GitLab authentication token is required')
    this.fetch = options.fetch ?? globalThis.fetch
    if (typeof this.fetch !== 'function')
      throw new Error('An injected native fetch implementation is required')
    const host = trimTrailingSlashes(
      options.serverUrl ?? repository.serverUrl ?? 'https://gitlab.com',
    )
    this.apiUrl = trimTrailingSlashes(options.apiUrl ?? `${host}/api/v4`)
    this.token = options.token
    this.logger = options.logger ?? noopLogger
    this.projectDetailsCache = options.projectDetailsCache ?? new Map()
    this.limits = { ...options.defaults, ...options.limits }
    for (const [name, value] of Object.entries(this.limits)) {
      if (
        !Number.isSafeInteger(value) ||
        value < (name === 'retries' ? 0 : 1)
      ) {
        throw new Error(
          `${name} must be ${name === 'retries' ? 'a non-negative' : 'a positive'} safe integer`,
        )
      }
    }
    this.effectivePageSize = Math.min(
      this.limits.pageSize,
      GITLAB_MAX_PAGE_SIZE,
    )
  }

  budget(maximum = this.limits.maxRequestsPerOperation): RequestBudget {
    return new RequestBudget(maximum, 'GitLab', (limit, requests) =>
      requests === 1
        ? `GitLab request limit of ${limit} was exceeded for one operation`
        : `GitLab request limit of ${limit} cannot satisfy ${requests} more requests for one operation`,
    )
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
  ): string {
    return `${this.apiUrl}/${this.projectPath(project)}/packages/generic/${encodeURIComponent(packageName)}/${encodeURIComponent(packageVersion)}/${encodeURIComponent(fileName)}`
  }

  private async executeAttempt(params: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE'
    url: URL
    budget: RequestBudget
    headers?: Record<string, string>
    body?: string | Blob
    timeoutMs: number
    maxBytes?: number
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
      budget: params.budget,
      timeoutMs: params.timeoutMs,
      maxBytes: params.maxBytes ?? this.limits.maxResponseBytes,
      notFound: params.notFound,
      signal: params.signal,
      formatErrorMetadata: requestMetadataFromRecord,
      createHttpError: (message, status, headers) =>
        new GitLabHttpError(message, status, headers),
      createTransportError: (message, timedOut) =>
        new GitLabAttemptError(message, !timedOut, timedOut),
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
    budget: RequestBudget,
    options: RequestOptions = {},
  ): Promise<Expanded<T>> {
    if (options.signal?.aborted) {
      throw createAbortError(options.signal)
    }
    const url = new URL(`${this.apiUrl}/${endpoint.replace(/^\/+/, '')}`)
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
          budget,
          headers:
            body === undefined ? {} : { 'Content-Type': 'application/json' },
          body,
          timeoutMs: this.limits.timeoutMs,
          maxBytes: options.maxBytes,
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
          throw new GitLabAttemptError(
            `GitLab ${method} response was not valid JSON`,
            false,
            false,
          )
        }
        return {
          data,
          headers: result.headers,
          status: result.status,
        }
      } catch (error) {
        if (error instanceof GitLabHttpError) {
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
        } else if (error instanceof GitLabAttemptError) {
          if (!error.retryable || attempt >= retries) throw error
          attemptError = error
          retryWaitMs = Math.min(
            this.limits.retryBaseDelayMs * 2 ** attempt,
            this.limits.maxRetryDelayMs,
          )
        } else {
          const detail = redactToken(formatErrorMessage(error), this.token)
          if (detail.startsWith('GitLab ')) throw new Error(detail)
          const failure = new Error(
            `GitLab ${method} request failed: ${detail}`,
          )
          if (attempt >= retries) throw failure
          attemptError = failure
          retryWaitMs = Math.min(
            this.limits.retryBaseDelayMs * 2 ** attempt,
            this.limits.maxRetryDelayMs,
          )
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
    budget: RequestBudget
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
      ),
    )
    const blob = await openAsBlob(params.file)
    const result = await this.executeAttempt({
      method: 'PUT',
      url,
      budget: params.budget,
      body: blob,
      timeoutMs: this.limits.uploadTimeoutMs,
      signal: params.signal,
    })
    return { status: result.status, headers: result.headers }
  }

  projectDetails(
    project: string,
    budget: RequestBudget,
    signal?: AbortSignal,
  ): Promise<Expanded<GitLabProjectDetails>> {
    return getOrLoadProjectDetails({
      cache: this.projectDetailsCache,
      cacheKey: `${this.apiUrl}\0${this.projectPath(project)}`,
      signal,
      load: (abortSignal) =>
        this.request<GitLabProjectDetails>(
          'GET',
          this.projectPath(project),
          budget,
          { signal: abortSignal },
        ),
    })
  }

  repositoryFile(
    project: string,
    path: string,
    ref: string,
    budget: RequestBudget,
  ) {
    return this.request<{ content?: string; encoding?: string }>(
      'GET',
      `${this.projectPath(project)}/repository/files/${encodeURIComponent(path)}`,
      budget,
      { searchParams: { ref } },
    )
  }

  compare(project: string, from: string, to: string, budget: RequestBudget) {
    return this.request<GitLabComparison>(
      'GET',
      `${this.projectPath(project)}/repository/compare`,
      budget,
      {
        searchParams: { from, to },
        maxBytes: this.limits.maxComparisonBytes,
      },
    )
  }

  async associatedMergeRequests(
    project: string,
    sha: string,
    limit: number,
    budget: RequestBudget,
  ) {
    const limitError = `GitLab commit ${sha} has more than the ${limit} associated merge-request limit`
    const pageSize = Math.min(this.effectivePageSize, limit)
    return this.paginated(
      (page) =>
        this.request<GitLabMergeRequest[]>(
          'GET',
          `${this.projectPath(project)}/repository/commits/${encodeURIComponent(sha)}/merge_requests`,
          budget,
          { searchParams: { page, per_page: pageSize } },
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
    allowTotalChange?: boolean,
  ) {
    return paginateBounded({
      label: 'GitLab',
      maxPages: this.limits.maxPages,
      maxItems: maximum,
      pageSize,
      allowTotalChange,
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
    budget: RequestBudget,
    signal?: AbortSignal,
  ) {
    return this.paginated(
      (page) =>
        this.request<GitLabDiff[]>(
          'GET',
          `${this.projectPath(project)}/merge_requests/${encodeURIComponent(String(iid))}/diffs`,
          budget,
          { searchParams: { page, per_page: this.effectivePageSize }, signal },
        ),
      this.limits.maxChangedFiles,
    )
  }

  mergeRequest(
    project: string,
    iid: number,
    budget: RequestBudget,
    signal?: AbortSignal,
  ) {
    return this.request<GitLabMergeRequest>(
      'GET',
      `${this.projectPath(project)}/merge_requests/${encodeURIComponent(String(iid))}`,
      budget,
      { signal },
    )
  }

  issues(
    project: string,
    budget: RequestBudget,
    options: { updatedAfter?: string; signal?: AbortSignal } = {},
  ) {
    return this.paginated((page) =>
      this.request<GitLabIssue[]>(
        'GET',
        `${this.projectPath(project)}/issues`,
        budget,
        {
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
    budget: RequestBudget,
    signal?: AbortSignal,
  ) {
    return this.request<GitLabCommit>(
      'GET',
      `${this.projectPath(project)}/repository/commits/${encodeURIComponent(ref)}`,
      budget,
      { signal },
    )
  }

  tag(
    project: string,
    name: string,
    budget: RequestBudget,
    signal?: AbortSignal,
  ) {
    return this.request<GitLabTag>(
      'GET',
      `${this.projectPath(project)}/repository/tags/${encodeURIComponent(name)}`,
      budget,
      { signal },
    )
  }

  releases(project: string, budget: RequestBudget) {
    return this.paginated((page) =>
      this.request<GitLabRelease[]>(
        'GET',
        `${this.projectPath(project)}/releases`,
        budget,
        { searchParams: { page, per_page: this.effectivePageSize } },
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
    budget: RequestBudget,
  ) {
    return this.request<GitLabRelease>(
      'POST',
      `${this.projectPath(project)}/releases`,
      budget,
      { body },
    )
  }

  updateRelease(
    project: string,
    tag: string,
    body: { name?: string; description?: string },
    budget: RequestBudget,
  ) {
    return this.request<GitLabRelease>(
      'PUT',
      `${this.projectPath(project)}/releases/${encodeURIComponent(tag)}`,
      budget,
      { body },
    )
  }

  releaseAssetLinks(
    project: string,
    tag: string,
    budget: RequestBudget,
    signal?: AbortSignal,
    allowTotalChange?: boolean,
  ) {
    return this.paginated(
      (page) =>
        this.request<GitLabReleaseAssetLink[]>(
          'GET',
          `${this.projectPath(project)}/releases/${encodeURIComponent(tag)}/assets/links`,
          budget,
          {
            searchParams: { page, per_page: this.effectivePageSize },
            signal,
          },
        ),
      this.limits.maxItemsPerList,
      this.effectivePageSize,
      undefined,
      allowTotalChange,
    )
  }

  async genericPackages(
    project: string,
    packageName: string,
    packageVersion: string,
    budget: RequestBudget,
    signal?: AbortSignal,
    allowTotalChange?: boolean,
  ): Promise<GitLabPackage[]> {
    const packages = await this.paginated(
      (page) =>
        this.request<GitLabPackage[]>(
          'GET',
          `${this.projectPath(project)}/packages`,
          budget,
          {
            searchParams: {
              package_type: 'generic',
              package_name: packageName,
              package_version: packageVersion,
              page,
              per_page: this.effectivePageSize,
            },
            signal,
          },
        ),
      this.limits.maxItemsPerList,
      this.effectivePageSize,
      undefined,
      allowTotalChange,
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
    budget: RequestBudget,
    signal?: AbortSignal,
    allowTotalChange?: boolean,
  ) {
    return this.paginated(
      (page) =>
        this.request<GitLabPackageFile[]>(
          'GET',
          `${this.projectPath(project)}/packages/${encodeURIComponent(String(packageId))}/package_files`,
          budget,
          {
            searchParams: { page, per_page: this.effectivePageSize },
            signal,
          },
        ),
      this.limits.maxItemsPerList,
      this.effectivePageSize,
      undefined,
      allowTotalChange,
    )
  }

  deletePackageFile(
    project: string,
    packageId: number,
    packageFileId: number,
    budget: RequestBudget,
    signal?: AbortSignal,
  ) {
    return this.request<void>(
      'DELETE',
      `${this.projectPath(project)}/packages/${encodeURIComponent(String(packageId))}/package_files/${encodeURIComponent(String(packageFileId))}`,
      budget,
      { notFound: 'return-undefined', signal },
    )
  }

  deleteReleaseAssetLink(
    project: string,
    tag: string,
    linkId: number,
    budget: RequestBudget,
    signal?: AbortSignal,
  ) {
    return this.request<void>(
      'DELETE',
      `${this.projectPath(project)}/releases/${encodeURIComponent(tag)}/assets/links/${encodeURIComponent(String(linkId))}`,
      budget,
      { notFound: 'return-undefined', signal },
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
    budget: RequestBudget,
    signal?: AbortSignal,
  ) {
    return this.request<GitLabReleaseAssetLink>(
      'POST',
      `${this.projectPath(project)}/releases/${encodeURIComponent(tag)}/assets/links`,
      budget,
      { body, signal },
    )
  }
}
