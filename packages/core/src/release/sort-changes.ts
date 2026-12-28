import { changeDate, changeTitle } from '../change.ts'
import type { Config } from '../config/config-defaults.ts'
import type { Logger } from '../ports.ts'
import { parseTimestampMs } from '../timestamps.ts'
import type { Change } from '../types.ts'

export const sortChanges = (params: {
  changes: Change[]
  logger: Logger
  config: Pick<Config, 'sort-by' | 'sort-direction'>
}) => {
  const {
    changes,
    logger,
    config: { 'sort-by': sortBy, 'sort-direction': sortDirection },
  } = params

  const sort = sortDirection === 'ascending' ? sortAscending : sortDescending

  const keyed = structuredClone(changes).map((change) => {
    const raw = sortBy === 'title' ? changeTitle(change) : changeDate(change)
    return {
      change,
      key: sortBy === 'date' ? parseDate(raw, logger) : raw,
    }
  })

  return keyed.sort((a, b) => sort(a.key, b.key)).map(({ change }) => change)
}

type TData = string | number | null | undefined

const parseDate = (
  value: string | null | undefined,
  logger: Logger,
): number | null | undefined => {
  if (value == null) return value
  const timestamp = parseTimestampMs(value)
  if (timestamp === undefined) {
    logger.warning(`Failed to parse change date "${value}". Sorting it last.`)
    return undefined
  }
  return timestamp
}

const sortAscending = (a: TData, b: TData) => {
  if (a == null && b == null) return 0
  if (a == null) return 1
  if (b == null) return -1
  if (a > b) return 1
  if (a < b) return -1
  return 0
}

const sortDescending = (a: TData, b: TData) => {
  if (a == null && b == null) return 0
  if (a == null) return 1
  if (b == null) return -1
  return sortAscending(a, b) * -1
}
