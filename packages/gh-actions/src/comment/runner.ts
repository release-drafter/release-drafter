import * as core from '@actions/core'
import { formatErrorMessage } from '@release-drafter/core'
import {
  parseActionInputs,
  writeActionOutputs,
} from '../common/action-contract.ts'
import {
  actionLogger,
  getGitHubGraphql,
  getGitHubOctokit,
  getRepository,
} from '../common/github.ts'
import { actionInputSchema } from './action-input.schema.ts'
import { actionInputNames, actionOutputNames } from './action-metadata.ts'
import {
  commentOnResolvedIssues,
  parseIssueNumbers,
  parsePullRequestNumbers,
} from './comment-release.ts'

/** Run the Comment action to notify resolved issues upon release publication. */
export async function run(): Promise<void> {
  try {
    const input = parseActionInputs(actionInputNames, actionInputSchema)
    const pullRequests = parsePullRequestNumbers(input['pull-requests'])
    const issues =
      input.issues === undefined ? undefined : parseIssueNumbers(input.issues)
    const repository = getRepository()
    const result = await commentOnResolvedIssues(
      {
        octokit: getGitHubOctokit(input.token),
        graphql: getGitHubGraphql(input.token),
      },
      {
        owner: repository.owner,
        repo: repository.name,
        tagName: input['tag-name'],
        releaseUrl: input['release-url'],
        pullRequests,
        ...(issues !== undefined ? { issues } : {}),
        commentTemplate: input['comment-template'],
        dryRun: input['dry-run'],
        logger: actionLogger,
      },
    )

    writeActionOutputs(actionOutputNames, {
      resolved_issues: JSON.stringify(result.resolvedIssues),
      commented_issues: JSON.stringify(result.commentedIssues),
      skipped_issues: JSON.stringify(result.skippedIssues),
    })

    core.info(
      `Release comment summary for ${input['tag-name']}: resolved=${result.resolvedIssues.length}, commented=${result.commentedIssues.length}, skipped=${result.skippedIssues.length}`,
    )

    if (result.failedQueries.length > 0 || result.failedComments.length > 0) {
      core.setFailed(
        `Failed to query ${result.failedQueries.length} pull request(s) and failed to comment on ${result.failedComments.length} issue(s).`,
      )
    }
  } catch (error) {
    core.setFailed(formatErrorMessage(error))
  }
}
