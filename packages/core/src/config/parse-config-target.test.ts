import { describe, expect, it } from 'vite-plus/test'
import { type ConfigTarget, parseConfigTarget } from './parse-config-target.ts'

const SERVER_URL = 'https://github.com'

const repo = (owner: string, name: string) => ({
  owner,
  name,
  serverUrl: SERVER_URL,
})

const testSuites: Array<{
  input: [string, Pick<ConfigTarget, 'ref' | 'repository'>]
  expected: Omit<ConfigTarget, 'repository'> & {
    repository: ConfigTarget['repository']
  }
  suiteName: string
}> = [
  {
    suiteName: 'basic github target',
    input: [
      'release-drafter.yml',
      { repository: repo('cchanche', 'hello-world'), ref: 'main' },
    ],
    expected: {
      scheme: 'github',
      path: 'release-drafter.yml',
      ref: 'main',
      repository: repo('cchanche', 'hello-world'),
    },
  },
  {
    suiteName: 'github target with explicit github: scheme',
    input: [
      'github:release-drafter.yml',
      { repository: repo('cchanche', 'hello-world'), ref: 'main' },
    ],
    expected: {
      scheme: 'github',
      path: 'release-drafter.yml',
      ref: 'main',
      repository: repo('cchanche', 'hello-world'),
    },
  },
  {
    suiteName: 'github target with repo specifier',
    input: [
      'github:bye-world:release-drafter.yml',
      { repository: repo('cchanche', 'hello-world'), ref: 'main' },
    ],
    expected: {
      scheme: 'github',
      path: 'release-drafter.yml',
      ref: undefined,
      repository: repo('cchanche', 'bye-world'),
    },
  },
  {
    suiteName: 'github target with repo specifier and no explicit ref',
    input: [
      'github:bye-world:release-drafter.yml',
      {
        repository: repo('cchanche', 'hello-world'),
        ref: 'feature/destroyer-of-worlds',
      },
    ],
    expected: {
      scheme: 'github',
      path: 'release-drafter.yml',
      ref: undefined,
      repository: repo('cchanche', 'bye-world'),
    },
  },
  {
    suiteName: 'github target with repo and ref specifiers',
    input: [
      'github:bye-world:release-drafter.yml@main',
      {
        repository: repo('cchanche', 'hello-world'),
        ref: 'feature/destroyer-of-worlds',
      },
    ],
    expected: {
      scheme: 'github',
      path: 'release-drafter.yml',
      ref: 'main',
      repository: repo('cchanche', 'bye-world'),
    },
  },
  {
    suiteName:
      'github target with repo and ref specifiers, no explicit github: scheme',
    input: [
      'bye-world:release-drafter.yml@main',
      {
        repository: repo('cchanche', 'hello-world'),
        ref: 'feature/destroyer-of-worlds',
      },
    ],
    expected: {
      scheme: 'github',
      path: 'release-drafter.yml',
      ref: 'main',
      repository: repo('cchanche', 'bye-world'),
    },
  },
  {
    suiteName: 'github target with owner/repo specifier',
    input: [
      'worlds/bye-world:release-drafter.yml',
      {
        repository: repo('cchanche', 'hello-world'),
        ref: 'feature/destroyer-of-worlds',
      },
    ],
    expected: {
      scheme: 'github',
      path: 'release-drafter.yml',
      ref: undefined,
      repository: repo('worlds', 'bye-world'),
    },
  },
  {
    suiteName: 'github target with owner/repo, filepath, and ref',
    input: [
      'worlds/bye-world:release-drafter.yml@main',
      {
        repository: repo('cchanche', 'hello-world'),
        ref: 'feature/destroyer-of-worlds',
      },
    ],
    expected: {
      scheme: 'github',
      path: 'release-drafter.yml',
      ref: 'main',
      repository: repo('worlds', 'bye-world'),
    },
  },
  {
    suiteName: 'different config name',
    input: [
      'alternative-config-name.json',
      {
        repository: repo('cchanche', 'hello-world'),
        ref: 'feature/destroyer-of-worlds',
      },
    ],
    expected: {
      scheme: 'github',
      path: 'alternative-config-name.json',
      ref: 'feature/destroyer-of-worlds',
      repository: repo('cchanche', 'hello-world'),
    },
  },
  {
    suiteName: 'file scheme',
    input: [
      'file:conf.yaml',
      {
        repository: repo('does', 'not'),
        ref: 'matter',
      },
    ],
    expected: {
      scheme: 'file',
      path: 'conf.yaml',
      ref: 'matter',
      repository: repo('does', 'not'),
    },
  },
  {
    suiteName: 'repo-only without colon (owner/repo)',
    input: [
      'ansible/team-devtools',
      { repository: repo('cchanche', 'hello-world'), ref: 'main' },
    ],
    expected: {
      scheme: 'github',
      path: '',
      ref: undefined,
      repository: repo('ansible', 'team-devtools'),
    },
  },
  {
    suiteName: 'repo-only without colon (repo)',
    input: [
      'team-devtools',
      { repository: repo('cchanche', 'hello-world'), ref: 'main' },
    ],
    expected: {
      scheme: 'github',
      path: '',
      ref: undefined,
      repository: repo('cchanche', 'team-devtools'),
    },
  },
  {
    suiteName: 'repo-only without colon with ref (owner/repo@ref)',
    input: [
      'ansible/team-devtools@v2',
      { repository: repo('cchanche', 'hello-world'), ref: 'main' },
    ],
    expected: {
      scheme: 'github',
      path: '',
      ref: 'v2',
      repository: repo('ansible', 'team-devtools'),
    },
  },
  {
    suiteName: 'repo-only with colon and no filepath',
    input: [
      'ansible/team-devtools:',
      { repository: repo('cchanche', 'hello-world'), ref: 'main' },
    ],
    expected: {
      scheme: 'github',
      path: '',
      ref: undefined,
      repository: repo('ansible', 'team-devtools'),
    },
  },
  {
    suiteName: 'repo-only with explicit github: scheme (owner/repo)',
    input: [
      'github:ansible/team-devtools',
      { repository: repo('cchanche', 'hello-world'), ref: 'main' },
    ],
    expected: {
      scheme: 'github',
      path: '',
      ref: undefined,
      repository: repo('ansible', 'team-devtools'),
    },
  },
  {
    suiteName: 'repo-only without owner with ref (repo@ref)',
    input: [
      'team-devtools@v2',
      { repository: repo('cchanche', 'hello-world'), ref: 'main' },
    ],
    expected: {
      scheme: 'github',
      path: '',
      ref: 'v2',
      repository: repo('cchanche', 'team-devtools'),
    },
  },
  {
    suiteName: 'repo-only .github special repo',
    input: [
      '.github',
      {
        repository: repo('jenkinsci', 'azure-credentials-plugin'),
        ref: 'main',
      },
    ],
    expected: {
      scheme: 'github',
      path: '',
      ref: undefined,
      repository: repo('jenkinsci', '.github'),
    },
  },
  {
    suiteName: 'repo-only owner/.github special repo',
    input: [
      'jenkinsci/.github',
      { repository: repo('octocat', 'hello-world'), ref: 'main' },
    ],
    expected: {
      scheme: 'github',
      path: '',
      ref: undefined,
      repository: repo('jenkinsci', '.github'),
    },
  },
  {
    suiteName: 'repo-only with colon, ref, and no filepath',
    input: [
      'ansible/team-devtools:@main',
      { repository: repo('cchanche', 'hello-world'), ref: 'develop' },
    ],
    expected: {
      scheme: 'github',
      path: '',
      ref: 'main',
      repository: repo('ansible', 'team-devtools'),
    },
  },
  {
    suiteName: 'repo-only with explicit github: scheme and trailing colon',
    input: [
      'github:ansible/team-devtools:',
      { repository: repo('cchanche', 'hello-world'), ref: 'main' },
    ],
    expected: {
      scheme: 'github',
      path: '',
      ref: undefined,
      repository: repo('ansible', 'team-devtools'),
    },
  },
  {
    suiteName: 'repo and filepath',
    input: [
      'hello:world',
      {
        repository: repo('does', 'not'),
        ref: 'matter',
      },
    ],
    expected: {
      scheme: 'github',
      path: 'world',
      ref: undefined,
      repository: repo('does', 'hello'),
    },
  },
  {
    suiteName: 'github target strips refs/heads/ from inherited context.ref',
    input: [
      'release-drafter.yml',
      {
        repository: repo('cchanche', 'hello-world'),
        ref: 'refs/heads/main',
      },
    ],
    expected: {
      scheme: 'github',
      path: 'release-drafter.yml',
      ref: 'main',
      repository: repo('cchanche', 'hello-world'),
    },
  },
  {
    suiteName: 'file target strips refs/heads/ from inherited context.ref',
    input: [
      'file:release-drafter.yml',
      {
        repository: repo('cchanche', 'hello-world'),
        ref: 'refs/heads/main',
      },
    ],
    expected: {
      scheme: 'file',
      path: 'release-drafter.yml',
      ref: 'main',
      repository: repo('cchanche', 'hello-world'),
    },
  },
]

