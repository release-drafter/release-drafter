import { describe, expect, it } from 'vite-plus/test'
import { configSchema } from './config/index.ts'
import {
  createLabelMatcher,
  validateConfigLabelPatterns,
} from './label-matcher.ts'

describe('createLabelMatcher', () => {
  it.each([
    {
      pattern: 'ui/*',
      matches: ['ui/', 'ui/bug', 'ui/new-feature', 'ui/deep/path'],
      rejects: ['ui', 'api/ui/bug', 'UI/bug'],
    },
    {
      pattern: '*:bug',
      matches: [':bug', 'ui:bug', 'area:core:bug'],
      rejects: ['bug', 'ui:bug-fix'],
    },
    {
      pattern: 'pkg-*-core',
      matches: ['pkg--core', 'pkg-ui-core', 'pkg-a-b-core'],
      rejects: ['pkg-core', 'pkg-ui-core2', 'my-pkg-ui-core'],
    },
    {
      pattern: 'ui/**',
      matches: ['ui/', 'ui/button', 'ui/a/b'],
      rejects: ['api/button'],
    },
    {
      pattern: '*',
      matches: ['bug', 'ui/button', ''],
      rejects: [],
    },
    {
      pattern: '/*',
      matches: ['/', '/ui', '/area/core'],
      rejects: ['ui/'],
    },
    {
      pattern: '/foo/*',
      matches: ['/foo/', '/foo/bar'],
      rejects: ['foo/bar', '/bar/foo'],
    },
  ])('matches wildcard pattern $pattern', ({ pattern, matches, rejects }) => {
    const matcher = createLabelMatcher(pattern)
    for (const label of matches) {
      expect(matcher(label), `${pattern} should match ${label}`).toBe(true)
    }
    for (const label of rejects) {
      expect(matcher(label), `${pattern} should reject ${label}`).toBe(false)
    }
  })

  it('escapes regex metacharacters in wildcard patterns', () => {
    const bracket = createLabelMatcher('[bug]*')
    expect(bracket('[bug]')).toBe(true)
    expect(bracket('[bug] crash')).toBe(true)
    expect(bracket('b')).toBe(false)

    const parens = createLabelMatcher('feat(ui)-*')
    expect(parens('feat(ui)-button')).toBe(true)
    expect(parens('featui-button')).toBe(false)

    const version = createLabelMatcher('v1.0+*')
    expect(version('v1.0+rc1')).toBe(true)
    expect(version('v1X000')).toBe(false)

    const question = createLabelMatcher('needs?*')
    expect(question('needs? triage')).toBe(true)
    expect(question('need triage')).toBe(false)
  })

  it('keeps non-wildcard, non-regex labels completely literal', () => {
    for (const literal of [
      '[bug]',
      'feat(ui)',
      'needs?',
      'v1.0+',
      'c++',
      'a.b',
      '$special',
      '//',
      '/foo/bar',
    ]) {
      const matcher = createLabelMatcher(literal)
      expect(matcher(literal), `exact match ${literal}`).toBe(true)
      expect(matcher(`${literal}x`), `prefix reject ${literal}`).toBe(false)
      expect(matcher(`x${literal}`), `suffix reject ${literal}`).toBe(false)
    }
  })

  it('matches regex literals including flags', () => {
    const caseSensitive = createLabelMatcher('/^ui\\//')
    expect(caseSensitive('ui/bug')).toBe(true)
    expect(caseSensitive('UI/bug')).toBe(false)
    expect(caseSensitive('api/ui/bug')).toBe(false)

    const caseInsensitive = createLabelMatcher('/^area\\/(ui|api)$/i')
    expect(caseInsensitive('area/ui')).toBe(true)
    expect(caseInsensitive('Area/API')).toBe(true)
    expect(caseInsensitive('area/docs')).toBe(false)
  })

  it.each(['/^ui\\//g', '/^ui\\//y', '/^ui\\//giy'])(
    'strips stateful flags from %s so repeated matching is deterministic',
    (pattern) => {
      const matcher = createLabelMatcher(pattern)
      expect(matcher('ui/bug')).toBe(true)
      expect(matcher('ui/bug')).toBe(true)
      expect(matcher('ui/feat')).toBe(true)
      expect(matcher('api/bug')).toBe(false)
      expect(matcher('ui/bug')).toBe(true)
    },
  )

  it.each(['/[unclosed/', '/*/'])(
    'throws a clear error for invalid regex literal %s',
    (pattern) => {
      expect(() => createLabelMatcher(pattern)).toThrow(
        `Invalid label regular expression "${pattern}"`,
      )
    },
  )
})

