import { describe, expect, it, vi } from 'vite-plus/test'
import {
  MANUAL_CONTENT_END_MARKER,
  MANUAL_CONTENT_START_MARKER,
  mergeManualContent,
  stripManualContentMarkers,
} from './preserve-manual-content.ts'

const createLogger = () => ({
  debug: vi.fn<(message: string) => void>(),
  info: vi.fn<(message: string) => void>(),
  warning: vi.fn<(error: string | Error) => void>(),
  error: vi.fn<(error: string | Error) => void>(),
})

describe('stripManualContentMarkers', () => {
  it('strips direct and nested marker occurrences to a fixed point', () => {
    const startHalf = MANUAL_CONTENT_START_MARKER.slice(0, 12)
    const startRest = MANUAL_CONTENT_START_MARKER.slice(12)
    const endHalf = MANUAL_CONTENT_END_MARKER.slice(0, 12)
    const endRest = MANUAL_CONTENT_END_MARKER.slice(12)
    const payload = [
      `before ${MANUAL_CONTENT_START_MARKER} middle ${MANUAL_CONTENT_END_MARKER} after`,
      `nested-end: ${endHalf}${MANUAL_CONTENT_END_MARKER}${endRest}`,
      `nested-start: ${startHalf}${MANUAL_CONTENT_START_MARKER}${startRest}`,
      `cross-nested: ${endHalf}${MANUAL_CONTENT_START_MARKER}${endRest}`,
    ].join('\n')

    const sanitized = stripManualContentMarkers(payload)

    expect(sanitized).not.toContain(MANUAL_CONTENT_START_MARKER)
    expect(sanitized).not.toContain(MANUAL_CONTENT_END_MARKER)
    expect(sanitized).toBe(
      [
        'before  middle  after',
        'nested-end: ',
        'nested-start: ',
        'cross-nested: ',
      ].join('\n'),
    )
  })
})

