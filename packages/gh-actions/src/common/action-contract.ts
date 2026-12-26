import * as core from '@actions/core'
import { resolveActionToken } from './shared-input.schema.ts'

type StringKeyOf<Value> = Extract<keyof Value, string>

/** Define every action input name exactly once and require complete coverage. */
export const defineActionInputNames =
  <Input>() =>
  <const Names extends readonly StringKeyOf<Input>[]>(
    names: Names,
    ..._missing: Exclude<StringKeyOf<Input>, Names[number]> extends never
      ? []
      : [never]
  ): Names =>
    names

type InputValues<Names extends readonly string[]> = Partial<
  Record<Names[number], string>
>

/** Read the inputs declared by an action contract, omitting unset values. */
export const readActionInputs = <const Names extends readonly string[]>(
  names: Names,
): InputValues<Names> => {
  const inputs: InputValues<Names> = {}
  for (const name of names as readonly Names[number][]) {
    const value = core.getInput(name)
    if (value) inputs[name] = value
  }
  return inputs
}

/** Read, resolve token fallback for, and validate an action's inputs. */
export const parseActionInputs = <
  Output extends { token?: string },
  const Names extends readonly StringKeyOf<Output>[],
>(
  names: Names,
  schema: { assert(input: unknown): Output },
  ..._missing: Exclude<StringKeyOf<Output>, Names[number]> extends never
    ? []
    : [never]
): Output => schema.assert(resolveActionToken(readActionInputs(names)))

type OutputValues<Names extends readonly string[]> = Record<
  Names[number],
  unknown
>

/** Write every defined output through the names declared by the contract. */
export const writeActionOutputs = <const Names extends readonly string[]>(
  names: Names,
  values: OutputValues<Names>,
): void => {
  for (const name of names as readonly Names[number][]) {
    const value = values[name]
    if (value !== undefined) core.setOutput(name, value)
  }
}
