import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join } from 'node:path'

const separator = '='.repeat(79)
const LICENSE_FILE_PATTERN = /^licen[cs]e(?:\.[^/]+)?$/i
const NOTICE_FILE_PATTERN = /^notice(?:\.[^/]+)?$/i

const ALLOWED_LICENSES = new Set([
  '0bsd',
  'apache-2.0',
  'blueoak-1.0.0',
  'bsd-2-clause',
  'bsd-3-clause',
  'cc0-1.0',
  'isc',
  'mit',
])

type PackageManifest = {
  license?: unknown
  name?: unknown
  version?: unknown
}

type BundledPackage = {
  directory: string
  license: string
  name: string
  version: string
}

type OutputBundleChunk = {
  fileName?: string
  type: string
  moduleIds?: readonly string[]
}

export type ThirdPartyNoticesPluginOptions =
  | { fileName: string; outputPath?: never }
  | { fileName?: never; outputPath: string }

const normalizePath = (value: string) => value.replaceAll('\\', '/')

const stripOuterParens = (expression: string): string => {
  let current = expression.trim()
  while (current.startsWith('(') && current.endsWith(')')) {
    let depth = 0
    let wrapsEntire = true
    for (let index = 0; index < current.length; index += 1) {
      if (current[index] === '(') depth += 1
      else if (current[index] === ')') depth -= 1
      if (depth === 0 && index < current.length - 1) {
        wrapsEntire = false
        break
      }
    }
    if (!wrapsEntire) break
    current = current.slice(1, -1).trim()
  }
  return current
}

const splitTopLevel = (
  expression: string,
  operator: 'OR' | 'AND',
): string[] | undefined => {
  const parts: string[] = []
  let depth = 0
  let start = 0
  const pattern = new RegExp(`^\\s+${operator}\\s+`, 'i')
  for (let index = 0; index < expression.length; index += 1) {
    const char = expression[index]
    if (char === '(') {
      depth += 1
      continue
    }
    if (char === ')') {
      depth -= 1
      if (depth < 0) return undefined
      continue
    }
    if (depth === 0) {
      const match = pattern.exec(expression.slice(index))
      if (match) {
        parts.push(expression.slice(start, index))
        index += match[0].length - 1
        start = index + 1
      }
    }
  }
  if (depth !== 0) return undefined
  if (parts.length === 0) return []
  parts.push(expression.slice(start))
  return parts
}

/**
 * Check whether an SPDX license identifier or compound OR/AND expression is
 * allowed.
 */
export const isAllowedLicense = (license: unknown): boolean => {
  if (typeof license !== 'string') return false
  const expression = stripOuterParens(license)
  if (!expression) return false
  const orParts = splitTopLevel(expression, 'OR')
  if (orParts === undefined) return false
  if (orParts.length > 0) {
    return orParts.some((part) => isAllowedLicense(part))
  }
  const andParts = splitTopLevel(expression, 'AND')
  if (andParts === undefined) return false
  if (andParts.length > 0) {
    return andParts.every((part) => isAllowedLicense(part))
  }
  return ALLOWED_LICENSES.has(expression.toLowerCase())
}

/**
 * Resolve the nearest third-party package directory inside node_modules for a
 * module ID.
 */
