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

/** Input fields shared across all GitHub Actions entrypoints. */
export const sharedActionInputDefinition = {
  'config-name': "string = 'release-drafter.yml'",
  token: type('string > 0').message(
    "Unable to find a token. Please see input 'token'.",
  ),
} as const
