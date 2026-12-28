import type { Logger } from '../ports.ts'
import {
  isEmptyTimestampWindow,
  isTimestampInWindow,
  parseTimestampMs,
} from '../timestamps.ts'
import type {
  ChangeSet,
  Commit,
  Issue,
  PullRequest,
  PullRequestValidationData,
} from '../types.ts'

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

export const createEmptyChangeSet = (options: {
  includeIssues?: boolean
  issues?: Issue[]
  includeEmptyNewCommitContributors?: boolean
}): ChangeSet => ({
  commits: [],
  pullRequests: [],
  ...(options.includeIssues ? { issues: options.issues ?? [] } : {}),
  newContributorLogins: new Set(),
  ...(options.includeEmptyNewCommitContributors
    ? { newCommitContributors: [] }
    : {}),
})

export const collectClosedIssuesInWindow = async <RawIssue>(params: {
  since: string | undefined
  until: string | undefined
  baseRef: string
  logger: Logger
  loadIssues: (window: {
    since: string
    until?: string
  }) => Promise<readonly RawIssue[]>
  getClosedAt: (issue: RawIssue) => string | null | undefined
  normalize: (issue: RawIssue) => Issue | undefined
}): Promise<Issue[]> => {
  const { since, until, baseRef, logger, loadIssues, getClosedAt, normalize } =
    params
  if (!since) {
    logger.warning(
      `Skipping closed issues because no baseline timestamp could be determined for ${baseRef}.`,
    )
    return []
  }
  const window = { since, until }
  if (isEmptyTimestampWindow(window)) return []
  const rawIssues = await loadIssues(window)
  const issuesByNumber = new Map<number, Issue>()
  for (const rawIssue of rawIssues) {
    if (!isTimestampInWindow(getClosedAt(rawIssue), window)) continue
    const issue = normalize(rawIssue)
    if (!issue) continue
    if (!issuesByNumber.has(issue.number)) {
      issuesByNumber.set(issue.number, issue)
    }
  }
  return [...issuesByNumber.values()].sort(compareIssuesStably)
}

export const validatePullRequestMetadata = (params: {
  label: string
  number: number
  returnedNumber?: number | null
  verifyNumber?: boolean
  numberFieldLabel?: string
  title: string | null | undefined
  baseRefName: string | null | undefined
  baseFieldLabel: string
  labels: Parameters<typeof extractLabelNames>[0]
}): PullRequestValidationData => {
  if (params.verifyNumber && params.returnedNumber !== params.number) {
    throw new Error(
      `${params.label} returned a different ${params.numberFieldLabel ?? 'number'}`,
    )
  }
  const title = params.title?.trim()
  const baseRefName = params.baseRefName?.trim()
  if (!title) throw new Error(`${params.label} returned a blank title`)
  if (!baseRefName)
    throw new Error(`${params.label} returned a blank ${params.baseFieldLabel}`)

  return {
    number: params.number,
    title,
    baseRefName,
    labels: extractLabelNames(params.labels),
  }
}
