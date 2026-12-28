import type {
  Change,
  Commit,
  CommitAuthor,
  Issue,
  PullRequest,
} from './types.ts'

export const pullRequestKey = (
  pullRequest: Pick<PullRequest, 'baseRepository' | 'number'>,
) => `${pullRequest.baseRepository ?? ''}#${pullRequest.number}`

export const issueKey = (
  issue: Pick<Issue, 'repository' | 'number'>,
  fallbackRepository?: string | null,
) =>
  `${(issue.repository ?? fallbackRepository ?? '').toLowerCase()}#${issue.number}`

const subMillisecondRemainder = (timestamp: string): string => {
  const match = /:\d{2}\.(\d+)/.exec(timestamp)
  if (!match || match[1].length <= 3) return ''
  return match[1].slice(3).replace(/0+$/, '')
}

export const compareTimestamps = (a: string, b: string): number => {
  const aTime = Date.parse(a)
  const bTime = Date.parse(b)
  if (Number.isFinite(aTime) && Number.isFinite(bTime)) {
    if (aTime !== bTime) return aTime - bTime
    const aSubMs = subMillisecondRemainder(a)
    const bSubMs = subMillisecondRemainder(b)
    return aSubMs === bSubMs ? 0 : aSubMs < bSubMs ? -1 : 1
  }
  return a === b ? 0 : a < b ? -1 : 1
}

export const compareOptionalTimestamps = (
  left: string | null | undefined,
  right: string | null | undefined,
): number => {
  if (left && right) return compareTimestamps(left, right)
  if (!left && !right) return 0
  return left ? 1 : -1
}

export const comparePullRequestsByMergeOrder = (
  a: Pick<PullRequest, 'mergedAt' | 'number'>,
  b: Pick<PullRequest, 'mergedAt' | 'number'>,
): number =>
  compareOptionalTimestamps(a.mergedAt, b.mergedAt) || a.number - b.number

export const pullRequestsForChange = (change: Change): readonly PullRequest[] =>
  change.type === 'pull-request'
    ? [change.pullRequest]
    : change.type === 'issue'
      ? change.pullRequests
      : []

export const latestPullRequestMergedAt = (
  pullRequests: readonly PullRequest[],
): string | null | undefined => {
  let latest: string | undefined
  for (const pullRequest of pullRequests) {
    if (!pullRequest.mergedAt) continue
    if (!latest || compareTimestamps(pullRequest.mergedAt, latest) > 0) {
      latest = pullRequest.mergedAt
    }
  }
  return latest
}
export const splitCommitMessage = (message = '') => {
  const [title = '', ...body] = message.replaceAll('\r\n', '\n').split('\n')
  return { title, body: body.join('\n').replace(/^\n+/, '').trimEnd() }
}

export const changeTitle = (change: Change) => {
  if (change.type === 'pull-request') return change.pullRequest.title
  if (change.type === 'issue') return change.issue.title
  return splitCommitMessage(change.commit.message).title || change.commit.oid
}

export const changeReference = (change: Change) => {
  if (change.type === 'pull-request') return `#${change.pullRequest.number}`
  if (change.type === 'issue') {
    const baseRepository = change.pullRequests.find(
      (pullRequest) => pullRequest.baseRepository,
    )?.baseRepository
    const issueRepository = change.issue.repository
    if (
      issueRepository &&
      baseRepository &&
      issueRepository.toLowerCase() !== baseRepository.toLowerCase()
    ) {
      return `${issueRepository}#${change.issue.number}`
    }
    return `#${change.issue.number}`
  }
  const shortSha = change.commit.oid.slice(0, 7)
  return change.commit.url
    ? `[\`${shortSha}\`](${change.commit.url})`
    : `\`${shortSha}\``
}

export const changeDate = (change: Change) => {
  if (change.type === 'pull-request') return change.pullRequest.mergedAt
  if (change.type === 'issue') {
    return (
      change.issue.closedAt ?? latestPullRequestMergedAt(change.pullRequests)
    )
  }
  return change.commit.committedAt
}

export const changeUrl = (change: Change) => {
  if (change.type === 'pull-request') return change.pullRequest.url
  if (change.type === 'issue') return change.issue.url
  return change.commit.url
}

export const changeForCategory = (change: Change) => {
  if (change.type === 'pull-request') {
    return { ...change.pullRequest, changeType: 'pull-request' as const }
  }
  if (change.type === 'issue') {
    const changedFiles = [
      ...new Set(
        change.pullRequests.flatMap(
          (pullRequest) => pullRequest.changedFiles ?? [],
        ),
      ),
    ]
    return {
      title: change.issue.title,
      labels: change.issue.labels,
      changeType: 'issue' as const,
      ...(changedFiles.length > 0 ? { changedFiles } : {}),
    }
  }
  return { title: change.commit.message, changeType: 'commit' as const }
}

/** Uses adapter-provided authors when available, falling back to commit trailers. */
export const commitAuthors = (commit: Commit): CommitAuthor[] => {
  if (commit.authors) return commit.authors.filter((author) => author != null)

  const authors = commit.author ? [commit.author] : []
  const coauthorPattern = new RegExp(
    ['^Co-authored-by:', String.raw`\s*(.+?)\s*<([^>]+)>\s*$`].join(''),
    'gim',
  )
  for (const match of (commit.message ?? '').matchAll(coauthorPattern)) {
    const [, name, email] = match
    if (
      !authors.some(
        (author) =>
          (email && author.email?.toLowerCase() === email.toLowerCase()) ||
          (name && author.name === name),
      )
    ) {
      authors.push({ name, email })
    }
  }
  return authors
}

/** Returns the strongest available stable identity: login, then email, then name. */
export const commitAuthorKey = (author: CommitAuthor | null | undefined) => {
  if (author?.login) return `login:${author.login.toLowerCase()}`
  if (author?.email) return `email:${author.email.toLowerCase()}`
  if (author?.name) return `name:${author.name}`
  return undefined
}
