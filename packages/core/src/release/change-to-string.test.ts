import { describe, expect, it } from 'vite-plus/test'
import { configSchema, mergeInputAndConfig } from '#/config/index.ts'
import { noopLogger } from '#/ports.ts'
import type { PullRequest } from '#/types.ts'
import { type ChangelogChange, changeToString } from './change-to-string.ts'

const config = (overrides: Record<string, unknown> = {}) =>
  mergeInputAndConfig({
    config: configSchema.assert(
      Object.fromEntries(
        Object.entries({
          template: '$CHANGES',
          commitish: 'main',
          ...overrides,
        } as Record<string, unknown>).filter(
          ([, value]) => value !== undefined,
        ),
      ),
    ),
    input: {},
    logger: noopLogger,
  })

const pullRequest = (
  number: number,
  overrides: { [K in keyof PullRequest]?: PullRequest[K] | undefined } = {},
): PullRequest =>
  Object.fromEntries(
    Object.entries({
      number,
      title: `Change ${number}`,
      author: {
        login: `author-${number}`,
        url: `https://github.com/author-${number}`,
      },
      ...overrides,
    }).filter(([, value]) => value !== undefined),
  ) as PullRequest

const change = (
  pullRequests: PullRequest[],
  title?: string,
): ChangelogChange => ({
  type: 'pull-request',
  pullRequest: pullRequests[pullRequests.length - 1],
  group: {
    pullRequests,
    representative: pullRequests[pullRequests.length - 1],
    title: title ?? pullRequests[pullRequests.length - 1].title,
  },
})

const render = (
  changes: ChangelogChange[],
  overrides?: Record<string, unknown>,
) =>
  changeToString({
    changes,
    commits: [],
    serverUrl: 'https://github.com',
    config: config(overrides),
  })

