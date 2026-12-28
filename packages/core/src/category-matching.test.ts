import { describe, expect, it } from 'vite-plus/test'
import {
  evaluateCategories,
  parseConventionalTitle,
} from './category-matching.ts'
import type { ParsedCategory } from './types.ts'

const modes = ['any', 'all', 'only', 'exactly'] as const

describe('path-based release categories', () => {
  it.each<{
    name: string
    files: string[] | undefined
    matched: readonly (typeof modes)[number][]
  }>([
    {
      name: 'one required area',
      files: ['src/index.ts'],
      matched: ['any', 'only'],
    },
    {
      name: 'every required area',
      files: ['src/index.ts', 'docs/guide.md'],
      matched: [...modes],
    },
    {
      name: 'required areas and unrelated files',
      files: ['src/index.ts', 'docs/guide.md', 'LICENSE'],
      matched: ['any', 'all'],
    },
    { name: 'unrelated files', files: ['LICENSE'], matched: [] },
    { name: 'an empty file list', files: [], matched: [] },
    { name: 'an absent file list', files: undefined, matched: [] },
  ])('selects the correct modes for $name', ({ files, matched }) => {
    for (const mode of modes) {
      const category: ParsedCategory = {
        type: 'changelog',
        title: 'Source and docs',
        exclusive: false,
        'collapse-after': -1,
        'semver-increment': 'minor',
        when: [
          {
            labels: [],
            'labels-mode': 'any',
            'exclude-labels': [],
            'exclude-labels-mode': 'any',
            paths: ['src/**', 'docs/**'],
            'paths-mode': mode,
          },
        ],
      }
      const result = evaluateCategories({ changedFiles: files }, [category])
      const selected = matched.includes(mode)
      expect(result.changelogCategories, mode).toEqual(
        selected ? [category] : [],
      )
      expect(result.versionIncrement, mode).toBe(selected ? 'minor' : undefined)
    }
  })

  it('treats duplicate paths and duplicate file records as the same matching evidence', () => {
    const category: ParsedCategory = {
      type: 'pre-include',
      when: [
        {
          labels: [],
          'labels-mode': 'any',
          'exclude-labels': [],
          'exclude-labels-mode': 'any',
          paths: ['src/**', 'src/**'],
          'paths-mode': 'exactly',
        },
      ],
    }
    expect(
      evaluateCategories({ changedFiles: ['src/a.ts', 'src/a.ts'] }, [category])
        .included,
    ).toBe(true)
    expect(
      evaluateCategories({ changedFiles: ['src/a.ts', 'LICENSE'] }, [category])
        .included,
    ).toBe(false)
  })

  it.each([undefined, ''])(
    'does not interpret an absent title as a conventional change: %s',
    (title) => {
      expect(parseConventionalTitle(title)).toBeUndefined()
    },
  )
})

