import { trimTrailingSlashes } from '../refs.ts'
import {
  type CategoryEvaluation,
  filterChangesByPreCategories,
} from '../category-matching.ts'
import {
  changeDate,
  changeReference,
  changeTitle,
  changeUrl,
  commitAuthorKey,
  commitAuthors,
  compareOptionalTimestamps,
  pullRequestKey,
  pullRequestsForChange,
} from '../change.ts'
import type {
  Change,
  Commit,
  CommitAuthor,
  Issue,
  ParsedConfig,
  PullRequest,
  ReleaseAuthor,
} from '../types.ts'
import { renderTemplate } from './render-template/index.ts'

type Contributor =
  | { login: string; url?: string; isBot?: boolean }
  | { name: string; url?: string }

const botSuffix = '[bot]'

const getIncludedChanges = (
  changes: Change[],
  categories: ParsedConfig['categories'],
  evaluations?: ReadonlyMap<Change, CategoryEvaluation>,
) => {
  if (!evaluations) return filterChangesByPreCategories(changes, categories)
  const unevaluated = changes.filter((change) => !evaluations.has(change))
  if (unevaluated.length === 0) {
    return changes.filter((change) => evaluations.get(change)?.included)
  }
  const includedUnevaluated = new Set(
    filterChangesByPreCategories(unevaluated, categories),
  )
  return changes.filter(
    (change) =>
      evaluations.get(change)?.included ?? includedUnevaluated.has(change),
  )
}
export const formatBotLogin = (login: string, isBot = false) =>
  isBot && !login.endsWith(botSuffix) ? `${login}${botSuffix}` : login

const renderAuthorMention = (contributor: Contributor, serverUrl: string) => {
  if ('name' in contributor) return contributor.name
  const botUrl = contributor.login.endsWith(botSuffix)
    ? (contributor.url ??
      `${trimTrailingSlashes(serverUrl)}/apps/${contributor.login.slice(0, -botSuffix.length)}`)
    : undefined
  if (botUrl) {
    return `[@${contributor.login}](${botUrl})`
  }
  return `@${contributor.login}`
}

export const generateContributorsSentence = (params: {
  commits: Commit[]
  changes: Change[]
  evaluations?: ReadonlyMap<Change, CategoryEvaluation>
  serverUrl: string
  config: Pick<
    ParsedConfig,
    'categories' | 'exclude-contributors' | 'no-contributors-template'
  >
}) => {
  const { commits, changes, config, evaluations, serverUrl } = params
  const includedChanges = getIncludedChanges(
    changes,
    config.categories,
    evaluations,
  )
  const includedPullRequests = [
    ...new Map(
      includedChanges.flatMap((change) =>
        pullRequestsForChange(change).map(
          (pullRequest) => [pullRequestKey(pullRequest), pullRequest] as const,
        ),
      ),
    ).values(),
  ]
  return generateAuthorsSentence({
    commits,
    pullRequests: includedPullRequests,
    directCommits: includedChanges.flatMap((change) =>
      change.type === 'commit' ? [change.commit] : [],
    ),
    issues: includedChanges.flatMap((change) =>
      change.type === 'issue' && change.pullRequests.length === 0
        ? [change.issue]
        : [],
    ),
    serverUrl,
    excludeContributors: config['exclude-contributors'],
    noAuthorsTemplate: config['no-contributors-template'],
  })
}

