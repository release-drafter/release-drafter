import { readFileSync } from 'node:fs'
import process from 'node:process'
import {
  type CommonConfig,
  createNodeLocalConfigFileReader,
  type DraftReleaseResult,
  draftRelease,
  evaluatePullRequest,
  type ForgeAdapter,
  formatErrorMessage,
  type LocalConfigFileReader,
  type Logger,
  loadAndMergeConfig,
  type ParsedConfig,
  type PullRequestReader,
  type ReleaseInput,
  type Repository,
  resolveReleaseAssets,
} from '@release-drafter/core'
import { parseCommandLine, USAGE } from './parse-args.ts'
import {
  type CliAdapter,
  type CreateForgeAdapterParams,
  createForgeAdapter,
  getForgeAssetNameSanitizer,
  resolveToken,
  UsageError,
} from './resolve-forge.ts'

export {
  type CliAdapter,
  type CreateForgeAdapterParams,
  createForgeAdapter,
  DEFAULT_SERVER_URLS,
} from './resolve-forge.ts'

const readCliPackageVersion = (): string => {
  try {
    const manifest = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version?: string }
    return manifest.version ?? '0.0.0'
  } catch {
    return '0.0.0'
  }
}

export interface WritableStream {
  write(chunk: string): unknown
}

export type DraftFunction = (params: {
  adapter: ForgeAdapter
  config: ParsedConfig
  input: ReleaseInput
  logger: Logger
  repository: Repository
  assets?: ReadonlyMap<string, string>
}) => Promise<DraftReleaseResult>

export type CliDependencies = {
  stdout?: WritableStream
  stderr?: WritableStream
  env?: NodeJS.ProcessEnv
  cwd?: string | (() => string)
  readLocalFile?: LocalConfigFileReader
  adapterFactory?: (params: CreateForgeAdapterParams) => CliAdapter
  draft?: DraftFunction
  version?: string
}

const writeLine = (stream: WritableStream, message: string) => {
  stream.write(`${message}\n`)
}

const createLogger = (stderr: WritableStream): Logger => ({
  debug() {},
  info(message) {
    writeLine(stderr, message)
  },
  warning(error) {
    writeLine(stderr, `warning: ${formatErrorMessage(error)}`)
  },
  error(error) {
    writeLine(stderr, `error: ${formatErrorMessage(error)}`)
  },
})

const resultDocument = (result: DraftReleaseResult) => {
  const release = result.release ?? result.plan.draftRelease
  const payload = result.releasePayload
  const dryRun = result.plan.action === 'dry-run'
  return {
    action: result.plan.action,
    ...(release?.id !== undefined ? { id: String(release.id) } : {}),
    ...(release?.url ? { html_url: release.url } : {}),
    ...(release?.uploadUrl ? { upload_url: release.uploadUrl } : {}),
    tag_name: dryRun ? payload.tag : (release?.tagName ?? payload.tag),
    name: dryRun ? payload.name : (release?.name ?? payload.name),
    ...(payload.resolvedVersion
      ? { resolved_version: payload.resolvedVersion }
      : {}),
    ...(payload.majorVersion ? { major_version: payload.majorVersion } : {}),
    ...(payload.minorVersion ? { minor_version: payload.minorVersion } : {}),
    ...(payload.patchVersion ? { patch_version: payload.patchVersion } : {}),
    ...(payload.prereleaseVersion
      ? { prerelease_version: payload.prereleaseVersion }
      : {}),
    target_commitish: payload.targetCommitish,
    draft: payload.draft,
    prerelease: payload.prerelease,
    latest: payload.makeLatest,
    ...(payload.discussionCategoryName
      ? { discussion_category_name: payload.discussionCategoryName }
      : {}),
    dry_run: dryRun,
    body: payload.body,
    labels: result.labels,
    pull_requests: result.pullRequests,
    issues: result.issues,
  }
}

const pullRequestResultDocument = (
  pullRequest: Awaited<ReturnType<PullRequestReader['getPullRequest']>>,
  evaluation: ReturnType<typeof evaluatePullRequest>,
) => ({
  action: 'check-pr' as const,
  number: pullRequest.number,
  title: pullRequest.title,
  labels: evaluation.labels,
  status: evaluation.skipped
    ? ('skipped' as const)
    : evaluation.valid
      ? ('valid' as const)
      : ('invalid' as const),
  valid: evaluation.valid,
  skipped: evaluation.skipped,
  ...(!evaluation.skipped
    ? { selected_category_count: evaluation.selectedCategoryCount }
    : {}),
})

/**
 * Runs the private Release Drafter CLI without terminating the process.
 *
 * Importing this module is side-effect free. Runtime state and I/O are only
 * consulted after this function is called, and every external boundary can be
 * injected for deterministic tests.
 */
