import { describe, expect, it, vi } from 'vite-plus/test'
import { compareIssuesStably } from '../adapter/records.ts'
import { isEmptyTimestampWindow, isTimestampInWindow } from '../timestamps.ts'
import { evaluateChanges } from '../category-matching.ts'
import {
  changeDate,
  changeForCategory,
  changeReference,
  changeTitle,
  changeUrl,
} from '../change.ts'
import { configSchema } from '../config/config.schema.ts'
import { mergeInputAndConfig } from '../config/merge-input-and-config.ts'
import { type ForgeAdapter, type Logger, noopLogger } from '../ports.ts'
import { evaluatePullRequest } from '../pull-request-validation.ts'
import { draftRelease } from '../release-orchestration.ts'
import type { Commit, Issue, PullRequest, Release } from '../types.ts'
import { buildReleasePayload } from './build-release-payload.ts'
import { changeToString } from './change-to-string.ts'
import { generateChangeLog } from './generate-changelog.ts'
import {
  generateContributorsSentence,
  generateNewContributorsList,
} from './generate-contributors-sentence.ts'
import { selectChanges } from './select-changes.ts'
import { sortChanges } from './sort-changes.ts'

const closedIssue = (overrides: Partial<Issue> = {}): Issue => ({
  number: 501,
  title: 'feat: draft releases from closed issues',
  body: 'Allow solo maintainers to draft releases from closed issues.',
  url: 'https://example.test/owner/repo/issues/501',
  createdAt: '2026-01-01T00:00:00Z',
  closedAt: '2026-01-04T12:00:00Z',
  repository: 'owner/repo',
  author: {
    login: 'issue-author',
    url: 'https://example.test/issue-author',
    type: 'User',
  },
  labels: ['enhancement'],
  ...overrides,
})

const pullRequest = (overrides: Partial<PullRequest> = {}): PullRequest => ({
  number: 42,
  title: 'fix: repair releases',
  url: 'https://example.test/owner/repo/pull/42',
  mergedAt: '2026-01-03T00:00:00Z',
  baseRepository: 'owner/repo',
  author: { login: 'pr-author', url: 'https://example.test/pr-author' },
  labels: ['bug'],
  changedFiles: ['src/index.ts'],
  ...overrides,
})

const directCommit = (overrides: Partial<Commit> = {}): Commit => ({
  oid: 'abcdef1234567890',
  url: 'https://example.test/owner/repo/commit/abcdef1234567890',
  authoredAt: '2026-01-02T00:00:00Z',
  committedAt: '2026-01-02T12:00:00Z',
  message: 'chore: direct commit',
  author: { login: 'commit-author' },
  associationStatus: 'unassociated',
  ...overrides,
})

const buildConfig = (overrides: Record<string, unknown> = {}) =>
  mergeInputAndConfig({
    config: configSchema.assert({
      commitish: 'main',
      template: '$CHANGES\n\n$CONTRIBUTORS',
      'include-issues': true,
      categories: [
        {
          title: 'Features',
          'semver-increment': 'minor',
          when: { label: 'enhancement' },
        },
        {
          title: 'Bug Fixes',
          when: { label: 'bug' },
        },
      ],
      ...overrides,
    }),
    input: {},
    logger: noopLogger,
  })

