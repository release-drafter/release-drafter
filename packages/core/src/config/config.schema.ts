import { type } from 'arktype'
import { commonConfigDefinition } from './common-config.schema.ts'
import { plainObject } from './plain-object.ts'

const conventionalObjectSchema = plainObject.and(
  type({
    /** Shorthand for one `types` entry. */
    'type?': 'string > 0',
    /** Conventional commit types to match, e.g. `feat` or `fix`. */
    'types?': '(string > 0)[]',
    /** Shorthand for one `scopes` entry. */
    'scope?': 'string > 0',
    /** Conventional commit scopes to match, e.g. `api` or `ui`. */
    'scopes?': '(string > 0)[]',
    /** Match titles with (`true`) or without (`false`) a breaking `!`. */
    'breaking?': 'boolean',
  }),
)

export type RawConventionalObject = typeof conventionalObjectSchema.infer

/**
 * A single set of predicates that are combined with AND logic. All specified
 * predicates must be satisfied for a change to match.
 */
export const changeConditionSchema = plainObject.and(
  type({
    /**
     * Change type predicate: matches a change of this type (`pull-request`,
     * `commit`, or `issue`).
     *
     * Shorthand for adding a single value to `change-types`. If `change-type`
     * and `change-types` are both specified, they are combined.
     */
    'change-type?': "'pull-request' | 'commit' | 'issue'",
    /**
     * Change types predicate: matches a change whose type is in this list
     * (`pull-request`, `commit`, or `issue`).
     *
     * If `change-type` and `change-types` are both specified, they are
     * combined.
     */
    'change-types?': "('pull-request' | 'commit' | 'issue')[]",
    /**
     * Conventional commit predicate: matches a change whose title or message
     * follows the conventional commit shape, e.g. `feat(api)!: add endpoint`.
     */
    'conventional?': type('true').or(conventionalObjectSchema),
    /**
     * Label predicate: matches a change that carries a label matching this
     * entry. Supports exact names, `*` wildcards (e.g. `ui/*`), and
     * `/pattern/flags` regular expression literals (e.g. `/^area\//i`).
     *
     * Shorthand for adding a single value to `labels`. If `label` and `labels`
     * are both specified, they are combined.
     *
     * Use `labels-mode` to configure how this label pattern is compared to
     * change labels.
     */
    'label?': 'string > 0',
    /**
     * Labels predicate: matches a change that carries labels matching these
     * entries. Supports exact names, `*` wildcards (e.g. `ui/*`), and
     * `/pattern/flags` regular expression literals (e.g. `/^area\//i`).
     *
     * `labels-mode` defaults to `any`, so the condition matches when at least
     * one change label matches a configured label pattern unless another mode
     * is set.
     *
     * Use `labels-mode` to configure how these label patterns are compared to
     * change labels.
     */
    'labels?': '(string > 0)[]',
    /**
     * Matching mode for the `labels` predicate.
     *
     * Has no effect unless `label` or `labels` is configured in the same
     * condition.
     *
     * The comparison is set-based (label order is ignored).
     *
     * - `any`: At least one change label matched a configured label pattern.
     * - `all`: Every configured label pattern matched at least one change label.
     * - `only`: Every change label matched a configured label pattern.
     * - `exactly`: Every change label matched a configured label pattern and
     *   every configured label pattern matched at least one change label.
     */
    'labels-mode?': "'any' | 'all' | 'only' | 'exactly'",
    /**
     * Excluded label predicate: excludes a change that carries a label matching
     * this entry from matching this condition. Supports exact names, `*`
     * wildcards (e.g. `deps/*`), and `/pattern/flags` regular expression
     * literals (e.g. `/^bot\//i`).
     *
     * Shorthand for adding a single value to `exclude-labels`. If
     * `exclude-label` and `exclude-labels` are both specified, they are
     * combined.
     *
     * Use `exclude-labels-mode` to configure how this label pattern is compared
     * to change labels.
     */
    'exclude-label?': 'string > 0',
    /**
     * Excluded labels predicate: excludes a change that carries labels matching
     * these entries from matching this condition. Supports exact names, `*`
     * wildcards (e.g. `deps/*`), and `/pattern/flags` regular expression
     * literals (e.g. `/^bot\//i`).
     *
     * `exclude-labels-mode` defaults to `any`, so the condition does not match
     * when at least one change label matches a configured excluded label
     * pattern unless another mode is set.
     *
     * If `exclude-label` and `exclude-labels` are both specified, they are
     * combined before `exclude-labels-mode` is applied.
     */
    'exclude-labels?': '(string > 0)[]',
    /**
     * Matching mode for the `exclude-labels` predicate.
     *
     * Has no effect unless `exclude-label` or `exclude-labels` is configured in
     * the same condition.
     *
     * The comparison is set-based (label order is ignored).
     *
     * - `any`: Exclude the change if at least one change label matched a
     *   configured excluded label pattern.
     * - `all`: Exclude the change if every configured excluded label pattern
     *   matched at least one change label.
     */
    'exclude-labels-mode?': "'any' | 'all'",
    /**
     * Path predicate: matches a change that touched this path pattern. Supports
     * glob patterns.
     *
     * Same as specifying a single `paths` value. If `path` and `paths` are both
     * specified, they are combined.
     *
     * Use `paths-mode` to configure how this path is matched against the pull
     * request's changed files.
     */
    'path?': 'string > 0',
    /**
     * Paths predicate: matches a change that touched any of these path
     * patterns. Values support glob patterns.
     *
     * If `path` and `paths` are both specified, they are combined before
     * `paths-mode` is applied.
     *
     * Use `paths-mode` to configure how these path patterns are compared to the
     * pull request's changed files.
     */
    'paths?': '(string > 0)[]',
    /**
     * Matching mode for the `paths` predicate.
     *
     * Has no effect unless `path` or `paths` is configured in the same
     * condition.
     *
     * The comparison is set-based (path order is ignored).
     *
     * - `any`: At least one changed file matched a configured path pattern.
     * - `all`: Every configured path pattern matched at least one changed file.
     * - `only`: Every changed file matched a configured path pattern.
     * - `exactly`: Every changed file matched a configured path pattern and every
     *   configured path pattern matched at least one changed file.
     */
    'paths-mode?': "'any' | 'all' | 'only' | 'exactly'",
  }),
)