const invalidCases: Array<{
  suiteName: string
  target: string
  message: string
}> = [
  {
    suiteName: 'file scheme with @ (invalid)',
    target: 'file:conf.yaml@main',
    message: 'Local targets cannot contain repository or ref specifiers.',
  },
  {
    suiteName: 'invalid string with only specifiers',
    target: ':@',
    message: 'The repository specifier is missing.',
  },
  {
    suiteName: 'invalid string with too many specifiers',
    target: 'for:those:who:come:after',
    message: '":" may be specified at most once.',
  },
  {
    suiteName: 'blob URL with mismatched scheme (http vs https)',
    target: 'http://github.com/does/not/blob/main/.github/release-drafter.yml',
    message: 'The URL origin does not match the repository server.',
  },
  {
    suiteName: 'blob URL with mismatched host',
    target:
      'https://example.com/does/not/blob/main/.github/release-drafter.yml',
    message: 'The URL origin does not match the repository server.',
  },
]

describe('parse a config target', () => {
  testSuites.forEach(({ input, expected, suiteName }) => {
    it(`${suiteName}`, () => {
      expect(parseConfigTarget(...input)).toMatchObject(expected)
    })
  })

  invalidCases.forEach(({ suiteName, target, message }) => {
    it(`${suiteName}`, () => {
      expect(() =>
        parseConfigTarget(target, {
          repository: repo('does', 'not'),
          ref: 'matter',
        }),
      ).toThrow(message)
    })
  })
})
