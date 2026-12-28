import { formatErrorMessage } from '@release-drafter/core'
import type { GitHubOctokit } from '@release-drafter/github-adapter'

export type ReleaseCommentLogger = {
  info?: (message: string) => void
  warning?: (message: string) => void
}

export type ReleaseCommentClient = {
  octokit: GitHubOctokit
  graphql: GitHubOctokit['graphql']
}

export type CommentResolvedIssuesOptions = {
  owner: string
  repo: string
  tagName: string
  releaseUrl?: string
  pullRequests?: readonly number[]
  /**
   * Optional pre-computed same-repository issue numbers (for example from
   * Release Drafter's `issues` output). When provided, skips querying
   * `closingIssuesReferences` via GraphQL and validates each issue via REST.
   */
  issues?: readonly number[]
  commentTemplate?: string
  dryRun?: boolean
  logger?: ReleaseCommentLogger
}

export type CommentResolvedIssuesResult = {
  resolvedIssues: number[]
  commentedIssues: number[]
  skippedIssues: number[]
  failedQueries: Array<{ number: number; message: string }>
  failedComments: Array<{ number: number; message: string }>
}

export const DEFAULT_COMMENT_TEMPLATE =
  'This issue has been resolved in $RELEASE_LINK.'

type ClosingIssueNode = {
  number?: unknown
  state?: unknown
  stateReason?: unknown
  repository?: {
    nameWithOwner?: unknown
  } | null
}

type ClosingIssuesQueryData = {
  repository?: {
    pullRequest?: {
      closingIssuesReferences?: {
        pageInfo: {
          hasNextPage: boolean
          endCursor?: string | null
        }
        nodes?: Array<ClosingIssueNode | null> | null
      } | null
    } | null
  } | null
}

const FIND_PULL_REQUEST_CLOSING_ISSUES_QUERY = `
query findPullRequestClosingIssues(
  $owner: String!
  $repo: String!
  $number: Int!
  $cursor: String
) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      closingIssuesReferences(first: 100, after: $cursor) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          number
          state
          stateReason
          repository {
            nameWithOwner
          }
        }
      }
    }
  }
}
`

const normalizeNonEmpty = (value: string, label: string): string => {
  const normalized = value.trim()
  if (!normalized) throw new Error(`${label} must not be empty`)
  return normalized
}

const validateTagName = (tagName: string): string => {
  const normalized = normalizeNonEmpty(tagName, 'Release tag')
  if (
    /[\r\n]/u.test(normalized) ||
    normalized.includes('-->') ||
    normalized.includes('--!>')
  ) {
    throw new Error(`Invalid release tag: ${tagName}`)
  }
  return normalized
}

