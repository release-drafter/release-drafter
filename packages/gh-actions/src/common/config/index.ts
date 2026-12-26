import path from 'node:path'
import process from 'node:process'
import * as core from '@actions/core'
import {
  ConfigLoadError,
  type ConfigTarget as CoreConfigTarget,
  type LocalConfigFileReader,
  loadConfigChain,
} from '@release-drafter/core'
import { actionLogger } from '../github.ts'
import {
  ConfigError,
  type ConfigTarget,
  describeConfigTarget,
} from './config-error.ts'
import { getConfigFileFromFs } from './get-config-file-from-fs.ts'
import { getConfigFileFromRepo } from './get-config-file-from-repo.ts'

const toActionConfigTarget = (target: CoreConfigTarget): ConfigTarget => ({
  scheme: target.scheme,
  filepath: target.path,
  ref: target.ref,
  repo: {
    owner: target.repository.owner,
    repo: target.repository.name,
  },
})

const readWorkspaceConfigFile: LocalConfigFileReader = async (
  configPath,
  workspaceRoot,
) => {
  const relativePath = workspaceRoot
    ? path.relative(workspaceRoot, configPath)
    : configPath
  const contents = getConfigFileFromFs(relativePath)
  return {
    contents,
    canonicalCwd: workspaceRoot,
    canonicalPath: path.join(workspaceRoot, relativePath),
  }
}

/**
 * Loads configuration from one or multiple files and resolves with
 * the combined configuration as well as the list of contexts the configuration
 * was loaded from
 */
export async function composeConfigGet(
  configFilename: string,
  currentContext: {
    repo: { owner: string; repo: string }
    ref?: string
  },
  token?: string,
) {
  core.debug(
    `composeConfigGet: Starting config composition with filename: ${configFilename}`,
  )
  core.debug(
    `composeConfigGet: Current context - repo: ${currentContext.repo.owner}/${currentContext.repo.repo}, ref: ${currentContext.ref}`,
  )

  const serverUrl = process.env.GITHUB_SERVER_URL ?? 'https://github.com'

  try {
    const { config, files } = await loadConfigChain({
      target: configFilename,
      repository: {
        owner: currentContext.repo.owner,
        name: currentContext.repo.repo,
        serverUrl,
      },
      ref: currentContext.ref,
      cwd: process.env.GITHUB_WORKSPACE ?? '',
      localPathMode: 'repository',
      logger: actionLogger,
      readLocalFile: readWorkspaceConfigFile,
      reader: {
        getRepositoryConfig: ({ repository, path: filepath, ref }) =>
          getConfigFileFromRepo(
            {
              scheme: 'github',
              filepath,
              ref,
              repo: { owner: repository.owner, repo: repository.name },
            },
            token,
          ),
      },
    })

    const contexts = files.map((file) => toActionConfigTarget(file.target))
    core.debug(`composeConfigGet: Resolved ${contexts.length} context(s)`)
    contexts.forEach((ctx, idx) => {
      core.debug(
        `composeConfigGet: Context[${idx}] - scheme: ${ctx.scheme}, filepath: ${ctx.filepath}${ctx.repo ? `, repo: ${ctx.repo.owner}/${ctx.repo.repo}` : ''}`,
      )
    })

    core.debug(
      `composeConfigGet: Config composition complete with ${Object.keys(config).length} keys`,
    )
    return { contexts, config }
  } catch (error) {
    if (error instanceof ConfigLoadError) {
      const targets = error.targets.map(toActionConfigTarget)
      const detail = error.detail ?? error.message
      if (error.kind === 'read-local') {
        throw new Error(`Local load failed. ${detail}`, { cause: error.cause })
      }
      if (error.kind === 'read-repo') {
        throw new Error(`Repo load failed. ${detail}`, { cause: error.cause })
      }
      if (
        error.kind === 'syntax' ||
        error.kind === 'envelope' ||
        error.kind === 'unsafe-key'
      ) {
        const source =
          targets.length > 0
            ? targets.map(describeConfigTarget).join(', ')
            : configFilename
        throw new ConfigError(
          `Invalid config in ${source}:\n${detail}`,
          targets,
          error.position,
          { cause: error.cause ?? error },
        )
      }
    }
    throw error
  }
}
