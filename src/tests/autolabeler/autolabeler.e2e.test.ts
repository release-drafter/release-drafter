import nock from 'nock'
import { describe, expect, it, vi } from 'vite-plus/test'
import { context } from '#gh-actions/common/context.ts'
import { runAutolabeler } from '#tests/helpers/index.ts'
import {
  mockContext,
  mockInput,
  mocks,
  nockGetPrFiles,
} from '#tests/mocks/index.ts'
import { nockPostPrLabels } from '#tests/mocks/pull_requests.ts'

const labelsPath = '/repos/release-drafter/release-drafter/issues/1475/labels'
const nockCurrentLabels = (labels: string[]) =>
  nock('https://api.github.com')
    .get(labelsPath)
    .query({ per_page: 100 })
    .reply(
      200,
      labels.map((name) => ({ name })),
    )
const nockRemoveLabel = (name: string) =>
  nock('https://api.github.com')
    .delete(`${labelsPath}/${encodeURIComponent(name)}`)
    .reply(200, [])

describe('autolabeler e2e', () => {
  it('labels a pull request from matched files and sets number and labels outputs', async () => {
    await mockContext('pull_request-synchronize')
    mocks.config.mockReturnValue('config-autolabeler')

    const getScope = nockGetPrFiles({ filenames: ['README.md'] })
    const postScope = nockPostPrLabels({})

    await runAutolabeler()

    expect(mocks.postPrLabelsBody).toHaveBeenCalledExactlyOnceWith({
      labels: ['chore'],
    })
    expect(getScope.isDone()).toBe(true)
    expect(postScope.isDone()).toBe(true)
    expect(mocks.core.setFailed).not.toHaveBeenCalled()
    expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '1475')
    expect(mocks.core.setOutput).toHaveBeenCalledWith('labels', 'chore')
  })

  it('reports fallback labels in dry runs without fetching files or writing labels', async () => {
    await mockContext('pull_request-synchronize')
    await mockInput('dry-run', 'true')
    mocks.config.mockReturnValue('config-autolabeler-fallback-only')
    const getScope = nockGetPrFiles({ filenames: [] })

    await runAutolabeler()

    expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
    expect(mocks.core.info).toHaveBeenCalledWith(
      '[dry-run] Would add labels [needs-triage, uncategorized] to PR #1475',
    )
    expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '1475')
    expect(mocks.core.setOutput).toHaveBeenCalledWith(
      'labels',
      'needs-triage,uncategorized',
    )
    expect(mocks.core.setFailed).not.toHaveBeenCalled()
    expect(getScope.isDone()).toBe(false)
  })

  it('sets the pull request number and performs no write when no rule matches', async () => {
    await mockContext('pull_request-synchronize')
    mocks.config.mockReturnValue('config-autolabeler-no-match')
    const getScope = nockGetPrFiles({ filenames: ['src/index.ts'] })

    await runAutolabeler()

    expect(mocks.core.setFailed).not.toHaveBeenCalled()
    expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
    expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '1475')
    expect(mocks.core.setOutput).not.toHaveBeenCalledWith(
      'labels',
      expect.anything(),
    )
    expect(getScope.isDone()).toBe(true)
  })

  describe('sync-labels', () => {
    it('preserves stale labels without fetching labels or files when syncing is disabled and no file rules exist', async () => {
      await mockContext('pull_request-synchronize')
      const pullRequest = context.payload.pull_request
      if (!pullRequest) throw new Error('Missing pull request in fixture')
      pullRequest.labels = [{ name: 'patch' }]
      mocks.config.mockReturnValue('config-autolabeler-sync-disabled')
      const filesScope = nockGetPrFiles({ filenames: [] })

      await runAutolabeler()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
      expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '1475')
      expect(filesScope.isDone()).toBe(false)
    })

    it('syncs selected labels case-insensitively against live API labels while preserving unrelated labels', async () => {
      await mockContext('pull_request-synchronize')
      const pullRequest = context.payload.pull_request
      if (!pullRequest) throw new Error('Missing pull request in fixture')
      pullRequest.title = 'feat: new feature'
      // The live API, rather than this stale webhook snapshot, determines removals.
      pullRequest.labels = [{ name: 'snapshot-only' }]
      mocks.config.mockReturnValue('config-autolabeler-sync-labels')
      const current = [
        'PATCH',
        'needs-triage',
        'uncategorized',
        'later',
        'unused',
        'MINOR',
        'Shared',
        'external',
        'broken',
      ]
      const removed = [
        'PATCH',
        'needs-triage',
        'uncategorized',
        'later',
        'unused',
      ]
      const labelsScope = nockCurrentLabels(current)
      const postScope = nockPostPrLabels({})
      const removeScopes = removed.map(nockRemoveLabel)

      await runAutolabeler()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.postPrLabelsBody).toHaveBeenCalledExactlyOnceWith({
        labels: ['shared', 'minor', 'enhancement'],
      })
      expect(mocks.core.setOutput).toHaveBeenCalledWith(
        'labels',
        'shared,minor,enhancement',
      )
      expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '1475')
      expect(
        [labelsScope, postScope, ...removeScopes].every((scope) =>
          scope.isDone(),
        ),
      ).toBe(true)
    })

    it('fetches changed files and current labels concurrently and removes stale labels in order', async () => {
      await mockContext('pull_request-synchronize')
      mocks.config.mockReturnValue('config-autolabeler-sync-files')

      let markFilesStarted!: () => void
      let markLabelsStarted!: () => void
      const bothFetchesStarted = Promise.all([
        new Promise<void>((resolve) => {
          markFilesStarted = resolve
        }),
        new Promise<void>((resolve) => {
          markLabelsStarted = resolve
        }),
      ])

      const filesScope = nock('https://api.github.com')
        .post(
          '/graphql',
          (body) =>
            body?.query?.includes('query findPullRequestChangedFiles') &&
            body.variables.owner === 'release-drafter' &&
            body.variables.name === 'release-drafter' &&
            body.variables.number === 1475,
        )
        .reply(async () => {
          markFilesStarted()
          await bothFetchesStarted
          return [
            200,
            {
              data: {
                repository: {
                  pullRequest: {
                    files: {
                      pageInfo: { hasNextPage: false, endCursor: null },
                      nodes: [{ path: 'README.md' }],
                    },
                  },
                },
              },
            },
          ]
        })

      const labelsScope = nock('https://api.github.com')
        .get(labelsPath)
        .query({ per_page: 100 })
        .reply(async () => {
          markLabelsStarted()
          await bothFetchesStarted
          return [
            200,
            [{ name: 'patch' }, { name: 'chore' }, { name: 'external' }],
          ]
        })

      const postScope = nockPostPrLabels({})
      const removePatchScope = nockRemoveLabel('patch')
      const removeChoreScope = nockRemoveLabel('chore')

      await runAutolabeler()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.postPrLabelsBody).toHaveBeenCalledExactlyOnceWith({
        labels: ['documentation'],
      })
      expect(
        [
          filesScope,
          labelsScope,
          postScope,
          removePatchScope,
          removeChoreScope,
        ].every((scope) => scope.isDone()),
      ).toBe(true)

      const infoMessages = mocks.core.info.mock.calls.map(([msg]) => msg)
      const matchIndex = infoMessages.indexOf(
        "Found label for files: 'documentation'",
      )
      const patchRemovedIndex = infoMessages.indexOf(
        "Removed label 'patch' from PR #1475",
      )
      const choreRemovedIndex = infoMessages.indexOf(
        "Removed label 'chore' from PR #1475",
      )
      expect(matchIndex).toBeGreaterThanOrEqual(0)
      expect(patchRemovedIndex).toBeGreaterThan(matchIndex)
      expect(choreRemovedIndex).toBeGreaterThan(patchRemovedIndex)
    })

    it('paginates current labels and removes stale managed labels when no rule matches', async () => {
      await mockContext('pull_request-synchronize')
      mocks.config.mockReturnValue('config-autolabeler-sync-no-match')
      const labelsScope = nock('https://api.github.com')
        .get(labelsPath)
        .query({ per_page: 100 })
        .reply(
          200,
          Array.from({ length: 100 }, (_, i) => ({ name: `external-${i}` })),
          {
            link: `<https://api.github.com${labelsPath}?per_page=100&page=2>; rel="next"`,
          },
        )
        .get(labelsPath)
        .query({ per_page: 100, page: 2 })
        .reply(200, [{ name: 'patch' }])
      const removeScope = nockRemoveLabel('patch')

      await runAutolabeler()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
      expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '1475')
      expect(mocks.core.setOutput).not.toHaveBeenCalledWith(
        'labels',
        expect.anything(),
      )
      expect([labelsScope, removeScope].every((scope) => scope.isDone())).toBe(
        true,
      )
    })

    it('reports removals without writing in dry runs for both matched and unmatched configs', async () => {
      for (const { config, selected } of [
        {
          config: 'config-autolabeler-sync-labels' as const,
          selected: 'needs-triage,uncategorized',
        },
        {
          config: 'config-autolabeler-sync-no-match' as const,
          selected: undefined,
        },
      ]) {
        vi.clearAllMocks()
        await mockContext('pull_request-synchronize')
        await mockInput('dry-run', 'true')
        mocks.config.mockReturnValue(config)
        const labelsScope = nockCurrentLabels(['patch', 'external'])

        await runAutolabeler()

        expect(mocks.core.setFailed).not.toHaveBeenCalled()
        expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
        expect(mocks.core.info).toHaveBeenCalledWith(
          "[dry-run] Would remove label 'patch' from PR #1475",
        )
        expect(
          mocks.core.setOutput.mock.calls.filter(([key]) => key === 'labels'),
        ).toEqual(selected ? [['labels', selected]] : [])
        const additions = mocks.core.info.mock.calls
          .map(([message]) => message)
          .filter((message) => message.startsWith('[dry-run] Would add labels'))
        expect(additions).toEqual(
          selected
            ? [
                '[dry-run] Would add labels [needs-triage, uncategorized] to PR #1475',
              ]
            : [],
        )
        expect(labelsScope.isDone()).toBe(true)
      }
    })

    it('reports read, add, and remove API failures without partial side effects', async () => {
      // Cannot read current labels
      await mockContext('pull_request-synchronize')
      mocks.config.mockReturnValue('config-autolabeler-sync-labels')
      const readFailScope = nock('https://api.github.com')
        .get(labelsPath)
        .query({ per_page: 100 })
        .reply(403, { message: 'Cannot read labels' })

      await runAutolabeler()

      expect(mocks.core.setFailed).toHaveBeenCalledWith('Cannot read labels')
      expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
      expect(mocks.core.setOutput).not.toHaveBeenCalled()
      expect(readFailScope.isDone()).toBe(true)

      // Cannot add selected labels -> does not remove existing labels
      vi.clearAllMocks()
      await mockContext('pull_request-synchronize')
      mocks.config.mockReturnValue('config-autolabeler-sync-labels')
      const addLabelsScope = nockCurrentLabels(['patch'])
      const addFailScope = nock('https://api.github.com')
        .post(labelsPath, { labels: ['needs-triage', 'uncategorized'] })
        .reply(403, { message: 'Cannot add labels' })

      await runAutolabeler()

      expect(mocks.core.setFailed).toHaveBeenCalledWith('Cannot add labels')
      expect(mocks.core.setOutput).not.toHaveBeenCalled()
      expect(
        [addLabelsScope, addFailScope].every((scope) => scope.isDone()),
      ).toBe(true)

      // Cannot remove stale label
      vi.clearAllMocks()
      await mockContext('pull_request-synchronize')
      mocks.config.mockReturnValue('config-autolabeler-sync-no-match')
      const removeLabelsScope = nockCurrentLabels(['patch'])
      const removeFailScope = nock('https://api.github.com')
        .delete(`${labelsPath}/patch`)
        .reply(403, { message: 'Cannot remove label' })

      await runAutolabeler()

      expect(mocks.core.setFailed).toHaveBeenCalledWith('Cannot remove label')
      expect(mocks.core.setOutput).not.toHaveBeenCalled()
      expect(
        [removeLabelsScope, removeFailScope].every((scope) => scope.isDone()),
      ).toBe(true)
    })
  })

  it('rejects unsupported events (including blank pr-number) without loading config', async () => {
    await mockContext('push')
    mocks.config.mockReturnValue('config-autolabeler')

    await runAutolabeler()

    expect(mocks.core.info).toHaveBeenCalledWith(
      'Running for event "push.[undefined]"',
    )
    expect(mocks.core.setFailed).toHaveBeenCalledWith(
      "Event type is wrong. Expected 'pull_request' or 'pull_request_target', received 'push'",
    )
    expect(mocks.config).not.toHaveBeenCalled()
    expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
    expect(mocks.core.setOutput).not.toHaveBeenCalled()

    vi.clearAllMocks()
    vi.stubEnv('GITHUB_EVENT_NAME', 'workflow_run')
    vi.stubEnv('GITHUB_REPOSITORY', 'release-drafter/release-drafter')
    vi.stubEnv('GITHUB_REF', 'refs/heads/main')
    vi.stubEnv('GITHUB_EVENT_PATH', '')
    vi.stubEnv('INPUT_PR-NUMBER', '   ')
    context.hydrate(process.env)

    await runAutolabeler()

    expect(mocks.core.setFailed).toHaveBeenCalledWith(
      "Event type is wrong. Expected 'pull_request' or 'pull_request_target', received 'workflow_run'",
    )
    expect(mocks.config).not.toHaveBeenCalled()
  })

  describe('pr-number', () => {
    const setEventContext = (eventName: string, ref = 'refs/heads/main') => {
      vi.stubEnv('GITHUB_EVENT_NAME', eventName)
      vi.stubEnv('GITHUB_REPOSITORY', 'release-drafter/release-drafter')
      vi.stubEnv('GITHUB_REF', ref)
      vi.stubEnv('GITHUB_EVENT_PATH', '')
      context.hydrate(process.env)
    }

    it('labels a pull request on workflow_run using fetched metadata, files, and label sync', async () => {
      setEventContext('workflow_run')
      await mockInput('pr-number', '42')
      mocks.config.mockReturnValue('config-autolabeler-sync-files')

      const prScope = nock('https://api.github.com')
        .get('/repos/release-drafter/release-drafter/pulls/42')
        .reply(200, {
          number: 42,
          head: { ref: 'feature/docs' },
          title: 'docs: add workflow_run example',
          body: null,
        })
      const filesScope = nockGetPrFiles({
        pr: { owner: 'release-drafter', repo: 'release-drafter', number: 42 },
        filenames: ['README.md'],
      })
      const labelsScope = nock('https://api.github.com')
        .get('/repos/release-drafter/release-drafter/issues/42/labels')
        .query({ per_page: 100 })
        .reply(200, [{ name: 'patch' }, { name: 'external' }])
      const postScope = nockPostPrLabels({
        pr: { owner: 'release-drafter', repo: 'release-drafter', number: 42 },
      })
      const removeScope = nock('https://api.github.com')
        .delete('/repos/release-drafter/release-drafter/issues/42/labels/patch')
        .reply(200, [])

      await runAutolabeler()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.postPrLabelsBody).toHaveBeenCalledExactlyOnceWith({
        labels: ['documentation'],
      })
      expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '42')
      expect(mocks.core.setOutput).toHaveBeenCalledWith(
        'labels',
        'documentation',
      )
      expect(
        [prScope, filesScope, labelsScope, postScope, removeScope].every(
          (scope) => scope.isDone(),
        ),
      ).toBe(true)
    })

    it('fails cleanly when the specified pull request is not found (404)', async () => {
      setEventContext('workflow_run')
      await mockInput('pr-number', '99999')
      mocks.config.mockReturnValue('config-autolabeler')

      const prScope = nock('https://api.github.com')
        .get('/repos/release-drafter/release-drafter/pulls/99999')
        .reply(404, { message: 'Not Found' })

      await runAutolabeler()

      expect(mocks.core.setFailed).toHaveBeenCalledWith('Not Found')
      expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
      expect(mocks.core.setOutput).not.toHaveBeenCalled()
      expect(prScope.isDone()).toBe(true)
    })
  })
})
