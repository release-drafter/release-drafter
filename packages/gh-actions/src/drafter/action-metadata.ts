import { defineActionInputNames } from '../common/action-contract.ts'
import type { ActionInput } from './action-input.schema.ts'

export const actionInputNames = defineActionInputNames<ActionInput>()([
  'config-name',
  'token',
  'name',
  'tag',
  'version',
  'from',
  'publish',
  'latest',
  'discussion-category-name',
  'prerelease',
  'prerelease-identifier',
  'include-pre-releases',
  'commitish',
  'header',
  'footer',
  'dry-run',
  'filter-by-range',
  'files',
  'if-no-files-found',
])

export const actionOutputNames = [
  'id',
  'html_url',
  'upload_url',
  'tag_name',
  'name',
  'resolved_version',
  'major_version',
  'minor_version',
  'patch_version',
  'body',
  'labels',
  'pull_requests',
  'issues',
] as const
