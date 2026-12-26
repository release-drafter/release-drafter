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

let hasWarnedAboutProxy = false

/** Warn once when proxy env vars are configured without Node 24 env proxy support. */
export const warnIfEnvProxyDisabled = (
  env: NodeJS.ProcessEnv = process.env,
  execArgv: readonly string[] = process.execArgv,
): void => {
  if (hasWarnedAboutProxy) return
  if (!hasProxyEnvVar(env) || hasNodeEnvProxyEnabled(env, execArgv)) return

  hasWarnedAboutProxy = true
  core.warning(
    'Proxy environment variables (HTTP_PROXY/HTTPS_PROXY) are set, but NODE_USE_ENV_PROXY is not enabled. Set NODE_USE_ENV_PROXY=1 in your workflow env or self-hosted runner .env file so Node.js routes GitHub API requests through the proxy.',
  )
}

/**
 * Reset the one-time proxy warning guard between test cases.
 *
 * @testonly
 */
export const resetEnvProxyWarning = (): void => {
  hasWarnedAboutProxy = false
}
