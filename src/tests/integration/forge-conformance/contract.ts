import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type {
  FindChangesRequest,
  ForgeAdapter,
  Issue,
  PullRequest,
  Release,
  ReleasePayload,
  Repository,
} from '@release-drafter/core'
import { describe, expect, it } from 'vite-plus/test'

export type ForgeConformanceFixture = {
  repository: Repository
  baselineRelease: Partial<Release> & Pick<Release, 'tagName'>
  commitishCases: ReadonlyArray<{ commitish: string; expected: string }>
  findChanges: Omit<FindChangesRequest, 'repository'> & {
    expectedCommitOids: ReadonlyArray<string>
    expectedCommitParentCounts?: Readonly<Record<string, number>>
    expectedPullRequests: ReadonlyArray<Partial<PullRequest>>
    expectedNewContributorLogins: ReadonlyArray<string>
  }
  findClosedIssues?: Omit<FindChangesRequest, 'repository'> & {
    expectedIssues: ReadonlyArray<Partial<Issue>>
  }
  createPayload: ReleasePayload
  expectedCreatedRelease: Partial<Release>
  updatePayload: ReleasePayload
  expectedUpdatedRelease: Partial<Release>
}

export type ForgeConformanceExtensions = {
  getDefaultBranch?: () => Promise<string>
  expectedDefaultBranch?: string
  getRepositoryConfig?: () => Promise<string>
  expectedRepositoryConfig?: string
  inspectReleaseBody?: (release: Release) => Promise<string>
  inspectReleaseAssets?: (
    release: Release,
  ) => Promise<ReadonlyArray<{ name: string; content: string }>>
  deleteRelease?: (release: Release) => Promise<void>
}

