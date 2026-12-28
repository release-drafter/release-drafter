import { describe, expect, it, vi } from 'vite-plus/test'
import { configSchema } from '../config/config.schema.ts'
import { mergeInputAndConfig } from '../config/merge-input-and-config.ts'
import { type ForgeAdapter, type Logger, noopLogger } from '../ports.ts'
import { draftRelease } from '../release-orchestration.ts'
import type { Commit, Issue, PullRequest, Release } from '../types.ts'
import { buildReleasePayloadWithMetadata } from './build-release-payload.ts'
import { changeToString } from './change-to-string.ts'
import {
  generateContributorsSentence,
  generateNewContributorsList,
} from './generate-contributors-sentence.ts'
import { selectChanges } from './select-changes.ts'
import { sortChanges } from './sort-changes.ts'

const repository = {
  owner: 'owner',
  name: 'repo',
  serverUrl: 'https://github.com',
}

const makeIssue = (overrides: Partial<Issue> = {}): Issue => ({
  number: 10,
  title: 'Fix crash on startup',
  body: 'Detailed issue description',
  url: 'https://github.com/owner/repo/issues/10',
  createdAt: '2026-01-01T00:00:00Z',
  closedAt: '2026-01-05T12:00:00Z',
  repository: 'owner/repo',
  author: {
    login: 'reporter',
    url: 'https://github.com/reporter',
    type: 'User',
  },
  labels: ['bug'],
  ...overrides,
})

const makePullRequest = (
  overrides: Partial<PullRequest> = {},
): PullRequest => ({
  number: 42,
  title: 'fix: resolve startup panic',
  body: 'Closes #10',
  url: 'https://github.com/owner/repo/pull/42',
  mergedAt: '2026-01-05T12:00:00Z',
  baseRepository: 'owner/repo',
  author: {
    login: 'code-author',
    url: 'https://github.com/code-author',
    type: 'User',
  },
  labels: ['pr-label'],
  changedFiles: ['src/startup.ts'],
  mergeCommitOid: 'merge-sha-42',
  ...overrides,
})

const makeConfig = (overrides: Record<string, unknown> = {}) =>
  mergeInputAndConfig({
    config: configSchema.assert({
      commitish: 'main',
      template: '$CHANGES\n\n$CONTRIBUTORS\n\n$NEW_CONTRIBUTORS',
      'use-linked-issues': true,
      ...overrides,
    }),
    input: {},
    logger: noopLogger,
  })

