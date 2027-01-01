import type { ConfigTarget } from '@release-drafter/core'
import { describe, expect, it } from 'vite-plus/test'
import { ConfigError } from './config-error.ts'

const target: ConfigTarget = {
  scheme: 'github',
  path: '.github/release-drafter.yml',
  repository: {
    owner: 'acme',
    name: 'widgets',
    serverUrl: 'https://github.com',
  },
  ref: 'main',
}

const repo = { owner: 'acme', repo: 'widgets' }

describe('config error annotations', () => {
  it('attaches a same-repository error to its source location', () => {
    expect(
      new ConfigError('invalid', [target], { line: 3, col: 2 }).annotation(
        repo,
        'main',
      ),
    ).toEqual({
      title: 'Invalid Release Drafter configuration',
      file: target.path,
      startLine: 3,
      startColumn: 2,
    })
  })

  it('does not attach external or merged config errors to a local file', () => {
    const external: ConfigTarget = {
      ...target,
      repository: {
        owner: 'acme',
        name: '.github',
        serverUrl: 'https://github.com',
      },
    }
    for (const sources of [
      [external],
      [target, external],
      [{ ...target, ref: 'v1' }],
    ]) {
      expect(
        new ConfigError('invalid', sources, { line: 3, col: 2 }).annotation(
          repo,
          'main',
        ),
      ).toEqual({ title: 'Invalid Release Drafter configuration' })
    }
  })

  it('attaches a checked-out local file without requiring a repository match', () => {
    expect(
      new ConfigError('invalid', [{ ...target, scheme: 'file' }]).annotation(
        {
          owner: 'another',
          repo: 'repo',
        },
        'main',
      ).file,
    ).toBe(target.path)
  })
})