export const resolveBundledPackageDirectory = (
  moduleId: string,
): string | undefined => {
  if (!moduleId || moduleId.startsWith('\0') || moduleId.startsWith('virtual:'))
    return undefined
  const cleanId = moduleId.split('?', 1)[0] ?? moduleId
  const normalized = normalizePath(cleanId)
  if (!normalized.includes('/node_modules/')) return undefined

  let current = dirname(cleanId)
  while (current && basename(current) !== 'node_modules') {
    const manifestPath = join(current, 'package.json')
    if (existsSync(manifestPath)) {
      const manifest = JSON.parse(
        readFileSync(manifestPath, 'utf8'),
      ) as PackageManifest
      if (typeof manifest.name === 'string' && manifest.name.trim()) {
        // Workspace symlinks resolve outside node_modules (e.g. packages/core),
        // while workspace-local third-party installs remain inside node_modules.
        const canonicalPackage = normalizePath(realpathSync(current))
        if (!canonicalPackage.includes('/node_modules/')) return undefined
        return current
      }
    }
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  return undefined
}

const readPackageNotices = (pkg: BundledPackage): string => {
  const entries = readdirSync(pkg.directory).sort((left, right) =>
    left.localeCompare(right),
  )
  const readMatchingFiles = (pattern: RegExp) =>
    entries
      .filter(
        (entry) =>
          pattern.test(entry) && statSync(join(pkg.directory, entry)).isFile(),
      )
      .map((entry) => readFileSync(join(pkg.directory, entry), 'utf8').trim())
      .filter((text) => text.length > 0)

  const licenseTexts = readMatchingFiles(LICENSE_FILE_PATTERN)
  if (licenseTexts.length === 0) {
    throw new Error(
      `Bundled dependency ${pkg.name}@${pkg.version} (${pkg.directory}) has no LICENSE file`,
    )
  }
  const notices = readMatchingFiles(NOTICE_FILE_PATTERN)

  return [
    separator,
    `${pkg.name} (${pkg.license})`,
    separator,
    '',
    ...licenseTexts,
    ...notices,
  ].join('\n')
}

/**
 * Validate licenses and render deterministic third-party notices for bundled
 * packages.
 */
export const renderThirdPartyNotices = (
  moduleIds: Iterable<string>,
): string => {
  const byDirectory = new Map<string, BundledPackage>()
  for (const moduleId of moduleIds) {
    const directory = resolveBundledPackageDirectory(moduleId)
    if (!directory || byDirectory.has(directory)) continue
    const manifest = JSON.parse(
      readFileSync(join(directory, 'package.json'), 'utf8'),
    ) as PackageManifest
    const name = typeof manifest.name === 'string' ? manifest.name.trim() : ''
    const version =
      typeof manifest.version === 'string' ? manifest.version.trim() : 'unknown'
    if (!isAllowedLicense(manifest.license)) {
      throw new Error(
        `Bundled dependency ${name}@${version} has disallowed or missing license: ${String(manifest.license)}`,
      )
    }
    byDirectory.set(directory, {
      directory,
      license: (manifest.license as string).trim(),
      name,
      version,
    })
  }

  // Deduplicate identical package name + rendered notice text (e.g. hoisted + nested copies).
  const sectionsByKey = new Map<string, { name: string; section: string }>()
  for (const pkg of byDirectory.values()) {
    const section = readPackageNotices(pkg)
    const key = `${pkg.name}\0${section}`
    if (!sectionsByKey.has(key)) {
      sectionsByKey.set(key, { name: pkg.name, section })
    }
  }

  const sections = [...sectionsByKey.values()]
    .sort(
      (left, right) =>
        left.name.localeCompare(right.name) ||
        left.section.localeCompare(right.section),
    )
    .map(({ section }) => section)

  return [
    'Release Drafter includes code from the packages listed below.',
    'This file is generated from bundled packages in node_modules.',
    '',
    sections.join('\n\n'),
    '',
  ].join('\n')
}

/**
 * Vite/Rolldown plugin that validates bundled third-party licenses and emits
 * THIRD_PARTY_NOTICES.
 */
export const thirdPartyNoticesPlugin = (
  options: ThirdPartyNoticesPluginOptions,
) => {
  let renderedNotices: string | undefined

  return {
    name: 'release-drafter:third-party-notices',
    generateBundle(
      this: {
        emitFile: (asset: {
          type: 'asset'
          fileName: string
          source: string
        }) => void
      },
      _outputOptions: unknown,
      bundle: Record<string, OutputBundleChunk>,
    ) {
      const moduleIds = new Set<string>()
      let hasJavaScriptChunk = false
      for (const [fileName, item] of Object.entries(bundle)) {
        if (item.type !== 'chunk' || !item.moduleIds) continue
        const chunkFileName = item.fileName ?? fileName
        if (
          /\.(?:c|m)?dts$/i.test(chunkFileName) ||
          /\.d\.[cm]?ts$/i.test(chunkFileName)
        )
          continue
        hasJavaScriptChunk = true
        for (const moduleId of item.moduleIds) moduleIds.add(moduleId)
      }
      if (!hasJavaScriptChunk) return
      renderedNotices = renderThirdPartyNotices(moduleIds)
      if (options.fileName) {
        this.emitFile({
          type: 'asset',
          fileName: options.fileName,
          source: renderedNotices,
        })
      }
    },
    writeBundle() {
      if (!options.outputPath || renderedNotices === undefined) return
      const existing = existsSync(options.outputPath)
        ? readFileSync(options.outputPath, 'utf8')
        : ''
      if (existing !== renderedNotices) {
        writeFileSync(options.outputPath, renderedNotices)
      }
    },
  }
}
