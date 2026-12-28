import {
  formatErrorMessage,
  type Logger,
  noopLogger,
  type Repository,
  trimTrailingSlashes,
} from '@release-drafter/core'
import {
  type BoundedPageInfo,
  createAbortError,
  mapConcurrent,
  paginateBounded,
  readBoundedBody,
  redactToken,
} from '@release-drafter/core/adapter'
import type {
  Fetch,
  RestAdapterLimits,
  RestAdapterOptions,
  RestForgeProfile,
} from './types.ts'

export { mapConcurrent }

export const defaultRestAdapterLimits: RestAdapterLimits = {
  timeoutMs: 10_000,
  uploadTimeoutMs: 300_000,
  maxResponseBytes: 2 * 1024 * 1024,
  maxComparisonBytes: 10 * 1024 * 1024,
  maxComparisonCommits: 499,
  maxPages: 20,
  pageSize: 50,
  maxItemsPerList: 1_000,
  maxChangedFiles: 1_000,
  maxRequestsPerOperation: 500,
  concurrency: 4,
}

export class RestHttpError extends Error {
  readonly status: number
  readonly headers: Record<string, string>

  constructor(
    message: string,
    status: number,
    headers: Record<string, string>,
  ) {
    super(message)
    this.name = 'RestHttpError'
    this.status = status
    this.headers = headers
  }
}

export class RequestBudget {
  private used = 0

  constructor(private readonly maximum: number) {}

  take() {
    this.ensureAvailable(1)
    this.used += 1
  }

  ensureAvailable(requests: number) {
    if (!Number.isSafeInteger(requests) || requests < 0) {
      throw new Error('REST request reservation must be a non-negative integer')
    }
    if (this.used + requests > this.maximum) {
      throw new Error(
        `REST request limit of ${this.maximum} cannot satisfy ${requests} more requests for one operation`,
      )
    }
  }
}

const deriveApiUrl = (
  profile: RestForgeProfile,
  options: RestAdapterOptions,
  repository: Repository,
) => {
  if (options.apiUrl) return trimTrailingSlashes(options.apiUrl)
  const serverUrl = options.serverUrl ?? repository.serverUrl
  return `${trimTrailingSlashes(serverUrl)}${profile.apiPath}`
}

export class RestClient {
  readonly limits: RestAdapterLimits
  readonly logger: Logger
  private readonly fetch: Fetch
  private readonly token: string

  constructor(
    private readonly profile: RestForgeProfile,
    private readonly options: RestAdapterOptions,
  ) {
    if (!options.token.trim())
      throw new Error('REST authentication token is required')
    this.fetch = options.fetch ?? globalThis.fetch
    if (typeof this.fetch !== 'function') {
      throw new Error('An injected native fetch implementation is required')
    }
    this.token = options.token
    this.logger = options.logger ?? noopLogger
    this.limits = { ...defaultRestAdapterLimits, ...options.limits }
    for (const [name, value] of Object.entries(this.limits)) {
      if (!Number.isSafeInteger(value) || value <= 0) {
        throw new Error(`${name} must be a positive safe integer`)
      }
    }
  }

  newBudget(maximum = this.limits.maxRequestsPerOperation) {
    return new RequestBudget(maximum)
  }

  url(repository: Repository, path: string) {
    return `${deriveApiUrl(this.profile, this.options, repository)}${path}`
  }

