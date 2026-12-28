import { TraversalError } from 'arktype'
import { describe, expect, it, vi } from 'vite-plus/test'
import { configSchema } from './config.schema.ts'
import { parseConfig } from './parse-config.ts'
import { parseConfigFile } from './parse-config-file.ts'

describe('autolabeler config', () => {
  it('parses YAML and applies matcher defaults', async () => {
    await expect(
      parseConfigFile(`
autolabeler:
  - label: documentation
    files:
      - docs/**
`),
    ).resolves.toEqual({
      'sync-labels': false,
      autolabeler: [
        {
          label: 'documentation',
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

  it('accepts an empty rule list or a fallback-only configuration', async () => {
    await expect(parseConfigFile('autolabeler: []')).resolves.toEqual({
      'sync-labels': false,
      autolabeler: [],
    })
    await expect(
      parseConfigFile(
        'autolabeler:\n  - labels: [needs-triage, uncategorized]\n    fallback: true',
      ),
    ).resolves.toMatchObject({
      autolabeler: [
        { labels: ['needs-triage', 'uncategorized'], fallback: true },
      ],
    })
  })

  it.each([true, false])('parses sync-labels: %s', async (syncLabels) => {
    const config = await parseConfigFile(
      `sync-labels: ${syncLabels}\nautolabeler: []`,
    )
    expect(config['sync-labels']).toBe(syncLabels)
    expect(
      parseConfig({
        config,
        logger: { warning: vi.fn<(message: string) => void>() },
      })['sync-labels'],
    ).toBe(syncLabels)
  })

  it.each(['true', 1, null, []])(
    'rejects invalid sync-labels: %j',
    (syncLabels) => {
      expect(() =>
        configSchema.assert({ autolabeler: [], 'sync-labels': syncLabels }),
      ).toThrow(TraversalError)
    },
  )

  it('rejects missing rules, unsafe YAML tags, excessive aliases, and empty matcher values', async () => {
    await expect(parseConfigFile('{}')).rejects.toThrow(TraversalError)
    await expect(
      parseConfigFile(
        'autolabeler:\n  - label: !!js/function "function() { return 1 }"\n',
      ),
    ).rejects.toThrow(/unknown scalar tag/i)
    await expect(
      parseConfigFile(
        `base: &a docs/**\nautolabeler:\n  - label: docs\n    files:\n${Array.from(
          { length: 26 },
          () => '      - *a',
        ).join('\n')}\n`,
      ),
    ).rejects.toThrow(/maxAliases/i)
    await expect(
      parseConfigFile(`
autolabeler:
  - label: invalid
    title:
      - ''
`),
    ).rejects.toThrow(TraversalError)
  })

  it('allows legitimate YAML anchor reuse within the expansion limit', async () => {
    await expect(
      parseConfigFile(
        [
          '_docs: &docs',
          '  - docs/**',
          'autolabeler:',
          '  - label: documentation',
          '    files: *docs',
        ].join('\n'),
      ),
    ).resolves.toMatchObject({
      autolabeler: [{ label: 'documentation', files: ['docs/**'] }],
    })
  })

  it('parses multiple labels and an explicit stop option', async () => {
    await expect(
      parseConfigFile(`
autolabeler:
  - labels: [chore, documentation]
    stop-on-match: true
    files: [docs/**]
`),
    ).resolves.toMatchObject({
      autolabeler: [
        { labels: ['chore', 'documentation'], 'stop-on-match': true },
      ],
    })
  })

  it.each(
    ['', [], ['valid'], [''], ['valid', ''], [42], null, 42].map((label) => ({
      label,
    })),
  )('rejects invalid label configuration $label', ({ label }) => {
    expect(() => configSchema.assert({ autolabeler: [{ label }] })).toThrow(
      TraversalError,
    )
  })

  it.each(
    ['', [], [''], ['valid', ''], [42], null, 42].map((labels) => ({ labels })),
  )(
    'rejects invalid labels configuration $labels even with a valid scalar label',
    ({ labels }) => {
      expect(() => configSchema.assert({ autolabeler: [{ labels }] })).toThrow(
        TraversalError,
      )
      expect(() =>
        configSchema.assert({ autolabeler: [{ labels, label: 'valid' }] }),
      ).toThrow(TraversalError)
    },
  )

  it('requires labels or the backward-compatible label option', async () => {
    const config = configSchema.assert({
      autolabeler: [{ files: ['docs/**'] }],
    })
    expect(() =>
      parseConfig({
        config,
        logger: { warning: vi.fn<(message: string) => void>() },
      }),
    ).toThrow("An Autolabeler rule must specify 'labels' or 'label'.")
    await expect(
      parseConfigFile('autolabeler:\n  - files:\n      - docs/**\n'),
    ).rejects.toThrow("An Autolabeler rule must specify 'labels' or 'label'.")
  })

  it('rejects an invalid scalar label even with a valid labels list', () => {
    expect(() =>
      configSchema.assert({ autolabeler: [{ labels: ['valid'], label: '' }] }),
    ).toThrow(TraversalError)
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

  it.each(['', [], null, 42].map((fallback) => ({ fallback })))(
    'rejects invalid fallback $fallback',
    ({ fallback }) => {
      expect(() =>
        configSchema.assert({
          autolabeler: [{ labels: ['needs-triage'], fallback }],
        }),
      ).toThrow(TraversalError)
    },
  )

  it.each([
    {
      name: 'multiple fallback rules',
      rules: [
        { label: 'one', fallback: true },
        { labels: ['two'], fallback: true },
      ],
      error: 'Only one Autolabeler fallback rule is supported.',
    },
    {
      name: 'fallback and stop-on-match',
      rules: [
        { labels: ['needs-triage'], fallback: true, 'stop-on-match': true },
      ],
      error:
        "An Autolabeler rule cannot enable both 'fallback' and 'stop-on-match'.",
    },
    ...['files', 'branch', 'title', 'body'].map((matcher) => ({
      name: `fallback with ${matcher} matchers`,
      rules: [
        { labels: ['needs-triage'], fallback: true, [matcher]: ['pattern'] },
      ],
      error: 'An Autolabeler fallback rule must not specify matchers.',
    })),
  ])(
    'rejects $name in both config parsing entrypoints',
    async ({ rules, error }) => {
      const config = configSchema.assert({ autolabeler: rules })
      expect(() =>
        parseConfig({
          config,
          logger: { warning: vi.fn<(message: string) => void>() },
        }),
      ).toThrow(error)
      await expect(
        parseConfigFile(JSON.stringify({ autolabeler: rules })),
      ).rejects.toThrow(error)
    },
  )

  it('rejects a nonboolean stop option', () => {
    expect(() =>
      configSchema.assert({
        autolabeler: [{ label: 'bug', 'stop-on-match': 'true' }],
      }),
    ).toThrow(TraversalError)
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

  it('rejects prototype-polluting keys and array-backed config objects', async () => {
    await expect(
      parseConfigFile('autolabeler: []\nconstructor:\n  polluted: true\n'),
    ).rejects.toThrow(/Unsafe config key 'constructor'/)
    await expect(
      parseConfigFile(
        'autolabeler:\n  - label: docs\n    prototype:\n      polluted: true\n',
      ),
    ).rejects.toThrow(/Unsafe config key 'prototype'/)

    const arrayConfig = Object.assign([], { autolabeler: [] })
    expect(() => configSchema.assert(arrayConfig)).toThrow(TraversalError)
    const arrayRule = Object.assign([], { label: 'docs' })
    expect(() => configSchema.assert({ autolabeler: [arrayRule] })).toThrow(
      TraversalError,
    )
  })
})
