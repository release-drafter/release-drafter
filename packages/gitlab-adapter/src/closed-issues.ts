import {
  type FindChangesRequest,
  formatErrorMessage,
  type Issue,
  stripBranchRefPrefix,
  stripTagRefPrefix,
} from '@release-drafter/core'
import {
  finalizeClosedIssues,
  isAbortError,
  isTimestampInWindow,
  resolveClosedIssueWindow,
} from '@release-drafter/core/adapter'
import type { GitLabProjectClient } from './gitlab-client.ts'
import { commitTimestamp, normalizeIssue } from './normalize.ts'
import type { GitLabIssue } from './types.ts'

const resolveGitLabBaseTimestamp = async (
  project: GitLabProjectClient,
  baseRef: string,
  signal?: AbortSignal,
): Promise<string | undefined> => {
  try {
    if (baseRef.startsWith('refs/tags/')) {
      const tag = (await project.tag(stripTagRefPrefix(baseRef), signal)).data
      return commitTimestamp(tag?.commit)
    }
    const commit = (await project.commit(stripBranchRefPrefix(baseRef), signal))
      .data
    return commitTimestamp(commit)
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw error
    }
    project.logger.debug(
      `Could not resolve baseline commit timestamp for ${baseRef}: ${formatErrorMessage(error)}`,
    )
    return undefined
  }
}

export const findGitLabClosedIssues = async (
  project: GitLabProjectClient,
  request: FindChangesRequest,
  signal?: AbortSignal,
): Promise<Issue[]> => {
  const since =
    request.since ??
    (await resolveGitLabBaseTimestamp(
      project,
      request.comparison.baseRef,
      signal,
    ))
  const window = resolveClosedIssueWindow({
    since,
    until: request.until,
    baseRef: request.comparison.baseRef,
    logger: project.logger,
  })
  if (!window) return []

  const rawIssues = await project.paginated<GitLabIssue>('issues', {
    signal,
    searchParams: {
      state: 'closed',
      confidential: false,
      order_by: 'updated_at',
      sort: 'desc',
      ...(window.since ? { updated_after: window.since } : {}),
    },
  })
  const issues: Issue[] = []
  for (const rawIssue of rawIssues) {
    if (
      rawIssue.confidential === true ||
      (rawIssue.state && rawIssue.state !== 'closed')
    ) {
      continue
    }
    if (!isTimestampInWindow(rawIssue.closed_at, window)) continue
    issues.push(normalizeIssue(request, rawIssue))
  }
  return finalizeClosedIssues(issues)
}
