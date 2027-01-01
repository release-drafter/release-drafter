import { describe, expect, it, vi } from 'vite-plus/test'
import { commonConfigSchema } from './common-config.schema.ts'
import { configSchema } from './config.schema.ts'
import { mergeInputAndConfig } from './merge-input-and-config.ts'

const logger = {
  debug: vi.fn<(message: string) => void>(),
  info: vi.fn<(message: string) => void>(),
  warning: vi.fn<(message: string | Error) => void>(),
  error: vi.fn<(message: string | Error) => void>(),
}

const latestTrueWarning =
  "'prerelease' and 'latest' cannot be both true. Switch 'latest' to false - release will be a pre-release."
const latestLegacyWarning =
  "'latest' cannot be 'legacy' when 'prerelease' is true. Switch 'latest' to false - release will be a pre-release."

describe('release-mode normalization', () => {
  it.each([
    {
      name: 'config identifier and explicit latest',
      config: { latest: true, 'prerelease-identifier': 'beta' },
      input: {},
      warning: latestTrueWarning,
    },
    {
      name: 'config identifier and default latest',
      config: { 'prerelease-identifier': 'beta' },
      input: {},
    },
    {
      name: 'input identifier and explicit latest',
      config: { latest: true },
      input: { 'prerelease-identifier': 'rc' },
      warning: latestTrueWarning,
    },
    {
      name: 'input identifier and default latest',
      config: {},
      input: { 'prerelease-identifier': 'rc' },
    },
    {
      name: 'input prerelease and default latest',
      config: {},
      input: { prerelease: true },
    },
    {
      name: 'config prerelease and default latest',
      config: { prerelease: true },
      input: {},
    },
    {
      name: 'input latest true overriding config latest false',
      config: { prerelease: true, latest: false },
      input: { latest: true },
      warning: latestTrueWarning,
    },
    {
      name: 'input latest false overriding config latest true',
      config: { prerelease: true, latest: true },
      input: { latest: false },
    },
    {
      name: 'config latest legacy',
      config: { prerelease: true, latest: 'legacy' },
      input: {},
      warning: latestLegacyWarning,
    },
    {
      name: 'input latest legacy',
      config: { prerelease: true },
      input: { latest: 'legacy' },
      warning: latestLegacyWarning,
    },
    {
      name: 'input identifier despite input prerelease false',
      config: { latest: true },
      input: { prerelease: false, 'prerelease-identifier': 'rc' },
      warning: latestTrueWarning,
    },
  ])('never marks a prerelease latest: $name', ({ config, input, warning }) => {
    const original = configSchema.assert({
      template: '$CHANGES',
      commitish: 'main',
      ...config,
    })
    const result = mergeInputAndConfig({
      config: original,
      input: commonConfigSchema.assert(input),
      logger,
    })
    expect(result).toMatchObject({ prerelease: true, latest: false })
    expect(original.latest).toBe(config.latest)
    const latestWarnings = logger.warning.mock.calls.filter(
      ([message]) =>
        message === latestTrueWarning || message === latestLegacyWarning,
    )
    expect(latestWarnings).toEqual(warning ? [[warning]] : [])
  })

  it('keeps an explicit stable-release input authoritative over a config identifier', () => {
    const result = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        latest: true,
        'prerelease-identifier': 'beta',
      }),
      input: commonConfigSchema.assert({ prerelease: false }),
      logger,
    })
    expect(result).toMatchObject({ prerelease: false, latest: true })
    expect(logger.warning).not.toHaveBeenCalled()
  })

  it('keeps an explicit latest false without a conflict warning', () => {
    const result = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        prerelease: true,
        latest: false,
      }),
      input: commonConfigSchema.assert({}),
      logger,
    })
    expect(result).toMatchObject({ prerelease: true, latest: false })
    expect(logger.warning).not.toHaveBeenCalled()
  })
})

describe('latest configuration', () => {
  it('defaults latest to true when no value is configured', () => {
    const result = mergeInputAndConfig({
      config: configSchema.assert({ commitish: 'main' }),
      input: commonConfigSchema.assert({}),
      logger,
    })
    expect(result.latest).toBe(true)
  })

  it('preserves latest legacy from config', () => {
    const result = mergeInputAndConfig({
      config: configSchema.assert({ commitish: 'main', latest: 'legacy' }),
      input: commonConfigSchema.assert({}),
      logger,
    })
    expect(result.latest).toBe('legacy')
  })

  it('allows input latest legacy to override config latest', () => {
    const result = mergeInputAndConfig({
      config: configSchema.assert({ commitish: 'main', latest: false }),
      input: commonConfigSchema.assert({ latest: 'legacy' }),
      logger,
    })
    expect(result.latest).toBe('legacy')
  })

  it('allows input latest to override config latest legacy', () => {
    const result = mergeInputAndConfig({
      config: configSchema.assert({ commitish: 'main', latest: 'legacy' }),
      input: commonConfigSchema.assert({ latest: false }),
      logger,
    })
    expect(result.latest).toBe(false)
  })
})

