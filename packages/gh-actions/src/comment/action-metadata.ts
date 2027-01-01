export const actionInputNames = [
  'token',
  'pull-requests',
  'issues',
  'tag-name',
  'release-url',
  'comment-template',
  'dry-run',
] as const

export const actionOutputNames = [
  'resolved_issues',
  'commented_issues',
  'skipped_issues',
] as const
