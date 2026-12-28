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

describe('autolabeler e2e', async () => {
  it('should label the PRs', async () => {
    await mockContext('pull_request-synchronize')
    mocks.config.mockReturnValue('config-autolabeler')

    const getScope = nockGetPrFiles({ files: 'files' })
    const postScope = nockPostPrLabels({})

    await runAutolabeler()

    expect(mocks.postPrLabelsBody.mock.lastCall).toMatchInlineSnapshot(`
      [
        {
          "labels": [
            "chore",
          ],
        },
      ]
    `)
    expect(getScope.isDone()).toBe(true) // should call the mocked endpoints
    expect(postScope.isDone()).toBe(true) // should call the mocked endpoints
    expect(mocks.core.setFailed).not.toHaveBeenCalled()
    expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '1475')
    expect(mocks.core.setOutput).toHaveBeenCalledWith('labels', 'chore')
  })

  describe('dry-run', () => {
    it('does not add labels and logs what it would have done', async () => {
      await mockContext('pull_request-synchronize')
      await mockInput('dry-run', 'true')
      mocks.config.mockReturnValue('config-autolabeler')

      const getScope = nockGetPrFiles({ files: 'files' })
      const postScope = nockPostPrLabels({})

      await runAutolabeler()

      expect(postScope.isDone()).toBe(false)
      expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()

      // Dry-run message should have been logged
      const infoMessages = mocks.core.info.mock.calls.flat()
      expect(infoMessages.some((msg) => msg.includes('[dry-run]'))).toBe(true)

      expect(getScope.isDone()).toBe(true) // GET PR files was still called
      expect(mocks.core.setFailed).not.toHaveBeenCalled()
    })
  })

  it('submits deduplicated labels, diagnostics and outputs after stopping', async () => {
    await mockContext('pull_request-synchronize')
    mocks.config.mockReturnValue('config-autolabeler-rule-options')
    const getScope = nockGetPrFiles({ filenames: ['README.md'] })
    const postScope = nockPostPrLabels({})

    await runAutolabeler()

    expect(mocks.postPrLabelsBody).toHaveBeenCalledExactlyOnceWith({
      labels: ['prior', 'documentation', 'chore'],
    })
    expect(
      mocks.core.info.mock.calls
        .flat()
        .filter((message) => message.startsWith('Found label')),
    ).toEqual([
      "Found label for files: 'prior'",
      "Found label for files: 'documentation'",
      "Found label for files: 'chore'",
      "Found label for files: 'documentation'",
      "Found label for files: 'prior'",
    ])
    expect(mocks.core.setOutput).toHaveBeenCalledWith(
      'labels',
      'prior,documentation,chore',
    )
    expect(mocks.core.setFailed).not.toHaveBeenCalled()
    expect(getScope.isDone()).toBe(true)
    expect(postScope.isDone()).toBe(true)
  })

  it.each([
    { config: 'config-autolabeler-rule-options', expectsFiles: true },
    { config: 'config-autolabeler-fallback-only', expectsFiles: false },
  ] as const)(
    'adds and reports the fallback with $config',
    async ({ config, expectsFiles }) => {
      await mockContext('pull_request-synchronize')
      mocks.config.mockReturnValue(config)
      const getScope = nockGetPrFiles({ filenames: ['src/index.ts'] })
      const postScope = nockPostPrLabels({})

      await runAutolabeler()

      expect(mocks.postPrLabelsBody).toHaveBeenCalledExactlyOnceWith({
        labels: ['needs-triage', 'uncategorized'],
      })
      expect(mocks.core.info).toHaveBeenCalledWith(
        "Found label for fallback: 'needs-triage'",
      )
      expect(mocks.core.info).toHaveBeenCalledWith(
        "Found label for fallback: 'uncategorized'",
      )
      expect(mocks.core.setOutput).toHaveBeenCalledWith(
        'labels',
        'needs-triage,uncategorized',
      )
      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(getScope.isDone()).toBe(expectsFiles)
      expect(postScope.isDone()).toBe(true)
    },
  )

  it('reports the fallback in dry runs without submitting labels or fetching files', async () => {
    await mockContext('pull_request-synchronize')
    await mockInput('dry-run', 'true')
    mocks.config.mockReturnValue('config-autolabeler-fallback-only')
    const getScope = nockGetPrFiles({ filenames: [] })

    await runAutolabeler()

    expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
    expect(mocks.core.info).toHaveBeenCalledWith(
      '[dry-run] Would add labels [needs-triage, uncategorized] to PR #1475',
    )
    expect(mocks.core.setOutput).toHaveBeenCalledWith(
      'labels',
      'needs-triage,uncategorized',
    )
    expect(mocks.core.setFailed).not.toHaveBeenCalled()
    expect(getScope.isDone()).toBe(false)
  })

  it('rejects empty label lists before fetching files or submitting labels', async () => {
    await mockContext('pull_request-synchronize')
    mocks.config.mockReturnValue('config-autolabeler-invalid-labels')

    await runAutolabeler()

    expect(mocks.core.setFailed).toHaveBeenCalledOnce()
    expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
    expect(mocks.core.setOutput).not.toHaveBeenCalled()
  })

  it.each([
    { config: 'config-autolabeler-no-match', expectsFiles: true },
    { config: 'config-autolabeler-empty', expectsFiles: false },
  ] as const)(
    'sets the pull request number and performs no write without matches or fallback: $config',
    async ({ config, expectsFiles }) => {
      await mockContext('pull_request-synchronize')
      mocks.config.mockReturnValue(config)
      const getScope = nockGetPrFiles({ filenames: ['src/index.ts'] })

      await runAutolabeler()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
      expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '1475')
      expect(mocks.core.setOutput).not.toHaveBeenCalledWith(
        'labels',
        expect.anything(),
      )
      expect(getScope.isDone()).toBe(expectsFiles)
    },
  )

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

    it.each([
      {
        title: 'feat: new feature',
        current: [
          'PATCH',
          'needs-triage',
          'uncategorized',
          'later',
          'unused',
          'MINOR',
          'Shared',
          'external',
          'broken',
        ],
        selected: ['shared', 'minor', 'enhancement'],
        removed: ['PATCH', 'needs-triage', 'uncategorized', 'later', 'unused'],
      },
      {
        title: 'fix: regression',
        current: ['minor', 'enhancement', 'shared', 'external'],
        selected: ['shared', 'patch'],
        removed: ['minor', 'enhancement'],
      },
      {
        title: 'chore: cleanup',
        current: [
          'patch',
          'minor',
          'shared',
          'enhancement',
          'later',
          'external',
        ],
        selected: ['needs-triage', 'uncategorized'],
        removed: ['patch', 'minor', 'shared', 'enhancement', 'later'],
      },
      {
        title: 'feat: no existing labels',
        current: [],
        selected: ['shared', 'minor', 'enhancement'],
        removed: [],
      },
    ])(
      'syncs selected labels for "$title" and preserves unrelated labels',
      async ({ title, current, selected, removed }) => {
        await mockContext('pull_request-synchronize')
        const pullRequest = context.payload.pull_request
        if (!pullRequest) throw new Error('Missing pull request in fixture')
        pullRequest.title = title
        // The live API, rather than this stale webhook snapshot, determines removals.
        pullRequest.labels = [{ name: 'snapshot-only' }]
        mocks.config.mockReturnValue('config-autolabeler-sync-labels')
        const labelsScope = nockCurrentLabels(current)
        const postScope = nockPostPrLabels({})
        const removeScopes = removed.map(nockRemoveLabel)

        await runAutolabeler()

        expect(mocks.core.setFailed).not.toHaveBeenCalled()
        expect(mocks.postPrLabelsBody).toHaveBeenCalledExactlyOnceWith({
          labels: selected,
        })
        expect(mocks.core.setOutput).toHaveBeenCalledWith(
          'labels',
          selected.join(','),
        )
        expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '1475')
        expect(
          [labelsScope, postScope, ...removeScopes].every((scope) =>
            scope.isDone(),
          ),
        ).toBe(true)
      },
    )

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

    it.each([
      { current: ['patch', 'minor'], removed: ['patch', 'minor'] },
      { current: ['external'], removed: [] },
    ])(
      'syncs a run with no matches: $current',
      async ({ current, removed }) => {
        await mockContext('pull_request-synchronize')
        mocks.config.mockReturnValue('config-autolabeler-sync-no-match')
        const labelsScope = nockCurrentLabels(current)
        const removeScopes = removed.map(nockRemoveLabel)

        await runAutolabeler()

        expect(mocks.core.setFailed).not.toHaveBeenCalled()
        expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
        expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '1475')
        expect(mocks.core.setOutput).not.toHaveBeenCalledWith(
          'labels',
          expect.anything(),
        )
        expect(
          [labelsScope, ...removeScopes].every((scope) => scope.isDone()),
        ).toBe(true)
      },
    )

    it('preserves all existing labels when the rule list is empty', async () => {
      await mockContext('pull_request-synchronize')
      mocks.config.mockReturnValue('config-autolabeler-sync-empty')
      const labelsScope = nockCurrentLabels(['patch', 'external'])

      await runAutolabeler()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
      expect(labelsScope.isDone()).toBe(true)
    })

    it('reads every page of current labels before removing stale managed labels', async () => {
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
      expect([labelsScope, removeScope].every((scope) => scope.isDone())).toBe(
        true,
      )
    })

    it.each([
      {
        config: 'config-autolabeler-sync-labels',
        selected: 'needs-triage,uncategorized',
      },
      { config: 'config-autolabeler-sync-no-match', selected: undefined },
    ] as const)(
      'reports removals without writing in dry runs: $config',
      async ({ config, selected }) => {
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
      },
    )

    it('fails without writing if current labels cannot be read', async () => {
      await mockContext('pull_request-synchronize')
      mocks.config.mockReturnValue('config-autolabeler-sync-labels')
      const labelsScope = nock('https://api.github.com')
        .get(labelsPath)
        .query({ per_page: 100 })
        .reply(403, { message: 'Cannot read labels' })

      await runAutolabeler()

      expect(mocks.core.setFailed).toHaveBeenCalledWith('Cannot read labels')
      expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
      expect(mocks.core.setOutput).not.toHaveBeenCalled()
      expect(labelsScope.isDone()).toBe(true)
    })

    it('does not remove existing labels if adding selected labels fails', async () => {
      await mockContext('pull_request-synchronize')
      mocks.config.mockReturnValue('config-autolabeler-sync-labels')
      const labelsScope = nockCurrentLabels(['patch'])
      const postScope = nock('https://api.github.com')
        .post(labelsPath, { labels: ['needs-triage', 'uncategorized'] })
        .reply(403, { message: 'Cannot add labels' })

      await runAutolabeler()

      expect(mocks.core.setFailed).toHaveBeenCalledWith('Cannot add labels')
      expect(mocks.core.setOutput).not.toHaveBeenCalled()
      expect([labelsScope, postScope].every((scope) => scope.isDone())).toBe(
        true,
      )
    })

    it('reports a failed removal', async () => {
      await mockContext('pull_request-synchronize')
      mocks.config.mockReturnValue('config-autolabeler-sync-no-match')
      const labelsScope = nockCurrentLabels(['patch'])
      const removeScope = nock('https://api.github.com')
        .delete(`${labelsPath}/patch`)
        .reply(403, { message: 'Cannot remove label' })

      await runAutolabeler()

      expect(mocks.core.setFailed).toHaveBeenCalledWith('Cannot remove label')
      expect(mocks.core.setOutput).not.toHaveBeenCalled()
      expect([labelsScope, removeScope].every((scope) => scope.isDone())).toBe(
        true,
      )
    })
  })

  it('fails without loading config or reading pull request files for unsupported events', async () => {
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
  })

  describe('pr-number', () => {
    const nockGetPullRequest = (
      number: number,
      pullRequest: {
        head: { ref: string }
        title: string
        body: string | null
      },
    ) =>
      nock('https://api.github.com')
        .get(`/repos/release-drafter/release-drafter/pulls/${number}`)
        .reply(200, { number, ...pullRequest })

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

      const prScope = nockGetPullRequest(42, {
        head: { ref: 'feature/docs' },
        title: 'docs: add workflow_run example',
        body: 'Updates README',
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

    it('labels a pull request on workflow_dispatch matching branch, title, and null body', async () => {
      setEventContext('workflow_dispatch', 'refs/heads/release')
      await mockInput('pr-number', '99')
      mocks.config.mockReturnValue('config-autolabeler')

      const prScope = nockGetPullRequest(99, {
        head: { ref: 'fix/null-body' },
        title: 'Handle null body',
        body: null,
      })
      const filesScope = nockGetPrFiles({
        pr: { owner: 'release-drafter', repo: 'release-drafter', number: 99 },
        filenames: ['src/index.ts'],
      })
      const postScope = nockPostPrLabels({
        pr: { owner: 'release-drafter', repo: 'release-drafter', number: 99 },
      })

      await runAutolabeler()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.postPrLabelsBody).toHaveBeenCalledExactlyOnceWith({
        labels: ['bug'],
      })
      expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '99')
      expect(mocks.core.setOutput).toHaveBeenCalledWith('labels', 'bug')
      expect(
        [prScope, filesScope, postScope].every((scope) => scope.isDone()),
      ).toBe(true)
    })

    it('takes precedence over the event payload on pull_request events', async () => {
      await mockContext('pull_request-synchronize')
      await mockInput('pr-number', '2000')
      mocks.config.mockReturnValue('config-autolabeler')

      const prScope = nockGetPullRequest(2000, {
        head: { ref: 'feature/explicit-pr' },
        title: 'Add explicit PR support',
        body: 'Tracks JIRA-1234',
      })
      const filesScope = nockGetPrFiles({
        pr: { owner: 'release-drafter', repo: 'release-drafter', number: 2000 },
        filenames: ['src/index.ts'],
      })
      const postScope = nockPostPrLabels({
        pr: { owner: 'release-drafter', repo: 'release-drafter', number: 2000 },
      })

      await runAutolabeler()

      expect(mocks.core.setFailed).not.toHaveBeenCalled()
      expect(mocks.postPrLabelsBody).toHaveBeenCalledExactlyOnceWith({
        labels: ['enhancement'],
      })
      expect(mocks.core.setOutput).toHaveBeenCalledWith('number', '2000')
      expect(mocks.core.setOutput).toHaveBeenCalledWith('labels', 'enhancement')
      expect(
        [prScope, filesScope, postScope].every((scope) => scope.isDone()),
      ).toBe(true)
    })

    it.each(['0', '-5', '1.5', 'abc', '01', '+42'])(
      'fails cleanly for invalid pr-number input %j without loading config',
      async (invalidPrNumber) => {
        setEventContext('workflow_run')
        await mockInput('pr-number', invalidPrNumber)
        mocks.config.mockReturnValue('config-autolabeler')

        await runAutolabeler()

        expect(mocks.core.setFailed).toHaveBeenCalledOnce()
        expect(mocks.config).not.toHaveBeenCalled()
        expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
        expect(mocks.core.setOutput).not.toHaveBeenCalled()
      },
    )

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

    it('treats empty pr-number as omitted and rejects unsupported events', async () => {
      setEventContext('workflow_run')
      vi.stubEnv('INPUT_PR-NUMBER', '   ')
      mocks.config.mockReturnValue('config-autolabeler')

      await runAutolabeler()

      expect(mocks.core.setFailed).toHaveBeenCalledWith(
        "Event type is wrong. Expected 'pull_request' or 'pull_request_target', received 'workflow_run'",
      )
      expect(mocks.config).not.toHaveBeenCalled()
      expect(mocks.core.setOutput).not.toHaveBeenCalled()
    })
  })
})
