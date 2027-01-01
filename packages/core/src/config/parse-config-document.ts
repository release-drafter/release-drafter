import { TraversalError, type } from 'arktype'
import { load as loadYaml, YAMLException } from 'js-yaml'
import { formatErrorMessage } from '#/errors.ts'
import { type ConfigFile, configFileSchema } from './extends.schema.ts'
import { type ConfigTarget, describeTarget } from './parse-config-target.ts'

type ConfigSourcePosition = {
  line: number
  col: number
}

type ConfigLoadErrorKind =
  | 'read-local'
  | 'read-repo'
  | 'syntax'
  | 'unsafe-key'
  | 'envelope'
  | 'schema'

export class ConfigLoadError extends Error {
  readonly kind: ConfigLoadErrorKind
  readonly targets: ConfigTarget[]
  readonly position?: ConfigSourcePosition | undefined
  readonly detail?: string | undefined
  readonly configNotFound?: boolean | undefined

  constructor(
    message: string,
    kind: ConfigLoadErrorKind,
    targets: ConfigTarget[],
    position?: ConfigSourcePosition,
    detail?: string,
    options?: ErrorOptions & { configNotFound?: boolean },
  ) {
    super(message, options)
    this.name = 'ConfigLoadError'
    this.kind = kind
    this.targets = targets
    this.position = position
    this.detail = detail
    this.configNotFound = options?.configNotFound
  }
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
  target?: ConfigTarget,
  path = '$',
  visited = new WeakSet<object>(),
): void => {
  if (value === null || typeof value !== 'object' || visited.has(value)) return
  visited.add(value)

  for (const key of Object.keys(value)) {
    const keyPath = `${path}.${key}`
    if (DANGEROUS_CONFIG_KEYS.has(key)) {
      const detail = `Unsafe config key '${key}' at ${keyPath}.`
      if (target) {
        throw new ConfigLoadError(
          `Unsafe config key '${key}' at ${keyPath} in ${describeTarget(target)}.`,
          'unsafe-key',
          [target],
          undefined,
          detail,
        )
      }
      throw new Error(detail)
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
const parseYaml = (contents: string): unknown =>
  loadYaml(contents, { maxAliases: 25 })

/**
 * Parses a YAML document with alias expansion limits and rejects prototype-
 * polluting keys (`__proto__`, `constructor`, `prototype`).
 */
export const parseYamlDocument = (contents: string): unknown => {
  const parsed = parseYaml(contents)
  rejectDangerousConfigKeys(parsed)
  return parsed
}

export const parseConfigDocument = (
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
