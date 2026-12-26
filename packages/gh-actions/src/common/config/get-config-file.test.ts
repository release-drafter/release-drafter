import { describe, expect, it, vi } from 'vite-plus/test'
import { ConfigError } from './config-error.ts'
import { getConfigFile } from './get-config-file.ts'
import { getConfigFileFromRepo } from './get-config-file-from-repo.ts'
import type { ConfigTarget } from './parse-config-target.ts'

vi.mock(import('./get-config-file-from-repo.ts'), () => ({
  getConfigFileFromRepo: vi.fn<typeof getConfigFileFromRepo>(),
}))

const target: ConfigTarget = {
  scheme: 'github',
  filepath: 'release-drafter.yml',
  repo: { owner: 'acme', repo: 'widgets' },
  ref: 'refs/pull/42/head',
}

describe('config parsing diagnostics', () => {
  it('retains YAML syntax positions and the resolved source ref', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue('categories: [\n')
    const error = await getConfigFile(target).catch((error: unknown) => error)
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
    const error = await getConfigFile(target).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(ConfigError)
    expect((error as ConfigError).position).toEqual({ line: 1, col: 18 })
  })

  it('leaves position undefined for YAML errors without a source mark', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue(
      'template: a\n---\ntemplate: b\n',
    )
    const error = await getConfigFile(target).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(ConfigError)
    expect((error as ConfigError).position).toBeUndefined()
  })

  it('rejects unsafe YAML tags and excessive alias counts with positions', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue(
      'template: !!js/function "function() { return 1 }"\n',
    )
    const tagError = await getConfigFile(target).catch(
      (error: unknown) => error,
    )
    expect(tagError).toBeInstanceOf(ConfigError)
    expect((tagError as ConfigError).position?.line).toBe(1)

    const excessiveAliases = `base: &a value\nlist:\n${Array.from(
      { length: 26 },
      () => '  - *a',
    ).join('\n')}\n`
    vi.mocked(getConfigFileFromRepo).mockResolvedValue(excessiveAliases)
    const aliasError = await getConfigFile(target).catch(
      (error: unknown) => error,
    )
    expect(aliasError).toBeInstanceOf(ConfigError)
    expect((aliasError as ConfigError).message).toContain('maxAliases')
    expect((aliasError as ConfigError).position?.line).toBe(28)
  })

  it('names the source of invalid JSON without inventing a line number', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue('{')
    const error = await getConfigFile({
      ...target,
      filepath: 'config.json',
    }).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(ConfigError)
    expect((error as ConfigError).message).toContain('.github/config.json')
    expect((error as ConfigError).position).toBeUndefined()
  })

  it('reports invalid inheritance with the source and schema issue', async () => {
    vi.mocked(getConfigFileFromRepo).mockResolvedValue(
      '_extends:\n  from: ""\n',
    )
    await expect(getConfigFile(target)).rejects.toThrow(
      "'from' must not be blank",
    )
  })
})
