import { formatErrorMessage } from '../errors.ts'
import { redactToken } from './encoding.ts'
import { readBoundedBody } from './http.ts'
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

export class RequestBudget {
  private used = 0

  constructor(
    private readonly maximum: number,
    private readonly label = 'REST',
    private readonly formatExceeded?: (
      maximum: number,
      requests: number,
    ) => string,
  ) {}

  remaining(): number {
    return Math.max(0, this.maximum - this.used)
  }

  take() {
    this.ensureAvailable(1)
    this.used += 1
  }

  ensureAvailable(requests: number) {
    if (!Number.isSafeInteger(requests) || requests < 0) {
      throw new Error(
        `${this.label} request reservation must be a non-negative integer`,
      )
    }
    if (this.used + requests > this.maximum) {
      throw new Error(
        this.formatExceeded?.(this.maximum, requests) ??
          `${this.label} request limit of ${this.maximum} cannot satisfy ${requests} more requests for one operation`,
      )
    }
  }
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
  budget: RequestBudget
  timeoutMs: number
  maxBytes: number
  notFound?: 'return-undefined' | 'throw'
  signal?: AbortSignal
  formatErrorMetadata?: (headers: Record<string, string>) => string
  createHttpError?: (
    message: string,
    status: number,
    headers: Record<string, string>,
  ) => ForgeHttpError
  createTransportError?: (message: string, timedOut: boolean) => Error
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
    budget,
    timeoutMs,
    maxBytes,
    notFound,
    signal,
    formatErrorMetadata,
    createHttpError = (message, status, responseHeaders) =>
      new ForgeHttpError(message, status, responseHeaders),
    createTransportError = (message, timedOut) =>
      new ForgeTransportError(message, timedOut),
  } = params

  if (signal?.aborted) {
    throw createAbortError(signal)
  }
  budget.take()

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
    const bytes = await readBoundedBody(response, maxBytes, label)
    const text = new TextDecoder().decode(bytes)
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
      throw createHttpError(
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
    throw createTransportError(
      timedOut
        ? `${label} ${method} request timed out after ${timeoutMs}ms`
        : `${label} ${method} request failed: ${detail}`,
      timedOut,
    )
  } finally {
    clearTimeout(timeout)
  }
}
