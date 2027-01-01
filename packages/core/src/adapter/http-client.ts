import { formatErrorMessage } from '../errors.ts'
import { redactToken } from './encoding.ts'
import { createAbortError } from './retry.ts'

export class ForgeHttpError extends Error {
  readonly status: number
  readonly headers: Record<string, string>

  constructor(
    message: string,
    status: number,
    headers: Record<string, string>,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'ForgeHttpError'
    this.status = status
    this.headers = headers
  }
}

export class ForgeTransportError extends Error {
  readonly timedOut: boolean
  readonly retryable: boolean

  constructor(message: string, timedOut = false, retryable = !timedOut) {
    super(message)
    this.name = 'ForgeTransportError'
    this.timedOut = timedOut
    this.retryable = retryable
  }
}

export const resolveAdapterLimits = <T extends Record<string, number>>(
  defaults: T,
  overrides?: Partial<Record<string, number>>,
  nonNegativeKeys?: ReadonlySet<string>,
): T => {
  const resolved = { ...defaults }
  for (const key of Object.keys(defaults) as Array<keyof T & string>) {
    const value = overrides?.[key] ?? defaults[key]
    const minimum = nonNegativeKeys?.has(key) ? 0 : 1
    if (!Number.isSafeInteger(value) || value < minimum) {
      throw new Error(
        `${key} must be ${minimum === 0 ? 'a non-negative' : 'a positive'} safe integer`,
      )
    }
    resolved[key] = value as T[typeof key]
  }
  return resolved
}

export type BoundedHttpResult = {
  notFound?: true
  text: string
  headers: Headers
  headersRecord: Record<string, string>
  status: number
}

export const executeBoundedHttpRequest = async (params: {
  label: string
  fetch: typeof globalThis.fetch
  url: URL
  method: string
  headers: Record<string, string>
  body?: NonNullable<Parameters<typeof globalThis.fetch>[1]>['body']
  redirect?: NonNullable<Parameters<typeof globalThis.fetch>[1]>['redirect']
  token: string
  timeoutMs: number
  notFound?: 'return-undefined' | 'throw'
  signal?: AbortSignal
  formatErrorMetadata?: (headers: Record<string, string>) => string
}): Promise<BoundedHttpResult> => {
  const {
    label,
    fetch: fetchImpl,
    url,
    method,
    headers,
    body,
    redirect,
    token,
    timeoutMs,
    notFound,
    signal,
    formatErrorMetadata,
  } = params

  if (signal?.aborted) {
    throw createAbortError(signal)
  }

  const timeoutController = new AbortController()
  const timeout = setTimeout(() => timeoutController.abort(), timeoutMs)
  const requestSignal = signal
    ? AbortSignal.any([timeoutController.signal, signal])
    : timeoutController.signal

  try {
    const response = await fetchImpl(url, {
      method,
      ...(redirect ? { redirect } : {}),
      signal: requestSignal,
      headers,
      ...(body === undefined ? {} : { body }),
    })
    const text = await response.text()
    const headersRecord = Object.fromEntries(response.headers.entries())
    if (response.status === 404 && notFound === 'return-undefined') {
      return {
        notFound: true,
        text,
        headers: response.headers,
        headersRecord,
        status: response.status,
      }
    }
    if (!response.ok) {
      const safeBody = redactToken(text, token).slice(0, 500)
      const metadata = redactToken(
        formatErrorMetadata?.(headersRecord) ?? '',
        token,
      )
      const detail = [safeBody, metadata].filter(Boolean).join(' | ')
      throw new ForgeHttpError(
        `${label} ${method} request failed with ${response.status}${detail ? `: ${detail}` : ''}`,
        response.status,
        headersRecord,
      )
    }
    return {
      text,
      headers: response.headers,
      headersRecord,
      status: response.status,
    }
  } catch (error) {
    if (error instanceof ForgeHttpError) throw error
    if (signal?.aborted && !timeoutController.signal.aborted) {
      throw createAbortError(signal)
    }
    const detail = redactToken(formatErrorMessage(error), token)
    if (detail.startsWith(`${label} `)) throw new Error(detail)
    const timedOut = timeoutController.signal.aborted
    throw new ForgeTransportError(
      timedOut
        ? `${label} ${method} request timed out after ${timeoutMs}ms`
        : `${label} ${method} request failed: ${detail}`,
      timedOut,
    )
  } finally {
    clearTimeout(timeout)
  }
}