const validateOptionalReleaseUrl = (
  releaseUrl: string | undefined,
): string | undefined => {
  if (releaseUrl === undefined) return undefined
  const normalized = releaseUrl.trim()
  if (!normalized) return undefined
  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    throw new Error(`Invalid release URL: ${releaseUrl}`)
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Unsupported release URL protocol: ${releaseUrl}`)
  }
  return parsed.href
}

const normalizePositiveIntegers = (
  values: readonly unknown[],
  label: string,
): number[] => {
  const unique = new Set<number>()
  for (const entry of values) {
    if (
      typeof entry !== 'number' ||
      !Number.isSafeInteger(entry) ||
      entry <= 0
    ) {
      throw new Error(`Invalid ${label} number: ${String(entry)}`)
    }
    unique.add(entry)
  }
  return [...unique].sort((a, b) => a - b)
}

const parsePositiveIntegerArray = (
  raw: string,
  inputName: string,
  itemLabel: string,
): number[] => {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error(`Invalid ${inputName} JSON payload`)
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    throw new Error(`Invalid ${inputName} JSON payload`)
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`Expected ${inputName} to be a JSON array`)
  }
  return normalizePositiveIntegers(parsed, itemLabel)
}

/** Parse Release Drafter's `pull_requests` JSON array output into unique, sorted PR numbers. */
export const parsePullRequestNumbers = (raw: string): number[] =>
  parsePositiveIntegerArray(raw, 'pull_requests', 'pull request')

/** Parse Release Drafter's `issues` JSON array output into unique, sorted issue numbers. */
export const parseIssueNumbers = (raw: string): number[] =>
  parsePositiveIntegerArray(raw, 'issues', 'issue')

/** Build the hidden HTML marker used for idempotent release comments. */
export const formatReleaseCommentMarker = (tagName: string): string =>
  `<!-- release-drafter-release-comment: ${validateTagName(tagName)} -->`

const formatReleaseLink = (
  tagName: string,
  releaseUrl: string | undefined,
): string => {
  if (!releaseUrl) {
    const maxTicks = Math.max(
      0,
      ...Array.from(tagName.matchAll(/`+/gu), (match) => match[0].length),
    )
    const fence = '`'.repeat(maxTicks + 1)
    const needsPadding =
      tagName.startsWith('`') ||
      tagName.endsWith('`') ||
      (tagName.startsWith(' ') &&
        tagName.endsWith(' ') &&
        tagName.trim() !== '')
    return needsPadding
      ? `${fence} ${tagName} ${fence}`
      : `${fence}${tagName}${fence}`
  }
  const escapedTag = tagName
    .replaceAll('\\', '\\\\')
    .replaceAll('[', '\\[')
    .replaceAll(']', '\\]')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
  const safeUrl = releaseUrl
    .replaceAll('\\', '%5C')
    .replaceAll('(', '%28')
    .replaceAll(')', '%29')
  return `[${escapedTag}](${safeUrl})`
}

/** Build the markdown comment body posted to a resolved issue. */
export const formatReleaseComment = (options: {
  tagName: string
  releaseUrl?: string
  template?: string
}): string => {
  const normalizedTag = validateTagName(options.tagName)
  const normalizedUrl = validateOptionalReleaseUrl(options.releaseUrl)
  const releaseLink = formatReleaseLink(normalizedTag, normalizedUrl)
  const template = options.template?.trim() || DEFAULT_COMMENT_TEMPLATE
  const replacements: Record<string, string> = {
    $TAG_NAME: normalizedTag,
    $RELEASE_URL: normalizedUrl ?? '',
    $RELEASE_LINK: releaseLink,
  }
  const rendered = template.replace(
    /\$(?:RELEASE_LINK|RELEASE_URL|TAG_NAME)\b/gu,
    (placeholder) => replacements[placeholder] ?? placeholder,
  )
  return `${formatReleaseCommentMarker(normalizedTag)}\n${rendered}`
}

const isMissingPullRequestError = (
  data: ClosingIssuesQueryData,
  type: unknown,
  path: readonly unknown[],
): boolean =>
  type === 'NOT_FOUND' &&
  path.length === 2 &&
  path[0] === 'repository' &&
  path[1] === 'pullRequest' &&
  data.repository != null &&
  data.repository.pullRequest == null

const isSkippedClosingIssueError = (
  data: ClosingIssuesQueryData,
  type: unknown,
  path: readonly unknown[],
): boolean => {
  if (
    (type !== 'FORBIDDEN' && type !== 'NOT_FOUND') ||
    path.length < 5 ||
    path[0] !== 'repository' ||
    path[1] !== 'pullRequest' ||
    path[2] !== 'closingIssuesReferences' ||
    path[3] !== 'nodes' ||
    typeof path[4] !== 'number' ||
    !Number.isInteger(path[4]) ||
    path[4] < 0
  ) {
    return false
  }
  const nodes = data.repository?.pullRequest?.closingIssuesReferences?.nodes
  return (
    Array.isArray(nodes) && path[4] < nodes.length && nodes[path[4]] == null
  )
}

/**
 * Recovers partial GraphQL responses when every reported error is either a
 * `NOT_FOUND` on the pull request itself or a `FORBIDDEN` / `NOT_FOUND` on an
 * individual inaccessible linked issue node (including nested non-nullable
 * fields such as `repository` that bubble `null` to the node entry).
 */
