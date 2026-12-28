import { describe, expect, it } from 'vite-plus/test'
import { stringToRegex, stringToStatelessRegex } from './string-to-regex.ts'

describe('stringToRegex', () => {
  it('escapes plain text and makes it globally replaceable', () => {
    const matcher = stringToRegex('feat(core)')
    expect(matcher).toEqual(new RegExp(RegExp.escape('feat(core)'), 'g'))
    expect('a feat(core) b feat(core)'.replace(matcher, 'x')).toBe('a x b x')
    expect(matcher.test('featcore')).toBe(false)
  })

  it('parses regex literals with escaped delimiters', () => {
    expect(stringToRegex(String.raw`/docs{0,1}\/.+/i`)).toEqual(
      /docs{0,1}\/.+/i,
    )
  })

  it('deduplicates supported flags and discards legacy flags', () => {
    expect(stringToRegex('/feature/ggiAJUX')).toEqual(/feature/gi)
    expect(stringToRegex('/feature/yyi')).toEqual(/feature/iy)
  })

  it('rejects invalid regex sources', () => {
    expect(() => stringToRegex('/[/')).toThrow(SyntaxError)
  })

  it('compiles stateless regexes without g or y flags', () => {
    const plain = stringToStatelessRegex('feat(core)')
    expect(plain).toEqual(new RegExp(RegExp.escape('feat(core)')))
    expect(plain.test('feat(core)')).toBe(true)
    expect(plain.test('feat(core)')).toBe(true)

    const literal = stringToStatelessRegex('/feature/giy')
    expect(literal).toEqual(/feature/i)
    expect(literal.test('FEATURE')).toBe(true)
    expect(literal.test('FEATURE')).toBe(true)
  })
})
