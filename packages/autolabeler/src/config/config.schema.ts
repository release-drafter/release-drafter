import { type } from 'arktype'

const labelSchema = type('string > 0').configure({
  description: 'Backward-compatible single label. Prefer labels for new rules.',
  expected: 'a non-empty string',
})

const labelsSchema = type('(string > 0)[] > 0').configure({
  description: 'Labels to add when this rule matches, in configuration order.',
  expected: 'a non-empty array of non-empty strings',
})

const syncLabelsSchema = type('boolean').configure({
  description:
    'Remove configured labels when they are not selected by this run.',
  expected: 'a boolean',
})

const autolabelerRuleSchema = type({
  /** Add these labels only when no ordinary rule matches. */
  fallback: 'boolean = false',
  /** Stop evaluating later rules after this rule matches and adds its labels. */
  'stop-on-match': 'boolean = false',
  files: '(string > 0)[] = []',
  branch: '(string > 0)[] = []',
  title: '(string > 0)[] = []',
  body: '(string > 0)[] = []',
  'labels?': labelsSchema,
  'label?': labelSchema,
})

/**
 * Structural schema for autolabeler configs. Callers should pair it with
 * `validateConfig` (or use `parseConfig` / `parseConfigFile`) to enforce
 * semantic invariants such as requiring `labels` or `label` on every rule.
 */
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
