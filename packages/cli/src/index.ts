import process from 'node:process'
import { parseArgs } from 'node:util'
import {
  type CommonConfig,
  createNodeLocalConfigFileReader,
  type DraftReleaseResult,
  draftRelease,
  evaluatePullRequest,
  type ForgeAdapter,
  formatErrorMessage,
  type IfNoFilesFound,
  type LatestReleaseSetting,
  type LocalConfigFileReader,
  type Logger,
  loadConfig,
  mergeInputAndConfig,
  type ParsedConfig,
  parseFilePatterns,
  type PullRequestReader,
  type ReleaseInput,
  type Repository,
  resolveReleaseAssets,
  sanitizeReleaseAssetName,
  trimTrailingSlashes,
} from '@release-drafter/core'
import { ForgejoAdapter } from '@release-drafter/forgejo-adapter'
import { GiteaAdapter } from '@release-drafter/gitea-adapter'
import {
  GitHubAdapter,
  type GitHubAdapterOptions,
} from '@release-drafter/github-adapter'
import {
  GitLabAdapter,
  type GitLabAdapterOptions,
  sanitizeGitLabPackageFileName,
} from '@release-drafter/gitlab-adapter'
import type { RestAdapterOptions } from '@release-drafter/rest-adapter'
export const CLI_PACKAGE_NAME = '@release-drafter/cli' as const
export const CLI_VERSION = '8.0.0'

export interface WritableStream {
  write(chunk: string): unknown
}

export type ForgeName = 'github' | 'gitea' | 'forgejo' | 'gitlab'

export type CliAdapter = ForgeAdapter &
  PullRequestReader & {
    getDefaultBranch(repository: Repository): Promise<string>
    getRepositoryConfig(options: {
      repository: Repository
      path: string
      ref?: string
    }): Promise<string>
  }

type AdapterOptions =
  | GitHubAdapterOptions
  | RestAdapterOptions
  | GitLabAdapterOptions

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

type ParsedOptions = {
  repository: Repository
  pullRequestNumber?: number
  forge: ForgeName
  from?: string
  name?: string
  tag?: string
  releaseVersion?: string
  to?: string
  config: string
  dryRun: boolean
  publish: boolean
  prerelease?: boolean
  latest?: LatestReleaseSetting
  discussionCategoryName?: string
  files: string[]
  ifNoFilesFound: IfNoFilesFound
  json: boolean
  serverUrl: string
  apiUrl?: string
  graphqlUrl?: string
  token?: string
}

class UsageError extends Error {}

const USAGE = `Usage: release-drafter <repository> [options]
       release-drafter check-pr <repository> <number> [options]

Repository:
  owner/name                  GitHub, Gitea, or Forgejo repository
  namespace/project          GitLab repository; nested namespaces are allowed

Options:
  -f, --from <ref>             Change comparison base
  -n, --name <name>            Release name override
      --tag <tag>              Release tag override
  -r, --release-version <ver>  Release version override
  -t, --to <ref>               Target commitish
  -c, --config <target>        Config target (default: release-drafter.yml)
      --dry-run                Calculate without writing
      --publish [true|false]   Publish the release when true (default: false)
      --prerelease [true|false]
      --latest [true|false|legacy]
      --discussion-category-name <name>
                               GitHub Discussion category when publishing
      --files <glob>           Release asset glob(s); repeatable or multiline
      --if-no-files-found <m>  Unmatched --files: warn (default), error, ignore
      --json                   Write one JSON result document to stdout
      --forge <name>           github, gitea, forgejo, or gitlab
      --server-url <url>       Forge web URL
      --api-url <url>          Forge REST API URL
      --graphql-url <url>      Forge GraphQL API URL
      --token <token>          Forge token (overrides environment variables)
      --help                   Show help
      --version                Show version
`

const REPOSITORY_SEGMENT_PATTERN = /^[^/\s]+$/
export const DEFAULT_SERVER_URLS: Record<ForgeName, string> = {
  github: 'https://github.com',
  gitea: 'https://gitea.com',
  forgejo: 'https://codeberg.org',
  gitlab: 'https://gitlab.com',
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

const normalizeOptionalBooleans = (argv: readonly string[]) => {
  const optionalBooleans = new Set(['--publish', '--prerelease', '--latest'])
  const normalized: string[] = []
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (!optionalBooleans.has(argument)) {
      normalized.push(argument)
      continue
    }
    const next = argv[index + 1]
    if (next === 'true' || next === 'false') {
      normalized.push(`${argument}=${next}`)
      index += 1
    } else {
      normalized.push(`${argument}=true`)
    }
  }
  return normalized
}

