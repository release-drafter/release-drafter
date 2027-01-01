import { type } from 'arktype'
import { describe, expect, it } from 'vite-plus/test'
import {
  applyConfigDefaults,
  changeConditionSchema,
  commonConfigSchema,
  configFileSchema,
  configSchema,
  configSchemaDefaults,
} from './index.ts'

describe('core config schemas', () => {
  it('rejects arrays and functions where all-optional objects are expected', () => {
    expect(configSchema([])).toBeInstanceOf(type.errors)
    expect(configSchema(() => {})).toBeInstanceOf(type.errors)
    expect(commonConfigSchema([])).toBeInstanceOf(type.errors)
    expect(configFileSchema([])).toBeInstanceOf(type.errors)
    expect(changeConditionSchema([])).toBeInstanceOf(type.errors)
    expect(
      configSchema({
        categories: [{ title: 'Features', when: { conventional: ['feat'] } }],
      }),
    ).toBeInstanceOf(type.errors)
    expect(
      configSchema({
        categories: [{ title: 'Features', when: [['bug']] }],
      }),
    ).toBeInstanceOf(type.errors)
    expect(configSchema({ categories: [[]] })).toBeInstanceOf(type.errors)
    expect(configSchema({ 'version-resolver': ['major'] })).toBeInstanceOf(
      type.errors,
    )
  })

  it.each([true, false])(
    'accepts native boolean %s for prerelease, include-pre-releases, and latest',
    (input) => {
      const parsed = configSchema.assert({
        prerelease: input,
        'include-pre-releases': input,
        latest: input,
      })
      expect(parsed.prerelease).toBe(input)
      expect(parsed['include-pre-releases']).toBe(input)
      expect(parsed.latest).toBe(input)
    },
  )

  it('accepts latest: "legacy" and rejects string booleans in config files', () => {
    expect(configSchema.assert({ latest: 'legacy' }).latest).toBe('legacy')
    expect(configSchema({ prerelease: 'true' })).toBeInstanceOf(type.errors)
    expect(configSchema({ 'include-pre-releases': 'false' })).toBeInstanceOf(
      type.errors,
    )
    expect(configSchema({ latest: 'true' })).toBeInstanceOf(type.errors)
    expect(configSchema({ latest: 'maybe' })).toBeInstanceOf(type.errors)
  })

  it('applies fresh defaults for categories, conditions, and version-resolver', () => {
    const first = applyConfigDefaults(
      configSchema.assert({
        categories: [
          {
            title: 'Features',
            when: { conventional: { type: 'feat' } },
          },
          {
            title: 'Other',
            when: [{ conventional: true }],
          },
        ],
        'version-resolver': { major: { labels: ['breaking'] } },
      }),
    )
    const second = applyConfigDefaults(configSchema.assert({}))

    expect(first.categories[0]).toMatchObject({
      type: 'changelog',
      exclusive: false,
      'collapse-after': -1,
      'semver-increment': 'patch',
      labels: [],
      when: [
        {
          conventional: { type: 'feat', types: [], scopes: [] },
          labels: [],
          'labels-mode': 'any',
          'exclude-labels': [],
          'exclude-labels-mode': 'any',
          paths: [],
          'paths-mode': 'any',
        },
      ],
    })
    expect(first.categories[1]?.when[0]?.conventional).toBe(true)
    expect(first['version-resolver']).toEqual({
      major: { labels: ['breaking'] },
      minor: { labels: [] },
      patch: { labels: [] },
      default: 'patch',
    })

    first['exclude-labels'].push('mutated')
    expect(second['exclude-labels']).toEqual([])
    expect(configSchemaDefaults['exclude-labels']).toEqual([])
    expect(second['change-authors-exclude-merge-commits']).toBe(false)
  })

  it('validates change-authors-exclude-merge-commits as a boolean', () => {
    expect(
      configSchema.assert({ 'change-authors-exclude-merge-commits': true })[
        'change-authors-exclude-merge-commits'
      ],
    ).toBe(true)
    expect(
      configSchema.assert({ 'change-authors-exclude-merge-commits': false })[
        'change-authors-exclude-merge-commits'
      ],
    ).toBe(false)
    expect(
      configSchema({ 'change-authors-exclude-merge-commits': 'true' }),
    ).toBeInstanceOf(type.errors)
  })

  it('validates exclude-label, exclude-labels, and exclude-labels-mode in when conditions', () => {
    const parsed = applyConfigDefaults(
      configSchema.assert({
        categories: [
          {
            title: 'Minor',
            when: {
              label: 'minor',
              'exclude-label': 'dependencies',
              'exclude-labels': ['bot'],
              'exclude-labels-mode': 'all',
            },
          },
        ],
      }),
    )

    expect(parsed.categories[0]?.when[0]).toMatchObject({
      label: 'minor',
      'exclude-label': 'dependencies',
      'exclude-labels': ['bot'],
      'exclude-labels-mode': 'all',
    })

    expect(changeConditionSchema({ 'exclude-label': '' })).toBeInstanceOf(
      type.errors,
    )
    expect(changeConditionSchema({ 'exclude-labels': [''] })).toBeInstanceOf(
      type.errors,
    )
    expect(
      changeConditionSchema({ 'exclude-labels-mode': 'only' }),
    ).toBeInstanceOf(type.errors)
    expect(
      changeConditionSchema({ 'exclude-labels-mode': 'exactly' }),
    ).toBeInstanceOf(type.errors)
  })
})
