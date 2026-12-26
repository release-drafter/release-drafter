import { createPathMatcher } from '@release-drafter/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { configSchema } from './config/config.schema.ts'
import { type ParsedConfig, parseConfig } from './config/parse-config.ts'
import { matchLabels } from './match-labels.ts'

vi.mock('@release-drafter/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@release-drafter/core')>()
  return {
    ...actual,
    createPathMatcher: vi.fn<typeof actual.createPathMatcher>(
      actual.createPathMatcher,
    ),
  }
})

const compile = (autolabeler: unknown[], fallback?: string) => {
  const warning = vi.fn<(message: string | Error) => void>()
  const config = parseConfig({
    config: configSchema.assert({
      autolabeler:
        fallback === undefined
          ? autolabeler
          : [...autolabeler, { label: fallback, fallback: true }],
    }),
    logger: { warning },
  })
  return { config, warning }
}

describe('matchLabels', () => {
  const pullRequest = {
    files: ['src/index.ts'],
    branch: 'feature/core',
    title: 'feat: core',
    body: 'details',
  }

  it('adds all labels and deduplicates within and across matching rules', () => {
    const { config } = compile([
      { label: 'core', branch: ['/feature/'] },
      { labels: ['feature', 'core', 'feature'], title: ['/feat/'] },
      { labels: ['ignored'], title: ['/fix/'] },
    ])
    expect(matchLabels({ config, pullRequest })).toEqual({
      labels: ['core', 'feature'],
      matches: [
        { label: 'core', matcher: 'branch' },
        { label: 'feature', matcher: 'title' },
        { label: 'core', matcher: 'title' },
        { label: 'feature', matcher: 'title' },
      ],
    })
  })

  it('combines both label forms, deduplicates submission and retains diagnostics', () => {
    const { config } = compile([
      { labels: ['feature', 'core'], label: 'core', title: ['/feat/'] },
    ])
    expect(matchLabels({ config, pullRequest })).toEqual({
      labels: ['feature', 'core'],
      matches: [
        { label: 'feature', matcher: 'title' },
        { label: 'core', matcher: 'title' },
        { label: 'core', matcher: 'title' },
      ],
    })
  })

  it.each([
    ['files', ['src/**']],
    ['branch', ['/feature/']],
    ['title', ['/feat/']],
    ['body', ['/details/']],
  ])(
    'stops after a %s match, adding all labels and retaining prior labels',
    (matcher, patterns) => {
      const { config } = compile(
        [
          { label: 'prior', title: ['/feat/'] },
          {
            labels: ['core', 'prior', 'feature'],
            [matcher as string]: patterns,
            'stop-on-match': true,
          },
          { label: 'later', title: ['/feat/'] },
        ],
        'needs-triage',
      )
      expect(matchLabels({ config, pullRequest })).toEqual({
        labels: ['prior', 'core', 'feature'],
        matches: [
          { label: 'prior', matcher: 'title' },
          { label: 'core', matcher },
          { label: 'prior', matcher },
          { label: 'feature', matcher },
        ],
      })
    },
  )

  it('stops on a matching rule even when its labels were already selected', () => {
    const { config } = compile([
      { label: 'core', title: ['/feat/'] },
      { labels: ['core', 'core'], title: ['/feat/'], 'stop-on-match': true },
      { label: 'later', title: ['/feat/'] },
    ])
    expect(matchLabels({ config, pullRequest }).labels).toEqual(['core'])
  })

  it('continues past nonmatching stop rules and explicit false stop options', () => {
    const { config } = compile([
      { label: 'miss', title: ['/fix/'], 'stop-on-match': true },
      { label: 'empty', 'stop-on-match': true },
      { label: 'core', title: ['/feat/'], 'stop-on-match': false },
      { label: 'later', title: ['/feat/'] },
    ])
    expect(matchLabels({ config, pullRequest }).labels).toEqual([
      'core',
      'later',
    ])
  })

  it.each(
    [
      [],
      [{ label: 'miss', title: ['/fix/'], 'stop-on-match': true }],
      [{ label: 'empty' }],
    ].map((rules) => ({ rules })),
  )('adds the fallback when no rules match: $rules', ({ rules }) => {
    const { config } = compile(rules, 'needs-triage')
    expect(matchLabels({ config, pullRequest })).toEqual({
      labels: ['needs-triage'],
      matches: [{ label: 'needs-triage', matcher: 'fallback' }],
    })
  })

  it('does not add the fallback when any rule matches', () => {
    const { config } = compile(
      [
        { label: 'core', title: ['/feat/'] },
        { label: 'miss', title: ['/fix/'] },
      ],
      'needs-triage',
    )
    expect(matchLabels({ config, pullRequest })).toEqual({
      labels: ['core'],
      matches: [{ label: 'core', matcher: 'title' }],
    })
  })

  it('returns no labels or diagnostics for empty rules without a fallback', () => {
    const { config } = compile([])
    expect(matchLabels({ config, pullRequest })).toEqual({
      labels: [],
      matches: [],
    })
  })

  it('keeps matcher-free ordinary rules as no-ops', () => {
    const { config } = compile([
      { labels: ['empty'] },
      { label: 'explicit', fallback: false },
    ])
    expect(matchLabels({ config, pullRequest })).toEqual({
      labels: [],
      matches: [],
    })
  })

  it.each([0, 1, 2])(
    'defers fallback at index %i until ordinary rules have no matches',
    (position) => {
      const rules: unknown[] = [
        { label: 'miss', title: ['/fix/'], 'stop-on-match': true },
        { label: 'core', title: ['/feat/'] },
      ]
      rules.splice(position, 0, { labels: ['needs-triage'], fallback: true })
      const { config } = compile(rules)
      expect(matchLabels({ config, pullRequest })).toEqual({
        labels: ['core'],
        matches: [{ label: 'core', matcher: 'title' }],
      })
    },
  )

  it('adds all fallback labels, combining scalar shorthand and deduplicating submission', () => {
    const { config } = compile([
      {
        labels: ['needs-triage', 'uncategorized', 'needs-triage'],
        label: 'uncategorized',
        fallback: true,
      },
      { labels: ['miss'], title: ['/fix/'], 'stop-on-match': true },
    ])
    expect(matchLabels({ config, pullRequest })).toEqual({
      labels: ['needs-triage', 'uncategorized'],
      matches: [
        { label: 'needs-triage', matcher: 'fallback' },
        { label: 'uncategorized', matcher: 'fallback' },
        { label: 'needs-triage', matcher: 'fallback' },
        { label: 'uncategorized', matcher: 'fallback' },
      ],
    })
  })

  it('uses the fallback when invalid regexes leave no valid rules', () => {
    const { config, warning } = compile(
      [{ label: 'broken', title: ['/[/'], 'stop-on-match': true }],
      'needs-triage',
    )
    expect(warning).toHaveBeenCalledOnce()
    expect(matchLabels({ config, pullRequest }).labels).toEqual([
      'needs-triage',
    ])
  })

  it('uses files, branch, title, body order and preserves label order', () => {
    const { config } = compile([
      {
        label: 'first',
        files: ['src/**'],
        branch: ['/feature/'],
        title: ['/feat/'],
        body: ['/details/'],
      },
      { label: 'second', title: ['/feat/'] },
    ])
    const result = matchLabels({
      config,
      pullRequest: {
        files: ['src/index.ts'],
        branch: 'feature/core',
        title: 'feat: extract core',
        body: 'details',
      },
    })
    expect(result.labels).toEqual(['first', 'second'])
    expect(result.matches).toEqual([
      { label: 'first', matcher: 'files' },
      { label: 'second', matcher: 'title' },
    ])
  })

  it('deduplicates labels while retaining match diagnostics', () => {
    const { config } = compile([
      { label: 'core', branch: ['/feature/'] },
      { label: 'core', title: ['/feat/'] },
    ])
    const result = matchLabels({
      config,
      pullRequest: {
        files: [],
        branch: 'feature/core',
        title: 'feat: core',
        body: null,
      },
    })
    expect(result.labels).toEqual(['core'])
    expect(result.matches).toHaveLength(2)
  })

  it('honors gitignore negation and does not test a null body', () => {
    const { config } = compile([
      { label: 'files', files: ['*.ts', '!skip.ts'] },
      { label: 'body', body: ['/null/'] },
    ])
    expect(
      matchLabels({
        config,
        pullRequest: {
          files: ['skip.ts'],
          branch: 'main',
          title: 'chore: skip',
          body: null,
        },
      }).labels,
    ).toEqual([])
  })

  it('treats plain matcher strings literally', () => {
    const { config } = compile([{ label: 'literal', title: ['feat(core)'] }])

    expect(
      matchLabels({
        config,
        pullRequest: {
          files: [],
          branch: 'main',
          title: 'feat(core): extract autolabeler',
          body: null,
        },
      }).labels,
    ).toEqual(['literal'])
    expect(
      matchLabels({
        config,
        pullRequest: {
          files: [],
          branch: 'main',
          title: 'featcore: extract autolabeler',
          body: null,
        },
      }).labels,
    ).toEqual([])
  })

  it('is stable when a compiled global regex is evaluated repeatedly', () => {
    const { config } = compile([{ label: 'repeatable', title: ['feature'] }])
    const pullRequest = {
      files: [],
      branch: 'main',
      title: 'feature: extract autolabeler',
      body: null,
    }

    expect(matchLabels({ config, pullRequest }).labels).toEqual(['repeatable'])
    expect(matchLabels({ config, pullRequest }).labels).toEqual(['repeatable'])
  })

  it('short-circuits file matching without compiling path matchers when files or patterns are empty', () => {
    const { config } = compile([
      { label: 'docs', files: ['docs/**'] },
      { label: 'title-only', title: ['/feat/'] },
    ])
    vi.mocked(createPathMatcher).mockClear()

    expect(
      matchLabels({
        config,
        pullRequest: {
          files: [],
          branch: 'main',
          title: 'feat: no files',
          body: null,
        },
      }).labels,
    ).toEqual(['title-only'])
    expect(createPathMatcher).not.toHaveBeenCalled()
  })

  it('caches compiled path matchers per rule across repeated evaluations of a parsed config', () => {
    const { config } = compile([
      { label: 'docs', files: ['docs/**', '*.md'] },
      { label: 'src', files: ['src/**/*.ts'] },
    ])
    vi.mocked(createPathMatcher).mockClear()

    expect(
      matchLabels({
        config,
        pullRequest: {
          files: ['README.md'],
          branch: 'main',
          title: 'docs: update readme',
          body: null,
        },
      }).labels,
    ).toEqual(['docs'])
    expect(createPathMatcher).toHaveBeenCalledTimes(2)

    expect(
      matchLabels({
        config,
        pullRequest: {
          files: ['src/index.ts'],
          branch: 'main',
          title: 'feat: update index',
          body: null,
        },
      }).labels,
    ).toEqual(['src'])
    expect(
      matchLabels({
        config,
        pullRequest: {
          files: ['docs/guide.md', 'src/util.ts'],
          branch: 'main',
          title: 'feat: both',
          body: null,
        },
      }).labels,
    ).toEqual(['docs', 'src'])
    expect(createPathMatcher).toHaveBeenCalledTimes(2)
  })

  it('supports and caches path matchers for manually constructed ParsedConfig objects', () => {
    const manualConfig: ParsedConfig = {
      'sync-labels': false,
      autolabeler: [
        {
          labels: ['manual-docs'],
          fallback: false,
          'stop-on-match': false,
          files: ['docs/**'],
          branch: [],
          title: [],
          body: [],
        },
      ],
    }
    vi.mocked(createPathMatcher).mockClear()

    expect(
      matchLabels({
        config: manualConfig,
        pullRequest: {
          files: ['docs/a.md'],
          branch: 'main',
          title: 'a',
          body: null,
        },
      }).labels,
    ).toEqual(['manual-docs'])
    expect(
      matchLabels({
        config: manualConfig,
        pullRequest: {
          files: ['src/a.ts'],
          branch: 'main',
          title: 'b',
          body: null,
        },
      }).labels,
    ).toEqual([])
    expect(createPathMatcher).toHaveBeenCalledTimes(1)
  })

  it('invalidates the cached path matcher when rule.files is mutated in place', () => {
    const { config } = compile([{ label: 'docs', files: ['docs/**'] }])
    vi.mocked(createPathMatcher).mockClear()

    expect(
      matchLabels({
        config,
        pullRequest: {
          files: ['README.md'],
          branch: 'main',
          title: 'a',
          body: null,
        },
      }).labels,
    ).toEqual([])
    expect(createPathMatcher).toHaveBeenCalledTimes(1)

    config.autolabeler[0]?.files.push('*.md')
    expect(
      matchLabels({
        config,
        pullRequest: {
          files: ['README.md'],
          branch: 'main',
          title: 'b',
          body: null,
        },
      }).labels,
    ).toEqual(['docs'])
    expect(createPathMatcher).toHaveBeenCalledTimes(2)

    config.autolabeler[0]!.files[1] = '*.txt'
    expect(
      matchLabels({
        config,
        pullRequest: {
          files: ['README.md'],
          branch: 'main',
          title: 'c',
          body: null,
        },
      }).labels,
    ).toEqual([])
    expect(createPathMatcher).toHaveBeenCalledTimes(3)
  })
})
