import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import nock from 'nock'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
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

const nockListAssets = (
  assets: { id: number; name: string; state?: string }[] = [],
) =>
  nock('https://api.github.com')
    .get(`${repoPath}/releases/${releaseId}/assets`)
    .query({ per_page: '100' })
    .reply(200, assets)

const nockUpload = (name: string, uploads: Record<string, string>) =>
  nock('https://uploads.github.com', {
    reqheaders: { 'content-type': 'application/octet-stream' },
  })
    .post(`${repoPath}/releases/${releaseId}/assets`, (body: string) => {
      uploads[name] = body
      return true
    })
    .query({ name })
    .reply(201, { id: 1, name })

describe('drafter e2e', () => {
  describe('files input', () => {
    let dir: string

    beforeEach(async () => {
      dir = await mkdtemp(path.join(tmpdir(), 'release-drafter-assets-'))
      await mkdir(path.join(dir, 'dist', 'nested'), { recursive: true })
      await writeFile(path.join(dir, 'dist', 'app.zip'), 'zip content')
      await writeFile(path.join(dir, 'dist', 'app.tar.gz'), 'tar content')
      await writeFile(path.join(dir, 'checksums.txt'), 'checksums')
    })

    afterEach(async () => {
      await rm(dir, { recursive: true, force: true })
    })

    it('uploads every matched file to the created draft release without listing existing assets', async () => {
      await mockContext('push')
      await mockInput(
        'files',
        `${path.join(dir, 'dist', '*')}  \r\n\n  ${path.join(dir, 'checksums.txt')}`,
      )
      mocks.config.mockReturnValue('config')
      const gqlScope = mockGraphqlQuery({
        payload: 'graphql-comparison-no-prs',
      })
      const scope = nockGetAndPostReleases({ fetchedReleases: ['release'] })
      const uploads: Record<string, string> = {}
      const uploadScopes = ['app.tar.gz', 'app.zip', 'checksums.txt'].map(
        (name) => nockUpload(name, uploads),
      )

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.postReleaseBody.mock.lastCall).toEqual([
        expect.objectContaining({ draft: true }),
      ])
      expect(uploads).toEqual({
        'app.tar.gz': 'tar content',
        'app.zip': 'zip content',
        'checksums.txt': 'checksums',
      })
      expect(scope.isDone()).toBe(true)
      expect(gqlScope.isDone()).toBe(true)
      for (const uploadScope of uploadScopes)
        expect(uploadScope.isDone()).toBe(true)
    })

    it('replaces an asset with the same name on the existing draft release', async () => {
      await mockContext('push')
      await mockInput('files', path.join(dir, 'dist', 'app.zip'))
      mocks.config.mockReturnValue('config')
      const gqlScope = mockGraphqlQuery({
        payload: 'graphql-comparison-merge-commit',
      })
      const scope = nockGetAndPatchReleases({
        fetchedReleases: ['release', 'release-draft'],
        replyRelease: 'release-draft',
      })
      const listScope = nockListAssets([
        { id: 7, name: 'app.zip', state: 'uploaded' },
        { id: 8, name: 'other.zip', state: 'uploaded' },
      ])
      const deleteScope = nock('https://api.github.com')
        .delete(`${repoPath}/releases/assets/7`)
        .reply(204)
      const uploads: Record<string, string> = {}
      const uploadScope = nockUpload('app.zip', uploads)

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(uploads).toEqual({ 'app.zip': 'zip content' })
      expect(scope.isDone()).toBe(true)
      expect(gqlScope.isDone()).toBe(true)
      expect(listScope.isDone()).toBe(true)
      expect(deleteScope.isDone()).toBe(true)
      expect(uploadScope.isDone()).toBe(true)
    })

    it('keeps the existing asset when its replacement cannot be read', async () => {
      await mockContext('push')
      const file = path.join(dir, 'dist', 'app.zip')
      await mockInput('files', file)
      mocks.config.mockReturnValue('config')
      mockGraphqlQuery({ payload: 'graphql-comparison-merge-commit' })
      const scope = nockGetAndPatchReleases({
        fetchedReleases: ['release', 'release-draft'],
        replyRelease: 'release-draft',
      })
      const listScope = nock('https://api.github.com')
        .get(`${repoPath}/releases/${releaseId}/assets`)
        .query({ per_page: '100' })
        .reply(200, async () => {
          // Remove the file after glob resolution so opening it fails portably
          // across Linux (including root containers), macOS, and Windows.
          await rm(file)
          return [{ id: 7, name: 'app.zip', state: 'uploaded' }]
        })
      const deleteScope = nock('https://api.github.com')
        .delete(`${repoPath}/releases/assets/7`)
        .reply(204)
      const uploads: Record<string, string> = {}
      const uploadScope = nockUpload('app.zip', uploads)

      await runDrafter()

      expect(mocks.core.setFailed).toHaveBeenCalledWith(
        expect.stringContaining('ENOENT'),
      )
      expect(scope.isDone()).toBe(true)
      expect(listScope.isDone()).toBe(true)
      expect(deleteScope.isDone()).toBe(false)
      expect(uploadScope.isDone()).toBe(false)
      expect(uploads).toEqual({})
    })

    it('uploads to the draft before publishing it and outputs the published release', async () => {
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
      expect(mocks.core.info).toHaveBeenCalledWith(
        'Drafting release before uploading assets and publishing...',
      )
      expect(mocks.postReleaseBody.mock.lastCall).toEqual([
        expect.objectContaining({ draft: true }),
      ])
      expect(mocks.patchReleaseBody.mock.lastCall).toEqual([
        expect.objectContaining({ draft: false }),
      ])
      expect(order).toEqual(['upload', 'publish'])
      expect(mocks.core.setOutput).toHaveBeenCalledWith('id', String(releaseId))
      expect(mocks.core.setOutput).toHaveBeenCalledWith(
        'html_url',
        publishedHtmlUrl,
      )
      expect(mocks.core.setOutput).toHaveBeenCalledWith(
        'upload_url',
        publishedUploadUrl,
      )
      expect(scope.isDone()).toBe(true)
      expect(gqlScope.isDone()).toBe(true)
      expect(uploadScope.isDone()).toBe(true)
      expect(publishScope.isDone()).toBe(true)
    })

    it('preserves prerelease and latest when updating an existing draft before publishing', async () => {
      await mockContext('push')
      await mockInput('files', path.join(dir, 'dist', 'app.zip'))
      await mockInput('publish', 'true')
      await mockInput('latest', 'false')
      mocks.config.mockReturnValue('config')
      const gqlScope = mockGraphqlQuery({
        payload: 'graphql-comparison-merge-commit',
      })
      const scope = nockGetAndPatchReleases({
        fetchedReleases: ['release', 'release-draft'],
        replyRelease: 'release-draft',
      })
      const listScope = nockListAssets()
      const uploads: Record<string, string> = {}
      const uploadScope = nockUpload('app.zip', uploads)
      const publishScope = nock('https://api.github.com')
        .patch(`${repoPath}/releases/${releaseId}`, mocks.patchReleaseBody)
        .reply(200, {
          id: releaseId,
          tag_name: 'v2.0.1',
          draft: false,
          prerelease: false,
          html_url:
            'https://github.com/toolmantim/release-drafter-test-project/releases/tag/v2.0.1',
          upload_url: `https://uploads.github.com${repoPath}/releases/${releaseId}/assets{?name,label}`,
        })

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.patchReleaseBody.mock.calls).toHaveLength(2)
      expect(mocks.patchReleaseBody.mock.calls[0]).toEqual([
        expect.objectContaining({
          draft: true,
          prerelease: false,
          make_latest: 'false',
        }),
      ])
      expect(mocks.patchReleaseBody.mock.calls[1]).toEqual([
        expect.objectContaining({
          draft: false,
          prerelease: false,
          make_latest: 'false',
        }),
      ])
      expect(scope.isDone()).toBe(true)
      expect(gqlScope.isDone()).toBe(true)
      expect(listScope.isDone()).toBe(true)
      expect(uploadScope.isDone()).toBe(true)
      expect(publishScope.isDone()).toBe(true)
    })

    it('sends discussion_category_name only on final publish when uploading assets', async () => {
      await mockContext('push')
      await mockInput('files', path.join(dir, 'dist', 'app.zip'))
      await mockInput('publish', 'true')
      await mockInput('discussion-category-name', 'Announcements')
      mocks.config.mockReturnValue('config')
      const gqlScope = mockGraphqlQuery({
        payload: 'graphql-comparison-no-prs',
      })
      const scope = nockGetAndPostReleases({
        fetchedReleases: ['release'],
        replyRelease: 'release-draft',
      })
      const uploads: Record<string, string> = {}
      const uploadScope = nockUpload('app.zip', uploads)
      const publishScope = nock('https://api.github.com')
        .patch(`${repoPath}/releases/${releaseId}`, mocks.patchReleaseBody)
        .reply(200, {
          id: releaseId,
          tag_name: 'v2.0.1',
          draft: false,
          prerelease: false,
          html_url:
            'https://github.com/toolmantim/release-drafter-test-project/releases/tag/v2.0.1',
          upload_url: `https://uploads.github.com${repoPath}/releases/${releaseId}/assets{?name,label}`,
        })

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      const draftBody = (
        mocks.postReleaseBody.mock.lastCall as
          | [Record<string, unknown>]
          | undefined
      )?.[0]
      expect(draftBody?.draft).toBe(true)
      expect(Object.hasOwn(draftBody ?? {}, 'discussion_category_name')).toBe(
        false,
      )
      expect(mocks.patchReleaseBody.mock.lastCall).toEqual([
        expect.objectContaining({
          draft: false,
          discussion_category_name: 'Announcements',
        }),
      ])
      expect(
        mocks.core.info.mock.calls.some(
          ([message]) =>
            typeof message === 'string' &&
            message.includes("Ignoring 'discussion-category-name'"),
        ),
      ).toBe(false)
      expect(scope.isDone()).toBe(true)
      expect(gqlScope.isDone()).toBe(true)
      expect(uploadScope.isDone()).toBe(true)
      expect(publishScope.isDone()).toBe(true)
    })

    it('preserves prerelease and latest when creating and publishing a prerelease with assets', async () => {
      await mockContext('push')
      await mockInput('files', path.join(dir, 'dist', 'app.zip'))
      await mockInput('publish', 'true')
      await mockInput('prerelease', 'true')
      await mockInput('latest', 'false')
      mocks.config.mockReturnValue('config')
      const gqlScope = mockGraphqlQuery({
        payload: 'graphql-comparison-no-prs',
      })
      const scope = nockGetAndPostReleases({
        fetchedReleases: ['release'],
        replyRelease: 'release-draft',
      })
      const uploads: Record<string, string> = {}
      const uploadScope = nockUpload('app.zip', uploads)
      const publishScope = nock('https://api.github.com')
        .patch(`${repoPath}/releases/${releaseId}`, mocks.patchReleaseBody)
        .reply(200, {
          id: releaseId,
          tag_name: 'v2.0.1',
          draft: false,
          prerelease: true,
          html_url:
            'https://github.com/toolmantim/release-drafter-test-project/releases/tag/v2.0.1',
          upload_url: `https://uploads.github.com${repoPath}/releases/${releaseId}/assets{?name,label}`,
        })

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.core.info).toHaveBeenCalledWith(
        'Drafting release before uploading assets and publishing...',
      )
      expect(mocks.postReleaseBody.mock.lastCall).toEqual([
        expect.objectContaining({
          draft: true,
          prerelease: true,
          make_latest: 'false',
        }),
      ])
      expect(mocks.patchReleaseBody.mock.lastCall).toEqual([
        expect.objectContaining({
          draft: false,
          prerelease: true,
          make_latest: 'false',
        }),
      ])
      expect(scope.isDone()).toBe(true)
      expect(gqlScope.isDone()).toBe(true)
      expect(uploadScope.isDone()).toBe(true)
      expect(publishScope.isDone()).toBe(true)
    })

    it('leaves the release as a draft when asset upload fails under publish: true', async () => {
      await mockContext('push')
      await mockInput('files', path.join(dir, 'dist', 'app.zip'))
      await mockInput('publish', 'true')
      mocks.config.mockReturnValue('config')
      mockGraphqlQuery({ payload: 'graphql-comparison-no-prs' })
      const scope = nockGetAndPostReleases({
        fetchedReleases: ['release'],
        replyRelease: 'release-draft',
      })
      const uploadScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/${releaseId}/assets`)
        .query({ name: 'app.zip' })
        .reply(422, { message: 'Asset upload rejected' })
      const publishScope = nock('https://api.github.com')
        .patch(`${repoPath}/releases/${releaseId}`)
        .reply(200, { id: releaseId, draft: false })

      await runDrafter()

      expect(mocks.core.setFailed).toHaveBeenCalledWith(
        expect.stringContaining('Asset upload rejected'),
      )
      expect(scope.isDone()).toBe(true)
      expect(uploadScope.isDone()).toBe(true)
      expect(publishScope.isDone()).toBe(false)
    })

    it('warns when a pattern matches no file and skips directories', async () => {
      await mockContext('push')
      const missingPattern = path.join(dir, 'missing', '*.zip')
      await mockInput(
        'files',
        `${missingPattern}\n${path.join(dir, 'dist', '*')}`,
      )
      mocks.config.mockReturnValue('config')
      mockGraphqlQuery({ payload: 'graphql-comparison-no-prs' })
      const scope = nockGetAndPostReleases({ fetchedReleases: ['release'] })
      const uploads: Record<string, string> = {}
      const uploadScopes = ['app.tar.gz', 'app.zip'].map((name) =>
        nockUpload(name, uploads),
      )

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.core.warning).toHaveBeenCalledWith(
        `No files matched "${missingPattern}".`,
      )
      expect(Object.keys(uploads).sort()).toEqual(['app.tar.gz', 'app.zip'])
      expect(scope.isDone()).toBe(true)
      for (const uploadScope of uploadScopes)
        expect(uploadScope.isDone()).toBe(true)
    })

    it('fails before writing or publishing when if-no-files-found is error', async () => {
      await mockContext('push')
      const missingPattern = path.join(dir, 'missing', '*.zip')
      await mockInput('files', missingPattern)
      await mockInput('if-no-files-found', 'error')
      await mockInput('publish', 'true')
      mocks.config.mockReturnValue('config')
      const scope = nockGetAndPostReleases({ fetchedReleases: ['release'] })

      await runDrafter()

      expect(mocks.core.setFailed).toHaveBeenCalledWith(
        `No files matched "${missingPattern}".`,
      )
      expect(mocks.postReleaseBody).not.toHaveBeenCalled()
      expect(scope.isDone()).toBe(false)
    })

    it('suppresses unmatched pattern warnings when if-no-files-found is ignore', async () => {
      await mockContext('push')
      const missingPattern = path.join(dir, 'missing', '*.zip')
      await mockInput(
        'files',
        `${missingPattern}\n${path.join(dir, 'dist', 'app.zip')}`,
      )
      await mockInput('if-no-files-found', 'ignore')
      mocks.config.mockReturnValue('config')
      mockGraphqlQuery({ payload: 'graphql-comparison-no-prs' })
      const scope = nockGetAndPostReleases({ fetchedReleases: ['release'] })
      const uploads: Record<string, string> = {}
      const uploadScope = nockUpload('app.zip', uploads)

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.core.warning).not.toHaveBeenCalled()
      expect(uploads).toEqual({ 'app.zip': 'zip content' })
      expect(scope.isDone()).toBe(true)
      expect(uploadScope.isDone()).toBe(true)
    })

    it('fails validation on an invalid if-no-files-found value', async () => {
      await mockContext('push')
      await mockInput('if-no-files-found', 'invalid')

      await runDrafter()

      expect(mocks.core.setFailed).toHaveBeenCalledWith(
        expect.stringContaining('if-no-files-found'),
      )
    })

    it('fails before writing the release when two files share a name', async () => {
      await mockContext('push')
      const nestedApp = path.join(dir, 'dist', 'nested', 'app.zip')
      const rootApp = path.join(dir, 'dist', 'app.zip')
      await writeFile(nestedApp, 'other')
      await mockInput('files', path.join(dir, 'dist', '**', 'app.zip'))
      mocks.config.mockReturnValue('config')
      const scope = nockGetAndPostReleases({ fetchedReleases: ['release'] })

      await runDrafter()

      expect(mocks.core.setFailed).toHaveBeenCalledWith(
        `Release assets must have unique names: "${rootApp}" and "${nestedApp}" both upload as "app.zip".`,
      )
      expect(mocks.postReleaseBody).not.toHaveBeenCalled()
      expect(scope.isDone()).toBe(false)
    })

    it('only logs the files in dry-run mode', async () => {
      await mockContext('push')
      const checksums = path.join(dir, 'checksums.txt')
      await mockInput('files', checksums)
      await mockInput('dry-run', 'true')
      mocks.config.mockReturnValue('config')
      mockGraphqlQuery({ payload: 'graphql-comparison-no-prs' })
      const scope = nockGetReleases({ releaseFiles: ['release'] })

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.core.info).not.toHaveBeenCalledWith(
        'Drafting release before uploading assets and publishing...',
      )
      expect(mocks.core.info).toHaveBeenCalledWith(
        `[dry-run] Would upload release assets: ${checksums}`,
      )
      expect(scope.isDone()).toBe(true)
    })

    it('forces dry-run on pull request merge refs even when publish and files are set', async () => {
      await mockContext('push')
      const checksums = path.join(dir, 'checksums.txt')
      await mockInput('commitish', 'refs/pull/42/merge')
      await mockInput('files', checksums)
      await mockInput('publish', 'true')
      mocks.config.mockReturnValue('config')
      mockGraphqlQuery({ payload: 'graphql-comparison-no-prs' })
      const scope = nockGetReleases({ releaseFiles: ['release'] })

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.core.info).not.toHaveBeenCalledWith(
        'Drafting release before uploading assets and publishing...',
      )
      expect(mocks.core.info).toHaveBeenCalledWith(
        `[dry-run] Would upload release assets: ${checksums}`,
      )
      expect(mocks.postReleaseBody).not.toHaveBeenCalled()
      expect(mocks.patchReleaseBody).not.toHaveBeenCalled()
      expect(scope.isDone()).toBe(true)
    })
  })
})
