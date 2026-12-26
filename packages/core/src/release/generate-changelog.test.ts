import { describe, expect, it, vi } from 'vite-plus/test'
import {
  commonConfigSchema,
  configSchema,
  mergeInputAndConfig,
} from '../config/index.ts'
import type { Logger } from '../ports.ts'
import type { PullRequest } from '../types.ts'
import { generateChangeLog } from './generate-changelog.ts'

const logger = {
  debug: vi.fn<(message: string) => void>(),
  info: vi.fn<(message: string) => void>(),
  warning: vi.fn<(error: string | Error) => void>(),
  error: vi.fn<(error: string | Error) => void>(),
} satisfies Logger

const parsedConfig = (config: Record<string, unknown>) =>
  mergeInputAndConfig({
    config: configSchema.assert({
      template: '$CHANGES',
      commitish: 'refs/heads/main',
      ...config,
    }),
    input: commonConfigSchema.assert({}),
    logger,
  })

const bumpRule = {
  pattern: '/^Bump (?<group>.+?) from (?<from>\\S+) to (?<to>\\S+)$/',
  'title-template': 'Bump $GROUP from $FIRST_FROM to $LAST_TO',
}

const pullRequest = (
  number: number,
  title: string,
  labels: string[] = [],
): PullRequest => ({
  number,
  title,
  labels,
  author: {
    login: 'dependabot',
    type: 'Bot',
    url: 'https://github.com/apps/dependabot',
  },
  mergedAt: `2025-09-01T00:00:00.${String(number).padStart(4, '0')}Z`,
})

const bumps = [
  pullRequest(308, 'Bump njord.version from 0.9.1 to 0.9.2', ['deps']),
  pullRequest(
    309,
    'Bump org.codehaus.mojo:versions-maven-plugin from 2.20.1 to 2.21.0',
    ['deps'],
  ),
  pullRequest(310, 'Bump njord.version from 0.9.2 to 0.9.3', ['deps']),
  pullRequest(316, 'Bump njord.version from 0.9.3 to 0.9.5', ['deps']),
]

const changelog = (config: Record<string, unknown>, pullRequests = bumps) =>
  generateChangeLog({
    logger,
    changes: pullRequests.map((pullRequest) => ({
      type: 'pull-request',
      pullRequest,
    })),
    serverUrl: 'https://github.com',
    config: parsedConfig(config),
  })

