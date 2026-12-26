import * as core from '@actions/core'
import type { components } from '@octokit/openapi-webhooks-types'
import { matchLabels } from '@release-drafter/autolabeler'
import { formatErrorMessage, mapConcurrent } from '@release-drafter/core'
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

const LABEL_REMOVAL_CONCURRENCY = 5

/** Run the Autolabeler action using package-owned config and matching logic. */
export async function run(): Promise<void> {
  try {
    const input = parseActionInputs(actionInputNames, actionInputSchema)
    core.info(
      `Running for event "${context.eventName || '[undefined]'}.${context.payload.action || '[undefined]'}"`,
    )
    if (
      context.eventName !== 'pull_request' &&
      context.eventName !== 'pull_request_target'
    ) {
      throw new Error(
        `Event type is wrong. Expected 'pull_request' or 'pull_request_target', received '${context.eventName}'`,
      )
    }

    const config = await getConfig(input['config-name'], input.token)
    const octokit = getGitHubOctokit(input.token)
    const payload = context.payload as PullRequestPayload
    const needsFiles = config.autolabeler.some((rule) => rule.files.length > 0)
    const [filesResult, currentLabelsResult] = await Promise.allSettled([
      needsFiles
        ? findGitHubPullRequestChangedFiles(getGitHubGraphql(input.token), {
            repository: getRepository(),
            number: payload.number,
          })
        : Promise.resolve<string[]>([]),
      config['sync-labels']
        ? octokit.paginate(
            'GET /repos/{owner}/{repo}/issues/{issue_number}/labels',
            { ...context.repo, issue_number: payload.number, per_page: 100 },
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
        branch: payload.pull_request.head.ref,
        title: payload.pull_request.title,
        body: payload.pull_request.body,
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
          `[dry-run] Would add labels [${result.labels.join(', ')}] to PR #${payload.number}`,
        )
      } else {
        await octokit.request(
          'POST /repos/{owner}/{repo}/issues/{issue_number}/labels',
          {
            ...context.repo,
            issue_number: payload.number,
            labels: result.labels,
          },
        )
      }
    }
    if (input['dry-run']) {
      for (const name of labelsToRemove) {
        core.info(
          `[dry-run] Would remove label '${name}' from PR #${payload.number}`,
        )
      }
    } else if (labelsToRemove.length > 0) {
      let failed = false
      const removals = await mapConcurrent(
        labelsToRemove,
        LABEL_REMOVAL_CONCURRENCY,
        async (name) => {
          if (failed) return { name, status: 'skipped' as const }
          try {
            await octokit.request(
              'DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}',
              {
                ...context.repo,
                issue_number: payload.number,
                name,
              },
            )
            return { name, status: 'removed' as const }
          } catch (error) {
            failed = true
            return { name, status: 'failed' as const, error }
          }
        },
      )
      for (const removal of removals) {
        if (removal.status === 'removed') {
          core.info(
            `Removed label '${removal.name}' from PR #${payload.number}`,
          )
        }
      }
      const firstFailure = removals.find(
        (removal) => removal.status === 'failed',
      )
      if (firstFailure) throw firstFailure.error
    }
    writeActionOutputs(actionOutputNames, {
      number: payload.number.toString(),
      labels: result.labels.length > 0 ? result.labels.join(',') : undefined,
    })
  } catch (error) {
    core.setFailed(formatErrorMessage(error))
  }
}
