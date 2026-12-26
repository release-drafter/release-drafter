import { booleanOrStringBoolSchema } from '@release-drafter/core'
import { type } from 'arktype'
import { sharedActionInputDefinition } from '../common/shared-input.schema.ts'

export const actionInputSchema = type({
  ...sharedActionInputDefinition,
  'dry-run?': booleanOrStringBoolSchema,
})

export type ActionInput = typeof actionInputSchema.infer