const recoverPartialClosingIssuesData = (
  error: unknown,
): ClosingIssuesQueryData | undefined => {
  if (typeof error !== 'object' || error === null || !('errors' in error)) {
    return undefined
  }
  const { errors, data } = error as {
    errors?: unknown
    data?: ClosingIssuesQueryData | null
  }
  if (!Array.isArray(errors) || errors.length === 0 || !data) return undefined
  const onlyRecoverableErrors = errors.every((entry) => {
    if (typeof entry !== 'object' || entry === null) return false
    const { type, path } = entry as { type?: unknown; path?: unknown }
    return (
      Array.isArray(path) &&
      (isMissingPullRequestError(data, type, path) ||
        isSkippedClosingIssueError(data, type, path))
    )
  })
  return onlyRecoverableErrors ? data : undefined
}

const isCompletedCloseReason = (reason: unknown): boolean =>
  reason == null ||
  (typeof reason === 'string' && reason.toUpperCase() === 'COMPLETED')

const findSameRepoClosedIssuesForPullRequest = async (
  graphql: GitHubOctokit['graphql'],
  options: {
    owner: string
    repo: string
    pullRequestNumber: number
    logger?: ReleaseCommentLogger
  },
): Promise<number[]> => {
  const { owner, repo, pullRequestNumber, logger } = options
  const expectedRepo = `${owner}/${repo}`.toLowerCase()
  const issues = new Set<number>()
  let cursor: string | null = null
  let skippedInaccessible = 0

  while (true) {
    let data: ClosingIssuesQueryData
    try {
      data = await graphql<ClosingIssuesQueryData>(
        FIND_PULL_REQUEST_CLOSING_ISSUES_QUERY,
        {
          owner,
          repo,
          number: pullRequestNumber,
          cursor,
        },
      )
    } catch (error) {
      const recovered = recoverPartialClosingIssuesData(error)
      if (!recovered) throw error
      data = recovered
    }

    if (!data.repository) {
      throw new Error(
        `Query returned no repository for pull request #${pullRequestNumber}`,
      )
    }

    const pullRequest = data.repository.pullRequest
    if (pullRequest === null || pullRequest === undefined) {
      logger?.warning?.(
        `Pull request #${pullRequestNumber} was not found; skipping.`,
      )
      return []
    }

    const connection = pullRequest.closingIssuesReferences
    if (!connection) {
      throw new Error(
        `Query returned no closing issues connection for pull request #${pullRequestNumber}`,
      )
    }

    for (const node of connection.nodes ?? []) {
      if (!node) {
        skippedInaccessible += 1
        continue
      }
      if (
        typeof node.number !== 'number' ||
        !Number.isSafeInteger(node.number) ||
        node.number <= 0
      ) {
        continue
      }
      const nameWithOwner = node.repository?.nameWithOwner
      if (
        typeof nameWithOwner !== 'string' ||
        nameWithOwner.toLowerCase() !== expectedRepo
      ) {
        continue
      }
      if (
        node.state !== 'CLOSED' ||
        !isCompletedCloseReason(node.stateReason)
      ) {
        continue
      }
      issues.add(node.number)
    }

    if (!connection.pageInfo.hasNextPage) break
    const nextCursor = connection.pageInfo.endCursor ?? null
    if (!nextCursor || nextCursor === cursor) {
      throw new Error(
        `Query returned no advancing end cursor for pull request #${pullRequestNumber}`,
      )
    }
    cursor = nextCursor
  }

  if (skippedInaccessible > 0) {
    logger?.warning?.(
      `Skipped ${skippedInaccessible} inaccessible linked issue${skippedInaccessible === 1 ? '' : 's'} for pull request #${pullRequestNumber}.`,
    )
  }

  return [...issues]
}

const isNotFoundOrGone = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null || !('status' in error)) {
    return false
  }
  const status = (error as { status?: unknown }).status
  return status === 404 || status === 410
}