describe('discussion-category-name configuration', () => {
  it('preserves and trims discussion-category-name from config', () => {
    const result = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        'discussion-category-name': '  Announcements  ',
      }),
      input: commonConfigSchema.assert({}),
      logger,
    })
    expect(result['discussion-category-name']).toBe('Announcements')
  })

  it('allows input discussion-category-name to override config and logs info', () => {
    logger.info.mockClear()
    const result = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        'discussion-category-name': 'General',
      }),
      input: commonConfigSchema.assert({
        'discussion-category-name': 'Announcements',
      }),
      logger,
    })
    expect(result['discussion-category-name']).toBe('Announcements')
    expect(logger.info).toHaveBeenCalledWith(
      'Input\'s discussion-category-name "Announcements" overrides config\'s discussion-category-name "General"',
    )
  })

  it('keeps config discussion-category-name when input is blank and drops blank config values', () => {
    const preserved = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        'discussion-category-name': 'Announcements',
      }),
      input: commonConfigSchema.assert({ 'discussion-category-name': '   ' }),
      logger,
    })
    expect(preserved['discussion-category-name']).toBe('Announcements')

    const dropped = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        'discussion-category-name': '   ',
      }),
      input: commonConfigSchema.assert({}),
      logger,
    })
    expect(dropped['discussion-category-name']).toBeUndefined()
  })
})

describe('parsed configuration validation', () => {
  it.each([
    { config: {}, error: "'commitish' is required" },
    {
      config: {
        commitish: 'main',
        categories: [{ when: { label: 'feature' } }],
      },
      error: 'non-empty',
    },
    {
      config: {
        commitish: 'main',
        categories: [{ title: 'One' }, { title: 'Two' }],
      },
      error: 'Only one such category',
    },
    {
      config: { commitish: 'main', 'filter-by-range': 'not a range' },
      error: 'valid semver range',
    },
    {
      config: {
        commitish: 'main',
        categories: [{ title: 'UI', when: { label: '/[unclosed/' } }],
      },
      error: 'Invalid label regular expression "/[unclosed/"',
    },
    {
      config: {
        commitish: 'main',
        categories: [{ title: 'UI', when: { 'exclude-label': '/[unclosed/' } }],
      },
      error: 'Invalid label regular expression "/[unclosed/"',
    },
    {
      config: {
        commitish: 'main',
        'exclude-labels': ['/[unclosed/'],
      },
      error: 'Invalid label regular expression "/[unclosed/"',
    },
    {
      config: {
        commitish: 'main',
        'version-resolver': { major: { labels: ['/[unclosed/'] } },
      },
      error: 'Invalid label regular expression "/[unclosed/"',
    },
  ])('rejects invalid parsed configuration: $error', ({ config, error }) => {
    expect(() =>
      mergeInputAndConfig({
        config: configSchema.assert(config),
        input: commonConfigSchema.assert({}),
        logger,
      }),
    ).toThrow(error)
  })

  it('uses the default branch when no commitish was configured', () => {
    expect(
      mergeInputAndConfig({
        config: configSchema.assert({}),
        input: commonConfigSchema.assert({}),
        defaultCommitish: 'trunk',
        logger,
      }).commitish,
    ).toBe('trunk')
  })

  it('defaults preserve-manual-content to false and honors opt-in true', () => {
    expect(
      mergeInputAndConfig({
        config: configSchema.assert({ commitish: 'main' }),
        input: commonConfigSchema.assert({}),
        logger,
      })['preserve-manual-content'],
    ).toBe(false)

    expect(
      mergeInputAndConfig({
        config: configSchema.assert({
          commitish: 'main',
          'preserve-manual-content': true,
        }),
        input: commonConfigSchema.assert({}),
        logger,
      })['preserve-manual-content'],
    ).toBe(true)
  })

  it('logs when a boolean input overrides a different config boolean', () => {
    logger.info.mockClear()
    const result = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        prerelease: true,
      }),
      input: commonConfigSchema.assert({ prerelease: false }),
      logger,
    })
    expect(result.prerelease).toBe(false)
    expect(logger.info).toHaveBeenCalledWith(
      'Input\'s prerelease "false" overrides config\'s prerelease "true"',
    )
  })
})