describe('timestamp window helpers', () => {
  it('checks strict lower bound, inclusive upper bound, and timezone offsets', () => {
    const window = {
      since: '2026-01-01T12:00:00Z',
      until: '2026-01-05T12:00:00Z',
    }
    expect(isTimestampInWindow('2026-01-01T12:00:00Z', window)).toBe(false)
    expect(isTimestampInWindow('2026-01-01T12:00:01Z', window)).toBe(true)
    expect(isTimestampInWindow('2026-01-01T14:00:01+02:00', window)).toBe(true)
    expect(isTimestampInWindow('2026-01-01T14:00:00+02:00', window)).toBe(false)
    expect(isTimestampInWindow('2026-01-05T12:00:00Z', window)).toBe(true)
    expect(isTimestampInWindow('2026-01-05T12:00:01Z', window)).toBe(false)
    expect(isTimestampInWindow(null, window)).toBe(false)
    expect(isTimestampInWindow('not-a-date', window)).toBe(false)
    expect(
      isTimestampInWindow('2026-01-03T00:00:00Z', { since: 'bad-since' }),
    ).toBe(false)
    expect(
      isTimestampInWindow('2026-01-03T00:00:00Z', { until: 'bad-until' }),
    ).toBe(false)
  })

  it('detects empty or malformed timestamp windows', () => {
    expect(isEmptyTimestampWindow({})).toBe(false)
    expect(isEmptyTimestampWindow({ since: '2026-01-01T00:00:00Z' })).toBe(
      false,
    )
    expect(
      isEmptyTimestampWindow({
        since: '2026-01-01T00:00:00Z',
        until: '2026-01-02T00:00:00Z',
      }),
    ).toBe(false)
    expect(
      isEmptyTimestampWindow({
        since: '2026-01-02T00:00:00Z',
        until: '2026-01-02T00:00:00Z',
      }),
    ).toBe(true)
    expect(
      isEmptyTimestampWindow({
        since: '2026-01-03T00:00:00Z',
        until: '2026-01-02T00:00:00Z',
      }),
    ).toBe(true)
    expect(isEmptyTimestampWindow({ since: 'invalid' })).toBe(true)
    expect(isEmptyTimestampWindow({ until: 'invalid' })).toBe(true)
    expect(
      isEmptyTimestampWindow({
        since: '2026-01-01T00:00:00Z',
        until: 'invalid',
      }),
    ).toBe(true)
  })

  it('sorts issues stably by chronological close time, repository, and number', () => {
    const items: Issue[] = [
      closedIssue({ number: 10, closedAt: null }),
      closedIssue({ number: 5, closedAt: '2026-01-02T00:00:00Z' }),
      closedIssue({ number: 2, closedAt: '2026-01-02T02:00:00+02:00' }),
      closedIssue({ number: 1, closedAt: '2026-01-01T00:00:00Z' }),
    ]
    expect(items.sort(compareIssuesStably).map((item) => item.number)).toEqual([
      1, 2, 5, 10,
    ])
  })
})

