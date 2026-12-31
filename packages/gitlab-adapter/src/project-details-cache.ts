import { createAbortError } from '@release-drafter/core/adapter'
import type { GitLabProjectDetails } from './types.ts'

type ExpandedProjectDetails = {
  data: GitLabProjectDetails
  headers: Record<string, string>
  status: number
}

type CachedProjectDetails = {
  promise: Promise<ExpandedProjectDetails>
  controller: AbortController
  activeWaiters: number
  settled: boolean
  expiresAt?: number
}

export type GitLabProjectDetailsCache = Map<string, CachedProjectDetails>

const MAX_PROJECT_DETAILS_CACHE_SIZE = 1_000
const DEFAULT_PROJECT_DETAILS_TTL_MS = 60_000

export const getOrLoadProjectDetails = (params: {
  cache: GitLabProjectDetailsCache
  cacheKey: string
  signal?: AbortSignal
  load: (signal: AbortSignal) => Promise<ExpandedProjectDetails>
}): Promise<ExpandedProjectDetails> => {
  const { cache, cacheKey, signal, load } = params
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal))
  }
  let entry = cache.get(cacheKey)
  if (
    entry?.settled &&
    entry.expiresAt !== undefined &&
    Date.now() >= entry.expiresAt
  ) {
    cache.delete(cacheKey)
    entry = undefined
  }
  if (!entry) {
    if (cache.size >= MAX_PROJECT_DETAILS_CACHE_SIZE) {
      const oldestKey = cache.keys().next().value
      if (oldestKey !== undefined) cache.delete(oldestKey)
    }
    const controller = new AbortController()
    const created: CachedProjectDetails = {
      controller,
      activeWaiters: 0,
      settled: false,
      promise: Promise.resolve(undefined as never),
    }
    created.promise = load(controller.signal).then(
      (response) => {
        created.settled = true
        created.expiresAt = Date.now() + DEFAULT_PROJECT_DETAILS_TTL_MS
        return response
      },
      (error: unknown) => {
        created.settled = true
        if (cache.get(cacheKey) === created) {
          cache.delete(cacheKey)
        }
        throw error
      },
    )
    // Prevent an unhandled rejection if all waiters abort before settlement.
    void created.promise.catch(() => {})
    cache.set(cacheKey, created)
    entry = created
  }
  if (entry.settled) {
    return entry.promise
  }
  entry.activeWaiters += 1
  if (!signal) {
    return entry.promise
  }
  return new Promise<ExpandedProjectDetails>((resolve, reject) => {
    const cleanup = () => {
      signal.removeEventListener('abort', onAbort)
    }
    const onAbort = () => {
      cleanup()
      entry.activeWaiters -= 1
      if (entry.activeWaiters === 0 && !entry.settled) {
        if (cache.get(cacheKey) === entry) {
          cache.delete(cacheKey)
        }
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