describe('excluded labels in category conditions', () => {
  const makeCondition = (
    overrides: Partial<ParsedCategory['when'][number]> = {},
  ): ParsedCategory['when'][number] => ({
    labels: [],
    'labels-mode': 'any',
    'exclude-labels': [],
    'exclude-labels-mode': 'any',
    paths: [],
    'paths-mode': 'any',
    ...overrides,
  })

  it('keeps dependencies at the bottom while excluding them from earlier categories', () => {
    const categories: ParsedCategory[] = [
      {
        type: 'changelog',
        title: 'Major changes',
        exclusive: false,
        'collapse-after': -1,
        'semver-increment': 'major',
        when: [
          makeCondition({
            labels: ['major'],
            'exclude-labels': ['dependencies'],
          }),
        ],
      },
      {
        type: 'changelog',
        title: 'Minor changes',
        exclusive: false,
        'collapse-after': -1,
        'semver-increment': 'minor',
        when: [
          makeCondition({
            labels: ['minor'],
            'exclude-labels': ['dependencies'],
          }),
        ],
      },
      {
        type: 'changelog',
        title: 'Dependencies',
        exclusive: false,
        'collapse-after': 0,
        'semver-increment': 'patch',
        when: [makeCondition({ labels: ['dependencies'] })],
      },
    ]

    const depPr = evaluateCategories(
      { labels: ['minor', 'dependencies'] },
      categories,
    )
    expect(depPr.changelogCategories.map((c) => c.title)).toEqual([
      'Dependencies',
    ])
    expect(depPr.versionIncrement).toBe('patch')
    expect(depPr.matchedLabels).toEqual(['dependencies'])

    const featurePr = evaluateCategories({ labels: ['minor'] }, categories)
    expect(featurePr.changelogCategories.map((c) => c.title)).toEqual([
      'Minor changes',
    ])
    expect(featurePr.versionIncrement).toBe('minor')
    expect(featurePr.matchedLabels).toEqual(['minor'])
  })

  it.each<{
    mode: 'any' | 'all'
    actual: string[]
    matched: boolean
  }>([
    { mode: 'any', actual: ['minor'], matched: true },
    { mode: 'any', actual: ['minor', 'dependencies'], matched: false },
    { mode: 'any', actual: ['minor', 'bot'], matched: false },
    { mode: 'any', actual: ['minor', 'dependencies', 'bot'], matched: false },
    { mode: 'all', actual: ['minor'], matched: true },
    { mode: 'all', actual: ['minor', 'dependencies'], matched: true },
    { mode: 'all', actual: ['minor', 'bot'], matched: true },
    { mode: 'all', actual: ['minor', 'dependencies', 'bot'], matched: false },
    {
      mode: 'all',
      actual: ['minor', 'dependencies', 'bot', 'extra'],
      matched: false,
    },
  ])(
    'evaluates exclude-labels-mode $mode for labels $actual -> matched=$matched',
    ({ mode, actual, matched }) => {
      const category: ParsedCategory = {
        type: 'changelog',
        title: 'Minor',
        exclusive: false,
        'collapse-after': -1,
        'semver-increment': 'minor',
        when: [
          makeCondition({
            labels: ['minor'],
            'exclude-labels': ['dependencies', 'bot', 'dependencies'],
            'exclude-labels-mode': mode,
          }),
        ],
      }

      const result = evaluateCategories({ labels: actual }, [category])
      expect(result.changelogCategories).toEqual(matched ? [category] : [])
      // Excluded labels are never included in matchedLabels even when a subset is present.
      expect(result.matchedLabels).toEqual(matched ? ['minor'] : [])
    },
  )

  it('supports exclude-only conditions for catch-all categories without reporting excluded labels', () => {
    const categories: ParsedCategory[] = [
      {
        type: 'changelog',
        title: 'Non-dependency changes',
        exclusive: false,
        'collapse-after': -1,
        'semver-increment': 'patch',
        when: [makeCondition({ 'exclude-labels': ['dependencies'] })],
      },
      {
        type: 'changelog',
        title: 'Dependencies',
        exclusive: false,
        'collapse-after': -1,
        'semver-increment': 'patch',
        when: [makeCondition({ labels: ['dependencies'] })],
      },
    ]

    expect(evaluateCategories({ labels: undefined }, categories)).toMatchObject(
      {
        changelogCategories: [categories[0]],
        matchedLabels: [],
      },
    )
    expect(
      evaluateCategories({ labels: ['feature'] }, categories),
    ).toMatchObject({
      changelogCategories: [categories[0]],
      matchedLabels: [],
    })
    expect(
      evaluateCategories({ labels: ['dependencies'] }, categories),
    ).toMatchObject({
      changelogCategories: [categories[1]],
      matchedLabels: ['dependencies'],
    })
  })

  it('excludes changes when the same label appears in both labels and exclude-labels', () => {
    const category: ParsedCategory = {
      type: 'changelog',
      title: 'Bugs',
      exclusive: false,
      'collapse-after': -1,
      'semver-increment': 'patch',
      when: [
        makeCondition({
          labels: ['bug', 'regression'],
          'exclude-labels': ['bug'],
        }),
      ],
    }

    expect(
      evaluateCategories({ labels: ['bug'] }, [category]).changelogCategories,
    ).toEqual([])
    expect(
      evaluateCategories({ labels: ['bug', 'regression'] }, [category])
        .changelogCategories,
    ).toEqual([])
    expect(
      evaluateCategories({ labels: ['regression'] }, [category]),
    ).toMatchObject({
      changelogCategories: [category],
      matchedLabels: ['regression'],
    })
  })

  it('combines exclude-labels with conventional, paths, pre-include, pre-exclude, and version-resolver', () => {
    const categories: ParsedCategory[] = [
      {
        type: 'pre-include',
        when: [makeCondition({ 'exclude-labels': ['internal'] })],
      },
      {
        type: 'pre-exclude',
        when: [
          makeCondition({
            labels: ['bot'],
            'exclude-labels': ['release-note'],
          }),
        ],
      },
      {
        type: 'changelog',
        title: 'App features',
        exclusive: false,
        'collapse-after': -1,
        'semver-increment': 'minor',
        when: [
          makeCondition({
            conventional: { types: ['feat'], scopes: [], breaking: undefined },
            paths: ['src/**'],
            'exclude-labels': ['dependencies'],
          }),
        ],
      },
      {
        type: 'version-resolver',
        exclusive: false,
        'semver-increment': 'major',
        when: [
          makeCondition({
            labels: ['breaking'],
            'exclude-labels': ['experimental'],
          }),
        ],
      },
    ]

    expect(
      evaluateCategories(
        { title: 'feat: hidden', labels: ['internal'] },
        categories,
      ).included,
    ).toBe(false)

    expect(
      evaluateCategories({ title: 'feat: bot', labels: ['bot'] }, categories)
        .excluded,
    ).toBe(true)

    const botWithReleaseNote = evaluateCategories(
      {
        title: 'feat: important bot change',
        labels: ['bot', 'release-note', 'breaking', 'experimental'],
        changedFiles: ['src/index.ts'],
      },
      categories,
    )
    expect(botWithReleaseNote.included).toBe(true)
    expect(botWithReleaseNote.changelogCategories.map((c) => c.title)).toEqual([
      'App features',
    ])
    expect(botWithReleaseNote.versionResolverCategories).toEqual([])
    expect(botWithReleaseNote.versionIncrement).toBe('minor')
    expect(botWithReleaseNote.matchedLabels).toEqual([])

    const breakingNonExperimental = evaluateCategories(
      {
        title: 'feat: dep update',
        labels: ['dependencies', 'breaking'],
        changedFiles: ['src/index.ts'],
      },
      categories,
    )
    expect(breakingNonExperimental.changelogCategories).toEqual([])
    expect(breakingNonExperimental.versionIncrement).toBe('major')
    expect(breakingNonExperimental.matchedLabels).toEqual(['breaking'])
  })
})

