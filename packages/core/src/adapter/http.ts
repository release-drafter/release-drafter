export const readBoundedBody = async (
  response: Response,
  maximum: number,
  label: string,
): Promise<Uint8Array> => {
  const advertisedLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(advertisedLength) && advertisedLength > maximum) {
    await response.body?.cancel()
    throw new Error(
      `${label} response exceeded the ${maximum} byte response-size limit`,
    )
  }
  if (!response.body) return new Uint8Array()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > maximum) {
        await reader.cancel()
        throw new Error(
          `${label} response exceeded the ${maximum} byte response-size limit`,
        )
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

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
