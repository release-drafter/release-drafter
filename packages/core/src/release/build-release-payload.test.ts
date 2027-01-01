import { describe, expect, it, vi } from 'vite-plus/test'
import {
  configSchema,
  mergeInputAndConfig,
  type RawConfig,
} from '../config/index.ts'
import { type Logger, noopLogger } from '../ports.ts'
import type { Commit, PullRequest, Release, ReleaseInput } from '../types.ts'
import { buildReleasePayload } from './build-release-payload.ts'
import {
  MANUAL_CONTENT_END_MARKER,
  MANUAL_CONTENT_START_MARKER,
} from './preserve-manual-content.ts'

const buildPayload = (
  params: {
    config?: RawConfig
    commits?: Commit[]
    existingBody?: string | null
    input?: Partial<ReleaseInput>
    lastRelease?: Release
    logger?: Logger
    pullRequests?: PullRequest[]
  } = {},
) => {
  const options = {
    lastRelease: { id: 1, tagName: 'v1.2.3' },
    pullRequests: [] as PullRequest[],
    ...params,
  }
  const input = { publish: false, ...params.input }
  const logger = params.logger ?? noopLogger
  return buildReleasePayload({
    adapter: {
      resolveCommitish: async ({ commitish }) => commitish,
    },
    commits: params.commits ?? [],
    config: mergeInputAndConfig({
      config: configSchema.assert(
        Object.fromEntries(
          Object.entries({
            commitish: 'main',
            template:
              'compare/$PREVIOUS_TAG...$RESOLVED_TAG; version=$RESOLVED_VERSION',
            'tag-template': '$RESOLVED_VERSION',
            ...params.config,
          }).filter(([, value]) => value !== undefined),
        ),
      ),
      input: {},
      logger,
    }),
    existingBody: params.existingBody,
    input,
    lastRelease: options.lastRelease,
    logger,
    pullRequests: options.pullRequests,
    repository: {
      owner: 'example',
      name: 'repo',
      serverUrl: 'https://github.com',
    },
  })
}