describe('pattern-based label categories', () => {
  it.each<{
    name: string
    labels: string[] | undefined
    matched: readonly (typeof modes)[number][]
    expectedMatchedLabels: Partial<Record<(typeof modes)[number], string[]>>
  }>([
    {
      name: 'one matching wildcard pattern',
      labels: ['ui/button'],
      matched: ['any', 'only'],
      expectedMatchedLabels: { any: ['ui/button'], only: ['ui/button'] },
    },
    {
      name: 'multiple labels matching one pattern plus the second pattern',
      labels: ['ui/button', 'ui/modal', 'Area/Core'],
      matched: [...modes],
      expectedMatchedLabels: {
        any: ['Area/Core', 'ui/button', 'ui/modal'],
        all: ['Area/Core', 'ui/button', 'ui/modal'],
        only: ['Area/Core', 'ui/button', 'ui/modal'],
        exactly: ['Area/Core', 'ui/button', 'ui/modal'],
      },
    },
    {
      name: 'all patterns matched plus an unrelated label',
      labels: ['ui/button', 'area/docs', 'unrelated'],
      matched: ['any', 'all'],
      expectedMatchedLabels: {
        any: ['area/docs', 'ui/button'],
        all: ['area/docs', 'ui/button'],
      },
    },
    {
      name: 'only unrelated labels',
      labels: ['unrelated'],
      matched: [],
      expectedMatchedLabels: {},
    },
    {
      name: 'an empty label list',
      labels: [],
      matched: [],
      expectedMatchedLabels: {},
    },
    {
      name: 'an absent label list',
      labels: undefined,
      matched: [],
      expectedMatchedLabels: {},
    },
  ])(
    'selects the correct modes and actual matchedLabels for $name',
    ({ labels, matched, expectedMatchedLabels }) => {
      for (const mode of modes) {
        const category: ParsedCategory = {
          type: 'changelog',
          title: 'UI and Area',
          exclusive: false,
          'collapse-after': -1,
          'semver-increment': 'minor',
          when: [
            {
              labels: ['ui/*', '/^area\\//i'],
              'labels-mode': mode,
              'exclude-labels': [],
              'exclude-labels-mode': 'any',
              paths: [],
              'paths-mode': 'any',
            },
          ],
        }
        const result = evaluateCategories({ labels }, [category])
        const selected = matched.includes(mode)
        expect(result.changelogCategories, mode).toEqual(
          selected ? [category] : [],
        )
        expect(result.versionIncrement, mode).toBe(
          selected ? 'minor' : undefined,
        )
        expect(result.matchedLabels, mode).toEqual(
          expectedMatchedLabels[mode] ?? [],
        )
      }
    },
  )

  it('matches literal labels with regex/glob metacharacters without unintended pattern expansion', () => {
    const category: ParsedCategory = {
      type: 'changelog',
      title: 'Literal labels',
      exclusive: false,
      'collapse-after': -1,
      'semver-increment': 'patch',
      when: [
        {
          labels: ['[bug]', 'feat(ui)', 'needs?'],
          'labels-mode': 'any',
          'exclude-labels': [],
          'exclude-labels-mode': 'any',
          paths: [],
          'paths-mode': 'any',
        },
      ],
    }

    expect(
      evaluateCategories({ labels: ['[bug]', 'other'] }, [category])
        .matchedLabels,
    ).toEqual(['[bug]'])
    expect(
      evaluateCategories({ labels: ['b', 'featui', 'need'] }, [category])
        .changelogCategories,
    ).toEqual([])
  })

  it('evaluates stateful regex flags deterministically across multiple changes', () => {
    const category: ParsedCategory = {
      type: 'changelog',
      title: 'UI',
      exclusive: false,
      'collapse-after': -1,
      'semver-increment': 'patch',
      when: [
        {
          labels: ['/^ui\\//gy'],
          'labels-mode': 'any',
          'exclude-labels': [],
          'exclude-labels-mode': 'any',
          paths: [],
          'paths-mode': 'any',
        },
      ],
    }

    for (const label of ['ui/a', 'ui/a', 'ui/b', 'ui/a']) {
      const result = evaluateCategories({ labels: [label] }, [category])
      expect(result.changelogCategories).toEqual([category])
      expect(result.matchedLabels).toEqual([label])
    }
  })

  it('never returns raw pattern strings in matchedLabels', () => {
    const category: ParsedCategory = {
      type: 'changelog',
      title: 'UI',
      exclusive: false,
      'collapse-after': -1,
      'semver-increment': 'patch',
      when: [
        {
          labels: ['ui/*', '/^pkg\\//'],
          'labels-mode': 'any',
          'exclude-labels': [],
          'exclude-labels-mode': 'any',
          paths: [],
          'paths-mode': 'any',
        },
      ],
    }

    const result = evaluateCategories(
      { labels: ['ui/button', 'pkg/core', 'chore'] },
      [category],
    )
    expect(result.matchedLabels).toEqual(['pkg/core', 'ui/button'])
    expect(result.matchedLabels).not.toContain('ui/*')
    expect(result.matchedLabels).not.toContain('/^pkg\\//')
  })

  it.each<{
    mode: 'any' | 'all'
    labels: string[]
    matched: boolean
  }>([
    { mode: 'any', labels: ['ui/button'], matched: true },
    { mode: 'any', labels: ['ui/button', 'deps/npm'], matched: false },
    { mode: 'any', labels: ['ui/button', 'Bot/Renovate'], matched: false },
    { mode: 'all', labels: ['ui/button', 'deps/npm'], matched: true },
    { mode: 'all', labels: ['ui/button', 'Bot/Renovate'], matched: true },
    {
      mode: 'all',
      labels: ['ui/button', 'deps/npm', 'Bot/Renovate'],
      matched: false,
    },
  ])(
    'supports wildcard and regex patterns in exclude-labels ($mode) for $labels',
    ({ mode, labels, matched }) => {
      const category: ParsedCategory = {
        type: 'changelog',
        title: 'UI',
        exclusive: false,
        'collapse-after': -1,
        'semver-increment': 'minor',
        when: [
          {
            labels: ['ui/*'],
            'labels-mode': 'any',
            'exclude-labels': ['deps/*', '/^bot\\//i'],
            'exclude-labels-mode': mode,
            paths: [],
            'paths-mode': 'any',
          },
        ],
      }

      const result = evaluateCategories({ labels }, [category])
      expect(result.changelogCategories).toEqual(matched ? [category] : [])
      expect(result.matchedLabels).toEqual(matched ? ['ui/button'] : [])
    },
  )
})
