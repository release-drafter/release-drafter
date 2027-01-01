import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vite-plus/test'
import { ConfigError } from './config-error.ts'
import { getConfigFileFromRepo } from './get-config-file-from-repo.ts'
import { composeConfigGet } from './index.ts'

vi.unmock(import('./index.ts'))
vi.mock(import('./get-config-file-from-repo.ts'), () => ({
  getConfigFileFromRepo: vi.fn<typeof getConfigFileFromRepo>(),
}))

const context = {
  repo: { owner: 'acme', repo: 'widgets' },
  ref: 'refs/pull/42/head',
}

describe('config parsing diagnostics', () => {
  it('retains YAML syntax positions and the resolved source ref', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue('categories: [\n')
    const error = await composeConfigGet('release-drafter.yml', context).catch(
      (error: unknown) => error,
    )
    expect(error).toBeInstanceOf(ConfigError)
    const diagnostic = error as ConfigError
    expect(diagnostic.message).toContain('acme/widgets@refs/pull/42/head')
    expect(diagnostic.targets[0].filepath).toBe('.github/release-drafter.yml')
    expect(diagnostic.position).toEqual({ line: 2, col: 1 })
  })

  it('maps 0-based YAML error line and column marks to 1-based annotation positions', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue(
      "change-template: - #$NUMBER '$TITLE' @$AUTHOR\n",
    )
    const error = await composeConfigGet('release-drafter.yml', context).catch(
      (error: unknown) => error,
    )
    expect(error).toBeInstanceOf(ConfigError)
    expect((error as ConfigError).position).toEqual({ line: 1, col: 18 })
  })

  it('leaves position undefined for YAML errors without a source mark', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue(
      'template: a\n---\ntemplate: b\n',
    )
    const error = await composeConfigGet('release-drafter.yml', context).catch(
      (error: unknown) => error,
    )
    expect(error).toBeInstanceOf(ConfigError)
    expect((error as ConfigError).position).toBeUndefined()
  })

  it('rejects unsafe YAML tags and excessive alias counts with positions', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue(
      'template: !!js/function "function() { return 1 }"\n',
    )
    const tagError = await composeConfigGet(
      'release-drafter.yml',
      context,
    ).catch((error: unknown) => error)
    expect(tagError).toBeInstanceOf(ConfigError)
    expect((tagError as ConfigError).position?.line).toBe(1)

    const excessiveAliases = `base: &a value\nlist:\n${Array.from(
      { length: 26 },
      () => '  - *a',
    ).join('\n')}\n`
    vi.mocked(getConfigFileFromRepo).mockResolvedValue(excessiveAliases)
    const aliasError = await composeConfigGet(
      'release-drafter.yml',
      context,
    ).catch((error: unknown) => error)
    expect(aliasError).toBeInstanceOf(ConfigError)
    expect((aliasError as ConfigError).message).toContain('maxAliases')
    expect((aliasError as ConfigError).position?.line).toBe(28)
  })

  it('names the source of invalid JSON without inventing a line number', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue('{')
    const error = await composeConfigGet('config.json', context).catch(
      (error: unknown) => error,
    )
    expect(error).toBeInstanceOf(ConfigError)
    expect((error as ConfigError).message).toContain('.github/config.json')
    expect((error as ConfigError).position).toBeUndefined()
  })

  it('reports invalid inheritance with the source and schema issue', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue(
      '_extends:\n  from: ""\n',
    )
    await expect(
      composeConfigGet('release-drafter.yml', context),
    ).rejects.toThrow("'from' must not be blank")
  })

  it('rejects unsafe prototype-polluting keys as a ConfigError', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue(
      'template: safe\n__proto__:\n  polluted: true\n',
    )
    const error = await composeConfigGet('release-drafter.yml', context).catch(
      (error: unknown) => error,
    )
    expect(error).toBeInstanceOf(ConfigError)
    expect((error as ConfigError).message).toContain(
      "Unsafe config key '__proto__'",
    )
    expect((error as ConfigError).targets[0].filepath).toBe(
      '.github/release-drafter.yml',
    )
  })

  it('loads local workspace configs and prefixes local/remote read errors', async () => {
    const workspace = mkdtempSync(join(tmpdir(), 'rd-get-config-file-'))
    try {
      const localPath = join(workspace, 'configs/release-drafter.yml')
      mkdirSync(dirname(localPath), { recursive: true })
      writeFileSync(localPath, 'template: local-template\n', 'utf8')

      vi.stubEnv('GITHUB_WORKSPACE', workspace)
      const loaded = await composeConfigGet(
        'file:../configs/release-drafter.yml',
        { repo: { owner: 'octocat', repo: 'hello-world' }, ref: 'main' },
      )
      expect(loaded.contexts[0]).toMatchObject({
        scheme: 'file',
        filepath: 'configs/release-drafter.yml',
      })
      expect(loaded.config).toEqual({ template: 'local-template' })

      await expect(
        composeConfigGet('file:../configs/missing.yml', {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }),
      ).rejects.toThrow(
        `Local load failed. Config file not found: ${join(workspace, 'configs/missing.yml')}. Did you clone your sources ? (ex: using @actions/checkout)`,
      )

      const missingWorkspace = join(workspace, 'missing-root')
      vi.stubEnv('GITHUB_WORKSPACE', missingWorkspace)
      await expect(
        composeConfigGet('file:../configs/release-drafter.yml', {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }),
      ).rejects.toThrow(
        `Local load failed. Root repo path does not exist: ${missingWorkspace}`,
      )

      vi.stubEnv('GITHUB_WORKSPACE', undefined)
      await expect(
        composeConfigGet('file:../configs/release-drafter.yml', {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }),
      ).rejects.toThrow(
        'Local load failed. env GITHUB_WORKSPACE is not set. Cannot resolve local repo path.',
      )

      vi.mocked(getConfigFileFromRepo).mockRejectedValueOnce(
        new Error('Config file not found with error 404.'),
      )
      await expect(
        composeConfigGet('hello-world:release-drafter.yml', {
          repo: { owner: 'octocat', repo: 'hello-world' },
        }),
      ).rejects.toThrow(
        'Repo load failed. Config file not found with error 404.',
      )

      await expect(
        composeConfigGet('file:README.md', {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }),
      ).rejects.toThrow('Unsupported config extension')

      const outside = mkdtempSync(join(tmpdir(), 'rd-get-config-outside-'))
      try {
        writeFileSync(join(outside, 'secret.yml'), 'template: leaked\n', 'utf8')
        symlinkSync(
          outside,
          join(workspace, '.github'),
          process.platform === 'win32' ? 'junction' : 'dir',
        )
        vi.stubEnv('GITHUB_WORKSPACE', workspace)
        await expect(
          composeConfigGet('file:secret.yml', {
            repo: { owner: 'octocat', repo: 'hello-world' },
            ref: 'main',
          }),
        ).rejects.toThrow(/Local config path must remain within cwd/)
      } finally {
        rmSync(outside, { recursive: true, force: true })
      }
    } finally {
      rmSync(workspace, { recursive: true, force: true })
    }
  })
})
