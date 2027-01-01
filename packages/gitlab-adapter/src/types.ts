import type { Logger } from '@release-drafter/core'

export type GitLabFetch = typeof globalThis.fetch

export type ActiveGitLabAdapterLimits = {
  timeoutMs: number
  uploadTimeoutMs: number
  maxComparisonCommits: number
  maxPages: number
  pageSize: number
  maxItemsPerList: number
  maxChangedFiles: number
  maxAssociatedMergeRequests: number
  concurrency: number
  retries: number
  retryBaseDelayMs: number
  maxRetryDelayMs: number
}

export interface GitLabAdapterLimits extends ActiveGitLabAdapterLimits {
  /** @deprecated No longer enforced; retained for v8.1.x option compatibility. */
  maxResponseBytes?: number
  /** @deprecated No longer enforced; retained for v8.1.x option compatibility. */
  maxComparisonBytes?: number
  /** @deprecated No longer enforced; retained for v8.1.x option compatibility. */
  maxRequestsPerOperation?: number
}

export type GitLabAdapterOptions = {
  token: string
  fetch?: GitLabFetch
  logger?: Logger
  serverUrl?: string
  apiUrl?: string
  limits?: Partial<GitLabAdapterLimits>
}

export const defaultGitLabAdapterLimits: ActiveGitLabAdapterLimits = {
  timeoutMs: 10_000,
  uploadTimeoutMs: 300_000,
  maxComparisonCommits: 499,
  maxPages: 20,
  pageSize: 100,
  maxItemsPerList: 1_000,
  maxChangedFiles: 1_000,
  maxAssociatedMergeRequests: 100,
  concurrency: 4,
  retries: 2,
  retryBaseDelayMs: 100,
  maxRetryDelayMs: 60_000,
}

type GitLabUser = {
  username?: string
  name?: string
  web_url?: string
  bot?: boolean
}

export type GitLabCommit = {
  id?: string
  title?: string
  message?: string
  author_name?: string
  author_email?: string
  authored_date?: string
  committed_date?: string
  created_at?: string
  web_url?: string
  parent_ids?: string[] | null
}

export type GitLabMergeRequest = {
  iid?: number
  project_id?: number
  source_project_id?: number
  target_project_id?: number
  title?: string
  description?: string | null
  state?: string
  merged_at?: string | null
  target_branch?: string
  source_branch?: string
  web_url?: string
  author?: GitLabUser | null
  labels?: Array<string | { name?: string }> | null
  sha?: string
  merge_commit_sha?: string | null
  squash_commit_sha?: string | null
  changes_count?: string
  first_contribution?: boolean
}

export type GitLabIssue = {
  iid?: number
  project_id?: number
  title?: string
  description?: string | null
  state?: string
  confidential?: boolean
  created_at?: string | null
  closed_at?: string | null
  web_url?: string
  author?: GitLabUser | null
  labels?: Array<string | { name?: string }> | null
}

export type GitLabDiff = { old_path?: string; new_path?: string }

export type GitLabRelease = {
  name?: string | null
  tag_name?: string
  description?: string | null
  created_at?: string
  released_at?: string | null
  upcoming_release?: boolean | null
  commit?: GitLabCommit | null
  tag_path?: string
  _links?: { self?: string; edit_url?: string }
}

export type GitLabReleaseAssetLink = {
  id?: number
  name?: string | null
  url?: string | null
  direct_asset_path?: string | null
  direct_asset_url?: string | null
  link_type?: string | null
}

export type GitLabPackage = {
  id?: number
  name?: string | null
  version?: string | null
  package_type?: string | null
}

export type GitLabPackageFile = {
  id?: number
  file_name?: string | null
}

export type GitLabTag = { commit?: GitLabCommit | null }

export type GitLabProjectDetails = {
  id?: number
  default_branch?: string
}

export type GitLabComparison = {
  commits?: GitLabCommit[]
  compare_timeout?: boolean
  compare_same_ref?: boolean
}
