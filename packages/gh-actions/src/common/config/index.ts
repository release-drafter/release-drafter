import path from 'node:path'
import process from 'node:process'
import * as core from '@actions/core'
import {
  ConfigLoadError,
  type ConfigTarget,
  createNodeLocalConfigFileReader,
  type LocalConfigFileReader,
  loadConfigChain,
} from '@release-drafter/core'
import {
  fetchGitHubRepositoryConfig,
  type GitHubOctokit,
} from '@release-drafter/github-adapter'
import { actionLogger, createActionGitHubClient } from '#/common/github.ts'
import { ConfigError, describeConfigTarget } from './config-error.ts'

const nodeLocalConfigReader = createNodeLocalConfigFileReader()

const readWorkspaceConfigFile: LocalConfigFileReader = async (
  configPath,
  workspaceRoot,
) => {
  if (!workspaceRoot) {
    throw new Error(
      'env GITHUB_WORKSPACE is not set. Cannot resolve local repo path.',
    )
  }
  core.info(`Looking for config locally at ${configPath}...`)
  try {
    const file = await nodeLocalConfigReader(configPath, workspaceRoot)
    core.info(`Loading from file: ${configPath}`)
    return file
  } catch (error) {
    const errno = error as NodeJS.ErrnoException | null | undefined
    if (errno?.code === 'ENOENT') {
      const failedPath = errno.path
      if (
        failedPath &&
        path.resolve(failedPath) === path.resolve(workspaceRoot)
      ) {
        throw new Error(`Root repo path does not exist: ${workspaceRoot}`, {
          cause: error,
        })
      }
      throw new Error(
        `Config file not found: ${configPath}. Did you clone your sources ? (ex: using @actions/checkout)`,
        { cause: error },
      )
    }
    throw error
  }
}

/** Log each resolved configuration source fetched for an action run. */
export const logFetchedConfigs = (contexts: readonly ConfigTarget[]): void => {
  for (const { path: filepath, ref, repository, scheme } of contexts) {
    const remotePath = `${repository.owner}/${repository.name}/${filepath}${ref ? `@${ref}` : ''}`
    const location =
      scheme === 'file'
        ? `locally from "${filepath}"`
        : `from "${remotePath}"${ref ? '' : ' on the default branch'}`
    core.info(`Config fetched ${location}.`)
  }
}

/**
 * Loads configuration from one or multiple files and resolves with the combined
 * configuration as well as the list of contexts the configuration was loaded
 * from
 */
export async function composeConfigGet(
  configFilename: string,
  currentContext: {
    repo: { owner: string; repo: string }
    ref?: string | undefined
  },
  auth?: string | GitHubOctokit,
) {
  core.debug(
    `composeConfigGet: Starting config composition with filename: ${configFilename}`,
  )
  core.debug(
    `composeConfigGet: Current context - repo: ${currentContext.repo.owner}/${currentContext.repo.repo}, ref: ${currentContext.ref}`,
  )

  const serverUrl = process.env.GITHUB_SERVER_URL ?? 'https://github.com'
  let resolvedOctokit = typeof auth === 'string' ? undefined : auth
  const token = typeof auth === 'string' ? auth : undefined

  try {
    const { config, files } = await loadConfigChain({
      target: configFilename,
      repository: {
        owner: currentContext.repo.owner,
        name: currentContext.repo.repo,
        serverUrl,
      },
      ...(currentContext.ref !== undefined ? { ref: currentContext.ref } : {}),
      cwd: process.env.GITHUB_WORKSPACE ?? '',
      localPathMode: 'repository',
      logger: actionLogger,
      readLocalFile: readWorkspaceConfigFile,
      reader: {
        getRepositoryConfig: (request) => {
          resolvedOctokit ??= createActionGitHubClient(
            token ?? process.env.GITHUB_TOKEN ?? '',
          ).octokit
          return fetchGitHubRepositoryConfig(resolvedOctokit, request)
        },
      },
    })

    const contexts = files.map((file) => file.target)
    core.debug(`composeConfigGet: Resolved ${contexts.length} context(s)`)
    contexts.forEach((ctx, idx) => {
      core.debug(
        `composeConfigGet: Context[${idx}] - scheme: ${ctx.scheme}, filepath: ${ctx.path}, repo: ${ctx.repository.owner}/${ctx.repository.name}`,
      )
    })

    core.debug(
      `composeConfigGet: Config composition complete with ${Object.keys(config).length} keys`,
    )
    return { contexts, config }
  } catch (error) {
    if (error instanceof ConfigLoadError) {
      const targets = error.targets
      const detail = error.detail ?? error.message
      if (error.kind === 'read-local') {
        throw new Error(`Local load failed. ${detail}`, { cause: error })
      }
      if (error.kind === 'read-repo') {
        throw new Error(`Repo load failed. ${detail}`, { cause: error })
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
