import { describe, expect, it, vi } from 'vite-plus/test'
import { configSchema, mergeInputAndConfig } from './config/index.ts'
import {
  evaluatePullRequest,
  projectPullRequestValidationCategories,
} from './pull-request-validation.ts'
import type { ParsedConfig } from './types.ts'

const logger = {
  debug: vi.fn<(message: string) => void>(),
  info: vi.fn<(message: string) => void>(),
  warning: vi.fn<(message: string | Error) => void>(),
  error: vi.fn<(message: string | Error) => void>(),
}

const categories = (value: unknown[]): ParsedConfig['categories'] =>
  mergeInputAndConfig({
    config: configSchema.assert({ categories: value }),
    input: {},
    defaultCommitish: 'main',
    logger,
  }).categories

describe('pull request validation', () => {
  it('accepts a title matching a conventional changelog category', () => {
    expect(
      evaluatePullRequest(
        { title: 'feat(api): add search' },
        categories([
          {
            title: 'Features',
            when: { conventional: { type: 'feat', scope: 'api' } },
          },
        ]),
      ),
    ).toEqual({
      valid: true,
      skipped: false,
      selectedCategoryCount: 1,
      labels: [],
    })
  })

  it('rejects a non-conventional or unmatched title', () => {
    expect(
      evaluatePullRequest(
        { title: 'Add search' },
        categories([
          { title: 'Features', when: { conventional: { type: 'feat' } } },
        ]),
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })
  })

  it('rejects a match that selects only an unconditional fallback', () => {
    expect(
      evaluatePullRequest(
        { title: 'Add search' },
        categories([
          { title: 'Features', when: { conventional: { type: 'feat' } } },
          { title: 'Other' },
        ]),
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 1,
      labels: [],
    })
  })

  it('passes an excluded pull request as skipped before projection', () => {
    expect(
      evaluatePullRequest(
        { title: 'not conventional', labels: ['skip-changelog'] },
        categories([
          { type: 'pre-exclude', when: { label: 'skip-changelog' } },
          { title: 'Features', when: { conventional: true } },
        ]),
      ),
    ).toEqual({ valid: true, skipped: true, labels: ['skip-changelog'] })
  })

  it('does not use paths to qualify a conventional title', () => {
    const parsed = categories([
      {
        title: 'Documentation',
        when: { conventional: { type: 'docs' }, paths: ['docs/**'] },
      },
    ])
    expect(
      evaluatePullRequest(
        { title: 'docs: update guide', changedFiles: ['src/index.ts'] },
        parsed,
      ).valid,
    ).toBe(true)
    expect(
      evaluatePullRequest(
        { title: 'docs: update guide', changedFiles: ['docs/guide.md'] },
        parsed,
      ).valid,
    ).toBe(true)
  })

  it('accepts a configured label without a conventional title', () => {
    const parsed = categories([
      {
        title: 'Features',
        when: { label: 'feature' },
      },
    ])
    expect(
      evaluatePullRequest({ title: 'Add search', labels: ['feature'] }, parsed)
        .valid,
    ).toBe(true)
  })

  it('requires title and label predicates from the same condition', () => {
    const parsed = categories([
      {
        title: 'Approved features',
        when: { conventional: { type: 'feat' }, label: 'approved' },
      },
    ])
    expect(
      evaluatePullRequest(
        { title: 'feat: add search', labels: ['approved'] },
        parsed,
      ).valid,
    ).toBe(true)
    expect(
      evaluatePullRequest({ title: 'feat: add search', labels: [] }, parsed)
        .valid,
    ).toBe(false)
  })

  it('reports labels from projected conditions but drops path-only conditions', () => {
    const parsed = categories([
      { title: 'Features', when: { label: 'feature', path: 'src/**' } },
      { title: 'Path only', when: { path: 'docs/**' }, exclusive: false },
    ])
    expect(
      evaluatePullRequest({ labels: ['feature', 'unrelated'] }, parsed).labels,
    ).toEqual(['feature'])
  })

  it('does not report a configured label when its compound title condition fails', () => {
    const parsed = categories([
      {
        title: 'Features',
        when: {
          label: 'feature',
          conventional: { type: 'feat' },
        },
      },
    ])
    expect(
      evaluatePullRequest({ title: 'fix: user', labels: ['feature'] }, parsed)
        .labels,
    ).toEqual([])
  })

  it('reports only prefilter matches when a PR is skipped', () => {
    const parsed = categories([
      { type: 'pre-include', when: { label: 'ready' } },
      { type: 'pre-exclude', when: { label: 'skip' } },
      { title: 'Features', when: { label: 'feature' } },
    ])
    expect(
      evaluatePullRequest(
        { labels: ['ready', 'skip', 'feature', 'unrelated'] },
        parsed,
      ),
    ).toEqual({ valid: true, skipped: true, labels: ['ready', 'skip'] })
    expect(
      evaluatePullRequest({ labels: ['skip', 'feature'] }, parsed),
    ).toEqual({ valid: true, skipped: true, labels: [] })
  })

  it('drops path-only branches', () => {
    const parsed = categories([
      { title: 'Path only', when: { path: 'docs/**' } },
      { title: 'Features', when: { conventional: { type: 'feat' } } },
    ])

    expect(projectPullRequestValidationCategories(parsed)).toEqual([
      expect.objectContaining({ title: 'Features' }),
    ])
    expect(
      evaluatePullRequest(
        { title: 'invalid', changedFiles: ['docs/guide.md'] },
        parsed,
      ).valid,
    ).toBe(false)
  })

  it('accepts a conventional version-resolver category', () => {
    expect(
      evaluatePullRequest(
        { title: 'fix: avoid crash' },
        categories([
          {
            type: 'version-resolver',
            'semver-increment': 'patch',
            when: { conventional: { type: 'fix' } },
          },
        ]),
      ).valid,
    ).toBe(true)
  })

  it('respects exclude-label and exclude-labels without reporting excluded labels', () => {
    const parsed = categories([
      {
        title: 'Minor',
        when: { label: 'minor', 'exclude-label': 'dependencies' },
      },
      {
        title: 'Features',
        when: {
          conventional: { type: 'feat' },
          'exclude-labels': ['dependencies', 'bot'],
          'exclude-labels-mode': 'all',
        },
      },
    ])

    expect(
      evaluatePullRequest(
        { title: 'Update lib', labels: ['minor', 'dependencies'] },
        parsed,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })

    expect(
      evaluatePullRequest({ title: 'Update lib', labels: ['minor'] }, parsed),
    ).toEqual({
      valid: true,
      skipped: false,
      selectedCategoryCount: 1,
      labels: ['minor'],
    })

    expect(
      evaluatePullRequest(
        { title: 'feat: bump', labels: ['dependencies'] },
        parsed,
      ),
    ).toEqual({
      valid: true,
      skipped: false,
      selectedCategoryCount: 1,
      labels: [],
    })

    expect(
      evaluatePullRequest(
        { title: 'feat: bump', labels: ['dependencies', 'bot'] },
        parsed,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })
  })

  it('evaluates exclude-only conditions accurately when no path predicate is present', () => {
    const parsed = categories([
      {
        title: 'Non-dependency changes',
        when: { 'exclude-label': 'dependencies' },
      },
    ])

    expect(
      evaluatePullRequest({ title: 'Anything', labels: [] }, parsed),
    ).toEqual({
      valid: true,
      skipped: false,
      selectedCategoryCount: 1,
      labels: [],
    })

    expect(
      evaluatePullRequest(
        { title: 'Anything', labels: ['dependencies'] },
        parsed,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })
  })

  it('drops path-gated exclude-only conditions so they do not falsely match or skip PRs', () => {
    const parsed = categories([
      {
        type: 'pre-exclude',
        when: { path: 'docs/**', 'exclude-label': 'important' },
      },
      {
        title: 'Docs',
        when: { path: 'docs/**', 'exclude-label': 'dependencies' },
      },
      {
        title: 'Features',
        when: { conventional: { type: 'feat' } },
      },
    ])

    expect(projectPullRequestValidationCategories(parsed)).toEqual([
      expect.objectContaining({ title: 'Features' }),
    ])

    expect(
      evaluatePullRequest({ title: 'bad title', labels: [] }, parsed),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })

    expect(
      evaluatePullRequest({ title: 'feat: valid', labels: [] }, parsed),
    ).toEqual({
      valid: true,
      skipped: false,
      selectedCategoryCount: 1,
      labels: [],
    })
  })

  it('honors exclude-label inside pre-exclude categories', () => {
    const parsed = categories([
      {
        type: 'pre-exclude',
        when: { label: 'bot', 'exclude-label': 'release-note' },
      },
      { title: 'Features', when: { conventional: { type: 'feat' } } },
    ])

    expect(
      evaluatePullRequest({ title: 'bad title', labels: ['bot'] }, parsed),
    ).toEqual({ valid: true, skipped: true, labels: ['bot'] })

    expect(
      evaluatePullRequest(
        { title: 'bad title', labels: ['bot', 'release-note'] },
        parsed,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })
  })

  it('accepts wildcard and regex label conditions and reports actual matched PR labels', () => {
    const parsed = categories([
      {
        title: 'UI & Area',
        when: { labels: ['ui/*', '/^area\\//i'], 'labels-mode': 'all' },
      },
    ])

    expect(
      evaluatePullRequest(
        {
          title: 'Update modal',
          labels: ['ui/modal', 'Area/Web', 'unrelated'],
        },
        parsed,
      ),
    ).toEqual({
      valid: true,
      skipped: false,
      selectedCategoryCount: 1,
      labels: ['Area/Web', 'ui/modal'],
    })

    expect(
      evaluatePullRequest(
        { title: 'Update modal', labels: ['ui/modal'] },
        parsed,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })
  })

  it('skips PRs matching wildcard pre-exclude labels and reports actual matched labels', () => {
    const parsed = categories([
      { type: 'pre-exclude', when: { label: 'skip/*' } },
      { title: 'Features', when: { conventional: true } },
    ])

    expect(
      evaluatePullRequest(
        { title: 'not conventional', labels: ['skip/changelog', 'ui/button'] },
        parsed,
      ),
    ).toEqual({ valid: true, skipped: true, labels: ['skip/changelog'] })
  })

  it('respects wildcard and regex exclude-labels in pull request validation', () => {
    const parsed = categories([
      {
        title: 'UI',
        when: { label: 'ui/*', 'exclude-labels': ['deps/*', '/^bot\\//i'] },
      },
    ])

    expect(
      evaluatePullRequest(
        { title: 'Update button', labels: ['ui/button', 'deps/npm'] },
        parsed,
      ),
    ).toEqual({
      valid: false,
      skipped: false,
      selectedCategoryCount: 0,
      labels: [],
    })

    expect(
      evaluatePullRequest(
        { title: 'Update button', labels: ['ui/button'] },
        parsed,
      ),
    ).toEqual({
      valid: true,
      skipped: false,
      selectedCategoryCount: 1,
      labels: ['ui/button'],
    })
  })
})
