import { describe, expect, it, vi } from 'vite-plus/test'
import {
  buildGitLabReadyCommand,
  waitForGitLabReady,
} from '#tests/integration/gitlab/gitlab-fixture.ts'
import { dockerRunArguments, FORGE_CONTAINERS } from './containers.ts'
import { type ForgeInstance, waitForForgeInstance } from './forge-instance.ts'

const createFakeInstance = (
  execImpl?: ForgeInstance['exec'],
): {
  instance: ForgeInstance
  exec: ReturnType<typeof vi.fn<ForgeInstance['exec']>>
  stop: ReturnType<typeof vi.fn<ForgeInstance['stop']>>
} => {
  const exec = vi.fn<ForgeInstance['exec']>(
    execImpl ?? (async () => ({ exitCode: 0, output: '' })),
  )
  const stop = vi.fn<ForgeInstance['stop']>(async () => {})
  return {
    instance: {
      id: 'container-123',
      serverUrl: 'http://127.0.0.1:8181',
      exec,
      stop,
    },
    exec,
    stop,
  }
}

describe('waitForForgeInstance', () => {
  it('polls until the readiness predicate succeeds', async () => {
    const { instance, stop } = createFakeInstance()
    let attempts = 0
    const ready = vi.fn<() => Promise<boolean>>(async () => {
      attempts += 1
      if (attempts === 1) throw new Error('connection refused')
      return attempts >= 3
    })

    await waitForForgeInstance('gitea', instance, {
      timeoutMs: 2_000,
      pollIntervalMs: 5,
      logPath: '/tmp/gitea.log',
      ready,
    })

    expect(ready).toHaveBeenCalledTimes(3)
    expect(stop).not.toHaveBeenCalled()
  })

  it('stops the container with logPath when readiness polling times out', async () => {
    const { instance, stop } = createFakeInstance()

    await expect(
      waitForForgeInstance('forgejo', instance, {
        timeoutMs: 40,
        pollIntervalMs: 10,
        logPath: '/tmp/forgejo.log',
        ready: async () => false,
      }),
    ).rejects.toThrow('forgejo did not become ready within 40ms')

    expect(stop).toHaveBeenCalledWith('/tmp/forgejo.log')
  })

  it('returns the single-shot wait value on success', async () => {
    const { instance, stop } = createFakeInstance()

    const result = await waitForForgeInstance('gitlab', instance, {
      timeoutMs: 5_000,
      logPath: '/tmp/gitlab.log',
      wait: async (candidate, remainingMs) => {
        expect(candidate).toBe(instance)
        expect(remainingMs).toBeGreaterThan(0)
        expect(remainingMs).toBeLessThanOrEqual(5_000)
        return { baseCommit: 'abc123' }
      },
    })

    expect(result).toEqual({ baseCommit: 'abc123' })
    expect(stop).not.toHaveBeenCalled()
  })

  it('stops the container with logPath when single-shot wait rejects', async () => {
    const { instance, stop } = createFakeInstance()

    await expect(
      waitForForgeInstance('gitlab', instance, {
        timeoutMs: 5_000,
        logPath: '/tmp/gitlab.log',
        wait: async () => {
          throw new Error('readiness failed: HTTP 503')
        },
      }),
    ).rejects.toThrow('readiness failed: HTTP 503')

    expect(stop).toHaveBeenCalledWith('/tmp/gitlab.log')
  })

  it('aborts and collects logs when single-shot wait exceeds the remaining budget', async () => {
    const { instance, stop } = createFakeInstance()

    await expect(
      waitForForgeInstance('gitlab', instance, {
        timeoutMs: 30,
        logPath: '/tmp/gitlab.log',
        wait: () => new Promise<string>(() => {}),
      }),
    ).rejects.toThrow('gitlab did not become ready within 30ms')

    expect(stop).toHaveBeenCalledWith('/tmp/gitlab.log')
  })

  it('fails immediately when the deadline has already passed', async () => {
    const { instance, stop } = createFakeInstance()
    const wait = vi.fn<() => Promise<string>>(async () => 'never')

    await expect(
      waitForForgeInstance(
        'gitlab',
        instance,
        {
          timeoutMs: 1_000,
          logPath: '/tmp/gitlab.log',
          wait,
        },
        Date.now() - 10,
      ),
    ).rejects.toThrow('gitlab did not become ready within 1000ms')

    expect(wait).not.toHaveBeenCalled()
    expect(stop).toHaveBeenCalledWith('/tmp/gitlab.log')
  })
})

