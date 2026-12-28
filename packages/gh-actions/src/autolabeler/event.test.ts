import { describe, expect, it } from 'vite-plus/test'
import { parseAutolabelerPullRequestEvent } from './event.ts'

describe('parseAutolabelerPullRequestEvent', () => {
  it('normalizes valid pull_request and pull_request_target payloads', () => {
    expect(
      parseAutolabelerPullRequestEvent('pull_request', {
        number: 42,
        pull_request: {
          title: 'feat: add support',
          body: 'Detailed body',
          head: { ref: 'feat/support' },
        },
      }),
    ).toEqual({
      number: 42,
      branch: 'feat/support',
      title: 'feat: add support',
      body: 'Detailed body',
    })

    expect(
      parseAutolabelerPullRequestEvent('pull_request_target', {
        number: 7,
        pull_request: {
          title: '',
          head: { ref: 'fix/empty-body' },
        },
      }),
    ).toEqual({
      number: 7,
      branch: 'fix/empty-body',
      title: '',
      body: null,
    })
  })

  it('rejects unsupported event names', () => {
    expect(() => parseAutolabelerPullRequestEvent('push', {})).toThrow(
      "Event type is wrong. Expected 'pull_request' or 'pull_request_target', received 'push'",
    )
  })

  it('rejects malformed pull request payloads', () => {
    expect(() =>
      parseAutolabelerPullRequestEvent('pull_request', {
        number: 42,
        pull_request: { title: 'missing head' },
      }),
    ).toThrow(/Malformed pull request event:/)
  })
})
