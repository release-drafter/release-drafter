import type { ParsedConfig } from '../../types.ts'
import { applyReplacers } from './apply-replacers.ts'

export type Template = {
  [key: `$${Uppercase<string>}`]: string | number | null | undefined
}

const TEMPLATE_VARIABLE_PATTERN = /(\$[A-Z_]*[A-Z])/g

/**
 * Returns whether template contains a dollar template token present in
 * variables
 */
export const hasTemplateVariable = (
  template: string,
  variables: Readonly<Record<string, unknown>>,
): boolean =>
  (template.match(TEMPLATE_VARIABLE_PATTERN) ?? []).some((key) =>
    Object.hasOwn(variables, key),
  )

/**
 * Replaces all uppercase dollar templates with their string representation from
 * object if replacement is undefined in object the dollar template string is
 * left untouched
 */
export const renderTemplate = (params: {
  template: string
  object: Template
  replacers?: ParsedConfig['replacers']
}) => {
  const { template, object, replacers } = params

  const input = template.replace(
    TEMPLATE_VARIABLE_PATTERN,
    (_, key: string): string => {
      if (!Object.hasOwn(object, key)) return key
      const value = object[key as keyof Template]
      return value === undefined || value === null ? key : `${value}`
    },
  )

  return applyReplacers(input, replacers)
}