const isResolvedSameRepoIssue = async (
  octokit: GitHubOctokit,
  options: {
    owner: string
    repo: string
    issueNumber: number
    logger?: ReleaseCommentLogger
  },
): Promise<boolean> => {
  const { owner, repo, issueNumber, logger } = options
  try {
    const { data } = await octokit.request(
      'GET /repos/{owner}/{repo}/issues/{issue_number}',
      {
        owner,
        repo,
        issue_number: issueNumber,
      },
    )
    if (data.pull_request != null) {
      logger?.warning?.(
        `Target #${issueNumber} is a pull request, not an issue; skipping.`,
      )
      return false
    }
    if (data.state !== 'closed') {
      logger?.info?.(`Skipping open issue #${issueNumber}.`)
      return false
    }
    if (!isCompletedCloseReason(data.state_reason)) {
      logger?.info?.(
        `Skipping issue #${issueNumber} closed as ${String(data.state_reason)}.`,
      )
      return false
    }
    return true
  } catch (error) {
    if (isNotFoundOrGone(error)) {
      logger?.warning?.(`Issue #${issueNumber} was not found; skipping.`)
      return false
    }
    throw error
  }
}

const TRUSTED_COMMENT_AUTHOR_ASSOCIATIONS = new Set([
  'OWNER',
  'MEMBER',
  'COLLABORATOR',
])

const isTrustedReleaseCommentAuthor = (comment: {
  user?: { type?: string | null } | null
  author_association?: string
}): boolean =>
  comment.user?.type === 'Bot' ||
  (typeof comment.author_association === 'string' &&
    TRUSTED_COMMENT_AUTHOR_ASSOCIATIONS.has(comment.author_association))

const matchesReleaseCommentMarker = (
  body: string | null | undefined,
  marker: string,
): boolean => {
  if (typeof body !== 'string') return false
  return (
    body === marker ||
    body.startsWith(`${marker}\n`) ||
    body.startsWith(`${marker}\r\n`)
  )
}

const hasExistingReleaseComment = async (
  octokit: GitHubOctokit,
  options: {
    owner: string
    repo: string
    issueNumber: number
    marker: string
  },
): Promise<boolean> => {
  const { owner, repo, issueNumber, marker } = options
  for await (const { data: comments } of octokit.paginate.iterator(
    'GET /repos/{owner}/{repo}/issues/{issue_number}/comments',
    {
      owner,
      repo,
      issue_number: issueNumber,
      per_page: 100,
    },
  )) {
    for (const comment of comments) {
      if (
        isTrustedReleaseCommentAuthor(comment) &&
        matchesReleaseCommentMarker(comment.body, marker)
      ) {
        return true
      }
    }
  }
  return false
}

const isAmbiguousWriteFailure = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null || !('status' in error)) {
    return true
  }
  const status = (error as { status?: unknown }).status
  if (typeof status !== 'number') return true
  return status === 408 || status >= 500
}

const postIdempotentIssueComment = async (
  octokit: GitHubOctokit,
  options: {
    owner: string
    repo: string
    issueNumber: number
    tagName: string
    marker: string
    body: string
    dryRun: boolean
    logger?: ReleaseCommentLogger
  },
): Promise<'commented' | 'skipped' | 'dry-run'> => {
  const { owner, repo, issueNumber, tagName, marker, body, dryRun, logger } =
    options
  const alreadyCommented = await hasExistingReleaseComment(octokit, {
    owner,
    repo,
    issueNumber,
    marker,
  })
  if (alreadyCommented) {
    logger?.info?.(
      `Skipping issue #${issueNumber}; already commented for ${tagName}.`,
    )
    return 'skipped'
  }

  if (dryRun) {
    logger?.info?.(
      `[dry-run] Would comment on issue #${issueNumber} for ${tagName}.`,
    )
    return 'dry-run'
  }

  try {
    // Disable blind POST retries so a committed write that returns 504/timeout
    // cannot post duplicate comments.
    await octokit.request(
      'POST /repos/{owner}/{repo}/issues/{issue_number}/comments',
      {
        owner,
        repo,
        issue_number: issueNumber,
        body,
        request: { retries: 0 },
      },
    )
  } catch (error) {
    if (isAmbiguousWriteFailure(error)) {
      try {
        const committed = await hasExistingReleaseComment(octokit, {
          owner,
          repo,
          issueNumber,
          marker,
        })
        if (committed) {
          logger?.info?.(
            `Confirmed comment on issue #${issueNumber} for ${tagName} after ambiguous response.`,
          )
          return 'commented'
        }
      } catch {
        // Fall through and report the original POST failure.
      }
    }
    throw error
  }
  logger?.info?.(`Commented on issue #${issueNumber} for ${tagName}.`)
  return 'commented'
}

