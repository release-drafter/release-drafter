import http from 'node:http'
import process from 'node:process'
import * as core from '@actions/core'

const PROXY_ENV_VARS = [
  'HTTP_PROXY',
  'http_proxy',
  'HTTPS_PROXY',
  'https_proxy',
] as const

const hasProxyEnvVar = (env: NodeJS.ProcessEnv): boolean =>
  PROXY_ENV_VARS.some((name) => Boolean(env[name]?.trim()))

const hasNodeEnvProxyEnabled = (
  env: NodeJS.ProcessEnv,
  execArgv: readonly string[],
): boolean =>
  env.NODE_USE_ENV_PROXY === '1' ||
  execArgv.includes('--use-env-proxy') ||
  /(?:^|\s)--use-env-proxy(?:\s|$)/.test(env.NODE_OPTIONS ?? '')

const hasNodeEnvProxyDisabled = (
  env: NodeJS.ProcessEnv,
  execArgv: readonly string[],
): boolean =>
  env.NODE_USE_ENV_PROXY === '0' ||
  execArgv.includes('--no-use-env-proxy') ||
  /(?:^|\s)--no-use-env-proxy(?:\s|$)/.test(env.NODE_OPTIONS ?? '')

type SetGlobalProxyFromEnv = (env?: NodeJS.ProcessEnv) => () => void

let hasConfiguredOrWarnedAboutProxy = false
let restoreGlobalProxy: (() => void) | undefined

/**
 * Enable Node.js built-in env proxy routing when proxy env vars are set and
 * neither already enabled nor explicitly disabled, warning once if proxy
 * configuration fails.
 */
export const warnIfEnvProxyDisabled = (
  env: NodeJS.ProcessEnv = process.env,
  execArgv: readonly string[] = process.execArgv,
  setGlobalProxyFromEnv: SetGlobalProxyFromEnv | undefined = (
    http as { setGlobalProxyFromEnv?: SetGlobalProxyFromEnv }
  ).setGlobalProxyFromEnv,
): void => {
  if (hasConfiguredOrWarnedAboutProxy) return
  if (
    !hasProxyEnvVar(env) ||
    hasNodeEnvProxyEnabled(env, execArgv) ||
    hasNodeEnvProxyDisabled(env, execArgv) ||
    typeof setGlobalProxyFromEnv !== 'function'
  ) {
    return
  }

  hasConfiguredOrWarnedAboutProxy = true
  try {
    restoreGlobalProxy = setGlobalProxyFromEnv(env)
  } catch (error) {
    const code =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string'
        ? ` (${error.code})`
        : ''
    core.warning(
      `Failed to configure HTTP proxy from environment variables${code}. Check HTTP_PROXY/HTTPS_PROXY configuration.`,
    )
  }
}

/** Reset the one-time proxy configuration/warning guard between test cases. */
export const resetEnvProxyWarning = (): void => {
  restoreGlobalProxy?.()
  restoreGlobalProxy = undefined
  hasConfiguredOrWarnedAboutProxy = false
}