describe('validateConfigLabelPatterns', () => {
  it('returns no errors for valid exact, wildcard, and regex label patterns', () => {
    const config = configSchema.assert({
      categories: [
        {
          title: 'UI',
          when: [
            { label: 'ui/*' },
            { labels: ['/^area\\//i', '[bug]', 'feat(ui)'] },
          ],
        },
        {
          title: 'Single when',
          when: { label: 'pkg-*-core' },
        },
      ],
      'exclude-labels': ['skip/*'],
      'include-labels': ['/^release:/'],
      'version-resolver': {
        major: { labels: ['breaking/*'] },
      },
    })
    expect(validateConfigLabelPatterns(config)).toEqual([])
  })

  it('reports field paths for invalid regex patterns across all label config locations', () => {
    const config = configSchema.assert({
      categories: [
        {
          title: 'Array when',
          label: '/[cat-label/',
          labels: ['valid', '/[cat-labels/'],
          when: [
            {
              label: '/[when-label/',
              labels: ['ui/*', '/[when-labels/'],
              'exclude-label': '/[when-exclude-label/',
              'exclude-labels': ['deps/*', '/[when-exclude-labels/'],
            },
          ],
        },
        {
          title: 'Single when',
          when: {
            label: '/[single-label/',
            labels: ['/[single-labels/'],
            'exclude-label': '/[single-exclude-label/',
            'exclude-labels': ['/[single-exclude-labels/'],
          },
        },
      ],
      'exclude-labels': ['/[exclude/'],
      'include-labels': ['/[include/'],
      'version-resolver': {
        major: { labels: ['/[major/'] },
        minor: { labels: ['/[minor/'] },
        patch: { labels: ['/[patch/'] },
      },
    })

    const errors = validateConfigLabelPatterns(config)
    expect(errors).toEqual([
      expect.stringContaining(
        'categories[0].label: Invalid label regular expression "/[cat-label/"',
      ),
      expect.stringContaining(
        'categories[0].labels[1]: Invalid label regular expression "/[cat-labels/"',
      ),
      expect.stringContaining(
        'categories[0].when[0].label: Invalid label regular expression "/[when-label/"',
      ),
      expect.stringContaining(
        'categories[0].when[0].labels[1]: Invalid label regular expression "/[when-labels/"',
      ),
      expect.stringContaining(
        'categories[0].when[0].exclude-label: Invalid label regular expression "/[when-exclude-label/"',
      ),
      expect.stringContaining(
        'categories[0].when[0].exclude-labels[1]: Invalid label regular expression "/[when-exclude-labels/"',
      ),
      expect.stringContaining(
        'categories[1].when.label: Invalid label regular expression "/[single-label/"',
      ),
      expect.stringContaining(
        'categories[1].when.labels[0]: Invalid label regular expression "/[single-labels/"',
      ),
      expect.stringContaining(
        'categories[1].when.exclude-label: Invalid label regular expression "/[single-exclude-label/"',
      ),
      expect.stringContaining(
        'categories[1].when.exclude-labels[0]: Invalid label regular expression "/[single-exclude-labels/"',
      ),
      expect.stringContaining(
        'exclude-labels[0]: Invalid label regular expression "/[exclude/"',
      ),
      expect.stringContaining(
        'include-labels[0]: Invalid label regular expression "/[include/"',
      ),
      expect.stringContaining(
        'version-resolver.major.labels[0]: Invalid label regular expression "/[major/"',
      ),
      expect.stringContaining(
        'version-resolver.minor.labels[0]: Invalid label regular expression "/[minor/"',
      ),
      expect.stringContaining(
        'version-resolver.patch.labels[0]: Invalid label regular expression "/[patch/"',
      ),
    ])
  })
})
