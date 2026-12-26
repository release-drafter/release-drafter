import { TraversalError, type } from 'arktype'
import { load as parseYaml, YAMLException } from 'js-yaml'
import { ConfigError } from './config-error.ts'
import { configFileSchema } from './extends.schema.ts'
import { getConfigFileFromFs } from './get-config-file-from-fs.ts'
import { getConfigFileFromRepo } from './get-config-file-from-repo.ts'
import { normalizeFilepath } from './normalize-filepath.ts'
import {
  type ConfigTarget,
  describeConfigTarget,
} from './parse-config-target.ts'

const SUPPORTED_FILE_EXTENSIONS = ['json', 'yml', 'yaml']

const getYamlErrorPosition = (
  error: unknown,
): { line: number; col: number } | undefined => {
  if (!(error instanceof YAMLException) || !error.mark) return undefined
  return { line: error.mark.line + 1, col: error.mark.column + 1 }
}

export const getConfigFile = async (
  configTarget: ConfigTarget,
  parentTarget?: ConfigTarget,
  token?: string,
) => {
  const _configTarget = structuredClone(configTarget)
  const fileExtension = (
    _configTarget.filepath.split('.').pop() as string
  ).toLowerCase()

  if (!SUPPORTED_FILE_EXTENSIONS.includes(fileExtension)) {
    throw new Error(
      `Unsupported file extension: .${fileExtension}. Supported extensions are: ${SUPPORTED_FILE_EXTENSIONS.join(', ')}`,
    )
  }

  if (parentTarget?.scheme) {
    if (parentTarget?.scheme === 'github' && _configTarget.scheme === 'file') {
      throw new Error(
        `The '_extends' import-chain cannot contain github: to file: scheme transitions. Please change '_extends: ${configTarget.scheme}:${configTarget.filepath}' to use the github: scheme. ex: '_extends: ${parentTarget.repo.owner}/${parentTarget.repo.repo}:${configTarget.filepath}'`,
      )
    }
  }

  const filepath = normalizeFilepath(_configTarget, parentTarget)

  _configTarget.filepath = filepath

  const loadFromFs = _configTarget.scheme === 'file'

  // Fetch config file
  let configRaw: string
  if (loadFromFs) {
    try {
      configRaw = getConfigFileFromFs(_configTarget.filepath)
    } catch (error) {
      throw new Error(`Local load failed. ${(error as Error).message}`)
    }
  } else {
    try {
      configRaw = await getConfigFileFromRepo(_configTarget, token)
    } catch (error) {
      throw new Error(`Repo load failed. ${(error as Error).message}`)
    }
  }

  let rawConfig: unknown
  try {
    rawConfig =
      fileExtension === 'json'
        ? JSON.parse(configRaw)
        : parseYaml(configRaw, { maxAliases: 25 })
  } catch (error) {
    throw new ConfigError(
      `Invalid config in ${describeConfigTarget(_configTarget)}:\n${error instanceof Error ? error.message : String(error)}`,
      [_configTarget],
      getYamlErrorPosition(error),
      { cause: error },
    )
  }

  const parsed = configFileSchema(rawConfig)
  if (parsed instanceof type.errors) {
    throw new ConfigError(
      `Invalid config in ${describeConfigTarget(_configTarget)}:\n${parsed.summary}`,
      [_configTarget],
      undefined,
      { cause: new TraversalError(parsed) },
    )
  }

  return { config: parsed, fetchedFrom: _configTarget }
}
