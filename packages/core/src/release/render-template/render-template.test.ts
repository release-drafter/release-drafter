import { describe, expect, it } from 'vite-plus/test'
import { hasTemplateVariable, renderTemplate } from './index.ts'

describe('render template', () => {
  it('substitutes known variables while preserving unknown variables and literal underscores', () => {
    expect(renderTemplate({ template: '$A', object: { $A: 'B' } })).toBe('B')
    expect(
      renderTemplate({
        template: '$MAJOR.$MINOR.$PATCH',
        object: { $MAJOR: 1, $MINOR: 0, $PATCH: 0 },
      }),
    ).toBe('1.0.0')
    expect(
      renderTemplate({
        template: '$MAJOR_$MINOR_$PATCH_ $UNKNOWN_',
        object: { $MAJOR: 1, $MINOR: 3, $PATCH: 0 },
      }),
    ).toBe('1_3_0_ $UNKNOWN_')
    expect(
      renderTemplate({
        template: '# v$NEXT_PATCH_VERSION\n## CHANGES\n\n$CHANGES\n',
        object: { $CHANGES: 'NO CHANGES' },
      }),
    ).toBe('# v$NEXT_PATCH_VERSION\n## CHANGES\n\nNO CHANGES\n')
  })

  it('applies single, chained, overlapping, and multiline custom replacers in order', () => {
    for (const { template, replacers, expected } of [
      {
        template: 'This is my body JENKINS-1234 JENKINS-1234 JENKINS-1234',
        replacers: [
          {
            search: /\bJENKINS-(\d+)\b/g,
            replace:
              '[https://issues.jenkins-ci.org/browse/JENKINS-$1](JENKINS-$1)',
          },
        ],
        expected:
          'This is my body [https://issues.jenkins-ci.org/browse/JENKINS-1234](JENKINS-1234) [https://issues.jenkins-ci.org/browse/JENKINS-1234](JENKINS-1234) [https://issues.jenkins-ci.org/browse/JENKINS-1234](JENKINS-1234)',
      },
      {
        template: 'This is my body JENKINS-1234',
        replacers: [{ search: /JENKINS/g, replace: 'heyyyyyyy' }],
        expected: 'This is my body heyyyyyyy-1234',
      },
      {
        template: 'This is my body JENKINS-1234',
        replacers: [
          { search: /JENKINS/g, replace: 'heyyyyyyy' },
          { search: /heyyyyyyy/g, replace: 'something else' },
        ],
        expected: 'This is my body something else-1234',
      },
      {
        template: 'This is my body [JENKINS-1234] JENKINS-456',
        replacers: [
          {
            search: /\bJENKINS-(\d+)\b/g,
            replace:
              '[https://issues.jenkins-ci.org/browse/JENKINS-$1](JENKINS-$1)',
          },
          {
            search:
              /\[\[https:\/\/issues\.jenkins-ci\.org\/browse\/JENKINS-(\d+)\]\(JENKINS-(\d+)\)\]/g,
            replace:
              '[https://issues.jenkins-ci.org/browse/JENKINS-$1](JENKINS-$1)',
          },
        ],
        expected:
          'This is my body [https://issues.jenkins-ci.org/browse/JENKINS-1234](JENKINS-1234) [https://issues.jenkins-ci.org/browse/JENKINS-456](JENKINS-456)',
      },
      {
        // Issue #1228: multiline ^ prefix stripping preserving "* "
        template: [
          "# What's Changed",
          '',
          '* feat(foo): Add feature (#1) @user',
          '* fix: Bug fix (#2) @user',
          '* ci(deps): Update dependencies (#3) @user',
          '* chore: Regular maintenance (#4) @user',
        ].join('\n'),
        replacers: [
          {
            search: /^(\* )(fix|feat|ci)(\(.+?\))?: /gm,
            replace: '$1',
          },
        ],
        expected: [
          "# What's Changed",
          '',
          '* Add feature (#1) @user',
          '* Bug fix (#2) @user',
          '* Update dependencies (#3) @user',
          '* chore: Regular maintenance (#4) @user',
        ].join('\n'),
      },
    ]) {
      expect(renderTemplate({ template, object: {}, replacers })).toBe(expected)
    }
  })

  it('handles advanced substitution syntax, escapes, capture groups, and case modifiers', () => {
    for (const { template, replacers, expected } of [
      {
        template: 'abc',
        replacers: [{ search: /b/g, replace: '' }],
        expected: 'ac',
      },
      {
        template: 'abc',
        replacers: [{ search: /b(z)?/g, replace: '[$1]' }],
        expected: 'a[]c',
      },
      {
        template: 'abc',
        replacers: [{ search: /b(?<optional>z)?/g, replace: '[$1]' }],
        expected: 'a[]c',
      },
      {
        template: 'abc',
        replacers: [{ search: /b/g, replace: 'end\\' }],
        expected: 'aend\\c',
      },
      {
        template: 'abc',
        replacers: [{ search: /b/g, replace: 'end$' }],
        expected: 'aend$c',
      },
      {
        template: 'abc',
        replacers: [{ search: /(b)/g, replace: '$9' }],
        expected: 'a$9c',
      },
      {
        template: 'abc',
        replacers: [{ search: /(b)/g, replace: '$12' }],
        expected: 'ab2c',
      },
      {
        template: 'X',
        replacers: [{ search: /(X)/g, replace: '\\n\\t\\\\$1' }],
        expected: '\n\t\\X',
      },
      {
        template: 'abc',
        replacers: [{ search: /(b)/g, replace: '[$$][$&][$0][$1]' }],
        expected: 'a[$][b][b][b]c',
      },
      {
        template: 'abcdefghij',
        replacers: [
          {
            search: /(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)/g,
            replace: '$10$1',
          },
        ],
        expected: 'ja',
      },
      {
        template: 'clem Nico',
        replacers: [
          { search: /(clem)/g, replace: '\\u$1' },
          { search: /(Nico)/g, replace: '\\l$1' },
        ],
        expected: 'Clem nico',
      },
      {
        template: 'AbC abC',
        replacers: [
          { search: /(AbC)/g, replace: '\\L$1' },
          { search: /(abC)/g, replace: '\\U$1' },
        ],
        expected: 'abc ABC',
      },
      {
        template: 'hello world',
        replacers: [{ search: /(hello) (world)/g, replace: '\\U$1\\E $2' }],
        expected: 'HELLO world',
      },
    ]) {
      expect(renderTemplate({ template, object: {}, replacers })).toBe(expected)
    }
  })

  it('detects known template variables accurately in hasTemplateVariable', () => {
    const variables = {
      $RESOLVED_VERSION: true,
      $NEXT_MINOR_VERSION: true,
    }
    for (const [template, expected] of [
      ['v$RESOLVED_VERSION-rc+1234', true],
      ['v$RESOLVED_VERSION_123', true],
      ['$$RESOLVED_VERSION', true],
      ['v$NEXT_MINOR_VERSION-build.42', true],
      ['v2.4.0', false],
      ['v$RESOLVED_VERSIONFOO', false],
      ['v$UNKNOWN-2.4.0', false],
      ['price-$100-v2.4.0', false],
    ] as const) {
      expect(hasTemplateVariable(template, variables), template).toBe(expected)
    }
  })
})
