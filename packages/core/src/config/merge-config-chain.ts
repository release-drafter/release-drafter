import type { Logger } from '#/ports.ts'
import type { ConfigFile, MergeStrategy } from './extends.schema.ts'
import { type ConfigTarget, describeTarget } from './parse-config-target.ts'

export type LoadedConfig = {
  config: ConfigFile
  target: ConfigTarget
}

type MergeLogger = Pick<Logger, 'info' | 'warning'>

const toMergeableList = (
  value: unknown,
  strategy: MergeStrategy,
  key: string,
  description: string,
): unknown[] => {
  // YAML parses an empty value (`categories:`) to null; treat it like an
  // absent key so merging to/from it works.
  if (value == null) return []
  if (!Array.isArray(value)) {
    throw new Error(
      `Cannot ${strategy} '${key}': ${description} is not a list (got ${typeof value}).`,
    )
  }
  return value
}

export const mergeConfigChain = (
  files: LoadedConfig[],
  logger: MergeLogger,
): Record<string, unknown> => {
  const merged: Record<string, unknown> = {}
  for (const { config, target } of [...files].reverse()) {
    const { _extends, ...ownConfig } = config
    const strategies = _extends?.strategy ?? {}

    for (const key of Object.keys(strategies)) {
      if (!Object.hasOwn(ownConfig, key)) {
        logger.warning(
          `_extends strategy declares '${key}' in ${describeTarget(target)}, but that file does not set '${key}'.`,
        )
      }
    }

    for (const [key, value] of Object.entries(ownConfig)) {
      const strategy =
        (Object.hasOwn(strategies, key) ? strategies[key] : undefined) ??
        'override'
      if (strategy === 'override') {
        Object.defineProperty(merged, key, {
          value,
          enumerable: true,
          writable: true,
          configurable: true,
        })
        continue
      }

      const inherited = toMergeableList(
        Object.hasOwn(merged, key) ? merged[key] : undefined,
        strategy,
        key,
        `the value inherited by ${describeTarget(target)}`,
      )
      const own = toMergeableList(
        value,
        strategy,
        key,
        `the value in ${describeTarget(target)}`,
      )
      Object.defineProperty(merged, key, {
        value:
          strategy === 'append'
            ? [...inherited, ...own]
            : [...own, ...inherited],
        enumerable: true,
        writable: true,
        configurable: true,
      })
      logger.info(
        `_extends strategy ${strategy} merged ${own.length} '${key}' item(s) in ${describeTarget(target)}.`,
      )
    }
  }
  return merged
}
