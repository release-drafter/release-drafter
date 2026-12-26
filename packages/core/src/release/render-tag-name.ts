import type { Logger } from '../ports.ts'
import type { ParsedConfig } from '../types.ts'
import type { getVersionInfo } from './get-version-info.ts'
import { renderVersionedTemplate } from './render-versioned-template.ts'

/**
 * Renders the tag name for the release,
 * based on the input and config.
 */
export const renderTagName = (params: {
  inputTagName: string | undefined
  config: Pick<ParsedConfig, 'tag-template'>
  versionInfo: ReturnType<typeof getVersionInfo>
  logger: Logger
}) => {
  const tagName = renderVersionedTemplate({
    input: params.inputTagName,
    fallbackTemplate: params.config['tag-template'],
    versionInfo: params.versionInfo,
  })
  params.logger.debug(`tag: ${tagName}`)
  return tagName
}
