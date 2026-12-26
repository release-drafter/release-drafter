import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import * as core from '@actions/core'
import nock from 'nock'
import { describe, expect, it, vi } from 'vite-plus/test'
import { composeConfigGet } from '#gh-actions/common/config/index.ts'

// disable mocks from setup file
vi.unmock(import('#gh-actions/common/config/index.ts'))

const withWorkspace = async <T>(
  files: Record<string, string>,
  run: (workspace: string) => Promise<T>,
): Promise<T> => {
  const workspace = mkdtempSync(join(tmpdir(), 'rd-config-test-'))
  try {
    for (const [relativePath, content] of Object.entries(files)) {
      const fullPath = join(workspace, relativePath)
      mkdirSync(dirname(fullPath), { recursive: true })
      writeFileSync(fullPath, content, 'utf8')
    }
    return await run(workspace)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
}

const getContentEndpoint = (params: {
  path: string
  repo: { owner: string; repo: string }
  ref?: string
}) => {
  return `/repos/${encodeURIComponent(params.repo.owner)}/${encodeURIComponent(
    params.repo.repo,
  )}/contents/${encodeURIComponent(params.path)}${params.ref ? `?ref=${encodeURIComponent(params.ref)}` : ''}`
}

describe('get config file', () => {
  describe('with no _extends', () => {
    it('should return config content using the github: scheme', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const inputConfigName = 'release-drafter.yml'
      const endpointFilepath = '.github/release-drafter.yml'
      const context = {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      }

      const endpoint = getContentEndpoint({
        ...context,
        path: endpointFilepath,
      })
      const scope = nock('https://api.github.com')
        .get(endpoint)
        .reply(200, `template: fake-template-content`, {
          'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
        })

      const res = await composeConfigGet(inputConfigName, context)

      expect(scope.isDone()).toBe(true)

      expect(res.contexts.length).toBe(1)
      expect(res.config).toMatchInlineSnapshot(`
        {
          "template": "fake-template-content",
        }
      `)
      expect(res.contexts[0]).toMatchInlineSnapshot(`
        {
          "filepath": ".github/release-drafter.yml",
          "ref": "main",
          "repo": {
            "owner": "octocat",
            "repo": "hello-world",
          },
          "scheme": "github",
        }
      `)
    })
    it('should fall back to org .github repo if config not found in current repo', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const inputConfigName = 'release-drafter.yml'
      const context = {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      }

      const currentRepoEndpoint = getContentEndpoint({
        ...context,
        path: '.github/release-drafter.yml',
      })
      const orgFallbackEndpoint = getContentEndpoint({
        repo: { owner: 'octocat', repo: '.github' },
        path: '.github/release-drafter.yml',
      })

      const scope = nock('https://api.github.com')
        .get(currentRepoEndpoint)
        .reply(404)
        .get(orgFallbackEndpoint)
        .reply(200, `template: org-template-content`, {
          'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
        })

      const res = await composeConfigGet(inputConfigName, context)

      expect(scope.isDone()).toBe(true)

      expect(core.info).toHaveBeenCalledWith(
        'Config not found in octocat/hello-world; falling back to octocat/.github.',
      )

      expect(res.contexts.length).toBe(1)
      expect(res.config).toMatchInlineSnapshot(`
        {
          "template": "org-template-content",
        }
      `)
      expect(res.contexts[0]).toMatchInlineSnapshot(`
        {
          "filepath": ".github/release-drafter.yml",
          "ref": undefined,
          "repo": {
            "owner": "octocat",
            "repo": ".github",
          },
          "scheme": "github",
        }
      `)
    })
    it('should fall back to org .github repo for a non-default config filename', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const inputConfigName = 'other-release-drafter.yml'
      const context = {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      }

      const currentRepoEndpoint = getContentEndpoint({
        ...context,
        path: '.github/other-release-drafter.yml',
      })
      const orgFallbackEndpoint = getContentEndpoint({
        repo: { owner: 'octocat', repo: '.github' },
        path: '.github/other-release-drafter.yml',
      })

      const scope = nock('https://api.github.com')
        .get(currentRepoEndpoint)
        .reply(404)
        .get(orgFallbackEndpoint)
        .reply(200, `template: org-template-content`, {
          'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
        })

      const res = await composeConfigGet(inputConfigName, context)

      expect(scope.isDone()).toBe(true)

      expect(core.info).toHaveBeenCalledWith(
        'Config not found in octocat/hello-world; falling back to octocat/.github.',
      )

      expect(res.contexts.length).toBe(1)
      expect(res.config).toMatchInlineSnapshot(`
        {
          "template": "org-template-content",
        }
      `)
      expect(res.contexts[0]).toMatchInlineSnapshot(`
        {
          "filepath": ".github/other-release-drafter.yml",
          "ref": undefined,
          "repo": {
            "owner": "octocat",
            "repo": ".github",
          },
          "scheme": "github",
        }
      `)
    })
    it('should error if config not found in current repo and org .github repo', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const inputConfigName = 'release-drafter.yml'
      const context = {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      }

      const currentRepoEndpoint = getContentEndpoint({
        ...context,
        path: '.github/release-drafter.yml',
      })
      const orgFallbackEndpoint = getContentEndpoint({
        repo: { owner: 'octocat', repo: '.github' },
        path: '.github/release-drafter.yml',
      })

      const scope = nock('https://api.github.com')
        .get(currentRepoEndpoint)
        .reply(404)
        .get(orgFallbackEndpoint)
        .reply(404)

      await expect(
        composeConfigGet(inputConfigName, context),
      ).rejects.toThrowErrorMatchingInlineSnapshot(
        `[Error: Repo load failed. Config file not found with error 404. (target: octocat/.github:.github/release-drafter.yml)]`,
      )

      expect(scope.isDone()).toBe(true)
    })
    it('should not fall back to org .github repo when already running in .github', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const inputConfigName = 'release-drafter.yml'
      const context = {
        repo: { owner: 'octocat', repo: '.github' },
        ref: 'main',
      }

      const endpoint = getContentEndpoint({
        ...context,
        path: '.github/release-drafter.yml',
      })
      const scope = nock('https://api.github.com').get(endpoint).reply(404)

      await expect(
        composeConfigGet(inputConfigName, context),
      ).rejects.toThrowErrorMatchingInlineSnapshot(
        `[Error: Repo load failed. Config file not found with error 404. (target: octocat/.github:.github/release-drafter.yml@main)]`,
      )

      // only one request — no fallback attempted
      expect(scope.isDone()).toBe(true)
    })
    it('should not fall back to org .github repo when using the file: scheme', async () => {
      const inputConfigName = 'file:my-config.yml'
      const context = {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      }

      await withWorkspace({}, async (workspace) => {
        vi.stubEnv('GITHUB_WORKSPACE', workspace)

        // set up an interceptor for the .github fallback — it must NOT be called
        const orgFallbackEndpoint = getContentEndpoint({
          repo: { owner: 'octocat', repo: '.github' },
          path: '.github/my-config.yml',
        })
        const scope = nock('https://api.github.com')
          .get(orgFallbackEndpoint)
          .reply(200, 'template: should-not-be-reached')

        await expect(
          composeConfigGet(inputConfigName, context),
        ).rejects.toThrow(
          `Local load failed. Config file not found: ${join(workspace, '.github/my-config.yml')}. Did you clone your sources ? (ex: using @actions/checkout)`,
        )

        // fallback endpoint was never hit
        expect(scope.isDone()).toBe(false)
        nock.cleanAll()
      })
    })
    it('should not fall back to org .github repo when configTarget is on another repo', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const inputConfigName = 'other-repo:release-drafter.yml'
      const context = {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      }

      const otherRepoEndpoint = getContentEndpoint({
        repo: { owner: 'octocat', repo: 'other-repo' },
        path: '.github/release-drafter.yml',
      })

      const scope = nock('https://api.github.com')
        .get(otherRepoEndpoint)
        .reply(404)

      await expect(
        composeConfigGet(inputConfigName, context),
      ).rejects.toThrowErrorMatchingInlineSnapshot(
        `[Error: Repo load failed. Config file not found with error 404. (target: octocat/other-repo:.github/release-drafter.yml)]`,
      )

      // only one request — no fallback attempted
      expect(scope.isDone()).toBe(true)
    })
    it('should error if config not exists using the github: scheme', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const inputConfigName = 'release-drafter.yml'
      const endpointFilepath = '.github/release-drafter.yml'
      const context = {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      }

      const currentRepoEndpoint = getContentEndpoint({
        ...context,
        path: endpointFilepath,
      })
      const orgFallbackEndpoint = getContentEndpoint({
        repo: { owner: 'octocat', repo: '.github' },
        path: endpointFilepath,
      })
      const scope = nock('https://api.github.com')
        .get(currentRepoEndpoint)
        .reply(404)
        .get(orgFallbackEndpoint)
        .reply(404)

      await expect(
        composeConfigGet(inputConfigName, context),
      ).rejects.toThrowErrorMatchingInlineSnapshot(
        `[Error: Repo load failed. Config file not found with error 404. (target: octocat/.github:.github/release-drafter.yml)]`,
      )

      expect(scope.isDone()).toBe(true)
    })
    it('should return config content using the file: scheme', async () => {
      const inputConfigName = 'file:../configs/release-drafter.yml'
      const context = {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      }

      await withWorkspace(
        { 'configs/release-drafter.yml': 'template: fake-template-content' },
        async (workspace) => {
          vi.stubEnv('GITHUB_WORKSPACE', workspace)

          const res = await composeConfigGet(inputConfigName, context)

          expect(res.contexts.length).toBe(1)
          expect(res.contexts[0].scheme).toBe('file')
          expect(res.contexts[0].filepath).toMatchInlineSnapshot(
            `"configs/release-drafter.yml"`,
          )
          expect(res.config).toMatchInlineSnapshot(`
            {
              "template": "fake-template-content",
            }
          `)
        },
      )
    })
    it('should error if config not exists using the file: scheme', async () => {
      const inputConfigName = 'file:../configs/release-drafter.yml'
      const context = {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      }

      await withWorkspace({}, async (workspace) => {
        vi.stubEnv('GITHUB_WORKSPACE', workspace)

        await expect(
          composeConfigGet(inputConfigName, context),
        ).rejects.toThrow(
          `Local load failed. Config file not found: ${join(workspace, 'configs/release-drafter.yml')}. Did you clone your sources ? (ex: using @actions/checkout)`,
        )
      })
    })
  })
  describe('with _extends', () => {
    describe('using the github: scheme', () => {
      it('should aggregate two configs in the same context', async () => {
        vi.stubEnv('GITHUB_TOKEN', 'test')
        const initialContext = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const configChain = [
          {
            inputConfigName: 'release-drafter.yml',
            file: `_extends: common.yml\ntemplate: fake-template-content`,
            endpointFilepath: '.github/release-drafter.yml',
            endpoint: '',
            context: initialContext,
          },
          {
            file: `template: overridden-content\nsaul: goodman`,
            endpointFilepath: '.github/common.yml',
            endpoint: '',
            context: {
              repo: { owner: 'octocat', repo: 'hello-world' },
              ref: 'main',
            },
          },
        ].map((c) => ({
          ...c,
          endpoint: getContentEndpoint({
            ...c.context,
            path: c.endpointFilepath,
          }),
        }))

        const scope = nock('https://api.github.com')
          .get((uri) => configChain.map((c) => c.endpoint).includes(uri))
          .times(configChain.length)
          .reply(
            200,
            (request: Request) =>
              configChain.find(
                (c) => `https://api.github.com${c.endpoint}` === request.url,
              )?.file,
            {
              'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
            },
          )

        const res = await composeConfigGet(
          configChain[0].inputConfigName as string,
          initialContext,
        )

        expect(scope.isDone()).toBe(true)

        expect(res.contexts.length).toBe(2)
        expect(res.config).toMatchInlineSnapshot(`
            {
              "saul": "goodman",
              "template": "fake-template-content",
            }
          `)
      })
      it('should append inherited list keys when the extending config uses an _extends strategy', async () => {
        vi.stubEnv('GITHUB_TOKEN', 'test')
        const initialContext = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const configChain = [
          {
            inputConfigName: 'release-drafter.yml',
            file: `_extends:\n  from: common.yml\n  strategy:\n    categories: append\ncategories:\n  - type: pre-exclude\n    when:\n      label: skip-changelog`,
            endpointFilepath: '.github/release-drafter.yml',
            endpoint: '',
            context: initialContext,
          },
          {
            file: `template: fake-template-content\ncategories:\n  - title: Features\n    when:\n      label: feature`,
            endpointFilepath: '.github/common.yml',
            endpoint: '',
            context: {
              repo: { owner: 'octocat', repo: 'hello-world' },
              ref: 'main',
            },
          },
        ].map((c) => ({
          ...c,
          endpoint: getContentEndpoint({
            ...c.context,
            path: c.endpointFilepath,
          }),
        }))

        const scope = nock('https://api.github.com')
          .get((uri) => configChain.map((c) => c.endpoint).includes(uri))
          .times(configChain.length)
          .reply(
            200,
            (request: Request) =>
              configChain.find(
                (c) => `https://api.github.com${c.endpoint}` === request.url,
              )?.file,
            {
              'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
            },
          )

        const res = await composeConfigGet(
          configChain[0].inputConfigName as string,
          initialContext,
        )

        expect(scope.isDone()).toBe(true)

        // the extending config's categories are appended to the inherited
        // list instead of replacing it
        expect(res.config.categories).toEqual([
          { title: 'Features', when: { label: 'feature' } },
          { type: 'pre-exclude', when: { label: 'skip-changelog' } },
        ])
        expect(res.config.template).toBe('fake-template-content')
        expect(res.config).not.toHaveProperty('_extends')
      })
      it('should aggregate two configs when the second is in another repo and uses absolute paths', async () => {
        vi.stubEnv('GITHUB_TOKEN', 'test')
        const initialContext = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const configChain = [
          {
            inputConfigName: 'release-drafter.yml',
            file: `_extends: .github:/configs/common.yml\ntemplate: fake-template-content`,
            endpointFilepath: '.github/release-drafter.yml',
            endpoint: '',
            context: initialContext,
          },
          {
            file: `template: overridden-content\nsaul: goodman`,
            endpointFilepath: 'configs/common.yml',
            endpoint: '',
            context: {
              repo: { owner: 'octocat', repo: '.github' },
            },
          },
        ].map((c) => ({
          ...c,
          endpoint: getContentEndpoint({
            ...c.context,
            path: c.endpointFilepath,
          }),
        }))

        const scope = nock('https://api.github.com')
          .get((uri) => configChain.map((c) => c.endpoint).includes(uri))
          .times(configChain.length)
          .reply(
            200,
            (request: Request) =>
              configChain.find(
                (c) => `https://api.github.com${c.endpoint}` === request.url,
              )?.file,
            {
              'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
            },
          )

        const res = await composeConfigGet(
          configChain[0].inputConfigName as string,
          initialContext,
        )

        expect(scope.isDone()).toBe(true)

        expect(res.contexts.length).toBe(2)
        expect(res.config).toMatchInlineSnapshot(`
            {
              "saul": "goodman",
              "template": "fake-template-content",
            }
          `)
      })
      it('should prevent recursions', async () => {
        vi.stubEnv('GITHUB_TOKEN', 'test')
        const initialContext = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const configChain = [
          {
            inputConfigName: 'release-drafter.yml',
            file: `_extends: .github:/configs/common.yml\ntemplate: fake-template-content`,
            endpointFilepath: '.github/release-drafter.yml',
            endpoint: '',
            context: initialContext,
          },
          {
            file: `_extends: hello-world:release-drafter.yml@main\ntemplate: overridden-content\nsaul: goodman`,
            endpointFilepath: 'configs/common.yml',
            endpoint: '',
            context: {
              repo: { owner: 'octocat', repo: '.github' },
            },
          },
        ].map((c) => ({
          ...c,
          endpoint: getContentEndpoint({
            ...c.context,
            path: c.endpointFilepath,
          }),
        }))

        const scope = nock('https://api.github.com')
          .get((uri) => configChain.map((c) => c.endpoint).includes(uri))
          .times(configChain.length) // no extra call — pre-fetch check stops the loop
          .reply(
            200,
            (request: Request) =>
              configChain.find(
                (c) => `https://api.github.com${c.endpoint}` === request.url,
              )?.file,
            {
              'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
            },
          )

        const res = await composeConfigGet(
          configChain[0].inputConfigName as string,
          initialContext,
        )

        expect(core.warning).toHaveBeenCalledWith(
          'Recursion detected. Ignoring "_extends: hello-world:release-drafter.yml@main" in github:octocat/.github:configs/common.yml.',
        )
        expect(scope.isDone()).toBe(true)

        expect(res.contexts.length).toBe(2)
        expect(res.config).toMatchInlineSnapshot(`
            {
              "saul": "goodman",
              "template": "fake-template-content",
            }
          `)
      })
      it('should prevent recursions triggering the max depth', async () => {
        vi.stubEnv('GITHUB_TOKEN', 'test')
        const initialContext = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const configChain = Array.from({ length: 34 }, (_, i) => i)
          .map((i) => ({
            inputConfigName: `release-drafter-${i}.yml`,
            file: `_extends: ./release-drafter-${i + 1}.yml\ntemplate: fake-template-content\niteration: ${i}`,
            endpointFilepath: `.github/release-drafter-${i}.yml`,
            endpoint: '',
            context: initialContext,
          }))
          .map((c) => ({
            ...c,
            endpoint: getContentEndpoint({
              ...c.context,
              path: c.endpointFilepath,
            }),
          }))

        const scope = nock('https://api.github.com')
          .get((uri) => configChain.map((c) => c.endpoint).includes(uri))
          .times(configChain.length)
          .reply(
            200,
            (request: Request) =>
              configChain.find(
                (c) => `https://api.github.com${c.endpoint}` === request.url,
              )?.file,
            {
              'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
            },
          )

        await expect(
          composeConfigGet(
            configChain[0].inputConfigName as string,
            initialContext,
          ),
        ).rejects.toThrowErrorMatchingInlineSnapshot(
          `[Error: Maximum _extends depth (33) exceeded at github:octocat/hello-world:.github/release-drafter-33.yml@main.]`,
        )

        expect(scope.isDone()).toBe(true)
      })
    })
    describe('using the file: scheme', () => {
      it('should aggregate configs', async () => {
        const context = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const inputConfigName = 'file:release-drafter.yml'
        const localFiles = {
          '.github/release-drafter.yml': `_extends: file:./common.json\ntemplate: fake-template-content`,
          '.github/common.json': `{"template": "overridden-content","saul": "goodman", "_extends": "file:../top-level.yaml"}`,
          'top-level.yaml': `better: call`,
        }

        await withWorkspace(localFiles, async (workspace) => {
          vi.stubEnv('GITHUB_WORKSPACE', workspace)

          const res = await composeConfigGet(inputConfigName, context)

          expect(res.contexts.length).toBe(Object.keys(localFiles).length)
          expect(res.config).toMatchInlineSnapshot(`
            {
              "better": "call",
              "saul": "goodman",
              "template": "fake-template-content",
            }
          `)
        })
      })
      it('should aggregate two configs when the second uses absolute paths', async () => {
        const context = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const inputConfigName = 'file:release-drafter.yml'
        const localFiles = {
          '.github/release-drafter.yml': `_extends: file:/configs/common.yml\ntemplate: fake-template-content`,
          'configs/common.yml': `template: overridden-content\nsaul: goodman`,
        }

        await withWorkspace(localFiles, async (workspace) => {
          vi.stubEnv('GITHUB_WORKSPACE', workspace)

          const res = await composeConfigGet(inputConfigName, context)

          expect(res.contexts.length).toBe(Object.keys(localFiles).length)
          expect(res.config).toMatchInlineSnapshot(`
            {
              "saul": "goodman",
              "template": "fake-template-content",
            }
          `)
        })
      })
    })
    describe('using the file: and then the github: scheme', () => {
      it('should aggregate configs', async () => {
        vi.stubEnv('GITHUB_TOKEN', 'test')
        const context = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const inputConfigName = 'file:release-drafter.yml'
        const localFiles = {
          '.github/release-drafter.yml': `_extends: file:./common.json\ntemplate: fake-template-content`,
          '.github/common.json': `{"template": "overridden-content","saul": "goodman", "_extends": ".github:/top-level.yaml"}`,
        }
        const remoteChain = [
          {
            file: `better: call`,
            endpointFilepath: 'top-level.yaml',
            context: {
              repo: { owner: 'octocat', repo: '.github' },
            },
          },
        ].map((c) => ({
          ...c,
          endpoint: getContentEndpoint({
            ...c.context,
            path: c.endpointFilepath,
          }),
        }))

        const scope = nock('https://api.github.com')
          .get((uri) => remoteChain.map((c) => c.endpoint).includes(uri))
          .times(remoteChain.length)
          .reply(
            200,
            (request: Request) =>
              remoteChain.find(
                (c) => `https://api.github.com${c.endpoint}` === request.url,
              )?.file,
            {
              'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
            },
          )

        await withWorkspace(localFiles, async (workspace) => {
          vi.stubEnv('GITHUB_WORKSPACE', workspace)

          const res = await composeConfigGet(inputConfigName, context)

          expect(scope.isDone()).toBe(true)

          expect(res.contexts.length).toBe(
            Object.keys(localFiles).length + remoteChain.length,
          )
          expect(res.config).toMatchInlineSnapshot(`
            {
              "better": "call",
              "saul": "goodman",
              "template": "fake-template-content",
            }
          `)
        })
      })
    })
    describe('using the file: scheme with circular references', () => {
      it('should prevent direct self-recursion in file: scheme', async () => {
        const context = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const inputConfigName = 'file:release-drafter.yml'

        await withWorkspace(
          {
            '.github/release-drafter.yml': `_extends: file:./release-drafter.yml\ntemplate: initial-content`,
          },
          async (workspace) => {
            vi.stubEnv('GITHUB_WORKSPACE', workspace)

            const res = await composeConfigGet(inputConfigName, context)

            expect(core.warning).toHaveBeenCalledWith(
              'Recursion detected. Ignoring "_extends: file:./release-drafter.yml" in file:octocat/hello-world:.github/release-drafter.yml@main.',
            )

            expect(res.contexts.length).toBe(1)
            expect(res.config).toMatchInlineSnapshot(`
              {
                "template": "initial-content",
              }
            `)
          },
        )
      })

      it('should prevent mutual recursion between two local file: configs (A extends B extends A)', async () => {
        const context = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const inputConfigName = 'file:release-drafter.yml'

        await withWorkspace(
          {
            '.github/release-drafter.yml': `_extends: file:./common.yml\ntemplate: initial-content`,
            '.github/common.yml': `_extends: file:./release-drafter.yml\nbase: setting`,
          },
          async (workspace) => {
            vi.stubEnv('GITHUB_WORKSPACE', workspace)

            const res = await composeConfigGet(inputConfigName, context)

            // lastExtends at detection time is file B's _extends pointing back to file A
            expect(core.warning).toHaveBeenCalledWith(
              'Recursion detected. Ignoring "_extends: file:./release-drafter.yml" in file:octocat/hello-world:.github/common.yml@main.',
            )

            expect(res.contexts.length).toBe(2)
            expect(res.config).toMatchInlineSnapshot(`
              {
                "base": "setting",
                "template": "initial-content",
              }
            `)
          },
        )
      })
    })
    describe('using the file: and then the github: scheme with circular references in the github: portion', () => {
      it('should prevent a github: config from looping back to itself within a mixed chain', async () => {
        vi.stubEnv('GITHUB_TOKEN', 'test')
        const context = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const inputConfigName = 'file:release-drafter.yml'
        const localFiles = {
          '.github/release-drafter.yml': `_extends: file:./base.yml\ntemplate: initial-content`,
          '.github/base.yml': `_extends: .github:/shared.yml\nbase: setting`,
        }
        const remoteChain = [
          {
            // github: octocat/.github shared.yml — points back to itself
            file: `_extends: .github:/shared.yml\nshared: value`,
            endpointFilepath: 'shared.yml',
            context: {
              repo: { owner: 'octocat', repo: '.github' },
            },
          },
        ].map((c) => ({
          ...c,
          endpoint: getContentEndpoint({
            ...c.context,
            path: c.endpointFilepath,
          }),
        }))

        const scope = nock('https://api.github.com')
          .get((uri) => remoteChain.map((c) => c.endpoint).includes(uri))
          .times(remoteChain.length) // pre-fetch check stops the self-loop
          .reply(
            200,
            (request: Request) =>
              remoteChain.find(
                (c) => `https://api.github.com${c.endpoint}` === request.url,
              )?.file,
            {
              'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
            },
          )

        await withWorkspace(localFiles, async (workspace) => {
          vi.stubEnv('GITHUB_WORKSPACE', workspace)

          const res = await composeConfigGet(inputConfigName, context)

          expect(scope.isDone()).toBe(true)

          expect(core.warning).toHaveBeenCalledWith(
            'Recursion detected. Ignoring "_extends: .github:/shared.yml" in github:octocat/.github:shared.yml.',
          )

          // 2 file: configs + 1 github: config
          expect(res.contexts.length).toBe(3)
          expect(res.config).toMatchInlineSnapshot(`
            {
              "base": "setting",
              "shared": "value",
              "template": "initial-content",
            }
          `)
        })
      })

      it('should prevent mutual recursion between two github: configs within a mixed chain (B extends C extends B)', async () => {
        vi.stubEnv('GITHUB_TOKEN', 'test')
        const context = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const inputConfigName = 'file:release-drafter.yml'
        const localFiles = {
          '.github/release-drafter.yml': `_extends: .github:/shared.yml\ntemplate: initial-content`,
        }
        const remoteChain = [
          {
            // github: octocat/.github shared.yml — extends to another github: config
            file: `_extends: .github:/base.yml\nshared: value`,
            endpointFilepath: 'shared.yml',
            context: {
              repo: { owner: 'octocat', repo: '.github' },
            },
          },
          {
            // github: octocat/.github base.yml — loops back to shared.yml
            file: `_extends: .github:/shared.yml\nbase: setting`,
            endpointFilepath: 'base.yml',
            context: {
              repo: { owner: 'octocat', repo: '.github' },
            },
          },
        ].map((c) => ({
          ...c,
          endpoint: getContentEndpoint({
            ...c.context,
            path: c.endpointFilepath,
          }),
        }))

        const scope = nock('https://api.github.com')
          .get((uri) => remoteChain.map((c) => c.endpoint).includes(uri))
          .times(remoteChain.length) // pre-fetch check stops the loop
          .reply(
            200,
            (request: Request) =>
              remoteChain.find(
                (c) => `https://api.github.com${c.endpoint}` === request.url,
              )?.file,
            {
              'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
            },
          )

        await withWorkspace(localFiles, async (workspace) => {
          vi.stubEnv('GITHUB_WORKSPACE', workspace)

          const res = await composeConfigGet(inputConfigName, context)

          expect(scope.isDone()).toBe(true)

          // lastExtends at detection time is github:C's _extends pointing back to github:B
          expect(core.warning).toHaveBeenCalledWith(
            'Recursion detected. Ignoring "_extends: .github:/shared.yml" in github:octocat/.github:base.yml.',
          )

          // 1 file: config + 2 github: configs
          expect(res.contexts.length).toBe(3)
          expect(res.config).toMatchInlineSnapshot(`
            {
              "base": "setting",
              "shared": "value",
              "template": "initial-content",
            }
          `)
        })
      })

      it('should detect cross-scheme loop: file:A → github:B → github:A (same file as A, loaded remotely)', async () => {
        // Exact scenario from PR review comment:
        // file:A (local) extends github:B (remote)
        // github:B extends github:A (same file as A but fetched via github: — different scheme, same filepath+ref+repo)
        // Without scheme-agnostic check, github:A would be loaded unnecessarily before the loop is caught
        // With the fix (file: takes priority), github:A matches file:A and the chain stops at [file:A, github:B]
        vi.stubEnv('GITHUB_TOKEN', 'test')
        const context = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const inputConfigName = 'file:release-drafter.yml'
        // file:A is local; github:B is fetched; github:A is caught pre-fetch (no endpoint needed)
        const localFiles = {
          '.github/release-drafter.yml': `_extends: .github:/remote-base.yml\ntemplate: local-content`,
        }
        const remoteChain = [
          {
            // github:B (octocat/.github:remote-base.yml) — extends the remote version of file:A
            file: `_extends: hello-world:release-drafter.yml@main\nremote: base`,
            endpointFilepath: 'remote-base.yml',
            context: { repo: { owner: 'octocat', repo: '.github' } },
          },
          // github:A would be octocat/hello-world:.github/release-drafter.yml@main —
          // same filepath+ref+repo as file:A, different scheme — caught by pre-fetch check
        ].map((c) => ({
          ...c,
          endpoint: getContentEndpoint({
            ...c.context,
            path: c.endpointFilepath,
          }),
        }))

        const scope = nock('https://api.github.com')
          .get((uri) => remoteChain.map((c) => c.endpoint).includes(uri))
          .times(remoteChain.length)
          .reply(
            200,
            (request: Request) =>
              remoteChain.find(
                (c) => `https://api.github.com${c.endpoint}` === request.url,
              )?.file,
            {
              'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
            },
          )

        await withWorkspace(localFiles, async (workspace) => {
          vi.stubEnv('GITHUB_WORKSPACE', workspace)

          const res = await composeConfigGet(inputConfigName, context)

          expect(scope.isDone()).toBe(true)

          // lastExtends at detection is github:B's _extends that points to github:A
          expect(core.warning).toHaveBeenCalledWith(
            'Recursion detected. Ignoring "_extends: hello-world:release-drafter.yml@main" in github:octocat/.github:remote-base.yml.',
          )

          // file:A and github:B only — github:A is not added to the chain
          expect(res.contexts.length).toBe(2)
          expect(res.config).toMatchInlineSnapshot(`
            {
              "remote": "base",
              "template": "local-content",
            }
          `)
        })
      })

      it('should prefer the local file:A over github:A even when the remote targets a different ref', async () => {
        // Variant of the PR comment scenario where the remote chain targets a different ref.
        // file:A is loaded locally (ref from context = 'main').
        // github:B extends github:A@v1.0 — same filepath+repo as file:A but a different ref.
        // The local file must take priority: ref is ignored when one side is file: scheme.
        vi.stubEnv('GITHUB_TOKEN', 'test')
        const context = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const inputConfigName = 'file:release-drafter.yml'
        // file:A is local; github:B is fetched; github:A@v1.0 is caught pre-fetch (no endpoint needed)
        const localFiles = {
          '.github/release-drafter.yml': `_extends: .github:/remote-base.yml\ntemplate: local-content`,
        }
        const remoteChain = [
          {
            // github:B — extends github:A at a different ref (v1.0 instead of main)
            file: `_extends: hello-world:release-drafter.yml@v1.0\nremote: base`,
            endpointFilepath: 'remote-base.yml',
            context: { repo: { owner: 'octocat', repo: '.github' } },
          },
          // github:A@v1.0 would be octocat/hello-world:.github/release-drafter.yml@v1.0 —
          // same filepath+repo as file:A (different ref) — caught by pre-fetch check
        ].map((c) => ({
          ...c,
          endpoint: getContentEndpoint({
            ...c.context,
            path: c.endpointFilepath,
          }),
        }))

        const scope = nock('https://api.github.com')
          .get((uri) => remoteChain.map((c) => c.endpoint).includes(uri))
          .times(remoteChain.length)
          .reply(
            200,
            (request: Request) =>
              remoteChain.find(
                (c) => `https://api.github.com${c.endpoint}` === request.url,
              )?.file,
            {
              'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
            },
          )

        await withWorkspace(localFiles, async (workspace) => {
          vi.stubEnv('GITHUB_WORKSPACE', workspace)

          const res = await composeConfigGet(inputConfigName, context)

          expect(scope.isDone()).toBe(true)

          // lastExtends at detection is github:B's _extends pointing to github:A@v1.0
          expect(core.warning).toHaveBeenCalledWith(
            'Recursion detected. Ignoring "_extends: hello-world:release-drafter.yml@v1.0" in github:octocat/.github:remote-base.yml.',
          )

          // file:A and github:B only — github:A@v1.0 is not added despite the ref mismatch
          expect(res.contexts.length).toBe(2)
          expect(res.config).toMatchInlineSnapshot(`
            {
              "remote": "base",
              "template": "local-content",
            }
          `)
        })
      })
    })
    describe('using the github: and then the file: scheme', () => {
      it('should throw an error', async () => {
        vi.stubEnv('GITHUB_TOKEN', 'test')
        const context = {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }
        const inputConfigName = 'file:release-drafter.yml'
        const localFiles = {
          '.github/release-drafter.yml': `_extends: file:./common.json\ntemplate: fake-template-content`,
          '.github/common.json': `{"template": "overridden-content","saul": "goodman", "_extends": ".github:/top-level.yaml"}`,
        }
        const remoteChain = [
          {
            file: `better: call\n_extends: this-is-remote.json@v6`,
            endpointFilepath: 'top-level.yaml',
            context: {
              repo: { owner: 'octocat', repo: '.github' },
            },
          },
          {
            file: `{"_extends": "file:/sould-not-be-imported.yaml", "the": {"cake": {"is": "a lie"}}}`,
            endpointFilepath: '.github/this-is-remote.json',
            context: {
              repo: { owner: 'octocat', repo: '.github' },
              ref: 'v6',
            },
          },
        ].map((c) => ({
          ...c,
          endpoint: getContentEndpoint({
            ...c.context,
            path: c.endpointFilepath,
          }),
        }))

        const scope = nock('https://api.github.com')
          .get((uri) => remoteChain.map((c) => c.endpoint).includes(uri))
          .times(remoteChain.length)
          .reply(
            200,
            (request: Request) =>
              remoteChain.find(
                (c) => `https://api.github.com${c.endpoint}` === request.url,
              )?.file,
            {
              'content-type': 'application/vnd.github.v3.raw; charset=utf-8',
            },
          )

        await withWorkspace(localFiles, async (workspace) => {
          vi.stubEnv('GITHUB_WORKSPACE', workspace)

          await expect(
            composeConfigGet(inputConfigName, context),
          ).rejects.toThrowErrorMatchingInlineSnapshot(
            `[Error: The _extends chain cannot transition from github to file at file:octocat/.github:/sould-not-be-imported.yaml@v6.]`,
          )

          expect(scope.isDone()).toBe(true)
        })
      })
    })
  })
})
