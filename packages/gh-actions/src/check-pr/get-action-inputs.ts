import { readActionInputs } from '../common/action-contract.ts'
import { resolveActionToken } from '../common/shared-input.schema.ts'
import { actionInputSchema } from './action-input.schema.ts'
import { actionInputNames } from './action-metadata.ts'

export const getActionInput = () =>
  actionInputSchema.assert(
    resolveActionToken(readActionInputs(actionInputNames)),
  )
