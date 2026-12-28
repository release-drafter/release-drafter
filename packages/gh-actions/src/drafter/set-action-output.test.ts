import * as core from '@actions/core'
import {
  configSchema,
  draftRelease,
  type ForgeAdapter,
  mergeInputAndConfig,
  noopLogger,
} from '@release-drafter/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { setActionOutput } from './set-action-output.ts'

describe('Drafter action outputs', () => {
  it('preserves the complete output contract from a normalized core result', () => {
    setActionOutput({
      labels: ['api/user', 'feature'],
      pullRequests: [2, 10],
      issues: [12, 34],
      plan: {
        action: 'create',
        releasePayload: {
          name: 'computed name',
          tag: 'v2.3.4',
          body: 'release body',
          targetCommitish: 'main',
          prerelease: false,
          makeLatest: true,
          draft: true,
          resolvedVersion: '2.3.4',
          majorVersion: '2',
          minorVersion: '3',
          patchVersion: '4',
        },
      },
      release: {
        id: 42,
        name: 'created name',
        tagName: 'v2.3.4',
        url: 'https://github.test/releases/42',
        uploadUrl: 'https://uploads.github.test/releases/42/assets',
      },
      releasePayload: {
        name: 'computed name',
        tag: 'v2.3.4',
        body: 'release body',
        targetCommitish: 'main',
        prerelease: false,
        makeLatest: true,
        draft: true,
        resolvedVersion: '2.3.4',
        majorVersion: '2',
        minorVersion: '3',
        patchVersion: '4',
      },
    })

    expect(vi.mocked(core.setOutput).mock.calls).toEqual([
      ['id', '42'],
      ['html_url', 'https://github.test/releases/42'],
      ['upload_url', 'https://uploads.github.test/releases/42/assets'],
      ['tag_name', 'v2.3.4'],
      ['name', 'created name'],
      ['resolved_version', '2.3.4'],
      ['major_version', '2'],
      ['minor_version', '3'],
      ['patch_version', '4'],
      ['body', 'release body'],
      ['labels', '["api/user","feature"]'],
      ['pull_requests', '[2,10]'],
      ['issues', '[12,34]'],
    ])
  })
  it('sets empty JSON arrays in dry-run mode without a persisted release', () => {
    const releasePayload = {
      name: 'v1.0.0',
      tag: 'v1.0.0',
      body: '',
      targetCommitish: 'main',
      prerelease: false,
      makeLatest: true,
      draft: true,
    }
    setActionOutput({
      plan: { action: 'dry-run', releasePayload },
      releasePayload,
      labels: [],
      pullRequests: [],
      issues: [],
    })
    expect(core.setOutput).toHaveBeenCalledWith('labels', '[]')
    expect(core.setOutput).toHaveBeenCalledWith('pull_requests', '[]')
    expect(core.setOutput).toHaveBeenCalledWith('issues', '[]')
  })

  it('serializes labels from standalone closed issues with empty pull_requests', async () => {
    const adapter: ForgeAdapter = {
      capabilities: { draftReleases: true, issues: true },
      listReleases: async () => [
        {
          id: 1,
          tagName: 'v1.0.0',
          publishedAt: '2026-01-01T00:00:00Z',
          draft: false,
        },
      ],
      findChanges: async () => ({
        commits: [],
        pullRequests: [],
        issues: [
          {
            number: 501,
            title: 'feat: standalone issue',
            closedAt: '2026-01-05T00:00:00Z',
            repository: 'owner/repo',
            labels: ['enhancement', 'triage'],
          },
        ],
        newContributorLogins: new Set(),
      }),
      resolveCommitish: async () => 'main',
      createRelease: async () => ({ id: 2, tagName: 'v1.1.0', draft: true }),
      updateRelease: async () => ({ id: 2, tagName: 'v1.1.0', draft: true }),
    }
    const config = mergeInputAndConfig({
      config: configSchema.assert({
        template: '$CHANGES',
        'include-issues': true,
        categories: [
          {
            title: 'Features',
            'semver-increment': 'minor',
            when: { label: 'enhancement' },
          },
        ],
      }),
      input: {},
      defaultCommitish: 'main',
      logger: noopLogger,
    })

    const result = await draftRelease({
      adapter,
      config,
      input: { publish: false, dryRun: true },
      logger: noopLogger,
      repository: {
        owner: 'owner',
        name: 'repo',
        serverUrl: 'https://github.com',
      },
    })
    setActionOutput(result)

    expect(core.setOutput).toHaveBeenCalledWith('labels', '["enhancement"]')
    expect(core.setOutput).toHaveBeenCalledWith('pull_requests', '[]')
    expect(core.setOutput).toHaveBeenCalledWith('issues', '[501]')
  })
})
