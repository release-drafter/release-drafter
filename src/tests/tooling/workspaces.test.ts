import { execFile, execFileSync, spawnSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vite-plus/test'
import { load as parseYaml } from 'js-yaml'
import {
  actionInputNames as autolabelerInputNames,
  actionOutputNames as autolabelerOutputNames,
} from '#gh-actions/autolabeler/action-metadata.ts'
import {
  actionInputNames as checkPrInputNames,
  actionOutputNames as checkPrOutputNames,
} from '#gh-actions/check-pr/action-metadata.ts'
import {
  actionInputNames as commentInputNames,
  actionOutputNames as commentOutputNames,
} from '#gh-actions/comment/action-metadata.ts'
import {
  actionInputNames as drafterInputNames,
  actionOutputNames as drafterOutputNames,
} from '#gh-actions/drafter/action-metadata.ts'
import { actionManifests } from '#src/scripts/action-metadata-config.ts'
import {
  collectPackageFailures,
  collectWorkflowFailures,
} from '#src/scripts/guard-packages.ts'
import { runCi, shouldCleanNodeModules } from '#src/scripts/run-ci.ts'
import { syncWorkspaceVersions } from '#src/scripts/sync-workspace-versions.ts'
import { publicPackageConfig } from '../../../packages/release-drafter/vite.config.ts'
import repositoryConfig from '../../../vite.config.ts'
import { createWorkspaceConfig } from '../../../vite.workspace.config.ts'

describe('workspace foundation', () => {
  it('loads the public package config from the repository root with package-local paths', () => {
    const root = resolve('packages/release-drafter')
    const manifest = JSON.parse(
      readFileSync(join(root, 'package.json'), 'utf8'),
    )

    expect(publicPackageConfig.root).toBe(root)
    expect(publicPackageConfig.pack).toMatchObject({
      cwd: root,
      entry: {
        index: join(root, 'src/index.ts'),
        cli: join(root, 'src/cli.ts'),
      },
      outDir: join(root, 'dist'),
      tsconfig: join(root, 'tsconfig.build.json'),
      dts: { cwd: root, tsconfig: join(root, 'tsconfig.build.json') },
      define: { __RELEASE_DRAFTER_VERSION__: JSON.stringify(manifest.version) },
    })
  })

  it('keeps package entrypoints and runtime dependencies independent in the same process', () => {
    const core = createWorkspaceConfig(resolve('packages/core'))
    const actions = createWorkspaceConfig(resolve('packages/gh-actions'))

    expect(core.pack.entry).toEqual({
      index: resolve('packages/core/src/index.ts'),
      'adapter/index': resolve('packages/core/src/adapter/index.ts'),
    })
    expect(actions.pack.entry).toEqual({
      index: resolve('packages/gh-actions/src/index.ts'),
      'drafter/index': resolve('packages/gh-actions/src/drafter/index.ts'),
      'autolabeler/index': resolve(
        'packages/gh-actions/src/autolabeler/index.ts',
      ),
      'check-pr/index': resolve('packages/gh-actions/src/check-pr/index.ts'),
      'comment/index': resolve('packages/gh-actions/src/comment/index.ts'),
      config: resolve('packages/gh-actions/src/config.ts'),
    })
    expect(core.pack.inputOptions.external('arktype')).toBe(true)
    expect(publicPackageConfig.pack.inputOptions.external('arktype')).toBe(
      false,
    )
    expect(core.pack.inputOptions.external('@octokit/core')).toBe(false)
    expect(
      publicPackageConfig.pack.inputOptions.external('@octokit/core'),
    ).toBe(true)
    expect(core.pack.define).toBeUndefined()
    expect(actions.pack.define).toBeUndefined()
  })

  it('caches both dist and THIRD_PARTY_NOTICES in the public package build task', () => {
    expect(publicPackageConfig.run.tasks.build.cache.output).toEqual([
      'dist/**',
      'THIRD_PARTY_NOTICES',
    ])
    expect(publicPackageConfig.run.tasks.build.cache.input).toContain(
      '!THIRD_PARTY_NOTICES',
    )
    expect(
      publicPackageConfig.pack.plugins?.some(
        (plugin) =>
          typeof plugin === 'object' &&
          plugin !== null &&
          'name' in plugin &&
          plugin.name === 'release-drafter:third-party-notices',
      ),
    ).toBe(true)
  })

  it('regenerates missing Action manifests from authored templates', () => {
    const root = mkdtempSync(join(tmpdir(), 'action-metadata-'))
    try {
      cpSync(
        'src/scripts/action-metadata',
        join(root, 'src/scripts/action-metadata'),
        {
          recursive: true,
        },
      )
      for (const directory of [
        'drafter',
        'autolabeler',
        'check-pr',
        'comment',
      ]) {
        mkdirSync(join(root, directory))
      }
      execFileSync(
        process.execPath,
        [resolve('src/scripts/action-metadata.ts')],
        {
          cwd: root,
        },
      )
      for (const metadata of Object.values(actionManifests)) {
        for (const path of metadata.paths) {
          expect(parseYaml(readFileSync(join(root, path), 'utf8'))).toEqual(
            parseYaml(readFileSync(path, 'utf8')),
          )
        }
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('preserves action compatibility metadata', () => {
    type ActionMetadata = Record<string, unknown> & {
      runs: Record<string, unknown>
      inputs: Record<string, unknown>
      outputs?: Record<string, unknown>
    }
    const readAction = (path: string) =>
      parseYaml(readFileSync(path, 'utf8')) as ActionMetadata
    const rootAction = readAction('action.yml')
    const drafterAction = readAction('drafter/action.yml')
    const autolabelerAction = readAction('autolabeler/action.yml')
    const checkPrAction = readAction('check-pr/action.yml')
    const commentAction = readAction('comment/action.yml')
    const normalizeMain = (metadata: ActionMetadata) => ({
      ...metadata,
      runs: { ...metadata.runs, main: '<normalized>' },
    })

    expect(normalizeMain(rootAction)).toEqual(normalizeMain(drafterAction))
    expect(rootAction.runs).toMatchObject({
      using: 'node24',
      main: 'dist/actions/drafter/run.js',
    })
    expect(drafterAction.runs).toMatchObject({
      using: 'node24',
      main: '../dist/actions/drafter/run.js',
    })
    expect(autolabelerAction.runs).toMatchObject({
      using: 'node24',
      main: '../dist/actions/autolabeler/run.js',
    })
    expect(checkPrAction.runs).toMatchObject({
      using: 'node24',
      main: '../dist/actions/check-pr/run.js',
    })
    expect(commentAction.runs).toMatchObject({
      using: 'node24',
      main: '../dist/actions/comment/run.js',
    })
    expect(rootAction.inputs.from).toMatchObject({ required: false })
    expect(rootAction.inputs).toEqual(actionManifests.drafter.inputs)
    expect(rootAction.outputs).toEqual(actionManifests.drafter.outputs)
    expect(autolabelerAction.inputs).toEqual(actionManifests.autolabeler.inputs)
    expect(autolabelerAction.outputs).toEqual(
      actionManifests.autolabeler.outputs,
    )
    expect(checkPrAction.inputs).toEqual(actionManifests.checkPr.inputs)
    expect(checkPrAction.outputs).toEqual(actionManifests.checkPr.outputs)
    expect(commentAction.inputs).toEqual(actionManifests.comment.inputs)
    expect(commentAction.outputs).toEqual(actionManifests.comment.outputs)
    expect(Object.keys(rootAction.inputs).sort()).toEqual(
      [...drafterInputNames].sort(),
    )
    expect(Object.keys(rootAction.outputs ?? {}).sort()).toEqual(
      [...drafterOutputNames].sort(),
    )
    expect(Object.keys(autolabelerAction.inputs).sort()).toEqual(
      [...autolabelerInputNames].sort(),
    )
    expect(Object.keys(autolabelerAction.outputs ?? {}).sort()).toEqual(
      [...autolabelerOutputNames].sort(),
    )
    expect(Object.keys(checkPrAction.inputs).sort()).toEqual(
      [...checkPrInputNames].sort(),
    )
    expect(Object.keys(checkPrAction.outputs ?? {}).sort()).toEqual(
      [...checkPrOutputNames].sort(),
    )
    expect(Object.keys(commentAction.inputs).sort()).toEqual(
      [...commentInputNames].sort(),
    )
    expect(Object.keys(commentAction.outputs ?? {}).sort()).toEqual(
      [...commentOutputNames].sort(),
    )
  })

  it('routes Action input and output access through metadata contracts', () => {
    const sourceDirectory = 'packages/gh-actions/src'
    const contractPath = join(sourceDirectory, 'common/action-contract.ts')
    const directAccess = /\bcore\.(?:getInput|setOutput)\s*\(/u
    const offenders = readdirSync(sourceDirectory, {
      recursive: true,
      encoding: 'utf8',
    })
      .filter((path) => path.endsWith('.ts') && !path.endsWith('.test.ts'))
      .map((path) => join(sourceDirectory, path))
      .filter(
        (path) =>
          path !== contractPath &&
          directAccess.test(readFileSync(path, 'utf8')),
      )

    expect(offenders).toEqual([])
  })

  it('keeps TypeScript scripts directly parseable by Node without compilation', async () => {
    const execFileAsync = promisify(execFile)
    const scripts = readdirSync('src/scripts')
      .filter((path) => path.endsWith('.ts'))
      .sort()
    expect(scripts.length).toBeGreaterThan(0)

    await Promise.all(
      scripts.map((script) =>
        execFileAsync(
          process.execPath,
          ['--check', join('src/scripts', script)],
          {
            encoding: 'utf8',
          },
        ),
      ),
    )
  })

  // Reproduce partial bot upgrades against the Vite+ toolchain pin guard.
  // Vite+ metadata is the compatibility contract, not the independently latest
  // component versions. Each case changes only one declaration.
  const createToolchainPinFixture = () => {
    const root = mkdtempSync(join(tmpdir(), 'toolchain-pins-'))
    const manifest = {
      version: '1.0.0',
      private: true,
      engines: { node: '^24.16.0 || >=26.0.0' },
      devDependencies: {
        'vite-plus': '1.2.0',
        vitest: '5.0.1',
        '@vitest/coverage-v8': '5.0.1',
      } as Record<string, string>,
      overrides: {
        vite: 'npm:@voidzero-dev/vite-plus-core@8.2.1000',
        vitest: '5.0.1',
      } as Record<string, string>,
    }
    const workspace = {
      name: 'example',
      version: '1.0.0',
      private: true,
      engines: { node: '^24.16.0 || >=26.0.0' },
      devDependencies: { 'vite-plus': '1.2.0' },
    }
    for (const path of [
      '.github/workflows',
      'packages/example',
      'node_modules/vite-plus',
    ]) {
      mkdirSync(join(root, path), { recursive: true })
    }
    const write = (path: string, contents: object) =>
      writeFileSync(join(root, path), JSON.stringify(contents))
    write('package.json', manifest)
    write('packages/example/package.json', workspace)
    write('node_modules/vite-plus/package.json', {
      version: '1.2.0',
      dependencies: manifest.overrides,
    })
    return { root, manifest, workspace, write }
  }

  it.each([
    { field: 'devDependencies', name: 'vite-plus', value: '1.3.0' },
    {
      field: 'overrides',
      name: 'vite',
      value: 'npm:@voidzero-dev/vite-plus-core@8.3.0',
    },
    { field: 'overrides', name: 'vitest', value: '5.0.2' },
    { field: 'devDependencies', name: 'vitest', value: '5.0.2' },
    { field: 'devDependencies', name: '@vitest/coverage-v8', value: '5.0.2' },
    { field: 'workspace', name: 'vite-plus', value: '1.1.0' },
  ])(
    'blocks an independent $field ($name) upgrade in collectPackageFailures',
    ({ field, name, value }) => {
      const { root, manifest, workspace, write } = createToolchainPinFixture()
      try {
        // The aligned fixture must pass so an unrelated setup failure cannot
        // make the rejection assertion a false positive.
        expect(collectPackageFailures(root)).toEqual([])
        if (field === 'workspace') {
          workspace.devDependencies['vite-plus'] = value
          write('packages/example/package.json', workspace)
        } else {
          manifest[field as 'devDependencies' | 'overrides'][name] = value
          write('package.json', manifest)
        }
        expect(collectPackageFailures(root)).toEqual([
          expect.stringContaining(
            `${name}${field === 'overrides' ? ' override' : ''} must match Vite+ 1.2.0`,
          ),
        ])
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    },
  )

  it('wires check:packages through vp run to reject drifted pins', () => {
    const { root, manifest, write } = createToolchainPinFixture()
    const runGuard = () =>
      spawnSync(resolve('node_modules/.bin/vp'), ['run', 'check:packages'], {
        cwd: root,
        encoding: 'utf8',
      })
    try {
      const task = repositoryConfig.run?.tasks?.['check:packages']
      if (
        !task ||
        typeof task !== 'object' ||
        !('command' in task) ||
        typeof task.command !== 'string'
      ) {
        throw new Error('check:packages must define the package guard command')
      }
      writeFileSync(
        join(root, 'vite.config.ts'),
        `export default ${JSON.stringify({
          run: {
            tasks: {
              'check:packages': {
                ...task,
                command: task.command.replace(
                  'src/scripts/guard-packages.ts',
                  JSON.stringify(resolve('src/scripts/guard-packages.ts')),
                ),
              },
            },
          },
        })}`,
      )
      expect(runGuard().status).toBe(0)
      manifest.devDependencies['vite-plus'] = '1.3.0'
      write('package.json', manifest)
      const result = runGuard()
      expect(result.status).toBe(1)
      expect(result.stdout + result.stderr).toContain(
        'vite-plus must match Vite+ 1.2.0',
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('rejects workspace packages whose engines.node drifts across packages', () => {
    const root = mkdtempSync(join(tmpdir(), 'engines-guard-'))
    try {
      for (const path of [
        '.github/workflows',
        'packages/alpha',
        'packages/beta',
        'node_modules/vite-plus',
      ]) {
        mkdirSync(join(root, path), { recursive: true })
      }
      const overrides = {
        vite: 'npm:@voidzero-dev/vite-plus-core@8.2.1000',
        vitest: '5.0.1',
      }
      writeFileSync(
        join(root, 'package.json'),
        JSON.stringify({
          version: '1.0.0',
          private: true,
          engines: { node: '^24.16.0 || >=26.0.0' },
          devDependencies: {
            'vite-plus': '1.2.0',
            vitest: '5.0.1',
            '@vitest/coverage-v8': '5.0.1',
          },
          overrides,
        }),
      )
      writeFileSync(
        join(root, 'packages/alpha/package.json'),
        JSON.stringify({
          name: '@release-drafter/alpha',
          version: '1.0.0',
          private: true,
          engines: { node: '>=24.16.0' },
          devDependencies: { 'vite-plus': '1.2.0' },
        }),
      )
      writeFileSync(
        join(root, 'packages/beta/package.json'),
        JSON.stringify({
          name: '@release-drafter/beta',
          version: '1.0.0',
          private: true,
          engines: { node: '>=24.0.0' },
          devDependencies: { 'vite-plus': '1.2.0' },
        }),
      )
      writeFileSync(
        join(root, 'node_modules/vite-plus/package.json'),
        JSON.stringify({ version: '1.2.0', dependencies: overrides }),
      )

      expect(collectPackageFailures(root)).toEqual([
        '@release-drafter/beta engines.node >=24.0.0 must match workspace engines.node >=24.16.0',
      ])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('rejects npm publication from .yaml workflows', () => {
    const fixtureRoot = mkdtempSync(
      join(tmpdir(), 'release-drafter-workflows-'),
    )
    try {
      mkdirSync(join(fixtureRoot, '.github/workflows'), { recursive: true })
      writeFileSync(
        join(fixtureRoot, '.github/workflows/publish.yaml'),
        'name: publish\nsteps:\n  - run: npm --workspace release-drafter publish\n',
      )

      expect(collectWorkflowFailures(fixtureRoot)).toEqual([
        'publish.yaml must not enable npm publication',
      ])
    } finally {
      rmSync(fixtureRoot, { force: true, recursive: true })
    }
  })

  it('allows npm publication only from the dedicated workflow', () => {
    const fixtureRoot = mkdtempSync(
      join(tmpdir(), 'release-drafter-workflows-'),
    )
    try {
      mkdirSync(join(fixtureRoot, '.github/workflows'), { recursive: true })
      writeFileSync(
        join(fixtureRoot, '.github/workflows/npm-publish.yml'),
        'name: publish\njobs:\n  publish:\n    steps:\n      - run: npm publish\n',
      )

      expect(collectWorkflowFailures(fixtureRoot)).toEqual([])
    } finally {
      rmSync(fixtureRoot, { force: true, recursive: true })
    }
  })

  it('requires every setup-node step to use the repository Node version', () => {
    const fixtureRoot = mkdtempSync(
      join(tmpdir(), 'release-drafter-workflows-'),
    )
    try {
      mkdirSync(join(fixtureRoot, '.github/workflows'), { recursive: true })
      writeFileSync(
        join(fixtureRoot, '.github/workflows/node.yaml'),
        `
          jobs:
            build:
              steps:
                - uses: actions/setup-node@v6
                  with:
                    node-version-file: .node-version
                - uses: actions/setup-node@v6
        `,
      )

      expect(collectWorkflowFailures(fixtureRoot)).toEqual([
        'node.yaml setup-node step build/2 must select Node through .node-version',
      ])
    } finally {
      rmSync(fixtureRoot, { force: true, recursive: true })
    }
  })

  it('requires setup-vp to use repository pins without version overrides', () => {
    const fixtureRoot = mkdtempSync(
      join(tmpdir(), 'release-drafter-workflows-'),
    )
    try {
      mkdirSync(join(fixtureRoot, '.github/workflows'), { recursive: true })
      writeFileSync(
        join(fixtureRoot, '.github/workflows/vp.yml'),
        `
jobs:
  build:
    steps:
      - uses: voidzero-dev/setup-vp@pinned
        with:
          version-file: package.json
          node-version-file: .node-version
      - uses: voidzero-dev/setup-vp@pinned
        with:
          version-file: package.json
          node-version-file: .node-version
          node-version: '26'
      - uses: voidzero-dev/setup-vp@pinned
        with:
          node-version-file: .node-version
          version: latest
`,
      )
      expect(collectWorkflowFailures(fixtureRoot)).toEqual([
        'vp.yml setup-vp step build/2 must select Node through .node-version',
        'vp.yml setup-vp step build/3 must select Vite+ through package.json',
      ])
    } finally {
      rmSync(fixtureRoot, { force: true, recursive: true })
    }
  })

  it('synchronizes every workspace manifest to the root version', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'release-drafter-versions-'))
    try {
      writeFileSync(
        join(fixtureRoot, 'package.json'),
        JSON.stringify({ name: '@release-drafter/root', version: '8.1.0' }),
      )
      for (const directory of ['cli', 'core', 'release-drafter']) {
        const workspace = join(fixtureRoot, 'packages', directory)
        mkdirSync(workspace, { recursive: true })
        writeFileSync(
          join(workspace, 'package.json'),
          JSON.stringify({ name: directory, version: '0.0.1' }),
        )
      }
      mkdirSync(join(fixtureRoot, 'packages/cli/src'), { recursive: true })
      writeFileSync(
        join(fixtureRoot, 'packages/cli/src/index.ts'),
        "export const CLI_VERSION = '0.0.1'\n",
      )

      expect(syncWorkspaceVersions(fixtureRoot)).toBe('8.1.0')
      for (const directory of ['cli', 'core', 'release-drafter']) {
        expect(
          JSON.parse(
            readFileSync(
              join(fixtureRoot, 'packages', directory, 'package.json'),
              'utf8',
            ),
          ),
        ).toMatchObject({ version: '8.1.0' })
      }
      expect(
        readFileSync(join(fixtureRoot, 'packages/cli/src/index.ts'), 'utf8'),
      ).toBe("export const CLI_VERSION = '8.1.0'\n")
    } finally {
      rmSync(fixtureRoot, { force: true, recursive: true })
    }
  })

  it('removes node_modules after runCi only under Renovate postUpgradeTasks even on failure', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'run-ci-cleanup-'))
    const nodeModulesDir = join(fixtureRoot, 'node_modules')
    try {
      mkdirSync(nodeModulesDir, { recursive: true })
      expect(shouldCleanNodeModules({})).toBe(false)
      expect(
        runCi({
          command: `${JSON.stringify(process.execPath)} -e "process.exit(0)"`,
          cwd: fixtureRoot,
          env: { PATH: process.env.PATH },
        }),
      ).toBe(0)
      expect(readdirSync(fixtureRoot)).toContain('node_modules')

      expect(
        shouldCleanNodeModules({
          RENOVATE_POST_UPGRADE_COMMAND_DATA_FILE: '/tmp/data.tmp',
        }),
      ).toBe(true)
      expect(
        runCi({
          command: `${JSON.stringify(process.execPath)} -e "process.exit(1)"`,
          cwd: fixtureRoot,
          env: {
            PATH: process.env.PATH,
            RENOVATE_POST_UPGRADE_COMMAND_DATA_FILE: '/tmp/data.tmp',
          },
        }),
      ).toBe(1)
      expect(readdirSync(fixtureRoot)).not.toContain('node_modules')
    } finally {
      rmSync(fixtureRoot, { force: true, recursive: true })
    }
  })
})
