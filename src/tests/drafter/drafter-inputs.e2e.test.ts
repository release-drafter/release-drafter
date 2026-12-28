import { describe, expect, it } from 'vite-plus/test'
import { runDrafter } from '#tests/helpers/index.ts'
import {
  mockContext,
  mockGraphqlQuery,
  mockInput,
  mocks,
  nockGetAndPostReleases,
} from '#tests/mocks/index.ts'

describe('drafter e2e', () => {
  describe('input publish, prerelease, version, tag and name overrides', () => {
    describe('with just the version', () => {
      it('forces the version on templates', async () => {
        await mockContext('push')
        await mockInput('version', '2.1.1')
        mocks.config.mockReturnValue('config-with-input-version-template')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.2.0, patch=2.1.2. Manual input version is 2.1.1.",
              "draft": true,
              "make_latest": "true",
              "name": "v2.1.1 (Code name: Placeholder)",
              "prerelease": false,
              "tag_name": "v2.1.1",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('with just the tag', () => {
      it('gets the version from the tag and forces using the tag', async () => {
        await mockContext('push')
        await mockInput('tag', 'v2.1.1-alpha')
        mocks.config.mockReturnValue('config-with-input-version-template')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.2.0, patch=2.1.1. Manual input version is 2.1.1.",
              "draft": true,
              "make_latest": "true",
              "name": "v2.1.1 (Code name: Placeholder)",
              "prerelease": false,
              "tag_name": "v2.1.1-alpha",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })

      it('resolves a literal semver tag without template variables', async () => {
        await mockContext('push')
        await mockInput('tag', 'v2.4.0')
        mocks.config.mockReturnValue('config-with-input-version-template')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toEqual([
          expect.objectContaining({
            name: 'v2.4.0 (Code name: Placeholder)',
            tag_name: 'v2.4.0',
          }),
        ])
        expect(mocks.core.setOutput).toHaveBeenCalledWith(
          'resolved_version',
          '2.4.0',
        )
        expect(scope.isDone()).toBe(true)
        expect(gqlScope.isDone()).toBe(true)
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('with just the tag containing variables', () => {
      it('calculates the version from the previous release and expands variables in the tag', async () => {
        await mockContext('push')
        await mockInput('tag', 'v$RESOLVED_VERSION-RC1')
        mocks.config.mockReturnValue('config-with-name-and-tag-template')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.1.0, patch=2.0.1.",
              "draft": true,
              "make_latest": "true",
              "name": "v2.0.1-beta (Code name: Hello World)",
              "prerelease": false,
              "tag_name": "v2.0.1-RC1",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })

      it.each([
        {
          inputTag: 'v$RESOLVED_VERSION-rc+1234',
          expectedTag: 'v2.0.1-rc+1234',
        },
        {
          inputTag: 'v$RESOLVED_VERSION-RC1234',
          expectedTag: 'v2.0.1-RC1234',
        },
        {
          inputTag: 'v$NEXT_MINOR_VERSION-build.42',
          expectedTag: 'v2.1.0-build.42',
        },
      ])(
        'does not coerce digits from templated tag $inputTag without version input',
        async ({ inputTag, expectedTag }) => {
          await mockContext('push')
          await mockInput('tag', inputTag)
          mocks.config.mockReturnValue('config-with-name-and-tag-template')
          const scope = nockGetAndPostReleases({
            fetchedReleases: ['release'],
          })
          const gqlScope = mockGraphqlQuery({
            payload: 'graphql-comparison-merge-commit',
          })
          await runDrafter()
          expect(mocks.postReleaseBody.mock.lastCall).toEqual([
            expect.objectContaining({
              body: 'Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.1.0, patch=2.0.1.',
              name: 'v2.0.1-beta (Code name: Hello World)',
              tag_name: expectedTag,
            }),
          ])
          expect(mocks.core.setOutput).toHaveBeenCalledWith(
            'resolved_version',
            '2.0.1',
          )
          expect(scope.isDone()).toBe(true)
          expect(gqlScope.isDone()).toBe(true)
          expect(mocks.core.setFailed).not.toHaveBeenCalled()
        },
      )
    })

    describe('with just the name', () => {
      it('overrides the release name without overriding the calculated version', async () => {
        await mockContext('push')
        await mockInput('name', 'v2.1.1-alpha (Code name: Foxtrot Unicorn)')
        mocks.config.mockReturnValue('config-with-input-version-template')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.1.0, patch=2.0.1. Manual input version is 2.0.1.",
              "draft": true,
              "make_latest": "true",
              "name": "v2.1.1-alpha (Code name: Foxtrot Unicorn)",
              "prerelease": false,
              "tag_name": "v2.0.1",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })

      it.each([
        {
          inputName: '2026.12.28 🚂',
          expectedName: '2026.12.28 🚂',
        },
        {
          inputName: 'v$RESOLVED_VERSION (2026-12-28)',
          expectedName: 'v2.0.1 (2026-12-28)',
        },
      ])(
        'does not coerce digits from name input $inputName into tag-template',
        async ({ inputName, expectedName }) => {
          await mockContext('push')
          await mockInput('name', inputName)
          mocks.config.mockReturnValue('config-with-input-version-template')
          const scope = nockGetAndPostReleases({
            fetchedReleases: ['release'],
          })
          const gqlScope = mockGraphqlQuery({
            payload: 'graphql-comparison-merge-commit',
          })
          await runDrafter()
          expect(mocks.postReleaseBody.mock.lastCall).toEqual([
            expect.objectContaining({
              body: 'Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.1.0, patch=2.0.1. Manual input version is 2.0.1.',
              name: expectedName,
              tag_name: 'v2.0.1',
            }),
          ])
          expect(mocks.core.setOutput).toHaveBeenCalledWith(
            'resolved_version',
            '2.0.1',
          )
          expect(scope.isDone()).toBe(true)
          expect(gqlScope.isDone()).toBe(true)
          expect(mocks.core.setFailed).not.toHaveBeenCalled()
        },
      )
    })

    describe('with just the name containing variables', () => {
      it('calculates the version from the previous release and expands variables in the name', async () => {
        await mockContext('push')
        await mockInput(
          'name',
          'v$RESOLVED_VERSION-RC1 (Code name: Hello World)',
        )
        mocks.config.mockReturnValue('config-with-name-and-tag-template')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.1.0, patch=2.0.1.",
              "draft": true,
              "make_latest": "true",
              "name": "v2.0.1-RC1 (Code name: Hello World)",
              "prerelease": false,
              "tag_name": "v2.0.1-beta",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('with publish: true', () => {
      it('immediately publishes the created draft', async () => {
        await mockContext('push')
        await mockInput('version', '2.1.1')
        await mockInput('publish', 'true')
        mocks.config.mockReturnValue('config-with-input-version-template')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.2.0, patch=2.1.2. Manual input version is 2.1.1.",
              "draft": false,
              "make_latest": "true",
              "name": "v2.1.1 (Code name: Placeholder)",
              "prerelease": false,
              "tag_name": "v2.1.1",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('with input prerelease: true', () => {
      it('marks the created draft as prerelease', async () => {
        await mockContext('push')
        await mockInput('prerelease', 'true')
        mocks.config.mockReturnValue('config-with-input-version-template')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.1.0, patch=2.0.1. Manual input version is 2.0.1.",
              "draft": true,
              "make_latest": "false",
              "name": "v2.0.1 (Code name: Placeholder)",
              "prerelease": true,
              "tag_name": "v2.0.1",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })

      it('resolves tag with incremented prerelease identifier', async () => {
        await mockContext('push')
        await mockInput('prerelease', 'true')
        mocks.config.mockReturnValue('config-with-pre-release-identifier')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "This is a Pre-release with identifier.",
              "draft": true,
              "make_latest": "false",
              "name": "v2.0.1-alpha.0",
              "prerelease": true,
              "tag_name": "v2.0.1-alpha.0",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('with input prerelease: true and input prerelease-identifier', () => {
      it('resolves tag with incremented pre-release identifier', async () => {
        await mockContext('push')
        await mockInput('prerelease', 'true')
        await mockInput('prerelease-identifier', 'beta')
        mocks.config.mockReturnValue('config-with-pre-release-identifier')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "This is a Pre-release with identifier.",
              "draft": true,
              "make_latest": "false",
              "name": "v2.0.1-beta.0",
              "prerelease": true,
              "tag_name": "v2.0.1-beta.0",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('with input prerelease: false', () => {
      it('doesnt mark the created draft as prerelease', async () => {
        await mockContext('push')
        await mockInput('prerelease', 'false')
        mocks.config.mockReturnValue('config-with-input-version-template')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.1.0, patch=2.0.1. Manual input version is 2.0.1.",
              "draft": true,
              "make_latest": "true",
              "name": "v2.0.1 (Code name: Placeholder)",
              "prerelease": false,
              "tag_name": "v2.0.1",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })

      it('doesnt let a config prerelease-identifier turn the release into a prerelease', async () => {
        await mockContext('push')
        await mockInput('prerelease', 'false')
        mocks.config.mockReturnValue('config-with-pre-release-identifier')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "This is a Pre-release with identifier.",
              "draft": true,
              "make_latest": "true",
              "name": "v2.0.1",
              "prerelease": false,
              "tag_name": "v2.0.1",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('with input prerelease and publish: true', () => {
      it('marks the created release as a prerelease', async () => {
        await mockContext('push')
        await mockInput('prerelease', 'true')
        await mockInput('publish', 'true')
        mocks.config.mockReturnValue('config-with-input-version-template')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.1.0, patch=2.0.1. Manual input version is 2.0.1.",
              "draft": false,
              "make_latest": "false",
              "name": "v2.0.1 (Code name: Placeholder)",
              "prerelease": true,
              "tag_name": "v2.0.1",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('with input prerelease: true and config file prerelease: false', () => {
      it('marks the created draft as prerelease', async () => {
        await mockContext('push')
        await mockInput('prerelease', 'true')
        mocks.config.mockReturnValue('config-without-prerelease')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "This isn't a Pre-release.",
              "draft": true,
              "make_latest": "false",
              "name": "",
              "prerelease": true,
              "tag_name": "",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('with input prerelease: false and config file prerelease: true', () => {
      it('doesnt mark the created draft as prerelease', async () => {
        await mockContext('push')
        await mockInput('prerelease', 'false')
        mocks.config.mockReturnValue('config-with-prerelease')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "This is a Pre-release.",
              "draft": true,
              "make_latest": "true",
              "name": "",
              "prerelease": false,
              "tag_name": "",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('without input prerelease and config file prerelease: true', () => {
      it('marks the created draft as a prerelease', async () => {
        await mockContext('push')
        mocks.config.mockReturnValue('config-with-prerelease')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "This is a Pre-release.",
              "draft": true,
              "make_latest": "false",
              "name": "",
              "prerelease": true,
              "tag_name": "",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('without input prerelease and config file prerelease: false', () => {
      it('doesnt mark the created draft as a prerelease', async () => {
        await mockContext('push')
        mocks.config.mockReturnValue('config-without-prerelease')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "This isn't a Pre-release.",
              "draft": true,
              "make_latest": "true",
              "name": "",
              "prerelease": false,
              "tag_name": "",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('with tag and name', () => {
      it('gets the version from the tag and forces using the tag and name', async () => {
        await mockContext('push')
        await mockInput('tag', 'v2.1.1-foxtrot-unicorn-alpha')
        await mockInput('name', 'Foxtrot Unicorn')
        mocks.config.mockReturnValue('config-with-input-version-template')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-merge-commit',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toMatchInlineSnapshot(`
          [
            {
              "body": "Placeholder with example. Automatically calculated values based on previous releases are next major=3.0.0, minor=2.2.0, patch=2.1.1. Manual input version is 2.1.1.",
              "draft": true,
              "make_latest": "true",
              "name": "Foxtrot Unicorn",
              "prerelease": false,
              "tag_name": "v2.1.1-foxtrot-unicorn-alpha",
              "target_commitish": "master",
            },
          ]
        `)
        expect(scope.isDone()).toBe(true) // should call the mocked endpoints
        expect(gqlScope.isDone()).toBe(true) // should call the mocked endpoints
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })

    describe('with discussion-category-name input', () => {
      it('sends discussion_category_name when publish is true', async () => {
        await mockContext('push')
        await mockInput('publish', 'true')
        await mockInput('discussion-category-name', 'Announcements')
        mocks.config.mockReturnValue('config')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-no-prs',
        })
        await runDrafter()
        expect(mocks.postReleaseBody.mock.lastCall).toEqual([
          expect.objectContaining({
            draft: false,
            discussion_category_name: 'Announcements',
          }),
        ])
        expect(scope.isDone()).toBe(true)
        expect(gqlScope.isDone()).toBe(true)
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })

      it('omits discussion_category_name and logs an info notice when publish is false', async () => {
        await mockContext('push')
        await mockInput('publish', 'false')
        await mockInput('discussion-category-name', 'Announcements')
        mocks.config.mockReturnValue('config')
        const scope = nockGetAndPostReleases({
          fetchedReleases: ['release'],
        })
        const gqlScope = mockGraphqlQuery({
          payload: 'graphql-comparison-no-prs',
        })
        await runDrafter()
        const body = (
          mocks.postReleaseBody.mock.lastCall as
            | [Record<string, unknown>]
            | undefined
        )?.[0]
        expect(body?.draft).toBe(true)
        expect(Object.hasOwn(body ?? {}, 'discussion_category_name')).toBe(
          false,
        )
        expect(mocks.core.info).toHaveBeenCalledWith(
          "Ignoring 'discussion-category-name' (\"Announcements\") because this release is a draft; GitHub only creates a linked discussion when 'publish' is true.",
        )
        expect(scope.isDone()).toBe(true)
        expect(gqlScope.isDone()).toBe(true)
        expect(mocks.core.setFailed).not.toHaveBeenCalled()
      })
    })
  })
})
