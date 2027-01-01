import { resolve } from 'node:path'
import { build } from 'vite-plus'
import { describe, expect, it } from 'vite-plus/test'

const repositoryRoot = resolve(import.meta.dirname, '../../..')

const FORBIDDEN_PACKAGES = [
  'undici',
  '@actions/github',
  '@actions/http-client',
  'tunnel',
  '@actions/exec',
  '@actions/io',
] as const

const extractPackageName = (moduleId: string): string | undefined => {
  const normalized = moduleId.replaceAll('\\', '/')
  const match = normalized.match(
    /(?:^|.*\/)node_modules\/(@[^/]+\/[^/]+|[^/]+)\//,
  )
  return match?.[1]
}

describe('bundled Action dependency graph', () => {
  it('excludes undici, @actions/github, and unused @actions/core sub-packages', async () => {
    const result = await build({
      configFile: resolve(repositoryRoot, 'vite.config.ts'),
      logLevel: 'silent',
      build: { write: false },
    })
    const outputs = Array.isArray(result) ? result : [result]
    const bundledPackages = new Set<string>()
    const actionsCoreFiles = new Set<string>()
    const chunkNames: string[] = []
    let noticesSource: string | undefined

    for (const output of outputs) {
      if (!('output' in output)) continue
      for (const chunk of output.output) {
        if (
          chunk.type === 'asset' &&
          chunk.fileName === 'THIRD_PARTY_NOTICES' &&
          typeof chunk.source === 'string'
        ) {
          noticesSource = chunk.source
          continue
        }
        if (chunk.type !== 'chunk') continue
        if (chunk.fileName.startsWith('chunks/')) {
          chunkNames.push(chunk.fileName)
        }
        for (const id of chunk.moduleIds) {
          const pkg = extractPackageName(id)
          if (pkg) bundledPackages.add(pkg)
          const normalized = id.replaceAll('\\', '/')
          const coreMatch = normalized.match(
            /(?:^|.*\/)node_modules\/@actions\/core\/(.+)$/,
          )
          if (coreMatch?.[1]) actionsCoreFiles.add(coreMatch[1])
        }
      }
    }

    expect(
      FORBIDDEN_PACKAGES.filter((pkg) => bundledPackages.has(pkg)),
    ).toEqual([])
    expect([...actionsCoreFiles].sort()).toEqual([
      'lib/command.js',
      'lib/core.js',
      'lib/file-command.js',
      'lib/utils.js',
    ])
    const allowedChunkNames = new Set([
      'chunks/core.js',
      'chunks/gh-actions.js',
      'chunks/github-adapter.js',
      'chunks/shared.js',
      'chunks/vendor.js',
    ])
    expect(chunkNames.length).toBeGreaterThan(0)
    expect(chunkNames.filter((name) => !allowedChunkNames.has(name))).toEqual(
      [],
    )
    expect(noticesSource).toBeDefined()
    for (const pkg of bundledPackages) {
      if (pkg.startsWith('@release-drafter/')) continue
      expect(noticesSource).toContain(`\n${pkg} (`)
    }
  })
})