export async function runCli(
  argv: readonly string[],
  injected: CliDependencies = {},
): Promise<number> {
  const stdout = injected.stdout ?? process.stdout
  const stderr = injected.stderr ?? process.stderr
  const cliArgv = argv[0] === process.execPath ? argv.slice(2) : argv

  let command: ReturnType<typeof parseCommandLine>
  try {
    command = parseCommandLine(cliArgv)
  } catch (error) {
    writeLine(stderr, `error: ${formatErrorMessage(error)}`)
    stderr.write(USAGE)
    return 2
  }
  if (command.kind === 'help') {
    stdout.write(USAGE)
    return 0
  }
  if (command.kind === 'version') {
    writeLine(
      stdout,
      `release-drafter ${injected.version ?? readCliPackageVersion()}`,
    )
    return 0
  }

  const { options } = command
  const logger = createLogger(stderr)
  const env = injected.env ?? process.env
  const readLocalFile =
    injected.readLocalFile ?? createNodeLocalConfigFileReader()
  const adapterFactory = injected.adapterFactory ?? createForgeAdapter
  const draft = injected.draft ?? draftRelease

  try {
    const cwd =
      typeof injected.cwd === 'function'
        ? injected.cwd()
        : (injected.cwd ?? process.cwd())
    const token = resolveToken({
      forge: options.forge,
      env,
      serverUrl: options.serverUrl,
      apiUrl: options.apiUrl,
      graphqlUrl: options.graphqlUrl,
      token: options.token,
    })
    const baseAdapterOptions = {
      token,
      serverUrl: options.serverUrl,
      ...(options.apiUrl !== undefined ? { apiUrl: options.apiUrl } : {}),
      logger,
    }
    const adapter =
      options.forge === 'github'
        ? adapterFactory({
            forge: 'github',
            ...baseAdapterOptions,
            ...(options.graphqlUrl !== undefined
              ? { graphqlUrl: options.graphqlUrl }
              : {}),
          })
        : adapterFactory({
            forge: options.forge,
            ...baseAdapterOptions,
          })
    if (command.kind === 'check-pr') {
      const pullRequest = await adapter.getPullRequest({
        repository: command.options.repository,
        number: command.options.pullRequestNumber,
      })
      const config = await loadAndMergeConfig({
        adapter,
        repository: command.options.repository,
        target: command.options.config,
        ref: pullRequest.baseRefName,
        cwd,
        overrides: {},
        logger,
        readLocalFile,
      })
      const evaluation = evaluatePullRequest(pullRequest, config.categories)
      const document = pullRequestResultDocument(pullRequest, evaluation)
      if (command.options.json) {
        writeLine(stdout, JSON.stringify(document))
      } else {
        writeLine(
          stderr,
          `${document.status}: pull request #${pullRequest.number}`,
        )
      }
      return evaluation.valid ? 0 : 1
    }
    const runOptions = command.options
    const inputOverrides: CommonConfig = {
      ...(runOptions.to !== undefined ? { commitish: runOptions.to } : {}),
      ...(runOptions.prerelease !== undefined
        ? { prerelease: runOptions.prerelease }
        : {}),
      ...(runOptions.latest !== undefined ? { latest: runOptions.latest } : {}),
      ...(runOptions.discussionCategoryName !== undefined
        ? { 'discussion-category-name': runOptions.discussionCategoryName }
        : {}),
    }
    const config = await loadAndMergeConfig({
      adapter,
      repository: runOptions.repository,
      target: runOptions.config,
      ...(runOptions.to !== undefined ? { ref: runOptions.to } : {}),
      cwd,
      overrides: inputOverrides,
      logger,
      readLocalFile,
    })
    const input: ReleaseInput = {
      publish: runOptions.publish,
      dryRun: runOptions.dryRun,
      ...(runOptions.from !== undefined ? { from: runOptions.from } : {}),
      ...(runOptions.name !== undefined ? { name: runOptions.name } : {}),
      ...(runOptions.tag !== undefined ? { tag: runOptions.tag } : {}),
      ...(runOptions.releaseVersion !== undefined
        ? { version: runOptions.releaseVersion }
        : {}),
    }
    const assets =
      runOptions.files.length > 0
        ? await resolveReleaseAssets(
            runOptions.files,
            runOptions.ifNoFilesFound,
            {
              cwd,
              logger,
              sanitizeName: getForgeAssetNameSanitizer(runOptions.forge),
            },
          )
        : new Map<string, string>()
    const result = await draft({
      adapter,
      config,
      input,
      logger,
      repository: runOptions.repository,
      ...(assets.size > 0 ? { assets } : {}),
    })
    const document = resultDocument(result)
    if (runOptions.json) {
      writeLine(stdout, JSON.stringify(document))
    } else {
      writeLine(
        stderr,
        `${document.action}: ${document.tag_name}${document.html_url ? ` (${document.html_url})` : ''}`,
      )
    }
    return 0
  } catch (error) {
    writeLine(stderr, `error: ${formatErrorMessage(error)}`)
    if (error instanceof UsageError) {
      stderr.write(USAGE)
      return 2
    }
    return 1
  }
}
