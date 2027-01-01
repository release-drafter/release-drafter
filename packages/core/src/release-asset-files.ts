import { open, stat } from 'node:fs/promises'

export const getReadableFileSize = async (file: string): Promise<number> => {
  // Check regular-file status before open() so FIFOs/pipes do not block and
  // directories fail before deleting any replaced remote asset.
  const preStat = await stat(file)
  if (!preStat.isFile()) {
    throw new Error(`Release asset "${file}" is not a regular file.`)
  }
  const handle = await open(file, 'r')
  try {
    const fileStat = await handle.stat()
    if (!fileStat.isFile()) {
      throw new Error(`Release asset "${file}" is not a regular file.`)
    }
    return fileStat.size
  } finally {
    await handle.close()
  }
}

/**
 * Shared NFD/dot-prefix filename sanitizer parameterized by allowed character
 * set and optional maximum length.
 */
export const sanitizeAssetFilename = (
  name: string,
  options: {
    allowedCharPattern: RegExp
    disallowedRunsPattern: RegExp
    maxLength?: number
  },
): string => {
  const normalized = name.normalize('NFD').replace(/\p{Mn}/gu, '')
  const firstDot = normalized.indexOf('.')
  const needsDefaultPrefix =
    firstDot !== -1 &&
    !options.allowedCharPattern.test(normalized.slice(0, firstDot))
  let value = normalized.replace(options.disallowedRunsPattern, '.')
  value = value.replace(/\.{2,}/g, '.')
  value = value.replace(/^\.+|\.+$/g, '')
  if (!value) return 'default'
  value = needsDefaultPrefix ? `default.${value}` : value
  if (options.maxLength !== undefined && value.length > options.maxLength) {
    value = value.slice(0, options.maxLength).replace(/\.+$/g, '')
  }
  return value || 'default'
}

/**
 * Mimic GitHub's server-side release asset filename sanitization (matching `gh
 * release upload --clobber`) so pre-write collision detection and existing
 * asset replacement work for files with spaces, diacritics, or special chars.
 */
export const sanitizeReleaseAssetName = (name: string): string =>
  sanitizeAssetFilename(name, {
    allowedCharPattern: /[a-zA-Z0-9\-_+@]/,
    disallowedRunsPattern: /[^a-zA-Z0-9\-_+@]+/g,
  })

export const formatAssetCollisionError = (params: {
  existingFile: string
  existingName: string
  existingSanitizedName: string
  file: string
  name: string
  sanitizedName: string
  normalizedKey: string
}): string => {
  const {
    existingFile,
    existingName,
    existingSanitizedName,
    file,
    name,
    sanitizedName,
    normalizedKey,
  } = params
  if (existingName === name) {
    return `Release assets must have unique names: "${existingFile}" and "${file}" both upload as "${name}".`
  }
  if (existingSanitizedName === sanitizedName) {
    return `Release assets must have unique names: "${existingFile}" ("${existingName}") and "${file}" ("${name}") both normalize to "${sanitizedName}".`
  }
  return `Release assets must have unique names: "${existingFile}" ("${existingName}") and "${file}" ("${name}") collide case-insensitively as "${normalizedKey}".`
}

export type RegisteredAsset = {
  name: string
  sanitizedName: string
  file: string
  canonical?: string
}

export const registerUniqueAssetName = (
  seen: Map<string, RegisteredAsset>,
  params: {
    name: string
    file: string
    sanitizeName: (name: string) => string
    canonical?: string
  },
): boolean => {
  const sanitizedName = params.sanitizeName(params.name)
  const normalizedKey = sanitizedName.toLowerCase()
  const existing = seen.get(normalizedKey)
  if (existing) {
    if (
      params.canonical !== undefined &&
      existing.canonical === params.canonical
    ) {
      return false
    }
    throw new Error(
      formatAssetCollisionError({
        existingFile: existing.file,
        existingName: existing.name,
        existingSanitizedName: existing.sanitizedName,
        file: params.file,
        name: params.name,
        sanitizedName,
        normalizedKey,
      }),
    )
  }
  seen.set(normalizedKey, {
    name: params.name,
    sanitizedName,
    file: params.file,
    ...(params.canonical !== undefined ? { canonical: params.canonical } : {}),
  })
  return true
}

export const assertUniqueUploadAssetNames = (
  entries: readonly (readonly [string, string])[],
  sanitizeName: (name: string) => string = sanitizeReleaseAssetName,
): void => {
  const seen = new Map<string, RegisteredAsset>()
  for (const [name, file] of entries) {
    registerUniqueAssetName(seen, { name, file, sanitizeName })
  }
}
