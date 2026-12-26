import { describe, expect, it } from 'vite-plus/test'
import {
  evaluateCategories,
  evaluateChanges,
  filterChangesByPreCategories,
  filterPullRequestsByPreCategories,
  isIncludedByPreCategories,
  matchesCategoryCondition,
  parseConventionalTitle,
} from './category-matching.ts'
import type { Change, ParsedCategory } from './types.ts'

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

  it('evaluates paths-mode exactly when one file satisfies multiple patterns or trailing files follow', () => {
    const overlappingCategory: ParsedCategory = {
      type: 'changelog',
      title: 'TypeScript in src',
      exclusive: false,
      'collapse-after': -1,
      'semver-increment': 'minor',
      when: [
        {
          labels: [],
          'labels-mode': 'any',
          paths: ['src/**', '**/*.ts'],
          'paths-mode': 'exactly',
        },
      ],
    }
    expect(
      evaluateCategories({ changedFiles: ['src/index.ts'] }, [
        overlappingCategory,
      ]).changelogCategories,
    ).toEqual([overlappingCategory])
    expect(
      evaluateCategories(
        { changedFiles: ['src/index.ts', 'src/other.ts', 'docs/a.ts'] },
        [overlappingCategory],
      ).changelogCategories,
    ).toEqual([overlappingCategory])
    expect(
      evaluateCategories({ changedFiles: ['src/index.ts', 'docs/readme.md'] }, [
        overlappingCategory,
      ]).changelogCategories,
    ).toEqual([])
  })

  it('parses conventional titles once per PR across repeated conventional conditions', () => {
    let titleReads = 0
    let changedFilesReads = 0
    let labelsReads = 0
    const pullRequest = {
      get title() {
        titleReads += 1
        return 'feat(core)!: add caching'
      },
      get changedFiles() {
        changedFilesReads += 1
        return ['packages/core/src/a.ts', 'packages/core/src/a.ts']
      },
      get labels() {
        labelsReads += 1
        return ['ignored']
      },
    }

    const categories: ParsedCategory[] = [
      {
        type: 'pre-include',
        when: [
          {
            labels: [],
            'labels-mode': 'exactly',
            paths: ['packages/core/**'],
            'paths-mode': 'any',
            conventional: { types: ['fix'], scopes: [], breaking: undefined },
          },
          {
            labels: [],
            'labels-mode': 'only',
            paths: ['packages/core/**'],
            'paths-mode': 'only',
            conventional: {
              types: ['feat'],
              scopes: ['core'],
              breaking: undefined,
            },
          },
        ],
      },
      {
        type: 'changelog',
        title: 'Features',
        exclusive: false,
        'collapse-after': -1,
        'semver-increment': 'minor',
        when: [
          {
            labels: [],
            'labels-mode': 'all',
            paths: [],
            'paths-mode': 'any',
            conventional: {
              types: ['feat'],
              scopes: ['core'],
              breaking: true,
            },
          },
        ],
      },
      {
        type: 'version-resolver',
        exclusive: false,
        'semver-increment': 'major',
        when: [
          {
            labels: [],
            'labels-mode': 'any',
            paths: [],
            'paths-mode': 'any',
            conventional: { types: [], scopes: [], breaking: true },
          },
        ],
      },
    ]

    const result = evaluateCategories(pullRequest, categories)
    expect(result.included).toBe(true)
    expect(result.changelogCategories.map((cat) => cat.title)).toEqual([
      'Features',
    ])
    expect(result.versionIncrement).toBe('major')
    expect(titleReads).toBe(1)
    expect(changedFilesReads).toBe(1)
    expect(labelsReads).toBe(0)
  })

  it('short-circuits empty label expectations without reading actual labels', () => {
    for (const mode of modes) {
      let labelsReads = 0
      const matched = matchesCategoryCondition(
        {
          labels: [],
          'labels-mode': mode,
          paths: [],
          'paths-mode': 'any',
        },
        {
          get labels() {
            labelsReads += 1
            return ['feature']
          },
        },
      )
      expect(matched, mode).toBe(true)
      expect(labelsReads, mode).toBe(0)
    }
  })

  it('partitions categories once for evaluateChanges and pre-category filters', () => {
    const categories: ParsedCategory[] = [
      {
        type: 'pre-include',
        when: [
          {
            labels: ['release'],
            'labels-mode': 'any',
            paths: [],
            'paths-mode': 'any',
          },
        ],
      },
      {
        type: 'pre-exclude',
        when: [
          {
            labels: ['skip'],
            'labels-mode': 'any',
            paths: [],
            'paths-mode': 'any',
          },
        ],
      },
      {
        type: 'changelog',
        title: 'Features',
        exclusive: false,
        'collapse-after': -1,
        'semver-increment': 'minor',
        when: [
          {
            labels: [],
            'labels-mode': 'any',
            paths: [],
            'paths-mode': 'any',
            conventional: { types: ['feat'], scopes: [], breaking: undefined },
          },
        ],
      },
    ]
    const changes: Change[] = [
      {
        type: 'pull-request',
        pullRequest: {
          number: 1,
          title: 'feat: one',
          labels: ['release'],
        },
      },
      {
        type: 'pull-request',
        pullRequest: {
          number: 2,
          title: 'feat: skipped',
          labels: ['release', 'skip'],
        },
      },
      {
        type: 'pull-request',
        pullRequest: {
          number: 3,
          title: 'feat: missing include',
          labels: ['other'],
        },
      },
    ]

    const evaluated = evaluateChanges(changes, categories)
    expect(evaluated.get(changes[0])?.included).toBe(true)
    expect(evaluated.get(changes[0])?.changelogCategories).toHaveLength(1)
    expect(evaluated.get(changes[1])?.included).toBe(false)
    expect(evaluated.get(changes[2])?.included).toBe(false)

    expect(filterChangesByPreCategories(changes, categories)).toEqual([
      changes[0],
    ])
    expect(
      filterPullRequestsByPreCategories(
        changes.map((c) => (c.type === 'pull-request' ? c.pullRequest : {})),
        categories,
      ),
    ).toHaveLength(1)
    expect(isIncludedByPreCategories({ labels: ['anything'] }, [])).toBe(true)
  })

  it.each([undefined, ''])(
    'does not interpret an absent title as a conventional change: %s',
    (title) => {
      expect(parseConventionalTitle(title)).toBeUndefined()
    },
  )
})
