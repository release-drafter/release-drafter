import { sanitizeAssetFilename } from '@release-drafter/core'

export const GITLAB_RELEASE_ASSETS_PACKAGE_NAME = 'release-assets' as const
const GITLAB_MAX_PACKAGE_SEGMENT_LENGTH = 255
// Mirrors GitLab Releases::Link::FILEPATH_REGEX + FILEPATH_MAX_LENGTH (128):
// leading '/', 3..127 chars after '/', ending with an ASCII alphanumeric char.
const GITLAB_DIRECT_ASSET_PATH_RE = /^\/[a-zA-Z0-9._-]{2,126}[a-zA-Z0-9]$/

/**
 * Sanitize a release tag for GitLab Generic Packages `package_version`
 * (`\A(\.?[\w+-]+\.?)+\z` without consecutive dots).
 */
export const sanitizeGitLabPackageVersion = (tagName: string): string => {
  const normalized = tagName.normalize('NFD').replace(/\p{Mn}/gu, '')
  let value = normalized.replace(/[^a-zA-Z0-9._+-]+/g, '-')
  value = value.replace(/\.{2,}/g, '.')
  value = value.replace(/-{2,}/g, '-')
  value = value.replace(/^[.-]+|[.-]+$/g, '')
  if (value.length > GITLAB_MAX_PACKAGE_SEGMENT_LENGTH) {
    value = value
      .slice(0, GITLAB_MAX_PACKAGE_SEGMENT_LENGTH)
      .replace(/[.-]+$/g, '')
  }
  if (!value || !/[a-zA-Z0-9_+-]/.test(value)) return '0.0.0'
  return value
}

/**
 * Sanitize a local filename for GitLab Generic Packages `file_name`
 * (`[a-zA-Z0-9._-]+`, without `..`).
 */
export const sanitizeGitLabPackageFileName = (name: string): string =>
  sanitizeAssetFilename(name, {
    allowedCharPattern: /[a-zA-Z0-9_-]/,
    disallowedRunsPattern: /[^a-zA-Z0-9_-]+/g,
    maxLength: GITLAB_MAX_PACKAGE_SEGMENT_LENGTH,
  })

export const toGitLabDirectAssetPath = (
  fileName: string,
): string | undefined => {
  const candidate = `/${fileName}`
  return GITLAB_DIRECT_ASSET_PATH_RE.test(candidate) ? candidate : undefined
}

export const extractDirectAssetPath = (
  directAssetUrl: string | null | undefined,
  tagName: string,
): string | undefined => {
  if (!directAssetUrl) return undefined
  try {
    const pathname = new URL(directAssetUrl).pathname
    const releasesMarker = '/-/releases/'
    const releasesIndex = pathname.indexOf(releasesMarker)
    if (releasesIndex === -1) return undefined
    const afterReleases = pathname.slice(releasesIndex + releasesMarker.length)
    const encodedTag = encodeURIComponent(tagName)
    const slashEncodedTag = tagName.split('/').map(encodeURIComponent).join('/')
    let afterTag: string | undefined
    for (const prefix of [
      `${encodedTag}/downloads/`,
      `${slashEncodedTag}/downloads/`,
    ]) {
      if (afterReleases.startsWith(prefix)) {
        afterTag = afterReleases.slice(prefix.length)
        break
      }
    }
    if (afterTag === undefined) {
      const downloadsIndex = afterReleases.indexOf('/downloads/')
      if (downloadsIndex === -1) return undefined
      afterTag = afterReleases.slice(downloadsIndex + '/downloads/'.length)
    }
    if (!afterTag) return undefined
    const rawPath = `/${afterTag}`
    try {
      return decodeURIComponent(rawPath)
    } catch {
      return rawPath
    }
  } catch {
    return undefined
  }
}
