import {
  coerce,
  getMajor,
  getMinor,
  getPatch,
  getPrerelease,
  type IncrementType,
  increment,
  normalize,
  type SemVer,
  tryParse,
} from 'verkit'
import type { Config } from '../config/config-defaults.ts'
import type { Logger } from '../ports.ts'
import type { Release } from '../types.ts'
import { renderTemplate } from './render-template/index.ts'

export const stripTagPrefix = (value: string, tagPrefix?: string): string =>
  tagPrefix && value.startsWith(tagPrefix)
    ? value.slice(tagPrefix.length)
    : value

type ReleaseType = Exclude<IncrementType, 'release'>

export type ParsedVersion = {
  readonly version: SemVer | null
  readonly major: string | null
  readonly minor: string | null
  readonly patch: string | null
  readonly prerelease: string | null
}

const toSemver = (version?: string | SemVer | null): SemVer | null =>
  version ? (tryParse(version) ?? coerce(version)) : null

const toParsedVersion = (version: SemVer | null): ParsedVersion => {
  const prerelease = version ? getPrerelease(version) : null
  return {
    version,
    major: version ? getMajor(version).toString() : null,
    minor: version ? getMinor(version).toString() : null,
    patch: version ? getPatch(version).toString() : null,
    prerelease: version
      ? prerelease?.length
        ? `-${prerelease.join('.')}`
        : ''
      : null,
  }
}

export const parseVersion = (
  from: SemVer | Pick<Release, 'tagName' | 'name'> | string | undefined,
  options: {
    logger: Logger
    tagPrefix?: Config['tag-prefix']
  },
): ParsedVersion => {
  if (!from) {
    options.logger.debug(
      'Building version descriptor without version input. Defaulting coerced version to null.',
    )
    return toParsedVersion(null)
  }
  const stripTag = (input?: string | null) =>
    input ? stripTagPrefix(input, options.tagPrefix) : input
  const version =
    typeof from === 'string'
      ? toSemver(stripTag(from))
      : typeof (from as Pick<Release, 'tagName' | 'name'>).tagName ===
            'string' ||
          typeof (from as Pick<Release, 'tagName' | 'name'>).name === 'string'
        ? toSemver(
            stripTag((from as Pick<Release, 'tagName' | 'name'>).tagName),
          ) ||
          toSemver(stripTag((from as Pick<Release, 'tagName' | 'name'>).name))
        : toSemver(from as SemVer)
  if (!version) {
    options.logger.warning(
      `Failed to parse version from input ${typeof from === 'string' ? from : JSON.stringify(from)}. Defaulting coerced version to null.`,
    )
  }
  return toParsedVersion(version)
}

export const incrementVersion = (
  parsed: ParsedVersion,
  incrementType: ReleaseType | 'no_increment',
  preReleaseIdentifier?: string,
): ParsedVersion => {
  if (!parsed.version || incrementType === 'no_increment') return parsed
  const incrementedVersion = increment(parsed.version, incrementType, {
    loose: true,
    identifier: preReleaseIdentifier,
  })
  if (!incrementedVersion) {
    throw new Error(
      `Failed to increment version ${normalize(parsed.version)} with increment ${incrementType}`,
    )
  }
  const incrementedSemver = toSemver(incrementedVersion)
  if (!incrementedSemver) {
    throw new Error(
      `Failed to parse version ${incrementedVersion} after incrementing ${normalize(parsed.version)} with increment ${incrementType}`,
    )
  }
  return toParsedVersion(incrementedSemver)
}

export const renderVersion = (
  parsed: ParsedVersion,
  template: string,
): string =>
  renderTemplate({
    template,
    object: {
      $MAJOR: parsed.major ?? undefined,
      $MINOR: parsed.minor ?? undefined,
      $PATCH: parsed.patch ?? undefined,
      $PRERELEASE: parsed.prerelease ?? undefined,
    },
  })
