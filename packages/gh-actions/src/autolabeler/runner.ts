import * as core from '@actions/core'
import type { components } from '@octokit/openapi-webhooks-types'
import { matchLabels } from '@release-drafter/autolabeler'
import { formatErrorMessage } from '@release-drafter/core'
import { findGitHubPullRequestChangedFiles } from '@release-drafter/github-adapter'
import {
  parseActionInputs,
  writeActionOutputs,
} from '../common/action-contract.ts'
import { context } from '../common/context.ts'
import {
  getGitHubGraphql,
  getGitHubOctokit,
  getRepository,
} from '../common/github.ts'
import { actionInputSchema } from './action-input.schema.ts'
import { actionInputNames, actionOutputNames } from './action-metadata.ts'
import { getConfig } from './get-config.ts'

type PullRequestPayload = Pick<
  components['schemas']['webhook-pull-request-opened'],
  'number' | 'pull_request'
>

type ResolvedPullRequest = {
  number: number
  branch: string
  title: string
  body: string | null
}

const resolvePullRequest = async (
  octokit: ReturnType<typeof getGitHubOctokit>,
  explicitPrNumber: number | undefined,
): Promise<ResolvedPullRequest> => {
  if (explicitPrNumber !== undefined) {
    const { data: pullRequest } = await octokit.request(
      'GET /repos/{owner}/{repo}/pulls/{pull_number}',
      {
        ...context.repo,
        pull_number: explicitPrNumber,
      },
    )
    return {
      number: explicitPrNumber,
      branch: pullRequest.head.ref,
      title: pullRequest.title,
      body: pullRequest.body ?? null,
    }
  }

  const payload = context.payload as PullRequestPayload
  return {
    number: payload.number,
    branch: payload.pull_request.head.ref,
    title: payload.pull_request.title,
    body: payload.pull_request.body,
  }
}

/** Run the Autolabeler action using package-owned config and matching logic. */
export async function run(): Promise<void> {
  try {
    const input = parseActionInputs(actionInputNames, actionInputSchema)
    core.info(
      `Running for event "${context.eventName || '[undefined]'}.${context.payload.action || '[undefined]'}"`,
    )
    const explicitPrNumber = input['pr-number']
    if (
      explicitPrNumber === undefined &&
      context.eventName !== 'pull_request' &&
      context.eventName !== 'pull_request_target'
    ) {
      throw new Error(
        `Event type is wrong. Expected 'pull_request' or 'pull_request_target', received '${context.eventName}'`,
      )
    }

    const configOptions =
      explicitPrNumber !== undefined && context.ref?.startsWith('refs/pull/')
        ? { ref: undefined }
        : undefined
    const config = await getConfig(
      input['config-name'],
      input.token,
      configOptions,
    )
    const octokit = getGitHubOctokit(input.token)
    const pullRequest = await resolvePullRequest(octokit, explicitPrNumber)
    const needsFiles = config.autolabeler.some((rule) => rule.files.length > 0)
    const [filesResult, currentLabelsResult] = await Promise.allSettled([
      needsFiles
        ? findGitHubPullRequestChangedFiles(getGitHubGraphql(input.token), {
            repository: getRepository(),
            number: pullRequest.number,
          })
        : Promise.resolve<string[]>([]),
      config['sync-labels']
        ? octokit.paginate(
            'GET /repos/{owner}/{repo}/issues/{issue_number}/labels',
            {
              ...context.repo,
              issue_number: pullRequest.number,
              per_page: 100,
            },
          )
        : Promise.resolve<{ name: string }[]>([]),
    ])
    if (filesResult.status === 'rejected') throw filesResult.reason
    if (currentLabelsResult.status === 'rejected')
      throw currentLabelsResult.reason
    const files = filesResult.value
    const currentLabels = currentLabelsResult.value
    const result = matchLabels({
      config,
      pullRequest: {
        files,
        branch: pullRequest.branch,
        title: pullRequest.title,
        body: pullRequest.body,
      },
    })

    for (const match of result.matches)
      core.info(`Found label for ${match.matcher}: '${match.label}'`)

    const labelsToRemove: string[] = []
    if (config['sync-labels']) {
      const managedLabels = new Set(
        config.autolabeler.flatMap((rule) =>
          rule.labels.map((label) => label.toLowerCase()),
        ),
      )
      const selectedLabels = new Set(
        result.labels.map((label) => label.toLowerCase()),
      )
      for (const { name } of currentLabels) {
        if (
          managedLabels.has(name.toLowerCase()) &&
          !selectedLabels.has(name.toLowerCase())
        )
          labelsToRemove.push(name)
      }
    }

    if (result.labels.length > 0) {
      if (input['dry-run']) {
        core.info(
          `[dry-run] Would add labels [${result.labels.join(', ')}] to PR #${pullRequest.number}`,
        )
      } else {
        await octokit.request(
          'POST /repos/{owner}/{repo}/issues/{issue_number}/labels',
          {
            ...context.repo,
            issue_number: pullRequest.number,
            labels: result.labels,
          },
        )
      }
    }
    for (const name of labelsToRemove) {
      if (input['dry-run']) {
        core.info(
          `[dry-run] Would remove label '${name}' from PR #${pullRequest.number}`,
        )
      } else {
        await octokit.request(
          'DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}',
          {
            ...context.repo,
            issue_number: pullRequest.number,
            name,
          },
        )
        core.info(`Removed label '${name}' from PR #${pullRequest.number}`)
      }
    }
    writeActionOutputs(actionOutputNames, {
      number: pullRequest.number.toString(),
      labels: result.labels.length > 0 ? result.labels.join(',') : undefined,
    })
  } catch (error) {
    core.setFailed(formatErrorMessage(error))
  }
}
