const subMillisecondRemainder = (timestamp: string): string => {
  const match = /:\d{2}\.(\d+)/.exec(timestamp)
  if (!match || match[1].length <= 3) return ''
  return match[1].slice(3).replace(/0+$/, '')
}

export const parseTimestampMs = (
  timestamp: string | null | undefined,
): number | undefined => {
  if (!timestamp) return undefined
  const ms = Date.parse(timestamp)
  return Number.isFinite(ms) ? ms : undefined
}

export const compareTimestamps = (a: string, b: string): number => {
  const aTime = parseTimestampMs(a)
  const bTime = parseTimestampMs(b)
  if (aTime !== undefined && bTime !== undefined) {
    if (aTime !== bTime) return aTime - bTime
    const aSubMs = subMillisecondRemainder(a)
    const bSubMs = subMillisecondRemainder(b)
    return aSubMs === bSubMs ? 0 : aSubMs < bSubMs ? -1 : 1
  }
  return a === b ? 0 : a < b ? -1 : 1
}

export const compareOptionalTimestamps = (
  left: string | null | undefined,
  right: string | null | undefined,
): number => {
  if (left && right) return compareTimestamps(left, right)
  if (!left && !right) return 0
  return left ? 1 : -1
}

/**
 * Checks whether an ISO-8601 timestamp falls strictly after `since` (when set)
 * and at or before `until` (when set). Fails closed on missing or invalid
 * dates.
 */
export const isTimestampInWindow = (
  timestamp: string | null | undefined,
  window: { since?: string | undefined; until?: string | undefined },
): boolean => {
  const valueMs = parseTimestampMs(timestamp)
  if (valueMs === undefined) return false
  if (window.since !== undefined) {
    const sinceMs = parseTimestampMs(window.since)
    if (sinceMs === undefined || valueMs <= sinceMs) return false
  }
  if (window.until !== undefined) {
    const untilMs = parseTimestampMs(window.until)
    if (untilMs === undefined || valueMs > untilMs) return false
  }
  return true
}

export const isEmptyTimestampWindow = (window: {
  since?: string | undefined
  until?: string | undefined
}): boolean => {
  if (window.since !== undefined) {
    const sinceMs = parseTimestampMs(window.since)
    if (sinceMs === undefined) return true
    if (window.until !== undefined) {
      const untilMs = parseTimestampMs(window.until)
      if (untilMs === undefined || untilMs <= sinceMs) return true
    }
  } else if (window.until !== undefined) {
    if (parseTimestampMs(window.until) === undefined) return true
  }
  return false
}
