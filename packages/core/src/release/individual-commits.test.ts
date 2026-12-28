import { describe, expect, it, vi } from 'vite-plus/test'
import { splitCommitMessage } from '../change.ts'
import { configSchema } from '../config/config.schema.ts'
import { mergeInputAndConfig } from '../config/merge-input-and-config.ts'
import { type ForgeAdapter, type Logger, noopLogger } from '../ports.ts'
import type { Commit, PullRequest } from '../types.ts'
import { buildReleasePayload } from './build-release-payload.ts'
import { changeToString } from './change-to-string.ts'
import {
  generateContributorsSentence,
  generateNewContributorsList,
} from './generate-contributors-sentence.ts'
import { selectChanges } from './select-changes.ts'
import { sortChanges } from './sort-changes.ts'

const directCommit = (overrides: Partial<Commit> = {}): Commit => ({
  oid: '1234567890abcdef',
  url: 'https://example.test/owner/repo/commit/1234567890abcdef',
  authoredAt: '2026-01-01T00:00:00Z',
  committedAt: '2026-01-02T00:00:00Z',
  message: 'feat(core): add commits\n\nRendered from the commit body.',
  author: {
    login: 'commit-author',
    url: 'https://example.test/commit-author',
  },
  associationStatus: 'unassociated',
  ...overrides,
})

const pullRequest: PullRequest = {
  number: 42,
  title: 'fix: repair releases',
  url: 'https://example.test/owner/repo/pulls/42',
  mergedAt: '2026-01-03T00:00:00Z',
  baseRepository: 'owner/repo',
  author: { login: 'pr-author' },
}

const config = (overrides: Record<string, unknown> = {}) =>
  mergeInputAndConfig({
    config: configSchema.assert({
      commitish: 'main',
      template: '$CHANGES\n\n$CONTRIBUTORS',
      'include-commits': true,
      categories: [
        {
          title: 'Features',
          'semver-increment': 'minor',
          when: { conventional: { type: 'feat' } },
        },
        {
          title: 'Fixes',
          when: { conventional: { type: 'fix' } },
        },
      ],
      ...overrides,
    }),
    input: {},
    logger: noopLogger,
  })

