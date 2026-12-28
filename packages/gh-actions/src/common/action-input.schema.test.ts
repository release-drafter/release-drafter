import { TraversalError } from 'arktype'
import { describe, expect, it } from 'vite-plus/test'
import { actionInputSchema as autolabelerActionInputSchema } from '../autolabeler/action-input.schema.ts'
import { actionInputSchema as checkPrActionInputSchema } from '../check-pr/action-input.schema.ts'
import { actionInputSchema as drafterActionInputSchema } from '../drafter/action-input.schema.ts'

describe('action input schemas', () => {
  it('accepts boolean and case-insensitive boolean string values for dry-run and publish', () => {
    expect(
      drafterActionInputSchema.assert({
        token: 'ghs_test',
      }),
    ).toMatchObject({ publish: false })

    expect(
      drafterActionInputSchema.assert({
        token: 'ghs_test',
        'discussion-category-name': 'Announcements',
      }),
    ).toMatchObject({ 'discussion-category-name': 'Announcements' })

    expect(
      drafterActionInputSchema.assert({
        token: 'ghs_test',
        publish: true,
        'dry-run': true,
      }),
    ).toMatchObject({ publish: true, 'dry-run': true })

    expect(
      drafterActionInputSchema.assert({
        token: 'ghs_test',
        publish: 'FALSE',
        'dry-run': 'True',
      }),
    ).toMatchObject({ publish: false, 'dry-run': true })

    expect(
      autolabelerActionInputSchema.assert({
        token: 'ghs_test',
        'dry-run': false,
      }),
    ).toMatchObject({ 'dry-run': false })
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
  ])(
    'parses boolean or boolean string %j for drafter common boolean inputs',
    (input, expected) => {
      const parsed = drafterActionInputSchema.assert({
        token: 'ghs_test',
        prerelease: input,
        'include-pre-releases': input,
        latest: input,
      })
      expect(parsed.prerelease).toBe(expected)
      expect(parsed['include-pre-releases']).toBe(expected)
      expect(parsed.latest).toBe(expected)
    },
  )

  it('accepts case-insensitive legacy for latest and rejects invalid boolean strings', () => {
    expect(
      drafterActionInputSchema.assert({ token: 'ghs_test', latest: 'legacy' })
        .latest,
    ).toBe('legacy')
    expect(
      drafterActionInputSchema.assert({ token: 'ghs_test', latest: 'LEGACY' })
        .latest,
    ).toBe('legacy')
    expect(() =>
      drafterActionInputSchema.assert({
        token: 'ghs_test',
        prerelease: 'maybe',
      }),
    ).toThrow(TraversalError)
    expect(() =>
      drafterActionInputSchema.assert({ token: 'ghs_test', latest: 'maybe' }),
    ).toThrow(TraversalError)
  })

  it('throws TraversalError with guidance when token is empty', () => {
    for (const schema of [
      drafterActionInputSchema,
      autolabelerActionInputSchema,
      checkPrActionInputSchema,
    ]) {
      expect(() => schema.assert({ token: '' })).toThrow(TraversalError)
      expect(() => schema.assert({ token: '' })).toThrow(
        "Unable to find a token. Please see input 'token'.",
      )
    }
  })
})