const OPTION_DEFINITIONS = {
  from: { type: 'string', short: 'f' },
  name: { type: 'string', short: 'n' },
  tag: { type: 'string' },
  'release-version': { type: 'string', short: 'r' },
  to: { type: 'string', short: 't' },
  config: { type: 'string', short: 'c', default: 'release-drafter.yml' },
  'dry-run': { type: 'boolean', default: false },
  publish: { type: 'string' },
  prerelease: { type: 'string' },
  latest: { type: 'string' },
  'discussion-category-name': { type: 'string' },
  files: { type: 'string', multiple: true },
  'if-no-files-found': { type: 'string' },
  json: { type: 'boolean', default: false },
  forge: { type: 'string' },
  'server-url': { type: 'string' },
  'api-url': { type: 'string' },
  'graphql-url': { type: 'string' },
  token: { type: 'string' },
  help: { type: 'boolean', default: false },
  version: { type: 'boolean', default: false },
} as const

const parseArguments = (argv: readonly string[]) =>
  parseArgs({
    args: normalizeOptionalBooleans(argv),
    allowPositionals: true,
    strict: true,
    options: OPTION_DEFINITIONS,
  })

const parseOptionalBoolean = (
  value: string | undefined,
  option: string,
): boolean | undefined => {
  if (value === undefined) return undefined
  if (value === 'true') return true
  if (value === 'false') return false
  throw new UsageError(`${option} must be true or false.`)
}

const parseOptionalLatest = (
  value: string | undefined,
): LatestReleaseSetting | undefined => {
  if (value === 'legacy') return value
  try {
    return parseOptionalBoolean(value, '--latest')
  } catch {
    throw new UsageError('--latest must be true, false, or legacy.')
  }
}

const parseIfNoFilesFound = (value: string | undefined): IfNoFilesFound => {
  if (value === undefined) return 'warn'
  const normalized = value.toLowerCase()
  if (
    normalized === 'warn' ||
    normalized === 'error' ||
    normalized === 'ignore'
  ) {
    return normalized
  }
  throw new UsageError('--if-no-files-found must be warn, error, or ignore.')
}

const parseUrl = (value: string | undefined, option: string) => {
  if (!value) return undefined
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error()
    if (url.username || url.password || url.search || url.hash) {
      throw new Error()
    }
    return url.toString().replace(/\/$/, '')
  } catch {
    throw new UsageError(
      `${option} must be an absolute HTTP(S) URL without credentials, a query, or a fragment.`,
    )
  }
}

const matchesEndpoint = (
  endpoint: string,
  expectedProtocol: string,
  expectedHost: string,
  expectedPath: string,
): boolean => {
  const url = new URL(endpoint)
  return (
    url.protocol === expectedProtocol &&
    url.host.toLowerCase() === expectedHost &&
    trimTrailingSlashes(url.pathname) === expectedPath
  )
}

