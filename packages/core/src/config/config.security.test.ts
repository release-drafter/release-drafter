import { describe, expect, it, vi } from 'vite-plus/test'
import type { Logger } from '../ports.ts'
import { type LoadConfigOptions, loadConfig } from './load-config.ts'
import { LocalConfigFileBoundaryError } from './local-config-file.ts'

const repository = {
  owner: 'acme',
  name: 'widgets',
  serverUrl: 'https://github.com',
}

const logger = (): Logger => ({
  debug: vi.fn<(message: string) => void>(),
  info: vi.fn<(message: string) => void>(),
  warning: vi.fn<(message: string) => void>(),
  error: vi.fn<(message: string) => void>(),
})

const options = (
  overrides: Partial<LoadConfigOptions> = {},
): LoadConfigOptions => ({
  target: 'release-drafter.yml',
  repository,
  ref: 'main',
  cwd: '/checkout',
  reader: {
    getRepositoryConfig: vi.fn<() => Promise<string>>(
      async () => 'template: safe\n',
    ),
  },
  logger: logger(),
  ...overrides,
})

describe('config loader security', () => {
  it('reads a local config through the injected canonical path boundary', async () => {
    const readLocalFile = vi.fn<
      () => Promise<{
        contents: string
        canonicalCwd: string
        canonicalPath: string
      }>
    >(async () => ({
      contents: 'template: local\n',
      canonicalCwd: '/real/checkout',
      canonicalPath: '/real/checkout/configs/release.yml',
    }))

    const config = await loadConfig(
      options({
        target: 'file:configs/release.yml',
        cwd: '/checkout-link',
        readLocalFile,
      }),
    )

    expect(config.template).toBe('local')
    expect(readLocalFile).toHaveBeenCalledWith(
      '/checkout-link/configs/release.yml',
      '/checkout-link',
    )
  })

  it('rejects a local symlink target whose canonical path escapes cwd', async () => {
    const readLocalFile = vi.fn<() => Promise<never>>(async () => {
      throw new LocalConfigFileBoundaryError(
        'Local config path must remain within cwd.',
        'outside-cwd',
      )
    })

    await expect(
      loadConfig(
        options({
          target: 'file:configs/release.yml',
          readLocalFile,
        }),
      ),
    ).rejects.toThrow('Local config path must remain within cwd')
    expect(readLocalFile).toHaveBeenCalledTimes(1)
  })

  it('reports a local path replacement detected by the atomic reader', async () => {
    const readLocalFile = vi.fn<() => Promise<never>>(async () => {
      throw new LocalConfigFileBoundaryError(
        'Local config path changed while it was being opened.',
        'changed',
      )
    })

    await expect(
      loadConfig(
        options({
          target: 'file:configs/release.yml',
          readLocalFile,
        }),
      ),
    ).rejects.toThrow('Local config path changed while it was being opened')
    expect(readLocalFile).toHaveBeenCalledTimes(1)
  })

  it.each([
    {
      name: 'JSON __proto__ key',
      target: 'release-drafter.json',
      contents: '{"template":"safe","__proto__":{"polluted":true}}',
      key: '__proto__',
    },
    {
      name: 'YAML __proto__ key',
      target: 'release-drafter.yml',
      contents: 'template: safe\n__proto__:\n  polluted: true\n',
      key: '__proto__',
    },
    {
      name: 'nested YAML constructor key',
      target: 'release-drafter.yml',
      contents: 'template: safe\nnested:\n  constructor:\n    polluted: true\n',
      key: 'constructor',
    },
    {
      name: 'inheritance strategy prototype key',
      target: 'release-drafter.yml',
      contents:
        'template: safe\n_extends:\n  from: base.yml\n  strategy:\n    prototype: append\n',
      key: 'prototype',
    },
  ])('rejects $name recursively', async ({ target, contents, key }) => {
    const getRepositoryConfig = vi.fn<() => Promise<string>>(
      async () => contents,
    )

    await expect(
      loadConfig(
        options({
          target,
          reader: { getRepositoryConfig },
        }),
      ),
    ).rejects.toThrow(`Unsafe config key '${key}'`)
    expect(Object.prototype).not.toHaveProperty('polluted')
    expect(getRepositoryConfig).toHaveBeenCalledTimes(1)
  })

  it('rejects unsafe YAML tags and excessive alias counts', async () => {
    const excessiveAliases = `base: &a value\ntemplate: safe\nextra:\n${Array.from(
      { length: 26 },
      () => '  - *a',
    ).join('\n')}\n`

    for (const payload of [
      'template: !!js/function "function() { return 1 }"\n',
      excessiveAliases,
      '',
      'template: a\n---\ntemplate: b\n',
    ]) {
      await expect(
        loadConfig(
          options({
            reader: {
              getRepositoryConfig: vi.fn<() => Promise<string>>(
                async () => payload,
              ),
            },
          }),
        ),
      ).rejects.toThrow('Could not parse config syntax')
    }
  })

  it('allows legitimate YAML anchor reuse within the expansion limit', async () => {
    const config = await loadConfig(
      options({
        reader: {
          getRepositoryConfig: vi.fn<() => Promise<string>>(async () =>
            [
              '_shared: &shared',
              '  - bug',
              'template: safe',
              'categories:',
              '  - title: Bugs',
              '    labels: *shared',
            ].join('\n'),
          ),
        },
      }),
    )

    expect(config.categories[0]?.labels).toEqual(['bug'])
  })

  it('uses YAML 1.2 Core schema without implicit YAML 1.1 date or boolean coercion', async () => {
    const config = await loadConfig(
      options({
        reader: {
          getRepositoryConfig: vi.fn<() => Promise<string>>(
            async () =>
              'template: 2026-01-01\nname-template: yes\ntag-template: on\n',
          ),
        },
      }),
    )

    expect(config.template).toBe('2026-01-01')
    expect(config['name-template']).toBe('yes')
    expect(config['tag-template']).toBe('on')
  })

  it('probes blob URL splits until a slash-containing ref resolves', async () => {
    const notFound = Object.assign(new Error('Config not found'), {
      status: 404,
    })
    const getRepositoryConfig = vi.fn<
      ({
        ref,
      }: Parameters<
        LoadConfigOptions['reader']['getRepositoryConfig']
      >[0]) => Promise<string>
    >(
      async ({
        ref,
      }: Parameters<LoadConfigOptions['reader']['getRepositoryConfig']>[0]) => {
        if (ref === 'feature') throw notFound
        return 'template: slash-ref\n'
      },
    )

    const config = await loadConfig(
      options({
        target:
          'https://github.com/acme/widgets/blob/feature/foo/.github/release-drafter.yml',
        reader: { getRepositoryConfig },
      }),
    )

    expect(config.template).toBe('slash-ref')
    expect(getRepositoryConfig).toHaveBeenNthCalledWith(1, {
      repository,
      path: 'foo/.github/release-drafter.yml',
      ref: 'feature',
    })
    expect(getRepositoryConfig).toHaveBeenNthCalledWith(2, {
      repository,
      path: '.github/release-drafter.yml',
      ref: 'feature/foo',
    })
    expect(getRepositoryConfig).toHaveBeenCalledTimes(2)
  })
})
