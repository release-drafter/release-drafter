import { describe, expect, it, vi } from 'vite-plus/test'
import { evaluateCategories } from './category-matching.ts'
import { configSchema, mergeInputAndConfig } from './config/index.ts'
import type { ForgeAdapter, Logger } from './ports.ts'
import { evaluatePullRequest } from './pull-request-validation.ts'
import {
  buildReleasePlan,
  draftRelease,
  executeReleasePlan,
  protectReleaseInput,
  selectPreviousReleases,
} from './release-orchestration.ts'
import {
  MANUAL_CONTENT_END_MARKER,
  MANUAL_CONTENT_START_MARKER,
} from './release/preserve-manual-content.ts'
import type {
  ParsedConfig,
  PreviousReleaseConfig,
  Release,
  ReleasePayload,
} from './types.ts'

const createLogger = () =>
  ({
    debug: vi.fn<(message: string) => void>(),
    info: vi.fn<(message: string) => void>(),
    warning: vi.fn<(error: string | Error) => void>(),
    error: vi.fn<(error: string | Error) => void>(),
  }) satisfies Logger

const logger = createLogger()
const condition = (overrides: Record<string, unknown> = {}) => ({
  labels: [],
  'labels-mode': 'any' as const,
  'exclude-labels': [],
  'exclude-labels-mode': 'any' as const,
  paths: [],
  'paths-mode': 'any' as const,
  ...overrides,
})
const categories = [
  { type: 'pre-include' as const, when: [condition({ labels: ['included'] })] },
  { type: 'pre-exclude' as const, when: [condition({ paths: ['docs/**'] })] },
  {
    type: 'changelog' as const,
    title: 'Features',
    when: [
      condition({
        conventional: { types: ['feat'], scopes: [], breaking: undefined },
      }),
    ],
    'collapse-after': -1,
    'semver-increment': 'minor' as const,
    exclusive: true,
  },
  {
    type: 'changelog' as const,
    title: 'Ready',
    when: [condition({ labels: ['ready'] })],
    'collapse-after': -1,
    'semver-increment': 'patch' as const,
    exclusive: false,
  },
  {
    type: 'changelog' as const,
    title: 'Other',
    when: [],
    'collapse-after': -1,
    'semver-increment': 'patch' as const,
    exclusive: false,
  },
  {
    type: 'version-resolver' as const,
    when: [
      condition({ conventional: { types: [], scopes: [], breaking: true } }),
    ],
    'semver-increment': 'major' as const,
    exclusive: true,
  },
  {
    type: 'version-resolver' as const,
    when: [],
    'semver-increment': 'patch' as const,
    exclusive: false,
  },
] as ParsedConfig['categories']
const labels = (...names: string[]) => ({
  labels: names,
})
const previousReleaseConfig = (
  overrides: Partial<PreviousReleaseConfig> = {},
): PreviousReleaseConfig => ({
  commitish: 'main',
  'filter-by-commitish': false,
  'tag-prefix': '',
  prerelease: false,
  'include-pre-releases': false,
  'filter-by-range': '*',
  ...overrides,
})
const release = (overrides: Partial<Release> = {}): Release => ({
  id: overrides.tagName ?? 'v1.0.0',
  tagName: 'v1.0.0',
  createdAt: '2026-01-01T00:00:00Z',
  ...overrides,
})
const orchestrationConfig = () =>
  mergeInputAndConfig({
    config: configSchema.assert({ commitish: 'main', template: '$CHANGES' }),
    input: {},
    logger,
  })
const adapter = (params: { draftReleases: boolean; releases: Release[] }) =>
  ({
    capabilities: { draftReleases: params.draftReleases },
    listReleases: vi
      .fn<ForgeAdapter['listReleases']>()
      .mockResolvedValue(params.releases),
    findChanges: vi.fn<ForgeAdapter['findChanges']>().mockResolvedValue({
      commits: [],
      pullRequests: [],
      newContributorLogins: new Set<string>(),
    }),
    resolveCommitish: vi
      .fn<ForgeAdapter['resolveCommitish']>()
      .mockImplementation(({ commitish }) => Promise.resolve(commitish)),
    createRelease: vi
      .fn<ForgeAdapter['createRelease']>()
      .mockImplementation(({ payload }) =>
        Promise.resolve(release({ id: 'created', tagName: payload.tag })),
      ),
    updateRelease: vi
      .fn<ForgeAdapter['updateRelease']>()
      .mockImplementation(({ release: existingRelease }) =>
        Promise.resolve(existingRelease),
      ),
  }) satisfies ForgeAdapter

