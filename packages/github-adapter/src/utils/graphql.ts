import type {
  PullRequestFieldSelection,
  Repository,
} from '@release-drafter/core'
import type { GraphPullRequest } from '../types/github.ts'

export const GRAPHQL_NODE_LIMIT_BUDGET = 450_000

export const pullRequestKey = (pullRequest: GraphPullRequest) =>
  `${pullRequest.baseRepository?.nameWithOwner}#${pullRequest.number}`

export const clampPullRequestLimit = (pullRequestLimit: number) =>
  Math.min(Math.max(1, pullRequestLimit), 100)

export const maxCommitBatchSizeByNodeLimit = (pullRequestLimit: number) =>
  Math.max(
    1,
    Math.floor(GRAPHQL_NODE_LIMIT_BUDGET / (101 + pullRequestLimit * 101)),
  )

export const chunkItems = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, index * size + size),
  )

export const toPullRequestFieldVariables = (
  fields: PullRequestFieldSelection,
) => ({
  withPullRequestBody: fields.body,
  withPullRequestURL: fields.url,
  withBaseRefName: fields.baseRefName,
  withHeadRefName: fields.headRefName,
})

export const getGraphqlErrorPayload = <T = unknown>(
  error: unknown,
): { errors: unknown[]; data?: T | null } | undefined => {
  if (typeof error !== 'object' || error === null || !('errors' in error)) {
    return undefined
  }
  const { errors, data } = error as { errors?: unknown; data?: T | null }
  if (!Array.isArray(errors) || errors.length === 0) return undefined
  return { errors, data }
}

export const recoverPartialGraphqlData = <T>(
  error: unknown,
  isRecoverableEntry: (
    entry: { type?: unknown; path?: unknown },
    data: T | null | undefined,
  ) => boolean,
): { data: T | null | undefined } | undefined => {
  const payload = getGraphqlErrorPayload<T>(error)
  if (!payload) return undefined
  const recoverable = payload.errors.every((entry) => {
    if (typeof entry !== 'object' || entry === null) return false
    return isRecoverableEntry(
      entry as { type?: unknown; path?: unknown },
      payload.data,
    )
  })
  return recoverable ? { data: payload.data } : undefined
}

export const buildBatchedPullRequestQuery = (params: {
  operationName: string
  repository: Repository
  numbers: readonly number[]
  selection: string
  extraParams?: readonly string[]
  extraVariables?: Record<string, string | number | boolean>
}) => {
  const {
    operationName,
    repository,
    numbers,
    selection,
    extraParams = [],
    extraVariables = {},
  } = params
  const declarations = [
    '$owner: String!',
    '$name: String!',
    ...extraParams,
    ...numbers.map((_, index) => `$number${index}: Int!`),
  ].join(', ')
  const fields = numbers
    .map(
      (_, index) =>
        `pr${index}: pullRequest(number: $number${index}) { ${selection} }`,
    )
    .join('\n')
  const query = `query ${operationName}(${declarations}) {
        repository(owner: $owner, name: $name) {
          ${fields}
        }
      }`
  const variables: Record<string, string | number | boolean> = {
    owner: repository.owner,
    name: repository.name,
    ...extraVariables,
    ...Object.fromEntries(
      numbers.map((number, index) => [`number${index}`, number]),
    ),
  }
  return { query, variables }
}
