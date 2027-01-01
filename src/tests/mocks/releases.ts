import { readFileSync } from 'node:fs'
import path from 'node:path'
import nock from 'nock'
import { mocks } from './hoisted.ts'

/**
 * Available files in fixtures/releases
 */
type Release = 'release' | 'release-draft'

const repoPath = '/repos/toolmantim/release-drafter-test-project/releases'

const getReleasePayload = (f: Release) =>
  JSON.parse(
    readFileSync(
      path.join(
        path.dirname(import.meta.filename),
        '../fixtures/releases',
        `${f}.json`,
      ),
      { encoding: 'utf8' },
    ),
  )

export const nockGetReleases = ({
  releaseFiles,
}: {
  releaseFiles: Release[]
}) =>
  nock('https://api.github.com')
    .get(repoPath)
    .query(true)
    .reply(
      200,
      releaseFiles.map((f) => getReleasePayload(f)),
    )

export const nockGetAndPostReleases = ({
  fetchedReleases,
  replyRelease,
}: {
  fetchedReleases: Release[]
  replyRelease?: Release
}) =>
  nock('https://api.github.com')
    .get(repoPath)
    .query(true)
    .reply(
      200,
      fetchedReleases.map((f) => getReleasePayload(f)),
    )
    .post(repoPath, mocks.postReleaseBody)
    .reply(200, getReleasePayload(replyRelease || 'release'))

export const nockGetAndPatchReleases = ({
  fetchedReleases,
  replyRelease,
}: {
  fetchedReleases: Release[]
  replyRelease?: Release
}) =>
  nock('https://api.github.com')
    .get(repoPath)
    .query(true)
    .reply(
      200,
      fetchedReleases.map((f) => getReleasePayload(f)),
    )
    .patch(new RegExp(`${repoPath}/\\d+`), mocks.patchReleaseBody)
    .reply(200, getReleasePayload(replyRelease || 'release'))