export type ChangeConditionConfig = typeof changeConditionSchema.infer

const categorySchema = plainObject.and(
  type({
    /**
     * Expanded in $TITLE in the category-template.
     *
     * Required when `type` is `changelog` (default). This is enforced during
     * merged-config validation rather than by this schema alone.
     *
     * May be omitted for non-changelog categories because they are not rendered
     * in the changelog output.
     */
    'title?': 'string > 0',

    /**
     * The type of the category.
     *
     * - `changelog`: Included in the generated changelog.
     * - `pre-include`: Keep only matching changes for later changelog
     *   categorization.
     * - `pre-exclude`: Exclude matching changes for later changelog
     *   categorization. Is run against changes that were included in category
     *   type `pre-include` if specified.
     * - `version-resolver`: Used solely to determine `$RESOLVED_VERSION` from the
     *   changes this category matches, without rendering a changelog section.
     *   Use `type: 'changelog'` (default) and `categories[*].semver-increment`
     *   instead if you mean this category to also be included in the
     *   changelog.
     *
     * `pre-include` always runs before `pre-exclude` in the pipeline. Omitted
     * values default to `changelog`.
     *
     * @default 'changelog'
     */
    'type?': "'changelog' | 'pre-include' | 'pre-exclude' | 'version-resolver'",

    /**
     * Whether changes included in this category should be excluded from other
     * categories.
     *
     * Default behavior allows changes to appear in multiple categories if they
     * match multiple category criteria.
     *
     * Only applicable to categories of `type: changelog` or `type:
     * version-resolver`. This only controls inclusion for a single category
     * type at a time, so a change can still match one exclusive changelog
     * category and one exclusive version-resolver category.
     *
     * @default false
     */
    'exclusive?': 'boolean',

    /**
     * Collapses the category's change list into a `<details>`/`<summary>` block
     * when the number of changes is greater than this value.
     *
     * Only applicable to categories of `type: changelog`.
     *
     * Set to `0` to always collapse. Set to `-1` to disable collapsing.
     *
     * @default -1
     */
    'collapse-after?': 'number.integer >= -1',

    /**
     * Which version increment this category contributes to `$RESOLVED_VERSION`.
     *
     * For `type: changelog` categories, this applies to changes that end up
     * assigned to the category after changelog matching and `exclusive`
     * handling. For `type: version-resolver` categories, this applies to
     * changes the category matches directly, with a category that omits `when`
     * acting as the fallback when no other `type: version-resolver` category
     * matches.
     *
     * If multiple categories contribute, the most severe increment wins. For
     * example, if one contributing category has `semver-increment: 'minor'` and
     * another has `semver-increment: 'patch'`, the resulting increment will be
     * `minor`.
     *
     * Applicable to categories of `type: changelog` and `type:
     * version-resolver`. Ignored for `type: pre-include` and `type:
     * pre-exclude`.
     *
     * @default 'patch'
     */
    'semver-increment?': "'major' | 'minor' | 'patch'",

    /**
     * Compatibility shorthand for adding label matching to this category.
     *
     * Equivalent to adding the same `labels` predicate to every `when`
     * condition.
     *
     * @deprecated Use `when.labels` instead.
     */
    'labels?': '(string > 0)[]',
    /**
     * Compatibility shorthand for adding a single label match to this category.
     *
     * Equivalent to adding the same `label` predicate to every `when`
     * condition.
     *
     * @deprecated Use `when.label` instead.
     */
    'label?': 'string > 0',

    /**
     * Conditions that determine whether a change belongs to this category.
     *
     * Can be specified as:
     *
     * - A **single condition** (object): the change must satisfy all predicates
     *   in that condition.
     * - An **array of conditions**: the change must satisfy all predicates of
     *   **at least one** condition (OR logic across conditions, AND logic
     *   within each condition).
     *
     * An empty array (default) matches all changes.
     */
    'when?': changeConditionSchema.or(changeConditionSchema.array()),
  }),
)

