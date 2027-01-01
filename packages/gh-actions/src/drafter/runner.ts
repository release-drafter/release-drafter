import * as core from '@actions/core'
import {
  draftRelease,
  formatErrorMessage,
  mergeInputAndConfig,
  parseFilePatterns,
  type ReleaseInput,
  resolveReleaseAssets,
} from '@release-drafter/core'
import { parseActionInputs } from '../common/action-contract.ts'
import { getReleaseDrafterConfig } from '../common/config/get-release-drafter-config.ts'
import { context } from '../common/context.ts'
import {
  actionLogger,
  createActionGitHubAdapter,
  getRepository,
} from '../common/github.ts'
import { type ActionInput, actionInputSchema } from './action-input.schema.ts'
import { actionInputNames } from './action-metadata.ts'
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
    const adapter = createActionGitHubAdapter(input.token)
    const config = mergeInputAndConfig({
      config: await getReleaseDrafterConfig(
        input['config-name'],
        context,
        input.token,
        adapter.octokit,
      ),
      input,
      defaultCommitish: context.ref || (context.payload.ref as string),
      logger: actionLogger,
    })
    const repository = getRepository()
    const releaseInput = toReleaseInput(input)
    const assets = await resolveReleaseAssets(
      parseFilePatterns(input.files),
      input['if-no-files-found'],
      { logger: actionLogger },
    )
    const result = await draftRelease({
      adapter,
      config,
      input: releaseInput,
      logger: actionLogger,
      repository,
      ...(assets.size > 0 ? { assets } : {}),
    })
    setActionOutput(result)
  } catch (error) {
    core.setFailed(formatErrorMessage(error))
  }
}
