import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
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

const nockListAssets = (assets: { id: number; name: string }[] = []) =>
  nock('https://api.github.com')
    .get(`${repoPath}/releases/${releaseId}/assets`)
    .query(true)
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

    it('uploads every matched file to the created draft release', async () => {
      await mockContext('push')
      await mockInput('files', `${dir}/dist/*  \r\n\n  ${dir}/checksums.txt`)
      mocks.config.mockReturnValue('config')
      const gqlScope = mockGraphqlQuery({
        payload: 'graphql-comparison-no-prs',
      })
      const scope = nockGetAndPostReleases({ fetchedReleases: ['release'] })
      const listScope = nockListAssets()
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
      expect(listScope.isDone()).toBe(true)
      for (const uploadScope of uploadScopes)
        expect(uploadScope.isDone()).toBe(true)
    })

    it('replaces an asset with the same name on the existing draft release', async () => {
      await mockContext('push')
      await mockInput('files', `${dir}/dist/app.zip`)
      mocks.config.mockReturnValue('config')
      const gqlScope = mockGraphqlQuery({
        payload: 'graphql-comparison-merge-commit',
      })
      const scope = nockGetAndPatchReleases({
        fetchedReleases: ['release', 'release-draft'],
        replyRelease: 'release-draft',
      })
      const listScope = nockListAssets([
        { id: 7, name: 'app.zip' },
        { id: 8, name: 'other.zip' },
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
      await chmod(file, 0o000)
      await mockInput('files', file)
      mocks.config.mockReturnValue('config')
      mockGraphqlQuery({ payload: 'graphql-comparison-merge-commit' })
      const scope = nockGetAndPatchReleases({
        fetchedReleases: ['release', 'release-draft'],
        replyRelease: 'release-draft',
      })
      const listScope = nockListAssets([{ id: 7, name: 'app.zip' }])
      const deleteScope = nock('https://api.github.com')
        .delete(`${repoPath}/releases/assets/7`)
        .reply(204)
      const uploads: Record<string, string> = {}
      const uploadScope = nockUpload('app.zip', uploads)

      await runDrafter()

      expect(mocks.core.setFailed).toHaveBeenCalledWith(
        expect.stringContaining('EACCES'),
      )
      expect(scope.isDone()).toBe(true)
      expect(listScope.isDone()).toBe(true)
      expect(deleteScope.isDone()).toBe(false)
      expect(uploadScope.isDone()).toBe(false)
      expect(uploads).toEqual({})
    })

    it('uploads to the draft before publishing it', async () => {
      await mockContext('push')
      await mockInput('files', `${dir}/dist/app.zip`)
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
      const listScope = nockListAssets()
      const uploadScope = nock('https://uploads.github.com')
        .post(`${repoPath}/releases/${releaseId}/assets`)
        .query({ name: 'app.zip' })
        .reply(201, () => {
          order.push('upload')
          return { id: 1, name: 'app.zip' }
        })
      const publishScope = nock('https://api.github.com')
        .patch(`${repoPath}/releases/${releaseId}`, mocks.patchReleaseBody)
        .reply(200, () => {
          order.push('publish')
          return { id: releaseId, tag_name: 'v2.0.1', draft: false }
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
      expect(scope.isDone()).toBe(true)
      expect(gqlScope.isDone()).toBe(true)
      expect(listScope.isDone()).toBe(true)
      expect(uploadScope.isDone()).toBe(true)
      expect(publishScope.isDone()).toBe(true)
    })

    it('warns when a pattern matches no file and skips directories', async () => {
      await mockContext('push')
      await mockInput('files', `${dir}/missing/*.zip\n${dir}/dist/*`)
      mocks.config.mockReturnValue('config')
      mockGraphqlQuery({ payload: 'graphql-comparison-no-prs' })
      const scope = nockGetAndPostReleases({ fetchedReleases: ['release'] })
      const listScope = nockListAssets()
      const uploads: Record<string, string> = {}
      const uploadScopes = ['app.tar.gz', 'app.zip'].map((name) =>
        nockUpload(name, uploads),
      )

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.core.warning).toHaveBeenCalledWith(
        `No files matched "${dir}/missing/*.zip".`,
      )
      expect(Object.keys(uploads)).toEqual(['app.tar.gz', 'app.zip'])
      expect(scope.isDone()).toBe(true)
      expect(listScope.isDone()).toBe(true)
      for (const uploadScope of uploadScopes)
        expect(uploadScope.isDone()).toBe(true)
    })

    it('fails before writing the release when two files share a name', async () => {
      await mockContext('push')
      await writeFile(path.join(dir, 'dist', 'nested', 'app.zip'), 'other')
      await mockInput('files', `${dir}/dist/**/app.zip`)
      mocks.config.mockReturnValue('config')
      const scope = nockGetAndPostReleases({ fetchedReleases: ['release'] })

      await runDrafter()

      expect(mocks.core.setFailed).toHaveBeenCalledWith(
        `Release assets must have unique names: "${dir}/dist/app.zip" and "${dir}/dist/nested/app.zip" both upload as "app.zip".`,
      )
      expect(mocks.postReleaseBody).not.toHaveBeenCalled()
      expect(scope.isDone()).toBe(false)
    })

    it('only logs the files in dry-run mode', async () => {
      await mockContext('push')
      await mockInput('files', `${dir}/checksums.txt`)
      await mockInput('dry-run', 'true')
      mocks.config.mockReturnValue('config')
      mockGraphqlQuery({ payload: 'graphql-comparison-no-prs' })
      const scope = nockGetReleases({ releaseFiles: ['release'] })

      await runDrafter()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.core.info).toHaveBeenCalledWith(
        `[dry-run] Would upload release assets: ${dir}/checksums.txt`,
      )
      expect(scope.isDone()).toBe(true)
    })
  })
})
