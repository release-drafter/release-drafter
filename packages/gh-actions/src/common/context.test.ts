import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as core from '@actions/core'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { ActionContext } from './context.ts'

describe('ActionContext', () => {
  const tempDirs: string[] = []

  const createTempDir = () => {
    const dir = mkdtempSync(join(tmpdir(), 'action-context-'))
    tempDirs.push(dir)
    return dir
  }

  afterEach(() => {
    vi.restoreAllMocks()
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('hydrates eventName, ref, repo, and payload from environment variables', () => {
    const dir = createTempDir()
    const eventPath = join(dir, 'event.json')
    const payload = {
      action: 'opened',
      number: 42,
      ref: 'refs/heads/main',
      repository: {
        name: 'fallback-repo',
        owner: { login: 'fallback-owner' },
      },
    }
    writeFileSync(eventPath, JSON.stringify(payload))

    const ctx = new ActionContext({
      GITHUB_EVENT_NAME: 'pull_request',
      GITHUB_EVENT_PATH: eventPath,
      GITHUB_REF: 'refs/pull/42/merge',
      GITHUB_REPOSITORY: 'release-drafter/release-drafter',
    })

    expect(ctx.eventName).toBe('pull_request')
    expect(ctx.ref).toBe('refs/pull/42/merge')
    expect(ctx.payload).toEqual(payload)
    expect(ctx.repo).toEqual({
      owner: 'release-drafter',
      repo: 'release-drafter',
    })
  })

  it('falls back to payload.repository when GITHUB_REPOSITORY is unset', () => {
    const dir = createTempDir()
    const eventPath = join(dir, 'event.json')
    writeFileSync(
      eventPath,
      JSON.stringify({
        repository: {
          name: 'release-drafter',
          owner: { login: 'toolmantim' },
        },
      }),
    )

    const ctx = new ActionContext({ GITHUB_EVENT_PATH: eventPath })

    expect(ctx.eventName).toBeUndefined()
    expect(ctx.ref).toBeUndefined()
    expect(ctx.repo).toEqual({
      owner: 'toolmantim',
      repo: 'release-drafter',
    })
  })

  it('throws when neither GITHUB_REPOSITORY nor payload.repository is available', () => {
    const ctx = new ActionContext({})

    expect(ctx.payload).toEqual({})
    expect(() => ctx.repo).toThrow(
      "context.repo requires a GITHUB_REPOSITORY environment variable like 'owner/repo'",
    )
  })

  it.each(['no-slash', '/repo', 'owner/', 'owner/repo/extra'])(
    'throws on malformed GITHUB_REPOSITORY: %s',
    (value) => {
      const ctx = new ActionContext({ GITHUB_REPOSITORY: value })

      expect(() => ctx.repo).toThrow(
        "context.repo requires a GITHUB_REPOSITORY environment variable like 'owner/repo'",
      )
    },
  )

  it('warns via @actions/core and uses an empty payload when GITHUB_EVENT_PATH does not exist', () => {
    const missingPath = join(createTempDir(), 'missing.json')

    const ctx = new ActionContext({ GITHUB_EVENT_PATH: missingPath })

    expect(ctx.payload).toEqual({})
    expect(core.warning).toHaveBeenCalledWith(
      `GITHUB_EVENT_PATH ${missingPath} does not exist`,
    )
  })

  it('re-hydrates fields and updates repo lookup when hydrate() is called', () => {
    const ctx = new ActionContext({
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_REPOSITORY: 'owner-a/repo-a',
    })

    ctx.hydrate({
      GITHUB_EVENT_NAME: 'pull_request',
      GITHUB_REF: 'refs/heads/feature',
      GITHUB_REPOSITORY: 'owner-b/repo-b',
    })

    expect(ctx.eventName).toBe('pull_request')
    expect(ctx.ref).toBe('refs/heads/feature')
    expect(ctx.repo).toEqual({ owner: 'owner-b', repo: 'repo-b' })
  })
})
