import { describe, expect, it } from 'vite-plus/test'
import {
  type ConfigTarget,
  normalizeRepositoryPath,
} from './parse-config-target.ts'

const target = (
  path: string,
  owner = 'cchanche',
  name = 'proj',
  ref = 'main',
): ConfigTarget => ({
  scheme: 'github',
  path,
  ref,
  repository: { owner, name, serverUrl: 'https://github.com' },
})

const validCases: Array<{
  input: [ConfigTarget, (ConfigTarget | undefined)?]
  expected: string
}> = [
  {
    input: [target('release-drafter.yml'), undefined],
    expected: '.github/release-drafter.yml',
  },
  {
    input: [target('/src/../configs/release-drafter.yml'), undefined],
    expected: 'configs/release-drafter.yml',
  },
  {
    input: [target('../configs/release-drafter.yml'), undefined],
    expected: 'configs/release-drafter.yml',
  },
  {
    input: [target('release-drafter.yml'), target('src/config.yml')],
    expected: 'src/release-drafter.yml',
  },
  {
    input: [target('/absolute/path/to/file.yml'), undefined],
    expected: 'absolute/path/to/file.yml',
  },
  {
    input: [target('../relative/../file.yml'), target('with/a/parent.yaml')],
    expected: 'with/file.yml',
  },
  {
    input: [target('/absolute/path.yaml'), target('with/a/parent.yaml')],
    expected: 'absolute/path.yaml',
  },
  {
    input: [
      target('./here-nearby.json', 'cchanche', 'proj', 'v6'),
      target('with/a/parent.yaml'),
    ],
    expected: '.github/here-nearby.json',
  },
  {
    input: [
      target('./here-nearby.json'),
      target('with/a/parent.yaml', 'torvalds', 'proj'),
    ],
    expected: '.github/here-nearby.json',
  },
  {
    input: [
      target('./here-nearby.json'),
      target('with/a/parent.yaml', 'cchanche', 'project'),
    ],
    expected: '.github/here-nearby.json',
  },
  {
    input: [target('./here-nearby.json'), target('with/a/parent.yaml')],
    expected: 'with/a/here-nearby.json',
  },
  {
    input: [
      target('.github/release-drafter.yml', 'ansible', 'team-devtools'),
      target('.github/release-drafter.yml'),
    ],
    expected: '.github/release-drafter.yml',
  },
  {
    input: [
      target('.github/custom-drafter.yml', 'ansible', 'team-devtools'),
      target('.github/release-drafter.yml'),
    ],
    expected: '.github/custom-drafter.yml',
  },
  {
    input: [
      target('.github/release-drafter.yml', 'ansible', 'team-devtools'),
      undefined,
    ],
    expected: '.github/release-drafter.yml',
  },
  {
    input: [target('./.github/release-drafter.yml'), undefined],
    expected: '.github/release-drafter.yml',
  },
  {
    input: [target('base.yml'), target('.github\\sub\\child.yml')],
    expected: '.github/sub/base.yml',
  },
]

describe('normalizeRepositoryPath', () => {
  validCases.forEach(({ input, expected }) => {
    it(`should normalize to ${JSON.stringify(expected)}`, () => {
      expect(normalizeRepositoryPath(...input)).toBe(expected)
    })
  })

  it('rejects relative paths that escape the repository root', () => {
    expect(() =>
      normalizeRepositoryPath(
        target('../very_long_relative/../../../file.yml'),
        target('with/a/parent.yaml'),
      ),
    ).toThrow('Repository config path escapes the repository')
  })
})
