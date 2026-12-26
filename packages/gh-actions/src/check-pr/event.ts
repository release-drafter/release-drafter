import { TraversalError, type } from 'arktype'

export const supportedPullRequestActions = [
  'opened',
  'edited',
  'synchronize',
  'reopened',
  'labeled',
  'unlabeled',
  'ready_for_review',
] as const

const labelSchema = type({ name: 'string' }).or('string')
const pullRequestEventSchema = type({
  action: type.enumerated(...supportedPullRequestActions),
  number: 'number.integer > 0',
  pull_request: {
    title: 'string > 0',
    labels: labelSchema.array(),
    base: {
      ref: 'string > 0',
    },
  },
})

export type CheckPullRequest = {
  number: number
  title: string
  labels: string[]
  baseRef: string
}

/** Validate and normalize the current pull request webhook payload. */
export const parsePullRequestEvent = (
  eventName: string,
  payload: unknown,
): CheckPullRequest => {
  if (eventName !== 'pull_request' && eventName !== 'pull_request_target') {
    throw new Error(
      `Unsupported event '${eventName || '[undefined]'}'. Expected 'pull_request' or 'pull_request_target'.`,
    )
  }

  const result = pullRequestEventSchema(payload)
  if (result instanceof type.errors) {
    const actionIssue = result.issues.find(
      (issue) =>
        issue.path.length === 1 &&
        issue.path[0] === 'action' &&
        issue.code !== 'required',
    )
    if (actionIssue) {
      throw new Error(
        `Unsupported pull request action '${String(actionIssue.data)}'. Supported actions: ${supportedPullRequestActions.join(', ')}.`,
        { cause: new TraversalError(result) },
      )
    }
    throw new Error(`Malformed pull request event: ${result.summary}`, {
      cause: new TraversalError(result),
    })
  }

  return {
    number: result.number,
    title: result.pull_request.title,
    labels: result.pull_request.labels.map((label) =>
      typeof label === 'string' ? label : label.name,
    ),
    baseRef: result.pull_request.base.ref,
  }
}