describe('evaluateCategories', () => {
  it.each([
    { mode: 'any', actual: ['feature', 'unrelated'], expected: ['feature'] },
    {
      mode: 'all',
      actual: ['feature', 'approved', 'unrelated'],
      expected: ['approved', 'feature'],
    },
    { mode: 'all', actual: ['feature'], expected: [] },
    { mode: 'only', actual: ['feature'], expected: ['feature'] },
    { mode: 'only', actual: ['feature', 'unrelated'], expected: [] },
    {
      mode: 'exactly',
      actual: ['feature', 'approved', 'feature'],
      expected: ['approved', 'feature'],
    },
    { mode: 'exactly', actual: ['feature'], expected: [] },
  ])(
    'reports present matched labels for labels-mode $mode',
    ({ mode, actual, expected }) => {
      const parsed = mergeInputAndConfig({
        config: configSchema.assert({
          categories: [
            {
              title: 'Features',
              when: {
                labels: ['feature', 'approved', 'feature'],
                'labels-mode': mode,
              },
            },
          ],
        }),
        input: {},
        defaultCommitish: 'main',
        logger,
      })
      expect(
        evaluateCategories({ labels: actual }, parsed.categories).matchedLabels,
      ).toEqual(expected)
    },
  )

  it('reports only successful conditions in selected categories, including version rules', () => {
    const parsed = mergeInputAndConfig({
      config: configSchema.assert({
        categories: [
          {
            title: 'Features',
            exclusive: true,
            when: [
              { labels: ['feature', 'absent'] },
              { label: 'blocked-title', conventional: { type: 'fix' } },
              { label: 'blocked-path', path: 'docs/**' },
            ],
          },
          { title: 'Unselected', when: { label: 'after-exclusive' } },
          {
            type: 'version-resolver',
            when: { label: 'major' },
            'semver-increment': 'major',
          },
        ],
      }),
      input: {},
      defaultCommitish: 'main',
      logger,
    })
    expect(
      evaluateCategories(
        {
          title: 'feat: user',
          changedFiles: ['src/user.ts'],
          labels: [
            'feature',
            'blocked-title',
            'blocked-path',
            'after-exclusive',
            'major',
            'unrelated',
          ],
        },
        parsed.categories,
      ).matchedLabels,
    ).toEqual(['feature', 'major'])
  })

  it('never reports excluded labels in matchedLabels', () => {
    const parsed = mergeInputAndConfig({
      config: configSchema.assert({
        categories: [
          {
            title: 'Minor',
            when: {
              label: 'minor',
              'exclude-labels': ['dependencies', 'bot'],
              'exclude-labels-mode': 'all',
            },
          },
          {
            title: 'Other non-deps',
            when: {
              'exclude-label': 'dependencies',
            },
          },
        ],
      }),
      input: {},
      defaultCommitish: 'main',
      logger,
    })

    expect(
      evaluateCategories(
        { labels: ['minor', 'dependencies', 'unrelated'] },
        parsed.categories,
      ),
    ).toMatchObject({
      changelogCategories: [expect.objectContaining({ title: 'Minor' })],
      matchedLabels: ['minor'],
    })

    expect(
      evaluateCategories(
        { labels: ['minor', 'dependencies', 'bot'] },
        parsed.categories,
      ),
    ).toMatchObject({
      changelogCategories: [],
      matchedLabels: [],
    })
  })

  it('returns no labels for title-only, path-only or fallback matches', () => {
    const parsed = mergeInputAndConfig({
      config: configSchema.assert({
        categories: [
          {
            title: 'Features',
            when: [{ conventional: { type: 'feat' } }, { label: 'feature' }],
          },
          { title: 'Paths', when: { path: 'src/**' }, exclusive: false },
          { title: 'Other' },
        ],
      }),
      input: {},
      defaultCommitish: 'main',
      logger,
    })
    for (const title of ['feat: user', 'old title']) {
      expect(
        evaluateCategories(
          { title, labels: ['unrelated'], changedFiles: ['src/user.ts'] },
          parsed.categories,
        ).matchedLabels,
      ).toEqual([])
    }
  })

  it('combines conventional, labels, paths, prefilters, exclusivity, and version rules', () => {
    const result = evaluateCategories(
      {
        title: 'feat(core)!: add port',
        ...labels('included'),
        changedFiles: ['src/core.ts'],
      },
      categories,
    )
    expect(result.included).toBe(true)
    expect(
      result.changelogCategories.map((category) => category.title),
    ).toEqual(['Features'])
    expect(result.versionIncrement).toBe('major')
    expect(result.fallbackOnly).toBe(false)
  })

  it('applies exclusion after inclusion', () => {
    expect(
      evaluateCategories(
        {
          title: 'docs: update',
          ...labels('included'),
          changedFiles: ['docs/guide.md'],
        },
        categories,
      ).included,
    ).toBe(false)
  })

  it('supports legacy ParsedChangeCondition objects that omit exclude-labels fields', () => {
    const legacyCategories: ParsedConfig['categories'] = [
      {
        type: 'changelog',
        title: 'Bugs',
        when: [
          {
            labels: ['bug'],
            'labels-mode': 'any',
            paths: [],
            'paths-mode': 'any',
          },
        ],
        'collapse-after': -1,
        'semver-increment': 'patch',
        exclusive: false,
      },
    ]

    expect(
      evaluateCategories({ labels: ['bug'] }, legacyCategories),
    ).toMatchObject({
      included: true,
      matchedLabels: ['bug'],
      changelogCategories: [expect.objectContaining({ title: 'Bugs' })],
    })
    expect(
      evaluatePullRequest(
        { title: 'Fix bug', labels: ['bug'] },
        legacyCategories,
      ),
    ).toEqual({
      valid: true,
      skipped: false,
      selectedCategoryCount: 1,
      labels: ['bug'],
    })
  })

  it('reports unconditional fallback-only matches', () => {
    const result = evaluateCategories(
      {
        title: 'chore: tidy',
        ...labels('included'),
        changedFiles: ['src/tidy.ts'],
      },
      categories,
    )
    expect(result.usedChangelogFallback).toBe(true)
    expect(result.usedVersionFallback).toBe(true)
    expect(result.fallbackOnly).toBe(true)
  })
})

describe('release write protection', () => {
  const payload: ReleasePayload = {
    name: 'v1.0.0',
    tag: 'v1.0.0',
    body: 'notes',
    targetCommitish: 'main',
    prerelease: false,
    makeLatest: true,
    draft: true,
  }
  const repository = {
    owner: 'release-drafter',
    name: 'release-drafter',
    serverUrl: 'https://github.com',
  }

  it.each(['refs/pull/42/merge', 'refs/merge-requests/42/merge'])(
    'forces ephemeral merge ref %s into dry-run mode',
    (commitish) => {
      logger.warning.mockClear()
      expect(
        protectReleaseInput({
          commitish,
          input: { publish: true },
          logger,
        }),
      ).toEqual({ publish: false, dryRun: true })
      expect(logger.warning).toHaveBeenCalledOnce()

      logger.warning.mockClear()
      expect(
        protectReleaseInput({
          commitish,
          input: { publish: false, dryRun: true },
          logger,
        }),
      ).toEqual({ publish: false, dryRun: true })
      expect(logger.warning).not.toHaveBeenCalled()
    },
  )

  it('never invokes create or update writes during dry-run', async () => {
    const adapter = {
      createRelease: vi.fn<ForgeAdapter['createRelease']>(),
      updateRelease: vi.fn<ForgeAdapter['updateRelease']>(),
    }
    const createPlan = buildReleasePlan({
      input: { dryRun: true },
      releasePayload: payload,
    })
    const updatePlan = buildReleasePlan({
      draftRelease: { id: 1, tagName: 'v0.9.0' },
      input: { dryRun: true },
      releasePayload: payload,
    })
    await executeReleasePlan({
      adapter,
      logger,
      plan: createPlan,
      repository,
    })
    await executeReleasePlan({
      adapter,
      logger,
      plan: updatePlan,
      repository,
    })
    expect(adapter.createRelease).not.toHaveBeenCalled()
    expect(adapter.updateRelease).not.toHaveBeenCalled()
  })

  it('scopes create and update writes to the requested repository', async () => {
    const createdRelease = release({ id: 'created', tagName: payload.tag })
    const updatedRelease = release({ id: 'updated', tagName: payload.tag })
    const adapter = {
      createRelease: vi
        .fn<ForgeAdapter['createRelease']>()
        .mockResolvedValue(createdRelease),
      updateRelease: vi
        .fn<ForgeAdapter['updateRelease']>()
        .mockResolvedValue(updatedRelease),
    }
    const draftRelease = release({ id: 'draft', tagName: 'v0.9.0' })

    await expect(
      executeReleasePlan({
        adapter,
        logger,
        plan: buildReleasePlan({ input: {}, releasePayload: payload }),
        repository,
      }),
    ).resolves.toBe(createdRelease)
    await expect(
      executeReleasePlan({
        adapter,
        logger,
        plan: buildReleasePlan({
          draftRelease,
          input: {},
          releasePayload: payload,
        }),
        repository,
      }),
    ).resolves.toBe(updatedRelease)

    expect(adapter.createRelease).toHaveBeenCalledWith({
      repository,
      payload,
    })
    expect(adapter.updateRelease).toHaveBeenCalledWith({
      repository,
      release: draftRelease,
      payload,
    })
  })
})

