export const trimTrailingSlashes = (value: string): string =>
  value.replace(/\/+$/, '')

export const stripBranchRefPrefix = (ref: string): string =>
  ref.replace(/^refs\/heads\//, '')

export const stripTagRefPrefix = (ref: string): string =>
  ref.replace(/^refs\/tags\//, '')

export const stripTagPrefix = (value: string, tagPrefix?: string): string =>
  tagPrefix && value.startsWith(tagPrefix)
    ? value.slice(tagPrefix.length)
    : value

export const redactToken = (value: string, token: string): string =>
  token ? value.split(token).join('[REDACTED]') : value

export const formatErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const decodeBase64Content = (content: string): string =>
  Buffer.from(content.replace(/\s/gu, ''), 'base64').toString('utf8')
