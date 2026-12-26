import {
  booleanOrStringBoolSchema,
  commonConfigDefinition,
} from '@release-drafter/core'
import { type } from 'arktype'
import { sharedActionInputDefinition } from '../common/shared-input.schema.ts'

export const actionInputSchema = type({
  ...sharedActionInputDefinition,
  /** Ref, tag, branch, or commit SHA used only as the change comparison base. */
  'from?': 'string',
  'name?': 'string',
  'tag?': 'string',
  'version?': 'string',
  publish: booleanOrStringBoolSchema.default(false),
  'dry-run?': booleanOrStringBoolSchema,
  ...commonConfigDefinition,
})

export type ActionInput = typeof actionInputSchema.infer