describe('previous release selection', () => {
  it('sorts semantic versions after stripping the configured tag prefix', () => {
    const releases = [
      release({ id: 10, tagName: 'release-v10.0.0' }),
      release({ id: 2, tagName: 'release-v2.0.0' }),
      release({ id: 9, tagName: 'release-v9.0.0' }),
    ]

    expect(
      selectPreviousReleases({
        config: previousReleaseConfig({ 'tag-prefix': 'release-' }),
        logger,
        releases,
      }).lastRelease,
    ).toBe(releases[0])
    expect(releases.map(({ tagName }) => tagName)).toEqual([
      'release-v10.0.0',
      'release-v2.0.0',
      'release-v9.0.0',
    ])
  })

  it('falls back to release creation time for non-semver tags', () => {
    const newest = release({
      id: 2,
      tagName: 'nightly-current',
      createdAt: '2026-02-01T00:00:00Z',
    })

    expect(
      selectPreviousReleases({
        config: previousReleaseConfig(),
        logger,
        releases: [
          newest,
          release({
            id: 1,
            tagName: 'nightly-previous',
            createdAt: '2026-01-01T00:00:00Z',
          }),
        ],
      }).lastRelease,
    ).toBe(newest)
  })

  it('uses a deterministic tie-breaker when versions and dates do not order releases', () => {
    const selectedIds = [
      [
        release({ id: 'b', tagName: 'nightly' }),
        release({ id: 'a', tagName: 'nightly' }),
      ],
      [
        release({ id: 'a', tagName: 'nightly' }),
        release({ id: 'b', tagName: 'nightly' }),
      ],
    ].map(
      (releases) =>
        selectPreviousReleases({
          config: previousReleaseConfig(),
          logger,
          releases,
        }).lastRelease?.id,
    )

    expect(selectedIds).toEqual(['b', 'b'])
  })

  it('filters drafts, prereleases, commitishes, prefixes, and ranges before sorting', () => {
    const selected = release({
      id: 'selected',
      tagName: 'core-v1.5.0',
      targetCommitish: 'main',
    })
    const result = selectPreviousReleases({
      config: previousReleaseConfig({
        commitish: 'refs/heads/main',
        'filter-by-commitish': true,
        'filter-by-range': '>=1.0.0 <2.0.0',
        'tag-prefix': 'core-',
      }),
      logger,
      releases: [
        release({
          id: 'draft',
          tagName: 'core-v1.6.0',
          targetCommitish: 'main',
          draft: true,
        }),
        release({ id: 'prerelease', tagName: 'core-v1.7.0', prerelease: true }),
        release({
          id: 'other-branch',
          tagName: 'core-v1.8.0',
          targetCommitish: 'next',
        }),
        release({
          id: 'other-prefix',
          tagName: 'v1.9.0',
          targetCommitish: 'main',
        }),
        release({
          id: 'out-of-range',
          tagName: 'core-v2.0.0',
          targetCommitish: 'main',
        }),
        selected,
      ],
    })

    expect(result.draftRelease?.id).toBe('draft')
    expect(result.lastRelease).toBe(selected)
  })

  it('selects no published release for an invalid configured semver range', () => {
    expect(
      selectPreviousReleases({
        config: previousReleaseConfig({ 'filter-by-range': 'not a range' }),
        logger,
        releases: [release()],
      }).lastRelease,
    ).toBeUndefined()
  })

  it('selects the most recently created matching draft deterministically and warns when duplicates exist', () => {
    const older = release({
      id: 101,
      tagName: 'next',
      draft: true,
      createdAt: '2026-01-01T12:00:00Z',
    })
    const newest = release({
      id: 102,
      tagName: 'next',
      draft: true,
      createdAt: '2026-01-01T12:00:05Z',
    })
    const oldest = release({
      id: 100,
      tagName: 'next',
      draft: true,
      createdAt: '2026-01-01T11:59:59Z',
    })

    const inputOrders = [
      [older, newest],
      [newest, older],
    ]
    for (const releases of inputOrders) {
      const testLogger = createLogger()
      const originalOrder = releases.map(({ id }) => id)

      const result = selectPreviousReleases({
        config: previousReleaseConfig(),
        logger: testLogger,
        releases,
      })

      expect(result.draftRelease).toBe(newest)
      expect(releases.map(({ id }) => id)).toEqual(originalOrder)
      expect(testLogger.warning).toHaveBeenCalledTimes(1)
      expect(testLogger.warning).toHaveBeenCalledWith(
        'Found 2 matching draft releases. Selecting release id 102 and leaving the remaining draft release (101) untouched. Delete duplicate drafts manually and configure workflow concurrency with cancel-in-progress: false to prevent concurrent runs from creating duplicate drafts.',
      )
    }

    const pluralLogger = createLogger()
    const pluralResult = selectPreviousReleases({
      config: previousReleaseConfig(),
      logger: pluralLogger,
      releases: [oldest, newest, older],
    })

    expect(pluralResult.draftRelease).toBe(newest)
    expect(pluralLogger.warning).toHaveBeenCalledWith(
      'Found 3 matching draft releases. Selecting release id 102 and leaving the remaining draft releases (101, 100) untouched. Delete duplicate drafts manually and configure workflow concurrency with cancel-in-progress: false to prevent concurrent runs from creating duplicate drafts.',
    )
  })

  it('uses deterministic tie-breakers for duplicate drafts with matching or missing timestamps', () => {
    const pickDraft = (releases: Release[]) =>
      selectPreviousReleases({
        config: previousReleaseConfig(),
        logger: createLogger(),
        releases,
      }).draftRelease

    // Numeric IDs tie-break numerically when timestamps match (e.g. same-second race)
    const numericLow = release({
      id: 9,
      tagName: 'next',
      draft: true,
      createdAt: '2026-01-01T12:00:00Z',
    })
    const numericHigh = release({
      id: 10,
      tagName: 'next',
      draft: true,
      createdAt: '2026-01-01T12:00:00Z',
    })
    expect(pickDraft([numericLow, numericHigh])).toBe(numericHigh)
    expect(pickDraft([numericHigh, numericLow])).toBe(numericHigh)

    // String IDs tie-break deterministically
    const stringA = release({
      id: 'draft-a',
      tagName: 'next',
      draft: true,
      createdAt: '2026-01-01T12:00:00Z',
    })
    const stringB = release({
      id: 'draft-b',
      tagName: 'next',
      draft: true,
      createdAt: '2026-01-01T12:00:00Z',
    })
    expect(pickDraft([stringA, stringB])).toBe(stringB)
    expect(pickDraft([stringB, stringA])).toBe(stringB)

    // Mixed numeric and string IDs remain strictly ordered regardless of input order
    expect(pickDraft([stringB, numericLow])).toBe(numericLow)
    expect(pickDraft([numericLow, stringB])).toBe(numericLow)

    // Valid createdAt wins over missing or invalid createdAt
    const dated = release({
      id: 1,
      tagName: 'next',
      draft: true,
      createdAt: '2026-01-01T00:00:00Z',
    })
    const { createdAt: _createdAt, ...undated } = release({
      id: 999,
      tagName: 'next',
      draft: true,
    })
    const invalidDate = release({
      id: 1000,
      tagName: 'next',
      draft: true,
      createdAt: 'not-a-date',
    })
    expect(pickDraft([undated, dated, invalidDate])).toBe(dated)
    expect(pickDraft([dated, invalidDate, undated])).toBe(dated)
    expect(pickDraft([undated, invalidDate])).toBe(invalidDate)

    // Identical timestamp and id fall back to tagName and name
    const tagA = release({
      id: 'same',
      tagName: 'v1.0.0',
      name: 'Release A',
      draft: true,
      createdAt: '2026-01-01T12:00:00Z',
    })
    const tagB = release({
      id: 'same',
      tagName: 'v2.0.0',
      name: 'Release A',
      draft: true,
      createdAt: '2026-01-01T12:00:00Z',
    })
    expect(pickDraft([tagA, tagB])).toBe(tagB)
    expect(pickDraft([tagB, tagA])).toBe(tagB)

    const nameA = release({
      id: 'same',
      tagName: 'next',
      name: 'Alpha',
      draft: true,
      createdAt: '2026-01-01T12:00:00Z',
    })
    const nameB = release({
      id: 'same',
      tagName: 'next',
      name: 'Beta',
      draft: true,
      createdAt: '2026-01-01T12:00:00Z',
    })
    const nameMissing = release({
      id: 'same',
      tagName: 'next',
      draft: true,
      createdAt: '2026-01-01T12:00:00Z',
    })
    expect(pickDraft([nameA, nameB])).toBe(nameB)
    expect(pickDraft([nameB, nameA])).toBe(nameB)
    expect(pickDraft([nameMissing, nameA])).toBe(nameA)
    expect(pickDraft([nameMissing, { ...nameMissing }])).toEqual(nameMissing)
  })

  it('does not warn when only one draft matches the configured filters', () => {
    const testLogger = createLogger()

    const matchingDraft = release({
      id: 1,
      tagName: 'v1.1.0',
      targetCommitish: 'main',
      draft: true,
      prerelease: false,
    })

    const result = selectPreviousReleases({
      config: previousReleaseConfig({
        commitish: 'main',
        'filter-by-commitish': true,
      }),
      logger: testLogger,
      releases: [
        matchingDraft,
        release({
          id: 2,
          tagName: 'v1.1.0-rc.1',
          targetCommitish: 'main',
          draft: true,
          prerelease: true,
        }),
        release({
          id: 3,
          tagName: 'v1.2.0',
          targetCommitish: 'release/1.2',
          draft: true,
          prerelease: false,
        }),
        release({
          id: 4,
          tagName: 'v1.0.0',
          targetCommitish: 'main',
          draft: false,
        }),
      ],
    })

    expect(result.draftRelease).toBe(matchingDraft)
    expect(testLogger.warning).not.toHaveBeenCalled()
  })
})