/**
 * Resolve same-repository closed issues—either validated directly from explicit
 * `issues` or discovered from `pullRequests` via GraphQL
 * `closingIssuesReferences`—and post an idempotent release comment on each.
 */
export const commentOnResolvedIssues = async (
  client: ReleaseCommentClient,
  options: CommentResolvedIssuesOptions,
): Promise<CommentResolvedIssuesResult> => {
  const owner = normalizeNonEmpty(options.owner, 'Repository owner')
  const repo = normalizeNonEmpty(options.repo, 'Repository name')
  const tagName = validateTagName(options.tagName)
  const releaseUrl = validateOptionalReleaseUrl(options.releaseUrl)
  const pullRequests = normalizePositiveIntegers(
    options.pullRequests ?? [],
    'pull request',
  )
  const explicitIssues =
    options.issues === undefined
      ? undefined
      : normalizePositiveIntegers(options.issues, 'issue')
  const dryRun = options.dryRun ?? false
  const logger = options.logger

  if (
    explicitIssues !== undefined
      ? explicitIssues.length === 0
      : pullRequests.length === 0
  ) {
    return {
      resolvedIssues: [],
      commentedIssues: [],
      skippedIssues: [],
      failedQueries: [],
      failedComments: [],
    }
  }

  const marker = formatReleaseCommentMarker(tagName)
  const body = formatReleaseComment({
    tagName,
    releaseUrl,
    template: options.commentTemplate,
  })

  const discoveredIssues = new Set<number>()
  const failedQueries: Array<{ number: number; message: string }> = []
  const failedComments: Array<{ number: number; message: string }> = []

  if (explicitIssues !== undefined) {
    for (const issueNumber of explicitIssues) {
      try {
        const resolved = await isResolvedSameRepoIssue(client.octokit, {
          owner,
          repo,
          issueNumber,
          logger,
        })
        if (resolved) discoveredIssues.add(issueNumber)
      } catch (error) {
        const message = formatErrorMessage(error)
        failedComments.push({ number: issueNumber, message })
        logger?.warning?.(`Failed to inspect issue #${issueNumber}: ${message}`)
      }
    }
  } else {
    for (const pullRequestNumber of pullRequests) {
      try {
        const issues = await findSameRepoClosedIssuesForPullRequest(
          client.graphql,
          {
            owner,
            repo,
            pullRequestNumber,
            logger,
          },
        )
        for (const issueNumber of issues) discoveredIssues.add(issueNumber)
      } catch (error) {
        const message = formatErrorMessage(error)
        failedQueries.push({ number: pullRequestNumber, message })
        logger?.warning?.(
          `Failed to query closing issues for pull request #${pullRequestNumber}: ${message}`,
        )
      }
    }
  }

  const resolvedIssues = [...discoveredIssues].sort((a, b) => a - b)
  const commentedIssues: number[] = []
  const skippedIssues: number[] = []

  for (const issueNumber of resolvedIssues) {
    try {
      const outcome = await postIdempotentIssueComment(client.octokit, {
        owner,
        repo,
        issueNumber,
        tagName,
        marker,
        body,
        dryRun,
        logger,
      })
      if (outcome === 'commented') commentedIssues.push(issueNumber)
      else if (outcome === 'skipped') skippedIssues.push(issueNumber)
    } catch (error) {
      const message = formatErrorMessage(error)
      failedComments.push({ number: issueNumber, message })
      logger?.warning?.(
        `Failed to comment on issue #${issueNumber}: ${message}`,
      )
    }
  }

  return {
    resolvedIssues,
    commentedIssues,
    skippedIssues,
    failedQueries,
    failedComments,
  }
}
