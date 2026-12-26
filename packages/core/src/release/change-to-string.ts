import {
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
} from '../types.ts'
import { renderAuthorsSentence } from './generate-contributors-sentence.ts'
import type { ChangeGroup } from './group-changes.ts'
import { applyReplacers, renderTemplate } from './render-template/index.ts'

type ChangeConfig = Pick<
  ParsedConfig,
  | 'change-template'
  | 'pr-template'
  | 'commit-template'
  | 'change-title-escapes'
  | 'change-body-escapes'
  | 'replacers'
  | 'change-authors-exclude-bots'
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

export const createChangeRenderer = (params: {
  commits: Commit[]
  serverUrl: string
  config: ChangeConfig
}) => {
  const { config, serverUrl } = params
  const prTemplate = config['pr-template'] ?? config['change-template']
  const commitTemplate = config['commit-template'] ?? config['change-template']
  const prNeedsAuthors = prTemplate.includes('$CHANGE_AUTHORS')
  const commitNeedsAuthors = commitTemplate.includes('$CHANGE_AUTHORS')
  const authorTemplate = config['change-author-template']
  const noAuthorsTemplate =
    prNeedsAuthors || commitNeedsAuthors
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
    prNeedsAuthors && params.commits.length > 0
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

  return (renderParams: {
    categoryTitle?: string
    changes: ChangelogChange[]
  }) =>
    renderParams.changes
      .map((change) => {
        if (change.type === 'pull-request') {
          const { pullRequest } = change
          const groupPullRequests = change.group?.pullRequests ?? [pullRequest]
          const authors = prNeedsAuthors
            ? renderAuthorsSentence({
                commits: getPullRequestCommits?.(groupPullRequests) ?? [],
                commitsPreFiltered: true,
                pullRequests: groupPullRequests,
                serverUrl,
                excludeBots: config['change-authors-exclude-bots'],
                noAuthorsTemplate,
                authorTemplate,
                authorsSeparator: config['change-authors-separator'],
                authorsFinalSeparator: config['change-authors-final-separator'],
              })
            : ''
          const author = pullRequest.author
            ? pullRequest.author.type === 'Bot'
              ? `[${pullRequest.author.login}[bot]](${pullRequest.author.url})`
              : pullRequest.author.login
            : 'ghost'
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
              $CHANGE_CATEGORY: renderParams.categoryTitle ?? '',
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

        const { commit } = change
        const authors = commitNeedsAuthors
          ? renderAuthorsSentence({
              commits: [],
              commitsPreFiltered: true,
              pullRequests: [],
              directCommits: [commit],
              serverUrl,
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
            $CHANGE_CATEGORY: renderParams.categoryTitle ?? '',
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

export const changeToString = (params: {
  categoryTitle?: string
  changes: ChangelogChange[]
  commits: Commit[]
  serverUrl: string
  config: ChangeConfig
}) =>
  createChangeRenderer({
    commits: params.commits,
    serverUrl: params.serverUrl,
    config: params.config,
  })({
    categoryTitle: params.categoryTitle,
    changes: params.changes,
  })
