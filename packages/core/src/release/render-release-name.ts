import type { Logger } from '../ports.ts'
import type { ParsedConfig } from '../types.ts'
import type { getVersionInfo } from './get-version-info.ts'
import { renderVersionedTemplate } from './render-versioned-template.ts'

/**
 * Renders the release name,
 * based on the input and config.
 */
export const renderReleaseName = (params: {
  inputName: string | undefined
  config: Pick<ParsedConfig, 'name-template'>
  versionInfo: ReturnType<typeof getVersionInfo>
  logger: Logger
}) => {
  const name = renderVersionedTemplate({
    input: params.inputName,
    fallbackTemplate: params.config['name-template'],
    versionInfo: params.versionInfo,
  })
  params.logger.debug(`name: ${name}`)
  return name
}
