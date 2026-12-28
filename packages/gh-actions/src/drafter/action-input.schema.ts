import { commonConfigDefinition } from '@release-drafter/core'
import { type } from 'arktype'
import {
  actionBooleanSchema,
  actionLatestSchema,
  sharedActionInputDefinition,
} from '../common/shared-input.schema.ts'

const ifNoFilesFoundSchema = type('string.lower').to(
  "'warn' | 'error' | 'ignore'",
)

export const actionInputSchema = type({
  ...sharedActionInputDefinition,
  ...commonConfigDefinition,
  /** Ref, tag, branch, or commit SHA used only as the change comparison base. */
  'from?': 'string',
  'name?': 'string',
  'tag?': 'string',
  'version?': 'string',
  publish: actionBooleanSchema.default(false),
  /** Newline-separated glob patterns of files to upload as release assets. */
  'files?': 'string',
  /** Behavior when a pattern in `files` matches no files. */
  'if-no-files-found': ifNoFilesFoundSchema.default('warn'),
  'dry-run?': actionBooleanSchema,
  'latest?': actionLatestSchema,
  'prerelease?': actionBooleanSchema,
  'include-pre-releases?': actionBooleanSchema,
})

export type ActionInput = typeof actionInputSchema.infer
