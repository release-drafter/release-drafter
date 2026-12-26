import { type } from 'arktype'
import { sharedActionInputDefinition } from '../common/shared-input.schema.ts'

export const actionInputSchema = type({
  ...sharedActionInputDefinition,
})

export type ActionInput = typeof actionInputSchema.infer
