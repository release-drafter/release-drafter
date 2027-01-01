import type { ParsedReplacer } from '../../types.ts'
import { parseReplaceString } from './replace-pattern.ts'
import { selectSection } from './select-section.ts'

const getReplaceMatches = (args: unknown[]): string[] => {
  const lastArg = args[args.length - 1]
  const hasGroups = typeof lastArg === 'object' && lastArg !== null
  const matchCount = args.length - (hasGroups ? 3 : 2)

  return args.slice(0, matchCount) as string[]
}

/**
 * Applies the selected target's replacers in configuration order using the
 * shared replacement syntax.
 */
export const applyReplacers = (
  input: string,
  replacers: ParsedReplacer[] = [],
  target: NonNullable<ParsedReplacer['target']> = 'global',
): string => {
  for (const replacer of replacers) {
    if ((replacer.target ?? 'global') !== target) continue
    if (replacer.section !== undefined) {
      input =
        selectSection(input, replacer.section) ??
        (replacer['not-found'] === 'empty' ? '' : input)
      continue
    }
    const buildReplace = parseReplaceString(replacer.replace)
    const search = new RegExp(replacer.search)
    const matchState = { matched: false }
    input = input.replace(search, (...args) => {
      matchState.matched = true
      const matches = getReplaceMatches(args)
      return buildReplace(matches)
    })
    if (!matchState.matched && replacer['not-found'] === 'empty') input = ''
  }
  return input
}
