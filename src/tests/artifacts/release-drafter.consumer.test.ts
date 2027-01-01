import { spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test'

type PackResult = { filename: string }
type PackOutput = PackResult[] | Record<string, PackResult>
type CommandResult = {
  error?: Error | undefined
  signal: NodeJS.Signals | null
  status: number | null
  stderr: string
  stdout: string
}

const repositoryRoot = resolve(import.meta.dirname, '../../..')
const packageDirectory = join(repositoryRoot, 'packages/release-drafter')
const typescriptCli = join(repositoryRoot, 'node_modules/typescript/lib/tsc.js')
const parsePackResult = (output: string): PackResult => {
  const parsed = JSON.parse(output) as PackOutput
  const result = (Array.isArray(parsed) ? parsed : Object.values(parsed)).at(0)
  if (!result?.filename) {
    throw new Error(`npm pack did not describe an artifact:\n${output}`)
  }
  return result
}

const isolatedEnvironment = (): NodeJS.ProcessEnv => {
  const environment = { ...process.env }
  for (const name of [
    'ACTIONS_RUNTIME_TOKEN',
    'FORGEJO_TOKEN',
    'GITEA_TOKEN',
    'GH_ENTERPRISE_TOKEN',
    'GH_TOKEN',
    'GITHUB_TOKEN',
    'GITLAB_TOKEN',
    'NODE_AUTH_TOKEN',
    'NPM_TOKEN',
    'NPM_CONFIG_ALLOW_SCRIPTS',
    'RELEASE_DRAFTER_TOKEN',
    'npm_config_allow_scripts',
  ]) {
    delete environment[name]
  }
  return {
    ...environment,
    VP_PACKAGE_MANAGER: JSON.parse(
      readFileSync(join(repositoryRoot, 'package.json'), 'utf8'),
    ).packageManager,
    CI: 'true',
    FORCE_COLOR: '0',
    HTTP_PROXY: 'http://127.0.0.1:9',
    HTTPS_PROXY: 'http://127.0.0.1:9',
    NO_COLOR: '1',
    NO_PROXY: '',
    http_proxy: 'http://127.0.0.1:9',
    https_proxy: 'http://127.0.0.1:9',
    no_proxy: '',
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
  }
}

const packageManagerEnvironment = (): NodeJS.ProcessEnv => {
  const environment = isolatedEnvironment()
  for (const name of [
    'HTTP_PROXY',
    'HTTPS_PROXY',
    'NO_PROXY',
    'http_proxy',
    'https_proxy',
    'no_proxy',
  ]) {
    if (process.env[name] === undefined) delete environment[name]
    else environment[name] = process.env[name]
  }
  return environment
}

const runNode = (
  args: string[],
  cwd = repositoryRoot,
  environment: NodeJS.ProcessEnv = isolatedEnvironment(),
): CommandResult => {
  const result = spawnSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    env: environment,
    stdio: 'pipe',
  })
  return {
    error: result.error,
    signal: result.signal,
    status: result.status,
    stderr: result.stderr,
    stdout: result.stdout,
  }
}

const runExecutable = (
  executable: string,
  args: string[],
  cwd: string,
  environment: NodeJS.ProcessEnv = isolatedEnvironment(),
): CommandResult => {
  const result = spawnSync(executable, args, {
    cwd,
    encoding: 'utf8',
    env: environment,
    stdio: 'pipe',
  })
  return {
    error: result.error,
    signal: result.signal,
    status: result.status,
    stderr: result.stderr,
    stdout: result.stdout,
  }
}

const formatResult = (result: CommandResult): string =>
  JSON.stringify(
    {
      error: result.error?.message,
      signal: result.signal,
      status: result.status,
      stderr: result.stderr,
      stdout: result.stdout,
    },
    null,
    2,
  )

const expectExit = (result: CommandResult, status: number): void => {
  expect(result.error, formatResult(result)).toBeUndefined()
  expect(result.signal, formatResult(result)).toBeNull()
  expect(result.status, formatResult(result)).toBe(status)
}

const runNpm = (args: string[], cwd = repositoryRoot): CommandResult =>
  runExecutable('npm', args, cwd, packageManagerEnvironment())

const expectSuccessfulNpm = (args: string[], cwd = repositoryRoot): string => {
  const result = runNpm(args, cwd)
  expectExit(result, 0)
  return result.stdout
}

const containsJsonOutput = (output: string): boolean =>
  output.split(/\r?\n/).some((line) => {
    const trimmed = line.trim()
    return (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    )
  })