const collectAndSortAuthors = (params: {
  commits: Commit[]
  commitsPreFiltered?: boolean
  pullRequests: PullRequest[]
  directCommits?: Commit[]
  issues?: Issue[]
  excludeContributors?: string[]
  excludeBots?: boolean
  excludeMergeCommits?: boolean
}): Contributor[] => {
  const { commits, pullRequests, directCommits = [], issues = [] } = params
  const includedPullRequestKeys = params.commitsPreFiltered
    ? undefined
    : new Set(pullRequests.map(pullRequestKey))
  const includedMergeCommitOids = params.commitsPreFiltered
    ? undefined
    : new Set(
        pullRequests.flatMap((pullRequest) =>
          pullRequest.mergeCommitOid ? [pullRequest.mergeCommitOid] : [],
        ),
      )
  const contributors = new Map<string, Contributor>()
  const pullRequestAuthorLogins = new Set<string>()

  const addAuthor = (author: CommitAuthor | null | undefined) => {
    if (
      params.excludeBots &&
      (author?.type === 'Bot' || author?.login?.endsWith(botSuffix))
    )
      return
    if (author?.login) {
      const isBot = author.type === 'Bot'
      const login = formatBotLogin(author.login, isBot)
      contributors.set(`login:${login}`, {
        login,
        url: author.url,
        isBot,
      })
    } else if (author?.name) {
      contributors.set(
        author.email
          ? `email:${author.email.toLowerCase()}`
          : `name:${author.name}`,
        {
          name: author.name,
          url: author.url,
        },
      )
    }
  }

  // Add from commits belonging to included pull requests
  for (const commit of commits) {
    if (
      !params.commitsPreFiltered &&
      !includedMergeCommitOids!.has(commit.oid) &&
      !commit.associatedPullRequests?.some(
        (pullRequest) =>
          pullRequest &&
          includedPullRequestKeys!.has(pullRequestKey(pullRequest)),
      )
    ) {
      continue
    }
    if (params.excludeMergeCommits && (commit.parentCount ?? 0) > 1) {
      continue
    }

    for (const author of commit.authors ??
      (commit.author ? [commit.author] : [])) {
      addAuthor(author)
    }
  }

  for (const commit of directCommits) {
    for (const author of commitAuthors(commit)) {
      addAuthor(author)
    }
  }

  const addReleaseAuthor = (
    author: ReleaseAuthor | null | undefined,
    isPullRequestAuthor: boolean,
  ) => {
    if (!author) return
    const isBot = author.type === 'Bot'
    const login = formatBotLogin(author.login, isBot)
    if (isPullRequestAuthor) pullRequestAuthorLogins.add(login)
    contributors.set(`login:${login}`, {
      login,
      url: author.url,
      isBot,
    })
  }

  for (const pullRequest of pullRequests) {
    addReleaseAuthor(pullRequest.author, true)
  }

  for (const issue of issues) {
    addReleaseAuthor(issue.author, false)
  }

  return [...contributors.values()]
    .filter(
      (contributor) =>
        !(params.excludeContributors ?? []).some((excluded) =>
          'name' in contributor
            ? excluded === contributor.name
            : excluded === contributor.login ||
              `${excluded}${botSuffix}` === contributor.login,
        ),
    )
    .sort((a, b) => {
      const aIsPullRequestAuthor =
        'login' in a && pullRequestAuthorLogins.has(a.login)
      const bIsPullRequestAuthor =
        'login' in b && pullRequestAuthorLogins.has(b.login)
      if (aIsPullRequestAuthor !== bIsPullRequestAuthor) {
        return aIsPullRequestAuthor ? -1 : 1
      }

      const aIsBot = 'login' in a && (a.isBot || a.login.endsWith(botSuffix))
      const bIsBot = 'login' in b && (b.isBot || b.login.endsWith(botSuffix))
      if (aIsBot !== bIsBot) return aIsBot ? 1 : -1

      const aName = 'name' in a ? a.name : a.login
      const bName = 'name' in b ? b.name : b.login
      return aName.localeCompare(bName)
    })
}

const formatAuthorsSentence = (params: {
  contributors: readonly Contributor[]
  serverUrl: string
  noAuthorsTemplate?: string
  authorTemplate?: string
  authorsSeparator?: string
  authorsFinalSeparator?: string
}): string => {
  const { contributors } = params
  if (contributors.length === 0) {
    return params.noAuthorsTemplate ?? ''
  }

  if (params.authorTemplate !== undefined) {
    const authorTemplate = params.authorTemplate
    const authors = contributors.map((contributor) => {
      const author =
        'name' in contributor ? contributor.name : contributor.login
      return renderTemplate({
        template: authorTemplate,
        object: {
          $AUTHOR: author,
          $AUTHOR_MENTION: renderAuthorMention(contributor, params.serverUrl),
          $AUTHOR_URL: contributor.url ?? '',
        },
      })
    })
    const separator = params.authorsSeparator ?? ', '
    if (params.authorsFinalSeparator !== undefined && authors.length > 1) {
      return `${authors.slice(0, -1).join(separator)}${params.authorsFinalSeparator}${authors.at(-1)}`
    }
    return authors.join(separator)
  }

  const mentions = contributors.map((contributor) =>
    renderAuthorMention(contributor, params.serverUrl),
  )
  if (mentions.length > 1) {
    return `${mentions.slice(0, -1).join(', ')} and ${mentions.slice(-1).join('')}`
  }
  return mentions[0]
}