export const defineForgeAdapterConformance = ({
  name,
  adapter,
  fixture,
  extensions = {},
}: {
  name: string
  adapter: ForgeAdapter
  fixture: ForgeConformanceFixture
  extensions?: ForgeConformanceExtensions
}) => {
  const { repository } = fixture

  describe(`${name} ForgeAdapter conformance`, () => {
    it('lists normalized releases', async () => {
      const releases = await adapter.listReleases({ repository })
      expect(releases).toEqual(
        expect.arrayContaining([
          expect.objectContaining(fixture.baselineRelease),
        ]),
      )
    })

    it('resolves branch, tag, pull request, and direct commitishes', async () => {
      const resolved = await Promise.all(
        fixture.commitishCases.map(async ({ commitish }) => ({
          commitish,
          resolved: await adapter.resolveCommitish({ repository, commitish }),
        })),
      )
      expect(resolved).toEqual(
        fixture.commitishCases.map(({ commitish, expected }) => ({
          commitish,
          resolved: expected,
        })),
      )
    })

    it('finds complete normalized changes', async () => {
      const {
        expectedCommitOids,
        expectedCommitParentCounts,
        expectedPullRequests,
        expectedNewContributorLogins,
        ...request
      } = fixture.findChanges
      const changes = await adapter.findChanges({ repository, ...request })

      expect(changes.commits.map(({ oid }) => oid)).toEqual(
        expect.arrayContaining([...expectedCommitOids]),
      )
      expect(changes.commits).toHaveLength(expectedCommitOids.length)
      for (const [oid, parentCount] of Object.entries(
        expectedCommitParentCounts ?? {},
      )) {
        expect(changes.commits.find((commit) => commit.oid === oid)).toEqual(
          expect.objectContaining({ oid, parentCount }),
        )
      }
      for (const pullRequest of expectedPullRequests) {
        const expectedAuthor = expect.objectContaining(pullRequest.author ?? {})
        const expected = {
          ...pullRequest,
          ...(pullRequest.author ? { author: expectedAuthor } : {}),
        }
        expect(changes.pullRequests).toEqual(
          expect.arrayContaining([expect.objectContaining(expected)]),
        )
      }
      expect(changes.pullRequests).toHaveLength(expectedPullRequests.length)
      expect([...changes.newContributorLogins].sort()).toEqual(
        [...expectedNewContributorLogins].sort(),
      )

      for (const pullRequest of expectedPullRequests) {
        if (pullRequest.number === undefined) continue
        expect(
          changes.commits.some((commit) =>
            commit.associatedPullRequests?.some(
              (associated) => associated?.number === pullRequest.number,
            ),
          ),
        ).toBe(true)
      }
    })

    // oxlint-disable-next-line vitest/no-conditional-tests -- Register only capabilities provided by this forge.
    if (fixture.findClosedIssues) {
      const closedIssuesFixture = fixture.findClosedIssues
      it('finds normalized closed issues within the requested window', async () => {
        const { expectedIssues, ...request } = closedIssuesFixture
        const changes = await adapter.findChanges({ repository, ...request })
        const issues = changes.issues ?? []

        expect(issues).toHaveLength(expectedIssues.length)
        for (const issue of expectedIssues) {
          const expectedAuthor = expect.objectContaining(issue.author ?? {})
          const expected = {
            ...issue,
            ...(issue.author ? { author: expectedAuthor } : {}),
          }
          expect(issues).toEqual(
            expect.arrayContaining([expect.objectContaining(expected)]),
          )
        }
        for (const issue of issues) {
          expect(issue.closedAt).toBeTruthy()
        }
      })
    }

    it('creates and updates a normalized release', async () => {
      let created: Release | undefined
      try {
        created = await adapter.createRelease({
          repository,
          payload: fixture.createPayload,
        })
        expect(created).toEqual(
          expect.objectContaining(fixture.expectedCreatedRelease),
        )
        expect(await adapter.listReleases({ repository })).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: created.id,
              tagName: created.tagName,
              body: fixture.createPayload.body,
            }),
          ]),
        )

        const updated = await adapter.updateRelease({
          repository,
          release: created,
          payload: fixture.updatePayload,
        })
        expect(updated.id).toBe(created.id)
        expect(updated).toEqual(
          expect.objectContaining(fixture.expectedUpdatedRelease),
        )
        const inspectedBody = await extensions.inspectReleaseBody?.(updated)
        expect(inspectedBody).toBe(
          extensions.inspectReleaseBody
            ? fixture.updatePayload.body
            : undefined,
        )
      } finally {
        if (created && extensions.deleteRelease) {
          await extensions.deleteRelease(created)
        }
      }
    })

    // oxlint-disable-next-line vitest/no-conditional-tests -- Register only capabilities provided by this forge.
    if (extensions.inspectReleaseAssets && adapter.uploadReleaseAssets) {
      const inspectReleaseAssets = extensions.inspectReleaseAssets
      const uploadReleaseAssets = adapter.uploadReleaseAssets.bind(adapter)
      it('uploads and replaces release assets', async () => {
        const dir = await mkdtemp(
          path.join(tmpdir(), 'release-drafter-conformance-assets-'),
        )
        let created: Release | undefined
        try {
          const helloFile = path.join(dir, 'hello.txt')
          const notesFile = path.join(dir, 'notes.txt')
          await writeFile(helloFile, 'v1 content')
          await writeFile(notesFile, 'release notes')

          created = await adapter.createRelease({
            repository,
            payload: fixture.createPayload,
          })

          await uploadReleaseAssets({
            repository,
            release: created,
            assets: new Map([
              ['hello.txt', helloFile],
              ['notes.txt', notesFile],
            ]),
            isNewRelease: true,
          })

          const initialAssets = await inspectReleaseAssets(created)
          expect(
            [...initialAssets].sort((a, b) => a.name.localeCompare(b.name)),
          ).toEqual([
            { name: 'hello.txt', content: 'v1 content' },
            { name: 'notes.txt', content: 'release notes' },
          ])

          await writeFile(helloFile, 'v2 content')
          await uploadReleaseAssets({
            repository,
            release: created,
            assets: new Map([['hello.txt', helloFile]]),
            isNewRelease: false,
          })

          const replacedAssets = await inspectReleaseAssets(created)
          expect(
            [...replacedAssets].sort((a, b) => a.name.localeCompare(b.name)),
          ).toEqual([
            { name: 'hello.txt', content: 'v2 content' },
            { name: 'notes.txt', content: 'release notes' },
          ])
        } finally {
          await rm(dir, { recursive: true, force: true })
          if (created && extensions.deleteRelease) {
            await extensions.deleteRelease(created)
          }
        }
      })
    }

    // oxlint-disable-next-line vitest/no-conditional-tests -- Register only capabilities provided by this forge.
    if (extensions.getDefaultBranch) {
      it('loads the default branch through the forge extension', async () => {
        await expect(extensions.getDefaultBranch?.()).resolves.toBe(
          extensions.expectedDefaultBranch,
        )
      })
    }

    // oxlint-disable-next-line vitest/no-conditional-tests -- Register only capabilities provided by this forge.
    if (extensions.getRepositoryConfig) {
      it('loads repository config through the forge extension', async () => {
        await expect(extensions.getRepositoryConfig?.()).resolves.toBe(
          extensions.expectedRepositoryConfig,
        )
      })
    }
  })
}