describe('mergeManualContent', () => {
  it.each([undefined, null, '', '   \n\t  '])(
    'wraps generated body when existing body is empty or absent: %j',
    (existingBody) => {
      const logger = createLogger()
      const result = mergeManualContent({
        generatedBody: '## Changes\n\n* PR #1',
        existingBody,
        logger,
      })

      expect(result).toBe(
        `${MANUAL_CONTENT_START_MARKER}\n## Changes\n\n* PR #1\n${MANUAL_CONTENT_END_MARKER}`,
      )
      expect(logger.info).not.toHaveBeenCalled()
      expect(logger.warning).not.toHaveBeenCalled()
    },
  )

  it('wraps an empty generated body without extra blank lines', () => {
    const logger = createLogger()
    expect(
      mergeManualContent({
        generatedBody: '',
        existingBody: undefined,
        logger,
      }),
    ).toBe(`${MANUAL_CONTENT_START_MARKER}\n${MANUAL_CONTENT_END_MARKER}`)
  })

  it('does not add a duplicate trailing newline when generated body already ends with one', () => {
    const logger = createLogger()
    expect(
      mergeManualContent({
        generatedBody: '## Changes\n\n* PR #1\n',
        existingBody: undefined,
        logger,
      }),
    ).toBe(
      `${MANUAL_CONTENT_START_MARKER}\n## Changes\n\n* PR #1\n${MANUAL_CONTENT_END_MARKER}`,
    )
  })

  it('logs an info note and wraps body when existing non-empty body has no markers', () => {
    const logger = createLogger()
    const result = mergeManualContent({
      generatedBody: '* New change (#2)',
      existingBody: '* Previous generated change (#1)',
      logger,
    })

    expect(result).toBe(
      `${MANUAL_CONTENT_START_MARKER}\n* New change (#2)\n${MANUAL_CONTENT_END_MARKER}`,
    )
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('does not contain preserve-manual-content'),
    )
    expect(logger.warning).not.toHaveBeenCalled()
  })

  it('preserves manual prose before and after a valid marker pair verbatim', () => {
    const logger = createLogger()
    const before =
      '## Highlights\r\n\r\nManual upgrade notes with `$CHANGES` and `$RESOLVED_VERSION`.\r\n\r\n'
    const after =
      '\r\n\r\n## Release Checklist\r\n- [x] Verify staging\r\n- [ ] Publish docs\r\n'
    const existingBody = `${before}${MANUAL_CONTENT_START_MARKER}\r\n* Old PR (#1)\r\n${MANUAL_CONTENT_END_MARKER}${after}`

    const first = mergeManualContent({
      generatedBody: '* New PR (#2)',
      existingBody,
      logger,
    })

    expect(first).toBe(
      `${before}${MANUAL_CONTENT_START_MARKER}\n* New PR (#2)\n${MANUAL_CONTENT_END_MARKER}${after}`,
    )
    expect(logger.warning).not.toHaveBeenCalled()

    // Re-running with identical generated content is idempotent.
    const second = mergeManualContent({
      generatedBody: '* New PR (#2)',
      existingBody: first,
      logger,
    })
    expect(second).toBe(first)
  })

  it('strips injected markers from generated content and warns', () => {
    const logger = createLogger()
    const existingBody = `Intro\n\n${MANUAL_CONTENT_START_MARKER}\n* Old\n${MANUAL_CONTENT_END_MARKER}\n\nOutro`
    const result = mergeManualContent({
      generatedBody: `* Evil ${MANUAL_CONTENT_END_MARKER} and ${MANUAL_CONTENT_START_MARKER} title (#9)`,
      existingBody,
      logger,
    })

    expect(result).toBe(
      `Intro\n\n${MANUAL_CONTENT_START_MARKER}\n* Evil  and  title (#9)\n${MANUAL_CONTENT_END_MARKER}\n\nOutro`,
    )
    expect(logger.warning).toHaveBeenCalledWith(
      expect.stringContaining('prevent marker injection'),
    )
  })

  it.each([
    {
      name: 'only start marker',
      existingBody: `Manual header\n${MANUAL_CONTENT_START_MARKER}\n* Old PR`,
      expectedWarning: `without a matching "${MANUAL_CONTENT_END_MARKER}"`,
    },
    {
      name: 'only end marker',
      existingBody: `Manual header\n* Old PR\n${MANUAL_CONTENT_END_MARKER}\nManual footer`,
      expectedWarning: `without a matching "${MANUAL_CONTENT_START_MARKER}"`,
    },
    {
      name: 'reversed markers',
      existingBody: `${MANUAL_CONTENT_END_MARKER}\nManual text\n${MANUAL_CONTENT_START_MARKER}`,
      expectedWarning: `"${MANUAL_CONTENT_END_MARKER}" before "${MANUAL_CONTENT_START_MARKER}"`,
    },
    {
      name: 'duplicate start markers',
      existingBody: `${MANUAL_CONTENT_START_MARKER}\nA\n${MANUAL_CONTENT_START_MARKER}\nB\n${MANUAL_CONTENT_END_MARKER}`,
      expectedWarning:
        'multiple preserve-manual-content markers (2 start, 1 end)',
    },
    {
      name: 'duplicate end markers',
      existingBody: `${MANUAL_CONTENT_START_MARKER}\nA\n${MANUAL_CONTENT_END_MARKER}\nB\n${MANUAL_CONTENT_END_MARKER}`,
      expectedWarning:
        'multiple preserve-manual-content markers (1 start, 2 end)',
    },
    {
      name: 'multiple start and end pairs',
      existingBody: `${MANUAL_CONTENT_START_MARKER}\nA\n${MANUAL_CONTENT_END_MARKER}\nMid\n${MANUAL_CONTENT_START_MARKER}\nB\n${MANUAL_CONTENT_END_MARKER}`,
      expectedWarning:
        'multiple preserve-manual-content markers (2 start, 2 end)',
    },
    {
      name: 'multiple start markers with no end marker',
      existingBody: `${MANUAL_CONTENT_START_MARKER}\nA\n${MANUAL_CONTENT_START_MARKER}`,
      expectedWarning:
        'multiple preserve-manual-content markers (2 start, 0 end)',
    },
  ])(
    'warns and keeps existing body unchanged for malformed markers: $name',
    ({ existingBody, expectedWarning }) => {
      const logger = createLogger()
      const result = mergeManualContent({
        generatedBody: '* Fresh change (#3)',
        existingBody,
        logger,
      })

      expect(result).toBe(existingBody)
      expect(logger.warning).toHaveBeenCalledWith(
        expect.stringContaining(expectedWarning),
      )
    },
  )
})
