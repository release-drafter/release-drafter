import { TraversalError } from 'arktype'
import { describe, expect, it, vi } from 'vite-plus/test'
import { noopLogger } from '#/ports.ts'
import { configSchema } from './config.schema.ts'
import { mergeInputAndConfig } from './merge-input-and-config.ts'

describe('replacer configuration', () => {
  it('preserves section rules without compiling a regex', () => {
    const config = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        template: '$CHANGES',
        replacers: [
          {
            target: 'change-body',
            section: '## Release information',
            'not-found': 'empty',
          },
        ],
      }),
      input: {},
      logger: noopLogger,
    })
    expect(config.replacers).toEqual([
      {
        target: 'change-body',
        section: '## Release information',
        'not-found': 'empty',
      },
    ])
  })

  it.each([
    { section: '## Notes' },
    { target: 'global', section: '## Notes' },
    { target: 'change-title', section: '## Notes' },
    {
      target: 'change-body',
      section: '## Notes',
      search: 'notes',
      replace: '',
    },
    { target: 'change-body', section: '## Notes', replace: '' },
    { target: 'change-body', section: '## Notes', search: 'notes' },
    ...[
      '',
      'Notes',
      '####### Notes',
      '##',
      '## ###',
      '## Notes\nExtra',
      42,
      null,
    ].map((section) => ({ target: 'change-body', section })),
  ])('rejects an invalid or ambiguous section rule %j', (rule) => {
    expect(() =>
      configSchema.assert({ template: '$CHANGES', replacers: [rule] }),
    ).toThrow(TraversalError)
  })
  it('preserves targets while compiling regex and literal searches', () => {
    const config = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        template: '$CHANGES',
        replacers: [
          { search: 'literal.*', replace: '' },
          { target: 'global', search: '/value/g', replace: 'new' },
          {
            target: 'change-body',
            search: '/<!--.*?-->/gs',
            replace: '',
            'not-found': 'empty',
          },
          { target: 'change-title', search: '/^feat: /', replace: '' },
        ],
      }),
      input: {},
      logger: noopLogger,
    })

    expect(config.replacers).toEqual([
      { search: new RegExp(RegExp.escape('literal.*'), 'g'), replace: '' },
      { target: 'global', search: /value/g, replace: 'new' },
      {
        target: 'change-body',
        search: /<!--.*?-->/gs,
        replace: '',
        'not-found': 'empty',
      },
      { target: 'change-title', search: /^feat: /, replace: '' },
    ])
  })

  it.each(['unknown', '', null, 42])('rejects target %j', (target) => {
    expect(() =>
      configSchema.assert({
        template: '$CHANGES',
        replacers: [{ search: 'value', replace: '', target }],
      }),
    ).toThrow(TraversalError)
  })

  it('omits not-found by default', () => {
    const parsed = configSchema.assert({
      template: '$CHANGES',
      replacers: [{ search: 'value', replace: '' }],
    })
    expect(parsed.replacers).toHaveLength(1)
    expect(parsed.replacers?.[0]?.['not-found']).toBeUndefined()
  })

  it.each(['full', 'empty'])('accepts not-found %j', (notFound) => {
    const parsed = configSchema.assert({
      template: '$CHANGES',
      replacers: [{ search: 'value', replace: '', 'not-found': notFound }],
    })
    expect(parsed.replacers?.[0]?.['not-found']).toBe(notFound)
  })

  it.each(['unknown', '', null, 42])('rejects not-found %j', (notFound) => {
    expect(() =>
      configSchema.assert({
        template: '$CHANGES',
        replacers: [{ search: 'value', replace: '', 'not-found': notFound }],
      }),
    ).toThrow(TraversalError)
  })

  it('warns and skips an invalid body regex while keeping valid rules', () => {
    const warning = vi.fn<(message: string | Error) => void>()
    const config = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        template: '$CHANGES',
        replacers: [
          { target: 'change-body', search: '/[/g', replace: '' },
          { target: 'change-body', search: 'value', replace: 'new' },
        ],
      }),
      input: {},
      logger: { ...noopLogger, warning },
    })

    expect(warning).toHaveBeenCalledExactlyOnceWith(
      "Bad replacer regex: '/[/g'",
    )
    expect(config.replacers).toEqual([
      {
        target: 'change-body',
        search: new RegExp(RegExp.escape('value'), 'g'),
        replace: 'new',
      },
    ])
  })
})