describe('generateChangeLog', () => {
  it('replaces synthesized titles after matching grouping rules against the original titles', () => {
    expect(
      changelog({
        'pr-template': '$CHANGE_TITLE ($PR_NUMBERS)',
        'group-changes': [bumpRule],
        replacers: [
          { target: 'change-title', search: 'Bump', replace: 'Upgrade' },
        ],
      }),
    ).toBe(
      'Upgrade org.codehaus.mojo:versions-maven-plugin from 2.20.1 to 2.21.0 (#309)\nUpgrade njord.version from 0.9.1 to 0.9.5 (#308, #310, #316)',
    )
  })

  it.each([{ labels: [] }, { labels: ['feature'] }])(
    'escapes bodies in the changelog with labels $labels',
    ({ labels }) => {
      expect(
        changelog(
          {
            'change-template': '$CHANGE_BODY',
            'change-body-escapes': '<',
            categories: [{ title: 'Features', labels: ['feature'] }],
          },
          [
            {
              ...pullRequest(42, 'Change', labels),
              body: '<!-- hidden -->\n\n```md\n<!-- example -->\n```',
            },
          ],
        ),
      ).toBe(
        `${labels.length ? '## Features\n\n' : ''}\\<!-- hidden -->\n\n\`\`\`md\n<!-- example -->\n\`\`\``,
      )
    },
  )

  it('renders one entry per pull request without grouping rules', () => {
    expect(changelog({ 'pr-template': '* $CHANGE_TITLE ($PR_NUMBERS)' }))
      .toMatchInlineSnapshot(`
      "* Bump njord.version from 0.9.1 to 0.9.2 (#308)
      * Bump org.codehaus.mojo:versions-maven-plugin from 2.20.1 to 2.21.0 (#309)
      * Bump njord.version from 0.9.2 to 0.9.3 (#310)
      * Bump njord.version from 0.9.3 to 0.9.5 (#316)"
    `)
  })

  it('merges changes of the same group into a single entry', () => {
    expect(
      changelog({
        'pr-template': '* $CHANGE_TITLE ($PR_NUMBERS)',
        'group-changes': [bumpRule],
      }),
    ).toMatchInlineSnapshot(`
      "* Bump org.codehaus.mojo:versions-maven-plugin from 2.20.1 to 2.21.0 (#309)
      * Bump njord.version from 0.9.1 to 0.9.5 (#308, #310, #316)"
    `)
  })

  it('groups within every category separately', () => {
    expect(
      changelog({
        'pr-template': '* $CHANGE_TITLE ($PR_NUMBERS)',
        'group-changes': [bumpRule],
        categories: [
          { title: 'Dependencies', labels: ['deps'] },
          { title: 'Maven', labels: ['deps'] },
        ],
      }),
    ).toMatchInlineSnapshot(`
      "## Dependencies

      * Bump org.codehaus.mojo:versions-maven-plugin from 2.20.1 to 2.21.0 (#309)
      * Bump njord.version from 0.9.1 to 0.9.5 (#308, #310, #316)

      ## Maven

      * Bump org.codehaus.mojo:versions-maven-plugin from 2.20.1 to 2.21.0 (#309)
      * Bump njord.version from 0.9.1 to 0.9.5 (#308, #310, #316)"
    `)
  })

  it('collapses a category by the number of rendered entries', () => {
    expect(
      changelog({
        'pr-template': '* $CHANGE_TITLE ($PR_NUMBERS)',
        'group-changes': [bumpRule],
        categories: [
          { title: 'Dependencies', labels: ['deps'], 'collapse-after': 1 },
        ],
      }),
    ).toMatchInlineSnapshot(`
      "## Dependencies

      <details>
      <summary>2 changes</summary>

      * Bump org.codehaus.mojo:versions-maven-plugin from 2.20.1 to 2.21.0 (#309)
      * Bump njord.version from 0.9.1 to 0.9.5 (#308, #310, #316)
      </details>"
    `)
  })

  it('does not collapse a category whose changes merge below the threshold', () => {
    expect(
      changelog({
        'pr-template': '* $CHANGE_TITLE ($PR_NUMBERS)',
        'group-changes': [bumpRule],
        categories: [
          { title: 'Dependencies', labels: ['deps'], 'collapse-after': 2 },
        ],
      }),
    ).toMatchInlineSnapshot(`
      "## Dependencies

      * Bump org.codehaus.mojo:versions-maven-plugin from 2.20.1 to 2.21.0 (#309)
      * Bump njord.version from 0.9.1 to 0.9.5 (#308, #310, #316)"
    `)
  })

  it('preserves $CHANGE_AUTHORS ordering and escaping across uncategorized and multiple categories', () => {
    const pr1: PullRequest = {
      number: 10,
      title: 'Add *feature* @all',
      labels: ['feat', 'highlight'],
      author: { login: 'alice', url: 'https://github.com/alice' },
      mergeCommitOid: 'merge-10',
      mergedAt: '2025-09-02T00:00:00Z',
    }
    const pr2: PullRequest = {
      number: 11,
      title: 'Uncategorized *change*',
      labels: [],
      author: { login: 'carol', url: 'https://github.com/carol' },
      mergeCommitOid: 'merge-11',
      mergedAt: '2025-09-01T00:00:00Z',
    }

    const result = generateChangeLog({
      logger,
      commits: [
        {
          oid: 'merge-10',
          associationStatus: 'associated',
          authors: [
            { login: 'zoe', url: 'https://github.com/zoe' },
            { login: 'worker', type: 'Bot' },
            { login: 'bob', url: 'https://github.com/bob' },
          ],
        },
        {
          oid: 'merge-11',
          associationStatus: 'associated',
          authors: [{ name: 'Named Coauthor' }],
        },
        {
          oid: 'unrelated',
          associationStatus: 'unassociated',
          authors: [{ login: 'stranger' }],
        },
      ],
      changes: [
        { type: 'pull-request', pullRequest: pr1 },
        { type: 'pull-request', pullRequest: pr2 },
      ],
      serverUrl: 'https://github.com',
      config: parsedConfig({
        'change-template':
          '* $CHANGE_TITLE ($CHANGE_REFERENCE) $CHANGE_AUTHORS',
        'change-title-escapes': '*@',
        categories: [
          { title: 'Features', when: { label: 'feat' } },
          { title: 'Highlights', when: { label: 'highlight' } },
        ],
      }),
    })

    expect(result).toBe(
      [
        '* Uncategorized \\*change\\* (#11) @carol, Named Coauthor',
        '',
        '## Features',
        '',
        '* Add \\*feature\\* @<!---->all (#10) @alice, @bob, @zoe, [@worker[bot]](https://github.com/apps/worker)',
        '',
        '## Highlights',
        '',
        '* Add \\*feature\\* @<!---->all (#10) @alice, @bob, @zoe, [@worker[bot]](https://github.com/apps/worker)',
      ].join('\n'),
    )
  })
})
