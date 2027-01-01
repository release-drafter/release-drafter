import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import nock from 'nock'
import { describe, expect, it } from 'vite-plus/test'
import { runDrafter } from '#tests/helpers/index.ts'
import {
  mockContext,
  mockGraphqlQuery,
  mockInput,
  mocks,
  nockGetAndPatchReleases,
  nockGetAndPostReleases,
  nockGetReleases,
} from '#tests/mocks/index.ts'

const repoPath = '/repos/toolmantim/release-drafter-test-project'
const releaseId = 11691725

describe('drafter e2e', () => {
  it('creates a draft release on push, logs fetched configs, and sets action outputs', async () => {
    await mockContext('push')
    mocks.config.mockReturnValue('config')
    mocks.getContextsConfigWasFetchedFrom.mockReturnValue([
      {
        path: '.github/release-drafter.yml',
        scheme: 'github',
        ref: 'master',
        repository: {
          owner: 'toolmantim',
          name: 'release-drafter',
          serverUrl: 'https://github.com',
        },
      },
      {
        path: '.github/release-drafter-base.yml',
        scheme: 'github',
        ref: undefined,
        repository: {
          owner: 'toolmantim',
          name: '.github',
          serverUrl: 'https://github.com',
        },
      },
    ])

    const gqlScope = mockGraphqlQuery({
      payload: 'graphql-comparison-no-prs',
    })
    const scope = nockGetAndPostReleases({ fetchedReleases: ['release'] })

    await runDrafter()

    expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
      [
        {
          "body": "# What's Changed

      * No changes
      ",
          "draft": true,
          "make_latest": "true",
          "name": "",
          "prerelease": false,
          "tag_name": "",
          "target_commitish": "master",
        },
      ]
    `)
    expect(
      mocks.core.info.mock.calls
        .flat()
        .filter((message) => message.startsWith('Config fetched')),
    ).toEqual([
      'Config fetched from "toolmantim/release-drafter/.github/release-drafter.yml@master".',
      'Config fetched from "toolmantim/.github/.github/release-drafter-base.yml" on the default branch.',
    ])
    expect(mocks.core.setOutput).toHaveBeenCalledWith('id', String(releaseId))
    expect(mocks.core.setOutput).toHaveBeenCalledWith(
      'html_url',
      'https://github.com/toolmantim/release-drafter-test-project/releases/tag/v2.0.0',
    )
    expect(mocks.core.setOutput).toHaveBeenCalledWith(
      'upload_url',
      `https://uploads.github.com${repoPath}/releases/${releaseId}/assets{?name,label}`,
    )
    expect(mocks.core.setOutput).toHaveBeenCalledWith('tag_name', 'v2.0.0')
    expect(mocks.core.setOutput).toHaveBeenCalledWith(
      'name',
      'v2.0.0 (✏️ Code Name)',
    )
    expect(scope.isDone()).toBe(true)
    expect(gqlScope.pendingMocks().length).toBe(0)
    expect(mocks.core.setFailed).not.toHaveBeenCalled()
  })

  it('updates an existing draft release on push', async () => {
    await mockContext('push')
    mocks.config.mockReturnValue('config')

    const scope = nockGetAndPatchReleases({
      fetchedReleases: ['release', 'release-draft'],
    })
    const gqlScope = mockGraphqlQuery({
      payload: 'graphql-comparison-merge-commit',
    })

    await runDrafter()

    expect(mocks.patchReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
      [
        {
          "body": "# What's Changed

      * Add documentation (#5) @TimonVS
      * Update dependencies (#4) @TimonVS
      * Bug fixes (#3) @TimonVS
      * Add big feature (#2) @TimonVS
      * 👽 Add alien technology (#1) @TimonVS
      ",
          "draft": true,
          "make_latest": "true",
          "name": "v3.0.0-beta",
          "prerelease": false,
          "tag_name": "v3.0.0-beta",
          "target_commitish": "master",
        },
      ]
    `)
    expect(scope.isDone()).toBe(true)
    expect(gqlScope.isDone()).toBe(true)
    expect(mocks.core.setFailed).not.toHaveBeenCalled()
  })

  it('uploads matched files to a draft release before publishing', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'release-drafter-assets-'))
    try {
      await mkdir(path.join(dir, 'dist'), { recursive: true })
      await writeFile(path.join(dir, 'dist', 'app.zip'), 'zip content')

      await mockContext('push')
      await mockInput('files', path.join(dir, 'dist', 'app.zip'))
      await mockInput('publish', 'true')
      mocks.config.mockReturnValue('config')

      const gqlScope = mockGraphqlQuery({
        payload: 'graphql-comparison-no-prs',
      })
      const scope = nockGetAndPostReleases({
        fetchedReleases: ['release'],
        replyRelease: 'release-draft',
      })
      const order: string[] = []
      const uploadScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/${releaseId}/assets`)
        .query({ name: 'app.zip' })
        .reply(201, () => {
          order.push('upload')
          return { id: 1, name: 'app.zip' }
        })
      const publishedHtmlUrl =
        'https://github.com/toolmantim/release-drafter-test-project/releases/tag/v2.0.1'
      const publishedUploadUrl = `https://uploads.github.com${repoPath}/releases/${releaseId}/assets{?name,label}`
      const publishScope = nock('https://api.github.com')
        .patch(`${repoPath}/releases/${releaseId}`, mocks.patchReleaseBody)
        .reply(200, () => {
          order.push('publish')
          return {
            id: releaseId,
            tag_name: 'v2.0.1',
            name: 'v2.0.1',
            body: 'Published body',
            draft: false,
            html_url: publishedHtmlUrl,
            upload_url: publishedUploadUrl,
          }
        })

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.postReleaseBody.mock.lastCall).toEqual([
        expect.objectContaining({ draft: true }),
      ])
      expect(mocks.patchReleaseBody.mock.lastCall).toEqual([
        expect.objectContaining({ draft: false }),
      ])
      expect(order).toEqual(['upload', 'publish'])
      expect(mocks.core.setOutput).toHaveBeenCalledWith(
        'html_url',
        publishedHtmlUrl,
      )
      expect(scope.isDone()).toBe(true)
      expect(gqlScope.isDone()).toBe(true)
      expect(uploadScope.isDone()).toBe(true)
      expect(publishScope.isDone()).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('forces dry-run on pull request merge refs without performing writes', async () => {
    await mockContext('push')
    await mockInput('commitish', 'refs/pull/42/merge')
    await mockInput('publish', 'true')
    mocks.config.mockReturnValue('config')

    const gqlScope = mockGraphqlQuery({
      payload: 'graphql-comparison-no-prs',
      includeRecentPullRequests: false,
    })
    const scope = nockGetReleases({ releaseFiles: ['release'] })

    await runDrafter()

    expect(mocks.core.setFailed).not.toHaveBeenCalled()
    expect(mocks.core.warning).toHaveBeenCalledWith(
      expect.stringContaining('refs/pull/42/merge'),
    )
    expect(mocks.core.setOutput).toHaveBeenCalledWith(
      'body',
      "# What's Changed\n\n* No changes\n",
    )
    expect(mocks.postReleaseBody).not.toHaveBeenCalled()
    expect(mocks.patchReleaseBody).not.toHaveBeenCalled()
    expect(scope.isDone()).toBe(true)
    expect(gqlScope.pendingMocks()).toEqual([])
  })

  it('fails the action when config validation fails', async () => {
    await mockContext('push')
    mocks.config.mockReturnValue('config-with-schema-error')

    await runDrafter()

    expect(mocks.core.setFailed).toHaveBeenCalledWith(
      expect.stringContaining('Invalid Release Drafter config'),
    )
  })
})
