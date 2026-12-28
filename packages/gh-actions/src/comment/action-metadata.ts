import { defineActionInputNames } from '../common/action-contract.ts'
import type { ActionInput } from './action-input.schema.ts'

export const actionInputNames = defineActionInputNames<ActionInput>()([
  'token',
  'pull-requests',
  'issues',
  'tag-name',
  'release-url',
  'comment-template',
  'dry-run',
])

export const actionOutputNames = [
  'resolved_issues',
  'commented_issues',
  'skipped_issues',
] as const