describe('linked issues', () => {
  it('replaces a PR with its single linked issue while crediting code authors', async () => {
    const issue = makeIssue()
    const pr = makePullRequest({ linkedIssues: [issue] })
    const commit: Commit = {
      oid: 'merge-sha-42',
      associationStatus: 'associated',
      associatedPullRequests: [{ number: 42, baseRepository: 'owner/repo' }],
      authors: [
        { login: 'code-author', url: 'https://github.com/code-author' },
        { login: 'coauthor', url: 'https://github.com/coauthor' },
      ],
    }

    const { releasePayload, labels, pullRequests } =
      await buildReleasePayloadWithMetadata({
        adapter: { resolveCommitish: async () => 'main' },
        commits: [commit],
        pullRequests: [pr],
        newContributorLogins: new Set(['code-author']),
        config: makeConfig({
          categories: [
            {
              title: 'Bug Fixes',
              'semver-increment': 'patch',
              when: { label: 'bug' },
            },
            {
              title: 'Features',
              'semver-increment': 'minor',
              when: { label: 'pr-label' },
            },
          ],
        }),
        input: { publish: false },
        lastRelease: { id: 1, tagName: 'v1.0.0' },
        logger: noopLogger,
        repository,
      })

    expect(releasePayload.body).toContain('## Bug Fixes')
    expect(releasePayload.body).not.toContain('## Features')
    expect(releasePayload.body).toContain(
      '* Fix crash on startup (#10) @code-author, @coauthor',
    )
    expect(releasePayload.body).not.toContain('resolve startup panic')
    // Contributors credit code authors, not the issue reporter
    expect(releasePayload.body).toContain('@code-author and @coauthor')
    expect(releasePayload.body).not.toContain('@reporter')
    // New contributors credit the PR author pointing to their closing PR
    expect(releasePayload.body).toContain(
      '* @code-author made their first contribution in #42',
    )
    expect(releasePayload.resolvedVersion).toBe('1.0.1')
    expect(labels).toEqual(['bug'])
    expect(pullRequests).toEqual([42])
  })

  it('falls back to the pull request when it has zero linked issues', () => {
    const linkedPr = makePullRequest({
      number: 42,
      linkedIssues: [makeIssue()],
    })
    const unlinkedPr = makePullRequest({
      number: 43,
      title: 'chore: update dependencies',
      linkedIssues: [],
    })
    const omittedLinkedPr = makePullRequest({
      number: 44,
      title: 'docs: clarify setup',
      linkedIssues: undefined,
    })

    const changes = selectChanges({
      commits: [],
      pullRequests: [linkedPr, unlinkedPr, omittedLinkedPr],
      config: makeConfig(),
    })

    expect(changes).toHaveLength(3)
    expect(changes[0]).toMatchObject({ type: 'issue', issue: { number: 10 } })
    expect(changes[1]).toMatchObject({
      type: 'pull-request',
      pullRequest: { number: 43 },
    })
    expect(changes[2]).toMatchObject({
      type: 'pull-request',
      pullRequest: { number: 44 },
    })
  })

  it('expands a PR closing multiple issues into one entry per issue', () => {
    const pr = makePullRequest({
      linkedIssues: [
        makeIssue({ number: 10, title: 'First issue', labels: ['bug'] }),
        makeIssue({
          number: 11,
          title: 'Second issue',
          labels: ['enhancement'],
        }),
      ],
    })

    const changes = selectChanges({
      commits: [],
      pullRequests: [pr],
      config: makeConfig(),
    })

    expect(changes).toHaveLength(2)
    expect(changes[0]).toMatchObject({
      type: 'issue',
      issue: { number: 10, title: 'First issue' },
      pullRequests: [pr],
    })
    expect(changes[1]).toMatchObject({
      type: 'issue',
      issue: { number: 11, title: 'Second issue' },
      pullRequests: [pr],
    })
  })

  it('deduplicates an issue closed by multiple PRs and preserves all closing PRs ordered oldest-first', () => {
    const sharedIssue = makeIssue({
      number: 10,
      repository: 'Owner/Repo',
      title: 'Implement feature X',
      closedAt: '2026-01-06T00:00:00Z',
    })
    const newerPr = makePullRequest({
      number: 50,
      mergedAt: '2026-01-06T00:00:00Z',
      author: { login: 'bob', url: 'https://github.com/bob' },
      changedFiles: ['packages/ui/button.ts'],
      linkedIssues: [sharedIssue],
    })
    const olderPr = makePullRequest({
      number: 41,
      mergedAt: '2026-01-04T00:00:00Z',
      author: { login: 'alice', url: 'https://github.com/alice' },
      changedFiles: ['packages/api/handler.ts'],
      linkedIssues: [{ ...sharedIssue, repository: 'owner/repo' }],
    })

    const changes = selectChanges({
      commits: [],
      pullRequests: [newerPr, olderPr],
      config: makeConfig(),
    })

    expect(changes).toHaveLength(1)
    const [entry] = changes
    expect(entry.type).toBe('issue')
    if (entry.type !== 'issue') return
    expect(entry.pullRequests.map((pr) => pr.number)).toEqual([41, 50])

    const rendered = changeToString({
      changes,
      commits: [],
      serverUrl: 'https://github.com',
      config: makeConfig({
        'issue-template':
          '* $ISSUE_TITLE ($CHANGE_REFERENCE via $PR_NUMBERS) by $CHANGE_AUTHOR ($CHANGE_AUTHORS) reported by @$ISSUE_AUTHOR',
      }),
    })
    expect(rendered).toBe(
      '* Implement feature X (#10 via #41, #50) by bob (@alice, @bob) reported by @reporter',
    )
  })

  it('keeps cross-repository issues distinct from same-number local issues and formats cross-repo references', () => {
    const localIssue = makeIssue({
      number: 10,
      repository: 'owner/repo',
      title: 'Local issue',
    })
    const crossRepoIssue = makeIssue({
      number: 10,
      repository: 'other-org/tracker',
      url: 'https://github.com/other-org/tracker/issues/10',
      title: 'Cross-repo issue',
    })
    const pr = makePullRequest({
      linkedIssues: [localIssue, crossRepoIssue],
    })

    const changes = selectChanges({
      commits: [],
      pullRequests: [pr],
      config: makeConfig(),
    })
    expect(changes).toHaveLength(2)

    const rendered = changeToString({
      changes,
      commits: [],
      serverUrl: 'https://github.com',
      config: makeConfig({
        'issue-template':
          '* $ISSUE_TITLE ($CHANGE_REFERENCE) [$ISSUE_REPOSITORY#$ISSUE_NUMBER]',
      }),
    })
    expect(rendered).toBe(
      [
        '* Local issue (#10) [owner/repo#10]',
        '* Cross-repo issue (other-org/tracker#10) [other-org/tracker#10]',
      ].join('\n'),
    )
  })

  it('renders all generic and issue-specific template variables with escaping, replacers, and bot exclusion', () => {
    const issue = makeIssue({
      number: 77,
      title: 'feat: handle *stars*',
      body: '## Release notes\nKeep <tag> visible\n## Internal\nHidden',
      url: 'https://github.com/owner/repo/issues/77',
      createdAt: '2026-01-01T10:00:00Z',
      closedAt: '2026-01-05T15:00:00Z',
      repository: 'owner/repo',
      author: {
        login: 'triage-bot',
        url: 'https://github.com/apps/triage-bot',
        type: 'Bot',
      },
    })
    const pr = makePullRequest({
      number: 88,
      mergeCommitOid: 'commit-88',
      author: { login: 'dev', url: 'https://github.com/dev', type: 'User' },
      linkedIssues: [issue],
    })
    const commit: Commit = {
      oid: 'commit-88',
      associationStatus: 'associated',
      associatedPullRequests: [{ number: 88, baseRepository: 'owner/repo' }],
      authors: [
        { login: 'dev', url: 'https://github.com/dev' },
        {
          login: 'dependabot',
          url: 'https://github.com/apps/dependabot',
          type: 'Bot',
        },
      ],
    }

    const rendered = changeToString({
      categoryTitle: 'Enhancements',
      changes: [{ type: 'issue', issue, pullRequests: [pr] }],
      commits: [commit],
      serverUrl: 'https://github.com',
      config: makeConfig({
        'issue-template':
          '$CHANGE_TYPE|$CHANGE_CATEGORY|$CHANGE_TITLE|$CHANGE_BODY|$CHANGE_URL|$CHANGE_REFERENCE|$CHANGE_AUTHOR|$CHANGE_AUTHOR_URL|$CHANGE_AUTHORS|$CHANGE_DATE|$ISSUE_NUMBER|$ISSUE_TITLE|$ISSUE_BODY|$ISSUE_URL|$ISSUE_REPOSITORY|$ISSUE_AUTHOR|$ISSUE_AUTHOR_URL|$ISSUE_CREATED_DATE|$ISSUE_CLOSED_DATE|$PR_NUMBERS',
        'change-title-escapes': '*',
        'change-body-escapes': '<',
        'change-authors-exclude-bots': true,
        replacers: [
          { target: 'change-title', search: '/^feat: /', replace: '' },
          { target: 'change-body', section: '## Release notes' },
        ],
      }),
    })

    expect(rendered).toBe(
      [
        'issue',
        'Enhancements',
        'handle \\*stars\\*',
        'Keep \\<tag> visible\n',
        'https://github.com/owner/repo/issues/77',
        '#77',
        'dev',
        'https://github.com/dev',
        '@dev',
        '2026-01-05T15:00:00Z',
        '77',
        'handle \\*stars\\*',
        'Keep \\<tag> visible\n',
        'https://github.com/owner/repo/issues/77',
        'owner/repo',
        '[triage-bot[bot]](https://github.com/apps/triage-bot)',
        'https://github.com/apps/triage-bot',
        '2026-01-01T10:00:00Z',
        '2026-01-05T15:00:00Z',
        '#88',
      ].join('|'),
    )
  })

  it('matches categories and resolves versions using issue labels, issue title, and closing PR changedFiles', async () => {
    const apiIssue = makeIssue({
      number: 1,
      title: 'feat(api): add batch endpoint',
      labels: ['api'],
    })
    const excludedIssue = makeIssue({
      number: 2,
      title: 'chore: internal tracking',
      labels: ['skip-changelog'],
    })
    const pr1 = makePullRequest({
      number: 100,
      changedFiles: ['packages/api/routes.ts'],
      linkedIssues: [apiIssue, excludedIssue],
      author: { login: 'api-dev' },
    })
    const pr2 = makePullRequest({
      number: 101,
      changedFiles: ['packages/web/app.ts'],
      linkedIssues: [
        makeIssue({
          number: 3,
          title: 'Fix button alignment',
          labels: ['ui'],
        }),
      ],
      author: { login: 'web-dev' },
    })

    const { releasePayload, labels, pullRequests } =
      await buildReleasePayloadWithMetadata({
        adapter: { resolveCommitish: async () => 'main' },
        commits: [],
        pullRequests: [pr1, pr2],
        config: makeConfig({
          categories: [
            {
              type: 'pre-exclude',
              when: { label: 'skip-changelog' },
            },
            {
              title: 'API Features',
              'semver-increment': 'minor',
              when: {
                label: 'api',
                path: 'packages/api/**',
                conventional: { type: 'feat', scope: 'api' },
              },
            },
            {
              title: 'Web Fixes',
              'semver-increment': 'patch',
              when: { path: 'packages/web/**' },
            },
          ],
        }),
        input: { publish: false },
        lastRelease: { id: 1, tagName: 'v1.0.0' },
        logger: noopLogger,
        repository,
      })

    expect(releasePayload.body).toContain('## API Features')
    expect(releasePayload.body).toContain('feat(api): add batch endpoint (#1)')
    expect(releasePayload.body).toContain('## Web Fixes')
    expect(releasePayload.body).toContain('Fix button alignment (#3)')
    expect(releasePayload.body).not.toContain('internal tracking')
    expect(releasePayload.resolvedVersion).toBe('1.1.0')
    expect(labels).toEqual(['api'])
    expect(pullRequests).toEqual([100, 101])
  })

  it('sorts issues by closedAt and falls back to closing PR mergedAt when closedAt is missing', () => {
    const openIssue = makeIssue({
      number: 1,
      title: 'Still open (non-default branch)',
      closedAt: null,
    })
    const closedEarlier = makeIssue({
      number: 2,
      title: 'Closed earlier',
      closedAt: '2026-01-03T00:00:00Z',
    })
    const changes = selectChanges({
      commits: [],
      pullRequests: [
        makePullRequest({
          number: 10,
          mergedAt: '2026-01-05T00:00:00Z',
          linkedIssues: [openIssue],
        }),
        makePullRequest({
          number: 11,
          mergedAt: '2026-01-03T00:00:00Z',
          linkedIssues: [closedEarlier],
        }),
      ],
      config: makeConfig(),
    })

    const sorted = sortChanges({
      changes,
      config: makeConfig({ 'sort-by': 'date', 'sort-direction': 'descending' }),
      logger: noopLogger,
    })
    expect(
      sorted.map((change) =>
        change.type === 'issue' ? change.issue.number : 0,
      ),
    ).toEqual([1, 2])
  })

  it('excludes authors of pre-excluded issues from $CONTRIBUTORS and $NEW_CONTRIBUTORS', () => {
    const excludedIssue = makeIssue({
      number: 5,
      labels: ['internal'],
    })
    const pr = makePullRequest({
      number: 55,
      author: { login: 'internal-dev' },
      linkedIssues: [excludedIssue],
    })
    const cfg = makeConfig({
      categories: [{ type: 'pre-exclude', when: { label: 'internal' } }],
    })
    const changes = selectChanges({
      commits: [],
      pullRequests: [pr],
      config: cfg,
    })

    expect(
      generateContributorsSentence({
        commits: [],
        changes,
        serverUrl: 'https://github.com',
        config: cfg,
      }),
    ).toBe('No contributors')
    expect(
      generateNewContributorsList({
        changes,
        newContributorLogins: new Set(['internal-dev']),
        config: cfg,
      }),
    ).toBe('* No new contributors')
  })

  it('works with include-commits and group-changes without duplicating PR merge commits', async () => {
    const linkedPr = makePullRequest({
      number: 10,
      mergeCommitOid: 'pr-10-merge',
      linkedIssues: [makeIssue({ number: 1, title: 'Linked bug fix' })],
    })
    const bump1 = makePullRequest({
      number: 11,
      title: 'Bump foo from 1 to 2',
      mergedAt: '2026-01-02T00:00:00Z',
      mergeCommitOid: 'pr-11-merge',
      linkedIssues: [],
    })
    const bump2 = makePullRequest({
      number: 12,
      title: 'Bump foo from 2 to 3',
      mergedAt: '2026-01-03T00:00:00Z',
      mergeCommitOid: 'pr-12-merge',
      linkedIssues: [],
    })
    const commits: Commit[] = [
      {
        oid: 'pr-10-merge',
        message: 'Merge pull request #10',
        associationStatus: 'unassociated',
      },
      {
        oid: 'direct1234567',
        message: 'docs: direct commit',
        committedAt: '2026-01-04T00:00:00Z',
        author: { login: 'direct-author' },
        associationStatus: 'unassociated',
      },
    ]

    const { releasePayload } = await buildReleasePayloadWithMetadata({
      adapter: { resolveCommitish: async () => 'main' },
      commits,
      pullRequests: [linkedPr, bump1, bump2],
      config: makeConfig({
        'include-commits': true,
        'pr-template': '* $CHANGE_TITLE ($PR_NUMBERS) $CHANGE_AUTHORS',
        'group-changes': [
          {
            pattern: '/^Bump (?<group>.+) from (?<from>\\S+) to (?<to>\\S+)$/',
            'title-template': 'Bump $GROUP from $FIRST_FROM to $LAST_TO',
          },
        ],
      }),
      input: { publish: false },
      lastRelease: { id: 1, tagName: 'v1.0.0' },
      logger: noopLogger,
      repository,
    })

    expect(releasePayload.body).toContain('* Linked bug fix (#1) @code-author')
    expect(releasePayload.body).toContain(
      '* Bump foo from 1 to 3 (#11, #12) @code-author',
    )
    expect(releasePayload.body).toContain(
      '* docs: direct commit (`direct1`) @direct-author',
    )
    expect(releasePayload.body).not.toContain('Merge pull request #10')
  })

  it('warns and falls back to pull requests when enabled on a forge without linkedIssues capability', async () => {
    const warning = vi.fn<Logger['warning']>()
    const findChanges = vi.fn<ForgeAdapter['findChanges']>().mockResolvedValue({
      commits: [],
      pullRequests: [
        makePullRequest({
          number: 42,
          title: 'fix: fallback PR',
          linkedIssues: [makeIssue({ number: 10, title: 'Should not expand' })],
        }),
      ],
      newContributorLogins: new Set<string>(),
    })
    const unsupportedAdapter: ForgeAdapter = {
      capabilities: { draftReleases: true, linkedIssues: false },
      listReleases: vi
        .fn<ForgeAdapter['listReleases']>()
        .mockResolvedValue([{ id: 1, tagName: 'v1.0.0' } as Release]),
      findChanges,
      resolveCommitish: vi
        .fn<ForgeAdapter['resolveCommitish']>()
        .mockResolvedValue('main'),
      createRelease: vi.fn<ForgeAdapter['createRelease']>(),
      updateRelease: vi.fn<ForgeAdapter['updateRelease']>(),
    }

    const result = await draftRelease({
      adapter: unsupportedAdapter,
      config: makeConfig(),
      input: { publish: false, dryRun: true },
      logger: { ...noopLogger, warning },
      repository,
    })

    expect(warning).toHaveBeenCalledWith(
      'This forge adapter does not support linked issues. Falling back to listing pull requests instead.',
    )
    expect(findChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        includeLinkedIssues: false,
      }),
    )
    expect(findChanges.mock.calls[0]?.[0]).not.toHaveProperty('issueFields')
    expect(result.releasePayload.body).toContain('fix: fallback PR (#42)')
    expect(result.releasePayload.body).not.toContain('Should not expand')
  })

  it('requests linked issues and issue body conditionally when supported by the forge', async () => {
    const makeSupportedAdapter = () => {
      const findChanges = vi
        .fn<ForgeAdapter['findChanges']>()
        .mockResolvedValue({
          commits: [],
          pullRequests: [makePullRequest({ linkedIssues: [makeIssue()] })],
          newContributorLogins: new Set<string>(),
        })
      const forge: ForgeAdapter = {
        capabilities: { draftReleases: true, linkedIssues: true },
        listReleases: vi
          .fn<ForgeAdapter['listReleases']>()
          .mockResolvedValue([{ id: 1, tagName: 'v1.0.0' } as Release]),
        findChanges,
        resolveCommitish: vi
          .fn<ForgeAdapter['resolveCommitish']>()
          .mockResolvedValue('main'),
        createRelease: vi.fn<ForgeAdapter['createRelease']>(),
        updateRelease: vi.fn<ForgeAdapter['updateRelease']>(),
      }
      return { forge, findChanges }
    }

    const withoutBody = makeSupportedAdapter()
    await draftRelease({
      adapter: withoutBody.forge,
      config: makeConfig(),
      input: { publish: false, dryRun: true },
      logger: noopLogger,
      repository,
    })
    expect(withoutBody.findChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        includeLinkedIssues: true,
        issueFields: { body: false },
      }),
    )

    const withBody = makeSupportedAdapter()
    await draftRelease({
      adapter: withBody.forge,
      config: makeConfig({ 'issue-template': '* $ISSUE_TITLE\n$ISSUE_BODY' }),
      input: { publish: false, dryRun: true },
      logger: noopLogger,
      repository,
    })
    expect(withBody.findChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        includeLinkedIssues: true,
        issueFields: { body: true },
      }),
    )
  })

  it('supports wildcard/regex label patterns and excludes merge commit authors on linked issues', async () => {
    const matchingIssue = makeIssue({
      number: 201,
      title: 'Add metrics exporter',
      labels: ['area/observability', 'type/feature'],
    })
    const excludedByPatternIssue = makeIssue({
      number: 202,
      title: 'Experimental metrics spike',
      labels: ['area/observability', 'status/wip'],
    })
    const pr = makePullRequest({
      number: 300,
      mergeCommitOid: 'merge-commit-300',
      author: { login: 'pr-author', url: 'https://github.com/pr-author' },
      linkedIssues: [matchingIssue, excludedByPatternIssue],
    })
    const commits: Commit[] = [
      {
        oid: 'feature-commit-300',
        parentCount: 1,
        associationStatus: 'associated',
        associatedPullRequests: [{ number: 300, baseRepository: 'owner/repo' }],
        authors: [
          { login: 'pr-author', url: 'https://github.com/pr-author' },
          { login: 'coauthor', url: 'https://github.com/coauthor' },
        ],
      },
      {
        oid: 'merge-commit-300',
        parentCount: 2,
        associationStatus: 'associated',
        associatedPullRequests: [{ number: 300, baseRepository: 'owner/repo' }],
        authors: [
          { login: 'maintainer', url: 'https://github.com/maintainer' },
        ],
      },
    ]

    const { releasePayload, labels, issues } =
      await buildReleasePayloadWithMetadata({
        adapter: { resolveCommitish: async () => 'main' },
        commits,
        pullRequests: [pr],
        config: makeConfig({
          'change-authors-exclude-merge-commits': true,
          categories: [
            {
              title: 'Observability',
              'semver-increment': 'minor',
              when: {
                labels: ['area/*', '/^type\\/(feature|enhancement)$/'],
                'labels-mode': 'all',
                'exclude-label': 'status/*',
              },
            },
          ],
        }),
        input: { publish: false },
        lastRelease: { id: 1, tagName: 'v1.0.0' },
        logger: noopLogger,
        repository,
      })

    expect(releasePayload.body).toContain('## Observability')
    expect(releasePayload.body).toContain(
      '* Add metrics exporter (#201) @pr-author, @coauthor',
    )
    expect(releasePayload.body).not.toContain(
      '* Add metrics exporter (#201) @pr-author, @coauthor, @maintainer',
    )
    expect(releasePayload.body).toContain('Experimental metrics spike (#202)')
    expect(labels).toEqual(['area/observability', 'type/feature'])
    expect(issues).toEqual([201, 202])
  })

  it('excludes cross-repository issues from the same-repository issues output', async () => {
    const sameRepoIssue = makeIssue({
      number: 15,
      title: 'Same repo fix',
      repository: 'Owner/Repo',
    })
    const crossRepoIssue = makeIssue({
      number: 99,
      title: 'External repo fix',
      repository: 'other/repo',
    })
    const { issues } = await buildReleasePayloadWithMetadata({
      adapter: { resolveCommitish: async () => 'main' },
      commits: [],
      pullRequests: [
        makePullRequest({ linkedIssues: [sameRepoIssue, crossRepoIssue] }),
      ],
      config: makeConfig(),
      input: { publish: false },
      lastRelease: { id: 1, tagName: 'v1.0.0' },
      logger: noopLogger,
      repository,
    })

    expect(issues).toEqual([15])
  })
})
