import { openAsBlob } from 'node:fs'
import {
  createAbortError,
  formatErrorMessage,
  type Logger,
  noopLogger,
  paginateBounded,
  parseRateLimitDelayMs,
  readBoundedBody,
  type Repository,
  redactToken,
  trimTrailingSlashes,
  waitWithAbort,
} from '@release-drafter/core'
import type { GitLabAdapterLimits, GitLabAdapterOptions } from './types.ts'

type HeadersRecord = Record<string, string>
type Expanded<T> = { data: T; headers: HeadersRecord; status: number }
type RequestBudget = { used: number; maximum: number }
type RequestOptions = {
  body?: Record<string, unknown>
  maxBytes?: number
  notFound?: 'return-undefined' | 'throw'
  searchParams?: Record<string, unknown>
  signal?: AbortSignal
}

export class GitLabHttpError extends Error {
  readonly status: number
  readonly headers: HeadersRecord

  constructor(message: string, status: number, headers: HeadersRecord) {
    super(message)
    this.name = 'GitLabHttpError'
    this.status = status
    this.headers = headers
  }
}

type GitLabUser = {
  username?: string
  name?: string
  web_url?: string
  bot?: boolean
}
export type GitLabCommit = {
  id?: string
  title?: string
  message?: string
  author_name?: string
  author_email?: string
  authored_date?: string
  committed_date?: string
  created_at?: string
  web_url?: string
  parent_ids?: string[] | null
}
export type GitLabMergeRequest = {
  iid?: number
  project_id?: number
  source_project_id?: number
  target_project_id?: number
  title?: string
  description?: string | null
  state?: string
  merged_at?: string | null
  target_branch?: string
  source_branch?: string
  web_url?: string
  author?: GitLabUser | null
  labels?: Array<string | { name?: string }> | null
  sha?: string
  merge_commit_sha?: string | null
  squash_commit_sha?: string | null
  changes_count?: string
  first_contribution?: boolean
}
export type GitLabIssue = {
  iid?: number
  project_id?: number
  title?: string
  description?: string | null
  state?: string
  confidential?: boolean
  created_at?: string | null
  closed_at?: string | null
  web_url?: string
  author?: GitLabUser | null
  labels?: Array<string | { name?: string }> | null
}
type GitLabDiff = { old_path?: string; new_path?: string }
export type GitLabRelease = {
  name?: string | null
  tag_name?: string
  description?: string | null
  created_at?: string
  released_at?: string | null
  upcoming_release?: boolean | null
  commit?: GitLabCommit | null
  tag_path?: string
  _links?: { self?: string; edit_url?: string }
}
export type GitLabReleaseAssetLink = {
  id?: number
  name?: string | null
  url?: string | null
  direct_asset_path?: string | null
  direct_asset_url?: string | null
  link_type?: string | null
}
export type GitLabPackage = {
  id?: number
  name?: string | null
  version?: string | null
  package_type?: string | null
}
export type GitLabPackageFile = {
  id?: number
  file_name?: string | null
}
type GitLabTag = { commit?: GitLabCommit | null }
export type GitLabProjectDetails = {
  id?: number
  default_branch?: string
}
type CachedProjectDetails = {
  promise: Promise<Expanded<GitLabProjectDetails>>
  controller: AbortController
  activeWaiters: number
  settled: boolean
}
export type GitLabProjectDetailsCache = Map<string, CachedProjectDetails>
type GitLabComparison = {
  commits?: GitLabCommit[]
  compare_timeout?: boolean
  compare_same_ref?: boolean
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

class GitLabAttemptError extends Error {
  readonly retryable: boolean

  constructor(message: string, retryableError: boolean) {
    super(message)
    this.name = 'GitLabAttemptError'
    this.retryable = retryableError
  }
}

const hasNextPage = (response: Expanded<unknown[]>) =>
  Boolean(response.headers['x-next-page']?.trim()) ||
  /rel="next"/.test(response.headers.link ?? '')

const GITLAB_MAX_PAGE_SIZE = 100
const MAX_PROJECT_DETAILS_CACHE_SIZE = 1_000

export class GitLabClient {
  readonly limits: GitLabAdapterLimits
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
  }

  budget(maximum = this.limits.maxRequestsPerOperation): RequestBudget {
    return { used: 0, maximum }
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
    if (params.signal?.aborted) {
      throw createAbortError(params.signal)
    }
    params.budget.used += 1
    if (params.budget.used > params.budget.maximum) {
      throw new Error(
        `GitLab request limit of ${params.budget.maximum} was exceeded for one operation`,
      )
    }
    const timeoutController = new AbortController()
    const timeout = setTimeout(
      () => timeoutController.abort(),
      params.timeoutMs,
    )
    const signal = params.signal
      ? AbortSignal.any([timeoutController.signal, params.signal])
      : timeoutController.signal
    try {
      const response = await this.fetch(params.url, {
        method: params.method,
        redirect: 'manual',
        signal,
        headers: {
          Accept: 'application/json',
          'PRIVATE-TOKEN': this.token,
          ...params.headers,
        },
        ...(params.body === undefined ? {} : { body: params.body }),
      })
      const maximum = params.maxBytes ?? this.limits.maxResponseBytes
      const bytes = await readBoundedBody(response, maximum, 'GitLab')
      const text = new TextDecoder().decode(bytes)
      const headers = Object.fromEntries(response.headers.entries())
      if (response.status === 404 && params.notFound === 'return-undefined') {
        return {
          notFound: true,
          text,
          headers,
          status: response.status,
        }
      }
      if (!response.ok) {
        const metadata = requestMetadataFromRecord(headers)
        const safeBody = redactToken(text, this.token).slice(0, 500)
        const detail = [safeBody, metadata].filter(Boolean).join(' | ')
        throw new GitLabHttpError(
          `GitLab ${params.method} request failed with ${response.status}${detail ? `: ${detail}` : ''}`,
          response.status,
          headers,
        )
      }
      return { text, headers, status: response.status }
    } catch (error) {
      if (error instanceof GitLabHttpError) throw error
      if (params.signal?.aborted && !timeoutController.signal.aborted) {
        throw createAbortError(params.signal)
      }
      const detail = redactToken(formatErrorMessage(error), this.token)
      if (detail.startsWith('GitLab ')) throw new Error(detail)
      const timedOut = timeoutController.signal.aborted
      throw new GitLabAttemptError(
        timedOut
          ? `GitLab ${params.method} request timed out after ${params.timeoutMs}ms`
          : `GitLab ${params.method} request failed: ${detail}`,
        !timedOut,
      )
    } finally {
      clearTimeout(timeout)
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
        const data = result.text ? (JSON.parse(result.text) as T) : (null as T)
        return {
          data,
          headers: result.headers,
          status: result.status,
        }
      } catch (error) {
        if (error instanceof GitLabHttpError) {
          if (retryable(error.status) && attempt < retries) {
            attemptError = error
            const rateLimitDelay = parseRateLimitDelayMs(
              error.headers,
              error.status,
            )
            retryWaitMs =
              rateLimitDelay !== undefined
                ? Math.min(rateLimitDelay, this.limits.maxRetryDelayMs)
                : Math.min(
                    this.limits.retryBaseDelayMs * 2 ** attempt,
                    this.limits.maxRetryDelayMs,
                  )
            const metadata = requestMetadataFromRecord(error.headers)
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
    if (signal?.aborted) {
      return Promise.reject(createAbortError(signal))
    }
    const cacheKey = `${this.apiUrl}\0${this.projectPath(project)}`
    let entry = this.projectDetailsCache.get(cacheKey)
    if (!entry) {
      if (this.projectDetailsCache.size >= MAX_PROJECT_DETAILS_CACHE_SIZE) {
        const oldestKey = this.projectDetailsCache.keys().next().value
        if (oldestKey !== undefined) this.projectDetailsCache.delete(oldestKey)
      }
      const controller = new AbortController()
      const created: CachedProjectDetails = {
        controller,
        activeWaiters: 0,
        settled: false,
        promise: Promise.resolve(undefined as never),
      }
      created.promise = this.request<GitLabProjectDetails>(
        'GET',
        this.projectPath(project),
        budget,
        { signal: controller.signal },
      ).then(
        (response) => {
          created.settled = true
          return response
        },
        (error: unknown) => {
          created.settled = true
          if (this.projectDetailsCache.get(cacheKey) === created) {
            this.projectDetailsCache.delete(cacheKey)
          }
          throw error
        },
      )
      // Prevent an unhandled rejection if all waiters abort before settlement.
      void created.promise.catch(() => {})
      this.projectDetailsCache.set(cacheKey, created)
      entry = created
    }
    if (entry.settled) {
      return entry.promise
    }
    entry.activeWaiters += 1
    if (!signal) {
      return entry.promise
    }
    return new Promise<Expanded<GitLabProjectDetails>>((resolve, reject) => {
      const cleanup = () => {
        signal.removeEventListener('abort', onAbort)
      }
      const onAbort = () => {
        cleanup()
        entry.activeWaiters -= 1
        if (entry.activeWaiters === 0 && !entry.settled) {
          entry.controller.abort(signal.reason)
        }
        reject(createAbortError(signal))
      }
      signal.addEventListener('abort', onAbort, { once: true })
      entry.promise.then(
        (response) => {
          cleanup()
          resolve(response)
        },
        (error: unknown) => {
          cleanup()
          reject(error)
        },
      )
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
    const pageSize = Math.min(GITLAB_MAX_PAGE_SIZE, this.limits.pageSize, limit)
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
    pageSize = this.limits.pageSize,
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

  diffs(project: string, iid: number, budget: RequestBudget) {
    return this.paginated(
      (page) =>
        this.request<GitLabDiff[]>(
          'GET',
          `${this.projectPath(project)}/merge_requests/${encodeURIComponent(String(iid))}/diffs`,
          budget,
          { searchParams: { page, per_page: this.limits.pageSize } },
        ),
      this.limits.maxChangedFiles,
    )
  }

  mergeRequest(project: string, iid: number, budget: RequestBudget) {
    return this.request<GitLabMergeRequest>(
      'GET',
      `${this.projectPath(project)}/merge_requests/${encodeURIComponent(String(iid))}`,
      budget,
    )
  }

  issues(
    project: string,
    budget: RequestBudget,
    options: { updatedAfter?: string } = {},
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
            per_page: this.limits.pageSize,
          },
        },
      ),
    )
  }

  commit(project: string, ref: string, budget: RequestBudget) {
    return this.request<GitLabCommit>(
      'GET',
      `${this.projectPath(project)}/repository/commits/${encodeURIComponent(ref)}`,
      budget,
    )
  }

  tag(project: string, name: string, budget: RequestBudget) {
    return this.request<GitLabTag>(
      'GET',
      `${this.projectPath(project)}/repository/tags/${encodeURIComponent(name)}`,
      budget,
    )
  }

  releases(project: string, budget: RequestBudget) {
    return this.paginated((page) =>
      this.request<GitLabRelease[]>(
        'GET',
        `${this.projectPath(project)}/releases`,
        budget,
        { searchParams: { page, per_page: this.limits.pageSize } },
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
            searchParams: { page, per_page: this.limits.pageSize },
            signal,
          },
        ),
      this.limits.maxItemsPerList,
      this.limits.pageSize,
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
              per_page: this.limits.pageSize,
            },
            signal,
          },
        ),
      this.limits.maxItemsPerList,
      this.limits.pageSize,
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
            searchParams: { page, per_page: this.limits.pageSize },
            signal,
          },
        ),
      this.limits.maxItemsPerList,
      this.limits.pageSize,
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
