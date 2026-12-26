import { type } from 'arktype'
import { nonArrayObject, plainObject } from './plain-object.ts'

const MERGE_STRATEGIES = ['override', 'append', 'prepend'] as const
const mergeStrategySchema = type.enumerated(...MERGE_STRATEGIES)
export type MergeStrategy = typeof mergeStrategySchema.infer

const mergeStrategiesSchema = plainObject.and(
  type({
    '[string]': mergeStrategySchema,
  }),
)

const extendsObjectSchema = type({
  '+': 'reject',
  from: type.string.matching(/\S/, "'from' must not be blank"),
  // YAML parses an empty value (`strategy:`) to null; treat it as absent.
  'strategy?': mergeStrategiesSchema.or('null'),
})

export const extendsDeclarationInputSchema =
  extendsObjectSchema.or('string | null')

/**
 * Schema for the `_extends` key: either a plain target string, or a mapping
 * with `from` (same target syntax) and an optional per-key merge `strategy`.
 * The mapping is strict because composition errors on unknown keys; this way
 * editors flag the same typos the action would reject at runtime.
 *
 * Empty string and null values remain valid no-ops for compatibility with the
 * historical string form. ArkType normalizes every active declaration to the
 * mapping shape consumed by config loading and composition.
 */
export const extendsDeclarationSchema = extendsDeclarationInputSchema
  .or('undefined')
  .pipe((value) => {
    if (value == null || (typeof value === 'string' && value.trim() === '')) {
      return undefined
    }

    if (typeof value === 'string') {
      return { from: value.trim(), strategy: {} }
    }

    return {
      from: value.from.trim(),
      strategy: value.strategy ?? {},
    }
  })

export type ExtendsDeclaration = NonNullable<
  typeof extendsDeclarationSchema.infer
>

export type ConfigFile = Record<string, unknown> & {
  _extends?: ExtendsDeclaration
}

/**
 * Parses the common envelope of a raw config file while retaining all
 * action-specific keys for composition and later validation.
 */
export const configFileSchema = type({
  '_extends?': extendsDeclarationSchema,
}).narrow((value, ctx): value is ConfigFile => nonArrayObject(value, ctx))
