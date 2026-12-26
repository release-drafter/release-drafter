/**
 * Vitest setup file.
 *
 * Run before each test file in the same process
 *
 * @see https://vitest.dev/config/setupfiles.html
 */

import nock from 'nock'
import { beforeEach, vi } from 'vite-plus/test'
import { mocks } from '#tests/mocks/hoisted.ts'

/**
 * The call to vi.mock is hoisted, so it doesn't matter where you call it.
 * @see https://vitest.dev/api/vi.html#vi-mock
 */
vi.mock(
  import('#gh-actions/common/config/index.ts'),
  (await import('#tests/mocks/config.ts')).mockedConfigModule,
)

// Keep failed HTTP fixtures immediate without changing production retry defaults.
vi.mock(import('@release-drafter/github-adapter'), async (importOriginal) => {
  const adapter = await importOriginal()
  return {
    ...adapter,
    createGitHubAdapter: (
      options: Parameters<typeof adapter.createGitHubAdapter>[0],
    ) =>
      adapter.createGitHubAdapter({
        ...options,
        requestRetries: options.requestRetries ?? 0,
      }),
    createGitHubOctokit: (
      options: Parameters<typeof adapter.createGitHubOctokit>[0],
    ) =>
      adapter.createGitHubOctokit({
        ...options,
        requestRetries: options.requestRetries ?? 0,
      }),
  }
})

vi.mock(import('@actions/core'), async (iom) => {
  const om = await iom()
  return {
    ...om,
    ...mocks.core,
    getInput: (name: string) => (name === 'token' ? 'test' : om.getInput(name)), // will read from INPUT_* variables
  }
})

beforeEach(async () => {
  const { resetEnvProxyWarning } =
    await import('#gh-actions/common/github-fetch.ts')
  resetEnvProxyWarning()
  for (const name of [
    'HTTP_PROXY',
    'http_proxy',
    'HTTPS_PROXY',
    'https_proxy',
    'NODE_USE_ENV_PROXY',
    'NODE_OPTIONS',
  ]) {
    vi.stubEnv(name, '')
  }
  nock('https://api.github.com')
    .post('/app/installations/179208/access_tokens')
    .reply(200, { token: 'test' })
})
