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
import {
  parseFilePatterns,
  resolveReleaseAssets,
  uploadReleaseAssets,
} from './release-assets.ts'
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
    const adapter = getGitHubAdapter(input.token)
    const repository = getRepository()
    const releaseInput = toReleaseInput(input)
    const assets = await resolveReleaseAssets(
      parseFilePatterns(input.files),
      input['if-no-files-found'],
    )
    // Upload to the draft first, then publish: assets cannot be added to an
    // immutable release after it is published.
    const isPullRequestMergeRef = /^refs\/pull\/\d+\/merge$/.test(
      config.commitish,
    )
    const publishAfterUpload =
      assets.size > 0 &&
      releaseInput.publish &&
      !releaseInput.dryRun &&
      !isPullRequestMergeRef
    if (publishAfterUpload) {
      core.info('Drafting release before uploading assets and publishing...')
    }
    const result = await draftRelease({
      adapter,
      config,
      input: publishAfterUpload
        ? { ...releaseInput, publish: false }
        : releaseInput,
      logger: actionLogger,
      repository,
    })
    if (assets.size > 0 && !result.release) {
      core.info(
        `[dry-run] Would upload release assets: ${[...assets.values()].join(', ')}`,
      )
    }
    if (assets.size > 0 && result.release) {
      await uploadReleaseAssets({
        assets,
        octokit: adapter.octokit,
        release: result.release,
        repository,
        isNewRelease: result.plan.action === 'create',
      })
      if (publishAfterUpload) {
        core.info('Publishing release...')
        result.release = await adapter.updateRelease({
          repository,
          release: result.release,
          payload: { ...result.releasePayload, draft: false },
        })
      }
    }
    setActionOutput(result)
  } catch (error) {
    core.setFailed(formatErrorMessage(error))
  }
}
