import * as core from '@actions/core'
import {
  draftRelease,
  formatErrorMessage,
  mergeInputAndConfig,
  type ReleaseInput,
} from '@release-drafter/core'
import { parseActionInputs } from '../common/action-contract.ts'
import { context } from '../common/context.ts'
import { actionLogger, getRepository } from '../common/github.ts'
import { type ActionInput, actionInputSchema } from './action-input.schema.ts'
import { actionInputNames } from './action-metadata.ts'
import { getConfig } from './get-config.ts'
import { getGitHubAdapter } from './github-adapter.ts'
import { setActionOutput } from './set-action-output.ts'

export const toReleaseInput = (input: ActionInput): ReleaseInput => ({
  ...(input.from !== undefined ? { from: input.from } : {}),
  ...(input.name !== undefined ? { name: input.name } : {}),
  ...(input.tag !== undefined ? { tag: input.tag } : {}),
  ...(input.version !== undefined ? { version: input.version } : {}),
  publish: input.publish,
  ...(input['dry-run'] !== undefined ? { dryRun: input['dry-run'] } : {}),
})

/** Run the Drafter action using core orchestration and the GitHub adapter. */
export async function run(): Promise<void> {
  try {
    core.info('Parsing inputs and configuration...')
    const input = parseActionInputs(actionInputNames, actionInputSchema)
    const config = mergeInputAndConfig({
      config: await getConfig(input['config-name'], input.token),
      input,
      defaultCommitish: context.ref || (context.payload.ref as string),
      logger: actionLogger,
    })
    const result = await draftRelease({
      adapter: getGitHubAdapter(input.token),
      config,
      input: toReleaseInput(input),
      logger: actionLogger,
      repository: getRepository(),
    })
    setActionOutput(result)
  } catch (error) {
    core.setFailed(formatErrorMessage(error))
  }
}
