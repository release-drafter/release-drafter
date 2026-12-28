import { readFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { resolve } from 'node:path'
import { precompile } from '@ark/aot/unplugin'
import {
  defaultClientConditions,
  defaultServerConditions,
  type ViteUserConfig,
} from 'vite-plus'
import { thirdPartyNoticesPlugin } from './src/scripts/third-party-notices.ts'

const WORKSPACE_SOURCE_CONDITION = 'release-drafter-source'

export const workspaceSourceResolveConfig = {
  resolve: {
    conditions: [WORKSPACE_SOURCE_CONDITION, ...defaultClientConditions],
  },
  environments: {
    ssr: {
      resolve: {
        conditions: [WORKSPACE_SOURCE_CONDITION, ...defaultServerConditions],
      },
    },
  },
} as const

type ExportEntry = Record<string, unknown> | string | null

const derivePackEntries = (
  workspaceRoot: string,
  manifest: {
    exports?: Record<string, ExportEntry>
    bin?: Record<string, string> | string
  },
): Record<string, string> => {
  const entries: Record<string, string> = {}
  for (const target of Object.values(manifest.exports ?? {})) {
    if (!target || typeof target !== 'object') continue
    const sourcePath = target[WORKSPACE_SOURCE_CONDITION]
    if (typeof sourcePath !== 'string') continue
    const entryName = sourcePath.replace(/^\.\/src\//, '').replace(/\.ts$/, '')
    entries[entryName] = resolve(workspaceRoot, sourcePath)
  }
  const binTargets =
    typeof manifest.bin === 'string'
      ? [manifest.bin]
      : Object.values(manifest.bin ?? {})
  for (const binTarget of binTargets) {
    const entryName = binTarget
      .replace(/^(?:\.\/)?dist\//, '')
      .replace(/\.js$/, '')
    entries[entryName] = resolve(workspaceRoot, `src/${entryName}.ts`)
  }
  if (Object.keys(entries).length === 0) {
    entries.index = resolve(workspaceRoot, 'src/index.ts')
  }
  return entries
}

export const createWorkspaceConfig = (workspaceRoot: string) => {
  const workspaceManifest = JSON.parse(
    readFileSync(resolve(workspaceRoot, 'package.json'), 'utf8'),
  ) as {
    name?: unknown
    version?: unknown
    dependencies?: Record<string, unknown>
    exports?: Record<string, ExportEntry>
    bin?: Record<string, string> | string
  }
  const workspaceVersion = workspaceManifest.version
  if (typeof workspaceVersion !== 'string')
    throw new Error('workspace package version is required')
  const packageName = workspaceManifest.name
  if (typeof packageName !== 'string')
    throw new Error('workspace package name is required')
  const workspaceRuntimeDependencies = new Set(
    Object.keys(workspaceManifest.dependencies ?? {}),
  )
  const isWorkspaceRuntimeDependency = (id: string) =>
    [...workspaceRuntimeDependencies].some(
      (dependency) => id === dependency || id.startsWith(`${dependency}/`),
    )
  const declarationEntries =
    packageName === 'release-drafter' ? ['src/index.ts'] : undefined

  const entries = derivePackEntries(workspaceRoot, workspaceManifest)

  return {
    root: workspaceRoot,
    run: {
      tasks: {
        build: {
          command: 'vp pack',
          cache: {
            input: [
              { auto: true },
              '!dist',
              '!dist/**',
              '!THIRD_PARTY_NOTICES',
              { pattern: '!node_modules/.vite-temp/**', base: 'workspace' },
              { pattern: '!node_modules/.cache/**', base: 'workspace' },
            ],
            output:
              packageName === 'release-drafter'
                ? ['dist/**', 'THIRD_PARTY_NOTICES']
                : ['dist/**'],
          },
        },
      },
    },
    pack: {
      cwd: workspaceRoot,
      entry: entries,
      plugins:
        packageName === 'release-drafter'
          ? [
              precompile.rolldown(),
              thirdPartyNoticesPlugin({
                outputPath: resolve(workspaceRoot, 'THIRD_PARTY_NOTICES'),
              }),
            ]
          : undefined,
      define:
        packageName === 'release-drafter'
          ? { __RELEASE_DRAFTER_VERSION__: JSON.stringify(workspaceVersion) }
          : undefined,
      format: ['esm'],
      platform: 'node',
      target: 'node24',
      clean: true,
      deps:
        packageName === 'release-drafter' ? { onlyBundle: false } : undefined,
      minify: false,
      sourcemap: false,
      outDir: resolve(workspaceRoot, 'dist'),
      tsconfig: resolve(workspaceRoot, 'tsconfig.build.json'),
      dts: {
        cwd: workspaceRoot,
        tsconfig: resolve(workspaceRoot, 'tsconfig.build.json'),
        entry: declarationEntries,
        sourcemap: false,
      },
      inputOptions: {
        resolve: {
          conditionNames: [
            WORKSPACE_SOURCE_CONDITION,
            'node',
            'import',
            'default',
          ],
        },
        external: (id) =>
          id.startsWith('node:') ||
          builtinModules.includes(id) ||
          isWorkspaceRuntimeDependency(id) ||
          (packageName !== 'release-drafter' &&
            id.startsWith('@release-drafter/')),
      },
      outputOptions: {
        entryFileNames: '[name].js',
        ...(packageName === 'release-drafter'
          ? {
              chunkFileNames: 'chunks/[name]-[hash].js',
              codeSplitting: true,
              comments: false,
            }
          : {}),
      },
      hooks: {
        'build:done': async () => {
          if (packageName === 'release-drafter') {
            const { chmod } = await import('node:fs/promises')
            await chmod(resolve(workspaceRoot, 'dist/cli.js'), 0o755)
          }
        },
      },
    },
    resolve: {
      conditions: [...workspaceSourceResolveConfig.resolve.conditions],
    },
    environments: {
      ssr: {
        resolve: {
          conditions: [
            ...workspaceSourceResolveConfig.environments.ssr.resolve.conditions,
          ],
        },
      },
    },
    test: {
      include: ['src/**/*.test.ts'],
      testTimeout: 60000,
      coverage: {
        enabled: true,
        reporter: ['json-summary'],
        include: ['src/**/*.ts'],
        exclude: ['src/**/*.test.ts', 'src/**/*.generated.ts'],
      },
    },
  } satisfies ViteUserConfig
}
