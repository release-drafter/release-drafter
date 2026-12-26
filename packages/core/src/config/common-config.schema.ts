import { type } from 'arktype'
import { plainObject } from './plain-object.ts'

export const booleanOrStringBoolSchema = type('boolean')
  .or(type('string.lower').to('string.boolean.parse'))
  .configure({
    jsonSchema: {
      anyOf: [{ type: 'boolean' }, { type: 'string', enum: ['true', 'false'] }],
    },
  })

const latestSchema = type('boolean')
  .or(type('string.lower').to("string.boolean.parse | 'legacy'"))
  .configure({
    jsonSchema: {
      anyOf: [
        { type: 'boolean' },
        { type: 'string', const: 'legacy' },
        { type: 'string', enum: ['true', 'false'] },
      ],
    },
  })

export const commonConfigDefinition = {
  /**
   * Whether the release should be marked as latest, or `legacy` to let GitHub choose.
   */
  'latest?': latestSchema,
  /**
   * Whether to draft a prerelease, with changes since another prerelease (if applicable). Default `false`.
   */
  'prerelease?': booleanOrStringBoolSchema,
  /**
   * A string indicating an identifier (alpha, beta, rc, etc), to increment the prerelease version. This automatically enables `prerelease` when both values come from the same config location; explicit action inputs still take precedence. Default `''`.
   */
  'prerelease-identifier?': 'string',
  /**
   * When looking for the last published release to scan changes up-to, include pre-releases. Has no effect if using `prerelease: true` (already enabled). Default `false`.
   */
  'include-pre-releases?': booleanOrStringBoolSchema,
  /**
   * The release target, i.e. branch, commit SHA, or fully qualified tag or pull request ref it should point to. Tag and pull request refs are resolved to commit SHAs. Defaults to the branch that release-drafter runs for, e.g. `main` when configured to run on pushes to `main`.
   */
  'commitish?': 'string',
  /**
   * A string that would be added before the template body.
   */
  'header?': 'string',
  /**
   * A string that would be added after the template body.
   */
  'footer?': 'string',
  /**
   * Filter releases whose tag names satisfy this SemVer range.
   */
  'filter-by-range?': 'string',
} as const

/**
 * Configuration parameters that can be specified in both
 * the config file or the action input.
 *
 * Default values cannot be defined here,
 * as action inputs may override config file values.
 *
 * @see merge-input-and-config.ts for how the merging of config and input is handled, including default values.
 */
export const commonConfigSchema = plainObject.and(type(commonConfigDefinition))

/**
 * Configuration parameters that can be specified in both
 * the config file or the action input.
 */
export type CommonConfig = typeof commonConfigSchema.infer
