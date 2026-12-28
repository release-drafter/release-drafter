import type { Logger, Repository } from '@release-drafter/core'
import type { GitHubOctokit } from '../utils/octokit.ts'

export type GitHubFetch = typeof globalThis.fetch

export type GitHubAdapterOptions = {
  token: string
  serverUrl?: string
  apiUrl?: string
  graphqlUrl?: string
  logger?: Logger
  octokit?: GitHubOctokit
  graphql?: GitHubOctokit['graphql']
  fetch?: GitHubFetch
  requestAgent?: object
  requestRetries?: number
  changedFilesConcurrency?: number
  contributorConcurrency?: number
}

export type RepositoryConfigRequest = {
  repository: Repository
  path: string
  ref?: string
}

export type GraphLinkedIssue = {
  number?: number | null
  title?: string | null
  url?: string | null
  body?: string | null
  createdAt?: string | null
  closedAt?: string | null
  repository?: { nameWithOwner?: string | null } | null
  author?: { __typename?: string; login: string; url?: string } | null
  labels?: { nodes?: Array<{ name?: string | null } | null> | null } | null
}

export type GraphPullRequest = {
  number: number
  title: string
  body?: string | null
  url?: string
  mergedAt?: string | null
  baseRefName?: string
  headRefName?: string
  baseRepository?: { nameWithOwner?: string | null } | null
  isCrossRepository?: boolean
  author?: { __typename?: string; login: string; url?: string } | null
  labels?: { nodes?: Array<{ name?: string | null } | null> | null } | null
  merged?: boolean
  mergeCommit?: { oid?: string | null } | null
}

export type GraphIssue = {
  number: number
  title: string
  body?: string | null
  url?: string
  createdAt?: string | null
  closedAt?: string | null
  stateReason?: string | null
  author?: { __typename?: string; login: string; url?: string } | null
  labels?: { nodes?: Array<{ name?: string | null } | null> | null } | null
}

export type GraphCommit = {
  id?: string
  oid: string
  url?: string
  authoredDate?: string
  committedDate?: string
  message?: string
  parents?: {
    totalCount?: number | null
  } | null
  author?: {
    name?: string | null
    email?: string | null
    avatarUrl?: string
    user?: {
      __typename?: string
      login?: string | null
      url?: string
    } | null
  } | null
  authors?: {
    nodes?: Array<{
      name?: string | null
      email?: string | null
      avatarUrl?: string
      user?: {
        __typename?: string
        login?: string | null
        url?: string
      } | null
    } | null> | null
  } | null
  associatedPullRequests?: {
    totalCount?: number
    nodes?: Array<GraphPullRequest | null> | null
  } | null
}
