import type { Logger } from '../ports.ts'
import type { ParsedConfig } from '../types.ts'
import type { getVersionInfo } from './get-version-info.ts'
import { renderTemplate } from './render-template/index.ts'

/** Renders a release field template (e.g. release name or tag name) with version variables. */
const renderVersionedTemplate = (params: {
  input: string | undefined
  fallbackTemplate: string | undefined
  versionInfo: ReturnType<typeof getVersionInfo>
}): string => {
  const { input, fallbackTemplate, versionInfo } = params
  if (input === undefined) {
    return versionInfo
      ? renderTemplate({
          template: fallbackTemplate || '',
          object: versionInfo,
        })
      : ''
  }
  return versionInfo
    ? renderTemplate({
        template: input,
        object: versionInfo,
      })
    : input
}

/** Renders the release name based on input and config. */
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

/** Renders the tag name for the release based on input and config. */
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
