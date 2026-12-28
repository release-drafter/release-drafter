import {
  type Logger as CoreLogger,
  noopLogger as coreNoopLogger,
} from '@release-drafter/core'

export type Logger = Pick<CoreLogger, 'warning'>

export const noopLogger: Logger = coreNoopLogger
