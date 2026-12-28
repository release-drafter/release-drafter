import { dirname, isAbsolute, posix, relative, resolve, sep } from 'node:path'
import { TraversalError, type } from 'arktype'
import { load as loadYaml, YAMLException } from 'js-yaml'
import { formatErrorMessage, trimTrailingSlashes } from '../adapter/refs.ts'
import { validateConfigLabelPatterns } from '../label-matcher.ts'
import type { Repository } from '../types.ts'
import {
  applyConfigDefaults,
  type Config,
  configSchema,
} from './config.schema.ts'
import { type ConfigFile, configFileSchema } from './extends.schema.ts'
import {
  LocalConfigFileBoundaryError,
  type LocalConfigFileReader,
} from './local-config-file.ts'
import { type LoadedConfig, mergeConfigChain } from './merge-config-chain.ts'
import {
  type ConfigTarget,
  describeTarget,
  normalizeRepositoryPath,
  type ParsedTarget,
  parseConfigTarget,
  safeTargetText,
  sameRepository,
} from './parse-config-target.ts'

export { mergeConfigChain } from './merge-config-chain.ts'
export {
  type ConfigTarget,
  normalizeRepositoryPath,
  parseConfigTarget,
} from './parse-config-target.ts'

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

export type LoadedConfigChain = {
  config: Record<string, unknown>
  files: LoadedConfig[]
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
