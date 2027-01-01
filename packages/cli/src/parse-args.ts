import { parseArgs } from 'node:util'
import {
  formatErrorMessage,
  type IfNoFilesFound,
  type LatestReleaseSetting,
  parseFilePatterns,
  type Repository,
} from '@release-drafter/core'
import {
  DEFAULT_SERVER_URLS,
  type ForgeName,
  selectForge,
  UsageError,
} from './resolve-forge.ts'

type CommonCommandOptions = {
  repository: Repository
  forge: ForgeName
  config: string
  json: boolean
  serverUrl: string
  apiUrl?: string | undefined
  graphqlUrl?: string | undefined
  token?: string | undefined
}

type CheckPrOptions = CommonCommandOptions & {
  pullRequestNumber: number
}

type RunOptions = CommonCommandOptions & {
  from?: string | undefined
  name?: string | undefined
  tag?: string | undefined
  releaseVersion?: string | undefined
  to?: string | undefined
  dryRun: boolean
  publish: boolean
  prerelease?: boolean | undefined
  latest?: LatestReleaseSetting | undefined
  discussionCategoryName?: string | undefined
  files: string[]
  ifNoFilesFound: IfNoFilesFound
}

export const USAGE = `Usage: release-drafter <repository> [options]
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

const normalizeOptionalBooleans = (argv: readonly string[]) => {
  const optionalBooleans = new Set(['--publish', '--prerelease', '--latest'])
  const normalized: string[] = []
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--') {
      normalized.push(...argv.slice(index))
      break
    }
    if (!optionalBooleans.has(argument)) {
      normalized.push(argument)
      continue
    }
    const next = argv[index + 1]
    if (
      next === 'true' ||
      next === 'false' ||
      (argument === '--latest' && next === 'legacy')
    ) {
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

const parsePullRequestNumber = (value: string | undefined) => {
  if (!value || !/^\d+$/u.test(value))
    throw new UsageError('Pull request number must be a positive integer.')
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number <= 0)
    throw new UsageError('Pull request number must be a positive integer.')
  return number
}

export const parseCommandLine = (argv: readonly string[]) => {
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

  const common: CommonCommandOptions = {
    repository,
    forge,
    config: values.config,
    json: values.json,
    serverUrl,
    apiUrl,
    graphqlUrl,
    token: values.token,
  }
  if (checkPr) {
    const options: CheckPrOptions = {
      ...common,
      pullRequestNumber: parsePullRequestNumber(parsed.positionals[2]),
    }
    return { kind: 'check-pr' as const, options }
  }
  const options: RunOptions = {
    ...common,
    from: values.from,
    name: values.name,
    tag: values.tag,
    releaseVersion: values['release-version'],
    to: values.to,
    dryRun: values['dry-run'],
    publish: parseOptionalBoolean(values.publish, '--publish') ?? false,
    prerelease: parseOptionalBoolean(values.prerelease, '--prerelease'),
    // Existing parse handling for a mixed-type input (`boolean | 'legacy'`).
    // Generalize if another input needs the same pattern.
    latest: parseOptionalLatest(values.latest),
    discussionCategoryName: values['discussion-category-name'],
    files: parseFilePatterns(values.files),
    ifNoFilesFound: parseIfNoFilesFound(values['if-no-files-found']),
  }
  return { kind: 'run' as const, options }
}
