import * as core from '@actions/core'
import { applyConfigDefaults, configSchema } from '@release-drafter/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { ConfigError } from '../common/config/config-error.ts'
import { checkPullRequest, type RunnerDependencies } from './runner.ts'

const parseConfig = (value: unknown) =>
  applyConfigDefaults(configSchema.assert(value))

const payload = (title: string, labels: string[] = []) => ({
  action: 'edited',
  number: 42,
  pull_request: {
    title,
    labels: labels.map((name) => ({ name })),
    base: { ref: 'main' },
  },
  changes: { title: { from: 'old title' } },
})

const dependencies = (
  title: string,
  categoryConfig: unknown,
  overrides: Partial<RunnerDependencies> = {},
): RunnerDependencies => ({
  eventName: 'pull_request',
  payload: payload(title),
  getInput: () => ({
    'config-name': 'release-drafter.yml',
    token: 'token',
  }),
  getConfig: vi
    .fn<RunnerDependencies['getConfig']>()
    .mockResolvedValue(parseConfig({ categories: categoryConfig })),
  ...overrides,
})

describe('check PR runner', () => {
  it('uses the edited event current title and performs no writes', async () => {
    const value = dependencies('feat: current', [
      { title: 'Features', when: { conventional: { type: 'feat' } } },
    ])

    await expect(checkPullRequest(value)).resolves.toBeUndefined()
    expect(value.getConfig).toHaveBeenCalledWith(
      'release-drafter.yml',
      'token',
      'main',
    )
    expect(value.getConfig).toHaveBeenCalledWith(
      'release-drafter.yml',
      'token',
      'refs/pull/42/head',
    )
    expect(core.setOutput).toHaveBeenCalledWith('labels', '[]')
    expect(core.setFailed).not.toHaveBeenCalled()
  })

  it('reports a validation failure with the pull request number', async () => {
    const value = dependencies('old style title', [
      { title: 'Features', when: { conventional: { type: 'feat' } } },
    ])
    await expect(checkPullRequest(value)).rejects.toThrow(
      'No configured changelog or version-resolver category matches the title or labels of pull request #42.',
    )
    expect(core.setOutput).toHaveBeenCalledWith('labels', '[]')
  })

  it('passes pull requests excluded by labels', async () => {
    const value = dependencies(
      'invalid title',
      [
        { type: 'pre-exclude', when: { label: 'skip' } },
        { title: 'Features', when: { conventional: { type: 'feat' } } },
      ],
      { payload: payload('invalid title', ['skip']) },
    )
    await expect(checkPullRequest(value)).resolves.toBeUndefined()
    expect(core.setOutput).toHaveBeenCalledWith('labels', '["skip"]')
    expect(core.info).toHaveBeenCalledWith(
      'Base configuration: skipping excluded pull request #42.',
    )
  })

  it.each(['push', 'workflow_dispatch'])(
    'rejects non-PR event %s',
    async (eventName) => {
      const value = dependencies('feat: title', [], { eventName })
      await expect(checkPullRequest(value)).rejects.toThrow(
        `Unsupported event '${eventName}'. Expected 'pull_request' or 'pull_request_target'.`,
      )
    },
  )

  it('outputs unique sorted labels with JSON escaping', async () => {
    await checkPullRequest(
      dependencies(
        'feat: title',
        [
          {
            title: 'Features',
            when: {
              conventional: { type: 'feat' },
              labels: ['api/user', 'comma,quote"'],
            },
          },
        ],
        {
          payload: payload('feat: title', [
            'z',
            'api/user',
            'z',
            'comma,quote"',
          ]),
        },
      ),
    )
    expect(core.setOutput).toHaveBeenCalledWith(
      'labels',
      JSON.stringify(['api/user', 'comma,quote"']),
    )
  })

  it('supports pull_request_target', async () => {
    const value = dependencies(
      'fix: target',
      [{ title: 'Fixes', when: { conventional: { type: 'fix' } } }],
      { eventName: 'pull_request_target' },
    )
    await expect(checkPullRequest(value)).resolves.toBeUndefined()
  })
  it.each(['main', 'refs/pull/42/head'])(
    'reports an invalid config at %s and still checks the other snapshot',
    async (invalidRef) => {
      vi.stubEnv('GITHUB_REPOSITORY', 'acme/widgets')
      const value = dependencies('feat: title', [
        { title: 'Features', when: { conventional: { type: 'feat' } } },
      ])
      const validConfig = await value.getConfig('release-drafter.yml')
      value.getConfig = vi.fn<RunnerDependencies['getConfig']>(
        async (_name, _token, ref) => {
          if (ref === invalidRef)
            throw new ConfigError(
              'Invalid config: categories must be an array',
              [
                {
                  scheme: 'github',
                  filepath: '.github/release-drafter.yml',
                  repo: { owner: 'acme', repo: 'widgets' },
                  ref,
                },
              ],
              { line: 3, col: 1 },
            )
          return validConfig
        },
      )
      await expect(checkPullRequest(value)).rejects.toThrow(invalidRef)
      expect(value.getConfig).toHaveBeenCalledTimes(2)
      const annotation = vi.mocked(core.error).mock.calls[0][1]
      expect(annotation?.file).toBe(
        invalidRef === 'main' ? undefined : '.github/release-drafter.yml',
      )
      expect(annotation ?? {}).toMatchObject(
        invalidRef === 'main'
          ? {}
          : {
              file: '.github/release-drafter.yml',
              startLine: 3,
            },
      )
      expect(core.setOutput).not.toHaveBeenCalled()
    },
  )

  it('cannot loosen base rules by editing the proposed configuration', async () => {
    const value = dependencies('fix: title', [])
    value.getConfig = vi.fn<RunnerDependencies['getConfig']>(
      async (_name, _token, ref) =>
        parseConfig({
          categories: [
            {
              title: 'Changes',
              when: {
                conventional: {
                  type: ref === 'main' ? 'feat' : 'fix',
                },
              },
            },
          ],
        }),
    )
    await expect(checkPullRequest(value)).rejects.toThrow(
      'Base configuration (main)',
    )
    expect(core.error).toHaveBeenCalledTimes(1)
    expect(core.info).toHaveBeenCalledWith('PR title: "fix: title"')
    expect(core.info).toHaveBeenCalledWith(
      expect.stringContaining('"types":["feat"]'),
    )
  })

  it('rejects proposed rules that stop the PR matching', async () => {
    const value = dependencies('feat: title', [])
    value.getConfig = vi.fn<RunnerDependencies['getConfig']>(
      async (_name, _token, ref) =>
        parseConfig({
          categories: [
            {
              title: 'Changes',
              when: {
                conventional: {
                  type: ref === 'main' ? 'feat' : 'fix',
                },
              },
            },
          ],
        }),
    )
    await expect(checkPullRequest(value)).rejects.toThrow(
      'Proposed configuration (refs/pull/42/head)',
    )
    expect(core.error).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenCalledWith('labels', '[]')
  })

  it('validates proposed config even when the base config excludes the PR', async () => {
    const value = dependencies('title', [])
    value.getConfig = vi.fn<RunnerDependencies['getConfig']>(
      async (_name, _token, ref) =>
        parseConfig({
          categories:
            ref === 'main'
              ? [{ type: 'pre-exclude', when: { label: 'skip' } }]
              : [{ type: 'changelog', when: { label: 'skip' } }],
        }),
    )
    value.payload = payload('title', ['skip'])
    await expect(checkPullRequest(value)).rejects.toThrow('non-empty')
    expect(core.error).toHaveBeenCalledWith(
      expect.stringContaining('Proposed configuration'),
      expect.any(Object),
    )
  })

  it('retains base labels when proposed conditions select different labels', async () => {
    const value = dependencies('feat: title', [])
    value.payload = payload('feat: title', ['base', 'proposed'])
    value.getConfig = vi.fn<RunnerDependencies['getConfig']>(
      async (_name, _token, ref) =>
        parseConfig({
          categories: [
            {
              title: 'Changes',
              when: { label: ref === 'main' ? 'base' : 'proposed' },
            },
          ],
        }),
    )
    await checkPullRequest(value)
    expect(core.setOutput).toHaveBeenCalledWith('labels', '["base"]')
  })
  it('explains which part of a combined title and label condition failed', async () => {
    const value = dependencies('feat: title', [
      {
        title: 'Features',
        when: { conventional: { type: 'feat' }, label: 'approved' },
      },
    ])
    await expect(checkPullRequest(value)).rejects.toThrow('No configured')
    expect(core.info).toHaveBeenCalledWith(
      'Condition 1: title matches, labels do not match. Path predicates are ignored.',
    )
  })

  it('reports title match and label mismatch when exclude-label blocks a conventional condition', async () => {
    const value = dependencies(
      'feat: bump dep',
      [
        {
          title: 'Features',
          when: {
            conventional: { type: 'feat' },
            'exclude-label': 'dependencies',
          },
        },
      ],
      { payload: payload('feat: bump dep', ['dependencies']) },
    )
    await expect(checkPullRequest(value)).rejects.toThrow('No configured')
    expect(core.info).toHaveBeenCalledWith(
      'Condition 1: title matches, labels do not match. Path predicates are ignored.',
    )
    expect(core.setOutput).toHaveBeenCalledWith('labels', '[]')
  })

  it('logs path-gated exclude-only conditions as ignored during failure diagnostics', async () => {
    const value = dependencies('invalid title', [
      {
        title: 'Docs',
        when: { path: 'docs/**', 'exclude-label': 'dependencies' },
      },
      {
        title: 'Features',
        when: { conventional: { type: 'feat' } },
      },
    ])
    await expect(checkPullRequest(value)).rejects.toThrow('No configured')
    expect(core.info).toHaveBeenCalledWith(
      'Condition 1: ignored (path-gated without positive title or label predicates).',
    )
  })

  it('omits excluded labels from Check PR output even when partially present under exclude-labels-mode all', async () => {
    const value = dependencies(
      'Update thing',
      [
        {
          title: 'Minor',
          when: {
            label: 'minor',
            'exclude-labels': ['dependencies', 'bot'],
            'exclude-labels-mode': 'all',
          },
        },
      ],
      { payload: payload('Update thing', ['minor', 'dependencies']) },
    )
    await expect(checkPullRequest(value)).resolves.toBeUndefined()
    expect(core.setOutput).toHaveBeenCalledWith('labels', '["minor"]')
  })

  it('evaluates exclude-only conditions in Check PR without outputting excluded labels', async () => {
    const passValue = dependencies(
      'Update thing',
      [{ title: 'Regular', when: { 'exclude-label': 'dependencies' } }],
      { payload: payload('Update thing', ['other']) },
    )
    await expect(checkPullRequest(passValue)).resolves.toBeUndefined()
    expect(core.setOutput).toHaveBeenCalledWith('labels', '[]')

    const failValue = dependencies(
      'Bump dep',
      [{ title: 'Regular', when: { 'exclude-label': 'dependencies' } }],
      { payload: payload('Bump dep', ['dependencies']) },
    )
    await expect(checkPullRequest(failValue)).rejects.toThrow('No configured')
  })

  it('matches wildcard and regex label conditions and outputs actual matched PR labels', async () => {
    const value = dependencies(
      'Update widgets',
      [
        {
          title: 'UI',
          when: { labels: ['ui/*', '/^area\\//i'] },
        },
      ],
      {
        payload: payload('Update widgets', [
          'ui/button',
          'Area/Web',
          'unrelated',
        ]),
      },
    )
    await expect(checkPullRequest(value)).resolves.toBeUndefined()
    expect(core.setOutput).toHaveBeenCalledWith(
      'labels',
      JSON.stringify(['Area/Web', 'ui/button']),
    )
  })

  it('logs pattern conditions and failure status when wildcard or regex labels do not match', async () => {
    const value = dependencies(
      'Update widgets',
      [
        {
          title: 'UI',
          when: { labels: ['ui/*', '/^area\\//i'], 'labels-mode': 'all' },
        },
      ],
      {
        payload: payload('Update widgets', ['ui/button']),
      },
    )
    await expect(checkPullRequest(value)).rejects.toThrow('No configured')
    expect(core.info).toHaveBeenCalledWith(
      expect.stringContaining('"labels":["ui/*","/^area\\\\//i"]'),
    )
    expect(core.info).toHaveBeenCalledWith(
      'Condition 1: title matches, labels do not match. Path predicates are ignored.',
    )
  })

  it('fetches base and proposed configs concurrently while preserving base-then-proposed logs and output', async () => {
    const startedRefs: string[] = []
    let releaseBase!: () => void
    let releaseProposed!: () => void
    const baseReady = new Promise<void>((resolve) => {
      releaseBase = resolve
    })
    const proposedReady = new Promise<void>((resolve) => {
      releaseProposed = resolve
    })

    const value = dependencies('feat: concurrent', [], {
      payload: payload('feat: concurrent', ['base', 'proposed']),
      getConfig: vi.fn<RunnerDependencies['getConfig']>(
        async (_name, _token, ref) => {
          startedRefs.push(ref ?? '')
          if (startedRefs.length === 2) {
            // Resolve proposed first, then base, to verify deterministic ordering.
            releaseProposed()
            queueMicrotask(releaseBase)
          }
          if (ref === 'main') {
            await baseReady
            return parseConfig({
              categories: [{ title: 'Base', when: { label: 'base' } }],
            })
          }
          await proposedReady
          return parseConfig({
            categories: [{ title: 'Proposed', when: { label: 'proposed' } }],
          })
        },
      ),
    })

    await expect(checkPullRequest(value)).resolves.toBeUndefined()
    expect(startedRefs).toEqual(['main', 'refs/pull/42/head'])
    expect(core.setOutput).toHaveBeenCalledWith('labels', '["base"]')

    const messages = vi.mocked(core.info).mock.calls.map(([message]) => message)
    const baseLoadIndex = messages.indexOf(
      'Base configuration: loading release-drafter.yml (repository ref: main).',
    )
    const proposedLoadIndex = messages.indexOf(
      'Proposed configuration: loading release-drafter.yml (repository ref: refs/pull/42/head).',
    )
    const baseMatchIndex = messages.indexOf(
      'Base configuration: pull request #42 matches the configuration.',
    )
    const proposedMatchIndex = messages.indexOf(
      'Proposed configuration: pull request #42 matches the configuration.',
    )
    expect(baseLoadIndex).toBeGreaterThanOrEqual(0)
    expect(proposedLoadIndex).toBeGreaterThan(baseLoadIndex)
    expect(baseMatchIndex).toBeGreaterThan(proposedLoadIndex)
    expect(proposedMatchIndex).toBeGreaterThan(baseMatchIndex)
  })

  it('reports failures in base-then-proposed order even when proposed rejects before base', async () => {
    const startedRefs: string[] = []
    let releaseBase!: () => void
    let releaseProposed!: () => void
    const baseReady = new Promise<void>((resolve) => {
      releaseBase = resolve
    })
    const proposedReady = new Promise<void>((resolve) => {
      releaseProposed = resolve
    })

    const value = dependencies('feat: concurrent failure', [], {
      getConfig: vi.fn<RunnerDependencies['getConfig']>(
        async (_name, _token, ref) => {
          startedRefs.push(ref ?? '')
          if (startedRefs.length === 2) {
            releaseProposed()
            queueMicrotask(releaseBase)
          }
          if (ref === 'main') {
            await baseReady
            throw new Error('base config broken')
          }
          await proposedReady
          throw new Error('proposed config broken')
        },
      ),
    })

    await expect(checkPullRequest(value)).rejects.toThrow(
      'Base configuration (main): base config broken\nProposed configuration (refs/pull/42/head): proposed config broken',
    )
    expect(startedRefs).toEqual(['main', 'refs/pull/42/head'])
    expect(
      vi.mocked(core.error).mock.calls.map(([message]) => message),
    ).toEqual([
      'Base configuration (main): base config broken',
      'Proposed configuration (refs/pull/42/head): proposed config broken',
    ])
    expect(core.setOutput).not.toHaveBeenCalled()
  })

  it('logs base match before proposed error when proposed rejects first', async () => {
    const startedRefs: string[] = []
    let releaseBase!: () => void
    let releaseProposed!: () => void
    const baseReady = new Promise<void>((resolve) => {
      releaseBase = resolve
    })
    const proposedReady = new Promise<void>((resolve) => {
      releaseProposed = resolve
    })

    const value = dependencies('feat: title', [], {
      getConfig: vi.fn<RunnerDependencies['getConfig']>(
        async (_name, _token, ref) => {
          startedRefs.push(ref ?? '')
          if (startedRefs.length === 2) {
            releaseProposed()
            queueMicrotask(releaseBase)
          }
          if (ref === 'main') {
            await baseReady
            return parseConfig({
              categories: [
                {
                  title: 'Features',
                  when: { conventional: { type: 'feat' } },
                },
              ],
            })
          }
          await proposedReady
          throw new Error('proposed failed fast')
        },
      ),
    })

    await expect(checkPullRequest(value)).rejects.toThrow(
      'Proposed configuration (refs/pull/42/head): proposed failed fast',
    )
    expect(core.info).toHaveBeenCalledWith(
      'Base configuration: pull request #42 matches the configuration.',
    )
    expect(core.error).toHaveBeenCalledTimes(1)
    expect(vi.mocked(core.info).mock.invocationCallOrder.at(-1)).toBeLessThan(
      vi.mocked(core.error).mock.invocationCallOrder[0],
    )
    expect(core.setOutput).not.toHaveBeenCalled()
  })

  it('logs change-type mismatches accurately without misreporting path-only or label mismatches', async () => {
    const value = dependencies(
      'fix bug',
      [
        { title: 'Closed Issues', when: { 'change-type': 'issue' } },
        {
          title: 'Bug Issues',
          when: { 'change-type': 'issue', label: 'bug' },
        },
      ],
      { payload: payload('fix bug', ['bug']) },
    )

    await expect(checkPullRequest(value)).rejects.toThrow(
      'No configured changelog or version-resolver category matches the title or labels of pull request #42.',
    )

    const infos = vi.mocked(core.info).mock.calls.map(([message]) => message)
    expect(infos).toContain(
      'Condition 1: change-type does not match pull requests.',
    )
    expect(infos).toContain(
      'Condition 1: change-type does not match, title matches, labels match. Path predicates are ignored.',
    )
    expect(infos).not.toContain('Condition 1: ignored (path-only).')
  })

  it('logs change-type-only changelog conditions as ignored rather than matching pull requests', async () => {
    const value = dependencies(
      'Regular PR',
      [{ title: 'Pull Requests', when: { 'change-type': 'pull-request' } }],
      { payload: payload('Regular PR', []) },
    )

    await expect(checkPullRequest(value)).rejects.toThrow('No configured')

    const infos = vi.mocked(core.info).mock.calls.map(([message]) => message)
    expect(infos).toContain(
      'Condition 1: ignored (change-type-only without title or label predicates).',
    )
    expect(infos).not.toContain(
      'Condition 1: change-type matches pull requests.',
    )
  })

  it('logs diagnostic details for fallback, path-only, path-gated exclude, and matching change-type conditions', async () => {
    const value = dependencies(
      'chore: docs',
      [
        { title: 'Fallback', when: [] },
        { title: 'Docs', when: { paths: ['docs/**'] } },
        {
          title: 'Path Gated',
          when: { paths: ['src/**'], 'exclude-label': 'skip' },
        },
        {
          title: 'PR Features',
          when: { 'change-type': 'pull-request', label: 'feature' },
        },
        {
          type: 'pre-include',
          when: { 'change-type': 'pull-request' },
        },
      ],
      { payload: payload('chore: docs', []) },
    )

    await expect(checkPullRequest(value)).rejects.toThrow('No configured')

    const infos = vi.mocked(core.info).mock.calls.map(([message]) => message)
    expect(infos).toContain(
      'Fallback category: cannot satisfy Check PR on its own.',
    )
    expect(infos).toContain('Condition 1: ignored (path-only).')
    expect(infos).toContain(
      'Condition 1: ignored (path-gated without positive title or label predicates).',
    )
    expect(infos).toContain(
      'Condition 1: change-type matches, title matches, labels do not match. Path predicates are ignored.',
    )
    expect(infos).toContain('Condition 1: change-type matches pull requests.')
  })
})
