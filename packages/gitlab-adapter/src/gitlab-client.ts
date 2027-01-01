import { openAsBlob } from 'node:fs'
import {
  type Logger,
  noopLogger,
  type Repository,
  trimTrailingSlashes,
} from '@release-drafter/core'
import {
  computeRetryDelayMs,
  createAbortError,
  executeHttpRequest,
  ForgeHttpError,
  ForgeTransportError,
  paginateBounded,
  parseRateLimitDelayMs,
  redactToken,
  resolveAdapterLimits,
  waitWithAbort,
} from '@release-drafter/core/adapter'
import { GITLAB_RELEASE_ASSETS_PACKAGE_NAME } from './package-naming.ts'
import {
  defaultGitLabAdapterLimits,
  type GitLabAdapterLimits,
  type GitLabAdapterOptions,
  type GitLabCommit,
  type GitLabMergeRequest,
  type GitLabProjectDetails,
  type GitLabReleaseAssetLink,
  type GitLabTag,
} from './types.ts'

type HeadersRecord = Record<string, string>
type Expanded<T> = { data: T; headers: HeadersRecord; status: number }
type CallOptions = {
  serverUrl?: string
  signal?: AbortSignal
}
type RequestOptions = CallOptions & {
  body?: Record<string, unknown>
  notFound?: 'return-undefined' | 'throw'
  searchParams?: Record<string, unknown>
}
type PaginatedOptions = CallOptions & {
  searchParams?: Record<string, unknown>
  maxItems?: number
  pageSize?: number
  overflowMessage?: string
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
  readonly limits: GitLabAdapterLimits
  readonly effectivePageSize: number
  readonly logger: Logger
  private readonly fetch: typeof globalThis.fetch
  private readonly configuredApiUrl?: string
  private readonly configuredServerUrl?: string
  private readonly token: string

  constructor(options: GitLabAdapterOptions) {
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
    this.token = options.token
    this.logger = options.logger ?? noopLogger
    this.limits = resolveAdapterLimits(
      defaultGitLabAdapterLimits,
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
      this.configuredServerUrl ?? serverUrl ?? 'https://gitlab.com',
    )
    return `${host}/api/v4`
  }

  forProject(project: string, serverUrl?: string): GitLabProjectClient {
    return new GitLabProjectClient(this, project, serverUrl)
  }

  forRepository(repository: Repository): GitLabProjectClient {
    return this.forProject(
      `${repository.owner}/${repository.name}`,
      repository.serverUrl,
    )
  }

  private projectPath(project: string) {
    return `projects/${encodeURIComponent(project)}`
  }

  genericPackageUrl(
    project: string,
    packageVersion: string,
    fileName: string,
    serverUrl?: string,
  ): string {
    return `${this.apiUrl(serverUrl)}/${this.projectPath(project)}/packages/generic/${encodeURIComponent(GITLAB_RELEASE_ASSETS_PACKAGE_NAME)}/${encodeURIComponent(packageVersion)}/${encodeURIComponent(fileName)}`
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
    const result = await executeHttpRequest({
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
      headers: result.headers,
      status: result.status,
    }
  }

  async request<T>(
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
            retryWaitMs = computeRetryDelayMs({
              attempt,
              retryAfterMs: rateLimitDelay,
              baseDelayMs: this.limits.retryBaseDelayMs,
              maxDelayMs: this.limits.maxRetryDelayMs,
              backoff: 'exponential',
            })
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
          retryWaitMs = computeRetryDelayMs({
            attempt,
            retryAfterMs: undefined,
            baseDelayMs: this.limits.retryBaseDelayMs,
            maxDelayMs: this.limits.maxRetryDelayMs,
            backoff: 'exponential',
          })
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

  paginated<T>(endpoint: string, options: PaginatedOptions = {}) {
    const pageSize = options.pageSize ?? this.effectivePageSize
    return paginateBounded({
      label: 'GitLab',
      maxPages: this.limits.maxPages,
      maxItems: options.maxItems ?? this.limits.maxItemsPerList,
      pageSize,
      overflowMessage: options.overflowMessage,
      fetchPage: async (page) => {
        const response = await this.request<T[]>('GET', endpoint, {
          serverUrl: options.serverUrl,
          signal: options.signal,
          searchParams: { ...options.searchParams, page, per_page: pageSize },
        })
        return {
          items: response.data,
          totalHeader: response.headers['x-total'],
          hasNextPage: hasNextPage(response),
        }
      },
    })
  }
}

export class GitLabProjectClient {
  private readonly basePath: string

  constructor(
    private readonly client: GitLabClient,
    private readonly project: string,
    private readonly serverUrl?: string,
  ) {
    this.basePath = `projects/${encodeURIComponent(project)}`
  }

  get limits(): GitLabAdapterLimits {
    return this.client.limits
  }

  get effectivePageSize(): number {
    return this.client.effectivePageSize
  }

  get logger(): Logger {
    return this.client.logger
  }

  private endpoint(path: string) {
    return path ? `${this.basePath}/${path.replace(/^\/+/, '')}` : this.basePath
  }

  request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    options: Omit<RequestOptions, 'serverUrl'> = {},
  ): Promise<Expanded<T>> {
    return this.client.request<T>(method, this.endpoint(path), {
      ...options,
      serverUrl: this.serverUrl,
    })
  }

  paginated<T>(
    path: string,
    options: Omit<PaginatedOptions, 'serverUrl'> = {},
  ) {
    return this.client.paginated<T>(this.endpoint(path), {
      ...options,
      serverUrl: this.serverUrl,
    })
  }

  genericPackageUrl(packageVersion: string, fileName: string): string {
    return this.client.genericPackageUrl(
      this.project,
      packageVersion,
      fileName,
      this.serverUrl,
    )
  }

  uploadGenericPackageFile(params: {
    packageVersion: string
    fileName: string
    file: string
    signal?: AbortSignal
  }) {
    return this.client.uploadGenericPackageFile({
      project: this.project,
      serverUrl: this.serverUrl,
      ...params,
    })
  }

  projectDetails(
    signal?: AbortSignal,
  ): Promise<Expanded<GitLabProjectDetails>> {
    return this.request<GitLabProjectDetails>('GET', '', { signal })
  }

  mergeRequest(iid: number, signal?: AbortSignal) {
    return this.request<GitLabMergeRequest>(
      'GET',
      `merge_requests/${encodeURIComponent(String(iid))}`,
      { signal },
    )
  }

  commit(ref: string, signal?: AbortSignal) {
    return this.request<GitLabCommit>(
      'GET',
      `repository/commits/${encodeURIComponent(ref)}`,
      { signal },
    )
  }

  tag(name: string, signal?: AbortSignal) {
    return this.request<GitLabTag>(
      'GET',
      `repository/tags/${encodeURIComponent(name)}`,
      { signal },
    )
  }

  releaseAssetLinks(tag: string, signal?: AbortSignal) {
    return this.paginated<GitLabReleaseAssetLink>(
      `releases/${encodeURIComponent(tag)}/assets/links`,
      { signal },
    )
  }

  deleteReleaseAssetLink(tag: string, linkId: number, signal?: AbortSignal) {
    return this.request<void>(
      'DELETE',
      `releases/${encodeURIComponent(tag)}/assets/links/${encodeURIComponent(String(linkId))}`,
      { signal, notFound: 'return-undefined' },
    )
  }
}
