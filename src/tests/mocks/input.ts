import type { actionInputSchema as autolabelerInputSchema } from '@release-drafter/gh-actions/autolabeler'
import type { actionInputSchema as checkPrInputSchema } from '@release-drafter/gh-actions/check-pr'
import type { actionInputSchema } from '@release-drafter/gh-actions/drafter'
import { expect, vi } from 'vite-plus/test'

/**
 * Mocking GitHub Action inputs for testing.
 *
 * The defined environments variables will determine the behavior of `@actions/core.getInput()`
 * when it is executed.
 */
export const mockInput = async (
  key: Extract<
    | keyof typeof actionInputSchema.inferIn
    | keyof typeof autolabelerInputSchema.inferIn
    | keyof typeof checkPrInputSchema.inferIn,
    string
  >,
  value: string,
) => {
  const envKey = `INPUT_${key.replace(/ /g, '_').toUpperCase()}`

  vi.stubEnv(envKey, value)

  // Verify the context has been set up correctly
  const dynamicGetInput = (await import('@actions/core')).getInput
  expect(dynamicGetInput(key)).toEqual(value)
}
