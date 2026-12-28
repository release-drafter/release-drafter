import { dirname, isAbsolute, posix, relative, resolve, sep } from 'node:path'
import { TraversalError, type } from 'arktype'
import { load as loadYaml, YAMLException } from 'js-yaml'
import {
  formatErrorMessage,
  stripBranchRefPrefix,
  trimTrailingSlashes,
} from '../adapter-utils.ts'
import { validateConfigLabelPatterns } from '../label-matcher.ts'
import type { Repository } from '../types.ts'
import {
  applyConfigDefaults,
  type Config,
  configSchema,
} from './config.schema.ts'
import {
  type ConfigFile,
  configFileSchema,
  type MergeStrategy,
} from './extends.schema.ts'
import {
  LocalConfigFileBoundaryError,
  type LocalConfigFileReader,
} from './local-config-file.ts'

const SUPPORTED_EXTENSIONS = ['json', 'yml', 'yaml'] as const
const MAX_EXTENDS_DEPTH = 33

/** Side-effect boundary for config-loader diagnostics. */
export interface ConfigLogger {
  debug(message: string): void
  info(message: string): void
  warning(message: string): void
  error(message: string): void
}

/** Injected repository-content reader used instead of a global forge adapter. */
export interface RepositoryConfigReader {
  getRepositoryConfig(options: {
    repository: Repository
    path: string
    ref?: string
  }): Promise<string>
}

type ConfigScheme = 'file' | 'github'

export type ConfigTarget = {
  scheme: ConfigScheme
  repository: Repository
  path: string
  ref?: string
}

export type ConfigSourcePosition = {
  line: number
  col: number
}

export type ConfigLoadErrorKind =
  | 'read-local'
  | 'read-repo'
  | 'syntax'
  | 'unsafe-key'
  | 'envelope'
  | 'schema'

export class ConfigLoadError extends Error {
  constructor(
    message: string,
    readonly kind: ConfigLoadErrorKind,
    readonly targets: ConfigTarget[],
    readonly position?: ConfigSourcePosition,
    readonly detail?: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'ConfigLoadError'
  }
}

export interface LoadConfigChainOptions {
  /**
   * Config target using `[github:][[owner/]repo:]filepath[@ref]`,
   * `file:relative/path`, or a matching GitHub/GHES `/blob/<ref>/<path>` URL.
   * A repository target without an explicit repository uses `repository`, and a
   * repository-relative path outside an inheritance chain defaults to `.github/`.
   */
  target: string
  repository: Repository
  ref?: string
  cwd: string
  reader: RepositoryConfigReader
  logger: ConfigLogger
  readLocalFile?: LocalConfigFileReader
  /**
   * How `file:` targets resolve paths.
   * - `'cwd'` (default): relative to `cwd`; rejects leading `/` and escaping `..`.
   * - `'repository'`: relative to `.github/` with leading `/` at repository root.
   */
  localPathMode?: 'cwd' | 'repository'
}

export interface LoadConfigOptions extends LoadConfigChainOptions {
  ref: string
}

type ParsedTarget = ConfigTarget & {
  hasExplicitRepository: boolean
  alternatives?: ConfigTarget[]
}

export type LoadedConfig = {
  config: ConfigFile
  target: ConfigTarget
}

export type LoadedConfigChain = {
  config: Record<string, unknown>
  files: LoadedConfig[]
}

const sameRepository = (left: Repository, right: Repository): boolean =>
  left.owner === right.owner &&
  left.name === right.name &&
  trimTrailingSlashes(left.serverUrl) === trimTrailingSlashes(right.serverUrl)

const describeTarget = (target: ConfigTarget): string => {
  const repository = `${target.repository.owner}/${target.repository.name}`
  const ref = target.ref ? `@${target.ref}` : ''
  return `${target.scheme}:${repository}:${target.path}${ref}`
}

