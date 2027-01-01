import { parseYamlDocument } from '@release-drafter/core'
import { TraversalError } from 'arktype'
import { describe, expect, it, vi } from 'vite-plus/test'
import { configSchema } from './config.schema.ts'
import { parseConfig } from './parse-config.ts'

const parseYamlConfig = (contents: string) =>
  parseConfig({
    config: configSchema.assert(parseYamlDocument(contents)),
    logger: { warning: vi.fn<(message: string) => void>() },
  })

describe('autolabeler config', () => {
  it('parses YAML and applies matcher defaults', () => {
    expect(
      parseYamlConfig(`
autolabeler:
  - label: documentation
    files:
      - docs/**
`),
    ).toEqual({
      'sync-labels': false,
      autolabeler: [
        {
          label: 'documentation',
          labels: ['documentation'],
          'stop-on-match': false,
          fallback: false,
          files: ['docs/**'],
          branch: [],
          title: [],
          body: [],
        },
      ],
    })
  })

  it('accepts an empty rule list or a fallback-only configuration', () => {
    expect(parseYamlConfig('autolabeler: []')).toEqual({
      'sync-labels': false,
      autolabeler: [],
    })
    expect(
      parseYamlConfig(
        'autolabeler:\n  - labels: [needs-triage, uncategorized]\n    fallback: true',
      ),
    ).toMatchObject({
      autolabeler: [
        { labels: ['needs-triage', 'uncategorized'], fallback: true },
      ],
    })
  })

  it('parses valid sync-labels values and rejects invalid ones', () => {
    for (const syncLabels of [true, false]) {
      expect(
        parseYamlConfig(`sync-labels: ${syncLabels}\nautolabeler: []`)[
          'sync-labels'
        ],
      ).toBe(syncLabels)
    }

    for (const syncLabels of ['true', 1, null, []]) {
      expect(() =>
        configSchema.assert({ autolabeler: [], 'sync-labels': syncLabels }),
      ).toThrow(TraversalError)
    }
  })

  it('rejects missing rules, unsafe YAML tags, excessive aliases, and empty matcher values', () => {
    expect(() => parseYamlConfig('{}')).toThrow(TraversalError)
    expect(() =>
      parseYamlConfig(
        'autolabeler:\n  - label: !!js/function "function() { return 1 }"\n',
      ),
    ).toThrow(/unknown scalar tag/i)
    expect(() =>
      parseYamlConfig(
        `base: &a docs/**\nautolabeler:\n  - label: docs\n    files:\n${Array.from(
          { length: 26 },
          () => '      - *a',
        ).join('\n')}\n`,
      ),
    ).toThrow(/maxAliases/i)
    expect(() =>
      parseYamlConfig(`
autolabeler:
  - label: invalid
    title:
      - ''
`),
    ).toThrow(TraversalError)
  })

  it('allows legitimate YAML anchor reuse within the expansion limit', () => {
    expect(
      parseYamlConfig(
        [
          '_docs: &docs',
          '  - docs/**',
          'autolabeler:',
          '  - label: documentation',
          '    files: *docs',
        ].join('\n'),
      ),
    ).toMatchObject({
      autolabeler: [{ label: 'documentation', files: ['docs/**'] }],
    })
  })

  it('parses multiple labels and an explicit stop option', () => {
    expect(
      parseYamlConfig(`
autolabeler:
  - labels: [chore, documentation]
    stop-on-match: true
    files: [docs/**]
`),
    ).toMatchObject({
      autolabeler: [
        { labels: ['chore', 'documentation'], 'stop-on-match': true },
      ],
    })
  })

  it('rejects invalid label and labels configurations', () => {
    for (const label of [
      '',
      [],
      ['valid'],
      [''],
      ['valid', ''],
      [42],
      null,
      42,
    ]) {
      expect(() => configSchema.assert({ autolabeler: [{ label }] })).toThrow(
        TraversalError,
      )
    }

    for (const labels of ['', [], [''], ['valid', ''], [42], null, 42]) {
      expect(() => configSchema.assert({ autolabeler: [{ labels }] })).toThrow(
        TraversalError,
      )
      expect(() =>
        configSchema.assert({ autolabeler: [{ labels, label: 'valid' }] }),
      ).toThrow(TraversalError)
    }

    expect(() =>
      configSchema.assert({ autolabeler: [{ labels: ['valid'], label: '' }] }),
    ).toThrow(TraversalError)
  })

  it('requires labels or the backward-compatible label option', () => {
    const config = configSchema.assert({
      autolabeler: [{ files: ['docs/**'] }],
    })
    expect(() =>
      parseConfig({
        config,
        logger: { warning: vi.fn<(message: string) => void>() },
      }),
    ).toThrow("An Autolabeler rule must specify 'labels' or 'label'.")
  })

  it('normalizes the scalar label and combines both forms without mutating config', () => {
    const config = configSchema.assert({
      autolabeler: [
        { label: 'legacy' },
        { labels: ['canonical'] },
        { labels: ['canonical', 'legacy'], label: 'legacy' },
      ],
    })
    const original = structuredClone(config)
    const parsed = parseConfig({
      config,
      logger: { warning: vi.fn<(message: string) => void>() },
    })

    expect(config).toEqual(original)
    expect(parsed.autolabeler.map(({ labels }) => labels)).toEqual([
      ['legacy'],
      ['canonical'],
      ['canonical', 'legacy', 'legacy'],
    ])
  })

  it('rejects invalid fallback and stop-on-match configurations', () => {
    for (const fallback of ['', [], null, 42]) {
      expect(() =>
        configSchema.assert({
          autolabeler: [{ labels: ['needs-triage'], fallback }],
        }),
      ).toThrow(TraversalError)
    }

    expect(() =>
      configSchema.assert({
        autolabeler: [{ label: 'bug', 'stop-on-match': 'true' }],
      }),
    ).toThrow(TraversalError)

    for (const { rules, error } of [
      {
        rules: [
          { label: 'one', fallback: true },
          { labels: ['two'], fallback: true },
        ],
        error: 'Only one Autolabeler fallback rule is supported.',
      },
      {
        rules: [
          { labels: ['needs-triage'], fallback: true, 'stop-on-match': true },
        ],
        error:
          "An Autolabeler rule cannot enable both 'fallback' and 'stop-on-match'.",
      },
      ...['files', 'branch', 'title', 'body'].map((matcher) => ({
        rules: [
          { labels: ['needs-triage'], fallback: true, [matcher]: ['pattern'] },
        ],
        error: 'An Autolabeler fallback rule must not specify matchers.',
      })),
    ]) {
      const config = configSchema.assert({ autolabeler: rules })
      expect(() =>
        parseConfig({
          config,
          logger: { warning: vi.fn<(message: string) => void>() },
        }),
      ).toThrow(error)
    }
  })

  it('compiles regex matchers without mutating parsed config', () => {
    const config = configSchema.assert({
      autolabeler: [
        {
          labels: ['feature', 'core'],
          'stop-on-match': true,
          files: ['src/**'],
          branch: ['/feature\\/.+/i'],
          title: ['feat(core)'],
          body: ['/breaking/i'],
        },
      ],
    })
    const original = structuredClone(config)
    const parsed = parseConfig({
      config,
      logger: { warning: vi.fn<(message: string) => void>() },
    })

    expect(config).toEqual(original)
    expect(parsed.autolabeler[0]?.labels).toEqual(['feature', 'core'])
    expect(parsed.autolabeler[0]?.['stop-on-match']).toBe(true)
    expect(parsed.autolabeler[0]?.files).toEqual(['src/**'])
    expect(parsed.autolabeler[0]?.branch[0]).toEqual(/feature\/.+/i)
    expect(parsed.autolabeler[0]?.title[0]).toEqual(
      new RegExp(RegExp.escape('feat(core)'), 'g'),
    )
    expect(parsed.autolabeler[0]?.body[0]).toEqual(/breaking/i)

    parsed.autolabeler[0]?.files.push('docs/**')
    parsed.autolabeler[0]?.labels.push('extra')
    expect(config).toEqual(original)

    config.autolabeler[0]?.files?.push('mutated/**')
    config.autolabeler[0]?.labels?.push('mutated')
    expect(parsed.autolabeler[0]?.files).toEqual(['src/**', 'docs/**'])
    expect(parsed.autolabeler[0]?.labels).toEqual(['feature', 'core', 'extra'])
  })

  it('drops only rules containing an invalid regex and reports legacy warning text', () => {
    const warning = vi.fn<(message: string | Error) => void>()
    const config = configSchema.assert({
      autolabeler: [
        { label: 'broken', branch: ['/[/'], title: ['feat'], body: ['body'] },
        { label: 'valid', title: ['/fix/i'] },
      ],
    })

    const parsed = parseConfig({ config, logger: { warning } })

    expect(parsed.autolabeler.map(({ label }) => label)).toEqual(['valid'])
    expect(warning).toHaveBeenCalledExactlyOnceWith(
      "Bad autolabeler regex: '/[/', 'feat' or 'body'",
    )
  })

  it('rejects prototype-polluting keys and array-backed config objects', () => {
    expect(() =>
      parseYamlConfig('autolabeler: []\nconstructor:\n  polluted: true\n'),
    ).toThrow(/Unsafe config key 'constructor'/)
    expect(() =>
      parseYamlConfig(
        'autolabeler:\n  - label: docs\n    prototype:\n      polluted: true\n',
      ),
    ).toThrow(/Unsafe config key 'prototype'/)

    const arrayConfig = Object.assign([], { autolabeler: [] })
    expect(() => configSchema.assert(arrayConfig)).toThrow(TraversalError)
    const arrayRule = Object.assign([], { label: 'docs' })
    expect(() => configSchema.assert({ autolabeler: [arrayRule] })).toThrow(
      TraversalError,
    )
  })
})
