import { type } from 'arktype'
import { describe, expect, it } from 'vite-plus/test'
import {
  changeConditionSchema,
  commonConfigSchema,
  configFileSchema,
  configSchema,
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
})
