import {
  type Logger,
  noopLogger,
  type Repository,
  trimTrailingSlashes,
} from '@release-drafter/core'
import {
  executeHttpRequest,
  iterateBoundedPages,
  paginateBounded,
  resolveAdapterLimits,
} from '@release-drafter/core/adapter'
import type { Fetch, RestAdapterLimits, RestAdapterOptions } from './types.ts'

export const defaultRestAdapterLimits: RestAdapterLimits = {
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

type HeadersRecord = Record<string, string>
type RequestJsonParams = {
  repository: Repository
  path: string
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  query?: Record<string, string | number | boolean | undefined>
  body?: unknown
  notFound?: 'return-undefined' | 'throw'
  signal?: AbortSignal
}

export class RestClient {
  readonly limits: RestAdapterLimits
  readonly logger: Logger
  private readonly fetch: Fetch
  private readonly token: string
  private readonly configuredApiUrl?: string
  private readonly configuredServerUrl?: string

  constructor(options: RestAdapterOptions) {
    if (!options.token.trim())
      throw new Error('REST authentication token is required')
    this.fetch = options.fetch ?? globalThis.fetch
    if (typeof this.fetch !== 'function') {
      throw new Error('An injected native fetch implementation is required')
    }
    this.token = options.token
    this.configuredApiUrl = options.apiUrl
      ? trimTrailingSlashes(options.apiUrl)
      : undefined
    this.configuredServerUrl = options.serverUrl
      ? trimTrailingSlashes(options.serverUrl)
      : undefined
    this.logger = options.logger ?? noopLogger
    this.limits = resolveAdapterLimits(defaultRestAdapterLimits, options.limits)
  }

  url(repository: Repository, path: string) {
    const apiUrl =
      this.configuredApiUrl ??
      `${this.configuredServerUrl ?? trimTrailingSlashes(repository.serverUrl)}/api/v1`
    return `${apiUrl}${path}`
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
  }): Promise<
    | { data: T | null | undefined; headers: HeadersRecord; status: number }
    | undefined
  > {
    const url = new URL(this.url(params.repository, params.path))
    for (const [name, value] of Object.entries(params.query ?? {})) {
      if (value !== undefined) url.searchParams.set(name, String(value))
    }
    const result = await executeHttpRequest({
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
        data: undefined,
        headers: result.headers,
        status: result.status,
      }
    }
    try {
      return {
        data: JSON.parse(result.text) as T | null | undefined,
        headers: result.headers,
        status: result.status,
      }
    } catch {
      throw new Error(`REST ${params.method} response was not valid JSON`)
    }
  }

  requestJson<T>(
    params: RequestJsonParams & { notFound: 'return-undefined' },
  ): Promise<{ data: T | null | undefined; headers: HeadersRecord } | undefined>
  requestJson<T>(
    params: RequestJsonParams & { notFound?: 'throw' },
  ): Promise<{ data: T | null | undefined; headers: HeadersRecord }>
  async requestJson<T>(
    params: RequestJsonParams,
  ): Promise<
    { data: T | null | undefined; headers: HeadersRecord } | undefined
  > {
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
  }): Promise<{
    data: T | null | undefined
    headers: HeadersRecord
    status: number
  }> {
    return (await this.executeRequest<T>({
      repository: params.repository,
      path: params.path,
      method: 'POST',
      query: params.query,
      body: params.formData,
      timeoutMs: this.limits.uploadTimeoutMs,
      signal: params.signal,
    })) as {
      data: T | null | undefined
      headers: HeadersRecord
      status: number
    }
  }

  private pageParams<T>(params: {
    repository: Repository
    path: string
    query?: Record<string, string | number | boolean | undefined>
    maxItems?: number
    signal?: AbortSignal
  }) {
    const pageSize = this.limits.pageSize
    return {
      label: 'REST',
      maxPages: this.limits.maxPages,
      maxItems: params.maxItems ?? this.limits.maxItemsPerList,
      pageSize,
      fetchPage: async (page: number) => {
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
        if (!Array.isArray(response.data)) {
          throw new Error('REST paginated response was not an array')
        }
        return {
          items: response.data,
          totalHeader: response.headers['x-total-count'],
        }
      },
    }
  }

  paginatePages<T>(params: {
    repository: Repository
    path: string
    query?: Record<string, string | number | boolean | undefined>
    maxItems?: number
    signal?: AbortSignal
  }) {
    return iterateBoundedPages<T>(this.pageParams<T>(params))
  }

  paginate<T>(params: {
    repository: Repository
    path: string
    query?: Record<string, string | number | boolean | undefined>
    maxItems?: number
    signal?: AbortSignal
  }): Promise<T[]> {
    return paginateBounded<T>(this.pageParams<T>(params))
  }
}
