import type { getVersionInfo } from './get-version-info.ts'
import { renderTemplate } from './render-template/index.ts'

/** Renders a release field template (e.g. release name or tag name) with version variables. */
export const renderVersionedTemplate = (params: {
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
