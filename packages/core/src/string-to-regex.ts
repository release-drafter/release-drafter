const regexLiteral = /^\/.+\/[AJUXgimsuxy]*$/
const supportedFlags = new Set('gimsuy')

/** Parses a `/pattern/flags` literal into its source and supported JS flags. */
export const parseRegexLiteral = (
  value: string,
): { source: string; flags: string } | undefined => {
  if (!regexLiteral.test(value)) return undefined

  const delimiter = value.lastIndexOf('/')
  const flags = [...new Set(value.slice(delimiter + 1))]
    .filter((flag) => supportedFlags.has(flag))
    .join('')
  return { source: value.slice(1, delimiter), flags }
}

/** Converts a regex literal or plain text matcher into a regular expression. */
export const stringToRegex = (search: string) => {
  const literal = parseRegexLiteral(search)
  if (!literal) return new RegExp(RegExp.escape(search), 'g')
  return new RegExp(literal.source, literal.flags)
}

/**
 * Converts a regex literal or plain text matcher into a stateless regular
 * expression (`g` and `y` flags stripped so repeated `.test()`/`.exec()` calls
 * never depend on `lastIndex`).
 */
export const stringToStatelessRegex = (search: string) => {
  const literal = parseRegexLiteral(search)
  if (!literal) return new RegExp(RegExp.escape(search))
  return new RegExp(literal.source, literal.flags.replace(/[gy]/g, ''))
}
