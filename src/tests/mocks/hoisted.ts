import type * as core from '@actions/core'
import { vi } from 'vite-plus/test'
import type { composeConfigGet } from '#gh-actions/common/config/index.ts'
import type { AvailableConfigs } from './config.ts'

const mocks = vi.hoisted(() => ({
  /**
   * Use this mock as a nock().post() body matcher, such as expectations
   * can be defined as :
   * @example expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot('...')
   */
  postReleaseBody: vi.fn<() => boolean>(() => true),
  /**
   * Use this mock as a nock().patch() body matcher, such as expectations
   * can be defined as :
   * @example expect(mocks.patchReleaseBody.mock.lastCall).toMatchInlineSnapshot('...')
   */
  patchReleaseBody: vi.fn<() => boolean>(() => true),
  /**
   * Use this mock as a nock().patch() body matcher, such as expectations
   * can be defined as :
   * @example expect(mocks.postPrLabelsBody.mock.lastCall).toMatchInlineSnapshot('...')
   */
  postPrLabelsBody: vi.fn<() => boolean>(() => true),
  config: vi.fn<() => AvailableConfigs | undefined>(() => undefined),
  getContextsConfigWasFetchedFrom: vi.fn<
    () => Awaited<ReturnType<typeof composeConfigGet>>['contexts']
  >(() => [
    {
      path: 'oui',
      scheme: 'github',
      ref: 'main',
      repository: {
        owner: 'cchanche',
        name: 'proj',
        serverUrl: 'https://github.com',
      },
    },
  ]),
  core: {
    debug: vi.fn<typeof core.debug>(),
    error: vi.fn<typeof core.error>(),
    info: vi.fn<typeof core.info>(),
    warning: vi.fn<typeof core.warning>(),
    setOutput: vi.fn<typeof core.setOutput>(),
    setFailed: vi.fn<typeof core.setFailed>(),
  },
}))

export { mocks }
