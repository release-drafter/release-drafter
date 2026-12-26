import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import nock from 'nock'
import { describe, expect, it, vi } from 'vite-plus/test'
import { composeConfigGet } from '#gh-actions/common/config/index.ts'

vi.unmock(import('#gh-actions/common/config/index.ts'))

const withWorkspace = async <T>(
  files: Record<string, string>,
  run: (workspace: string) => Promise<T>,
): Promise<T> => {
  const workspace = mkdtempSync(join(tmpdir(), 'rd-get-config-files-'))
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

const getContentEndpoint = (
  owner: string,
  repo: string,
  path: string,
  ref?: string,
) => {
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo,
  )}/contents/${encodeURIComponent(path)}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`
}

const RAW_CONTENT_TYPE = 'application/vnd.github.v3.raw; charset=utf-8'

describe('composeConfigGet single-file loading', () => {
  it('should throw error on unsupported file extension', async () => {
    await expect(
      composeConfigGet('file:README.md', {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      }),
    ).rejects.toThrowErrorMatchingInlineSnapshot(
      `[Error: Unsupported config extension for file:octocat/hello-world:.github/README.md@main. Supported extensions are .json, .yml, and .yaml.]`,
    )
  })
  describe('with a file scheme', () => {
    it('should return config content', async () => {
      await withWorkspace(
        { 'configs/release-drafter.yml': 'template: fake-template-content' },
        async (workspace) => {
          vi.stubEnv('GITHUB_WORKSPACE', workspace)

          const res = await composeConfigGet(
            'file:../configs/release-drafter.yml',
            {
              repo: { owner: 'octocat', repo: 'hello-world' },
              ref: 'main',
            },
          )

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
    it('should return error without workspace config', async () => {
      vi.stubEnv('GITHUB_WORKSPACE', undefined)
      await expect(
        composeConfigGet('file:../configs/release-drafter.yml', {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }),
      ).rejects.toThrowErrorMatchingInlineSnapshot(
        `[Error: Local load failed. env GITHUB_WORKSPACE is not set. Cannot resolve local repo path.]`,
      )
    })
    it('should return error when workspace does not exist', async () => {
      await withWorkspace({}, async (parent) => {
        const missingWorkspace = join(parent, 'missing')
        vi.stubEnv('GITHUB_WORKSPACE', missingWorkspace)
        await expect(
          composeConfigGet('file:../configs/release-drafter.yml', {
            repo: { owner: 'octocat', repo: 'hello-world' },
            ref: 'main',
          }),
        ).rejects.toThrow(
          `Local load failed. Root repo path does not exist: ${missingWorkspace}`,
        )
      })
    })
    it('should return error when file does not exist', async () => {
      await withWorkspace({}, async (workspace) => {
        vi.stubEnv('GITHUB_WORKSPACE', workspace)
        await expect(
          composeConfigGet('file:../configs/release-drafter.yml', {
            repo: { owner: 'octocat', repo: 'hello-world' },
            ref: 'main',
          }),
        ).rejects.toThrow(
          `Local load failed. Config file not found: ${join(workspace, 'configs/release-drafter.yml')}. Did you clone your sources ? (ex: using @actions/checkout)`,
        )
      })
    })
    it('should reject a symlinked config directory pointing outside GITHUB_WORKSPACE', async () => {
      const outside = mkdtempSync(join(tmpdir(), 'rd-outside-'))
      try {
        writeFileSync(join(outside, 'secret.yml'), 'template: leaked', 'utf8')
        await withWorkspace({}, async (workspace) => {
          symlinkSync(
            outside,
            join(workspace, '.github'),
            process.platform === 'win32' ? 'junction' : 'dir',
          )
          vi.stubEnv('GITHUB_WORKSPACE', workspace)

          await expect(
            composeConfigGet('file:secret.yml', {
              repo: { owner: 'octocat', repo: 'hello-world' },
              ref: 'main',
            }),
          ).rejects.toThrow(/Local config path must remain within cwd/)
        })
      } finally {
        rmSync(outside, { recursive: true, force: true })
      }
    })
  })
  describe('with a github scheme', () => {
    it('should return config content', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const endpoint = getContentEndpoint(
        'octocat',
        'hello-world',
        '.github/release-drafter.yml',
        'main',
      )
      const scope = nock('https://api.github.com')
        .get(endpoint)
        .reply(200, `template: fake-template-content`, {
          'content-type': RAW_CONTENT_TYPE,
        })

      const res = await composeConfigGet('release-drafter.yml', {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      })

      expect(scope.isDone()).toBe(true)

      expect(res.contexts[0].scheme).toBe('github')
      expect(res.contexts[0].filepath).toMatchInlineSnapshot(
        `".github/release-drafter.yml"`,
      )
      expect(res.config).toMatchInlineSnapshot(`
        {
          "template": "fake-template-content",
        }
      `)
    })
    it('should fail when file is not found', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const endpoint = getContentEndpoint(
        'octocat',
        'hello-world',
        '.github/release-drafter.yml',
      )
      const scope = nock('https://api.github.com').get(endpoint).reply(404)

      await expect(
        composeConfigGet('hello-world:release-drafter.yml', {
          repo: { owner: 'octocat', repo: 'hello-world' },
        }),
      ).rejects.toThrowErrorMatchingInlineSnapshot(
        `[Error: Repo load failed. Config file not found with error 404. (target: octocat/hello-world:.github/release-drafter.yml)]`,
      )

      expect(scope.isDone()).toBe(true)
    })
    it('should fail when fetching a directory', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const endpoint = getContentEndpoint(
        'octocat',
        'hello-world',
        '.github/release-drafter.yml',
      )
      const scope = nock('https://api.github.com').get(endpoint).reply(200, [])

      await expect(
        composeConfigGet('hello-world:release-drafter.yml', {
          repo: { owner: 'octocat', repo: 'hello-world' },
        }),
      ).rejects.toThrowErrorMatchingInlineSnapshot(
        `[Error: Repo load failed. Fetched content is a directory (array), expected a file. (target: octocat/hello-world:.github/release-drafter.yml)]`,
      )

      expect(scope.isDone()).toBe(true)
    })
    it('should fail when content-type is wrong', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const endpoint = getContentEndpoint(
        'octocat',
        'hello-world',
        '.github/release-drafter.yml',
        'main',
      )
      const scope = nock('https://api.github.com').get(endpoint).reply(
        200,
        { number: 12345 },
        {
          'content-type': 'application/json',
        },
      )

      await expect(
        composeConfigGet('release-drafter.yml', {
          repo: { owner: 'octocat', repo: 'hello-world' },
          ref: 'main',
        }),
      ).rejects.toThrowErrorMatchingInlineSnapshot(
        `[Error: Repo load failed. Fetched content has wrong content-type (application/json), expected a raw file. (target: octocat/hello-world:.github/release-drafter.yml@main)]`,
      )

      expect(scope.isDone()).toBe(true)
    })
  })
})

describe('composeConfigGet _extends chains', () => {
  describe('_extends with repo-only defaults filepath from parent', () => {
    it('should default filepath when _extends is owner/repo', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const parentEndpoint = getContentEndpoint(
        'ansible',
        'ansible-navigator',
        '.github/release-drafter.yml',
        'main',
      )
      const extendsEndpoint = getContentEndpoint(
        'ansible',
        'team-devtools',
        '.github/release-drafter.yml',
      )

      const scope = nock('https://api.github.com')
        .get(parentEndpoint)
        .reply(
          200,
          `_extends: ansible/team-devtools\ntemplate: child-template`,
          { 'content-type': RAW_CONTENT_TYPE },
        )
        .get(extendsEndpoint)
        .reply(200, `template: parent-template`, {
          'content-type': RAW_CONTENT_TYPE,
        })

      const res = await composeConfigGet('release-drafter.yml', {
        repo: { owner: 'ansible', repo: 'ansible-navigator' },
        ref: 'main',
      })

      expect(scope.isDone()).toBe(true)
      expect(res.contexts).toHaveLength(2)
      expect(res.contexts[0].filepath).toBe('.github/release-drafter.yml')
      expect(res.contexts[1].filepath).toBe('.github/release-drafter.yml')
      expect(res.contexts[1].repo).toEqual({
        owner: 'ansible',
        repo: 'team-devtools',
      })
    })

    it('should default filepath when _extends is repo-only (no owner)', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const parentEndpoint = getContentEndpoint(
        'ansible',
        'ansible-navigator',
        '.github/release-drafter.yml',
        'main',
      )
      const extendsEndpoint = getContentEndpoint(
        'ansible',
        'team-devtools',
        '.github/release-drafter.yml',
      )

      const scope = nock('https://api.github.com')
        .get(parentEndpoint)
        .reply(200, `_extends: team-devtools\ntemplate: child-template`, {
          'content-type': RAW_CONTENT_TYPE,
        })
        .get(extendsEndpoint)
        .reply(200, `template: parent-template`, {
          'content-type': RAW_CONTENT_TYPE,
        })

      const res = await composeConfigGet('release-drafter.yml', {
        repo: { owner: 'ansible', repo: 'ansible-navigator' },
        ref: 'main',
      })

      expect(scope.isDone()).toBe(true)
      expect(res.contexts).toHaveLength(2)
      expect(res.contexts[1].filepath).toBe('.github/release-drafter.yml')
      expect(res.contexts[1].repo).toEqual({
        owner: 'ansible',
        repo: 'team-devtools',
      })
    })

    it('should default filepath when _extends is .github', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const parentEndpoint = getContentEndpoint(
        'jenkinsci',
        'azure-credentials-plugin',
        '.github/release-drafter.yml',
        'master',
      )
      const extendsEndpoint = getContentEndpoint(
        'jenkinsci',
        '.github',
        '.github/release-drafter.yml',
      )

      const scope = nock('https://api.github.com')
        .get(parentEndpoint)
        .reply(200, `_extends: .github\ntemplate: child-template`, {
          'content-type': RAW_CONTENT_TYPE,
        })
        .get(extendsEndpoint)
        .reply(200, `template: parent-template`, {
          'content-type': RAW_CONTENT_TYPE,
        })

      const res = await composeConfigGet('release-drafter.yml', {
        repo: { owner: 'jenkinsci', repo: 'azure-credentials-plugin' },
        ref: 'master',
      })

      expect(scope.isDone()).toBe(true)
      expect(res.contexts).toHaveLength(2)
      expect(res.contexts[1].filepath).toBe('.github/release-drafter.yml')
      expect(res.contexts[1].repo).toEqual({
        owner: 'jenkinsci',
        repo: '.github',
      })
    })

    it('should default filepath with custom config name', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const parentEndpoint = getContentEndpoint(
        'myorg',
        'myrepo',
        '.github/custom-drafter.yml',
        'main',
      )
      const extendsEndpoint = getContentEndpoint(
        'myorg',
        'shared-configs',
        '.github/custom-drafter.yml',
      )

      const scope = nock('https://api.github.com')
        .get(parentEndpoint)
        .reply(
          200,
          `_extends: myorg/shared-configs\ntemplate: child-template`,
          { 'content-type': RAW_CONTENT_TYPE },
        )
        .get(extendsEndpoint)
        .reply(200, `template: parent-template`, {
          'content-type': RAW_CONTENT_TYPE,
        })

      const res = await composeConfigGet('custom-drafter.yml', {
        repo: { owner: 'myorg', repo: 'myrepo' },
        ref: 'main',
      })

      expect(scope.isDone()).toBe(true)
      expect(res.contexts).toHaveLength(2)
      expect(res.contexts[1].filepath).toBe('.github/custom-drafter.yml')
    })
  })

  describe('no _extends', () => {
    it('should return a single config file', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test')

      const endpoint = getContentEndpoint(
        'octocat',
        'hello-world',
        '.github/release-drafter.yml',
        'main',
      )

      const scope = nock('https://api.github.com')
        .get(endpoint)
        .reply(200, `template: standalone`, {
          'content-type': RAW_CONTENT_TYPE,
        })

      const res = await composeConfigGet('release-drafter.yml', {
        repo: { owner: 'octocat', repo: 'hello-world' },
        ref: 'main',
      })

      expect(scope.isDone()).toBe(true)
      expect(res.contexts).toHaveLength(1)
      expect(res.config.template).toBe('standalone')
    })
  })
})
