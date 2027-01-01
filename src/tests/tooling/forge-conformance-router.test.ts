import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vite-plus/test'
import {
  emitForgeConformanceDecision,
  FORGE_CONFORMANCE_PATHSPECS,
  type ForgeConformanceEnvironment,
  type GitRunner,
  routeForgeConformance,
} from '#src/scripts/forge-conformance-router.ts'

const baseEnvironment: ForgeConformanceEnvironment = {
  EVENT_NAME: 'pull_request',
  PR_BASE_SHA: 'abc123',
  PUSH_BEFORE_SHA: '',
}

const result = (
  status: number | null,
  error?: Error,
): ReturnType<GitRunner> => ({
  status,
  stdout: '',
  ...(error ? { error } : {}),
})

const gitRunner = (...statuses: Array<number | null>) => {
  const run = vi.fn<GitRunner>()
  for (const status of statuses) run.mockReturnValueOnce(result(status))
  return run
}

describe('forge conformance router', () => {
  it('routes pull request and push diffs', () => {
    const pushEnv: ForgeConformanceEnvironment = {
      ...baseEnvironment,
      EVENT_NAME: 'push',
      PR_BASE_SHA: '',
      PUSH_BEFORE_SHA: 'def456',
    }
    for (const [environment, statuses, shouldRun] of [
      [baseEnvironment, [0, 1], true],
      [baseEnvironment, [0, 0, 0], false],
      [pushEnv, [0, 1], true],
      [pushEnv, [0, 0, 0], false],
    ] as const) {
      expect(
        routeForgeConformance(environment, gitRunner(...statuses)),
      ).toMatchObject({ shouldRun })
    }
  })

  it('routes targeted ci/* branch pushes and PR branches without weakening automatic or fail-open coverage', () => {
    for (const [branch, forges] of [
      ['ci/gitlab-warm-start', ['gitlab']],
      ['ci/Gitea-Forgejo-merge-base', ['gitea', 'forgejo']],
    ] as const) {
      const pushGit = gitRunner()
      expect(
        routeForgeConformance(
          {
            ...baseEnvironment,
            EVENT_NAME: 'push',
            PR_BASE_SHA: '',
            PUSH_BEFORE_SHA: 'def456',
            REF_NAME: branch,
          },
          pushGit,
        ),
      ).toEqual({
        shouldRun: true,
        reason: `branch ${branch} targets ${forges.join(', ')}`,
        forges: [...forges],
      })
      expect(pushGit).not.toHaveBeenCalled()

      expect(
        routeForgeConformance(
          { ...baseEnvironment, HEAD_REF: branch, REF_NAME: '1/merge' },
          gitRunner(0, 0, 0),
        ),
      ).toEqual({
        shouldRun: true,
        reason: `branch ${branch} targets ${forges.join(', ')}`,
        forges: [...forges],
      })
    }

    const skipPushGit = gitRunner()
    expect(
      routeForgeConformance(
        {
          ...baseEnvironment,
          EVENT_NAME: 'push',
          PR_BASE_SHA: '',
          PUSH_BEFORE_SHA: 'def456',
          REF_NAME: 'ci/actionlint-annotations',
        },
        skipPushGit,
      ),
    ).toEqual({
      shouldRun: false,
      reason:
        'branch ci/actionlint-annotations does not name a conformance forge',
    })
    expect(skipPushGit).not.toHaveBeenCalled()

    for (const branch of [
      'ci/gitlab-warm-start',
      'ci/actionlint-annotations',
    ]) {
      expect(
        routeForgeConformance(
          { ...baseEnvironment, HEAD_REF: branch },
          gitRunner(0, 1),
        ),
      ).toEqual({ shouldRun: true, reason: 'relevant files changed' })
    }

    for (const branch of ['ci/actionlint-annotations', 'fix/gitlab-startup']) {
      expect(
        routeForgeConformance(
          { ...baseEnvironment, HEAD_REF: branch },
          gitRunner(0, 0, 0),
        ),
      ).toEqual({
        shouldRun: false,
        reason: 'no relevant files or dependencies changed',
      })
    }

    expect(
      routeForgeConformance(
        { ...baseEnvironment, HEAD_REF: 'ci/gitlab-startup', PR_BASE_SHA: '' },
        gitRunner(),
      ),
    ).toMatchObject({
      shouldRun: true,
      warning: expect.stringContaining('Base SHA is missing or zero'),
    })
  })

  it('fails open for missing, zero, or errored git diff checks', () => {
    for (const baseSha of ['', '0'.repeat(40)]) {
      const runGit = gitRunner()
      expect(
        routeForgeConformance(
          { ...baseEnvironment, PR_BASE_SHA: baseSha },
          runGit,
        ),
      ).toMatchObject({
        shouldRun: true,
        warning: expect.stringContaining('Base SHA is missing or zero'),
      })
      expect(runGit).not.toHaveBeenCalled()
    }

    for (const [statuses, expectedWarning] of [
      [[2], 'Base SHA is invalid'],
      [[0, 2], 'git diff failed with status 2'],
      [[0, null], 'git diff failed to execute'],
    ] as const) {
      expect(
        routeForgeConformance(baseEnvironment, gitRunner(...statuses)),
      ).toMatchObject({
        shouldRun: true,
        reason: 'changed-file detection failed open',
        warning: expect.stringContaining(expectedWarning),
      })
    }
  })

  it('uses the exact fixed git pathspec arguments without a shell', () => {
    const runGit = gitRunner(0, 0, 0)

    routeForgeConformance(baseEnvironment, runGit)

    expect(runGit).toHaveBeenNthCalledWith(1, 'git', [
      'cat-file',
      '-e',
      'abc123^{commit}',
    ])
    expect(runGit).toHaveBeenNthCalledWith(2, 'git', [
      'diff',
      '--quiet',
      '--no-renames',
      'abc123',
      'HEAD',
      '--',
      ...FORGE_CONFORMANCE_PATHSPECS,
    ])
    expect(FORGE_CONFORMANCE_PATHSPECS).not.toContain('package-lock.json')
    expect(FORGE_CONFORMANCE_PATHSPECS).not.toContain(
      ':(glob)packages/*/package.json',
    )
    expect(FORGE_CONFORMANCE_PATHSPECS).toContain(':(glob)packages/core/src/**')
    expect(FORGE_CONFORMANCE_PATHSPECS).toContain(
      ':(glob)packages/gitlab-adapter/src/**',
    )
    expect(FORGE_CONFORMANCE_PATHSPECS).not.toContain(
      'packages/gh-actions/package.json',
    )
  })

  describe('lockfile dependency routing', () => {
    const lockfile = () => ({
      lockfileVersion: 3,
      packages: {
        '': {
          devDependencies: {
            'vite-plus': '^1',
            vitest: '^4',
            vite: '^8',
            testcontainers: '^12',
            biome: '^2',
          },
        },
        ...Object.fromEntries(
          [
            'core',
            'release-drafter',
            'github-adapter',
            'rest-adapter',
            'gitlab-adapter',
          ].map((name) => [
            `packages/${name}`,
            { dependencies: { shared: '^1' } },
          ]),
        ),
        'packages/gh-actions': { devDependencies: { webhooks: '^1' } },
        'node_modules/webhooks': { version: '1.0.0', dev: true },
        'node_modules/vite-plus': {
          version: '1.0.0',
          dependencies: { vitest: '^4' },
        },
        'node_modules/vitest': { version: '4.0.0' },
        'node_modules/vite': { version: '8.0.0' },
        'node_modules/@vitest/coverage-v8': { version: '4.0.0' },
        'node_modules/biome': { version: '2.0.0' },
        'node_modules/testcontainers': { version: '12.0.0' },
        'node_modules/shared': {
          version: '1.0.0',
          dependencies: { transitive: '^1' },
        },
        'node_modules/transitive': { version: '1.0.0' },
      } as Record<string, Record<string, unknown>>,
    })
    const pkg = (lock: ReturnType<typeof lockfile>, name: string) => {
      const entry = lock.packages[name]
      if (!entry) throw new Error(`Missing lockfile package: ${name}`)
      return entry
    }
    const routeLocks = (before: unknown, after: unknown, headRef = '') => {
      const runGit = gitRunner(0, 0)
      runGit.mockReturnValueOnce({ status: 0, stdout: 'package-lock.json\n' })
      runGit.mockReturnValueOnce({ status: 0, stdout: JSON.stringify(before) })
      runGit.mockReturnValueOnce({ status: 0, stdout: JSON.stringify(after) })
      return routeForgeConformance(
        { ...baseEnvironment, HEAD_REF: headRef },
        runGit,
      )
    }

    it('runs when direct, transitive, bundled, nested, optional, or peer forge dependencies change', () => {
      for (const name of [
        'shared',
        'transitive',
        'vite-plus',
        'vitest',
        'vite',
        'testcontainers',
      ]) {
        const before = lockfile()
        const after = lockfile()
        pkg(after, `node_modules/${name}`).version = '99.0.0'
        expect(routeLocks(before, after)).toEqual({
          shouldRun: true,
          reason: 'forge dependencies changed',
        })
      }

      // Follows bundled Vitest without a direct root dependency
      const bundledBefore = lockfile()
      const bundledAfter = lockfile()
      delete (
        pkg(bundledBefore, '') as {
          devDependencies: Record<string, string>
        }
      ).devDependencies.vitest
      delete (
        pkg(bundledAfter, '') as { devDependencies: Record<string, string> }
      ).devDependencies.vitest
      pkg(bundledAfter, 'node_modules/vitest').version = '99.0.0'
      expect(routeLocks(bundledBefore, bundledAfter)).toEqual({
        shouldRun: true,
        reason: 'forge dependencies changed',
      })

      // Does not narrow dependency-triggered coverage to the PR branch forge
      const branchBefore = lockfile()
      const branchAfter = lockfile()
      pkg(branchAfter, 'node_modules/shared').version = '99.0.0'
      expect(
        routeLocks(branchBefore, branchAfter, 'ci/gitlab-startup'),
      ).toEqual({
        shouldRun: true,
        reason: 'forge dependencies changed',
      })

      // Still runs when unrelated tooling updates a shared runtime dependency
      const sharedBefore = lockfile()
      pkg(sharedBefore, 'node_modules/biome').dependencies = {
        shared: '^1',
      }
      const sharedAfter = structuredClone(sharedBefore)
      pkg(sharedAfter, 'node_modules/shared').version = '2.0.0'
      expect(routeLocks(sharedBefore, sharedAfter).shouldRun).toBe(true)

      // Follows nested dependencies and workspace links
      const nestedBefore = lockfile()
      pkg(nestedBefore, 'node_modules/shared').dependencies = {
        linked: '*',
      }
      nestedBefore.packages['node_modules/linked'] = {
        link: true,
        resolved: 'packages/linked',
      }
      nestedBefore.packages['packages/linked'] = {
        dependencies: { nested: '^1' },
      }
      nestedBefore.packages['packages/linked/node_modules/nested'] = {
        version: '1.0.0',
      }
      const nestedAfter = structuredClone(nestedBefore)
      pkg(nestedAfter, 'packages/linked/node_modules/nested').version = '2.0.0'
      expect(routeLocks(nestedBefore, nestedAfter).shouldRun).toBe(true)

      // Includes installed optional and peer dependencies
      const optBefore = lockfile()
      pkg(optBefore, 'node_modules/shared').optionalDependencies = {
        optional: '^1',
        missing: '^1',
      }
      pkg(optBefore, 'node_modules/shared').peerDependencies = {
        peer: '^1',
      }
      optBefore.packages['node_modules/optional'] = { version: '1.0.0' }
      optBefore.packages['node_modules/peer'] = { version: '1.0.0' }
      for (const name of ['optional', 'peer']) {
        const optAfter = structuredClone(optBefore)
        pkg(optAfter, `node_modules/${name}`).version = '2.0.0'
        expect(routeLocks(optBefore, optAfter).shouldRun).toBe(true)
      }
    })

    it('skips unrelated tooling, gh-actions webhook, dev-flag, and metadata lockfile changes', () => {
      // gh-actions webhook dependency replacement
      const webhookBefore = lockfile()
      const webhookAfter = lockfile()
      delete webhookAfter.packages['node_modules/webhooks']
      webhookAfter.packages['node_modules/openapi-webhooks'] = {
        version: '12.1.0',
        dev: true,
      }
      webhookAfter.packages['packages/gh-actions'] = {
        devDependencies: { 'openapi-webhooks': '^12' },
      }
      expect(routeLocks(webhookBefore, webhookAfter)).toEqual({
        shouldRun: false,
        reason: 'no relevant files or dependencies changed',
      })

      // Unrelated root tooling and workspace dev dependencies
      const toolingBefore = lockfile()
      pkg(toolingBefore, 'packages/core').devDependencies = { biome: '^2' }
      pkg(toolingBefore, 'node_modules/vitest').peerDependencies = {
        biome: '^2',
      }
      pkg(toolingBefore, 'node_modules/vitest').peerDependenciesMeta = {
        biome: { optional: true },
      }
      const toolingAfter = structuredClone(toolingBefore)
      pkg(toolingAfter, '').devDependencies = {
        'vite-plus': '^1',
        vitest: '^4',
        vite: '^8',
        testcontainers: '^12',
        biome: '^3',
      }
      pkg(toolingAfter, 'packages/core').devDependencies = { biome: '^3' }
      pkg(toolingAfter, 'node_modules/biome').version = '3.0.0'
      expect(routeLocks(toolingBefore, toolingAfter).shouldRun).toBe(false)

      // Workspace metadata / range normalization and dev classification
      const metaBefore = lockfile()
      const metaAfter = lockfile()
      pkg(metaAfter, 'packages/core').version = '99.0.0'
      pkg(metaAfter, 'packages/core').license = 'MIT'
      pkg(metaAfter, 'packages/core').dependencies = { shared: '^1.0.1' }
      pkg(metaAfter, 'node_modules/shared').dev = true
      expect(routeLocks(metaBefore, metaAfter).shouldRun).toBe(false)
    })

    it('fails open when lockfile contents are invalid or unreadable', () => {
      for (const failure of [
        'missing dependency',
        'unsupported format',
        'missing workspace',
      ] as const) {
        const before = lockfile()
        const after = lockfile()
        if (failure === 'missing dependency')
          delete after.packages['node_modules/shared']
        if (failure === 'missing workspace')
          delete after.packages['packages/core']
        if (failure === 'unsupported format') after.lockfileVersion = 1
        expect(routeLocks(before, after)).toMatchObject({
          shouldRun: true,
          warning: expect.stringContaining(
            'Dependency input inspection failed',
          ),
        })
      }

      expect(
        routeForgeConformance(baseEnvironment, gitRunner(0, 0, 2)),
      ).toMatchObject({
        shouldRun: true,
        warning: expect.stringContaining('Dependency input diff failed'),
      })
    })
  })

  describe('manifest routing', () => {
    const routeManifest = (path: string, before: unknown, after: unknown) => {
      const runGit = gitRunner(0, 0)
      runGit.mockReturnValueOnce({ status: 0, stdout: `${path}\n` })
      runGit.mockReturnValueOnce({ status: 0, stdout: JSON.stringify(before) })
      runGit.mockReturnValueOnce({ status: 0, stdout: JSON.stringify(after) })
      return routeForgeConformance(baseEnvironment, runGit)
    }

    it('skips unrelated root and workspace tooling or publication metadata changes', () => {
      expect(
        routeManifest(
          'package.json',
          {
            devDependencies: {
              '@biomejs/biome': '2.5.3',
              typescript: '^7',
              '@graphql-codegen/cli': '^7',
            },
            scripts: { format: 'biome format .', ci: 'npm run test:run' },
          },
          {
            devDependencies: {
              '@biomejs/biome': '2.5.14',
              typescript: '^8',
              '@graphql-codegen/cli': '^8',
            },
            scripts: {
              format: 'biome format --write .',
              ci: 'npm run test:run && npm run lint',
            },
          },
        ).shouldRun,
      ).toBe(false)

      expect(
        routeManifest(
          'packages/core/package.json',
          {
            version: '1',
            license: 'ISC',
            devDependencies: { vitest: '^4' },
            scripts: { build: 'vite build' },
          },
          {
            version: '2',
            license: 'MIT',
            devDependencies: { vitest: '^5' },
            scripts: { build: 'vite build --config something.ts' },
          },
        ).shouldRun,
      ).toBe(false)
    })

    it('runs for relevant manifest settings and fails open when manifests cannot be read', () => {
      for (const [path, after] of [
        ['package.json', { devDependencies: { vitest: '^5' } }],
        ['package.json', { devDependencies: { 'vite-plus': '^2' } }],
        [
          'package.json',
          { scripts: { 'test:conformance:gitlab': 'different-command' } },
        ],
        ['package.json', { overrides: { shared: '2' } }],
        ['packages/core/package.json', { dependencies: { shared: '^2' } }],
        [
          'packages/release-drafter/package.json',
          { exports: { '.': './different.ts' } },
        ],
      ] as const) {
        expect(routeManifest(path, {}, after)).toEqual({
          shouldRun: true,
          reason: 'forge package settings changed',
        })
      }

      const runGit = gitRunner(0, 0)
      runGit.mockReturnValueOnce({ status: 0, stdout: 'package.json\n' })
      runGit.mockReturnValueOnce({ status: 128 })
      expect(routeForgeConformance(baseEnvironment, runGit)).toMatchObject({
        shouldRun: true,
        warning: expect.stringContaining('Dependency input inspection failed'),
      })
    })
  })

  it('routes actual git diffs for gh-actions and forge workspace changes', () => {
    const directory = mkdtempSync(join(tmpdir(), 'forge-router-'))
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: directory, encoding: 'utf8' }).trim()
    const runGit: GitRunner = (executable, args) =>
      spawnSync(executable, args, { cwd: directory, encoding: 'utf8' })
    const cases = [
      ['packages/gh-actions/package.json', false],
      ['packages/gh-actions/tsconfig.json', false],
      ['packages/gh-actions/src/autolabeler/runner.ts', false],
      ['packages/core/package.json', true],
      ['packages/core/src/ports.ts', true],
      ['packages/core/src/new-helper.ts', true],
      ['packages/gitlab-adapter/src/new-helper.ts', true],
      ['packages/core/src/release/generate-changelog.ts', true],
      ['packages/core/src/category-matching.ts', true],
      ['packages/release-drafter/src/cli.ts', false],
      ['packages/rest-adapter/src/index.test.ts', false],
      ['packages/github-adapter/src/index.ts', true],
      ['src/tests/integration/forge-conformance/github.test.ts', false],
      ['src/tests/integration/forge-conformance/contract.ts', true],
      ['vite.config.ts', false],
      ['vite.workspace.config.ts', true],
      ['vitest.gitlab.config.ts', true],
      ['.github/workflows/ci.yml', true],
      ['packages/gitlab-adapter/tsconfig.json', true],
      ['packages/rest-adapter/src/index.ts', true],
    ] as const
    try {
      git('init', '--quiet')
      // Build the baseline and all single-file test commits in one fast-import
      // invocation so every path is still exercised against real git pathspecs.
      const stream = [
        'blob',
        'mark :1',
        'data 8',
        'baseline',
        'blob',
        'mark :2',
        'data 2',
        '{}',
        'commit refs/heads/base',
        'mark :3',
        'committer Router Test <router@example.invalid> 1700000000 +0000',
        'data 8',
        'baseline',
        'M 100644 :1 baseline',
        ...cases.flatMap(([file], index) => [
          `commit refs/heads/case-${index}`,
          'committer Router Test <router@example.invalid> 1700000001 +0000',
          `data ${Buffer.byteLength(file)}`,
          file,
          'from :3',
          'deleteall',
          `M 100644 :2 ${file}`,
        ]),
        'done',
        '',
      ].join('\n')
      execFileSync('git', ['fast-import', '--quiet'], {
        cwd: directory,
        input: stream,
        encoding: 'utf8',
      })
      const base = git('rev-parse', 'refs/heads/base')
      const headPath = join(directory, '.git', 'HEAD')
      for (const [index, [file, shouldRun]] of cases.entries()) {
        writeFileSync(headPath, `ref: refs/heads/case-${index}\n`)
        expect(
          routeForgeConformance(
            { ...baseEnvironment, PR_BASE_SHA: base },
            runGit,
          ).shouldRun,
          file,
        ).toBe(shouldRun)
      }
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('appends GitHub outputs for targeted and fail-open decisions', () => {
    const appendFileSync = vi.fn<typeof import('node:fs').appendFileSync>()
    const log = vi.fn<(message: string) => void>()
    const warn = vi.fn<(message: string) => void>()

    emitForgeConformanceDecision(
      { shouldRun: true, reason: 'targeted', forges: ['gitlab'] },
      '/tmp/github-output',
      { appendFileSync, log, warn },
    )
    expect(appendFileSync).toHaveBeenCalledWith(
      '/tmp/github-output',
      'should-run=true\nforges=["gitlab"]\n',
    )
    appendFileSync.mockClear()
    log.mockClear()
    warn.mockClear()

    emitForgeConformanceDecision(
      {
        shouldRun: true,
        reason: 'changed-file detection failed open',
        warning: 'git diff failed with status 2; running forge conformance',
      },
      '/tmp/github-output',
      { appendFileSync, log, warn },
    )
    expect(appendFileSync).toHaveBeenCalledWith(
      '/tmp/github-output',
      'should-run=true\nforges=["gitea","forgejo","gitlab"]\n',
    )
    expect(warn).toHaveBeenCalledWith(
      '::warning::git diff failed with status 2; running forge conformance',
    )
    expect(log).toHaveBeenCalledWith(
      'Forge conformance should-run=true: changed-file detection failed open',
    )
  })
})
