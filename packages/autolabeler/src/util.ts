import { noopLogger as coreNoopLogger } from '@release-drafter/core'

export type Logger = {
  warning(message: string): void
}

export const noopLogger: Logger = coreNoopLogger
