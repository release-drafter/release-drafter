export { type ActionInput, actionInputSchema } from './action-input.schema.ts'
export {
  commentOnResolvedIssues,
  DEFAULT_COMMENT_TEMPLATE,
  formatReleaseComment,
  formatReleaseCommentMarker,
  parseIssueNumbers,
  parsePullRequestNumbers,
  type CommentResolvedIssuesOptions,
  type CommentResolvedIssuesResult,
  type ReleaseCommentClient,
  type ReleaseCommentLogger,
} from './comment-release.ts'
export { run } from './runner.ts'
