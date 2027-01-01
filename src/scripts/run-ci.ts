import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const CI_COMMAND =
  'vp run generate:action-metadata && vp check && vp run test:run && vp run generate:schemas && vp run build:actions && vp test run --config vitest.artifacts.config.ts && vp run check:workspaces'

export function shouldCleanNodeModules(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return Boolean(env.RENOVATE_POST_UPGRADE_COMMAND_DATA_FILE)
}

export function runCi(
  options: {
    command?: string
    cwd?: string
    env?: NodeJS.ProcessEnv
  } = {},
): number {
  const command = options.command ?? CI_COMMAND
  const cwd = options.cwd ?? process.cwd()
  const env = options.env ?? process.env
  try {
    const result = spawnSync(command, {
      cwd,
      env,
      shell: true,
      stdio: 'inherit',
    })
    return result.status ?? 1
  } finally {
    // Renovate reuses the repository checkout across branches with `git clean -fd`,
    // leaving gitignored `node_modules/` behind after `postUpgradeTasks`.
    // Vite+ writes caches inside `node_modules/`, advancing its mtime past
    // `node_modules/.package-lock.json`; npm Arborist then discards the hidden
    // lockfile during `lockFileMaintenance`, reusing stale on-disk packages and
    // stripping `resolved` and `integrity` from `package-lock.json`.
    if (shouldCleanNodeModules(env)) {
      rmSync(join(cwd, 'node_modules'), { recursive: true, force: true })
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exit(runCi())
}
