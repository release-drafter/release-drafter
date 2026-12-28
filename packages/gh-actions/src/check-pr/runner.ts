import * as core from '@actions/core'
import {
  classifyPullRequestValidationCondition,
  evaluatePullRequest,
  formatErrorMessage,
  matchesCategoryCondition,
  mergeInputAndConfig,
  type ParsedConfig,
  type PullRequestEvaluation,
} from '@release-drafter/core'
import {
  parseActionInputs,
  writeActionOutputs,
} from '../common/action-contract.ts'
import { ConfigError } from '../common/config/config-error.ts'
import { context } from '../common/context.ts'
import { actionLogger } from '../common/github.ts'
import { type ActionInput, actionInputSchema } from './action-input.schema.ts'
import { actionInputNames, actionOutputNames } from './action-metadata.ts'
import { parsePullRequestEvent } from './event.ts'
import { getConfig } from './get-config.ts'

export type RunnerDependencies = {
  eventName: string
  payload: unknown
  getInput: () => ActionInput
  getConfig: typeof getConfig
}

const defaultDependencies = (): RunnerDependencies => ({
  eventName: context.eventName,
  payload: context.payload,
  getInput: () => parseActionInputs(actionInputNames, actionInputSchema),
  getConfig,
})

/** Check the current pull request without performing any write operation. */
export async function checkPullRequest(
  dependencies: RunnerDependencies = defaultDependencies(),
): Promise<void> {
  const pullRequest = parsePullRequestEvent(
    dependencies.eventName,
    dependencies.payload,
  )
  const input = dependencies.getInput()
  const snapshots = [
    { name: 'Base configuration', ref: pullRequest.baseRef },
    {
      name: 'Proposed configuration',
      ref: `refs/pull/${pullRequest.number}/head`,
    },
  ] as const
  const configResults = await Promise.allSettled(
    snapshots.map(async (snapshot) => {
      core.info(
        `${snapshot.name}: loading ${input['config-name']} (repository ref: ${snapshot.ref}).`,
      )
      return dependencies.getConfig(
        input['config-name'],
        input.token,
        snapshot.ref,
      )
    }),
  )
  const failures: string[] = []
  const evaluations: PullRequestEvaluation[] = []
  for (const [index, snapshot] of snapshots.entries()) {
    try {
      const result = configResults[index]
      if (result.status === 'rejected') throw result.reason
      const config = mergeInputAndConfig({
        config: result.value,
        input: {},
        defaultCommitish: pullRequest.baseRef,
        logger: actionLogger,
      })
      const evaluation = evaluatePullRequest(pullRequest, config.categories)
      evaluations.push(evaluation)
      if (!evaluation.valid) {
        logMatchingRules(pullRequest, config.categories)
        throw new Error(
          `No configured changelog or version-resolver category matches the title or labels of pull request #${pullRequest.number}. Path-only conditions and fallback categories cannot pass Check PR.`,
        )
      }
      core.info(
        evaluation.skipped
          ? `${snapshot.name}: skipping excluded pull request #${pullRequest.number}.`
          : `${snapshot.name}: pull request #${pullRequest.number} matches the configuration.`,
      )
    } catch (error) {
      const message = `${snapshot.name} (${snapshot.ref}): ${formatErrorMessage(error)}`
      failures.push(message)
      core.error(message, {
        ...(error instanceof ConfigError
          ? error.annotation(context.repo, snapshots[1].ref)
          : {}),
        title: `${snapshot.name}: Check PR failed`,
      })
    }
  }

  // Preserve the output's base-configuration meaning, even on a PR mismatch.
  if (evaluations.length === snapshots.length) {
    writeActionOutputs(actionOutputNames, {
      labels: JSON.stringify(evaluations[0].labels),
    })
  }
  if (failures.length > 0) throw new Error(failures.join('\n'))
}

const logMatchingRules = (
  pullRequest: { title: string; labels: string[] },
  categories: ParsedConfig['categories'],
): void => {
  core.info(`PR title: ${JSON.stringify(pullRequest.title)}`)
  core.info(`PR labels: ${JSON.stringify(pullRequest.labels)}`)
  categories.forEach((category, index) => {
    const name = 'title' in category ? category.title : undefined
    core.info(
      `Category ${index + 1}${name ? ` (${JSON.stringify(name)})` : ''}, type ${category.type}: ${JSON.stringify(category.when)}`,
    )
    if (category.when.length === 0)
      core.info('Fallback category: cannot satisfy Check PR on its own.')
    category.when.forEach((condition, conditionIndex) => {
      const disposition = classifyPullRequestValidationCondition(
        category.type,
        condition,
      )
      if (disposition === 'ignored-path-only') {
        core.info(`Condition ${conditionIndex + 1}: ignored (path-only).`)
        return
      }
      if (disposition === 'ignored-path-gated-exclude') {
        core.info(
          `Condition ${conditionIndex + 1}: ignored (path-gated without positive title or label predicates).`,
        )
        return
      }
      if (disposition === 'ignored-change-type-only') {
        core.info(
          `Condition ${conditionIndex + 1}: ignored (change-type-only without title or label predicates).`,
        )
        return
      }
      if (disposition === 'non-pull-request') {
        core.info(
          `Condition ${conditionIndex + 1}: change-type does not match pull requests.`,
        )
        return
      }
      const hasChangeTypes = (condition['change-types']?.length ?? 0) > 0
      const changeTypeMatches =
        !hasChangeTypes || condition['change-types']!.includes('pull-request')
      const excludeLabels = condition['exclude-labels'] ?? []
      if (
        !condition.conventional &&
        condition.labels.length === 0 &&
        excludeLabels.length === 0
      ) {
        core.info(
          `Condition ${conditionIndex + 1}: change-type ${changeTypeMatches ? 'matches' : 'does not match'} pull requests.`,
        )
        return
      }
      const titleMatches = matchesCategoryCondition(
        {
          ...condition,
          'change-types': undefined,
          paths: [],
          labels: [],
          'exclude-labels': [],
        },
        pullRequest,
      )
      const labelsMatch = matchesCategoryCondition(
        {
          ...condition,
          'change-types': undefined,
          paths: [],
          conventional: undefined,
        },
        pullRequest,
      )
      const changeTypeDetail = hasChangeTypes
        ? `change-type ${changeTypeMatches ? 'matches' : 'does not match'}, `
        : ''
      core.info(
        `Condition ${conditionIndex + 1}: ${changeTypeDetail}title ${titleMatches ? 'matches' : 'does not match'}, labels ${labelsMatch ? 'match' : 'do not match'}. Path predicates are ignored.`,
      )
    })
  })
}

export async function run(): Promise<void> {
  try {
    await checkPullRequest()
  } catch (error) {
    core.setFailed(formatErrorMessage(error))
  }
}
