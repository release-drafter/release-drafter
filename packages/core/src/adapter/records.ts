import {
  isEmptyTimestampWindow,
  isTimestampInWindow,
  parseTimestampMs,
} from '../timestamps.ts'
import type { Commit, Issue, PullRequest } from '../types.ts'

export { isEmptyTimestampWindow, isTimestampInWindow }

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
  const leftMs = parseTimestampMs(left.closedAt)
  const rightMs = parseTimestampMs(right.closedAt)
  if ((leftMs !== undefined) !== (rightMs !== undefined)) {
    return leftMs !== undefined ? -1 : 1
  }
  if (leftMs !== undefined && rightMs !== undefined && leftMs !== rightMs) {
    return leftMs - rightMs
  }
  return (
    (left.repository ?? '').localeCompare(right.repository ?? '') ||
    left.number - right.number
  )
}
