import { type, type Traversal } from 'arktype'

export const nonArrayObject = (value: object, ctx: Traversal) =>
  (typeof value === 'object' && !Array.isArray(value)) ||
  ctx.mustBe('an object')

export const plainObject = type('object').narrow(nonArrayObject)
