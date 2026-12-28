import {
  changeDate,
  changeReference,
  pullRequestKey,
  splitCommitMessage,
} from '../change.ts'
import type {
  Change,
  Commit,
  CommitAuthor,
  ParsedConfig,
  PullRequest,
  ReleaseAuthor,
} from '../types.ts'
import { generateAuthorsSentence } from './generate-contributors-sentence.ts'
import type { ChangeGroup } from './group-changes.ts'
import { applyReplacers, renderTemplate } from './render-template/index.ts'

type ChangeConfig = Pick<
  ParsedConfig,
  | 'change-template'
  | 'pr-template'
  | 'commit-template'
  | 'issue-template'
  | 'change-title-escapes'
  | 'change-body-escapes'
  | 'replacers'
  | 'change-authors-exclude-bots'
  | 'change-authors-exclude-merge-commits'
  | 'change-author-template'
  | 'change-authors-separator'
  | 'change-authors-final-separator'
>

const createEscapeRegex = (escapes: string | undefined, multiline?: boolean) =>
  escapes
    ? new RegExp(`[${RegExp.escape(escapes)}]|\`.*?\``, multiline ? 'gs' : 'g')
    : undefined

/** Escapes selected characters, skipping backtick-delimited text unless backticks are selected. */
const escapeChangeText = (params: {
  text: string | null | undefined
  escapes: string | undefined
  pattern: RegExp | undefined
  multiline?: boolean
}) => {
  if (params.text == null || !params.pattern) return params.text
  return params.text.replace(
    params.pattern,
    (match: string, offset: number, text: string) => {
      if (match.length > 1) return match
      if (match === '@' || match === '#') return `${match}<!---->`
      // An extra backslash could make already escaped HTML hidden again.
      // Keep title behavior, and preserve existing body escapes unless
      // backslashes themselves are selected for escaping.
      if (params.multiline && !params.escapes?.includes('\\')) {
        let start = offset
        while (start > 0 && text[start - 1] === '\\') start--
        if ((offset - start) % 2 === 1) return match
      }
      return `\\${match}`
    },
  )
}

export type ChangelogChange = Change & { group?: ChangeGroup }

const formatReleaseAuthor = (author: ReleaseAuthor | null | undefined) => {
  if (!author) return 'ghost'
  if (author.type === 'Bot') {
    const login = author.login.endsWith('[bot]')
      ? author.login
      : `${author.login}[bot]`
    return author.url ? `[${login}](${author.url})` : login
  }
  return author.login
}
const commitAuthorName = (author: CommitAuthor | null | undefined) => {
  if (!author) return 'ghost'
  return author.login ?? author.name ?? 'ghost'
}

const indexCommitsForPullRequests = (commits: readonly Commit[]) => {
  const byOid = new Map<string, number[]>()
  const byPullRequest = new Map<string, number[]>()

  for (const [index, commit] of commits.entries()) {
    const existingByOid = byOid.get(commit.oid)
    if (existingByOid) existingByOid.push(index)
    else byOid.set(commit.oid, [index])

    for (const pr of commit.associatedPullRequests ?? []) {
      if (!pr) continue
      const key = pullRequestKey(pr)
      const existingByPr = byPullRequest.get(key)
      if (existingByPr) existingByPr.push(index)
      else byPullRequest.set(key, [index])
    }
  }

  return (pullRequests: readonly PullRequest[]): Commit[] => {
    const matchedIndices = new Set<number>()
    for (const pullRequest of pullRequests) {
      if (pullRequest.mergeCommitOid) {
        for (const index of byOid.get(pullRequest.mergeCommitOid) ?? []) {
          matchedIndices.add(index)
        }
      }
      for (const index of byPullRequest.get(pullRequestKey(pullRequest)) ??
        []) {
        matchedIndices.add(index)
      }
    }
    if (matchedIndices.size <= 1) {
      for (const index of matchedIndices) return [commits[index]]
      return []
    }
    return [...matchedIndices]
      .sort((a, b) => a - b)
      .map((index) => commits[index])
  }
}

