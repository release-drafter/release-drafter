import type { Commit, Issue, PullRequest } from '../types.ts'

export const extractLabelNames = (
  labels:
    | ReadonlyArray<string | { name?: string | null } | null | undefined>
    | null
    | undefined,
): string[] =>
  (labels ?? []).flatMap((label) => {
    if (typeof label === 'string') return label ? [label] : []
    return label?.name ? [label.name] : []
  })

export const compareCommitsStably = (
  left: Pick<Commit, 'oid' | 'committedAt'>,
  right: Pick<Commit, 'oid' | 'committedAt'>,
): number =>
  (left.committedAt ?? '').localeCompare(right.committedAt ?? '') ||
  left.oid.localeCompare(right.oid)

export const comparePullRequestsStably = (
  left: Pick<PullRequest, 'number' | 'mergedAt' | 'baseRepository'>,
  right: Pick<PullRequest, 'number' | 'mergedAt' | 'baseRepository'>,
): number =>
  (left.mergedAt ?? '').localeCompare(right.mergedAt ?? '') ||
  (left.baseRepository ?? '').localeCompare(right.baseRepository ?? '') ||
  left.number - right.number

export const compareIssuesStably = (
  left: Pick<Issue, 'number' | 'closedAt' | 'repository'>,
  right: Pick<Issue, 'number' | 'closedAt' | 'repository'>,
): number => {
  const leftMs = left.closedAt ? Date.parse(left.closedAt) : Number.NaN
  const rightMs = right.closedAt ? Date.parse(right.closedAt) : Number.NaN
  const leftValid = Number.isFinite(leftMs)
  const rightValid = Number.isFinite(rightMs)
  if (leftValid !== rightValid) return leftValid ? -1 : 1
  if (leftValid && leftMs !== rightMs) return leftMs - rightMs
  return (
    (left.repository ?? '').localeCompare(right.repository ?? '') ||
    left.number - right.number
  )
}

/**
 * Checks whether an ISO-8601 timestamp falls strictly after `since` (when set)
 * and at or before `until` (when set). Fails closed on missing or invalid dates.
 */
export const isTimestampInWindow = (
  timestamp: string | null | undefined,
  window: { since?: string; until?: string },
): boolean => {
  if (!timestamp) return false
  const valueMs = Date.parse(timestamp)
  if (!Number.isFinite(valueMs)) return false
  if (window.since !== undefined) {
    const sinceMs = Date.parse(window.since)
    if (!Number.isFinite(sinceMs) || valueMs <= sinceMs) return false
  }
  if (window.until !== undefined) {
    const untilMs = Date.parse(window.until)
    if (!Number.isFinite(untilMs) || valueMs > untilMs) return false
  }
  return true
}

export const isEmptyTimestampWindow = (window: {
  since?: string
  until?: string
}): boolean => {
  if (window.since !== undefined) {
    const sinceMs = Date.parse(window.since)
    if (!Number.isFinite(sinceMs)) return true
    if (window.until !== undefined) {
      const untilMs = Date.parse(window.until)
      if (!Number.isFinite(untilMs) || untilMs <= sinceMs) return true
    }
  } else if (window.until !== undefined) {
    if (!Number.isFinite(Date.parse(window.until))) return true
  }
  return false
}
