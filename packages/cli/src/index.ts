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
  loadConfig,
  mergeInputAndConfig,
  type ParsedConfig,
  type PullRequestReader,
  type ReleaseInput,
  type Repository,
  resolveReleaseAssets,
  sanitizeReleaseAssetName,
} from '@release-drafter/core'
import { sanitizeGitLabPackageFileName } from '@release-drafter/gitlab-adapter'
import { parseCommandLine, USAGE } from './parse-args.ts'
import {
  type AdapterOptions,
  type CliAdapter,
  createForgeAdapter,
  type ForgeName,
  getGitHubHostedApiOrigin,
  resolveToken,
  UsageError,
} from './resolve-forge.ts'

export {
  type CliAdapter,
  createForgeAdapter,
  DEFAULT_SERVER_URLS,
  type ForgeName,
} from './resolve-forge.ts'
export const CLI_PACKAGE_NAME = '@release-drafter/cli' as const
export const CLI_VERSION = '8.0.0'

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
  adapterFactory?: (params: {
    forge: ForgeName
    options: AdapterOptions
    repository: Repository
  }) => CliAdapter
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
export function runCli(
  argv: readonly string[],
  injected?: CliDependencies,
): Promise<number>
export function runCli(
  argv: readonly string[],
  version?: string,
  injected?: CliDependencies,
): Promise<number>
export async function runCli(
  argv: readonly string[],
  versionOrDependencies: string | CliDependencies = CLI_VERSION,
  dependencies: CliDependencies = {},
): Promise<number> {
  const version =
    typeof versionOrDependencies === 'string'
      ? versionOrDependencies
      : (versionOrDependencies.version ?? CLI_VERSION)
  const injected =
    typeof versionOrDependencies === 'string'
      ? dependencies
      : versionOrDependencies
  const stdout = injected.stdout ?? process.stdout
  const stderr = injected.stderr ?? process.stderr
  const cliArgv = /(?:^|[/\\])node(?:\.exe)?$/iu.test(argv[0] ?? '')
    ? argv.slice(2)
    : argv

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
    writeLine(stdout, `release-drafter ${version}`)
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
    const hostedGitHubApiOrigin = getGitHubHostedApiOrigin(
      options.forge,
      options.serverUrl,
    )
    const isGheCom =
      hostedGitHubApiOrigin !== undefined &&
      new URL(options.serverUrl).hostname.toLowerCase() !== 'github.com'
    const adapterApiUrl =
      options.apiUrl ?? (isGheCom ? hostedGitHubApiOrigin : undefined)
    const adapterGraphqlUrl =
      options.graphqlUrl ??
      (isGheCom && hostedGitHubApiOrigin
        ? `${hostedGitHubApiOrigin}/graphql`
        : undefined)
    const adapter = adapterFactory({
      forge: options.forge,
      repository: options.repository,
      options: {
        token,
        serverUrl: options.serverUrl,
        apiUrl: adapterApiUrl,
        ...(options.forge === 'github'
          ? { graphqlUrl: adapterGraphqlUrl }
          : {}),
        logger,
      },
    })
    let pullRequest:
      | Awaited<ReturnType<PullRequestReader['getPullRequest']>>
      | undefined
    if (command.kind === 'check-pr') {
      const number = options.pullRequestNumber
      if (number === undefined)
        throw new Error('Pull request number was not parsed.')
      pullRequest = await adapter.getPullRequest({
        repository: options.repository,
        number,
      })
    }
    const branch =
      pullRequest?.baseRefName ??
      options.to ??
      (await adapter.getDefaultBranch(options.repository))
    const validatedConfig = await loadConfig({
      target: options.config,
      repository: options.repository,
      ref: branch,
      cwd,
      reader: adapter,
      logger,
      readLocalFile,
    })
    const inputOverrides: CommonConfig = {
      ...(options.to !== undefined ? { commitish: options.to } : {}),
      ...(options.prerelease !== undefined
        ? { prerelease: options.prerelease }
        : {}),
      ...(options.latest !== undefined ? { latest: options.latest } : {}),
      ...(options.discussionCategoryName !== undefined
        ? { 'discussion-category-name': options.discussionCategoryName }
        : {}),
    }
    const config = mergeInputAndConfig({
      config: validatedConfig,
      input: inputOverrides,
      defaultCommitish: branch,
      logger,
    })
    if (pullRequest) {
      const evaluation = evaluatePullRequest(pullRequest, config.categories)
      const document = pullRequestResultDocument(pullRequest, evaluation)
      if (options.json) {
        writeLine(stdout, JSON.stringify(document))
      } else {
        writeLine(
          stderr,
          `${document.status}: pull request #${pullRequest.number}`,
        )
      }
      return evaluation.valid ? 0 : 1
    }
    const input: ReleaseInput = {
      publish: options.publish,
      dryRun: options.dryRun,
      ...(options.from !== undefined ? { from: options.from } : {}),
      ...(options.name !== undefined ? { name: options.name } : {}),
      ...(options.tag !== undefined ? { tag: options.tag } : {}),
      ...(options.releaseVersion !== undefined
        ? { version: options.releaseVersion }
        : {}),
    }
    const assetNameSanitizer =
      options.forge === 'gitlab'
        ? sanitizeGitLabPackageFileName
        : options.forge === 'github'
          ? sanitizeReleaseAssetName
          : (name: string) => name
    const assets =
      options.files.length > 0
        ? await resolveReleaseAssets(options.files, options.ifNoFilesFound, {
            cwd,
            logger,
            sanitizeName: assetNameSanitizer,
          })
        : new Map<string, string>()
    const result = await draft({
      adapter,
      config,
      input,
      logger,
      repository: options.repository,
      ...(assets.size > 0 ? { assets } : {}),
    })
    if (options.json) {
      writeLine(stdout, JSON.stringify(resultDocument(result)))
    } else {
      const document = resultDocument(result)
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
