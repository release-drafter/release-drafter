export const getHeaderValue = (
  headers: Record<string, unknown> | undefined,
  headerName: string,
): string | undefined => {
  if (!headers) return undefined
  const lower = headerName.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (
      key.toLowerCase() === lower &&
      (typeof value === 'string' || typeof value === 'number')
    ) {
      return String(value)
    }
  }
  return undefined
}

export const getNextLinkUrl = (
  linkHeader: string | undefined,
): string | undefined => linkHeader?.match(/<([^<>]+)>;\s*rel="next"/)?.[1]