const selectForge = (params: {
  forge?: string
  serverUrl?: string
  apiUrl?: string
  graphqlUrl?: string
}): ForgeName => {
  if (params.forge) {
    const forge = params.forge.toLowerCase()
    if (!['github', 'gitea', 'forgejo', 'gitlab'].includes(forge)) {
      throw new UsageError(
        `Forge '${params.forge}' is not supported. Choose github, gitea, forgejo, or gitlab.`,
      )
    }
    if (forge !== 'github' && params.graphqlUrl) {
      throw new UsageError(
        '--graphql-url is supported only for the github forge.',
      )
    }
    return forge as ForgeName
  }
  if (!params.serverUrl && !params.apiUrl && !params.graphqlUrl) return 'github'

  const serverUrl = params.serverUrl ?? 'https://github.com'
  const server = new URL(serverUrl)
  const serverHost = server.hostname.toLowerCase()
  const serverAuthority = server.host.toLowerCase()
  const serverIsGitHub =
    serverHost === 'github.com' &&
    server.port === '' &&
    trimTrailingSlashes(server.pathname) === ''
  const apiIsGitHub =
    params.apiUrl === undefined ||
    matchesEndpoint(
      params.apiUrl,
      serverIsGitHub ? 'https:' : server.protocol,
      serverIsGitHub ? 'api.github.com' : serverAuthority,
      serverIsGitHub ? '' : '/api/v3',
    )
  const graphqlIsGitHub =
    params.graphqlUrl === undefined ||
    matchesEndpoint(
      params.graphqlUrl,
      serverIsGitHub ? 'https:' : server.protocol,
      serverIsGitHub ? 'api.github.com' : serverAuthority,
      serverIsGitHub ? '/graphql' : '/api/graphql',
    )
  if (apiIsGitHub && graphqlIsGitHub) return 'github'

  throw new UsageError(
    'The custom endpoints are ambiguous. Pass --forge explicitly.',
  )
}

const parseRepository = (
  value: string | undefined,
  serverUrl: string,
  forge: ForgeName,
) => {
  const segments = value?.split('/') ?? []
  if (
    segments.length < 2 ||
    (forge !== 'gitlab' && segments.length !== 2) ||
    segments.some((segment) => !REPOSITORY_SEGMENT_PATTERN.test(segment))
  ) {
    throw new UsageError(
      forge === 'gitlab'
        ? 'Repository must use the form namespace/project. Namespace and project cannot be blank. The namespace can contain multiple segments.'
        : 'Repository must use the form owner/name. Owner and name cannot be blank.',
    )
  }
  const name = segments.pop() as string
  const owner = segments.join('/')
  return { owner, name, serverUrl }
}

const getGitHubHostedApiOrigin = (
  forge: ForgeName,
  serverUrl: string,
): string | undefined => {
  if (forge !== 'github') return undefined
  const server = new URL(serverUrl)
  if (
    server.protocol !== 'https:' ||
    server.port !== '' ||
    trimTrailingSlashes(server.pathname) !== ''
  )
    return undefined

  const hostname = server.hostname.toLowerCase()
  if (hostname === 'github.com') return 'https://api.github.com'
  if (hostname.endsWith('.ghe.com')) return `https://api.${hostname}`
  return undefined
}

const parsePullRequestNumber = (value: string | undefined) => {
  if (!value || !/^\d+$/u.test(value))
    throw new UsageError('Pull request number must be a positive integer.')
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number <= 0)
    throw new UsageError('Pull request number must be a positive integer.')
  return number
}

const parseCommandLine = (argv: readonly string[]) => {
  let parsed: ReturnType<typeof parseArguments>
  try {
    parsed = parseArguments(argv)
  } catch (error) {
    throw new UsageError(formatErrorMessage(error))
  }

  const values = parsed.values
  if (values.help) return { kind: 'help' as const }
  if (values.version) return { kind: 'version' as const }
  const parsedServerUrl = parseUrl(values['server-url'], '--server-url')
  const apiUrl = parseUrl(values['api-url'], '--api-url')
  const graphqlUrl = parseUrl(values['graphql-url'], '--graphql-url')
  const forge = selectForge({
    forge: values.forge,
    serverUrl: parsedServerUrl,
    apiUrl,
    graphqlUrl,
  })
  const serverUrl = parsedServerUrl ?? DEFAULT_SERVER_URLS[forge]
  const checkPr = parsed.positionals[0] === 'check-pr'
  const expectedPositionals = checkPr ? 3 : 1
  if (parsed.positionals.length !== expectedPositionals)
    throw new UsageError(
      checkPr
        ? 'The check-pr command requires a repository and pull request number.'
        : 'Exactly one repository argument is required.',
    )
  if (
    checkPr &&
    (values.from !== undefined ||
      values.name !== undefined ||
      values.tag !== undefined ||
      values['release-version'] !== undefined ||
      values.to !== undefined ||
      values['dry-run'] ||
      values.publish !== undefined ||
      values.prerelease !== undefined ||
      values.latest !== undefined ||
      values['discussion-category-name'] !== undefined ||
      (values.files !== undefined && values.files.length > 0) ||
      values['if-no-files-found'] !== undefined)
  )
    throw new UsageError(
      'Release drafting options cannot be used with check-pr.',
    )
  const repository = parseRepository(
    parsed.positionals[checkPr ? 1 : 0],
    serverUrl,
    forge,
  )

  const options: ParsedOptions = {
    repository,
    forge,
    ...(checkPr
      ? { pullRequestNumber: parsePullRequestNumber(parsed.positionals[2]) }
      : {}),
    from: values.from,
    name: values.name,
    tag: values.tag,
    releaseVersion: values['release-version'],
    to: values.to,
    config: values.config,
    dryRun: values['dry-run'],
    publish: parseOptionalBoolean(values.publish, '--publish') ?? false,
    prerelease: parseOptionalBoolean(values.prerelease, '--prerelease'),
    // Existing parse handling for a mixed-type input (`boolean | 'legacy'`).
    // Generalize if another input needs the same pattern.
    latest: parseOptionalLatest(values.latest),
    discussionCategoryName: values['discussion-category-name'],
    files: parseFilePatterns(values.files),
    ifNoFilesFound: parseIfNoFilesFound(values['if-no-files-found']),
    json: values.json,
    serverUrl,
    apiUrl,
    graphqlUrl,
    token: values.token,
  }
  return { kind: checkPr ? ('check-pr' as const) : ('run' as const), options }
}