describe('changeToString', () => {
  it.each([false, true])(
    'renders a single change with the default template and group metadata %j',
    (grouped) => {
      expect(
        render([
          grouped
            ? change([pullRequest(42)])
            : { type: 'pull-request', pullRequest: pullRequest(42) },
        ]),
      ).toBe('* Change 42 (#42) @author-42')
    },
  )

  it('renders $PR_NUMBERS of a single change as its own number', () => {
    expect(
      render([change([pullRequest(42)])], {
        'pr-template': '* $CHANGE_TITLE ($PR_NUMBERS)',
      }),
    ).toBe('* Change 42 (#42)')
  })

  it('renders $PR_NUMBERS of a merged change, oldest first', () => {
    const merged = change(
      [pullRequest(308), pullRequest(310), pullRequest(316)],
      'Bump njord.version from 0.9.1 to 0.9.5',
    )

    expect(
      render([merged], { 'pr-template': '* $CHANGE_TITLE ($PR_NUMBERS)' }),
    ).toBe('* Bump njord.version from 0.9.1 to 0.9.5 (#308, #310, #316)')
  })

  it('takes single valued variables from the newest pull request', () => {
    const merged = change([
      pullRequest(1, { body: 'first', url: 'https://example.com/1' }),
      pullRequest(2, { body: 'second', url: 'https://example.com/2' }),
    ])

    expect(
      render([merged], {
        'pr-template': '$PR_NUMBER $CHANGE_AUTHOR $CHANGE_BODY $CHANGE_URL',
      }),
    ).toBe('2 author-2 second https://example.com/2')
  })

  it('lists the authors of every merged pull request without duplicates', () => {
    const merged = change([
      pullRequest(1, { author: { login: 'grace' } }),
      pullRequest(2, { author: { login: 'ada' } }),
      pullRequest(3, { author: { login: 'grace' } }),
    ])

    expect(render([merged], { 'change-template': '$CHANGE_AUTHORS' })).toBe(
      '@ada, @grace',
    )
  })

  it.each([undefined, false, true])(
    'filters bot co-authors only when enabled: %j',
    (excludeBots) => {
      const params = {
        changes: [
          change([
            pullRequest(1, {
              author: { login: 'robot', type: 'Bot' },
            }),
            pullRequest(2, {
              author: { login: 'alice' },
              mergeCommitOid: 'merge',
            }),
          ]),
        ],
        commits: [
          {
            oid: 'merge',
            associationStatus: 'associated' as const,
            authors: [
              { login: 'worker[bot]' },
              { login: 'typed-worker', type: 'Bot' },
              { name: 'Service', type: 'Bot' },
              { name: 'Named Author' },
            ],
          },
        ],
        serverUrl: 'https://github.com',
        config: config({
          'change-template': '$CHANGE_AUTHORS',
          'change-authors-exclude-bots': excludeBots,
          'change-authors-separator': ' | ',
          'change-authors-final-separator': ' + ',
        }),
      }
      expect(changeToString(params)).toBe(
        excludeBots
          ? '@alice | [@robot[bot]](https://github.com/apps/robot) + Named Author'
          : '@alice | [@robot[bot]](https://github.com/apps/robot) | Named Author | Service | [@typed-worker[bot]](https://github.com/apps/typed-worker) + [@worker[bot]](https://github.com/apps/worker)',
      )
    },
  )

  it.each([
    [
      { login: 'robot', type: 'Bot', url: 'https://forge.example/bots/robot' },
      '[@robot[bot]](https://forge.example/bots/robot)',
    ],
    [
      { login: 'worker[bot]', type: 'User' },
      '[@worker[bot]](https://github.com/apps/worker)',
    ],
  ])('retains bot PR authors with human co-authors: %j', (author, expected) => {
    expect(
      changeToString({
        changes: [
          change([pullRequest(1, { author, mergeCommitOid: 'merge' })]),
        ],
        commits: [
          {
            oid: 'merge',
            associationStatus: 'associated' as const,
            authors: [author, { login: 'alice' }, { login: 'formatter[bot]' }],
          },
        ],
        serverUrl: 'https://github.com',
        config: config({
          'change-template': '($CHANGE_AUTHORS)',
          'change-authors-exclude-bots': true,
        }),
      }),
    ).toBe(`(${expected}, @alice)`)
  })

  it('preserves custom author formatting and separators for bot-only changes', () => {
    const merged = change([
      pullRequest(1, { author: { login: 'alpha', type: 'Bot' } }),
      pullRequest(2, { author: { login: 'robot', type: 'Bot' } }),
      pullRequest(3, { author: { login: 'worker[bot]' } }),
    ])
    expect(
      render([merged], {
        'change-template': '$CHANGE_AUTHORS',
        'change-author-template': '$AUTHOR',
        'change-authors-separator': ' | ',
        'change-authors-final-separator': ' + ',
        'change-authors-exclude-bots': true,
      }),
    ).toBe('alpha[bot] | robot[bot] + worker[bot]')
  })

  it.each([
    { login: 'worker[bot]' },
    { login: 'automation', type: 'Bot' },
    { name: 'Service', type: 'Bot' },
  ])(
    'filters bot co-authors when the PR author is unavailable: %j',
    (author) => {
      expect(
        changeToString({
          changes: [
            change([pullRequest(1, { author: null, mergeCommitOid: 'merge' })]),
          ],
          commits: [
            { oid: 'merge', associationStatus: 'associated' as const, author },
          ],
          serverUrl: 'https://github.com',
          config: config({
            'change-template': '$CHANGE_AUTHORS',
            'change-authors-exclude-bots': true,
          }),
        }),
      ).toBe('@ghost')
    },
  )

  it('preserves the deleted-author fallback when there are no known authors', () => {
    expect(
      render([change([pullRequest(1, { author: null })])], {
        'change-template': '$CHANGE_AUTHORS',
        'change-author-template': '$AUTHOR: $AUTHOR_MENTION',
        'change-authors-exclude-bots': true,
      }),
    ).toBe('ghost: @ghost')
  })

  it.each([undefined, false, true])(
    'filters merge commit authors on pull requests only when enabled: %j',
    (excludeMergeCommits) => {
      const pr = pullRequest(1, {
        baseRepository: 'acme/widgets',
        author: { login: 'alice' },
        mergeCommitOid: 'merge',
      })
      const output = changeToString({
        changes: [{ type: 'pull-request', pullRequest: pr }],
        commits: [
          {
            oid: 'feature',
            parentCount: 1,
            associationStatus: 'associated',
            associatedPullRequests: [
              { number: 1, baseRepository: 'acme/widgets' },
            ],
            authors: [{ login: 'bob' }],
          },
          {
            oid: 'branch-sync',
            parentCount: 2,
            associationStatus: 'associated',
            associatedPullRequests: [
              { number: 1, baseRepository: 'acme/widgets' },
            ],
            authors: [{ login: 'syncer' }],
          },
          {
            oid: 'octopus',
            parentCount: 3,
            associationStatus: 'associated',
            associatedPullRequests: [
              { number: 1, baseRepository: 'acme/widgets' },
            ],
            authors: [{ login: 'octopus-merger' }],
          },
          {
            oid: 'merge',
            parentCount: 2,
            associationStatus: 'associated',
            authors: [{ login: 'maintainer' }],
          },
        ],
        serverUrl: 'https://github.com',
        config: config({
          'change-template': '$CHANGE_AUTHORS',
          'change-authors-exclude-merge-commits': excludeMergeCommits,
        }),
      })
      expect(output).toBe(
        excludeMergeCommits
          ? '@alice, @bob'
          : '@alice, @bob, @maintainer, @octopus-merger, @syncer',
      )
    },
  )

  it('retains the PR author when all associated commits are merge commits and falls back to ghost if PR author is null', () => {
    expect(
      changeToString({
        changes: [
          {
            type: 'pull-request',
            pullRequest: pullRequest(1, {
              author: { login: 'alice' },
              mergeCommitOid: 'merge',
            }),
          },
        ],
        commits: [
          {
            oid: 'merge',
            parentCount: 2,
            associationStatus: 'associated',
            author: { login: 'maintainer' },
          },
        ],
        serverUrl: 'https://github.com',
        config: config({
          'change-template': '$CHANGE_AUTHORS',
          'change-authors-exclude-merge-commits': true,
        }),
      }),
    ).toBe('@alice')

    expect(
      changeToString({
        changes: [
          {
            type: 'pull-request',
            pullRequest: pullRequest(2, {
              author: null,
              mergeCommitOid: 'merge-2',
            }),
          },
        ],
        commits: [
          {
            oid: 'merge-2',
            parentCount: 2,
            associationStatus: 'associated',
            author: { login: 'maintainer' },
          },
        ],
        serverUrl: 'https://github.com',
        config: config({
          'change-template': '$CHANGE_AUTHORS',
          'change-authors-exclude-merge-commits': true,
        }),
      }),
    ).toBe('@ghost')
  })

  it('retains a maintainer who also authored a non-merge commit and keeps commits with 0, 1, or unknown parent counts', () => {
    const pr = pullRequest(1, {
      baseRepository: 'acme/widgets',
      author: { login: 'alice' },
      mergeCommitOid: 'merge',
    })
    expect(
      changeToString({
        changes: [{ type: 'pull-request', pullRequest: pr }],
        commits: [
          {
            oid: 'root',
            parentCount: 0,
            associationStatus: 'associated',
            associatedPullRequests: [
              { number: 1, baseRepository: 'acme/widgets' },
            ],
            author: { login: 'root-author' },
          },
          {
            oid: 'suggestion',
            parentCount: 1,
            associationStatus: 'associated',
            associatedPullRequests: [
              { number: 1, baseRepository: 'acme/widgets' },
            ],
            author: { login: 'maintainer' },
          },
          {
            oid: 'unknown-parents',
            associationStatus: 'associated',
            associatedPullRequests: [
              { number: 1, baseRepository: 'acme/widgets' },
            ],
            author: { login: 'unknown-parent-author' },
          },
          {
            oid: 'merge',
            parentCount: 2,
            associationStatus: 'associated',
            authors: [{ login: 'maintainer' }, { login: 'merger-only' }],
          },
        ],
        serverUrl: 'https://github.com',
        config: config({
          'change-template': '$CHANGE_AUTHORS',
          'change-authors-exclude-merge-commits': true,
        }),
      }),
    ).toBe('@alice, @maintainer, @root-author, @unknown-parent-author')
  })

  it('combines change-authors-exclude-merge-commits with change-authors-exclude-bots on grouped PRs', () => {
    const grouped = change([
      pullRequest(1, {
        baseRepository: 'acme/widgets',
        author: { login: 'alice' },
        mergeCommitOid: 'merge-1',
      }),
      pullRequest(2, {
        baseRepository: 'acme/widgets',
        author: { login: 'robot', type: 'Bot' },
        mergeCommitOid: 'merge-2',
      }),
    ])
    expect(
      changeToString({
        changes: [grouped],
        commits: [
          {
            oid: 'c1',
            parentCount: 1,
            associationStatus: 'associated',
            associatedPullRequests: [
              { number: 1, baseRepository: 'acme/widgets' },
            ],
            authors: [{ login: 'bob' }, { login: 'helper[bot]' }],
          },
          {
            oid: 'merge-1',
            parentCount: 2,
            associationStatus: 'associated',
            author: { login: 'maintainer' },
          },
          {
            oid: 'merge-2',
            parentCount: 2,
            associationStatus: 'associated',
            author: { login: 'maintainer' },
          },
        ],
        serverUrl: 'https://github.com',
        config: config({
          'change-template': '$CHANGE_AUTHORS',
          'change-authors-exclude-bots': true,
          'change-authors-exclude-merge-commits': true,
        }),
      }),
    ).toBe('@alice, [@robot[bot]](https://github.com/apps/robot), @bob')
  })

  it('retains direct merge commit authors when include-commits renders standalone commits', () => {
    expect(
      changeToString({
        changes: [
          {
            type: 'commit',
            commit: {
              oid: 'direct-merge',
              parentCount: 2,
              associationStatus: 'unassociated',
              author: { login: 'maintainer' },
              message: 'Merge branch release',
            },
          },
        ],
        commits: [],
        serverUrl: 'https://github.com',
        config: config({
          'include-commits': true,
          'commit-template': '$CHANGE_AUTHORS',
          'change-authors-exclude-merge-commits': true,
        }),
      }),
    ).toBe('@maintainer')
  })

  it('escapes the merged title', () => {
    const merged = change([pullRequest(1), pullRequest(2)], 'Bump _lib_ to 2.0')

    expect(
      render([merged], {
        'change-template': '$CHANGE_TITLE',
        'change-title-escapes': '_',
      }),
    ).toBe('Bump \\_lib\\_ to 2.0')
  })

  it('escapes the newest body independently of the title and template', () => {
    const merged = change(
      [
        pullRequest(1, { body: '<!-- older -->' }),
        pullRequest(2, { body: '<!-- hidden -->\n\n`<!-- example -->`' }),
      ],
      '<title>',
    )
    expect(
      render([merged], {
        'change-template': '<!-- template -->\n$CHANGE_TITLE\n$CHANGE_BODY',
        'change-body-escapes': '<',
      }),
    ).toBe(
      '<!-- template -->\n<title>\n\\<!-- hidden -->\n\n`<!-- example -->`',
    )
  })

  it('does not apply title escapes to the body', () => {
    expect(
      render([change([pullRequest(1, { body: '<!-- body -->' })], '<title>')], {
        'change-template': '$CHANGE_TITLE\n$CHANGE_BODY',
        'change-title-escapes': '<',
      }),
    ).toBe('\\<title>\n<!-- body -->')
  })

  it('replaces title prefixes and case before escaping, independently of the body and template', () => {
    expect(
      render(
        [
          change([
            pullRequest(1, {
              title: 'feat(ui): add _feature_',
              body: 'feat(ui): add _feature_',
            }),
          ]),
        ],
        {
          'change-template': 'feat(ui): $CHANGE_TITLE\n$CHANGE_BODY',
          'change-title-escapes': '_',
          replacers: [
            {
              target: 'change-title',
              search: '/^feat\\(ui\\): (.*)$/',
              replace: '\\u$1',
            },
            { target: 'change-body', search: 'feat(ui):', replace: 'body:' },
            { search: 'feature', replace: 'global' },
          ],
        },
      ),
    ).toBe('feat(ui): Add \\_feature\\_\nbody: add _feature_')
  })

  describe('body replacers', () => {
    const replacers = [
      { target: 'change-body', search: '/<!--.*?-->/gs', replace: '' },
    ]

    describe('section extraction with missing-match fallback', () => {
      const section = '## Release information'

      it('extracts sections before escaping and handles missing or empty bodies independently per change', () => {
        for (const body of [undefined, null, '']) {
          for (const notFound of ['empty', 'full'] as const) {
            expect(
              render([change([pullRequest(1, { body })])], {
                'change-template': '$CHANGE_BODY',
                replacers: [
                  { target: 'change-body', section, 'not-found': notFound },
                ],
              }),
            ).toBe('')
          }
        }

        const changes = [
          change([pullRequest(1, { body: '## Release information\n_Notes_' })]),
          change([
            pullRequest(2, { body: '## Description\n_Internal notes_' }),
          ]),
          change([pullRequest(3, { body: '' })]),
          change([
            pullRequest(4, { body: '## Release information\nMore notes' }),
          ]),
        ]
        for (const notFound of ['empty', 'full'] as const) {
          expect(
            render(changes, {
              'pr-template': '## Release information: $PR_NUMBER\n$CHANGE_BODY',
              'change-body-escapes': '_#',
              replacers: [
                {
                  target: 'change-body',
                  section,
                  'not-found': notFound,
                },
              ],
            }),
          ).toBe(
            `## Release information: 1\n\\_Notes\\_\n## Release information: 2\n${notFound === 'full' ? '#<!---->#<!----> Description\n\\_Internal notes\\_' : ''}\n## Release information: 3\n\n## Release information: 4\nMore notes`,
          )
        }
      })

      it('combines extraction and regex cleanup in configuration order', () => {
        expect(
          render(
            [
              change([
                pullRequest(1, {
                  body: '## Old heading\n<!-- hidden -->Public\n## Tests\nPrivate',
                }),
              ]),
            ],
            {
              'change-template': '$CHANGE_BODY',
              replacers: [
                {
                  target: 'change-body',
                  search: 'Old heading',
                  replace: 'Release information',
                },
                { target: 'change-body', section },
                {
                  target: 'change-body',
                  search: '/<!--.*?-->/gs',
                  replace: '',
                },
              ],
            },
          ),
        ).toBe('Public\n')
        expect(
          render([change([pullRequest(1, { body: '## Other\nPrivate' })])], {
            'change-template': '$CHANGE_BODY',
            replacers: [
              { target: 'change-body', section, 'not-found': 'empty' },
              {
                target: 'change-body',
                search: '/^$/',
                replace: 'No release notes',
              },
            ],
          }),
        ).toBe('No release notes')
      })
    })

    it('removes multiline comments before escaping only the newest body', () => {
      const merged = change([
        pullRequest(1, { body: 'older body' }),
        pullRequest(2, {
          title: '<!-- title -->',
          body: '<!-- first\nsection --><!-- second\r\nsection --><b>Visible</b>',
        }),
      ])
      expect(
        render([merged], {
          'change-template': '<!-- template -->\n$CHANGE_TITLE\n$CHANGE_BODY',
          'change-body-escapes': '<',
          replacers,
        }),
      ).toBe('<!-- template -->\n<!-- title -->\n\\<b>Visible\\</b>')
    })

    it('applies ordered replacers independently to each body with shared replacement syntax', () => {
      expect(
        render(
          [1, 2].map((number) =>
            change([pullRequest(number, { body: 'old value $CHANGE_TITLE' })]),
          ),
          {
            'change-template': '$CHANGE_BODY',
            replacers: [
              { target: 'change-body', search: '/^(old)/', replace: '\\U$1' },
              { search: 'value', replace: 'global' },
              { target: 'change-body', search: 'OLD', replace: 'new' },
            ],
          },
        ),
      ).toBe('new value $CHANGE_TITLE\nnew value $CHANGE_TITLE')
    })

    it('handles missing and empty bodies for regex and section-backed fallback replacers', () => {
      const fallback = {
        target: 'change-body',
        search: '/^$/',
        replace: 'No release notes',
      }
      for (const body of [undefined, null, '']) {
        expect(
          render([change([pullRequest(1, { body })])], {
            'change-template': '$CHANGE_BODY',
            replacers,
          }),
        ).toBe('')
        expect(
          render([change([pullRequest(1, { body })])], {
            'change-template': '$CHANGE_BODY',
            replacers: [fallback],
          }),
        ).toBe(body == null ? '' : 'No release notes')
        expect(
          render([change([pullRequest(1, { body })])], {
            'change-template': '$CHANGE_BODY',
            replacers: [
              { target: 'change-body', section: '## Release information' },
              fallback,
            ],
          }),
        ).toBe('No release notes')
      }
    })
  })

  describe('body escaping', () => {
    const renderBody = (body: string | null | undefined, escapes?: string) =>
      render([change([pullRequest(1, { body })])], {
        'change-template': '$CHANGE_BODY',
        'change-body-escapes': escapes,
      })

    it('preserves bodies when escapes are unset and renders missing or empty bodies as empty', () => {
      const body = '<!-- hidden -->\n**Markdown** and `code`'
      for (const escapes of [undefined, '']) {
        expect(renderBody(body, escapes)).toBe(body)
      }
      for (const empty of [undefined, null, '']) {
        expect(renderBody(empty, '<')).toBe('')
      }
    })

    it('escapes HTML, regex characters, mentions, and existing backslashes', () => {
      for (const [body, expected] of [
        ['<!-- hidden -->', '\\<!-- hidden -->'],
        ['<!-- first --><!-- second -->', '\\<!-- first -->\\<!-- second -->'],
        ['<!-- hidden\nmultiline -->', '\\<!-- hidden\nmultiline -->'],
        ['<!-- hidden\r\nmultiline -->', '\\<!-- hidden\r\nmultiline -->'],
        ['<!-- unfinished', '\\<!-- unfinished'],
        ['Text <b>bold</b>', 'Text \\<b>bold\\</b>'],
      ] as const) {
        expect(renderBody(body, '<')).toBe(expected)
      }

      for (const count of [0, 1, 2, 3, 4]) {
        expect(renderBody(`${'\\'.repeat(count)}<!-- hidden -->`, '<')).toBe(
          `${'\\'.repeat(count + (count % 2 === 0 ? 1 : 0))}<!-- hidden -->`,
        )
      }

      expect(renderBody('\\<!-- hidden -->', '\\<')).toBe(
        '\\\\\\<!-- hidden -->',
      )
      expect(renderBody('[*]', '[*]')).toBe('\\[\\*\\]')
      expect(renderBody('@octocat #42 `@octocat #42`', '@#')).toBe(
        '@<!---->octocat #<!---->42 `@octocat #42`',
      )
    })

    it('skips backtick-delimited examples unless backticks are selected for escaping', () => {
      for (const example of [
        '`<!-- cspell:words releasedrafter -->`',
        '```md\n<!-- cspell:words releasedrafter -->\n```',
        '```md\r\n<!-- @@inject:table.csv -->\r\n```',
      ]) {
        expect(
          renderBody(`<!-- before -->\n${example}\n<!-- after -->`, '<'),
        ).toBe(`\\<!-- before -->\n${example}\n\\<!-- after -->`)
      }

      expect(renderBody('`<tag>`', '`<')).toBe('\\`\\<tag>\\`')
    })
  })

  it('preserves title escaping for HTML, backticks, backslashes, and mentions', () => {
    for (const [title, escapes, expected] of [
      ['`<tag>` <tag>', '<', '`<tag>` \\<tag>'],
      ['`<tag>`', '`<', '\\`\\<tag>\\`'],
      ['\\<tag>', '<', '\\\\<tag>'],
      ['@octocat #42', '@#', '@<!---->octocat #<!---->42'],
    ] as const) {
      expect(
        render([change([pullRequest(1)], title)], {
          'change-template': '$CHANGE_TITLE',
          'change-title-escapes': escapes,
        }),
      ).toBe(expected)
    }
  })

  it('preserves commits array order for last-writer-wins author metadata in single and grouped PRs', () => {
    const singlePr = pullRequest(10, {
      baseRepository: 'acme/widgets',
      mergeCommitOid: 'merge-10',
      author: undefined,
    })
    expect(
      changeToString({
        changes: [change([singlePr])],
        commits: [
          {
            oid: 'assoc-10',
            associationStatus: 'associated',
            associatedPullRequests: [
              { baseRepository: 'acme/widgets', number: 10 },
            ],
            authors: [{ name: 'Earlier Name', email: 'dev@example.com' }],
          },
          {
            oid: 'merge-10',
            associationStatus: 'associated',
            authors: [{ name: 'Later Name', email: 'dev@example.com' }],
          },
        ],
        serverUrl: 'https://github.com',
        config: config({ 'change-template': '$CHANGE_AUTHORS' }),
      }),
    ).toBe('Later Name')

    const pr1 = pullRequest(1, {
      baseRepository: 'acme/widgets',
      author: undefined,
    })
    const pr2 = pullRequest(2, {
      baseRepository: 'acme/widgets',
      author: undefined,
    })
    expect(
      changeToString({
        changes: [change([pr1, pr2])],
        commits: [
          {
            oid: 'c2',
            associationStatus: 'associated',
            associatedPullRequests: [
              { baseRepository: 'acme/widgets', number: 2 },
            ],
            authors: [{ name: 'From PR2 (first)', email: 'dev@example.com' }],
          },
          {
            oid: 'c1',
            associationStatus: 'associated',
            associatedPullRequests: [
              { baseRepository: 'acme/widgets', number: 1 },
            ],
            authors: [{ name: 'From PR1 (last)', email: 'dev@example.com' }],
          },
        ],
        serverUrl: 'https://github.com',
        config: config({ 'change-template': '$CHANGE_AUTHORS' }),
      }),
    ).toBe('From PR1 (last)')
  })
})