describe('draftRelease', () => {
  const repository = {
    owner: 'release-drafter',
    name: 'release-drafter',
    serverUrl: 'https://github.com',
  }

  it.each(['create', 'update', 'dry-run'] as const)(
    'returns only matched configuration labels from included pull requests for %s',
    async (action) => {
      const forge = adapter({
        draftReleases: true,
        releases: [
          release({ tagName: 'v1.0.0' }),
          ...(action === 'update'
            ? [release({ tagName: 'v1.1.0', draft: true })]
            : []),
        ],
      })
      vi.mocked(forge.findChanges).mockResolvedValue({
        commits: [],
        newContributorLogins: new Set<string>(),
        pullRequests: [
          {
            number: 10,
            title: 'feat: user',
            labels: ['included', 'api/user', 'shared', ''],
            changedFiles: ['src/user.ts'],
          },
          {
            number: 2,
            title: 'fix: billing',
            labels: [
              'shared',
              'api/billing',
              'included',
              'comma,quote"',
              'ready',
            ],
            changedFiles: ['src/billing.ts'],
          },
          {
            number: 3,
            title: 'docs: excluded',
            labels: ['included', 'docs-only'],
            changedFiles: ['docs/readme.md'],
          },
          { number: 4, title: 'feat: not included', labels: ['other-service'] },
          { number: 5, title: 'fix: unlabeled' },
        ],
      })
      const config = orchestrationConfig()
      config.categories = categories
      const result = await draftRelease({
        adapter: forge,
        config,
        input: { publish: false, dryRun: action === 'dry-run' },
        logger,
        repository,
      })
      expect(result.plan.action).toBe(action)
      expect(result.labels).toEqual(['included', 'ready'])
      expect(result.pullRequests).toEqual([2, 10])
      expect(result.releasePayload).not.toHaveProperty('labels')
      expect(result.releasePayload).not.toHaveProperty('pullRequests')
    },
  )

  it('returns unique, numerically sorted included pull request numbers across uncategorized and grouped PRs while omitting excluded PRs and direct commits', async () => {
    const forge = adapter({
      draftReleases: true,
      releases: [release({ tagName: 'v1.0.0' })],
    })
    vi.mocked(forge.findChanges).mockResolvedValue({
      commits: [
        {
          oid: 'deadbeef1234567',
          message: 'chore: direct commit',
          associationStatus: 'unassociated',
        },
      ],
      newContributorLogins: new Set<string>(),
      pullRequests: [
        {
          number: 20,
          title: 'chore(deps): bump foo from 1.0.0 to 1.1.0',
          baseRepository: 'release-drafter/release-drafter',
        },
        {
          number: 12,
          title: 'chore(deps): bump foo from 1.1.0 to 1.2.0',
          baseRepository: 'release-drafter/release-drafter',
        },
        {
          number: 2,
          title: 'uncategorized change',
          baseRepository: 'release-drafter/release-drafter',
        },
        {
          number: 2,
          title: 'duplicate PR number from synthetic adapter entry',
          baseRepository: 'other/repo',
        },
        {
          number: 99,
          title: 'excluded change',
          labels: ['skip-changelog'],
          baseRepository: 'release-drafter/release-drafter',
        },
      ],
    })
    const config = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        template: 'Release $RESOLVED_VERSION',
        'include-commits': true,
        'group-changes': [
          {
            pattern:
              '/^chore\\(deps\\): bump (?<group>\\S+) from (?<from>\\S+) to (?<to>\\S+)$/',
            'title-template':
              'chore(deps): bump $GROUP from $FIRST_FROM to $LAST_TO',
          },
        ],
        categories: [
          {
            type: 'pre-exclude',
            when: { label: 'skip-changelog' },
          },
        ],
      }),
      input: {},
      logger,
    })

    const result = await draftRelease({
      adapter: forge,
      config,
      input: { publish: false, dryRun: true },
      logger,
      repository,
    })

    expect(result.labels).toEqual([])
    expect(result.pullRequests).toEqual([2, 12, 20])
  })

  it('requests new contributors when referenced in header and logs plural direct commits', async () => {
    const forge = adapter({ draftReleases: true, releases: [release()] })
    vi.mocked(forge.findChanges).mockResolvedValue({
      commits: [
        {
          oid: 'aaaaaaa1111111',
          message: 'chore: first direct commit',
          associationStatus: 'unassociated',
        },
        {
          oid: 'bbbbbbb2222222',
          message: 'chore: second direct commit',
          associationStatus: 'unassociated',
        },
      ],
      newContributorLogins: new Set<string>(),
      pullRequests: [],
    })
    const config = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        header: 'Welcome $NEW_CONTRIBUTORS\n',
        template: '$CHANGES',
        'include-commits': true,
      }),
      input: {},
      logger,
    })

    await draftRelease({
      adapter: forge,
      config,
      input: { publish: false, dryRun: true },
      logger,
      repository,
    })

    expect(forge.findChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        includeCommits: true,
        includeNewContributors: true,
      }),
    )
    expect(logger.info).toHaveBeenCalledWith(
      'Found 2 commits without pull request associations.',
    )
  })

  it.each([
    { pullRequests: [], expectedPullRequests: [] },
    {
      pullRequests: [{ number: 1, title: 'fix: unlabeled' }],
      expectedPullRequests: [1],
    },
  ])(
    'returns an empty label array when changes have no labels',
    async ({ pullRequests, expectedPullRequests }) => {
      const forge = adapter({ draftReleases: true, releases: [release()] })
      vi.mocked(forge.findChanges).mockResolvedValue({
        commits: [],
        pullRequests,
        newContributorLogins: new Set<string>(),
      })
      const result = await draftRelease({
        adapter: forge,
        config: orchestrationConfig(),
        input: { publish: false, dryRun: true },
        logger,
        repository,
      })
      expect(result.labels).toEqual([])
      expect(result.pullRequests).toEqual(expectedPullRequests)
    },
  )

  it('returns empty label and pull request arrays when no comparison base is available', async () => {
    const forge = adapter({ draftReleases: true, releases: [] })
    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: false, dryRun: true },
      logger,
      repository,
    })
    expect(forge.findChanges).not.toHaveBeenCalled()
    expect(result.labels).toEqual([])
    expect(result.pullRequests).toEqual([])
  })

  it('uses an explicit from only as the change comparison base', async () => {
    const existingDraft = release({
      id: 'draft',
      tagName: 'v1.1.0',
      draft: true,
    })
    const forge = adapter({
      draftReleases: true,
      releases: [release({ tagName: 'v1.0.0' }), existingDraft],
    })

    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: false, dryRun: true, from: 'v0.1.0' },
      logger,
      repository,
    })

    expect(forge.findChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        comparison: { baseRef: 'v0.1.0', headRef: 'main' },
      }),
    )
    expect(result.releasePayload.resolvedVersion).toBe('1.0.1')
    expect(result.plan).toMatchObject({
      action: 'dry-run',
      draftRelease: existingDraft,
    })
  })

  it('requests pull request URLs used by the new contributor template', async () => {
    const forge = adapter({
      draftReleases: true,
      releases: [release({ tagName: 'v1.0.0' })],
    })
    const config = orchestrationConfig()
    config['new-contributor-template'] = '* $CHANGE_URL'

    await draftRelease({
      adapter: forge,
      config,
      input: { publish: false, dryRun: true },
      logger,
      repository,
    })

    expect(forge.findChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        pullRequestFields: expect.objectContaining({ url: true }),
      }),
    )
  })

  it('finds changes from an explicit from without a selected release', async () => {
    const forge = adapter({ draftReleases: true, releases: [] })

    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: false, dryRun: true, from: 'initial-commit' },
      logger,
      repository,
    })

    expect(forge.findChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        comparison: { baseRef: 'initial-commit', headRef: 'main' },
      }),
    )
    expect(result.releasePayload.targetCommitish).toBe('main')
    expect(result.releasePayload.resolvedVersion).toBe('0.0.1')
    expect(result.releasePayload.body).not.toContain(
      'without a comparison baseline',
    )
  })

  it('warns about a missing baseline without a selected release or from', async () => {
    const forge = adapter({ draftReleases: true, releases: [] })

    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: false, dryRun: true },
      logger,
      repository,
    })

    expect(forge.findChanges).not.toHaveBeenCalled()
    expect(result.releasePayload.body).toContain(
      'without a comparison baseline',
    )
  })

  it('uses the selected last release tag as the default comparison base', async () => {
    const forge = adapter({
      draftReleases: true,
      releases: [release({ tagName: 'v1.0.0' })],
    })

    await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: false, dryRun: true },
      logger,
      repository,
    })

    expect(forge.findChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        comparison: { baseRef: 'refs/tags/v1.0.0', headRef: 'main' },
      }),
    )
  })

  it('makes publish false calculation-only when the forge has no drafts', async () => {
    const forge = adapter({
      draftReleases: false,
      releases: [release({ tagName: 'v1.0.0' })],
    })

    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: false, tag: 'v2.0.0' },
      logger,
      repository,
    })

    expect(result.plan.action).toBe('dry-run')
    expect(forge.createRelease).not.toHaveBeenCalled()
    expect(forge.updateRelease).not.toHaveBeenCalled()
    expect(forge.listReleases).toHaveBeenCalledWith({ repository })
    expect(forge.resolveCommitish).toHaveBeenCalledWith({
      repository,
      commitish: 'main',
    })
    expect(forge.findChanges).toHaveBeenCalledWith(
      expect.objectContaining({ repository }),
    )
  })

  it('updates an existing published tag when a no-draft forge publishes', async () => {
    const existingRelease = release({
      id: 'existing',
      tagName: 'v2.0.0',
      createdAt: '2026-02-01T00:00:00Z',
    })
    const forge = adapter({
      draftReleases: false,
      releases: [release({ tagName: 'v1.0.0' }), existingRelease],
    })

    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: true, tag: existingRelease.tagName },
      logger,
      repository,
    })

    expect(result.plan.action).toBe('update')
    expect(forge.createRelease).not.toHaveBeenCalled()
    expect(forge.updateRelease).toHaveBeenCalledWith({
      repository,
      release: existingRelease,
      payload: result.releasePayload,
    })
  })

  it('keeps concurrent repository requests isolated on one adapter', async () => {
    const forge = adapter({
      draftReleases: true,
      releases: [release({ tagName: 'v1.0.0' })],
    })
    const repositories = [
      repository,
      {
        owner: 'example',
        name: 'other',
        serverUrl: 'https://git.example.test',
      },
    ]

    await Promise.all(
      repositories.map((currentRepository) =>
        draftRelease({
          adapter: forge,
          config: orchestrationConfig(),
          input: { publish: false, dryRun: true, tag: 'v2.0.0' },
          logger,
          repository: currentRepository,
        }),
      ),
    )

    expect(forge.listReleases).toHaveBeenCalledTimes(2)
    expect(vi.mocked(forge.listReleases).mock.calls).toEqual(
      repositories.map((currentRepository) => [
        { repository: currentRepository },
      ]),
    )
    expect(
      vi
        .mocked(forge.findChanges)
        .mock.calls.map(([request]) => request.repository),
    ).toEqual(repositories)
    expect(
      vi
        .mocked(forge.resolveCommitish)
        .mock.calls.map(([request]) => request.repository),
    ).toEqual(repositories)
  })

  it('runs listReleases, findChanges, and resolveCommitish concurrently when input.from is set', async () => {
    let started = 0
    let releaseGate!: () => void
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve
    })
    const markStarted = () => {
      started += 1
      if (started === 3) releaseGate()
    }

    const forge = adapter({
      draftReleases: true,
      releases: [release({ tagName: 'v1.0.0' })],
    })
    vi.mocked(forge.listReleases).mockImplementation(async () => {
      markStarted()
      await gate
      return [release({ tagName: 'v1.0.0' })]
    })
    vi.mocked(forge.findChanges).mockImplementation(async () => {
      markStarted()
      await gate
      return {
        commits: [],
        pullRequests: [],
        newContributorLogins: new Set<string>(),
      }
    })
    vi.mocked(forge.resolveCommitish).mockImplementation(
      async ({ commitish }) => {
        markStarted()
        await gate
        return commitish
      },
    )

    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: false, dryRun: true, from: 'v0.1.0' },
      logger,
      repository,
    })

    expect(started).toBe(3)
    expect(forge.resolveCommitish).toHaveBeenCalledTimes(1)
    expect(result.releasePayload.targetCommitish).toBe('main')
  })

  it('runs findChanges and resolveCommitish concurrently after listReleases when input.from is unset', async () => {
    let startedAfterList = 0
    let releaseGate!: () => void
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve
    })
    const markStarted = () => {
      startedAfterList += 1
      if (startedAfterList === 2) releaseGate()
    }

    const forge = adapter({
      draftReleases: true,
      releases: [release({ tagName: 'v1.0.0' })],
    })
    vi.mocked(forge.findChanges).mockImplementation(async () => {
      markStarted()
      await gate
      return {
        commits: [],
        pullRequests: [],
        newContributorLogins: new Set<string>(),
      }
    })
    vi.mocked(forge.resolveCommitish).mockImplementation(
      async ({ commitish }) => {
        markStarted()
        await gate
        return commitish
      },
    )

    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: false, dryRun: true },
      logger,
      repository,
    })

    expect(startedAfterList).toBe(2)
    expect(forge.resolveCommitish).toHaveBeenCalledTimes(1)
    expect(result.releasePayload.targetCommitish).toBe('main')
  })

  it('does not call findChanges or resolveCommitish when listReleases fails without input.from', async () => {
    const forge = adapter({ draftReleases: true, releases: [] })
    vi.mocked(forge.listReleases).mockRejectedValue(new Error('list failed'))

    await expect(
      draftRelease({
        adapter: forge,
        config: orchestrationConfig(),
        input: { publish: false, dryRun: true },
        logger,
        repository,
      }),
    ).rejects.toThrow('list failed')

    expect(forge.findChanges).not.toHaveBeenCalled()
    expect(forge.resolveCommitish).not.toHaveBeenCalled()
  })

  it('drafts, uploads assets, and publishes on draft-capable forges when publish is true', async () => {
    const order: string[] = []
    const created = release({ id: 'draft-1', tagName: 'v1.0.1', draft: true })
    const published = release({
      id: 'draft-1',
      tagName: 'v1.0.1',
      draft: false,
    })
    const createRelease = vi.fn<ForgeAdapter['createRelease']>(async () => {
      order.push('create-draft')
      return created
    })
    const updateRelease = vi.fn<ForgeAdapter['updateRelease']>(async () => {
      order.push('publish')
      return published
    })
    const uploadReleaseAssets = vi.fn<
      NonNullable<ForgeAdapter['uploadReleaseAssets']>
    >(async () => {
      order.push('upload')
    })
    const forge: ForgeAdapter = {
      ...adapter({ draftReleases: true, releases: [release()] }),
      createRelease,
      updateRelease,
      uploadReleaseAssets,
    }
    const assets = new Map([['app.zip', '/tmp/app.zip']])

    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: true },
      logger,
      repository,
      assets,
    })

    expect(order).toEqual(['create-draft', 'upload', 'publish'])
    expect(createRelease).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ draft: true }),
      }),
    )
    expect(uploadReleaseAssets).toHaveBeenCalledWith({
      assets,
      release: created,
      repository,
      isNewRelease: true,
    })
    expect(updateRelease).toHaveBeenCalledWith(
      expect.objectContaining({
        release: created,
        payload: expect.objectContaining({ draft: false }),
      }),
    )
    expect(result.release).toBe(published)
    expect(result.releasePayload.draft).toBe(false)
  })

  it('creates/updates and then uploads assets on forges without draft releases when publish is true', async () => {
    const order: string[] = []
    const created = release({ id: 'v1.0.1', tagName: 'v1.0.1', draft: false })
    const createRelease = vi.fn<ForgeAdapter['createRelease']>(async () => {
      order.push('create')
      return created
    })
    const updateRelease = vi.fn<ForgeAdapter['updateRelease']>()
    const uploadReleaseAssets = vi.fn<
      NonNullable<ForgeAdapter['uploadReleaseAssets']>
    >(async () => {
      order.push('upload')
    })
    const forge: ForgeAdapter = {
      ...adapter({ draftReleases: false, releases: [release()] }),
      createRelease,
      updateRelease,
      uploadReleaseAssets,
    }
    const assets = new Map([['app.zip', '/tmp/app.zip']])

    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: true },
      logger,
      repository,
      assets,
    })

    expect(order).toEqual(['create', 'upload'])
    expect(updateRelease).not.toHaveBeenCalled()
    expect(uploadReleaseAssets).toHaveBeenCalledWith({
      assets,
      release: created,
      repository,
      isNewRelease: true,
    })
    expect(result.release).toBe(created)
    expect(result.releasePayload.draft).toBe(false)
  })

  it('logs matched assets without writing on no-draft forges when publish is false', async () => {
    const info = vi.fn<(message: string) => void>()
    const testLogger: Logger = {
      debug: vi.fn<(message: string) => void>(),
      info,
      warning: vi.fn<(error: string | Error) => void>(),
      error: vi.fn<(error: string | Error) => void>(),
    }
    const uploadReleaseAssets =
      vi.fn<NonNullable<ForgeAdapter['uploadReleaseAssets']>>()
    const forge: ForgeAdapter = {
      ...adapter({ draftReleases: false, releases: [release()] }),
      uploadReleaseAssets,
    }
    const assets = new Map([['app.zip', '/tmp/app.zip']])

    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: false },
      logger: testLogger,
      repository,
      assets,
    })

    expect(result.plan.action).toBe('dry-run')
    expect(uploadReleaseAssets).not.toHaveBeenCalled()
    expect(info).toHaveBeenCalledWith(
      '[dry-run] Would upload release assets: /tmp/app.zip',
    )
  })

  it('rejects non-dry-run asset uploads before any forge calls when adapter omits uploadReleaseAssets', async () => {
    const forge = adapter({ draftReleases: true, releases: [release()] })

    await expect(
      draftRelease({
        adapter: forge,
        config: orchestrationConfig(),
        input: { publish: false },
        logger,
        repository,
        assets: new Map([['app.zip', '/tmp/app.zip']]),
      }),
    ).rejects.toThrow(
      'This forge adapter does not support uploading release assets.',
    )

    expect(forge.listReleases).not.toHaveBeenCalled()
    expect(forge.createRelease).not.toHaveBeenCalled()
  })
  it('updates the canonical draft and warns when multiple matching drafts exist', async () => {
    const olderDraft = release({
      id: 10,
      tagName: 'v1.1.0',
      draft: true,
      createdAt: '2026-01-01T10:00:00Z',
    })
    const newerDraft = release({
      id: 11,
      tagName: 'v1.1.0',
      draft: true,
      createdAt: '2026-01-01T10:01:00Z',
    })
    const testLogger = createLogger()
    const forge = adapter({
      draftReleases: true,
      releases: [olderDraft, release({ tagName: 'v1.0.0' }), newerDraft],
    })

    const result = await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { publish: false },
      logger: testLogger,
      repository,
    })

    expect(result.plan).toMatchObject({
      action: 'update',
      draftRelease: newerDraft,
    })
    expect(forge.updateRelease).toHaveBeenCalledWith(
      expect.objectContaining({
        repository,
        release: newerDraft,
      }),
    )
    expect(forge.createRelease).not.toHaveBeenCalled()
    expect(testLogger.warning).toHaveBeenCalledWith(
      expect.stringContaining('Found 2 matching draft releases.'),
    )
  })

  it('sends discussionCategoryName only on the final publish step during two-step asset uploads without a draft notice', async () => {
    const info = vi.fn<(message: string) => void>()
    const warning = vi.fn<(error: string | Error) => void>()
    const testLogger: Logger = {
      debug: vi.fn<(message: string) => void>(),
      info,
      warning,
      error: vi.fn<(error: string | Error) => void>(),
    }
    const created = release({ id: 'draft-1', tagName: 'v1.0.1', draft: true })
    const published = release({
      id: 'draft-1',
      tagName: 'v1.0.1',
      draft: false,
    })
    const createRelease = vi
      .fn<ForgeAdapter['createRelease']>()
      .mockResolvedValue(created)
    const updateRelease = vi
      .fn<ForgeAdapter['updateRelease']>()
      .mockResolvedValue(published)
    const uploadReleaseAssets = vi
      .fn<NonNullable<ForgeAdapter['uploadReleaseAssets']>>()
      .mockResolvedValue(undefined)
    const forge: ForgeAdapter = {
      ...adapter({ draftReleases: true, releases: [release()] }),
      createRelease,
      updateRelease,
      uploadReleaseAssets,
    }
    const assets = new Map([['app.zip', '/tmp/app.zip']])

    const result = await draftRelease({
      adapter: forge,
      config: {
        ...orchestrationConfig(),
        'discussion-category-name': 'Announcements',
      },
      input: { publish: true },
      logger: testLogger,
      repository,
      assets,
    })

    const draftPayload = createRelease.mock.calls.at(0)?.[0].payload
    expect(draftPayload?.draft).toBe(true)
    expect(draftPayload?.discussionCategoryName).toBeUndefined()
    expect(updateRelease).toHaveBeenCalledWith(
      expect.objectContaining({
        release: created,
        payload: expect.objectContaining({
          draft: false,
          discussionCategoryName: 'Announcements',
        }),
      }),
    )
    expect(result.releasePayload.draft).toBe(false)
    expect(result.releasePayload.discussionCategoryName).toBe('Announcements')
    expect(result.plan.releasePayload.draft).toBe(false)
    expect(result.plan.releasePayload.discussionCategoryName).toBe(
      'Announcements',
    )
    expect(info).toHaveBeenCalledWith(
      '  discussion_category_name:    Announcements',
    )
    expect(
      info.mock.calls.some(([message]) =>
        message.includes("Ignoring 'discussion-category-name'"),
      ),
    ).toBe(false)
    expect(warning).not.toHaveBeenCalled()
  })

  it('warns and omits discussionCategoryName when the forge adapter does not support release discussions', async () => {
    const warning = vi.fn<(error: string | Error) => void>()
    const testLogger: Logger = {
      debug: vi.fn<(message: string) => void>(),
      info: vi.fn<(message: string) => void>(),
      warning,
      error: vi.fn<(error: string | Error) => void>(),
    }
    const baseForge = adapter({ draftReleases: false, releases: [release()] })
    const forge: ForgeAdapter = {
      ...baseForge,
      capabilities: { draftReleases: false, releaseDiscussions: false },
    }

    const result = await draftRelease({
      adapter: forge,
      config: {
        ...orchestrationConfig(),
        'discussion-category-name': 'Announcements',
      },
      input: { publish: true },
      logger: testLogger,
      repository,
    })

    expect(result.releasePayload.discussionCategoryName).toBeUndefined()
    expect(result.plan.releasePayload.discussionCategoryName).toBeUndefined()
    expect(
      baseForge.createRelease.mock.calls[0]?.[0].payload.discussionCategoryName,
    ).toBeUndefined()
    expect(warning).toHaveBeenCalledWith(
      `Ignoring 'discussion-category-name' ("Announcements") because this forge adapter does not support release discussions.`,
    )
  })

  it('falls back to the last published release when input.from is an empty string', async () => {
    const forge = adapter({
      draftReleases: true,
      releases: [release({ tagName: 'v1.0.0' })],
    })

    await draftRelease({
      adapter: forge,
      config: orchestrationConfig(),
      input: { from: '', publish: false, dryRun: true },
      logger,
      repository,
    })

    expect(forge.findChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        comparison: { baseRef: 'refs/tags/v1.0.0', headRef: 'main' },
      }),
    )
  })

  it('omits discussionCategoryName and logs a notice on draft-only runs', async () => {
    const info = vi.fn<(message: string) => void>()
    const testLogger: Logger = {
      debug: vi.fn<(message: string) => void>(),
      info,
      warning: vi.fn<(error: string | Error) => void>(),
      error: vi.fn<(error: string | Error) => void>(),
    }
    const forge = adapter({ draftReleases: true, releases: [release()] })

    const result = await draftRelease({
      adapter: forge,
      config: {
        ...orchestrationConfig(),
        'discussion-category-name': 'Announcements',
      },
      input: { publish: false },
      logger: testLogger,
      repository,
    })

    expect(result.releasePayload.draft).toBe(true)
    expect(result.releasePayload.discussionCategoryName).toBeUndefined()
    expect(
      vi.mocked(forge.createRelease).mock.calls[0]?.[0].payload
        .discussionCategoryName,
    ).toBeUndefined()
    expect(info).toHaveBeenCalledWith(
      "Ignoring 'discussion-category-name' (\"Announcements\") because this release is a draft; GitHub only creates a linked discussion when 'publish' is true.",
    )
  })

  it('wraps fresh drafts and preserves manual prose when updating drafts and in dry-run', async () => {
    const config = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        template: '## Changes\n\n$CHANGES',
        'change-template': '* $CHANGE_TITLE (#$PR_NUMBER)',
        'preserve-manual-content': true,
      }),
      input: {},
      logger,
    })

    const freshForge = adapter({
      draftReleases: true,
      releases: [release({ tagName: 'v1.0.0' })],
    })
    vi.mocked(freshForge.findChanges).mockResolvedValue({
      commits: [],
      newContributorLogins: new Set<string>(),
      pullRequests: [{ number: 1, title: 'First change' }],
    })

    const created = await draftRelease({
      adapter: freshForge,
      config,
      input: { publish: false },
      logger,
      repository,
    })
    expect(created.plan.action).toBe('create')
    expect(created.releasePayload.body).toBe(
      `${MANUAL_CONTENT_START_MARKER}\n## Changes\n\n* First change (#1)\n${MANUAL_CONTENT_END_MARKER}`,
    )

    const existingDraft = release({
      id: 'draft-1',
      tagName: 'v1.0.1',
      draft: true,
      body: `## Summary\n\nHand-written intro.\n\n${created.releasePayload.body}\n\n## Checklist\n- [ ] Ship it`,
    })
    const updateForge = adapter({
      draftReleases: true,
      releases: [release({ tagName: 'v1.0.0' }), existingDraft],
    })
    vi.mocked(updateForge.findChanges).mockResolvedValue({
      commits: [],
      newContributorLogins: new Set<string>(),
      pullRequests: [
        { number: 1, title: 'First change' },
        { number: 2, title: 'Second change' },
      ],
    })

    const expectedBody = [
      '## Summary',
      '',
      'Hand-written intro.',
      '',
      MANUAL_CONTENT_START_MARKER,
      '## Changes',
      '',
      '* First change (#1)',
      '* Second change (#2)',
      MANUAL_CONTENT_END_MARKER,
      '',
      '## Checklist',
      '- [ ] Ship it',
    ].join('\n')

    const dryRunResult = await draftRelease({
      adapter: updateForge,
      config,
      input: { publish: false, dryRun: true },
      logger,
      repository,
    })
    expect(dryRunResult.plan.action).toBe('dry-run')
    expect(dryRunResult.releasePayload.body).toBe(expectedBody)
    expect(updateForge.updateRelease).not.toHaveBeenCalled()

    const updated = await draftRelease({
      adapter: updateForge,
      config,
      input: { publish: false },
      logger,
      repository,
    })
    expect(updated.plan.action).toBe('update')
    expect(updated.releasePayload.body).toBe(expectedBody)
    expect(updateForge.updateRelease).toHaveBeenCalledWith(
      expect.objectContaining({
        release: existingDraft,
        payload: expect.objectContaining({ body: expectedBody }),
      }),
    )
  })

  it('preserves manual prose when updating an existing tagged release on no-draft forges (GitLab)', async () => {
    const config = mergeInputAndConfig({
      config: configSchema.assert({
        commitish: 'main',
        template: '$CHANGES',
        'change-template': '* $CHANGE_TITLE (#$PR_NUMBER)',
        'preserve-manual-content': true,
      }),
      input: {},
      logger,
    })
    const existingTagged = release({
      id: 'v2.0.0',
      tagName: 'v2.0.0',
      draft: false,
      createdAt: '2026-02-01T00:00:00Z',
      body: `Top note\n\n${MANUAL_CONTENT_START_MARKER}\n* Old MR (#1)\n${MANUAL_CONTENT_END_MARKER}\n\nBottom note`,
    })
    const forge = adapter({
      draftReleases: false,
      releases: [release({ tagName: 'v1.0.0' }), existingTagged],
    })
    vi.mocked(forge.findChanges).mockResolvedValue({
      commits: [],
      newContributorLogins: new Set<string>(),
      pullRequests: [{ number: 3, title: 'Updated MR' }],
    })

    const expectedBody = `Top note\n\n${MANUAL_CONTENT_START_MARKER}\n* Updated MR (#3)\n${MANUAL_CONTENT_END_MARKER}\n\nBottom note`

    const dryRun = await draftRelease({
      adapter: forge,
      config,
      input: { publish: false, tag: 'v2.0.0' },
      logger,
      repository,
    })
    expect(dryRun.plan.action).toBe('dry-run')
    expect(dryRun.releasePayload.body).toBe(expectedBody)

    const published = await draftRelease({
      adapter: forge,
      config,
      input: { publish: true, tag: 'v2.0.0' },
      logger,
      repository,
    })
    expect(published.plan.action).toBe('update')
    expect(published.releasePayload.body).toBe(expectedBody)
    expect(forge.updateRelease).toHaveBeenCalledWith(
      expect.objectContaining({
        release: existingTagged,
        payload: expect.objectContaining({ body: expectedBody }),
      }),
    )
  })
})
