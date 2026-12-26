import * as core from '@actions/core'
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { resetEnvProxyWarning, warnIfEnvProxyDisabled } from './github-fetch.ts'

describe('Action GitHub proxy warning', () => {
  beforeEach(() => {
    resetEnvProxyWarning()
    vi.mocked(core.warning).mockClear()
  })

  it.each([
    { HTTP_PROXY: 'http://http-proxy.example.com:8080' },
    { http_proxy: 'http://http-proxy.example.com:8080' },
    { HTTPS_PROXY: 'http://https-proxy.example.com:8080' },
    { https_proxy: 'http://https-proxy.example.com:8080' },
    {
      HTTPS_PROXY: 'http://https-proxy.example.com:8080',
      NODE_USE_ENV_PROXY: '0',
    },
    {
      HTTPS_PROXY: 'http://https-proxy.example.com:8080',
      NODE_OPTIONS: '--no-use-env-proxy',
    },
  ])(
    'warns once when proxy env vars are set without NODE_USE_ENV_PROXY=1: %j',
    (env) => {
      warnIfEnvProxyDisabled(env, [])
      warnIfEnvProxyDisabled(env, [])

      expect(core.warning).toHaveBeenCalledTimes(1)
      expect(core.warning).toHaveBeenCalledWith(
        expect.stringContaining('NODE_USE_ENV_PROXY=1'),
      )
    },
  )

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
  ])('does not warn when proxy handling is not needed: %j', (env) => {
    warnIfEnvProxyDisabled(env, [])

    expect(core.warning).not.toHaveBeenCalled()
  })

  it('does not warn when Node was launched with --use-env-proxy', () => {
    warnIfEnvProxyDisabled(
      { HTTPS_PROXY: 'http://https-proxy.example.com:8080' },
      ['--use-env-proxy'],
    )

    expect(core.warning).not.toHaveBeenCalled()
  })
})
