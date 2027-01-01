import {
  type FindChangesRequest,
  formatErrorMessage,
  type Issue,
  stripBranchRefPrefix,
  stripTagRefPrefix,
} from '@release-drafter/core'
import {
  collectClosedIssuesInWindow,
  isAbortError,
} from '@release-drafter/core/adapter'
import type { GitLabClient } from './gitlab-client.ts'
import { commitTimestamp, normalizeIssue } from './normalize.ts'

const resolveGitLabBaseTimestamp = async (
  client: GitLabClient,
  project: string,
  baseRef: string,
  serverUrl?: string,
  signal?: AbortSignal,
): Promise<string | undefined> => {
  try {
    if (baseRef.startsWith('refs/tags/')) {
      const tag = (
        await client.tag(project, stripTagRefPrefix(baseRef), {
          serverUrl,
          signal,
        })
      ).data
      return commitTimestamp(tag.commit)
    }
    const commit = (
      await client.commit(project, stripBranchRefPrefix(baseRef), {
        serverUrl,
        signal,
      })
    ).data
    return commitTimestamp(commit)
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw error
    }
    client.logger.debug(
      `Could not resolve baseline commit timestamp for ${baseRef}: ${formatErrorMessage(error)}`,
    )
    return undefined
  }
}

export const findGitLabClosedIssues = async (
  client: GitLabClient,
  project: string,
  request: FindChangesRequest,
  signal?: AbortSignal,
): Promise<Issue[]> => {
  const serverUrl = request.repository.serverUrl
  const since =
    request.since ??
    (await resolveGitLabBaseTimestamp(
      client,
      project,
      request.comparison.baseRef,
      serverUrl,
      signal,
    ))
  return collectClosedIssuesInWindow({
    since,
    until: request.until,
    baseRef: request.comparison.baseRef,
    logger: client.logger,
    loadIssues: async (window) => {
      const rawIssues = await client.issues(project, {
        updatedAfter: window.since,
        serverUrl,
        signal,
      })
      return rawIssues.filter(
        (issue) =>
          issue.confidential !== true &&
          (!issue.state || issue.state === 'closed'),
      )
    },
    getClosedAt: (issue) => issue.closed_at,
    normalize: (issue) => normalizeIssue(request, issue),
  })
}
