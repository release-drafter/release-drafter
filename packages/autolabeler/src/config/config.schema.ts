import { type } from 'arktype'

const labelSchema = type('string > 0').configure({
  description: 'Backward-compatible single label. Prefer labels for new rules.',
  expected: 'a non-empty string',
})

const labelsSchema = type('(string > 0)[] > 0').configure({
  description: 'Labels to add when this rule matches, in configuration order.',
  expected: 'a non-empty array of non-empty strings',
})

const sharedRuleFields = {
  /** Add these labels only when no ordinary rule matches. */
  fallback: 'boolean = false',
  /** Stop evaluating later rules after this rule matches and adds its labels. */
  'stop-on-match': 'boolean = false',
  files: '(string > 0)[] = []',
  branch: '(string > 0)[] = []',
  title: '(string > 0)[] = []',
  body: '(string > 0)[] = []',
} as const

const syncLabelsSchema = type('boolean').configure({
  description:
    'Remove configured labels when they are not selected by this run.',
  expected: 'a boolean',
})

const autolabelerRuleSchema = type({
  ...sharedRuleFields,
  labels: labelsSchema,
  'label?': labelSchema,
}).or({
  ...sharedRuleFields,
  'labels?': labelsSchema,
  label: labelSchema,
})

export const configSchema = type({
  'sync-labels': syncLabelsSchema.default(false),
  /**
   * Defines pull request label rules.
   * `files` uses glob patterns. `branch`, `title`, and `body` use regular expressions.
   * A rule matches when at least one configured matcher succeeds.
   */
  autolabeler: autolabelerRuleSchema.array(),
})

export type Config = typeof configSchema.infer
