import { type } from 'arktype'
import {
  actionBooleanSchema,
  actionPositiveIntegerSchema,
  sharedActionInputDefinition,
} from '../common/shared-input.schema.ts'

export const actionInputSchema = type({
  ...sharedActionInputDefinition,
  'dry-run?': actionBooleanSchema,
  'pr-number?': actionPositiveIntegerSchema,
})

export type ActionInput = typeof actionInputSchema.infer