const resolveToken = (params: {
  forge: ForgeName
  env: NodeJS.ProcessEnv
  serverUrl: string
  apiUrl?: string
  graphqlUrl?: string
  token?: string
}): string => {
  const explicitToken = params.token?.trim()
  if (explicitToken) return explicitToken

  const server = new URL(params.serverUrl)
  const hostedApiOrigin = getGitHubHostedApiOrigin(
    params.forge,
    params.serverUrl,
  )
  const expectedEndpointOrigin = hostedApiOrigin ?? server.origin.toLowerCase()
  const endpointsMatchCredentialOrigin = [params.apiUrl, params.graphqlUrl]
    .filter((endpoint): endpoint is string => endpoint !== undefined)
    .every(
      (endpoint) =>
        new URL(endpoint).origin.toLowerCase() === expectedEndpointOrigin,
    )
  if (!endpointsMatchCredentialOrigin) {
    throw new UsageError(
      'Automatic environment credentials cannot be used with endpoints on a different origin. Pass --token to authorize the custom endpoints explicitly.',
    )
  }

  const environmentToken =
    params.forge === 'github'
      ? hostedApiOrigin
        ? params.env.GH_TOKEN?.trim() || params.env.GITHUB_TOKEN?.trim()
        : params.env.GH_ENTERPRISE_TOKEN?.trim() ||
          params.env.GITHUB_ENTERPRISE_TOKEN?.trim()
      : params.forge === 'gitea'
        ? params.env.GITEA_TOKEN?.trim()
        : params.forge === 'forgejo'
          ? params.env.FORGEJO_TOKEN?.trim()
          : params.env.GITLAB_TOKEN?.trim()
  if (environmentToken) return environmentToken

  throw new UsageError(
    params.forge === 'github'
      ? hostedApiOrigin
        ? 'No GitHub token is available. Set GH_TOKEN or GITHUB_TOKEN, or pass --token. To use GitHub CLI credentials safely, run `GH_TOKEN="$(gh auth token)" release-drafter ...`.'
        : 'No GitHub Enterprise Server token is available. Set GH_ENTERPRISE_TOKEN or GITHUB_ENTERPRISE_TOKEN, or pass --token.'
      : `No ${params.forge} token is available. Set ${params.forge.toUpperCase()}_TOKEN or pass --token.`,
  )
}

export const createForgeAdapter = ({
  forge,
  options,
}: {
  forge: ForgeName
  options: AdapterOptions
  repository?: Repository
}): CliAdapter => {
  switch (forge) {
    case 'github':
      return new GitHubAdapter(options as GitHubAdapterOptions)
    case 'gitea':
      return new GiteaAdapter(options as RestAdapterOptions)
    case 'forgejo':
      return new ForgejoAdapter(options as RestAdapterOptions)
    case 'gitlab':
      return new GitLabAdapter(options as GitLabAdapterOptions)
  }
}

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
