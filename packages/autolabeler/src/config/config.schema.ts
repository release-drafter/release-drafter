import { plainObject } from '@release-drafter/core'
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

const autolabelerRuleSchema = plainObject.and(
  type({
    /** Add these labels only when no ordinary rule matches. */
    'fallback?': 'boolean',
    /** Stop evaluating later rules after this rule matches and adds its labels. */
    'stop-on-match?': 'boolean',
    'files?': '(string > 0)[]',
    'branch?': '(string > 0)[]',
    'title?': '(string > 0)[]',
    'body?': '(string > 0)[]',
    'labels?': labelsSchema,
    'label?': labelSchema,
  }),
)

type RawAutolabelerRule = typeof autolabelerRuleSchema.infer

/**
 * Pure input schema for autolabeler configs. Callers should pair it with
 * `applyAutolabelerDefaults` + `validateConfig` (or use `parseConfig` /
 * `parseConfigFile`) to populate defaults and enforce semantic invariants such
 * as requiring `labels` or `label` on every rule.
 */
export const configSchema = plainObject.and(
  type({
    'sync-labels?': syncLabelsSchema,
    /**
     * Defines pull request label rules.
     * `files` uses glob patterns. `branch`, `title`, and `body` use regular expressions.
     * A rule matches when at least one configured matcher succeeds.
     */
    autolabeler: autolabelerRuleSchema.array(),
  }),
)

/** Validated raw autolabeler config before default values are applied. */
export type RawConfig = typeof configSchema.infer

export const autolabelerConfigDefaults = {
  'sync-labels': false,
}

export const autolabelerRuleDefaults = {
  fallback: false,
  'stop-on-match': false,
  files: [] as string[],
  branch: [] as string[],
  title: [] as string[],
  body: [] as string[],
}

const applyRuleDefaults = (rule: RawAutolabelerRule) => ({
  ...rule,
  ...(rule.labels !== undefined ? { labels: [...rule.labels] } : {}),
  fallback: rule.fallback ?? autolabelerRuleDefaults.fallback,
  'stop-on-match':
    rule['stop-on-match'] ?? autolabelerRuleDefaults['stop-on-match'],
  files: [...(rule.files ?? autolabelerRuleDefaults.files)],
  branch: [...(rule.branch ?? autolabelerRuleDefaults.branch)],
  title: [...(rule.title ?? autolabelerRuleDefaults.title)],
  body: [...(rule.body ?? autolabelerRuleDefaults.body)],
})

/** Applies default values to a validated autolabeler configuration. */
export const applyAutolabelerDefaults = (raw: RawConfig) => ({
  ...raw,
  'sync-labels': raw['sync-labels'] ?? autolabelerConfigDefaults['sync-labels'],
  autolabeler: raw.autolabeler.map(applyRuleDefaults),
})

export type Config = ReturnType<typeof applyAutolabelerDefaults>