describe('resolved tag in release bodies', () => {
  it('filters bot co-authors while retaining PR authors and contributor credit', async () => {
    const bot = {
      login: 'robot',
      type: 'Bot',
      url: 'https://github.com/apps/robot',
    }
    const payload = await buildPayload({
      config: {
        template: '$CHANGES\n$CONTRIBUTORS',
        'change-template': '$CHANGE_TITLE: $CHANGE_AUTHOR | $CHANGE_AUTHORS',
        'change-authors-exclude-bots': true,
        'sort-direction': 'ascending',
        'group-changes': [
          { pattern: '/^(?<group>Mixed change)$/', 'title-template': '$GROUP' },
        ],
      },
      commits: [
        {
          oid: 'merge',
          associationStatus: 'associated',
          author: { login: 'worker[bot]' },
        },
      ],
      pullRequests: [
        {
          number: 2,
          title: 'Mixed change',
          author: { login: 'alice' },
          mergeCommitOid: 'merge',
          mergedAt: '2026-01-02',
        },
        {
          number: 3,
          title: 'Mixed change',
          author: bot,
          mergedAt: '2026-01-03',
        },
      ],
    })
    expect(payload.body).toBe(
      'Mixed change: [robot[bot]](https://github.com/apps/robot) | @alice, [@robot[bot]](https://github.com/apps/robot)\n@alice, [@robot[bot]](https://github.com/apps/robot) and [@worker[bot]](https://github.com/apps/worker)',
    )
  })

  it('filters merge commit authors from $CHANGE_AUTHORS while retaining PR authors and contributor credit', async () => {
    const payload = await buildPayload({
      config: {
        template: '$CHANGES\n$CONTRIBUTORS',
        'change-template': '$CHANGE_TITLE: $CHANGE_AUTHOR | $CHANGE_AUTHORS',
        'change-authors-exclude-merge-commits': true,
      },
      commits: [
        {
          oid: 'feature',
          parentCount: 1,
          associationStatus: 'associated',
          associatedPullRequests: [
            { number: 10, baseRepository: 'example/repo' },
          ],
          author: { login: 'bob' },
        },
        {
          oid: 'merge-10',
          parentCount: 2,
          associationStatus: 'associated',
          author: { login: 'maintainer' },
        },
      ],
      pullRequests: [
        {
          number: 10,
          title: 'Add widget',
          baseRepository: 'example/repo',
          author: { login: 'alice' },
          mergeCommitOid: 'merge-10',
          mergedAt: '2026-01-02',
        },
      ],
    })
    expect(payload.body).toBe(
      'Add widget: alice | @alice, @bob\n@alice, @bob and @maintainer',
    )
  })

  it('expands placeholders introduced by scoped replacements only after escaping and global replacements', async () => {
    const payload = await buildPayload({
      config: {
        template: '$CHANGES',
        'change-template': '$CHANGE_BODY',
        'change-body-escapes': '<',
        replacers: [
          {
            target: 'change-body',
            search: 'TOKEN',
            replace: '<b>$RESOLVED_TAG $RESOLVED_VERSION</b>',
          },
          { search: '<tag>', replace: 'matched-too-early' },
        ],
      },
      input: { tag: '<tag>' },
      pullRequests: [{ number: 1, title: 'Change', body: 'TOKEN' }],
    })

    expect(payload.body).toBe('\\<b><tag> 1.2.4\\</b>')
  })

  it('uses original titles for categorization and version resolution before title replacements', async () => {
    const payload = await buildPayload({
      config: configSchema.assert({
        template: '$CHANGES',
        'change-template': '$CHANGE_TITLE',
        categories: [
          {
            title: 'Features',
            when: { conventional: { type: 'feat' } },
            'semver-increment': 'minor',
          },
        ],
        replacers: [
          {
            target: 'change-title',
            search: '/^feat: (.*)$/',
            replace: '\\u$1',
          },
          { target: 'global', search: 'Add', replace: 'Introduce' },
        ],
      }),
      pullRequests: [{ number: 1, title: 'feat: add feature' }],
    })
    expect(payload.body).toBe('## Features\n\nIntroduce feature')
    expect(payload.resolvedVersion).toBe('1.3.0')
  })

  it.each([undefined, 'global'] as const)(
    'applies body replacers before escaping and final replacers with target %j',
    async (target) => {
      const payload = await buildPayload({
        config: {
          header: '<!-- header -->\n',
          template: '<!-- template -->\n$CHANGES',
          footer: '\n<!-- footer -->',
          'change-template': '$CHANGE_TITLE: $CHANGE_BODY',
          'change-body-escapes': '<@',
          replacers: [
            {
              ...(target === undefined ? {} : { target }),
              search: 'Visible',
              replace: 'Final',
            },
            {
              target: 'change-body',
              search: '/<!--.*?-->/gs',
              replace: '',
            },
            { target: 'change-body', search: 'source', replace: 'Visible' },
          ],
        },
        pullRequests: [
          {
            number: 1,
            title: '<!-- title --> Visible',
            body: '<!-- instructions\nremove me -->source <b>@user</b>',
          },
        ],
      })

      expect(payload.body).toBe(
        '<!-- header -->\n<!-- template -->\n<!-- title --> Final: Final \\<b>@<!---->user\\</b>\n<!-- footer -->',
      )
    },
  )

  it.each([
    {
      description: 'ordinary version tag',
      config: {},
      input: {},
      tag: '1.2.4',
      version: '1.2.4',
    },
    {
      description: 'v-prefixed tag',
      config: { 'tag-template': 'v$RESOLVED_VERSION' },
      input: {},
      tag: 'v1.2.4',
      version: '1.2.4',
    },
    {
      description: 'configured prefix',
      config: {
        'tag-prefix': 'foobar_v',
        'tag-template': 'foobar_v$RESOLVED_VERSION',
      },
      input: {},
      tag: 'foobar_v1.2.4',
      version: '1.2.4',
    },
    {
      description: 'tag template without tag-prefix',
      config: { 'tag-template': 'release-$RESOLVED_VERSION' },
      input: {},
      tag: 'release-1.2.4',
      version: '1.2.4',
    },
    {
      description: 'tag using a different next version',
      config: { 'tag-template': 'v$NEXT_MAJOR_VERSION' },
      input: {},
      tag: 'v2.0.0',
      version: '1.2.4',
    },
    {
      description: 'literal input tag override',
      config: { 'tag-template': 'configured-$RESOLVED_VERSION' },
      input: { tag: 'v2.4.0' },
      tag: 'v2.4.0',
      version: '2.4.0',
    },
    {
      description: 'templated input tag override',
      config: { 'tag-template': 'configured-$RESOLVED_VERSION' },
      input: { version: '2.4.0', tag: 'input-v$RESOLVED_VERSION-RC1' },
      tag: 'input-v2.4.0-RC1',
      version: '2.4.0',
    },
    {
      description: 'templated input tag with build metadata and no version',
      config: { 'tag-template': 'configured-$RESOLVED_VERSION' },
      input: { tag: 'v$RESOLVED_VERSION-rc+1234' },
      tag: 'v1.2.4-rc+1234',
      version: '1.2.4',
    },
    {
      description: 'templated input tag with multi-digit RC and no version',
      config: { 'tag-template': 'configured-$RESOLVED_VERSION' },
      input: { tag: 'v$RESOLVED_VERSION-RC1234' },
      tag: 'v1.2.4-RC1234',
      version: '1.2.4',
    },
    {
      description: 'templated input tag using next minor version and digits',
      config: { 'tag-template': 'configured-$RESOLVED_VERSION' },
      input: { tag: 'v$NEXT_MINOR_VERSION-build.42' },
      tag: 'v1.3.0-build.42',
      version: '1.2.4',
    },
    {
      description: 'non-version input tag',
      config: {},
      input: { tag: 'stable' },
      tag: 'stable',
      version: '1.2.4',
    },
    {
      description: 'empty input tag override',
      config: { 'tag-template': 'v$RESOLVED_VERSION' },
      input: { tag: '' },
      tag: '',
      version: '1.2.4',
    },
    {
      description: 'missing tag template',
      config: { 'tag-template': undefined },
      input: {},
      tag: '',
      version: '1.2.4',
    },
  ])(
    'uses the final tag for $description',
    async ({ config, input, tag, version }) => {
      const payload = await buildPayload({ config, input })

      expect(payload.tag).toBe(tag)
      expect(payload.resolvedVersion).toBe(version)
      expect(payload.body).toBe(`compare/v1.2.3...${tag}; version=${version}`)
    },
  )

  it('expands tags and version component helpers in headers, templates, and footers', async () => {
    const payload = await buildPayload({
      config: {
        header: 'header=$RESOLVED_TAG ($RESOLVED_VERSION_MAJOR)\n',
        template:
          '$OWNER/$REPOSITORY: $RESOLVED_TAG ($RESOLVED_VERSION_MINOR)\n',
        footer: 'footer=$RESOLVED_TAG ($RESOLVED_VERSION_PATCH)',
        'tag-template':
          'v$RESOLVED_VERSION_MAJOR.$RESOLVED_VERSION_MINOR.$RESOLVED_VERSION_PATCH',
      },
    })

    expect(payload.body).toBe(
      'header=v1.2.4 (1)\nexample/repo: v1.2.4 (2)\nfooter=v1.2.4 (4)',
    )
    expect(payload.tag).toBe('v1.2.4')
  })

  it('expands tags introduced by changelog templates and replacers in the final pass', async () => {
    const payload = await buildPayload({
      config: {
        template: '$CHANGES\nCOMPARE_LINK',
        'change-template':
          '- $CHANGE_TITLE for $RESOLVED_TAG ($RESOLVED_VERSION)',
        'tag-template': 'release-$RESOLVED_VERSION',
        replacers: [
          {
            search: 'COMPARE_LINK',
            replace: 'tag=$RESOLVED_TAG; version=$RESOLVED_VERSION',
          },
          { search: 'release-', replace: 'changed-' },
        ],
      },
      pullRequests: [{ number: 1, title: 'Fix bug' }],
    })

    expect(payload.body).toBe(
      '- Fix bug for release-1.2.4 (1.2.4)\ntag=release-1.2.4; version=1.2.4',
    )
    expect(payload.tag).toBe('release-1.2.4')
  })

  it('preserves custom version formatting when rendering a prefixed prerelease tag', async () => {
    const payload = await buildPayload({
      lastRelease: { id: 1, tagName: 'foobar_v1.2.3-rc.2' },
      config: {
        'tag-prefix': 'foobar_v',
        'tag-template': 'foobar_v$RESOLVED_VERSION',
        'version-template': '$MAJOR.$MINOR.$PATCH$PRERELEASE+build',
        prerelease: true,
        'prerelease-identifier': 'rc',
      },
    })

    expect(payload.tag).toBe('foobar_v1.2.3-rc.3+build')
    expect(payload.resolvedVersion).toBe('1.2.3-rc.3+build')
    expect(payload.body).toBe(
      'compare/foobar_v1.2.3-rc.2...foobar_v1.2.3-rc.3+build; version=1.2.3-rc.3+build',
    )
  })

  it('expands the first release tag alongside the no-previous-release notice', async () => {
    const payload = await buildPayload({ lastRelease: undefined })

    expect(payload.tag).toBe('0.0.1')
    expect(payload.body).toContain('compare/...0.0.1; version=0.0.1')
    expect(payload.body).not.toContain('$RESOLVED_TAG')
    expect(payload.body).not.toContain('$OWNER')
  })
  it.each([
    {
      description: 'date and emoji in name input',
      inputName: '2026.12.28 🚂',
      expectedName: '2026.12.28 🚂',
    },
    {
      description: 'templated name input with date digits',
      inputName: 'v$RESOLVED_VERSION (2026-12-28)',
      expectedName: 'v1.2.4 (2026-12-28)',
    },
  ])(
    'keeps calculated version and tag when given $description',
    async ({ inputName, expectedName }) => {
      const payload = await buildPayload({
        config: {
          'name-template': 'v$RESOLVED_VERSION 🌈',
          'tag-template': 'v$RESOLVED_VERSION',
        },
        input: { name: inputName },
      })

      expect(payload.name).toBe(expectedName)
      expect(payload.tag).toBe('v1.2.4')
      expect(payload.resolvedVersion).toBe('1.2.4')
      expect(payload.body).toBe('compare/v1.2.3...v1.2.4; version=1.2.4')
    },
  )

  it('includes discussionCategoryName when publishing and omits it with an info log when drafting', async () => {
    const publishInfo = vi.fn<(message: string) => void>()
    const publishLogger: Logger = {
      debug: vi.fn<(message: string) => void>(),
      info: publishInfo,
      warning: vi.fn<(error: string | Error) => void>(),
      error: vi.fn<(error: string | Error) => void>(),
    }
    const published = await buildPayload({
      config: { 'discussion-category-name': 'Announcements' },
      input: { publish: true },
      logger: publishLogger,
    })
    expect(published.draft).toBe(false)
    expect(published.discussionCategoryName).toBe('Announcements')
    expect(publishInfo).toHaveBeenCalledWith(
      '  discussion_category_name:    Announcements',
    )

    const draftInfo = vi.fn<(message: string) => void>()
    const draftLogger: Logger = {
      debug: vi.fn<(message: string) => void>(),
      info: draftInfo,
      warning: vi.fn<(error: string | Error) => void>(),
      error: vi.fn<(error: string | Error) => void>(),
    }
    const drafted = await buildPayload({
      config: { 'discussion-category-name': 'Announcements' },
      input: { publish: false },
      logger: draftLogger,
    })
    expect(drafted.draft).toBe(true)
    expect(drafted.discussionCategoryName).toBeUndefined()
    expect(draftInfo).toHaveBeenCalledWith(
      "Ignoring 'discussion-category-name' (\"Announcements\") because this release is a draft; GitHub only creates a linked discussion when 'publish' is true.",
    )
  })
})

