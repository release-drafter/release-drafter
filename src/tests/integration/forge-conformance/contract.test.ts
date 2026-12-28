import type { ForgeAdapter, Repository } from '@release-drafter/core'
import { vi } from 'vite-plus/test'
import { defineForgeAdapterConformance } from './contract.ts'

const repository: Repository = {
  owner: 'owner',
  name: 'repo',
  serverUrl: 'https://forge.example',
}

let inFlight = 0
let releaseBarrier: (() => void) | undefined
const bothStarted = new Promise<void>((resolve) => {
  releaseBarrier = resolve
})

const adapter: ForgeAdapter = {
  capabilities: { draftReleases: false },
  listReleases: vi.fn<ForgeAdapter['listReleases']>(async () => [
    {
      id: 'v1.0.0',
      tagName: 'v1.0.0',
      name: 'v1.0.0',
      draft: false,
      prerelease: false,
    },
    {
      id: 'v2.0.0',
      tagName: 'v2.0.0',
      name: 'v2.0.0',
      body: 'body',
      draft: false,
      prerelease: false,
    },
  ]),
  resolveCommitish: vi.fn<ForgeAdapter['resolveCommitish']>(
    async ({ commitish }) => {
      inFlight += 1
      if (inFlight >= 2) releaseBarrier?.()
      // Only resolves when at least two commitish resolutions overlap in flight.
      await Promise.race([
        bothStarted,
        new Promise<never>((_, reject) => {
          setTimeout(
            () =>
              reject(
                new Error('resolveCommitish calls did not run concurrently'),
              ),
            1_000,
          )
        }),
      ])
      return `resolved:${commitish}`
    },
  ),
  findChanges: vi.fn<ForgeAdapter['findChanges']>(async () => ({
    commits: [
      {
        id: 'c1',
        oid: 'c1',
        associationStatus: 'associated',
        associatedPullRequests: [{ number: 1, baseRepository: 'owner/repo' }],
      },
    ],
    pullRequests: [
      {
        number: 1,
        title: 'feat: test',
        baseRepository: 'owner/repo',
        isCrossRepository: false,
        mergedAt: '2026-01-01T00:00:00Z',
        mergeCommitOid: 'c1',
        labels: [],
      },
    ],
    newContributorLogins: new Set<string>(),
  })),
  createRelease: vi.fn<ForgeAdapter['createRelease']>(async () => ({
    id: 'v2.0.0',
    tagName: 'v2.0.0',
    name: 'v2.0.0',
    draft: false,
    prerelease: false,
  })),
  updateRelease: vi.fn<ForgeAdapter['updateRelease']>(async () => ({
    id: 'v2.0.0',
    tagName: 'v2.0.0',
    name: 'v2.0.0 updated',
    draft: false,
    prerelease: false,
  })),
}

defineForgeAdapterConformance({
  name: 'Concurrent commitish mock',
  adapter,
  fixture: {
    repository,
    baselineRelease: { tagName: 'v1.0.0' },
    commitishCases: [
      { commitish: 'refs/tags/v1.0.0', expected: 'resolved:refs/tags/v1.0.0' },
      { commitish: 'refs/pull/1/head', expected: 'resolved:refs/pull/1/head' },
    ],
    findChanges: {
      comparison: { baseRef: 'v1.0.0', headRef: 'main' },
      pullRequestFields: {
        body: false,
        url: false,
        baseRefName: false,
        headRefName: false,
      },
      pullRequestLimit: 10,
      historyLimit: 10,
      includeChangedFiles: false,
      includeNewContributors: false,
      expectedCommitOids: ['c1'],
      expectedPullRequests: [{ number: 1 }],
      expectedNewContributorLogins: [],
    },
    createPayload: {
      name: 'v2.0.0',
      tag: 'v2.0.0',
      body: 'body',
      targetCommitish: 'main',
      prerelease: false,
      makeLatest: false,
      draft: false,
    },
    expectedCreatedRelease: { tagName: 'v2.0.0' },
    updatePayload: {
      name: 'v2.0.0 updated',
      tag: 'v2.0.0',
      body: 'updated body',
      targetCommitish: 'main',
      prerelease: false,
      makeLatest: false,
      draft: false,
    },
    expectedUpdatedRelease: { name: 'v2.0.0 updated' },
  },
})
