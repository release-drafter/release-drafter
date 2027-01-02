import {
  type FindChangesRequest,
  formatErrorMessage,
  type Issue,
  type Repository,
  stripBranchRefPrefix,
  stripTagRefPrefix,
} from '@release-drafter/core'
import {
  finalizeClosedIssues,
  isTimestampInWindow,
  resolveClosedIssueWindow,
} from '@release-drafter/core/adapter'
import { encoded, type RestClient, repoPath } from './client.ts'
import { commitTimestamp, normalizeIssue } from './normalize.ts'
import type { RestCommit, RestIssue } from './types.ts'

const resolveRestBaseTimestamp = async (
  client: RestClient,
  repository: Repository,
  baseRef: string,
): Promise<string | undefined> => {
  try {
    const normalizedRef = stripBranchRefPrefix(stripTagRefPrefix(baseRef))
    const response = await client.requestJson<RestCommit>({
      repository,
      path: `${repoPath(repository)}/git/commits/${encoded(normalizedRef)}`,
    })
    return commitTimestamp(response.data)
  } catch (error) {
    client.logger.debug(
      `Could not resolve baseline commit timestamp for ${baseRef}: ${formatErrorMessage(error)}`,
    )
    return undefined
  }
}

export const findRestClosedIssues = async (
  client: RestClient,
  params: FindChangesRequest,
  baseCommitDate: string | undefined,
): Promise<Issue[]> => {
  const since =
    params.since ??
    baseCommitDate ??
    (await resolveRestBaseTimestamp(
      client,
      params.repository,
      params.comparison.baseRef,
    ))
  const window = resolveClosedIssueWindow({
    since,
    until: params.until,
    baseRef: params.comparison.baseRef,
    logger: client.logger,
  })
  if (!window) return []

  const rawIssues = await client.paginate<RestIssue>({
    repository: params.repository,
    path: `${repoPath(params.repository)}/issues`,
    query: {
      state: 'closed',
      type: 'issues',
      since: window.since,
    },
  })
  const issues: Issue[] = []
  for (const rawIssue of rawIssues) {
    if (
      rawIssue.pull_request != null ||
      (rawIssue.state && rawIssue.state !== 'closed')
    ) {
      continue
    }
    if (!isTimestampInWindow(rawIssue.closed_at, window)) continue
    issues.push(normalizeIssue(params.repository, rawIssue, params.issueFields))
  }
  return finalizeClosedIssues(issues)
}