export const changeToString = (params: {
  categoryTitle?: string
  changes: ChangelogChange[]
  commits: Commit[]
  serverUrl: string
  config: ChangeConfig
}) => {
  const { config } = params
  const prTemplate = config['pr-template'] ?? config['change-template']
  const commitTemplate = config['commit-template'] ?? config['change-template']
  const issueTemplate = config['issue-template'] ?? config['change-template']
  const prNeedsAuthors = prTemplate.includes('$CHANGE_AUTHORS')
  const commitNeedsAuthors = commitTemplate.includes('$CHANGE_AUTHORS')
  const issueNeedsAuthors = issueTemplate.includes('$CHANGE_AUTHORS')
  const authorTemplate = config['change-author-template']
  const noAuthorsTemplate =
    prNeedsAuthors || commitNeedsAuthors || issueNeedsAuthors
      ? renderTemplate({
          template: authorTemplate,
          object: {
            $AUTHOR: 'ghost',
            $AUTHOR_MENTION: '@ghost',
            $AUTHOR_URL: '',
          },
        })
      : ''
  const titleEscapes = config['change-title-escapes']
  const bodyEscapes = config['change-body-escapes']
  const titleEscapePattern = createEscapeRegex(titleEscapes, false)
  const bodyEscapePattern = createEscapeRegex(bodyEscapes, true)
  const hasSectionRule = config.replacers.some(
    (rule) => rule.target === 'change-body' && rule.section !== undefined,
  )
  const getPullRequestCommits =
    (prNeedsAuthors || issueNeedsAuthors) && params.commits.length > 0
      ? indexCommitsForPullRequests(params.commits)
      : undefined

  const renderText = (text: string, target: 'change-title' | 'change-body') =>
    escapeChangeText({
      text: applyReplacers(text, config.replacers, target),
      escapes: target === 'change-title' ? titleEscapes : bodyEscapes,
      pattern:
        target === 'change-title' ? titleEscapePattern : bodyEscapePattern,
      multiline: target === 'change-body',
    })

  return params.changes
    .map((change) => {
      if (change.type === 'pull-request') {
        const { pullRequest } = change
        const groupPullRequests = change.group?.pullRequests ?? [pullRequest]
        const authors = prNeedsAuthors
          ? generateAuthorsSentence({
              commits: getPullRequestCommits?.(groupPullRequests) ?? [],
              pullRequests: groupPullRequests,
              serverUrl: params.serverUrl,
              excludeBots: config['change-authors-exclude-bots'],
              excludeMergeCommits:
                config['change-authors-exclude-merge-commits'],
              noAuthorsTemplate,
              authorTemplate,
              authorsSeparator: config['change-authors-separator'],
              authorsFinalSeparator: config['change-authors-final-separator'],
            })
          : ''
        const author = formatReleaseAuthor(pullRequest.author)
        const authorUrl = pullRequest.author?.url ?? ''
        const title = renderText(
          change.group?.title ?? pullRequest.title,
          'change-title',
        )
        const body =
          pullRequest.body == null && !hasSectionRule
            ? ''
            : renderText(pullRequest.body ?? '', 'change-body')
        return renderTemplate({
          template: prTemplate,
          object: {
            $CHANGE_TYPE: 'pull-request',
            $CHANGE_CATEGORY: params.categoryTitle ?? '',
            $CHANGE_TITLE: title,
            $CHANGE_BODY: body,
            $CHANGE_URL: pullRequest.url ?? '',
            $CHANGE_REFERENCE: `#${pullRequest.number}`,
            $CHANGE_AUTHOR: author,
            $CHANGE_AUTHOR_URL: authorUrl,
            $CHANGE_AUTHORS: authors,
            $CHANGE_DATE: pullRequest.mergedAt ?? '',
            $PR_NUMBER: pullRequest.number,
            $PR_NUMBERS: groupPullRequests
              .map(({ number }) => `#${number}`)
              .join(', '),
            $PR_TITLE: title,
            $PR_BODY: body,
            $PR_URL: pullRequest.url ?? '',
            $PR_AUTHOR: author,
            $PR_AUTHOR_URL: authorUrl,
            $PR_BASE_REF_NAME: pullRequest.baseRefName ?? '',
            $PR_HEAD_REF_NAME: pullRequest.headRefName ?? '',
            $PR_MERGED_DATE: pullRequest.mergedAt ?? '',
          },
        })
      }

      if (change.type === 'issue') {
        const { issue, pullRequests } = change
        const primaryPullRequest = pullRequests.at(-1)
        const hasClosingPullRequests = pullRequests.length > 0
        const authors = issueNeedsAuthors
          ? generateAuthorsSentence({
              commits: hasClosingPullRequests
                ? (getPullRequestCommits?.(pullRequests) ?? [])
                : [],
              pullRequests,
              issues: hasClosingPullRequests ? [] : [issue],
              serverUrl: params.serverUrl,
              excludeBots: config['change-authors-exclude-bots'],
              excludeMergeCommits:
                config['change-authors-exclude-merge-commits'],
              noAuthorsTemplate,
              authorTemplate,
              authorsSeparator: config['change-authors-separator'],
              authorsFinalSeparator: config['change-authors-final-separator'],
            })
          : ''
        const primaryAuthor = hasClosingPullRequests
          ? primaryPullRequest?.author
          : issue.author
        const changeAuthor = formatReleaseAuthor(primaryAuthor)
        const changeAuthorUrl = primaryAuthor?.url ?? ''
        const issueAuthor = formatReleaseAuthor(issue.author)
        const issueAuthorUrl = issue.author?.url ?? ''
        const title = renderText(issue.title, 'change-title')
        const body =
          issue.body == null && !hasSectionRule
            ? ''
            : renderText(issue.body ?? '', 'change-body')
        const reference = changeReference(change)
        const date = changeDate(change) ?? ''
        return renderTemplate({
          template: issueTemplate,
          object: {
            $CHANGE_TYPE: 'issue',
            $CHANGE_CATEGORY: params.categoryTitle ?? '',
            $CHANGE_TITLE: title,
            $CHANGE_BODY: body,
            $CHANGE_URL: issue.url ?? '',
            $CHANGE_REFERENCE: reference,
            $CHANGE_AUTHOR: changeAuthor,
            $CHANGE_AUTHOR_URL: changeAuthorUrl,
            $CHANGE_AUTHORS: authors,
            $CHANGE_DATE: date,
            $ISSUE_NUMBER: issue.number,
            $ISSUE_TITLE: title,
            $ISSUE_BODY: body,
            $ISSUE_URL: issue.url ?? '',
            $ISSUE_REPOSITORY: issue.repository ?? '',
            $ISSUE_AUTHOR: issueAuthor,
            $ISSUE_AUTHOR_URL: issueAuthorUrl,
            $ISSUE_CREATED_DATE: issue.createdAt ?? '',
            $ISSUE_CLOSED_DATE: issue.closedAt ?? '',
            $PR_NUMBERS: pullRequests
              .map(({ number }) => `#${number}`)
              .join(', '),
          },
        })
      }
      const { commit } = change
      const authors = commitNeedsAuthors
        ? generateAuthorsSentence({
            commits: [],
            pullRequests: [],
            directCommits: [commit],
            serverUrl: params.serverUrl,
            excludeBots: config['change-authors-exclude-bots'],
            noAuthorsTemplate,
            authorTemplate,
            authorsSeparator: config['change-authors-separator'],
            authorsFinalSeparator: config['change-authors-final-separator'],
          })
        : ''
      const message = splitCommitMessage(commit.message)
      const author = commitAuthorName(commit.author)
      const authorUrl = commit.author?.url ?? ''
      const title = renderText(message.title || commit.oid, 'change-title')
      const body = renderText(message.body, 'change-body')
      const reference = changeReference(change)
      return renderTemplate({
        template: commitTemplate,
        object: {
          $CHANGE_TYPE: 'commit',
          $CHANGE_CATEGORY: params.categoryTitle ?? '',
          $CHANGE_TITLE: title,
          $CHANGE_BODY: body,
          $CHANGE_URL: commit.url ?? '',
          $CHANGE_REFERENCE: reference,
          $CHANGE_AUTHOR: author,
          $CHANGE_AUTHOR_URL: authorUrl,
          $CHANGE_AUTHORS: authors,
          $CHANGE_DATE: commit.committedAt ?? '',
          $COMMIT_SHA: commit.oid,
          $COMMIT_SHA_SHORT: commit.oid.slice(0, 7),
          $COMMIT_TITLE: title,
          $COMMIT_BODY: body,
          $COMMIT_MESSAGE: commit.message ?? '',
          $COMMIT_URL: commit.url ?? '',
          $COMMIT_AUTHOR: author,
          $COMMIT_AUTHOR_URL: authorUrl,
          $COMMIT_AUTHORED_DATE: commit.authoredAt ?? '',
          $COMMIT_COMMITTED_DATE: commit.committedAt ?? '',
        },
      })
    })
    .join('\n')
}
