import type { ParsedConfig } from '../../types.ts'
import { applyReplacers } from './apply-replacers.ts'

export type Template = {
  [key: `$${Uppercase<string>}`]: string | number | null | undefined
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

  const input = template.replace(
    /(\$[A-Z_]*[A-Z])/g,
    (_, key: string): string => {
      if (!Object.hasOwn(object, key)) return key
      const value = object[key as keyof Template]
      return value === undefined || value === null ? key : `${value}`
    },
  )

  return applyReplacers(input, replacers)
}