describe('preserve-manual-content', () => {
  it('leaves generated bodies unwrapped by default when opt-in is not enabled', async () => {
    const payload = await buildPayload({
      config: { template: '$CHANGES' },
      existingBody: `Manual top\n\n${MANUAL_CONTENT_START_MARKER}\nOld\n${MANUAL_CONTENT_END_MARKER}`,
      pullRequests: [{ number: 1, title: 'Fix bug' }],
    })

    expect(payload.body).toBe('* Fix bug (#1) @ghost')
    expect(payload.body).not.toContain(MANUAL_CONTENT_START_MARKER)
  })

  it('runs global replacers only on the generated section without mutating manual prose', async () => {
    const existingBody = [
      '## Upgrade Guide',
      '',
      'Do not replace SECRET_TOKEN or $RESOLVED_VERSION here.',
      '',
      MANUAL_CONTENT_START_MARKER,
      '* Old change',
      MANUAL_CONTENT_END_MARKER,
      '',
      '## Checklist',
      '- [x] Keep SECRET_TOKEN untouched',
      '- [ ] Publish release',
    ].join('\n')

    const payload = await buildPayload({
      config: {
        'preserve-manual-content': true,
        template: '## Changes\n\n$CHANGES\nVersion: $RESOLVED_VERSION',
        'change-template': '* $CHANGE_TITLE (#$PR_NUMBER)',
        replacers: [
          {
            target: 'global',
            search: 'SECRET_TOKEN',
            replace: 'REDACTED',
          },
        ],
      },
      existingBody,
      pullRequests: [{ number: 5, title: 'Handle SECRET_TOKEN cleanly' }],
    })

    expect(payload.body).toBe(
      [
        '## Upgrade Guide',
        '',
        'Do not replace SECRET_TOKEN or $RESOLVED_VERSION here.',
        '',
        MANUAL_CONTENT_START_MARKER,
        '## Changes',
        '',
        '* Handle REDACTED cleanly (#5)',
        'Version: 1.2.4',
        MANUAL_CONTENT_END_MARKER,
        '',
        '## Checklist',
        '- [x] Keep SECRET_TOKEN untouched',
        '- [ ] Publish release',
      ].join('\n'),
    )
  })

  it('neutralizes marker strings injected through pull request titles and bodies', async () => {
    const warning = vi.fn<(error: string | Error) => void>()
    const existingBody = [
      'Manual intro',
      '',
      MANUAL_CONTENT_START_MARKER,
      '* Old',
      MANUAL_CONTENT_END_MARKER,
      '',
      'Manual outro',
    ].join('\n')

    const payload = await buildPayload({
      config: {
        'preserve-manual-content': true,
        template: '$CHANGES',
        'change-template': '* $CHANGE_TITLE: $CHANGE_BODY',
      },
      existingBody,
      logger: {
        debug() {},
        info() {},
        warning,
        error() {},
      },
      pullRequests: [
        {
          number: 7,
          title: `Attempt ${MANUAL_CONTENT_END_MARKER} breakout`,
          body: `Body with ${MANUAL_CONTENT_START_MARKER} marker`,
        },
      ],
    })

    expect(payload.body).toBe(
      [
        'Manual intro',
        '',
        MANUAL_CONTENT_START_MARKER,
        '* Attempt  breakout: Body with  marker',
        MANUAL_CONTENT_END_MARKER,
        '',
        'Manual outro',
      ].join('\n'),
    )
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('prevent marker injection'),
    )
  })

  it('resolves version increments from explicit version-resolver categories', async () => {
    const payload = await buildPayload({
      config: {
        template: '$RESOLVED_VERSION',
        'version-resolver': {
          major: { labels: ['breaking'] },
          minor: { labels: ['feature'] },
          patch: { labels: ['bug'] },
          default: 'patch',
        },
      },
      pullRequests: [
        { number: 1, title: 'Add feature', labels: ['feature'] },
        { number: 2, title: 'Fix bug', labels: ['bug'] },
      ],
    })

    expect(payload.resolvedVersion).toBe('1.3.0')
  })
})
