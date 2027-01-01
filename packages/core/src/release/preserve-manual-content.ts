import type { Logger } from '#/ports.ts'

export const MANUAL_CONTENT_START_MARKER = '<!-- release-drafter:start -->'
export const MANUAL_CONTENT_END_MARKER = '<!-- release-drafter:end -->'

const findMarkerIndices = (text: string, marker: string): number[] => {
  const indices: number[] = []
  let fromIndex = 0
  while (fromIndex <= text.length) {
    const index = text.indexOf(marker, fromIndex)
    if (index === -1) break
    indices.push(index)
    fromIndex = index + marker.length
  }
  return indices
}

export const stripManualContentMarkers = (text: string): string => {
  let sanitized = text
  while (
    sanitized.includes(MANUAL_CONTENT_START_MARKER) ||
    sanitized.includes(MANUAL_CONTENT_END_MARKER)
  ) {
    sanitized = sanitized
      .replaceAll(MANUAL_CONTENT_START_MARKER, '')
      .replaceAll(MANUAL_CONTENT_END_MARKER, '')
  }
  return sanitized
}

const wrapGeneratedBody = (body: string): string => {
  if (body.length === 0) {
    return `${MANUAL_CONTENT_START_MARKER}\n${MANUAL_CONTENT_END_MARKER}`
  }
  const trailingNewline = body.endsWith('\n') ? '' : '\n'
  return `${MANUAL_CONTENT_START_MARKER}\n${body}${trailingNewline}${MANUAL_CONTENT_END_MARKER}`
}

export const mergeManualContent = (params: {
  generatedBody: string
  existingBody?: string | null
  logger: Logger
}): string => {
  const { generatedBody, existingBody, logger } = params
  const sanitizedGeneratedBody = stripManualContentMarkers(generatedBody)
  if (sanitizedGeneratedBody !== generatedBody) {
    logger.warning(
      'Removed preserve-manual-content marker from generated release body to prevent marker injection.',
    )
  }
  const wrapped = wrapGeneratedBody(sanitizedGeneratedBody)

  if (existingBody == null || existingBody.trim().length === 0) {
    return wrapped
  }

  const startIndices = findMarkerIndices(
    existingBody,
    MANUAL_CONTENT_START_MARKER,
  )
  const endIndices = findMarkerIndices(existingBody, MANUAL_CONTENT_END_MARKER)

  if (startIndices.length === 0 && endIndices.length === 0) {
    logger.info(
      `Existing release body does not contain preserve-manual-content markers (${MANUAL_CONTENT_START_MARKER} and ${MANUAL_CONTENT_END_MARKER}). Adding markers now so manual content outside them will be preserved on subsequent runs.`,
    )
    return wrapped
  }

  if (startIndices.length === 1 && endIndices.length === 1) {
    const [startIndex] = startIndices
    const [endIndex] = endIndices
    if (
      startIndex !== undefined &&
      endIndex !== undefined &&
      startIndex < endIndex
    ) {
      const before = existingBody.slice(0, startIndex)
      const after = existingBody.slice(
        endIndex + MANUAL_CONTENT_END_MARKER.length,
      )
      return `${before}${wrapped}${after}`
    }
    logger.warning(
      `Existing release body contains "${MANUAL_CONTENT_END_MARKER}" before "${MANUAL_CONTENT_START_MARKER}". Keeping the existing release body unchanged to avoid overwriting manual content.`,
    )
    return existingBody
  }

  if (startIndices.length === 1 && endIndices.length === 0) {
    logger.warning(
      `Existing release body contains "${MANUAL_CONTENT_START_MARKER}" without a matching "${MANUAL_CONTENT_END_MARKER}". Keeping the existing release body unchanged to avoid overwriting manual content.`,
    )
    return existingBody
  }

  if (startIndices.length === 0 && endIndices.length === 1) {
    logger.warning(
      `Existing release body contains "${MANUAL_CONTENT_END_MARKER}" without a matching "${MANUAL_CONTENT_START_MARKER}". Keeping the existing release body unchanged to avoid overwriting manual content.`,
    )
    return existingBody
  }

  logger.warning(
    `Existing release body contains multiple preserve-manual-content markers (${startIndices.length} start, ${endIndices.length} end). Expected a single "${MANUAL_CONTENT_START_MARKER}" followed by "${MANUAL_CONTENT_END_MARKER}". Keeping the existing release body unchanged to avoid overwriting manual content.`,
  )
  return existingBody
}
