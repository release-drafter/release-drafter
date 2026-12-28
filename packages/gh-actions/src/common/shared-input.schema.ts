import process from 'node:process'
import { type } from 'arktype'

/**
 * Resolves the GitHub token from the explicit action input or `GITHUB_TOKEN`,
 * propagating an explicit input to `process.env.GITHUB_TOKEN` when unset.
 */
export const resolveActionToken = <T extends { token?: string }>(
  inputs: T,
): T & { token: string } => {
  const token = inputs.token || process.env.GITHUB_TOKEN || ''
  if (token && !process.env.GITHUB_TOKEN) process.env.GITHUB_TOKEN = token
  return { ...inputs, token }
}

/**
 * Parses a GitHub Action boolean input (`true`/`false`, case-insensitive) or
 * native boolean, since `@actions/core` `getInput()` always returns strings.
 */
export const actionBooleanSchema = type('boolean').or(
  type('string.lower').to('string.boolean.parse'),
)

/**
 * Parses a GitHub Action `latest` input (`true`/`false`/`legacy`,
 * case-insensitive) or native boolean.
 */
export const actionLatestSchema = type('boolean').or(
  type('string.lower').to("string.boolean.parse | 'legacy'"),
)

/**
 * Parses a GitHub Action positive integer input (such as a pull request number)
 * from a base-10 integer string or safe positive integer, since `@actions/core`
 * `getInput()` always returns strings.
 */
export const actionPositiveIntegerSchema = type(
  '0 < number.integer <= 9007199254740991',
).or(type('string.integer.parse').to('number.integer > 0'))

/** Input fields shared across all GitHub Actions entrypoints. */
export const sharedActionInputDefinition = {
  'config-name': "string = 'release-drafter.yml'",
  token: type('string > 0').message(
    "Unable to find a token. Please see input 'token'.",
  ),
} as const
