import {
  type FindChangesRequest,
  formatErrorMessage,
  type Issue,
  type Repository,
  stripBranchRefPrefix,
  stripTagRefPrefix,
} from '@release-drafter/core'
import { collectClosedIssuesInWindow } from '@release-drafter/core/adapter'
import type { RestClient } from './client.ts'
import { commitTimestamp, normalizeIssue } from './normalize.ts'
import type { RestCommit, RestForgeProfile, RestIssue } from './types.ts'

const resolveRestBaseTimestamp = async (
  client: RestClient,
  profile: RestForgeProfile,
  repository: Repository,
  baseRef: string,
  budget: ReturnType<RestClient['newBudget']>,
): Promise<string | undefined> => {
  try {
    const normalizedRef = stripBranchRefPrefix(stripTagRefPrefix(baseRef))
    const response = await client.requestJson<RestCommit>({
      repository,
      path: profile.endpoints.gitCommit(repository, normalizedRef),
      budget,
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
  profile: RestForgeProfile,
  params: FindChangesRequest,
  budget: ReturnType<RestClient['newBudget']>,
  baseCommitDate: string | undefined,
): Promise<Issue[]> => {
  const since =
    params.since ??
    baseCommitDate ??
    (await resolveRestBaseTimestamp(
      client,
      profile,
      params.repository,
      params.comparison.baseRef,
      budget,
    ))
  return collectClosedIssuesInWindow({
    since,
    until: params.until,
    baseRef: params.comparison.baseRef,
    logger: client.logger,
    loadIssues: async (window) => {
      const rawIssues = await client.paginate<RestIssue>({
        repository: params.repository,
        path: profile.endpoints.issues(params.repository),
        budget,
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
