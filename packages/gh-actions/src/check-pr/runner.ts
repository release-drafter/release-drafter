import * as core from '@actions/core'
import {
  type Config,
  diagnosePullRequestValidationCondition,
  evaluatePullRequest,
  formatErrorMessage,
  mergeInputAndConfig,
  type ParsedConfig,
  type PullRequestEvaluation,
} from '@release-drafter/core'
import type { GitHubOctokit } from '@release-drafter/github-adapter'
import {
  parseActionInputs,
  writeActionOutputs,
} from '#/common/action-contract.ts'
import { ConfigError } from '#/common/config/config-error.ts'
import { getReleaseDrafterConfig } from '#/common/config/get-release-drafter-config.ts'
import { context } from '#/common/context.ts'
import { actionLogger, createActionGitHubClient } from '#/common/github.ts'
import { type ActionInput, actionInputSchema } from './action-input.schema.ts'
import { actionInputNames, actionOutputNames } from './action-metadata.ts'
import { parsePullRequestEvent } from './event.ts'

export type RunnerDependencies = {
  eventName: string
  payload: unknown
  getInput: () => ActionInput
  getConfig: (
    configName: string,
    token?: string,
    ref?: string,
  ) => Promise<Config>
}

const defaultDependencies = (): RunnerDependencies => {
  let octokit: GitHubOctokit | undefined
  return {
    eventName: context.eventName ?? '',
    payload: context.payload,
    getInput: () => parseActionInputs(actionInputNames, actionInputSchema),
    getConfig: (configName, token, ref = context.ref) => {
      if (!octokit && token) {
        octokit = createActionGitHubClient(token).octokit
      }
      return getReleaseDrafterConfig(
        configName,
        { ref, repo: context.repo },
        octokit ?? token,
      )
    },
  }
}

/** Check the current pull request without performing any write operation. */
export async function checkPullRequest(
  dependencies: RunnerDependencies = defaultDependencies(),
): Promise<void> {
  const pullRequest = parsePullRequestEvent(
    dependencies.eventName,
    dependencies.payload,
  )
  const input = dependencies.getInput()
  const baseSnapshot = { name: 'Base configuration', ref: pullRequest.baseRef }
  const proposedSnapshot = {
    name: 'Proposed configuration',
    ref: `refs/pull/${pullRequest.number}/head`,
  }
  const loadSnapshotConfig = (snapshot: { name: string; ref: string }) => {
    core.info(
      `${snapshot.name}: loading ${input['config-name']} (repository ref: ${snapshot.ref}).`,
    )
    return dependencies.getConfig(
      input['config-name'],
      input.token,
      snapshot.ref,
    )
  }
  const [baseResult, proposedResult] = await Promise.allSettled([
    loadSnapshotConfig(baseSnapshot),
    loadSnapshotConfig(proposedSnapshot),
  ])
  const failures: string[] = []
  const evaluations: PullRequestEvaluation[] = []
  for (const [snapshot, result] of [
    [baseSnapshot, baseResult],
    [proposedSnapshot, proposedResult],
  ] as const) {
    try {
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
          ? error.annotation(context.repo, proposedSnapshot.ref)
          : {}),
        title: `${snapshot.name}: Check PR failed`,
      })
    }
  }

  // Preserve the output's base-configuration meaning, even on a PR mismatch.
  const [baseEvaluation, proposedEvaluation] = evaluations
  if (baseEvaluation && proposedEvaluation) {
    writeActionOutputs(actionOutputNames, {
      labels: JSON.stringify(baseEvaluation.labels),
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
      const diagnosis = diagnosePullRequestValidationCondition(
        category.type,
        condition,
        pullRequest,
      )
      if (diagnosis.disposition !== 'evaluate') {
        const message =
          diagnosis.disposition === 'ignored-path-only'
            ? 'ignored (path-only).'
            : diagnosis.disposition === 'ignored-path-gated-exclude'
              ? 'ignored (path-gated without positive title or label predicates).'
              : diagnosis.disposition === 'ignored-change-type-only'
                ? 'ignored (change-type-only without title or label predicates).'
                : 'change-type does not match pull requests.'
        core.info(`Condition ${conditionIndex + 1}: ${message}`)
        return
      }
      if (diagnosis.changeTypeOnly) {
        core.info(
          `Condition ${conditionIndex + 1}: change-type ${diagnosis.changeTypeMatches ? 'matches' : 'does not match'} pull requests.`,
        )
        return
      }
      const changeTypeDetail = diagnosis.hasChangeTypes
        ? `change-type ${diagnosis.changeTypeMatches ? 'matches' : 'does not match'}, `
        : ''
      core.info(
        `Condition ${conditionIndex + 1}: ${changeTypeDetail}title ${diagnosis.titleMatches ? 'matches' : 'does not match'}, labels ${diagnosis.labelsMatch ? 'match' : 'do not match'}. Path predicates are ignored.`,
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