const safeTargetText = (target: string): string => {
  const withoutQuery = target.replace(/[?#].*$/, '')
  return withoutQuery.replace(/^(https?:\/\/)[^/@]+@/i, '$1')
}

const targetError = (target: string, detail: string): Error =>
  new Error(
    `Invalid config target "${safeTargetText(target)}": ${detail} Expected [github:][[owner/]repo:]filepath[@ref], file:relative/path, or a matching repository blob URL.`,
  )

const parseBlobUrl = (
  target: string,
  repository: Repository,
): ParsedTarget | undefined => {
  if (!/^https?:\/\//i.test(target)) return undefined

  let targetUrl: URL
  let serverUrl: URL
  try {
    targetUrl = new URL(target)
    serverUrl = new URL(repository.serverUrl)
  } catch {
    throw targetError(target, 'The URL is malformed.')
  }

  if (targetUrl.origin !== serverUrl.origin) {
    throw targetError(
      target,
      'The URL origin does not match the repository server.',
    )
  }

  const serverPrefix = serverUrl.pathname.replace(/^\/+|\/+$/g, '')
  const targetParts = targetUrl.pathname.split('/').filter(Boolean)
  const prefixParts = serverPrefix ? serverPrefix.split('/') : []
  if (!prefixParts.every((part, index) => targetParts[index] === part)) {
    throw targetError(
      target,
      'The URL path does not match the repository server.',
    )
  }

  const parts = targetParts.slice(prefixParts.length)
  if (parts.length < 5 || parts[2] !== 'blob') {
    throw targetError(target, 'The URL must be a repository blob URL.')
  }

  const [owner, name, , ...refAndPathParts] = parts
  if (!owner || !name || refAndPathParts.length < 2) {
    throw targetError(
      target,
      'The blob URL is missing a repository, ref, or path.',
    )
  }

  const targetRepository = {
    owner: decodeURIComponent(owner),
    name: decodeURIComponent(name),
    serverUrl: trimTrailingSlashes(repository.serverUrl),
  }
  const decodedParts = refAndPathParts.map((part) => decodeURIComponent(part))
  const candidates = decodedParts.slice(0, -1).map((_, splitIndex) => ({
    scheme: 'github' as const,
    repository: targetRepository,
    path: `/${decodedParts.slice(splitIndex + 1).join('/')}`,
    ref: stripBranchRefPrefix(decodedParts.slice(0, splitIndex + 1).join('/')),
  }))
  const [primary, ...alternatives] = candidates
  return {
    ...primary,
    hasExplicitRepository: true,
    alternatives,
  }
}

export const parseConfigTarget = (
  value: string,
  context: Pick<ConfigTarget, 'repository' | 'ref'>,
): ParsedTarget => {
  const target = value.trim()
  if (!target) throw targetError(value, 'The target is blank.')
  if (/\s/.test(target)) throw targetError(target, 'Spaces are not allowed.')

  const blobTarget = parseBlobUrl(target, context.repository)
  if (blobTarget) return blobTarget

  const scheme: ConfigScheme = target.startsWith('file:') ? 'file' : 'github'
  let body = target
  if (body.startsWith('file:')) body = body.slice('file:'.length)
  else if (body.startsWith('github:')) body = body.slice('github:'.length)

  const inheritedRef =
    context.ref !== undefined ? stripBranchRefPrefix(context.ref) : undefined

  if (scheme === 'file') {
    if (!body) throw targetError(target, 'The local path is missing.')
    if (body.includes(':') || body.includes('@')) {
      throw targetError(
        target,
        'Local targets cannot contain repository or ref specifiers.',
      )
    }
    return {
      scheme,
      repository: context.repository,
      path: body,
      ref: inheritedRef,
      hasExplicitRepository: false,
    }
  }

  const colonIndex = body.indexOf(':')
  if (colonIndex !== body.lastIndexOf(':')) {
    throw targetError(target, '":" may be specified at most once.')
  }

  let repositorySpecifier: string | undefined
  let pathAndRef = body
  if (colonIndex >= 0) {
    repositorySpecifier = body.slice(0, colonIndex)
    pathAndRef = body.slice(colonIndex + 1)
    if (!repositorySpecifier) {
      throw targetError(target, 'The repository specifier is missing.')
    }
  } else {
    const atIndex = body.lastIndexOf('@')
    const withoutRef = atIndex >= 0 ? body.slice(0, atIndex) : body
    const basename = withoutRef.split('/').at(-1) ?? ''
    if (basename === '.github' || !basename.includes('.')) {
      repositorySpecifier = withoutRef
      pathAndRef = atIndex >= 0 ? body.slice(atIndex) : ''
    }
  }

  let targetRepository = context.repository
  if (repositorySpecifier !== undefined) {
    const repositoryParts = repositorySpecifier.split('/')
    if (
      repositoryParts.length > 2 ||
      repositoryParts.some((part) => part.length === 0)
    ) {
      throw targetError(
        target,
        'The repository must be `repo` or `owner/repo`.',
      )
    }
    targetRepository = {
      owner:
        repositoryParts.length === 2
          ? repositoryParts[0]
          : context.repository.owner,
      name:
        repositoryParts.length === 2 ? repositoryParts[1] : repositoryParts[0],
      serverUrl: trimTrailingSlashes(context.repository.serverUrl),
    }
  }

  const atIndex = pathAndRef.lastIndexOf('@')
  if (atIndex !== pathAndRef.indexOf('@')) {
    throw targetError(target, '"@" may be specified at most once.')
  }

  const path = atIndex >= 0 ? pathAndRef.slice(0, atIndex) : pathAndRef
  const explicitRef = atIndex >= 0 ? pathAndRef.slice(atIndex + 1) : undefined
  if (atIndex >= 0 && !explicitRef) {
    throw targetError(target, 'The ref specifier is empty.')
  }

  return {
    scheme,
    repository: targetRepository,
    path,
    ref:
      (explicitRef !== undefined
        ? stripBranchRefPrefix(explicitRef)
        : undefined) ??
      (sameRepository(targetRepository, context.repository)
        ? inheritedRef
        : undefined),
    hasExplicitRepository: repositorySpecifier !== undefined,
  }
}

const ensureSupportedExtension = (target: ConfigTarget): void => {
  const extension = target.path.split('.').pop()?.toLowerCase()
  if (
    !extension ||
    !SUPPORTED_EXTENSIONS.includes(
      extension as (typeof SUPPORTED_EXTENSIONS)[number],
    )
  ) {
    throw new Error(
      `Unsupported config extension for ${describeTarget(target)}. Supported extensions are .json, .yml, and .yaml.`,
    )
  }
}

export const normalizeRepositoryPath = (
  target: ConfigTarget,
  parent?: ConfigTarget,
): string => {
  const rawPath = target.path.replaceAll('\\', '/')
  let normalized: string

  if (rawPath.startsWith('/')) {
    normalized = posix.normalize(rawPath).replace(/^\/+/, '')
  } else if (
    parent &&
    sameRepository(target.repository, parent.repository) &&
    target.ref === parent.ref
  ) {
    normalized = posix.normalize(
      posix.join(posix.dirname(parent.path.replaceAll('\\', '/')), rawPath),
    )
  } else {
    const trimmed = rawPath.replace(/^(?:\.\/)+/, '')
    normalized = posix.normalize(
      trimmed.startsWith('.github/') ? trimmed : posix.join('.github', rawPath),
    )
  }

  if (!normalized || normalized === '..' || normalized.startsWith('../')) {
    throw new Error(
      `Repository config path escapes the repository for ${describeTarget(target)}.`,
    )
  }
  return normalized
}

const normalizeLocalPathLexically = (
  target: ConfigTarget,
  parent: ConfigTarget | undefined,
  cwd: string,
): { absolutePath: string; relativePath: string } => {
  if (isAbsolute(target.path)) {
    throw new Error(
      `Local config path must be relative for ${describeTarget(target)}.`,
    )
  }

  const base = parent?.scheme === 'file' ? dirname(parent.path) : ''
  const candidate = resolve(cwd, base, target.path)
  const relativePath = relative(resolve(cwd), candidate)
  if (
    !relativePath ||
    relativePath === '..' ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath)
  ) {
    throw new Error(
      `Local config path must remain within cwd for ${describeTarget(target)}.`,
    )
  }
  return {
    absolutePath: candidate,
    relativePath: relativePath.split(sep).join('/'),
  }
}

const isNotFoundError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') return false
  const candidate = error as {
    status?: unknown
    statusCode?: unknown
    code?: unknown
    response?: { status?: unknown }
    message?: unknown
  }
  if (
    candidate.status === 404 ||
    candidate.statusCode === 404 ||
    candidate.response?.status === 404 ||
    candidate.code === 'ENOENT' ||
    candidate.code === 'NOT_FOUND'
  ) {
    return true
  }
  return (
    typeof candidate.message === 'string' &&
    /(?:\b404\b|not[ -]?found|no such file)/i.test(candidate.message)
  )
}

const assertAllowedSchemeTransition = (
  target: ConfigTarget,
  parent?: ConfigTarget,
): void => {
  if (parent?.scheme === 'github' && target.scheme === 'file') {
    throw new Error(
      `The _extends chain cannot transition from github to file at ${describeTarget(target)}.`,
    )
  }
}

const normalizeTargetPath = (
  target: ConfigTarget,
  parent: ConfigTarget | undefined,
  options: Pick<LoadConfigChainOptions, 'cwd' | 'localPathMode'>,
): { absolutePath?: string; relativePath: string } => {
  assertAllowedSchemeTransition(target, parent)
  if (target.scheme === 'file') {
    if (options.localPathMode === 'repository') {
      const relativePath = normalizeRepositoryPath(target, parent)
      return {
        absolutePath: options.cwd
          ? resolve(options.cwd, relativePath)
          : relativePath,
        relativePath,
      }
    }
    return normalizeLocalPathLexically(target, parent, options.cwd)
  }
  return { relativePath: normalizeRepositoryPath(target, parent) }
}

const getYamlErrorPosition = (
  error: unknown,
): ConfigSourcePosition | undefined => {
  if (!(error instanceof YAMLException) || !error.mark) return undefined
  return { line: error.mark.line + 1, col: error.mark.column + 1 }
}

const DANGEROUS_CONFIG_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const rejectDangerousConfigKeys = (
  value: unknown,
  target: ConfigTarget,
  path = '$',
  visited = new WeakSet<object>(),
): void => {
  if (value === null || typeof value !== 'object' || visited.has(value)) return
  visited.add(value)

  for (const key of Object.keys(value)) {
    const keyPath = `${path}.${key}`
    if (DANGEROUS_CONFIG_KEYS.has(key)) {
      const detail = `Unsafe config key '${key}' at ${keyPath}.`
      throw new ConfigLoadError(
        `Unsafe config key '${key}' at ${keyPath} in ${describeTarget(target)}.`,
        'unsafe-key',
        [target],
        undefined,
        detail,
      )
    }
    rejectDangerousConfigKeys(
      (value as Record<string, unknown>)[key],
      target,
      keyPath,
      visited,
    )
  }
}

/** Parses a YAML document with Release Drafter's alias expansion limit. */
export const parseYaml = (contents: string): unknown =>
  loadYaml(contents, { maxAliases: 25 })

const parseConfigFile = (
  contents: string,
  target: ConfigTarget,
): ConfigFile => {
  const extension = target.path.split('.').pop()?.toLowerCase()
  let rawConfig: unknown
  try {
    rawConfig =
      extension === 'json' ? JSON.parse(contents) : parseYaml(contents)
  } catch (error) {
    const detail = formatErrorMessage(error)
    throw new ConfigLoadError(
      `Could not parse config syntax in ${describeTarget(target)}.`,
      'syntax',
      [target],
      getYamlErrorPosition(error),
      detail,
      { cause: error },
    )
  }

  rejectDangerousConfigKeys(rawConfig, target)

  const parsed = configFileSchema(rawConfig)
  if (parsed instanceof type.errors) {
    throw new ConfigLoadError(
      `Invalid config inheritance envelope in ${describeTarget(target)}:\n${parsed.summary}`,
      'envelope',
      [target],
      undefined,
      parsed.summary,
      { cause: new TraversalError(parsed) },
    )
  }
  return parsed
}

const loadSingleConfigFile = async (
  target: ConfigTarget,
  options: LoadConfigChainOptions,
  parent?: ConfigTarget,
): Promise<LoadedConfig> => {
  const normalizedPath = normalizeTargetPath(target, parent, options)

  if (target.scheme === 'file') {
    const fetchedTarget = { ...target, path: normalizedPath.relativePath }
    ensureSupportedExtension(fetchedTarget)
    if (!options.readLocalFile) {
      throw new Error(
        `No local file reader was provided for ${describeTarget(fetchedTarget)}.`,
      )
    }
    let contents: string
    try {
      const localFile = await options.readLocalFile(
        normalizedPath.absolutePath ?? normalizedPath.relativePath,
        options.cwd,
      )
      const relativePath = relative(
        localFile.canonicalCwd,
        localFile.canonicalPath,
      )
        .split(sep)
        .join('/')
      fetchedTarget.path = relativePath
      contents = localFile.contents
    } catch (error) {
      if (error instanceof LocalConfigFileBoundaryError) {
        const detail =
          error.reason === 'outside-cwd'
            ? 'Local config path must remain within cwd'
            : 'Local config path changed while it was being opened'
        throw new Error(`${detail} for ${describeTarget(fetchedTarget)}.`)
      }
      const detail = formatErrorMessage(error)
      throw new ConfigLoadError(
        `Could not read local config ${describeTarget(fetchedTarget)}.`,
        'read-local',
        [fetchedTarget],
        undefined,
        detail,
        { cause: error },
      )
    }
    return {
      config: parseConfigFile(contents, fetchedTarget),
      target: fetchedTarget,
    }
  }

  const fetchedTarget = {
    ...target,
    path: normalizedPath.relativePath,
  }
  ensureSupportedExtension(fetchedTarget)
  let contents: string
  try {
    contents = await options.reader.getRepositoryConfig({
      repository: fetchedTarget.repository,
      path: fetchedTarget.path,
      ref: fetchedTarget.ref,
    })
  } catch (error) {
    const detail = formatErrorMessage(error)
    const safeError = new ConfigLoadError(
      `Could not read repository config ${describeTarget(fetchedTarget)}.`,
      'read-repo',
      [fetchedTarget],
      undefined,
      detail,
      { cause: error },
    ) as ConfigLoadError & { configNotFound?: boolean }
    safeError.configNotFound = isNotFoundError(error)
    throw safeError
  }
  return {
    config: parseConfigFile(contents, fetchedTarget),
    target: fetchedTarget,
  }
}

const loadConfigFile = async (
  target: ParsedTarget | ConfigTarget,
  options: LoadConfigChainOptions,
  parent?: ConfigTarget,
): Promise<LoadedConfig> => {
  const { alternatives = [], ...primary } = target as ParsedTarget
  const candidates: ConfigTarget[] = [primary, ...alternatives]
  let lastNotFound: unknown

  for (const candidate of candidates) {
    try {
      return await loadSingleConfigFile(candidate, options, parent)
    } catch (error) {
      const configNotFound =
        error instanceof Error &&
        (error as Error & { configNotFound?: boolean }).configNotFound === true
      if (!configNotFound) throw error
      lastNotFound = error
    }
  }

  throw lastNotFound
}

const recursionKey = (target: ConfigTarget): string =>
  [
    target.scheme,
    trimTrailingSlashes(target.repository.serverUrl),
    target.repository.owner,
    target.repository.name,
    target.ref ?? '',
    target.path,
  ].join('\u0000')

const localFileAlreadyLoaded = (
  files: LoadedConfig[],
  candidate: ConfigTarget,
): boolean =>
  candidate.scheme === 'github' &&
  files.some(
    ({ target }) =>
      target.scheme === 'file' &&
      sameRepository(target.repository, candidate.repository) &&
      target.path.replaceAll('\\', '/') ===
        candidate.path.replaceAll('\\', '/'),
  )

const toMergeableList = (
  value: unknown,
  strategy: MergeStrategy,
  key: string,
  description: string,
): unknown[] => {
  // YAML parses an empty value (`categories:`) to null; treat it like an
  // absent key so merging to/from it works.
  if (value == null) return []
  if (!Array.isArray(value)) {
    throw new Error(
      `Cannot ${strategy} '${key}': ${description} is not a list (got ${typeof value}).`,
    )
  }
  return value
}

export const mergeConfigChain = (
  files: LoadedConfig[],
  logger: ConfigLogger,
): Record<string, unknown> => {
  const merged: Record<string, unknown> = {}
  for (const { config, target } of [...files].reverse()) {
    const { _extends, ...ownConfig } = config
    const strategies = _extends?.strategy ?? {}

    for (const key of Object.keys(strategies)) {
      if (!Object.hasOwn(ownConfig, key)) {
        logger.warning(
          `_extends strategy declares '${key}' in ${describeTarget(target)}, but that file does not set '${key}'.`,
        )
      }
    }

    for (const [key, value] of Object.entries(ownConfig)) {
      const strategy = Object.hasOwn(strategies, key)
        ? strategies[key]
        : 'override'
      if (strategy === 'override') {
        Object.defineProperty(merged, key, {
          value,
          enumerable: true,
          writable: true,
          configurable: true,
        })
        continue
      }

      const inherited = toMergeableList(
        Object.hasOwn(merged, key) ? merged[key] : undefined,
        strategy,
        key,
        `the value inherited by ${describeTarget(target)}`,
      )
      const own = toMergeableList(
        value,
        strategy,
        key,
        `the value in ${describeTarget(target)}`,
      )
      Object.defineProperty(merged, key, {
        value:
          strategy === 'append'
            ? [...inherited, ...own]
            : [...own, ...inherited],
        enumerable: true,
        writable: true,
        configurable: true,
      })
      logger.info(
        `_extends strategy ${strategy} merged ${own.length} '${key}' item(s) in ${describeTarget(target)}.`,
      )
    }
  }
  return merged
}

/**
 * Loads and composes a raw configuration chain without running a specific
 * action schema validator. Used by GitHub Actions (Drafter, Autolabeler,
 * Check PR) and by `loadConfig`.
 */
export async function loadConfigChain(
  options: LoadConfigChainOptions,
): Promise<LoadedConfigChain> {
  const initialTarget = parseConfigTarget(options.target, {
    repository: options.repository,
    ref: options.ref,
  })
  const canUseOrgFallback =
    initialTarget.scheme === 'github' &&
    !initialTarget.hasExplicitRepository &&
    sameRepository(initialTarget.repository, options.repository) &&
    options.repository.name !== '.github'

  options.logger.debug(`Loading config ${describeTarget(initialTarget)}.`)

  let initial: LoadedConfig
  try {
    initial = await loadConfigFile(initialTarget, options)
  } catch (error) {
    const configNotFound =
      error instanceof Error &&
      (error as Error & { configNotFound?: boolean }).configNotFound === true
    if (!canUseOrgFallback || !configNotFound) throw error

    const fallbackTarget: ConfigTarget = {
      ...initialTarget,
      repository: { ...options.repository, name: '.github' },
      ref: undefined,
    }
    options.logger.info(
      `Config not found in ${options.repository.owner}/${options.repository.name}; falling back to ${options.repository.owner}/.github.`,
    )
    initial = await loadConfigFile(fallbackTarget, options)
  }

  const files: LoadedConfig[] = [initial]
  const loadedTargets = new Set([recursionKey(initial.target)])
  let current = initial
  let depth = 0

  while (current.config._extends) {
    depth += 1
    if (depth > MAX_EXTENDS_DEPTH) {
      options.logger.error(
        `Maximum _extends depth (${MAX_EXTENDS_DEPTH}) exceeded at ${describeTarget(current.target)}.`,
      )
      throw new Error(
        `Maximum _extends depth (${MAX_EXTENDS_DEPTH}) exceeded at ${describeTarget(current.target)}.`,
      )
    }

    const declaration = current.config._extends
    const parsedParent = parseConfigTarget(declaration.from, current.target)
    if (!parsedParent.path) {
      parsedParent.path = posix.basename(
        current.target.path.replaceAll('\\', '/'),
      )
    }

    const normalizedParent: ConfigTarget = {
      ...parsedParent,
      path: normalizeTargetPath(parsedParent, current.target, options)
        .relativePath,
    }
    const key = recursionKey(normalizedParent)
    if (
      loadedTargets.has(key) ||
      localFileAlreadyLoaded(files, normalizedParent)
    ) {
      options.logger.warning(
        `Recursion detected. Ignoring "_extends: ${safeTargetText(declaration.from)}" in ${describeTarget(current.target)}.`,
      )
      break
    }

    options.logger.debug(
      `Loading inherited config ${describeTarget(normalizedParent)}.`,
    )
    const inherited = await loadConfigFile(
      parsedParent,
      options,
      current.target,
    )
    const inheritedKey = recursionKey(inherited.target)
    if (
      loadedTargets.has(inheritedKey) ||
      localFileAlreadyLoaded(files, inherited.target)
    ) {
      options.logger.warning(
        `Recursion detected. Ignoring "_extends: ${safeTargetText(declaration.from)}" in ${describeTarget(current.target)}.`,
      )
      break
    }
    files.push(inherited)
    loadedTargets.add(inheritedKey)
    current = inherited
  }

  return {
    config: mergeConfigChain(files, options.logger),
    files,
  }
}

/**
 * Loads, composes, and validates a Release Drafter configuration.
 *
 * All I/O and logging are injected. The loader does not read environment
 * variables, `process`, a global workspace, or the network directly.
 */
export async function loadConfig(options: LoadConfigOptions): Promise<Config> {
  const { config: merged, files } = await loadConfigChain(options)
  const parsed = configSchema(merged)
  if (parsed instanceof type.errors) {
    throw new ConfigLoadError(
      `Invalid merged config rooted at ${describeTarget(files[0].target)}:\n${parsed.summary}`,
      'schema',
      files.map((file) => file.target),
      undefined,
      parsed.summary,
      { cause: new TraversalError(parsed) },
    )
  }
  const labelPatternErrors = validateConfigLabelPatterns(parsed)
  if (labelPatternErrors.length > 0) {
    const summary = labelPatternErrors.join('\n')
    throw new ConfigLoadError(
      `Invalid merged config rooted at ${describeTarget(files[0].target)}:\n${summary}`,
      'schema',
      files.map((file) => file.target),
      undefined,
      summary,
    )
  }
  return applyConfigDefaults(parsed)
}
