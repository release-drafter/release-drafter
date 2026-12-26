import { type } from 'arktype'
import {
  actionBooleanSchema,
  sharedActionInputDefinition,
} from '../common/shared-input.schema.ts'

export const actionInputSchema = type({
  ...sharedActionInputDefinition,
  'dry-run?': actionBooleanSchema,
})

export type ActionInput = typeof actionInputSchema.infer
