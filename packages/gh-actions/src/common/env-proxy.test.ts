import * as core from '@actions/core'
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { configureEnvProxy, resetEnvProxy } from './env-proxy.ts'

describe('Action GitHub proxy configuration', () => {
  beforeEach(() => {
    resetEnvProxy()
    vi.mocked(core.warning).mockClear()
  })

  it.each([
    { HTTP_PROXY: 'http://http-proxy.example.com:8080' },
    { HTTPS_PROXY: 'http://https-proxy.example.com:8080' },
    { https_proxy: 'http://https-proxy.example.com:8080' },
  ])(
    'configures global env proxy once without warning when setGlobalProxyFromEnv is available: %j',
    (env) => {
      const restore = vi.fn<() => void>()
      const setGlobalProxyFromEnv = vi.fn<() => () => void>(() => restore)

      configureEnvProxy(env, [], setGlobalProxyFromEnv)
      configureEnvProxy(env, [], setGlobalProxyFromEnv)

      expect(setGlobalProxyFromEnv).toHaveBeenCalledTimes(1)
      expect(setGlobalProxyFromEnv).toHaveBeenCalledWith(env)
      expect(core.warning).not.toHaveBeenCalled()

      resetEnvProxy()
      expect(restore).toHaveBeenCalledTimes(1)
    },
  )

  it.each([
    {
      HTTPS_PROXY: 'http://https-proxy.example.com:8080',
      NODE_USE_ENV_PROXY: '0',
    },
    {
      HTTPS_PROXY: 'http://https-proxy.example.com:8080',
      NODE_OPTIONS: '--no-use-env-proxy',
    },
  ])(
    'respects explicit env proxy opt-out without configuring or warning: %j',
    (env) => {
      const setGlobalProxyFromEnv = vi.fn<() => () => void>()

      configureEnvProxy(env, [], setGlobalProxyFromEnv)

      expect(setGlobalProxyFromEnv).not.toHaveBeenCalled()
      expect(core.warning).not.toHaveBeenCalled()
    },
  )

  it('warns once on older runner Node 24 binaries without setGlobalProxyFromEnv', () => {
    const env = { HTTPS_PROXY: 'http://https-proxy.example.com:8080' }
    // Cast null to bypass the default parameter and simulate Node <24.14.0.
    const unavailable = null as unknown as undefined

    configureEnvProxy(env, [], unavailable)
    configureEnvProxy(env, [], unavailable)

    expect(core.warning).toHaveBeenCalledTimes(1)
    expect(core.warning).toHaveBeenCalledWith(
      expect.stringContaining('NODE_USE_ENV_PROXY=1'),
    )
  })

  it('warns once without leaking credentials when setGlobalProxyFromEnv throws', () => {
    const env = { HTTPS_PROXY: 'http://https-proxy.example.com:8080' }
    const throwingConfigure = vi.fn<() => () => void>(() => {
      throw Object.assign(
        new Error(
          'Invalid proxy URL: http://user:super-secret@proxy.example:8080',
        ),
        { code: 'ERR_PROXY_INVALID_CONFIG' },
      )
    })

    configureEnvProxy(env, [], throwingConfigure)
    configureEnvProxy(env, [], throwingConfigure)

    expect(throwingConfigure).toHaveBeenCalledTimes(1)
    expect(core.warning).toHaveBeenCalledTimes(1)
    expect(core.warning).toHaveBeenCalledWith(
      expect.stringContaining('ERR_PROXY_INVALID_CONFIG'),
    )
    expect(core.warning).not.toHaveBeenCalledWith(
      expect.stringContaining('super-secret'),
    )
  })

  it.each([
    {},
    { HTTP_PROXY: '   ', HTTPS_PROXY: '' },
    {
      HTTPS_PROXY: 'http://https-proxy.example.com:8080',
      NODE_USE_ENV_PROXY: '1',
    },
    {
      HTTP_PROXY: 'http://http-proxy.example.com:8080',
      NODE_OPTIONS: '--max-old-space-size=4096 --use-env-proxy',
    },
  ])(
    'does not configure or warn when proxy handling is not needed: %j',
    (env) => {
      const setGlobalProxyFromEnv = vi.fn<() => () => void>()
      configureEnvProxy(env, [], setGlobalProxyFromEnv)

      expect(setGlobalProxyFromEnv).not.toHaveBeenCalled()
      expect(core.warning).not.toHaveBeenCalled()
    },
  )

  it('does not configure or warn when Node was launched with --use-env-proxy', () => {
    const setGlobalProxyFromEnv = vi.fn<() => () => void>()
    configureEnvProxy(
      { HTTPS_PROXY: 'http://https-proxy.example.com:8080' },
      ['--use-env-proxy'],
      setGlobalProxyFromEnv,
    )

    expect(setGlobalProxyFromEnv).not.toHaveBeenCalled()
    expect(core.warning).not.toHaveBeenCalled()
  })
})