describe('closed issue changes', () => {
  it('exposes change accessors for issues', () => {
    const issue = closedIssue()
    const change = { type: 'issue' as const, issue, pullRequests: [] }
    expect(changeTitle(change)).toBe(issue.title)
    expect(changeReference(change)).toBe('#501')
    expect(changeDate(change)).toBe('2026-01-04T12:00:00Z')
    expect(changeUrl(change)).toBe(issue.url)
    expect(changeForCategory(change)).toEqual({
      title: issue.title,
      labels: ['enhancement'],
      changeType: 'issue',
    })
  })

  it('omits issues when include-issues is false and deduplicates when true', () => {
    const issue = closedIssue()
    expect(
      selectChanges({
        commits: [],
        pullRequests: [pullRequest()],
        issues: [issue],
        config: buildConfig({ 'include-issues': false }),
      }).map((change) => change.type),
    ).toEqual(['pull-request'])

    const selected = selectChanges({
      commits: [directCommit()],
      pullRequests: [pullRequest()],
      issues: [issue, closedIssue({ title: 'duplicate ignored' })],
      config: buildConfig({ 'include-commits': true, 'include-issues': true }),
    })
    expect(selected.map((change) => change.type)).toEqual([
      'pull-request',
      'commit',
      'issue',
    ])
    expect(selected[2]).toEqual({ type: 'issue', issue, pullRequests: [] })
  })

  it('deduplicates issues when both use-linked-issues and include-issues are enabled', () => {
    const linked = closedIssue({
      number: 501,
      title: 'feat: closed via pull request',
      author: { login: 'reporter' },
      closedAt: '2026-01-06T00:00:00Z',
    })
    const standalone = closedIssue({
      number: 502,
      title: 'fix: closed directly without a PR',
      author: { login: 'maintainer' },
      labels: ['bug'],
      closedAt: '2026-01-07T00:00:00Z',
    })
    const pr = pullRequest({
      number: 10,
      baseRepository: 'owner/repo',
      author: { login: 'coder' },
      changedFiles: ['packages/core/index.ts'],
      linkedIssues: [{ ...linked, repository: undefined }],
    })
    const config = buildConfig({
      'use-linked-issues': true,
      'include-issues': true,
      'issue-template':
        '* $ISSUE_TITLE ($CHANGE_REFERENCE$PR_NUMBERS) $CHANGE_AUTHORS',
      categories: [
        {
          title: 'Features',
          'semver-increment': 'minor',
          when: { label: 'enhancement', path: 'packages/**' },
        },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    })

    const changes = selectChanges({
      commits: [],
      pullRequests: [pr],
      issues: [{ ...linked, repository: undefined }, standalone],
      config,
    })

    expect(changes).toHaveLength(2)
    expect(changes[0]).toEqual({
      type: 'issue',
      issue: expect.objectContaining({ number: 501 }),
      pullRequests: [pr],
    })
    expect(changes[1]).toEqual({
      type: 'issue',
      issue: standalone,
      pullRequests: [],
    })

    const evaluations = evaluateChanges(changes, config.categories)
    expect(
      generateChangeLog({
        changes,
        commits: [],
        evaluations,
        config,
        logger: noopLogger,
        serverUrl: 'https://github.com',
      }),
    ).toBe(
      [
        '## Features',
        '',
        '* feat: closed via pull request (#501#10) @coder',
        '',
        '## Bug Fixes',
        '',
        '* fix: closed directly without a PR (#502) @maintainer',
      ].join('\n'),
    )

    expect(
      generateContributorsSentence({
        commits: [],
        changes,
        evaluations,
        serverUrl: 'https://github.com',
        config,
      }),
    ).toBe('@coder and @maintainer')

    expect(
      generateNewContributorsList({
        changes,
        evaluations,
        newContributorLogins: new Set(['coder', 'maintainer']),
        config,
      }),
    ).toBe('* @coder made their first contribution in #10')
  })

  it('supports wildcard/regex labels and exclude-labels on closed issues', () => {
    const config = buildConfig({
      categories: [
        {
          title: 'Area Issues',
          when: {
            'change-type': 'issue',
            label: 'area/*',
            'exclude-label': 'internal/*',
          },
        },
      ],
    })
    const included = {
      type: 'issue' as const,
      issue: closedIssue({ number: 1, labels: ['area/cli'] }),
      pullRequests: [],
    }
    const excluded = {
      type: 'issue' as const,
      issue: closedIssue({
        number: 2,
        labels: ['area/cli', 'internal/ops'],
      }),
      pullRequests: [],
    }
    const evaluations = evaluateChanges([included, excluded], config.categories)
    expect(evaluations.get(included)?.changelogCategories).toHaveLength(1)
    expect(evaluations.get(included)?.matchedLabels).toEqual(['area/cli'])
    expect(evaluations.get(excluded)?.changelogCategories).toEqual([])
  })

  it('handles exclude-labels combined with change-type in Check PR validation', () => {
    const pathScopedExclude = buildConfig({
      categories: [
        {
          type: 'pre-exclude',
          when: {
            'change-type': 'pull-request',
            'exclude-label': 'keep',
            path: 'docs/**',
          },
        },
        {
          title: 'Closed Issues',
          when: {
            'change-type': 'issue',
            'exclude-label': 'internal',
          },
        },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    }).categories
    expect(
      evaluatePullRequest(
        { title: 'Untagged PR', labels: [] },
        pathScopedExclude,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })

    const typeAndExcludeLabel = buildConfig({
      categories: [
        {
          type: 'pre-exclude',
          when: { 'change-type': 'pull-request', 'exclude-label': 'keep' },
        },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    }).categories
    expect(
      evaluatePullRequest(
        { title: 'Skip PR', labels: [] },
        typeAndExcludeLabel,
      ),
    ).toEqual({ valid: true, skipped: true, labels: [] })
    expect(
      evaluatePullRequest(
        { title: 'Keep PR', labels: ['keep'] },
        typeAndExcludeLabel,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })

    // Existing pre-include configs without change-type predicates keep prior projection
    const labelOrPathPreInclude = buildConfig({
      categories: [
        {
          type: 'pre-include',
          when: [{ label: 'ready' }, { path: 'docs/**' }],
        },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    }).categories
    expect(
      evaluatePullRequest(
        { title: 'Unlabeled PR', labels: [] },
        labelOrPathPreInclude,
      ),
    ).toEqual({ valid: true, skipped: true, labels: [] })

    const pathAndExcludeLabelPreInclude = buildConfig({
      categories: [
        {
          type: 'pre-include',
          when: { path: 'docs/**', 'exclude-label': 'deps' },
        },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    }).categories
    expect(
      evaluatePullRequest(
        { title: 'Dependency PR', labels: ['deps'] },
        pathAndExcludeLabelPreInclude,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })

    const prOrLabeledPreInclude = buildConfig({
      categories: [
        {
          type: 'pre-include',
          when: [{ 'change-type': 'pull-request' }, { label: 'ready' }],
        },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    }).categories
    expect(
      evaluatePullRequest(
        { title: 'Unlabeled PR', labels: [] },
        prOrLabeledPreInclude,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })
  })

  it('sorts issues alongside pull requests and commits by date or title', () => {
    const changes = selectChanges({
      commits: [directCommit()],
      pullRequests: [pullRequest()],
      issues: [closedIssue()],
      config: buildConfig({ 'include-commits': true, 'include-issues': true }),
    })

    expect(
      sortChanges({
        changes,
        config: buildConfig({
          'sort-by': 'date',
          'sort-direction': 'descending',
        }),
        logger: noopLogger,
      }).map((change) => change.type),
    ).toEqual(['issue', 'pull-request', 'commit'])

    expect(
      sortChanges({
        changes,
        config: buildConfig({
          'sort-by': 'title',
          'sort-direction': 'ascending',
        }),
        logger: noopLogger,
      }).map((change) => change.type),
    ).toEqual(['commit', 'issue', 'pull-request'])
  })

  it('renders generic $CHANGE_* and $ISSUE_* variables with fallback and custom issue-template', () => {
    const issue = closedIssue()
    expect(
      changeToString({
        categoryTitle: 'Features',
        changes: [{ type: 'issue', issue, pullRequests: [] }],
        commits: [],
        serverUrl: 'https://example.test',
        config: buildConfig(),
      }),
    ).toBe('* feat: draft releases from closed issues (#501) @issue-author')

    expect(
      changeToString({
        categoryTitle: 'Features',
        changes: [{ type: 'issue', issue, pullRequests: [] }],
        commits: [],
        serverUrl: 'https://example.test',
        config: buildConfig({
          'issue-template':
            '$CHANGE_TYPE|$CHANGE_CATEGORY|$CHANGE_TITLE|$CHANGE_BODY|$CHANGE_URL|$CHANGE_REFERENCE|$CHANGE_AUTHOR|$CHANGE_AUTHOR_URL|$CHANGE_AUTHORS|$CHANGE_DATE|$ISSUE_NUMBER|$ISSUE_TITLE|$ISSUE_BODY|$ISSUE_URL|$ISSUE_AUTHOR|$ISSUE_AUTHOR_URL|$ISSUE_CLOSED_DATE|$ISSUE_CREATED_DATE',
        }),
      }),
    ).toBe(
      'issue|Features|feat: draft releases from closed issues|Allow solo maintainers to draft releases from closed issues.|https://example.test/owner/repo/issues/501|#501|issue-author|https://example.test/issue-author|@issue-author|2026-01-04T12:00:00Z|501|feat: draft releases from closed issues|Allow solo maintainers to draft releases from closed issues.|https://example.test/owner/repo/issues/501|issue-author|https://example.test/issue-author|2026-01-04T12:00:00Z|2026-01-01T00:00:00Z',
    )
  })

  it('handles missing authors, bot authors, escapes, and body replacers on issues', () => {
    const ghostIssue = closedIssue({
      number: 10,
      title: 'fix *crash* @all',
      body: '## Release Notes\nFixed <tag>',
      author: null,
    })
    const botIssue = closedIssue({
      number: 11,
      title: 'Automated report',
      body: null,
      author: {
        login: 'triage-bot',
        type: 'Bot',
        url: 'https://example.test/apps/triage-bot',
      },
    })
    const botNoUrlIssue = closedIssue({
      number: 12,
      title: 'Bot without url',
      body: null,
      author: {
        login: 'ci-bot[bot]',
        type: 'Bot',
      },
    })

    const output = changeToString({
      changes: [
        { type: 'issue', issue: ghostIssue, pullRequests: [] },
        { type: 'issue', issue: botIssue, pullRequests: [] },
        { type: 'issue', issue: botNoUrlIssue, pullRequests: [] },
      ],
      commits: [],
      serverUrl: 'https://example.test',
      config: buildConfig({
        'issue-template':
          '$ISSUE_TITLE | $ISSUE_BODY | $ISSUE_AUTHOR | $CHANGE_AUTHORS',
        'change-authors-exclude-bots': true,
        'change-title-escapes': '*@',
        'change-body-escapes': '<',
        replacers: [{ target: 'change-body', section: '## Release Notes' }],
      }),
    })

    expect(output).toBe(
      [
        'fix \\*crash\\* @<!---->all | Fixed \\<tag> | ghost | @ghost',
        'Automated report |  | [triage-bot[bot]](https://example.test/apps/triage-bot) | [@triage-bot[bot]](https://example.test/apps/triage-bot)',
        'Bot without url |  | ci-bot[bot] | [@ci-bot[bot]](https://example.test/apps/ci-bot)',
      ].join('\n'),
    )
  })

  it('includes issue authors in $CONTRIBUTORS, respects exclude-contributors, and omits them from $NEW_CONTRIBUTORS', () => {
    const issue = closedIssue()
    const pr = pullRequest()
    const changes = [
      { type: 'pull-request' as const, pullRequest: pr },
      { type: 'issue' as const, issue, pullRequests: [] },
    ]

    expect(
      generateContributorsSentence({
        commits: [],
        changes,
        serverUrl: 'https://example.test',
        config: buildConfig(),
      }),
    ).toBe('@pr-author and @issue-author')

    expect(
      generateContributorsSentence({
        commits: [],
        changes,
        serverUrl: 'https://example.test',
        config: buildConfig({ 'exclude-contributors': ['issue-author'] }),
      }),
    ).toBe('@pr-author')

    expect(
      generateNewContributorsList({
        changes,
        newContributorLogins: new Set(['issue-author', 'pr-author']),
        config: buildConfig(),
      }),
    ).toBe('* @pr-author made their first contribution in #42')
  })

  it('matches labels, conventional titles, and change-type predicates, while when.paths never matches issues', async () => {
    const result = await buildReleasePayload({
      adapter: { resolveCommitish: async () => 'main' },
      commits: [],
      pullRequests: [pullRequest()],
      issues: [
        closedIssue({
          number: 501,
          title: 'feat: closed issue feature',
          labels: ['enhancement'],
        }),
        closedIssue({
          number: 502,
          title: 'docs: ignored issue',
          labels: ['skip-changelog'],
        }),
      ],
      config: buildConfig({
        categories: [
          {
            type: 'pre-exclude',
            when: { label: 'skip-changelog' },
          },
          {
            title: 'Source Changes',
            when: { path: 'src/**' },
          },
          {
            title: 'Closed Issues',
            exclusive: true,
            'semver-increment': 'minor',
            when: { 'change-type': 'issue' },
          },
          {
            title: 'Bug Fixes',
            when: { label: 'bug' },
          },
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
      '## Source Changes\n\n* fix: repair releases (#42) @pr-author',
    )
    expect(result.body).toContain(
      '## Closed Issues\n\n* feat: closed issue feature (#501) @issue-author',
    )
    expect(result.body).not.toContain('#502')
    expect(result.resolvedVersion).toBe('1.1.0')
  })

  it('supports pre-include with change-type: issue and keeps Check PR validation sound', () => {
    const issueOnlyConfig = buildConfig({
      categories: [
        { type: 'pre-include', when: { 'change-type': 'issue' } },
        { title: 'Features', when: { label: 'enhancement' } },
      ],
    })
    expect(
      evaluatePullRequest(
        { title: 'feat: something', labels: ['enhancement'] },
        issueOnlyConfig.categories,
      ),
    ).toEqual({ valid: true, skipped: true, labels: [] })

    const mixedConfig = buildConfig({
      categories: [
        { title: 'Closed Issues', when: { 'change-types': ['issue'] } },
        {
          title: 'Issue Bugs',
          when: { 'change-type': 'issue', label: 'bug' },
        },
        {
          title: 'PR Bugs',
          when: { 'change-type': 'pull-request', label: 'bug' },
        },
      ],
    })
    expect(
      evaluatePullRequest(
        { title: 'unlabeled pr', labels: [] },
        mixedConfig.categories,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })
    expect(
      evaluatePullRequest(
        { title: 'fix pr', labels: ['bug'] },
        mixedConfig.categories,
      ),
    ).toEqual({
      valid: true,
      skipped: false,
      selectedCategoryCount: 1,
      labels: ['bug'],
    })

    const pathScopedExcludeConfig = buildConfig({
      categories: [
        {
          type: 'pre-exclude',
          when: { 'change-type': 'pull-request', path: 'docs/**' },
        },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    })
    expect(
      evaluatePullRequest(
        { title: 'unlabeled pr', labels: [] },
        pathScopedExcludeConfig.categories,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })

    const allPrExcludeConfig = buildConfig({
      categories: [
        {
          type: 'pre-exclude',
          when: { 'change-type': 'pull-request' },
        },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    })
    expect(
      evaluatePullRequest(
        { title: 'unlabeled pr', labels: [] },
        allPrExcludeConfig.categories,
      ),
    ).toEqual({ valid: true, skipped: true, labels: [] })

    const mixedPreIncludeConfig = buildConfig({
      categories: [
        {
          type: 'pre-include',
          when: [
            { 'change-type': 'issue' },
            { 'change-type': 'pull-request', path: 'docs/**' },
          ],
        },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    })
    expect(
      evaluatePullRequest(
        { title: 'unlabeled pr', labels: [] },
        mixedPreIncludeConfig.categories,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })

    const pathBranchPreIncludeConfig = buildConfig({
      categories: [
        {
          type: 'pre-include',
          when: [{ 'change-type': 'issue' }, { path: 'docs/**' }],
        },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    })
    expect(
      evaluatePullRequest(
        { title: 'unlabeled pr', labels: [] },
        pathBranchPreIncludeConfig.categories,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })

    const separatePreIncludeConfig = buildConfig({
      categories: [
        { type: 'pre-include', when: { 'change-type': 'issue' } },
        { type: 'pre-include', when: { path: 'docs/**' } },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    })
    expect(
      evaluatePullRequest(
        { title: 'unlabeled pr', labels: [] },
        separatePreIncludeConfig.categories,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })

    // Adding an independent issue-only pre-include must not turn a path-gated
    // exclude-label pre-include branch into a catch-all when PR-evaluable
    // pre-include branches already exist.
    const labeledAndPathPreIncludeWithIssuePreInclude = buildConfig({
      categories: [
        {
          type: 'pre-include',
          when: [
            { label: 'ready*' },
            { path: 'docs/**', 'exclude-label': 'internal/*' },
          ],
        },
        { type: 'pre-include', when: { 'change-type': 'issue' } },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    })
    expect(
      evaluatePullRequest(
        { title: 'unlabeled pr', labels: [] },
        labeledAndPathPreIncludeWithIssuePreInclude.categories,
      ),
    ).toEqual({
      valid: true,
      skipped: true,
      labels: [],
    })

    // A labeled issue-only pre-include branch does not satisfy PRs, so a
    // sibling path-only branch must still prevent PRs from being falsely skipped.
    const labeledIssueAndPathPreInclude = buildConfig({
      categories: [
        {
          type: 'pre-include',
          when: [
            { 'change-type': 'issue', label: 'public' },
            { path: 'docs/**' },
          ],
        },
        { title: 'Bug Fixes', when: { label: 'bug' } },
      ],
    })
    expect(
      evaluatePullRequest(
        { title: 'unlabeled pr', labels: [] },
        labeledIssueAndPathPreInclude.categories,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })
  })

  it('merges missing issue metadata and uses repository fallback when deduplicating linked and closed issues', async () => {
    const sparseLinkedIssue: Issue = { number: 5, title: 'Sparse linked' }
    const richClosedIssue: Issue = {
      number: 5,
      title: 'Sparse linked',
      body: 'Full body',
      url: 'https://example.test/owner/repo/issues/5',
      createdAt: '2026-01-01T00:00:00Z',
      closedAt: '2026-01-04T00:00:00Z',
      repository: 'owner/repo',
      author: { login: 'reporter' },
      labels: ['breaking/major'],
    }
    const prWithoutBaseRepo: PullRequest = {
      number: 7,
      title: 'Fix #5',
      mergedAt: '2026-01-04T00:00:00Z',
      author: { login: 'coder' },
      linkedIssues: [sparseLinkedIssue],
    }

    const result = await buildReleasePayload({
      adapter: { resolveCommitish: async () => 'main' },
      commits: [],
      pullRequests: [prWithoutBaseRepo],
      issues: [richClosedIssue],
      config: buildConfig({
        'use-linked-issues': true,
        'include-issues': true,
        'issue-template': '* $ISSUE_TITLE ($CHANGE_REFERENCE) $CHANGE_AUTHORS',
        categories: [
          { type: 'pre-include', when: { label: 'breaking/*' } },
          {
            title: 'Breaking Changes',
            'semver-increment': 'major',
            when: { label: 'breaking/*' },
          },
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

    expect(result.resolvedVersion).toBe('2.0.0')
    expect(result.body).toContain('* Sparse linked (#5) @coder')
    // Must not mutate adapter-owned issue objects.
    expect(sparseLinkedIssue.labels).toBeUndefined()
    expect(sparseLinkedIssue.closedAt).toBeUndefined()
  })

  it('prefers the release repository over unrelated PR baseRepository and enriches null body and partial author metadata', async () => {
    const linkedLocal: Issue = {
      number: 5,
      title: 'Local issue',
      body: null,
      author: { login: 'reporter' },
    }
    const closedLocal: Issue = {
      number: 5,
      title: 'Local issue',
      body: 'Detailed notes',
      author: {
        login: 'reporter',
        url: 'https://example.test/reporter',
        type: 'User',
      },
      closedAt: '2026-01-04T00:00:00Z',
    }
    const foreignLinked: Issue = {
      number: 5,
      title: 'Foreign issue',
      repository: 'other/repo',
      closedAt: '2026-01-04T00:00:00Z',
    }

    const changes = selectChanges({
      commits: [],
      repository: { owner: 'owner', name: 'repo' },
      pullRequests: [
        {
          number: 7,
          title: 'Fix local #5',
          mergedAt: '2026-01-04T00:00:00Z',
          linkedIssues: [linkedLocal],
        },
        {
          number: 8,
          title: 'Foreign PR',
          baseRepository: 'other/repo',
          mergedAt: '2026-01-04T00:00:00Z',
          linkedIssues: [foreignLinked],
        },
      ],
      issues: [closedLocal],
      config: buildConfig({
        'use-linked-issues': true,
        'include-issues': true,
      }),
    })

    expect(changes).toHaveLength(2)
    const rendered = generateChangeLog({
      changes,
      commits: [],
      config: buildConfig({
        categories: [],
        'issue-template':
          '* $ISSUE_TITLE ($CHANGE_REFERENCE) [$ISSUE_AUTHOR]($ISSUE_AUTHOR_URL): $ISSUE_BODY',
      }),
      logger: noopLogger,
      serverUrl: 'https://example.test',
    })
    expect(rendered).toContain(
      '* Local issue (#5) [reporter](https://example.test/reporter): Detailed notes',
    )
    expect(rendered).toContain('* Foreign issue (#5) [ghost]():')
    expect(linkedLocal.body).toBeNull()
    expect(linkedLocal.author).toEqual({ login: 'reporter' })
  })

  it('keeps issues separate from group-changes rules', async () => {
    const result = await buildReleasePayload({
      adapter: { resolveCommitish: async () => 'main' },
      commits: [],
      pullRequests: [
        pullRequest({ number: 1, title: 'Bump foo from 1 to 2' }),
        pullRequest({ number: 2, title: 'Bump foo from 2 to 3' }),
      ],
      issues: [closedIssue({ number: 10, title: 'Bump foo from 0 to 1' })],
      config: buildConfig({
        categories: [],
        'group-changes': [
          {
            pattern:
              '/^Bump (?<group>\\S+) from (?<from>\\S+) to (?<to>\\S+)$/',
            'title-template': 'Bump $GROUP from $FIRST_FROM to $LAST_TO',
          },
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

    expect(result.body).toContain('* Bump foo from 1 to 3 (#2) @pr-author')
    expect(result.body).toContain('* Bump foo from 0 to 1 (#10) @issue-author')
  })
})

describe('draftRelease closed issues orchestration', () => {
  const repository = {
    owner: 'owner',
    name: 'repo',
    serverUrl: 'https://example.test',
  }

  const createAdapter = (
    releases: Release[],
    issues: Issue[],
    capabilities: ForgeAdapter['capabilities'] = {
      draftReleases: true,
      issues: true,
    },
  ) =>
    ({
      capabilities,
      listReleases: vi
        .fn<ForgeAdapter['listReleases']>()
        .mockResolvedValue(releases),
      findChanges: vi.fn<ForgeAdapter['findChanges']>().mockResolvedValue({
        commits: [],
        pullRequests: [],
        issues,
        newContributorLogins: new Set<string>(),
      }),
      resolveCommitish: vi
        .fn<ForgeAdapter['resolveCommitish']>()
        .mockImplementation(({ commitish }) => Promise.resolve(commitish)),
      createRelease: vi.fn<ForgeAdapter['createRelease']>(),
      updateRelease: vi.fn<ForgeAdapter['updateRelease']>(),
    }) satisfies ForgeAdapter

  it('passes includeIssues, issueFields, and release timestamp bounds to findChanges', async () => {
    const forge = createAdapter(
      [
        {
          id: 1,
          tagName: 'v1.0.0',
          createdAt: '2026-01-01T00:00:00Z',
          publishedAt: '2026-01-01T12:00:00Z',
          draft: false,
        },
        {
          id: 2,
          tagName: 'v1.1.0',
          createdAt: '2026-01-10T00:00:00Z',
          publishedAt: '2026-01-10T12:00:00Z',
          draft: false,
        },
      ],
      [closedIssue()],
    )
    const info = vi.fn<Logger['info']>()
    const result = await draftRelease({
      adapter: forge,
      config: buildConfig({
        commitish: 'refs/tags/v1.1.0',
        'issue-template': '* $ISSUE_TITLE ($ISSUE_URL)\n$ISSUE_BODY',
      }),
      input: { publish: false, dryRun: true, from: 'v1.0.0' },
      logger: { ...noopLogger, info },
      repository,
    })

    expect(forge.findChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        includeIssues: true,
        issueFields: { body: true, url: true },
        since: '2026-01-01T12:00:00Z',
        until: '2026-01-10T12:00:00Z',
      }),
    )
    expect(result.releasePayload.body).toContain(
      '* feat: draft releases from closed issues (https://example.test/owner/repo/issues/501)',
    )
    expect(info).toHaveBeenCalledWith(
      'Found 1 closed issue in owner/repo: #501',
    )
    expect(result.pullRequests).toEqual([])
    expect(result.labels).toEqual(['enhancement'])
  })

  it('leaves until unset when drafting against a live branch', async () => {
    const forge = createAdapter(
      [
        {
          id: 1,
          tagName: 'v1.0.0',
          createdAt: '2026-01-01T00:00:00Z',
          draft: false,
        },
      ],
      [closedIssue()],
    )
    await draftRelease({
      adapter: forge,
      config: buildConfig({ commitish: 'main' }),
      input: { publish: false, dryRun: true },
      logger: noopLogger,
      repository,
    })

    const [request] = vi.mocked(forge.findChanges).mock.calls[0]
    expect(request.includeIssues).toBe(true)
    expect(request.issueFields).toEqual({ body: false, url: false })
    expect(request.since).toBe('2026-01-01T00:00:00Z')
    expect(request.until).toBeUndefined()
  })

  it.each([{ draftReleases: true, issues: false }, { draftReleases: true }])(
    'rejects include-issues when the forge adapter lacks issues: true (%j)',
    async (capabilities) => {
      const forge = createAdapter([], [], capabilities)
      await expect(
        draftRelease({
          adapter: forge,
          config: buildConfig(),
          input: { publish: false, dryRun: true },
          logger: noopLogger,
          repository,
        }),
      ).rejects.toThrow(
        'This forge adapter does not support including closed issues.',
      )
      expect(forge.listReleases).not.toHaveBeenCalled()
    },
  )

  it('resolves historical release timestamps via getReleaseByTag when listReleases hits its cap', async () => {
    const cappedReleases: Release[] = Array.from({ length: 1000 }, (_, i) => ({
      id: i + 100,
      tagName: `v2.0.${i}`,
      publishedAt: '2026-03-01T00:00:00Z',
      draft: false,
    }))
    const getReleaseByTag = vi
      .fn<NonNullable<ForgeAdapter['getReleaseByTag']>>()
      .mockImplementation(async ({ tag }) => {
        if (tag === 'v0.1.0') {
          return {
            id: 1,
            tagName: 'v0.1.0',
            publishedAt: '2020-01-01T00:00:00Z',
            draft: false,
          }
        }
        if (tag === 'v0.2.0') {
          return {
            id: 2,
            tagName: 'v0.2.0',
            publishedAt: '2020-01-31T00:00:00Z',
            draft: false,
          }
        }
        return undefined
      })
    const baseForge = createAdapter(cappedReleases, [])
    const forge: ForgeAdapter = {
      ...baseForge,
      getReleaseByTag,
    }

    await draftRelease({
      adapter: forge,
      config: buildConfig({ commitish: 'refs/tags/v0.2.0' }),
      input: { publish: false, dryRun: true, from: 'v0.1.0' },
      logger: noopLogger,
      repository,
    })

    expect(getReleaseByTag).toHaveBeenCalledTimes(2)
    expect(baseForge.findChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        since: '2020-01-01T00:00:00Z',
        until: '2020-01-31T00:00:00Z',
      }),
    )
  })

  it('does not set includeIssues on findChanges when include-issues is false', async () => {
    const forge = createAdapter(
      [{ id: 1, tagName: 'v1.0.0', createdAt: '2026-01-01T00:00:00Z' }],
      [],
    )
    await draftRelease({
      adapter: forge,
      config: buildConfig({ 'include-issues': false }),
      input: { publish: false, dryRun: true },
      logger: noopLogger,
      repository,
    })

    const [request] = vi.mocked(forge.findChanges).mock.calls[0]
    expect(request.includeIssues).toBeUndefined()
    expect(request.since).toBeUndefined()
    expect(request.until).toBeUndefined()
  })

  it('deduplicates same-repository issues across use-linked-issues and include-issues in DraftReleaseResult.issues', async () => {
    const linkedIssue: Issue = {
      number: 50,
      title: 'Fix linked bug',
      closedAt: '2026-01-10T00:00:00Z',
      repository: 'owner/repo',
    }
    const crossRepoIssue: Issue = {
      number: 75,
      title: 'External linked bug',
      closedAt: '2026-01-11T00:00:00Z',
      repository: 'other/repo',
    }
    const standaloneIssue: Issue = {
      number: 12,
      title: 'Standalone closed issue',
      closedAt: '2026-01-12T00:00:00Z',
      repository: 'Owner/Repo',
    }
    const forge: ForgeAdapter = {
      ...createAdapter(
        [
          {
            id: 1,
            tagName: 'v1.0.0',
            publishedAt: '2026-01-01T00:00:00Z',
            draft: false,
          },
        ],
        [linkedIssue, standaloneIssue],
      ),
      capabilities: { draftReleases: true, linkedIssues: true, issues: true },
      findChanges: vi.fn<ForgeAdapter['findChanges']>(async () => ({
        commits: [],
        pullRequests: [
          {
            number: 101,
            title: 'fix: resolve #50',
            baseRepository: 'owner/repo',
            mergedAt: '2026-01-10T00:00:00Z',
            linkedIssues: [linkedIssue, crossRepoIssue],
          },
        ],
        issues: [linkedIssue, standaloneIssue],
        newContributorLogins: new Set(),
      })),
    }

    const result = await draftRelease({
      adapter: forge,
      config: buildConfig({
        'use-linked-issues': true,
        'include-issues': true,
      }),
      input: { publish: false, dryRun: true },
      logger: noopLogger,
      repository,
    })

    expect(result.issues).toEqual([12, 50])
    expect(result.pullRequests).toEqual([101])
  })
})
