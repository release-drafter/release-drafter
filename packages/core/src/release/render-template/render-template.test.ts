import { describe, expect, it } from 'vite-plus/test'
import { hasTemplateVariable, renderTemplate } from './index.ts'

describe('render template', () => {
  it('replaces $A with B', () => {
    const output = renderTemplate({ template: '$A', object: { $A: 'B' } })

    expect(output).toMatchInlineSnapshot(`"B"`)
  })

  it('replaces $MAJOR.$MINOR.$PATCH with 1.0.0', () => {
    const output = renderTemplate({
      template: '$MAJOR.$MINOR.$PATCH',
      object: {
        $MAJOR: 1,
        $MINOR: 0,
        $PATCH: 0,
      },
    })

    expect(output).toMatchInlineSnapshot(`"1.0.0"`)
  })

  it('treats an underscore after a variable name as literal text', () => {
    const output = renderTemplate({
      template: '$MAJOR_$MINOR_$PATCH_ $UNKNOWN_',
      object: { $MAJOR: 1, $MINOR: 3, $PATCH: 0 },
    })

    expect(output).toBe('1_3_0_ $UNKNOWN_')
  })

  it('replaces $CHANGES but leaves $NEXT_PATCH_VERSION', () => {
    const input = `# v$NEXT_PATCH_VERSION
    ## CHANGES

    $CHANGES
    `
    const output = renderTemplate({
      template: input,
      object: {
        $CHANGES: 'NO CHANGES',
      },
    })

    expect(output).toEqual(expect.stringContaining('v$NEXT_PATCH_VERSION'))
    expect(output).toEqual(expect.stringContaining('NO CHANGES'))
  })

  it('single custom replacer', () => {
    const output = renderTemplate({
      template: 'This is my body JENKINS-1234 JENKINS-1234 JENKINS-1234',
      object: {},
      replacers: [
        {
          search: /\bJENKINS-(\d+)\b/g,
          replace:
            '[https://issues.jenkins-ci.org/browse/JENKINS-$1](JENKINS-$1)',
        },
      ],
    })

    expect(output).toMatchInlineSnapshot(
      `"This is my body [https://issues.jenkins-ci.org/browse/JENKINS-1234](JENKINS-1234) [https://issues.jenkins-ci.org/browse/JENKINS-1234](JENKINS-1234) [https://issues.jenkins-ci.org/browse/JENKINS-1234](JENKINS-1234)"`,
    )
  })
  it('word custom replacer', () => {
    const output = renderTemplate({
      template: 'This is my body JENKINS-1234',
      object: {},
      replacers: [
        {
          search: /JENKINS/g,
          replace: 'heyyyyyyy',
        },
      ],
    })

    expect(output).toMatchInlineSnapshot(`"This is my body heyyyyyyy-1234"`)
  })
  it('overlapping replacer', () => {
    const output = renderTemplate({
      template: 'This is my body JENKINS-1234',
      object: {},
      replacers: [
        {
          search: /JENKINS/g,
          replace: 'heyyyyyyy',
        },
        {
          search: /heyyyyyyy/g,
          replace: 'something else',
        },
      ],
    })

    expect(output).toMatchInlineSnapshot(
      `"This is my body something else-1234"`,
    )
  })
  it('multiple custom replacer', () => {
    const output = renderTemplate({
      template: 'This is my body [JENKINS-1234] JENKINS-456',
      object: {},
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
    })

    expect(output).toMatchInlineSnapshot(
      `"This is my body [https://issues.jenkins-ci.org/browse/JENKINS-1234](JENKINS-1234) [https://issues.jenkins-ci.org/browse/JENKINS-456](JENKINS-456)"`,
    )
  })
  describe('with advanced substitutions', () => {
    it.each([
      { name: 'empty replacement', search: /b/g, replace: '', expected: 'ac' },
      {
        name: 'unmatched optional capture',
        search: /b(z)?/g,
        replace: '[$1]',
        expected: 'a[]c',
      },
      {
        name: 'unmatched named optional capture',
        search: /b(?<optional>z)?/g,
        replace: '[$1]',
        expected: 'a[]c',
      },
      {
        name: 'trailing backslash',
        search: /b/g,
        replace: 'end\\',
        expected: 'aend\\c',
      },
      {
        name: 'trailing dollar',
        search: /b/g,
        replace: 'end$',
        expected: 'aend$c',
      },
      {
        name: 'missing capture index',
        search: /(b)/g,
        replace: '$9',
        expected: 'a$9c',
      },
      {
        name: 'two-digit fallback to available capture',
        search: /(b)/g,
        replace: '$12',
        expected: 'ab2c',
      },
    ])('handles $name', ({ search, replace, expected }) => {
      expect(
        renderTemplate({
          template: 'abc',
          object: {},
          replacers: [{ search, replace }],
        }),
      ).toBe(expected)
    })

    it('supports newline, tab, and backslash escapes', () => {
      const output = renderTemplate({
        template: 'X',
        object: {},
        replacers: [
          {
            search: /(X)/g,
            replace: '\\n\\t\\\\$1',
          },
        ],
      })

      expect(output).toBe('\n\t\\X')
    })

    it('supports $$, $&, and $0 substitutions', () => {
      const output = renderTemplate({
        template: 'abc',
        object: {},
        replacers: [
          {
            search: /(b)/g,
            replace: '[$$][$&][$0][$1]',
          },
        ],
      })

      expect(output).toMatchInlineSnapshot('"a[$][b][b][b]c"')
    })

    it('supports $n and $nn capture substitutions', () => {
      const output = renderTemplate({
        template: 'abcdefghij',
        object: {},
        replacers: [
          {
            search: /(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)/g,
            replace: '$10$1',
          },
        ],
      })

      expect(output).toMatchInlineSnapshot('"ja"')
    })

    it('supports case operations on matches', () => {
      const output = renderTemplate({
        template: 'clem Nico',
        object: {},
        replacers: [
          {
            search: /(clem)/g,
            replace: '\\u$1',
          },
          {
            search: /(Nico)/g,
            replace: '\\l$1',
          },
        ],
      })

      expect(output).toMatchInlineSnapshot('"Clem nico"')
    })

    it('supports case operations across all characters', () => {
      const output = renderTemplate({
        template: 'AbC abC',
        object: {},
        replacers: [
          {
            search: /(AbC)/g,
            replace: '\\L$1',
          },
          {
            search: /(abC)/g,
            replace: '\\U$1',
          },
        ],
      })

      expect(output).toMatchInlineSnapshot('"abc ABC"')
    })

    it('supports \\E to terminate case operations before subsequent capture groups', () => {
      const output = renderTemplate({
        template: 'hello world',
        object: {},
        replacers: [
          {
            search: /(hello) (world)/g,
            replace: '\\U$1\\E $2',
          },
        ],
      })

      expect(output).toMatchInlineSnapshot('"HELLO world"')
    })
  })

  describe('semantic prefix replacers (issue #1228)', () => {
    const multilineBody = [
      "# What's Changed",
      '',
      '* feat(foo): Add feature (#1) @user',
      '* fix: Bug fix (#2) @user',
      '* ci(deps): Update dependencies (#3) @user',
      '* chore: Regular maintenance (#4) @user',
    ].join('\n')

    it('regex using ^ with multiline flag AND accounting for the "* " prefix strips semantic prefixes', () => {
      // An alternative that preserves the `^` intent: capture the `* ` prefix
      // together and put it back in the replacement.
      const output = renderTemplate({
        template: multilineBody,
        object: {},
        replacers: [
          {
            search: /^(\* )(fix|feat|ci)(\(.+?\))?: /gm,
            replace: '$1',
          },
        ],
      })

      expect(output).toMatchInlineSnapshot(`
        "# What's Changed

        * Add feature (#1) @user
        * Bug fix (#2) @user
        * Update dependencies (#3) @user
        * chore: Regular maintenance (#4) @user"
      `)
    })
  })

  describe('hasTemplateVariable', () => {
    const variables = {
      $RESOLVED_VERSION: true,
      $NEXT_MINOR_VERSION: true,
    }

    it.each([
      ['v$RESOLVED_VERSION-rc+1234', true],
      ['v$RESOLVED_VERSION_123', true],
      ['$$RESOLVED_VERSION', true],
      ['v$NEXT_MINOR_VERSION-build.42', true],
      ['v2.4.0', false],
      ['v$RESOLVED_VERSIONFOO', false],
      ['v$UNKNOWN-2.4.0', false],
      ['price-$100-v2.4.0', false],
    ])('detects known template variables in %j -> %s', (template, expected) => {
      expect(hasTemplateVariable(template, variables)).toBe(expected)
    })
  })
})
