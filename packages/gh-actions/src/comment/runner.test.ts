import * as core from '@actions/core'
import nock from 'nock'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { formatReleaseComment } from './comment-release.ts'
import { run } from './runner.ts'

const owner = 'release-drafter'
const repo = 'release-drafter'
const repository = `${owner}/${repo}`
const tagName = 'v8.0.0'
const releaseUrl = `https://github.com/${repository}/releases/tag/${tagName}`

const stubActionInputs = (values: Record<string, string>) => {
  for (const [name, value] of Object.entries(values)) {
    vi.stubEnv(`INPUT_${name.replace(/ /gu, '_').toUpperCase()}`, value)
  }
}

describe('comment action runner', () => {
  beforeEach(() => {
    vi.stubEnv('GITHUB_REPOSITORY', repository)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('comments on resolved issues discovered from pull-requests and sets JSON array outputs', async () => {
    const customTemplate =
      ':tada: This issue has been resolved in $RELEASE_LINK :tada:\n\nReleased with **Release Drafter** :package::rocket:'
    stubActionInputs({
      'pull-requests': '[2031]',
      'tag-name': tagName,
      'release-url': releaseUrl,
      'comment-template': customTemplate,
    })

    const expectedBody = formatReleaseComment({
      tagName,
      releaseUrl,
      template: customTemplate,
    })

    const scope = nock('https://api.github.com')
      .post('/graphql')
      .reply(200, {
        data: {
          repository: {
            pullRequest: {
              closingIssuesReferences: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    number: 810,
                    state: 'CLOSED',
                    repository: { nameWithOwner: repository },
                  },
                ],
              },
            },
          },
        },
      })
      .get(`/repos/${repository}/issues/810/comments`)
      .query({ per_page: 100 })
      .reply(200, [])
      .post(`/repos/${repository}/issues/810/comments`, {
        body: expectedBody,
      })
      .reply(201, { id: 1 })

    await run()

    expect(scope.isDone()).toBe(true)
    expect(core.setFailed).not.toHaveBeenCalled()
    expect(core.setOutput).toHaveBeenCalledWith('resolved_issues', '[810]')
    expect(core.setOutput).toHaveBeenCalledWith('commented_issues', '[810]')
    expect(core.setOutput).toHaveBeenCalledWith('skipped_issues', '[]')
  })

  it('sets outputs and marks the action failed when an issue comment fails', async () => {
    stubActionInputs({
      'pull-requests': '[2031]',
      'tag-name': tagName,
      'release-url': releaseUrl,
    })

    const scope = nock('https://api.github.com')
      .post('/graphql')
      .reply(200, {
        data: {
          repository: {
            pullRequest: {
              closingIssuesReferences: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    number: 810,
                    state: 'CLOSED',
                    repository: { nameWithOwner: repository },
                  },
                ],
              },
            },
          },
        },
      })
      .get(`/repos/${repository}/issues/810/comments`)
      .query({ per_page: 100 })
      .reply(200, [])
      .post(`/repos/${repository}/issues/810/comments`)
      .reply(403, { message: 'Resource not accessible by integration' })

    await run()

    expect(scope.isDone()).toBe(true)
    expect(core.setOutput).toHaveBeenCalledWith('resolved_issues', '[810]')
    expect(core.setOutput).toHaveBeenCalledWith('commented_issues', '[]')
    expect(core.setFailed).toHaveBeenCalledWith(
      'Failed to query 0 pull request(s) and failed to comment on 1 issue(s).',
    )
  })

  it('comments directly on explicit closed issues without GraphQL queries when pull-requests is omitted', async () => {
    stubActionInputs({
      issues: '[810, 811]',
      'tag-name': tagName,
      'release-url': releaseUrl,
    })

    const expectedBody = formatReleaseComment({ tagName, releaseUrl })

    const scope = nock('https://api.github.com')
      .get(`/repos/${repository}/issues/810`)
      .reply(200, { number: 810, state: 'closed' })
      .get(`/repos/${repository}/issues/811`)
      .reply(200, { number: 811, state: 'open' })
      .get(`/repos/${repository}/issues/810/comments`)
      .query({ per_page: 100 })
      .reply(200, [])
      .post(`/repos/${repository}/issues/810/comments`, {
        body: expectedBody,
      })
      .reply(201, { id: 1 })

    await run()

    expect(scope.isDone()).toBe(true)
    expect(core.setFailed).not.toHaveBeenCalled()
    expect(core.setOutput).toHaveBeenCalledWith('resolved_issues', '[810]')
    expect(core.setOutput).toHaveBeenCalledWith('commented_issues', '[810]')
    expect(core.setOutput).toHaveBeenCalledWith('skipped_issues', '[]')
  })

  it('calls core.setFailed when inputs are invalid', async () => {
    stubActionInputs({
      'pull-requests': 'not-json',
      'tag-name': tagName,
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledWith(
      'Invalid pull_requests JSON payload',
    )
  })
})
