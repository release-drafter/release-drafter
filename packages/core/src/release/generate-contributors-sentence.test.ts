import { describe, expect, it } from 'vite-plus/test'
import type { PullRequest } from '../types.ts'
import {
  formatChangeAuthors,
  generateContributorsSentence,
  generateNewContributorsList,
} from './generate-contributors-sentence.ts'

const pullRequest = (
  number: number,
  login: string,
  mergedAt: string,
): PullRequest => ({
  number,
  title: `Change ${number}`,
  baseRepository: 'acme/widgets',
  mergedAt,
  author: { login, url: `https://github.com/${login}` },
  url: `https://github.com/acme/widgets/pull/${number}`,
})

describe('contributor rendering', () => {
  it('retains named commit authors and orders PR authors before coauthors and bots', () => {
    const pullRequests = [
      { ...pullRequest(1, 'alice', '2026-01-01'), mergeCommitOid: 'merge' },
      {
        ...pullRequest(2, 'robot', '2026-01-02'),
        author: { login: 'robot', type: 'Bot' },
      },
    ]
    const mergeCommit = {
      oid: 'merge',
      associationStatus: 'associated' as const,
      authors: [
        { name: 'Named Author' },
        { login: 'zoe' },
        { login: 'worker[bot]' },
        null,
      ],
    }
    const unrelatedCommit = {
      oid: 'unrelated',
      associationStatus: 'unassociated' as const,
      author: { name: 'Excluded Author' },
    }
    expect(
      generateContributorsSentence({
        serverUrl: 'https://github.com/',
        changes: pullRequests.map((pullRequest) => ({
          type: 'pull-request',
          pullRequest,
        })),
        commits: [mergeCommit, unrelatedCommit],
        config: {
          categories: [],
          'exclude-contributors': [],
          'no-contributors-template': 'None',
        },
      }),
    ).toBe(
      '@alice, [@robot[bot]](https://github.com/apps/robot), Named Author, @zoe and [@worker[bot]](https://github.com/apps/worker)',
    )
    expect(
      formatChangeAuthors({
        serverUrl: 'https://github.com/',
        pullRequests,
        commits: [mergeCommit],
        noAuthorsTemplate: '@ghost',
        authorTemplate: '$AUTHOR_MENTION',
        authorsSeparator: ' | ',
        authorsFinalSeparator: ' + ',
      }),
    ).toBe(
      '@alice | [@robot[bot]](https://github.com/apps/robot) | Named Author | @zoe + [@worker[bot]](https://github.com/apps/worker)',
    )
  })

  it('uses each new contributor’s earliest PR and sorts ties by PR number', () => {
    const pullRequests = [
      pullRequest(4, 'alice', '2026-01-02'),
      pullRequest(3, 'bob', '2026-01-01'),
      pullRequest(2, 'alice', '2026-01-01'),
      pullRequest(5, 'alice', '2026-01-03'),
      pullRequest(6, 'excluded', '2026-01-01'),
      pullRequest(7, 'experienced', '2026-01-01'),
      { number: 8, title: 'No author' },
    ]
    expect(
      generateNewContributorsList({
        changes: pullRequests.map((pullRequest) => ({
          type: 'pull-request',
          pullRequest,
        })),
        newContributorLogins: new Set(['alice', 'bob', 'excluded']),
        config: {
          categories: [],
          'exclude-contributors': ['excluded'],
          'new-contributor-template':
            '$AUTHOR_MENTION in $CHANGE_REFERENCE ($CHANGE_URL)',
          'no-new-contributor-template': 'None',
        },
      }),
    ).toBe(
      '@alice in #2 (https://github.com/acme/widgets/pull/2)\n@bob in #3 (https://github.com/acme/widgets/pull/3)',
    )
  })

  it('falls back to commit oid for $CHANGE_TITLE and formats short SHA for $CHANGE_REFERENCE when a commit message is empty', () => {
    expect(
      generateNewContributorsList({
        changes: [
          {
            type: 'commit',
            commit: {
              oid: 'abcdef1234567890',
              message: '',
              associationStatus: 'unassociated',
              author: { login: 'alice' },
              url: 'https://github.com/acme/widgets/commit/abcdef1234567890',
            },
          },
        ],
        newContributorLogins: new Set(),
        newCommitContributors: [{ login: 'alice' }],
        config: {
          categories: [],
          'exclude-contributors': [],
          'new-contributor-template':
            '$AUTHOR_MENTION: $CHANGE_TITLE ($CHANGE_REFERENCE)',
          'no-new-contributor-template': 'None',
        },
      }),
    ).toBe(
      '@alice: abcdef1234567890 ([`abcdef1`](https://github.com/acme/widgets/commit/abcdef1234567890))',
    )
  })
})