export const generateAuthorsSentence = (params: {
  commits: Commit[]
  commitsPreFiltered?: boolean
  pullRequests: PullRequest[]
  directCommits?: Commit[]
  issues?: Issue[]
  serverUrl: string
  excludeContributors?: string[]
  excludeBots?: boolean
  excludeMergeCommits?: boolean
  noAuthorsTemplate?: string
  authorTemplate?: string
  authorsSeparator?: string
  authorsFinalSeparator?: string
}) =>
  formatAuthorsSentence({
    contributors: collectAndSortAuthors(params),
    serverUrl: params.serverUrl,
    noAuthorsTemplate: params.noAuthorsTemplate,
    authorTemplate: params.authorTemplate,
    authorsSeparator: params.authorsSeparator,
    authorsFinalSeparator: params.authorsFinalSeparator,
  })

export const generateNewContributorsList = (params: {
  changes: Change[]
  evaluations?: ReadonlyMap<Change, CategoryEvaluation>
  newContributorLogins: ReadonlySet<string>
  newCommitContributors?: readonly CommitAuthor[]
  config: Pick<
    ParsedConfig,
    | 'categories'
    | 'exclude-contributors'
    | 'new-contributor-template'
    | 'no-new-contributor-template'
  >
}) => {
  const {
    changes,
    evaluations,
    newContributorLogins,
    newCommitContributors = [],
    config,
  } = params
  // Selection removes duplicate and associated commits; each release-body
  // renderer still applies pre-categories to decide which changes contribute.
  const includedChanges = getIncludedChanges(
    changes,
    config.categories,
    evaluations,
  )
  type AttributedChange = Extract<Change, { type: 'pull-request' | 'commit' }>
  const firstChangeByContributor = new Map<
    string,
    { change: AttributedChange; author: CommitAuthor }
  >()
  const newCommitContributorKeys = new Set(
    newCommitContributors.flatMap((author) => {
      const key = commitAuthorKey(author)
      return key ? [key] : []
    }),
  )

  const attributedChanges: AttributedChange[] = includedChanges.flatMap(
    (change): AttributedChange[] =>
      change.type === 'issue'
        ? change.pullRequests.map((pullRequest) => ({
            type: 'pull-request' as const,
            pullRequest,
          }))
        : [change],
  )

  const compareAttributedChanges = (
    left: AttributedChange,
    right: AttributedChange,
  ): number => {
    const dateOrder = compareOptionalTimestamps(
      changeDate(left),
      changeDate(right),
    )
    if (dateOrder !== 0) return dateOrder
    if (left.type !== right.type) {
      return left.type === 'pull-request' ? -1 : 1
    }
    if (left.type === 'pull-request') {
      return (
        left.pullRequest.number -
        (right as Extract<AttributedChange, { type: 'pull-request' }>)
          .pullRequest.number
      )
    }
    return left.commit.oid.localeCompare(
      (right as Extract<AttributedChange, { type: 'commit' }>).commit.oid,
    )
  }

  for (const change of attributedChanges) {
    const author =
      change.type === 'pull-request'
        ? change.pullRequest.author
        : change.commit.author
    if (!author) continue
    const key = commitAuthorKey(author)
    if (!key) continue
    const isNew =
      change.type === 'pull-request'
        ? Boolean(author.login && newContributorLogins.has(author.login))
        : newCommitContributorKeys.has(key)
    if (!isNew) continue
    const identity =
      author.login ?? ('name' in author ? author.name : undefined)
    if (identity && config['exclude-contributors'].includes(identity)) continue

    const previous = firstChangeByContributor.get(key)
    if (!previous || compareAttributedChanges(change, previous.change) < 0) {
      firstChangeByContributor.set(key, { change, author })
    }
  }

  const entries = [...firstChangeByContributor.values()].sort((a, b) =>
    compareAttributedChanges(a.change, b.change),
  )
  if (entries.length === 0) return config['no-new-contributor-template']

  return entries
    .map(({ change, author }) => {
      const login = author.login
      const title = changeTitle(change)
      const url = changeUrl(change) ?? ''
      const reference = changeReference(change)
      return renderTemplate({
        template: config['new-contributor-template'],
        object: {
          $AUTHOR: login ?? author.name ?? 'ghost',
          $AUTHOR_MENTION: login ? `@${login}` : (author.name ?? 'ghost'),
          $AUTHOR_URL: author.url ?? '',
          $CHANGE_TYPE: change.type,
          $CHANGE_TITLE: title,
          $CHANGE_URL: url,
          $CHANGE_REFERENCE: reference,
          $CHANGE_DATE: changeDate(change) ?? '',
        },
      })
    })
    .join('\n')
}