describe('individual commit changes', () => {
  it('splits commit messages without retaining the separator', () => {
    expect(splitCommitMessage('Title\r\n\r\nBody\r\nline two')).toEqual({
      title: 'Title',
      body: 'Body\nline two',
    })
  })

  it('suppresses duplicate, associated, unresolved, and merge-result commits', () => {
    const warning = vi.fn<Logger['warning']>()
    const changes = selectChanges({
      commits: [
        directCommit(),
        directCommit(),
        directCommit({ oid: 'stronger-evidence' }),
        directCommit({
          oid: 'stronger-evidence',
          associationStatus: 'associated',
        }),
        directCommit({ oid: 'associated', associationStatus: 'associated' }),
        directCommit({
          oid: 'reported-association',
          associationStatus: 'unassociated',
          associatedPullRequests: [
            { number: 99, baseRepository: 'someone/else' },
          ],
        }),
        directCommit({ oid: 'unresolved', associationStatus: 'unresolved' }),
        directCommit({
          oid: 'merge-result',
          associationStatus: 'unassociated',
        }),
      ],
      pullRequests: [{ ...pullRequest, mergeCommitOid: 'merge-result' }],
      config: config(),
      logger: { ...noopLogger, warning },
    })

    expect(changes.map((change) => change.type)).toEqual([
      'pull-request',
      'commit',
    ])
    expect(changes[1]).toMatchObject({
      type: 'commit',
      commit: { oid: '1234567890abcdef' },
    })
    expect(warning).toHaveBeenCalledWith(
      'Skipped 1 commit because the forge could not determine its pull request association. It was omitted to prevent a potential duplicate release entry.',
    )
  })

  it('sorts pull requests and commits together by integration date', () => {
    const changes = selectChanges({
      commits: [directCommit()],
      pullRequests: [pullRequest],
      config: config(),
    })

    expect(
      sortChanges({ changes, config: config(), logger: noopLogger }).map(
        (change) => change.type,
      ),
    ).toEqual(['pull-request', 'commit'])
  })

  it('sorts dates chronologically across timezone offsets', () => {
    const changes = selectChanges({
      commits: [
        directCommit({
          oid: 'later',
          committedAt: '2026-01-02T01:00:00+01:00',
        }),
      ],
      pullRequests: [{ ...pullRequest, mergedAt: '2026-01-01T23:30:00Z' }],
      config: config({ 'sort-direction': 'ascending' }),
    })

    expect(
      sortChanges({
        changes,
        config: config({ 'sort-direction': 'ascending' }),
        logger: noopLogger,
      }).map((change) => change.type),
    ).toEqual(['pull-request', 'commit'])
  })

  it('sorts missing and invalid dates last', () => {
    const warning = vi.fn<Logger['warning']>()
    const changes = [
      {
        type: 'commit' as const,
        commit: directCommit({ committedAt: undefined }),
      },
      {
        type: 'commit' as const,
        commit: directCommit({ oid: 'bad', committedAt: 'bad' }),
      },
      { type: 'pull-request' as const, pullRequest },
    ]

    expect(
      sortChanges({
        changes,
        config: config(),
        logger: { ...noopLogger, warning },
      }).map((change) => (change.type === 'commit' ? change.commit.oid : 'pr')),
    ).toEqual(['pr', '1234567890abcdef', 'bad'])
    expect(warning).toHaveBeenCalledWith(
      'Failed to parse change date "bad". Sorting it last.',
    )
  })

  it('renders generic and commit-specific variables', () => {
    expect(
      changeToString({
        changes: [{ type: 'commit', commit: directCommit() }],
        commits: [directCommit()],
        serverUrl: 'https://example.test',
        config: config({
          'commit-template':
            '$CHANGE_TYPE $CHANGE_TITLE $CHANGE_REFERENCE $COMMIT_BODY $COMMIT_AUTHORED_DATE $COMMIT_COMMITTED_DATE $CHANGE_AUTHORS',
        }),
      }),
    ).toBe(
      'commit feat(core): add commits [`1234567`](https://example.test/owner/repo/commit/1234567890abcdef) Rendered from the commit body. 2026-01-01T00:00:00Z 2026-01-02T00:00:00Z @commit-author',
    )
  })

  it('includes direct commit coauthors from trailers', () => {
    const commit = directCommit({
      message:
        'feat: collaborate\n\nCo-authored-by: Grace Hopper <grace@example.com>',
    })

    expect(
      changeToString({
        changes: [{ type: 'commit', commit }],
        commits: [commit],
        serverUrl: 'https://example.test',
        config: config({ 'commit-template': '$CHANGE_AUTHORS' }),
      }),
    ).toBe('@commit-author, Grace Hopper')
  })

  it('deduplicates direct contributors by email when their names change', () => {
    const first = directCommit({
      oid: 'first',
      author: { name: 'J. Doe', email: 'person@example.com' },
    })
    const second = directCommit({
      oid: 'second',
      author: { name: 'Jane Doe', email: 'person@example.com' },
    })

    expect(
      generateContributorsSentence({
        commits: [first, second],
        changes: [
          { type: 'commit', commit: first },
          { type: 'commit', commit: second },
        ],
        serverUrl: 'https://example.test',
        config: config(),
      }),
    ).toBe('Jane Doe')
  })

  it('renders a primary direct commit author as a new contributor', () => {
    const commit = directCommit()

    expect(
      generateNewContributorsList({
        changes: [{ type: 'commit', commit }],
        newContributorLogins: new Set(),
        newCommitContributors: [{ login: 'commit-author' }],
        config: config(),
      }),
    ).toBe(
      '* @commit-author made their first contribution in [`1234567`](https://example.test/owner/repo/commit/1234567890abcdef)',
    )
  })

  it('excludes pre-filtered changes from new contributors', () => {
    const commit = directCommit({ message: 'docs: excluded change' })

    expect(
      generateNewContributorsList({
        changes: [{ type: 'commit', commit }],
        newContributorLogins: new Set(),
        newCommitContributors: [{ login: 'commit-author' }],
        config: config({
          categories: [
            {
              type: 'pre-exclude',
              when: { conventional: { type: 'docs' } },
            },
          ],
        }),
      }),
    ).toBe('* No new contributors')
  })

  it('keeps direct commits separate from PR groups and applies scoped rendering to both', async () => {
    const commit = directCommit({
      message: 'feat: bump lib to 2\n\n## Notes\ncommit <note>',
      committedAt: '2026-01-02T12:00:00Z',
      authors: [{ login: 'commit-author' }, { login: 'worker', type: 'Bot' }],
    })
    const result = await buildReleasePayload({
      adapter: { resolveCommitish: async () => 'main' },
      commits: [commit],
      pullRequests: [
        {
          ...pullRequest,
          number: 41,
          title: 'feat: bump lib to 1',
          mergedAt: '2026-01-01T00:00:00Z',
        },
        {
          ...pullRequest,
          title: 'feat: bump lib to 3',
          body: '## Notes\nPR <note>',
        },
      ],
      config: config({
        'pr-template':
          '$CHANGE_TITLE ($PR_NUMBERS) $CHANGE_BODY $CHANGE_AUTHORS',
        'commit-template': '$COMMIT_TITLE $COMMIT_BODY $CHANGE_AUTHORS',
        'change-authors-exclude-bots': true,
        'change-title-escapes': '*',
        'change-body-escapes': '<',
        categories: [
          {
            title: 'Features',
            'collapse-after': 2,
            'semver-increment': 'minor',
            when: { conventional: { type: 'feat' } },
          },
        ],
        'group-changes': [
          {
            pattern: '/^feat: bump (?<group>.+) to (?<version>\\d+)$/',
            'title-template':
              'feat: bump $GROUP from $FIRST_VERSION to $LAST_VERSION',
          },
        ],
        replacers: [
          { target: 'change-title', search: '/^feat: (.*)$/', replace: '*$1*' },
          { target: 'change-body', section: '## Notes' },
        ],
      }),
      input: { publish: false },
      lastRelease: { id: 1, tagName: 'v1.0.0' },
      logger: noopLogger,
      repository: {
        owner: 'owner',
        name: 'repo',
        serverUrl: 'https://example.test',
      },
    })

    expect(result.body).toContain(
      '\\*bump lib from 1 to 3\\* (#41, #42) PR \\<note> @pr-author',
    )
    expect(result.body).toContain(
      '\\*bump lib to 2\\* commit \\<note> @commit-author',
    )
    expect(result.body).not.toContain('<details>')
    expect(result.body).toContain(
      '[@worker[bot]](https://example.test/apps/worker)',
    )
    expect(result.resolvedVersion).toBe('1.1.0')
  })

  it('uses the same selected changes for changelog, versioning, and contributors', async () => {
    const resolveCommitish = vi
      .fn<ForgeAdapter['resolveCommitish']>()
      .mockResolvedValue('main')
    const result = await buildReleasePayload({
      adapter: { resolveCommitish },
      commits: [directCommit()],
      pullRequests: [pullRequest],
      config: config(),
      input: { publish: false },
      lastRelease: { id: 1, tagName: 'v1.0.0' },
      logger: noopLogger,
      repository: {
        owner: 'owner',
        name: 'repo',
        serverUrl: 'https://example.test',
      },
    })

    expect(result.body).toContain('## Features')
    expect(result.body).toContain(
      '* feat(core): add commits ([`1234567`](https://example.test/owner/repo/commit/1234567890abcdef)) @commit-author',
    )
    expect(result.body).toContain('## Fixes')
    expect(result.body).toContain('* fix: repair releases (#42) @pr-author')
    expect(result.body).toContain('@commit-author')
    expect(result.resolvedVersion).toBe('1.1.0')
  })

  it('orders new contributors deterministically when PRs and commits share the same timestamp', () => {
    const config = mergeInputAndConfig({
      config: configSchema.assert({ categories: [] }),
      input: {},
      defaultCommitish: 'main',
      logger: noopLogger,
    })

    const output = generateNewContributorsList({
      changes: [
        {
          type: 'pull-request',
          pullRequest: {
            number: 8,
            title: 'Second PR',
            mergedAt: '2026-01-02T00:00:00Z',
            author: { login: 'pr-eight' },
          },
        },
        {
          type: 'commit',
          commit: directCommit({
            oid: 'aaaaaaa',
            committedAt: '2026-01-02T00:00:00.000Z',
            author: { login: 'commit-one', name: 'Commit One' },
          }),
        },
        {
          type: 'pull-request',
          pullRequest: {
            number: 2,
            title: 'First PR',
            mergedAt: '2026-01-02T00:00:00+00:00',
            author: { login: 'pr-two' },
          },
        },
      ],
      newContributorLogins: new Set(['pr-eight', 'pr-two']),
      newCommitContributors: [{ login: 'commit-one', name: 'Commit One' }],
      config,
    })

    expect(output.split('\n')).toEqual([
      '* @pr-two made their first contribution in #2',
      '* @pr-eight made their first contribution in #8',
      '* @commit-one made their first contribution in [`aaaaaaa`](https://example.test/owner/repo/commit/1234567890abcdef)',
    ])
  })
})
