import { context } from '#gh-actions/common/context.ts'
import { describe, expect, it } from 'vite-plus/test'
import { runCheckPr } from '#tests/helpers/index.ts'
import { mockContext, mocks } from '#tests/mocks/index.ts'

describe('check-pr e2e', () => {
  it('loads composed configuration, fails an invalid PR, outputs labels and performs no writes', async () => {
    await mockContext('pull_request-synchronize')
    mocks.config.mockReturnValue('config-check-pr')
    mocks.getContextsConfigWasFetchedFrom.mockReturnValue([
      {
        filepath: '.github/release-drafter.yml',
        scheme: 'github',
        ref: undefined,
        repo: { owner: 'release-drafter', repo: 'release-drafter' },
      },
      {
        filepath: '.github/release-drafter-base.yml',
        scheme: 'github',
        ref: 'main',
        repo: { owner: 'release-drafter', repo: '.github' },
      },
    ])

    await runCheckPr()

    expect(mocks.core.setFailed).toHaveBeenCalledWith(
      expect.stringContaining('pull request #1475'),
    )
    expect(mocks.core.setOutput).toHaveBeenCalledWith('labels', '[]')
    expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
    expect(mocks.postReleaseBody).not.toHaveBeenCalled()
    expect(mocks.patchReleaseBody).not.toHaveBeenCalled()
    expect(mocks.core.info).toHaveBeenCalledWith(
      expect.stringContaining('release-drafter-base.yml@main'),
    )
  })

  it('passes a matching PR and outputs matched base-configuration labels without writes', async () => {
    await mockContext('pull_request-synchronize')
    ;(
      context.payload.pull_request as {
        title: string
        labels: Array<{ name: string }>
      }
    ).title = 'feat: add check-pr coverage'
    mocks.config.mockReturnValue('config-check-pr')

    await runCheckPr()

    expect(mocks.core.setFailed).not.toHaveBeenCalled()
    expect(mocks.core.setOutput).toHaveBeenCalledWith('labels', '[]')
    expect(mocks.postPrLabelsBody).not.toHaveBeenCalled()
    expect(mocks.postReleaseBody).not.toHaveBeenCalled()
  })

  it('passes and logs skip status for an excluded pull request', async () => {
    await mockContext('pull_request-synchronize')
    ;(
      context.payload.pull_request as {
        title: string
        labels: Array<{ name: string }>
      }
    ).labels = [{ name: 'skip-changelog' }]
    mocks.config.mockReturnValue('config-with-exclude-labels')

    await runCheckPr()

    expect(mocks.core.setFailed).not.toHaveBeenCalled()
    expect(mocks.core.info).toHaveBeenCalledWith(
      expect.stringContaining('skipping excluded pull request #1475'),
    )
    expect(mocks.postReleaseBody).not.toHaveBeenCalled()
  })
})
