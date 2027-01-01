import {
  type Logger,
  noopLogger,
  type Repository,
  trimTrailingSlashes,
} from '@release-drafter/core'
import {
  type BoundedPageInfo,
  executeBoundedHttpRequest,
  paginateBounded,
  resolveAdapterLimits,
} from '@release-drafter/core/adapter'
import type {
  ActiveRestAdapterLimits,
  Fetch,
  RestAdapterOptions,
} from './types.ts'

export const defaultRestAdapterLimits: ActiveRestAdapterLimits = {
  timeoutMs: 10_000,
  uploadTimeoutMs: 300_000,
  maxComparisonCommits: 499,
  maxPages: 20,
  pageSize: 50,
  maxItemsPerList: 1_000,
  maxChangedFiles: 1_000,
  concurrency: 4,
}

export const encoded = (value: string | number) =>
  encodeURIComponent(String(value))

export const repoPath = (repository: Repository) =>
  `/repos/${encoded(repository.owner)}/${encoded(repository.name)}`

const deriveApiUrl = (options: RestAdapterOptions, repository: Repository) => {
  if (options.apiUrl) return trimTrailingSlashes(options.apiUrl)
  const serverUrl = options.serverUrl ?? repository.serverUrl
  return `${trimTrailingSlashes(serverUrl)}/api/v1`
}

export class RestClient {
  readonly limits: ActiveRestAdapterLimits
  readonly logger: Logger
  private readonly fetch: Fetch
  private readonly token: string

  constructor(private readonly options: RestAdapterOptions) {
    if (!options.token.trim())
      throw new Error('REST authentication token is required')
    this.fetch = options.fetch ?? globalThis.fetch
    if (typeof this.fetch !== 'function') {
      throw new Error('An injected native fetch implementation is required')
    }
    this.token = options.token
    this.logger = options.logger ?? noopLogger
    this.limits = resolveAdapterLimits(defaultRestAdapterLimits, options.limits)
  }

  url(repository: Repository, path: string) {
    return `${deriveApiUrl(this.options, repository)}${path}`
  }

  private async executeRequest<T>(params: {
    repository: Repository
    path: string
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE'
    query?: Record<string, string | number | boolean | undefined>
    headers?: Record<string, string>
    body?: string | FormData
    timeoutMs: number
    notFound?: 'return-undefined' | 'throw'
    signal?: AbortSignal
  }): Promise<{ data: T; headers: Headers; status: number } | undefined> {
    const url = new URL(this.url(params.repository, params.path))
    for (const [name, value] of Object.entries(params.query ?? {})) {
      if (value !== undefined) url.searchParams.set(name, String(value))
    }
    const result = await executeBoundedHttpRequest({
      label: 'REST',
      fetch: this.fetch,
      url,
      method: params.method,
      headers: {
        Accept: 'application/json',
        Authorization: `token ${this.token}`,
        ...params.headers,
      },
      body: params.body,
      token: this.token,
      timeoutMs: params.timeoutMs,
      notFound: params.notFound,
      signal: params.signal,
    })
    if (result.notFound) return undefined
    if (!result.text) {
      return {
        data: undefined as T,
        headers: result.headers,
        status: result.status,
      }
    }
    try {
      return {
        data: JSON.parse(result.text) as T,
        headers: result.headers,
        status: result.status,
      }
    } catch {
      throw new Error(`REST ${params.method} response was not valid JSON`)
    }
  }

  async requestJson<T>(params: {
    repository: Repository
    path: string
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
    query?: Record<string, string | number | boolean | undefined>
    body?: unknown
    notFound?: 'return-undefined' | 'throw'
    signal?: AbortSignal
  }): Promise<{ data: T; headers: Headers } | undefined> {
    const result = await this.executeRequest<T>({
      repository: params.repository,
      path: params.path,
      method: params.method ?? 'GET',
      query: params.query,
      headers:
        params.body === undefined
          ? undefined
          : { 'Content-Type': 'application/json' },
      body: params.body === undefined ? undefined : JSON.stringify(params.body),
      timeoutMs: this.limits.timeoutMs,
      notFound: params.notFound,
      signal: params.signal,
    })
    return result ? { data: result.data, headers: result.headers } : undefined
  }

  async uploadFormData<T>(params: {
    repository: Repository
    path: string
    query?: Record<string, string | number | boolean | undefined>
    formData: FormData
    signal?: AbortSignal
  }): Promise<{ data: T; headers: Headers; status: number }> {
    return (await this.executeRequest<T>({
      repository: params.repository,
      path: params.path,
      method: 'POST',
      query: params.query,
      body: params.formData,
      timeoutMs: this.limits.uploadTimeoutMs,
      signal: params.signal,
    })) as { data: T; headers: Headers; status: number }
  }

  async paginate<T>(params: {
    repository: Repository
    path: string
    query?: Record<string, string | number | boolean | undefined>
    maxItems?: number
    pageSize?: number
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
    return paginateBounded({
      label: 'REST',
      maxPages: this.limits.maxPages,
      maxItems: maximum,
      pageSize,
      shouldStop: params.shouldStop,
      fetchPage: async (page) => {
        const response = await this.requestJson<T[]>({
          repository: params.repository,
          path: params.path,
          signal: params.signal,
          query: {
            ...params.query,
            page,
            limit: pageSize,
          },
        })
        if (!response || !Array.isArray(response.data)) {
          throw new Error('REST paginated response was not an array')
        }
        return {
          items: response.data,
          totalHeader: response.headers.get('x-total-count'),
        }
      },
    })
  }
}