export type CategoryConfig = typeof categorySchema.infer

const groupChangeSchema = type({
  /**
   * A regular expression literal, such as `/^Bump (?<group>.+) from
   * (?<from>\S+) to (?<to>\S+)$/`, matched against the pull request title. A
   * `group` capture group is required and holds the value changes are grouped
   * by. Every further `group_<name>` capture group extends the value, so that
   * changes are merged only when all of them match.
   */
  pattern: 'string > 0',
  /**
   * The template to use for `$CHANGE_TITLE` of a grouped entry. Expands
   * `$GROUP`, every `$GROUP_<NAME>` and, for every other capture group,
   * `$FIRST_<NAME>` and `$LAST_<NAME>`.
   */
  'title-template': 'string > 0',
})

export type GroupChangeConfig = typeof groupChangeSchema.infer

const searchReplacerSchema = type({
  search: 'string > 0',
  replace: 'string',
  'section?': 'never',
  /**
   * Where to apply the replacer. Defaults to `global`, the generated release
   * body. Change title/body targets run before escaping.
   */
  'target?': "'global' | 'change-body' | 'change-title'",
  /**
   * When search does not match, retain the current input (`full`, the default)
   * or replace it with an empty string.
   */
  'not-found?': "'empty' | 'full'",
})

const sectionReplacerSchema = type({
  /** Select the section under an ATX heading, such as `## Release information`. */
  section: type.string
    .matching(/^#{1,6}[ \t]+(?=[^\r\n]*[^# \t\r\n])\S[^\r\n]*$/)
    .configure({
      expected: 'a nonempty ATX heading, such as ## Release information',
    }),
  target: "'change-body'",
  'search?': 'never',
  'replace?': 'never',
  'not-found?': "'empty' | 'full'",
})

const replacerSchema = searchReplacerSchema.or(sectionReplacerSchema)
export type ReplacerConfig = typeof replacerSchema.infer

const versionResolverEntrySchema = type({
  labels: '(string > 0)[]',
})

const versionResolverSchema = plainObject.and(
  type({
    'major?': versionResolverEntrySchema,
    'minor?': versionResolverEntrySchema,
    'patch?': versionResolverEntrySchema,
    'default?': "'major' | 'minor' | 'patch'",
  }),
)

/**
 * Pure input schema for Release Drafter configuration files.
 *
 * Defaults are kept out of the ArkType schema so JSON Schema generation and
 * runtime normalization share one source of truth (`configSchemaDefaults` and
 * `applyConfigDefaults`) without morphs or duplicated validators.
 */
export const configSchema = plainObject.and(
  type({
    /** Include commits that are not associated with a pull request as changes. */
    'include-commits?': 'boolean',
    /**
     * List issues closed by merged pull requests instead of the pull requests
     * themselves when supported by the forge (GitHub only). Pull requests with
     * no linked closing issues fall back to listing the pull request.
     */
    'use-linked-issues?': 'boolean',
    /** Include closed issues in the release window as changes. */
    'include-issues?': 'boolean',
    /** The generic fallback template for every change. */
    'change-template?': 'string',
    /**
     * An optional pull-request-specific template. Falls back to
     * change-template.
     */
    'pr-template?': 'string',
    /** An optional commit-specific template. Falls back to change-template. */
    'commit-template?': 'string',
    /**
     * An optional issue-specific template used when `use-linked-issues` or
     * `include-issues` is enabled. Falls back to change-template.
     */
    'issue-template?': 'string',
    /** The template to use for each author in `$CHANGE_AUTHORS`. */
    'change-author-template?': 'string',
    /**
     * Exclude bot co-authors from `$CHANGE_AUTHORS`. Pull request authors are
     * always retained.
     */
    'change-authors-exclude-bots?': 'boolean',
    /**
     * Exclude merge commit authors from `$CHANGE_AUTHORS`. Pull request authors
     * are always retained.
     */
    'change-authors-exclude-merge-commits?': 'boolean',
    /** The separator to use between authors in `$CHANGE_AUTHORS`. */
    'change-authors-separator?': 'string',
    /**
     * An optional separator to use before the final author in
     * `$CHANGE_AUTHORS`.
     */
    'change-authors-final-separator?': 'string',
    /**
     * Characters to escape in change titles when inserting them into a change
     * template so that they are not interpreted as Markdown format characters.
     */
    'change-title-escapes?': 'string',
    /**
     * Characters to escape in change bodies before template insertion. Uses
     * title escaping rules with multiline backtick matches.
     */
    'change-body-escapes?': 'string',
    /** The template to use for when there’s no changes. */
    'no-changes-template?': 'string',
    /**
     * The template to use when calculating the next version number for the
     * release. Useful for projects that don't use semantic versioning.
     */
    'version-template?': 'string',
    /** The template for the name of the draft release. */
    'name-template?': 'string',
    /**
     * A known prefix used to filter release tags. For matching tags, this
     * prefix is stripped before attempting to parse the version.
     */
    'tag-prefix?': 'string',
    /** The template for the tag of the draft release. */
    'tag-template?': 'string',
    /**
     * Exclude changes using labels.
     *
     * @deprecated Use a `type: pre-exclude` category with `when.labels`
     *   instead.
     */
    'exclude-labels?': 'string[]',
    /**
     * Include only the specified changes using labels.
     *
     * @deprecated Use a `type: pre-include` category with `when.labels`
     *   instead.
     */
    'include-labels?': 'string[]',
    /**
     * Restrict changes included in the release notes to only the changes that
     * modified any of the paths in this array. Supports files and directories.
     *
     * @deprecated Use a `type: pre-include` category with `when.paths` instead.
     */
    'include-paths?': 'string[]',
    /**
     * Exclude changes from the release notes if they modified any of the paths
     * in this array. Supports files and directories. If used with
     * `include-paths`, the exclusion takes precedence.
     *
     * @deprecated Use a `type: pre-exclude` category with `when.paths` instead.
     */
    'exclude-paths?': 'string[]',
    /** Exclude specific usernames from the generated `$CONTRIBUTORS` variable. */
    'exclude-contributors?': 'string[]',
    /** The template to use for each new contributor in `$NEW_CONTRIBUTORS`. */
    'new-contributor-template?': 'string',
    /**
     * The template to use for `$NEW_CONTRIBUTORS` when there are no new
     * contributors to list.
     */
    'no-new-contributor-template?': 'string',
    /**
     * The template to use for `$CONTRIBUTORS` when there's no contributors to
     * list.
     */
    'no-contributors-template?': 'string',
    /** Sort changelog by change date or title. */
    'sort-by?': "'date' | 'title'",
    /** Sort changelog in ascending or descending order. */
    'sort-direction?': "'ascending' | 'descending'",
    /**
     * Filter previous releases to consider only those with the target matching
     * `commitish`.
     */
    'filter-by-commitish?': 'boolean',
    'pull-request-limit?': 'number.integer > 0',
    /**
     * Size of the pagination window when walking the repo. Can avoid erratic
     * 502s from Github. Default: `15`
     */
    'history-limit?': 'number.integer > 0',
    /** Search and replace content in the generated changelog body. */
    'replacers?': replacerSchema.array(),
    /**
     * Group changes whose titles share the same `group` into a single changelog
     * entry.
     */
    'group-changes?': groupChangeSchema.array(),
    /** Categorize changes */
    'categories?': categorySchema.array(),
    /**
     * Adjust the `$RESOLVED_VERSION` variable using labels.
     *
     * @deprecated Use a category with a `semver-increment` instead. Use
     *   category[ies] with `type: version-resolver` to separate version
     *   resolution from changelog inclusion concerns.
     */
    'version-resolver?': versionResolverSchema,
    /** The template to use for each category. */
    'category-template?': 'string',
    /**
     * The template for the body of the draft release. Optional as it may be
     * inherited via `_extends`.
     */
    'template?': 'string',
    /**
     * Preserve manual Markdown content written outside Release Drafter HTML
     * comment markers (`<!-- release-drafter:start -->` and `<!--
     * release-drafter:end -->`) when updating an existing release.
     */
    'preserve-manual-content?': 'boolean',
    ...commonConfigDefinition,
  }),
)

/** Validated raw config before default values are applied. */
export type RawConfig = typeof configSchema.infer
