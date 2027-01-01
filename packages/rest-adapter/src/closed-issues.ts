import {
  type FindChangesRequest,
  formatErrorMessage,
  type Issue,
  type Repository,
  stripBranchRefPrefix,
  stripTagRefPrefix,
} from '@release-drafter/core'
import { collectClosedIssuesInWindow } from '@release-drafter/core/adapter'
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
    return commitTimestamp(response?.data)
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
  return collectClosedIssuesInWindow({
    since,
    until: params.until,
    baseRef: params.comparison.baseRef,
    logger: client.logger,
    loadIssues: async (window) => {
      const rawIssues = await client.paginate<RestIssue>({
        repository: params.repository,
        path: `${repoPath(params.repository)}/issues`,
        query: {
          state: 'closed',
          type: 'issues',
          since: window.since,
        },
      })
      return rawIssues.filter(
        (issue) =>
          issue.pull_request == null &&
          (!issue.state || issue.state === 'closed'),
      )
    },
    getClosedAt: (issue) => issue.closed_at,
    normalize: (issue) =>
      normalizeIssue(params.repository, issue, params.issueFields),
  })
}