  private async executeRequest<T>(params: {
    repository: Repository
    path: string
    budget: RequestBudget
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE'
    query?: Record<string, string | number | boolean | undefined>
    headers?: Record<string, string>
    body?: string | FormData
    timeoutMs: number
    maxBytes?: number
    notFound?: 'return-undefined' | 'throw'
    signal?: AbortSignal
  }): Promise<{ data: T; headers: Headers; status: number } | undefined> {
    if (params.signal?.aborted) {
      throw createAbortError(params.signal)
    }
    params.budget.take()
    const url = new URL(this.url(params.repository, params.path))
    for (const [name, value] of Object.entries(params.query ?? {})) {
      if (value !== undefined) url.searchParams.set(name, String(value))
    }
    const timeoutController = new AbortController()
    const timeout = setTimeout(
      () => timeoutController.abort(),
      params.timeoutMs,
    )
    const requestSignal = params.signal
      ? AbortSignal.any([timeoutController.signal, params.signal])
      : timeoutController.signal
    const maxBytes = params.maxBytes ?? this.limits.maxResponseBytes
    try {
      const response = await this.fetch(url, {
        method: params.method,
        signal: requestSignal,
        headers: {
          Accept: 'application/json',
          Authorization: this.profile.authHeader(this.token),
          ...params.headers,
        },
        ...(params.body === undefined ? {} : { body: params.body }),
      })
      const bytes = await readBoundedBody(response, maxBytes, 'REST')
      const text = new TextDecoder().decode(bytes)
      if (response.status === 404 && params.notFound === 'return-undefined') {
        return undefined
      }
      if (!response.ok) {
        const safeBody = redactToken(text, this.token).slice(0, 500)
        throw new RestHttpError(
          `REST ${params.method} request failed with ${response.status}${safeBody ? `: ${safeBody}` : ''}`,
          response.status,
          Object.fromEntries(response.headers.entries()),
        )
      }
      if (!text) {
        return {
          data: undefined as T,
          headers: response.headers,
          status: response.status,
        }
      }
      try {
        return {
          data: JSON.parse(text) as T,
          headers: response.headers,
          status: response.status,
        }
      } catch (error) {
        throw new Error(
          `REST ${params.method} response was not valid JSON: ${redactToken(formatErrorMessage(error), this.token)}`,
        )
      }
    } catch (error) {
      if (error instanceof RestHttpError) throw error
      if (params.signal?.aborted && !timeoutController.signal.aborted) {
        throw createAbortError(params.signal)
      }
      const timedOut = timeoutController.signal.aborted
      const detail = redactToken(formatErrorMessage(error), this.token)
      if (detail.startsWith('REST ')) throw new Error(detail)
      throw new Error(
        timedOut
          ? `REST ${params.method} request timed out after ${params.timeoutMs}ms`
          : `REST ${params.method} request failed: ${detail}`,
      )
    } finally {
      clearTimeout(timeout)
    }
  }

  async requestJson<T>(params: {
    repository: Repository
    path: string
    budget: RequestBudget
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
    query?: Record<string, string | number | boolean | undefined>
    body?: unknown
    maxBytes?: number
    notFound?: 'return-undefined' | 'throw'
    signal?: AbortSignal
  }): Promise<{ data: T; headers: Headers } | undefined> {
    const result = await this.executeRequest<T>({
      repository: params.repository,
      path: params.path,
      budget: params.budget,
      method: params.method ?? 'GET',
      query: params.query,
      headers:
        params.body === undefined
          ? undefined
          : { 'Content-Type': 'application/json' },
      body: params.body === undefined ? undefined : JSON.stringify(params.body),
      timeoutMs: this.limits.timeoutMs,
      maxBytes: params.maxBytes,
      notFound: params.notFound,
      signal: params.signal,
    })
    return result ? { data: result.data, headers: result.headers } : undefined
  }

  async uploadFormData<T>(params: {
    repository: Repository
    path: string
    budget: RequestBudget
    query?: Record<string, string | number | boolean | undefined>
    formData: FormData
    maxBytes?: number
    signal?: AbortSignal
  }): Promise<{ data: T; headers: Headers; status: number }> {
    return (await this.executeRequest<T>({
      repository: params.repository,
      path: params.path,
      budget: params.budget,
      method: 'POST',
      query: params.query,
      body: params.formData,
      timeoutMs: this.limits.uploadTimeoutMs,
      maxBytes: params.maxBytes,
      signal: params.signal,
    })) as { data: T; headers: Headers; status: number }
  }

  async paginate<T>(params: {
    repository: Repository
    path: string
    budget: RequestBudget
    query?: Record<string, string | number | boolean | undefined>
    maxItems?: number
    pageSize?: number
    allowTotalChange?: boolean
    signal?: AbortSignal
    shouldStop?: (
      items: readonly T[],
      allItems: readonly T[],
      pageInfo: BoundedPageInfo,
    ) => boolean
  }): Promise<T[]> {
    const maximum = params.maxItems ?? this.limits.maxItemsPerList
    const pageSize = params.pageSize ?? this.limits.pageSize
    if (!Number.isSafeInteger(pageSize) || pageSize <= 0) {
      throw new Error(
        'REST pagination page size must be a positive safe integer',
      )
    }
    const pagination = this.profile.response.pagination
    return paginateBounded({
      label: 'REST',
      maxPages: this.limits.maxPages,
      maxItems: maximum,
      pageSize,
      allowTotalChange: params.allowTotalChange,
      shouldStop: params.shouldStop,
      fetchPage: async (page) => {
        const response = await this.requestJson<T[]>({
          repository: params.repository,
          path: params.path,
          budget: params.budget,
          signal: params.signal,
          query: {
            ...params.query,
            [pagination.pageParameter]: page,
            [pagination.limitParameter]: pageSize,
          },
        })
        if (!response || !Array.isArray(response.data)) {
          throw new Error('REST paginated response was not an array')
        }
        return {
          items: response.data,
          totalHeader: response.headers.get(pagination.totalCountHeader),
        }
      },
    })
  }
}
