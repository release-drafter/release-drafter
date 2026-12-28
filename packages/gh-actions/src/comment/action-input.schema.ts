import { type } from 'arktype'
import {
  actionBooleanSchema,
  sharedActionInputDefinition,
} from '../common/shared-input.schema.ts'

export const actionInputSchema = type({
  token: sharedActionInputDefinition.token,
  'pull-requests': "string = '[]'",
  'issues?': 'string',
  'tag-name': type('string > 0').message("Missing required input 'tag-name'."),
  'release-url?': 'string',
  'comment-template?': 'string',
  'dry-run': actionBooleanSchema.default(false),
})

export type ActionInput = typeof actionInputSchema.infer