describe('GitLab in-container readiness wait', () => {
  it('polls /-/readiness?all=1 every 50ms and reads seed.json in one exec call', async () => {
    const seed = {
      baseCommit: '111',
      headCommit: '222',
      mergeRequestNumber: 1,
      mergeCommit: '333',
      mergeRequestUrl: 'http://127.0.0.1:8181/mr/1',
      mergedAt: '2026-01-01T00:00:00Z',
    }
    const { instance, exec } = createFakeInstance(async () => ({
      exitCode: 0,
      output: JSON.stringify(seed),
    }))

    const result = await waitForGitLabReady(instance, 60_000, 300_000)

    expect(result).toEqual(seed)
    expect(exec).toHaveBeenCalledTimes(1)
    const firstCall = exec.mock.calls.at(0)
    expect(firstCall).toBeDefined()
    if (!firstCall) return
    const [command, options] = firstCall
    expect(command[0]).toBe('sh')
    expect(command[1]).toBe('-c')
    expect(command[2]).toContain('/-/readiness?all=1')
    expect(command[2]).not.toContain('/-/health')
    expect(command[2]).toContain('sleep 0.05')
    expect(command[2]).toContain("cat '/etc/gitlab-ce-warm/seed.json'")
    expect(command[2]).toContain('57000')
    expect(options).toEqual({ timeoutMs: 60_000 })
  })

  it('surfaces diagnostic output on in-container readiness timeout', async () => {
    const { instance } = createFakeInstance(async () => ({
      exitCode: 124,
      output: '{"status":"failed"}\nHTTP 503\n',
    }))

    await expect(waitForGitLabReady(instance, 10_000, 300_000)).rejects.toThrow(
      'gitlab did not become ready within 300000ms: {"status":"failed"}\nHTTP 503',
    )
  })

  it('surfaces non-zero seed read errors and malformed JSON', async () => {
    const { instance: missingSeed } = createFakeInstance(async () => ({
      exitCode: 1,
      output: 'cat: /etc/gitlab-ce-warm/seed.json: No such file or directory',
    }))
    await expect(
      waitForGitLabReady(missingSeed, 10_000, 300_000),
    ).rejects.toThrow(
      'Cannot read /etc/gitlab-ce-warm/seed.json (exit 1): cat: /etc/gitlab-ce-warm/seed.json: No such file or directory',
    )

    const { instance: badJson } = createFakeInstance(async () => ({
      exitCode: 0,
      output: 'not-json',
    }))
    await expect(waitForGitLabReady(badJson, 10_000, 300_000)).rejects.toThrow(
      'Invalid JSON in /etc/gitlab-ce-warm/seed.json',
    )
  })

  it('clamps non-positive budgets in buildGitLabReadyCommand', () => {
    expect(buildGitLabReadyCommand(0)).toContain('+ 1))')
  })
})

describe('dockerRunArguments', () => {
  it.each([
    ['gitea', 'GITEA'],
    ['forgejo', 'FORGEJO'],
  ] as const)(
    'appends direct service command and tuned env vars for %s',
    (forge, prefix) => {
      const args = dockerRunArguments(forge)
      const imageIndex = args.indexOf(FORGE_CONTAINERS[forge].image)
      expect(imageIndex).toBeGreaterThan(-1)
      expect(args.slice(imageIndex + 1)).toEqual([
        'sh',
        '-c',
        'cd /etc/s6/gitea && exec ./run',
      ])
      expect(args).toContain(`${prefix}__server__DISABLE_SSH=true`)
      expect(args).toContain(`${prefix}__queue__TYPE=immediate`)
      expect(args).toContain(
        `${prefix}__security__PASSWORD_HASH_ALGO=pbkdf2$1000$16`,
      )
    },
  )

  it('leaves the GitLab image command untouched', () => {
    const args = dockerRunArguments('gitlab')
    expect(args.at(-1)).toBe(FORGE_CONTAINERS.gitlab.image)
  })
})
