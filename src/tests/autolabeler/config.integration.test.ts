import nock from 'nock'
import { describe, expect, it, vi } from 'vite-plus/test'
import { context } from '#gh-actions/common/context.ts'
import { runAutolabeler } from '#tests/helpers/index.ts'
import { mockContext, mockInput, mocks } from '#tests/mocks/index.ts'

// Exercise real config loading and ref selection rather than fixture mocks.
vi.unmock(import('#gh-actions/common/config/index.ts'))

const autolabelerConfig = `autolabeler:
  - label: 'bug'
    title:
      - '/^fix:/'
`

const nockConfigContent = (ref?: string) => {
  const scope = nock('https://api.github.com').get(
    '/repos/release-drafter/release-drafter/contents/.github%2Frelease-drafter.yml',
  )
  return (ref ? scope.query({ ref }) : scope.query({})).reply(
    200,
    autolabelerConfig,
    { 'content-type': 'text/plain' },
  )
}

const nockPullRequest = (number: number) =>
  nock('https://api.github.com')
    .get(`/repos/release-drafter/release-drafter/pulls/${number}`)
    .reply(200, {
      number,
      head: { ref: 'fork-branch' },
      title: 'fix: handle fork PR safely',
      body: null,
    })

describe('autolabeler config ref loading', () => {
  it.each([
    {
      eventName: 'workflow_run',
      githubRef: 'refs/heads/main',
      expectedQueryRef: 'main',
    },
    {
      eventName: 'workflow_dispatch',
      githubRef: 'refs/heads/release',
      expectedQueryRef: 'release',
    },
    {
      eventName: 'workflow_run',
      githubRef: '',
      expectedQueryRef: undefined,
    },
  ])(
    'loads config from trusted ref ($expectedQueryRef) on $eventName with pr-number',
    async ({ eventName, githubRef, expectedQueryRef }) => {
      vi.stubEnv('GITHUB_EVENT_NAME', eventName)
      vi.stubEnv('GITHUB_REPOSITORY', 'release-drafter/release-drafter')
      vi.stubEnv('GITHUB_REF', githubRef)
      vi.stubEnv('GITHUB_EVENT_PATH', '')
      context.hydrate(process.env)
      await mockInput('pr-number', '42')
      await mockInput('dry-run', 'true')

      const configScope = nockConfigContent(expectedQueryRef)
      const prScope = nockPullRequest(42)

      await runAutolabeler()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '42')
      expect(mocks.core.setOutput).toHaveBeenCalledWith('labels', 'bug')
      expect(configScope.isDone()).toBe(true)
      expect(prScope.isDone()).toBe(true)
    },
  )

  it('loads config from the default branch instead of refs/pull/* when pr-number is set on pull_request', async () => {
    await mockContext('pull_request-synchronize')
    vi.stubEnv('GITHUB_REF', 'refs/pull/1475/merge')
    context.hydrate(process.env)
    await mockInput('pr-number', '42')
    await mockInput('dry-run', 'true')

    const configScope = nockConfigContent(undefined)
    const prScope = nockPullRequest(42)

    await runAutolabeler()

    expect(mocks.core.setFailed).not.toHaveBeenCalled()
    expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '42')
    expect(mocks.core.setOutput).toHaveBeenCalledWith('labels', 'bug')
    expect(configScope.isDone()).toBe(true)
    expect(prScope.isDone()).toBe(true)
  })

  it('preserves existing context.ref config loading when pr-number is omitted on pull_request', async () => {
    await mockContext('pull_request-synchronize')
    vi.stubEnv('GITHUB_REF', 'refs/pull/1475/merge')
    context.hydrate(process.env)
    const pullRequest = context.payload.pull_request
    if (!pullRequest) throw new Error('Missing pull request in fixture')
    pullRequest.title = 'fix: existing behavior'
    await mockInput('dry-run', 'true')

    const configScope = nockConfigContent('refs/pull/1475/merge')

    await runAutolabeler()

    expect(mocks.core.setFailed).not.toHaveBeenCalled()
    expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '1475')
    expect(mocks.core.setOutput).toHaveBeenCalledWith('labels', 'bug')
    expect(configScope.isDone()).toBe(true)
  })
})
