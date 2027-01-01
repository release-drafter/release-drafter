import { TraversalError } from 'arktype'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { actionInputSchema as autolabelerActionInputSchema } from '../autolabeler/action-input.schema.ts'
import { actionInputSchema as checkPrActionInputSchema } from '../check-pr/action-input.schema.ts'
import { actionInputSchema as commentActionInputSchema } from '../comment/action-input.schema.ts'
import { actionInputSchema as drafterActionInputSchema } from '../drafter/action-input.schema.ts'
import { resolveActionToken } from './shared-input.schema.ts'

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

  it('defaults if-no-files-found to warn, accepts case-insensitive modes, and rejects invalid values', () => {
    expect(
      drafterActionInputSchema.assert({ token: 'ghs_test' })[
        'if-no-files-found'
      ],
    ).toBe('warn')
    expect(
      drafterActionInputSchema.assert({
        token: 'ghs_test',
        'if-no-files-found': 'ERROR',
      })['if-no-files-found'],
    ).toBe('error')
    expect(
      drafterActionInputSchema.assert({
        token: 'ghs_test',
        'if-no-files-found': 'Ignore',
      })['if-no-files-found'],
    ).toBe('ignore')
    expect(() =>
      drafterActionInputSchema.assert({
        token: 'ghs_test',
        'if-no-files-found': 'skip',
      }),
    ).toThrow(TraversalError)
  })

  it('parses valid positive integer pr-number inputs and rejects invalid values', () => {
    expect(
      autolabelerActionInputSchema.assert({ token: 'ghs_test' })['pr-number'],
    ).toBeUndefined()

    for (const [input, expected] of [
      ['1', 1],
      ['42', 42],
      ['1475', 1475],
      [String(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER],
      [1, 1],
      [42, 42],
      [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
    ] as const) {
      expect(
        autolabelerActionInputSchema.assert({
          token: 'ghs_test',
          'pr-number': input,
        })['pr-number'],
      ).toBe(expected)
    }

    for (const invalid of [
      '',
      ' ',
      '0',
      '-1',
      '-0',
      '01',
      '+1',
      '1.0',
      '1.5',
      '1e2',
      '42abc',
      'abc',
      ' 42 ',
      String(Number.MAX_SAFE_INTEGER + 1),
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      true,
      null,
    ]) {
      expect(() =>
        autolabelerActionInputSchema.assert({
          token: 'ghs_test',
          'pr-number': invalid,
        }),
      ).toThrow(TraversalError)
    }
  })

  afterEach(() => vi.unstubAllEnvs())

  it('resolves explicit or ambient token without mutating process.env.GITHUB_TOKEN', () => {
    vi.stubEnv('GITHUB_TOKEN', '')

    expect(resolveActionToken({ token: 'explicit-token' })).toEqual({
      token: 'explicit-token',
    })
    expect(process.env.GITHUB_TOKEN).toBe('')

    vi.stubEnv('GITHUB_TOKEN', 'ambient-token')
    expect(resolveActionToken({})).toEqual({ token: 'ambient-token' })
  })

  it('parses comment action inputs with defaults and validates dry-run', () => {
    expect(
      commentActionInputSchema.assert({
        token: 'ghs_test',
        'tag-name': 'v8.0.0',
      }),
    ).toMatchObject({
      'pull-requests': '[]',
      'dry-run': false,
    })

    expect(
      commentActionInputSchema.assert({
        token: 'ghs_test',
        'pull-requests': '[1]',
        issues: '[10]',
        'tag-name': 'v8.0.0',
        'comment-template': 'Released in $RELEASE_LINK',
        'dry-run': 'True',
      }),
    ).toMatchObject({
      'pull-requests': '[1]',
      issues: '[10]',
      'comment-template': 'Released in $RELEASE_LINK',
      'dry-run': true,
    })

    expect(() =>
      commentActionInputSchema.assert({
        token: 'ghs_test',
        'tag-name': '',
      }),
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
    expect(() =>
      commentActionInputSchema.assert({
        token: '',
        'pull-requests': '[]',
        'tag-name': 'v8.0.0',
      }),
    ).toThrow("Unable to find a token. Please see input 'token'.")
  })
})
