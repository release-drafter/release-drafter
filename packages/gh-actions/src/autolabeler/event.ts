import { TraversalError, type } from 'arktype'

const pullRequestEventSchema = type({
  number: 'number.integer > 0',
  pull_request: {
    title: 'string',
    'body?': 'string | null',
    head: {
      ref: 'string > 0',
    },
  },
})

export type AutolabelerPullRequest = {
  number: number
  branch: string
  title: string
  body: string | null
}

/** Validate and normalize the pull request webhook payload for Autolabeler. */
export const parseAutolabelerPullRequestEvent = (
  eventName: string,
  payload: unknown,
): AutolabelerPullRequest => {
  if (eventName !== 'pull_request' && eventName !== 'pull_request_target') {
    throw new Error(
      `Event type is wrong. Expected 'pull_request' or 'pull_request_target', received '${eventName}'`,
    )
  }

  const result = pullRequestEventSchema(payload)
  if (result instanceof type.errors) {
    throw new Error(`Malformed pull request event: ${result.summary}`, {
      cause: new TraversalError(result),
    })
  }

  return {
    number: result.number,
    branch: result.pull_request.head.ref,
    title: result.pull_request.title,
    body: result.pull_request.body ?? null,
  }
}
