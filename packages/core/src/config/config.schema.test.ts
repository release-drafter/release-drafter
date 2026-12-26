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

  it.each([
    ['true', true],
    ['TRUE', true],
    ['True', true],
    ['false', false],
    ['FALSE', false],
    ['False', false],
    [true, true],
    [false, false],
  ])('parses boolean or boolean string %j as %s', (input, expected) => {
    const parsed = configSchema.assert({
      prerelease: input,
      'include-pre-releases': input,
      latest: input,
    })
    expect(parsed.prerelease).toBe(expected)
    expect(parsed['include-pre-releases']).toBe(expected)
    expect(parsed.latest).toBe(expected)
  })

  it('rejects invalid boolean strings', () => {
    expect(configSchema({ prerelease: 'maybe' })).toBeInstanceOf(type.errors)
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
          paths: [],
          'paths-mode': 'any',
        },
      ],
    })
    expect(first.categories[1].when[0].conventional).toBe(true)
    expect(first['version-resolver']).toEqual({
      major: { labels: ['breaking'] },
      minor: { labels: [] },
      patch: { labels: [] },
      default: 'patch',
    })

    first['exclude-labels'].push('mutated')
    expect(second['exclude-labels']).toEqual([])
    expect(configSchemaDefaults['exclude-labels']).toEqual([])
  })
})