describe(
  'release-drafter packed CLI and package consumer',
  {
    concurrent: false,
  },
  () => {
    let temporaryDirectory: string
    let consumerDirectory: string
    let installedPackageDirectory: string
    let installedCli: string
    let manifest: { version: string }

    beforeAll(async () => {
      temporaryDirectory = mkdtempSync(join(tmpdir(), 'release-drafter-cli-'))
      const packDirectory = join(temporaryDirectory, 'pack')
      consumerDirectory = join(temporaryDirectory, 'consumer')
      mkdirSync(packDirectory)
      mkdirSync(consumerDirectory)

      const packResult = parsePackResult(
        expectSuccessfulNpm(
          [
            'pack',
            '--ignore-scripts',
            '--json',
            '--pack-destination',
            packDirectory,
          ],
          packageDirectory,
        ),
      )

      writeFileSync(
        join(consumerDirectory, 'package.json'),
        JSON.stringify({
          name: 'isolated-release-drafter-consumer',
          private: true,
          type: 'module',
        }),
      )
      expectSuccessfulNpm(
        [
          'install',
          '--ignore-scripts',
          '--no-audit',
          '--no-fund',
          '--package-lock=false',
          join(packDirectory, packResult.filename),
        ],
        consumerDirectory,
      )

      installedPackageDirectory = join(
        consumerDirectory,
        'node_modules/release-drafter',
      )
      installedCli =
        process.platform === 'win32'
          ? join(consumerDirectory, 'node_modules/.bin/release-drafter.cmd')
          : join(consumerDirectory, 'node_modules/.bin/release-drafter')
      manifest = JSON.parse(
        readFileSync(join(installedPackageDirectory, 'package.json'), 'utf8'),
      ) as typeof manifest
    }, 120_000)

    afterAll(() => {
      rmSync(temporaryDirectory, { force: true, recursive: true })
    })

    it('includes the package license and third-party notices', () => {
      expect(
        readFileSync(join(installedPackageDirectory, 'LICENSE'), 'utf8'),
      ).toBe(readFileSync(join(repositoryRoot, 'LICENSE'), 'utf8'))
      expect(
        readFileSync(
          join(installedPackageDirectory, 'THIRD_PARTY_NOTICES'),
          'utf8',
        ),
      ).toBe(
        readFileSync(join(packageDirectory, 'THIRD_PARTY_NOTICES'), 'utf8'),
      )
    })

    it('type-checks and imports the programmatic API without CLI side effects', () => {
      writeFileSync(
        join(consumerDirectory, 'consumer.mts'),
        `
      import { createForgeAdapter, draftRelease, loadConfig } from 'release-drafter'
      import type {
        CreateForgeAdapterOptions,
        DraftReleaseConfig,
        DraftReleaseOptions,
        DraftReleaseResult,
        LoadConfigOptions,
        ForgeAdapter,
        ForgejoForgeAdapterOptions,
        GiteaForgeAdapterOptions,
        GitHubForgeAdapterOptions,
        GitLabForgeAdapterOptions,
        Logger,
      } from 'release-drafter'

      const invoke: (
        options: DraftReleaseOptions,
      ) => Promise<DraftReleaseResult> = draftRelease
      const assertPullRequests = (result: DraftReleaseResult): number[] =>
        result.pullRequests
      const assertIssues = (result: DraftReleaseResult): number[] =>
        result.issues
      void assertPullRequests
      void assertIssues
      declare const adapter: ForgeAdapter
      declare const logger: Logger
      const injectable = { adapter, logger } satisfies Partial<DraftReleaseOptions>
      const load: (options: LoadConfigOptions) => Promise<DraftReleaseConfig> = loadConfig
      const bundled = createForgeAdapter({ forge: 'github', token: 'token' })
      void loadConfig({
        adapter: bundled,
        repository: { owner: 'acme', name: 'widgets', serverUrl: 'https://github.com' },
        overrides: { prerelease: true, latest: false },
      })
      void load
      void invoke
      void injectable
      const factoryOptions = {
        forge: 'gitlab',
        token: 'token',
        limits: { retries: 0, maxAssociatedMergeRequests: 5 },
      } satisfies CreateForgeAdapterOptions
      const githubOptions = {
        forge: 'github',
        token: 'token',
        requestRetries: 1,
      } satisfies GitHubForgeAdapterOptions
      const giteaOptions = {
        forge: 'gitea',
        token: 'token',
        limits: { maxPages: 2 },
      } satisfies GiteaForgeAdapterOptions
      const forgejoOptions = {
        forge: 'forgejo',
        token: 'token',
        limits: { concurrency: 3 },
      } satisfies ForgejoForgeAdapterOptions
      const gitlabOptions = {
        forge: 'gitlab',
        token: 'token',
        limits: { retries: 0 },
      } satisfies GitLabForgeAdapterOptions
      // @ts-expect-error GitHub must reject ignored adapter limits.
      createForgeAdapter({ forge: 'github', token: 'token', limits: {} })
      void createForgeAdapter
      void factoryOptions
      void [githubOptions, giteaOptions, forgejoOptions, gitlabOptions]
    `,
      )
      writeFileSync(
        join(consumerDirectory, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            module: 'NodeNext',
            moduleResolution: 'NodeNext',
            noEmit: true,
            skipLibCheck: false,
            strict: true,
            target: 'ES2024',
            types: [],
          },
          include: ['consumer.mts'],
        }),
      )
      const typecheck = runNode(
        [typescriptCli, '-p', 'tsconfig.json'],
        consumerDirectory,
      )
      expectExit(typecheck, 0)

      writeFileSync(
        join(consumerDirectory, 'import-api.mjs'),
        `
      process.argv = [process.execPath, import.meta.filename, '--help']
      process.exit = (code) => {
        throw new Error('root import attempted to exit with code ' + code)
      }
      const stdoutWrite = process.stdout.write
      const stderrWrite = process.stderr.write
      process.stdout.write = () => {
        throw new Error('root import wrote to stdout')
      }
      process.stderr.write = () => {
        throw new Error('root import wrote to stderr')
      }
      const facade = await import('release-drafter')
      process.stdout.write = stdoutWrite
      process.stderr.write = stderrWrite
      if (typeof facade.draftRelease !== 'function') {
        throw new Error('draftRelease is not a function')
      }
      if (typeof facade.loadConfig !== 'function') {
        throw new Error('loadConfig is not a function')
      }
      const config = await facade.loadConfig({
        adapter: {
          getDefaultBranch: async () => 'main',
          getRepositoryConfig: async ({ path, ref }) => {
            if (path !== '.github/release-drafter.yml' || ref !== 'main') {
              throw new Error('unexpected configuration target')
            }
            return 'template: $CHANGES\\n'
          },
        },
        repository: { owner: 'acme', name: 'widgets', serverUrl: 'https://example.test' },
      })
      if (config.commitish !== 'main' || config.latest !== true || !config['change-template']) {
        throw new Error('configuration was not normalized')
      }
      stdoutWrite.call(process.stdout, 'imported\\n')
    `,
      )
      const imported = runNode(['import-api.mjs'], consumerDirectory)
      expectExit(imported, 0)
      expect(imported.stderr, formatResult(imported)).toBe('')
      expect(imported.stdout, formatResult(imported)).toBe('imported\n')
    })

    it('constructs and exercises all bundled forge adapters without private workspace packages', () => {
      writeFileSync(
        join(consumerDirectory, 'construct-adapters.mjs'),
        `
      import { createForgeAdapter } from 'release-drafter'

      const repository = {
        owner: 'release-drafter',
        name: 'release-drafter',
        serverUrl: 'https://example.test',
      }
      const results = await Promise.all(
        ['github', 'gitea', 'forgejo', 'gitlab'].map(async (forge) => {
          const adapter = createForgeAdapter({
            forge,
            token: 'not-a-real-token',
            fetch: async () =>
              new Response('[]', {
                status: 200,
                headers: {
                  'content-type': 'application/json',
                  'x-total': '0',
                },
              }),
          })
          const releases = await adapter.listReleases({ repository })
          return [forge, adapter.capabilities.draftReleases, releases.length]
        }),
      )
      process.stdout.write(JSON.stringify(results) + '\\n')
    `,
      )

      const constructed = runNode(['construct-adapters.mjs'], consumerDirectory)
      expectExit(constructed, 0)
      expect(constructed.stderr, formatResult(constructed)).toBe('')
      expect(constructed.stdout, formatResult(constructed)).toBe(
        '[["github",true,0],["gitea",true,0],["forgejo",true,0],["gitlab",false,0]]\n',
      )
    })

    it('runs a dry-run release through the bundled core implementation', () => {
      writeFileSync(
        join(consumerDirectory, 'draft-release.mjs'),
        `
      import { draftRelease } from 'release-drafter'

      const result = await draftRelease({
        adapter: {
          capabilities: { draftReleases: true },
          async listReleases() {
            return [{ id: 1, tagName: 'v1.0.0', draft: false }]
          },
          async findChanges() {
            return {
              commits: [],
              pullRequests: [{
                number: 42,
                title: 'Change',
                body: ${JSON.stringify('<!-- hidden -->\n\n```md\n<!-- example -->\n```')},
              }],
              newContributorLogins: new Set(),
            }
          },
          async resolveCommitish({ commitish }) {
            return commitish
          },
          async createRelease() {
            throw new Error('dry run attempted to create a release')
          },
          async updateRelease() {
            throw new Error('dry run attempted to update a release')
          },
        },
        config: {
          'include-commits': false,
          'change-template': '$CHANGE_BODY',
          'change-body-escapes': '<',
          'change-author-template': '$AUTHOR_MENTION',
          'change-authors-separator': ', ',
          'no-changes-template': '* No changes',
          'version-template': '$MAJOR.$MINOR.$PATCH$PRERELEASE',
          'name-template': 'v$RESOLVED_VERSION',
          'tag-template': 'v$RESOLVED_VERSION',
          'exclude-contributors': [],
          'new-contributor-template': '* $AUTHOR_MENTION',
          'no-new-contributor-template': '* No new contributors',
          'no-contributors-template': 'No contributors',
          'sort-by': 'date',
          'sort-direction': 'descending',
          'filter-by-commitish': false,
          'pull-request-limit': 5,
          'history-limit': 15,
          replacers: [],
          categories: [],
          'category-template': '## $TITLE',
          template: '$CHANGES',
          latest: true,
          prerelease: false,
          commitish: 'main',
        },
        input: { publish: false, dryRun: true, version: '1.0.1' },
        repository: {
          owner: 'release-drafter',
          name: 'release-drafter',
          serverUrl: 'https://example.test',
        },
      })

      if (
        result.plan.action !== 'dry-run' ||
        result.releasePayload.tag !== 'v1.0.1' ||
        result.releasePayload.body !== ${JSON.stringify('\\<!-- hidden -->\n\n```md\n<!-- example -->\n```')} ||
        JSON.stringify(result.pullRequests) !== '[42]'
      ) {
        throw new Error(JSON.stringify(result))
      }
      process.stdout.write(result.releasePayload.tag + '\\n')
    `,
      )

      const dryRun = runNode(['draft-release.mjs'], consumerDirectory)
      expectExit(dryRun, 0)
      expect(dryRun.stderr, formatResult(dryRun)).toBe('')
      expect(dryRun.stdout, formatResult(dryRun)).toBe('v1.0.1\n')
    })

    it('runs help and version through the installed binary without auth, network, or JSON noise', () => {
      const help = runExecutable(installedCli, ['--help'], consumerDirectory)
      expectExit(help, 0)
      expect(help.stderr, formatResult(help)).toBe('')
      expect(help.stdout).toMatch(/usage:/i)
      expect(help.stdout).toMatch(/release-drafter/i)
      expect(containsJsonOutput(help.stdout)).toBe(false)

      const version = runExecutable(
        installedCli,
        ['--version'],
        consumerDirectory,
      )
      expectExit(version, 0)
      expect(version.stderr, formatResult(version)).toBe('')
      expect(version.stdout, formatResult(version)).toBe(
        `release-drafter ${manifest.version}\n`,
      )
      expect(containsJsonOutput(version.stdout)).toBe(false)
    })

    it('resolves the packed-installed CLI through actual offline npx execution', () => {
      const npxHome = join(temporaryDirectory, 'npx-home')
      const npxCache = join(temporaryDirectory, 'npx-cache')
      mkdirSync(npxHome)
      mkdirSync(npxCache)
      const version = runExecutable(
        'npx',
        ['--offline', '--no-install', 'release-drafter', '--version'],
        consumerDirectory,
        {
          ...isolatedEnvironment(),
          HOME: npxHome,
          npm_config_cache: npxCache,
          npm_config_loglevel: 'error',
          npm_config_yes: 'false',
        },
      )
      expectExit(version, 0)
      expect(version.stderr, formatResult(version)).toBe('')
      expect(version.stdout, formatResult(version)).toBe(
        `release-drafter ${manifest.version}\n`,
      )
      expect(containsJsonOutput(version.stdout)).toBe(false)
    })

    it('rejects an invalid forge with usage status before auth or network access', () => {
      const invalid = runExecutable(
        installedCli,
        ['owner/repository', '--forge', 'definitely-not-a-forge'],
        consumerDirectory,
      )
      expectExit(invalid, 2)
      expect(invalid.stdout, formatResult(invalid)).toBe('')
      const diagnostic = invalid.stderr.split('\n', 1)[0]
      expect(diagnostic).toMatch(/forge/i)
      expect(diagnostic).toMatch(/invalid|supported|unknown|usage/i)
      expect(diagnostic).not.toMatch(/token|authenticat|network|fetch|ECONN/i)
    })
  },
)
