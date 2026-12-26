import type { ParsedConfig } from '../../types.ts'
import { applyReplacers } from './apply-replacers.ts'

export type Template = {
  [key: `$${Uppercase<string>}`]:
    | string
    | number
    | null
    | undefined
    | NestedTemplate
}
export type NestedTemplate = {
  template: string
  [key: `$${Uppercase<string>}`]:
    | string
    | number
    | null
    | undefined
    | NestedTemplate
}

/**
 * replaces all uppercase dollar templates with their string representation from object
 * if replacement is undefined in object the dollar template string is left untouched
 */
export const renderTemplate = (params: {
  template: string
  object: Template
  replacers?: ParsedConfig['replacers']
}) => {
  const { template, object, replacers } = params

  const isValidKey = (key: unknown): key is keyof typeof object =>
    (key as keyof typeof object) in object &&
    object[key as keyof typeof object] !== undefined &&
    object[key as keyof typeof object] !== null

  const input = template.replace(/(\$[A-Z_]+)/g, (_, match: string): string => {
    // A trailing underscore may be literal text rather than part of the name
    // (e.g. `$MAJOR_$MINOR`), so drop it when the full name is unknown.
    const name = match.replace(/_+$/, '')
    const k = isValidKey(match) ? match : isValidKey(name) ? name : null
    if (k === null) {
      return match
    }

    const suffix = match.slice(k.length)
    if (typeof object[k] === 'object') {
      const nested = object[k] as NestedTemplate
      return (
        renderTemplate({
          template: nested.template,
          object: nested,
        }) + suffix
      )
    }
    return `${object[k]}${suffix}`
  })

  return applyReplacers(input, replacers)
}
