import { commonConfigDefinition } from '@release-drafter/core'
import { type } from 'arktype'
import {
  actionBooleanSchema,
  actionLatestSchema,
  sharedActionInputDefinition,
} from '../common/shared-input.schema.ts'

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
  'dry-run?': actionBooleanSchema,
  'latest?': actionLatestSchema,
  'prerelease?': actionBooleanSchema,
  'include-pre-releases?': actionBooleanSchema,
})

export type ActionInput = typeof actionInputSchema.infer
