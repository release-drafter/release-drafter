type ReplacePiece =
  | string
  | { readonly index: number; readonly caseOps: readonly string[] }

const substitute = (matchIndex: number, matches: readonly string[]): string => {
  if (matchIndex === 0) return matches[0] ?? ''
  let remainder = ''
  let index = matchIndex
  while (index > 0) {
    if (index < matches.length) {
      return (matches[index] || '') + remainder
    }
    remainder = String(index % 10) + remainder
    index = Math.floor(index / 10)
  }
  return `$${remainder}`
}

const applyCaseOps = (value: string, caseOps: readonly string[]): string => {
  if (caseOps.length === 0) return value
  const out: string[] = []
  let opIndex = 0
  for (let i = 0; i < value.length; i += 1) {
    const op = caseOps[opIndex]
    if (op === undefined) {
      out.push(value.slice(i))
      break
    }
    const ch = value[i]
    if (ch === undefined) break
    switch (op) {
      case 'U':
        out.push(ch.toUpperCase())
        break
      case 'u':
        out.push(ch.toUpperCase())
        opIndex += 1
        break
      case 'L':
        out.push(ch.toLowerCase())
        break
      case 'l':
        out.push(ch.toLowerCase())
        opIndex += 1
        break
      case 'E':
        out.push(value.slice(i))
        return out.join('')
    }
  }
  return out.join('')
}

/**
 * Parses a replacement string supporting `\n`, `\t`, `\\`, case modifiers
 * (`\u`, `\U`, `\l`, `\L`, `\E`), `$$`, `$&`, `$0`, and `$n`/`$nn` captures.
 */
export const parseReplaceString = (
  replaceString: string,
): ((matches: readonly string[]) => string) => {
  if (!replaceString) return () => ''

  const pieces: ReplacePiece[] = []
  const caseOps: string[] = []
  let lastIndex = 0
  let staticText = ''

  const flushStatic = () => {
    if (staticText) {
      pieces.push(staticText)
      staticText = ''
    }
  }

  for (let i = 0; i < replaceString.length; i += 1) {
    const ch = replaceString[i]
    if (ch === '\\') {
      i += 1
      if (i >= replaceString.length) break
      const next = replaceString[i]
      if (next === '\\' || next === 'n' || next === 't') {
        staticText +=
          replaceString.slice(lastIndex, i - 1) +
          (next === 'n' ? '\n' : next === 't' ? '\t' : '\\')
        lastIndex = i + 1
      } else if (
        next === 'u' ||
        next === 'U' ||
        next === 'l' ||
        next === 'L' ||
        next === 'E'
      ) {
        staticText += replaceString.slice(lastIndex, i - 1)
        lastIndex = i + 1
        caseOps.push(next)
      }
      continue
    }

    if (ch === '$') {
      i += 1
      const next = replaceString[i]
      if (next === undefined) break
      if (next === '$') {
        staticText += `${replaceString.slice(lastIndex, i - 1)}$`
        lastIndex = i + 1
      } else if (next === '0' || next === '&') {
        staticText += replaceString.slice(lastIndex, i - 1)
        flushStatic()
        pieces.push({ index: 0, caseOps: caseOps.splice(0) })
        lastIndex = i + 1
      } else if (next >= '1' && next <= '9') {
        const start = i - 1
        let index = Number(next)
        const secondDigit = replaceString[i + 1]
        if (
          secondDigit !== undefined &&
          secondDigit >= '0' &&
          secondDigit <= '9'
        ) {
          i += 1
          index = index * 10 + Number(secondDigit)
        }
        staticText += replaceString.slice(lastIndex, start)
        flushStatic()
        pieces.push({ index, caseOps: caseOps.splice(0) })
        lastIndex = i + 1
      }
    }
  }

  staticText += replaceString.slice(lastIndex)
  flushStatic()

  if (pieces.length === 1 && typeof pieces[0] === 'string') {
    const literal = pieces[0]
    return () => literal
  }

  return (matches) => {
    let result = ''
    for (const piece of pieces) {
      result +=
        typeof piece === 'string'
          ? piece
          : applyCaseOps(substitute(piece.index, matches), piece.caseOps)
    }
    return result
  }
}
