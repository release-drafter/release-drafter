import { type IncrementType, normalize } from 'verkit'
import type { Config } from '../config/config-defaults.ts'
import type { Logger } from '../ports.ts'
import type { Release, ReleaseInput } from '../types.ts'
import { hasTemplateVariable } from './render-template/index.ts'
import {
  incrementVersion,
  type ParsedVersion,
  parseVersion,
  renderVersion,
} from './version-descriptor.ts'

type ReleaseType = Exclude<IncrementType, 'release'>

export type VersionInfo = {
  $NEXT_MAJOR_VERSION: string
  $NEXT_MAJOR_VERSION_MAJOR: string | null
  $NEXT_MAJOR_VERSION_MINOR: string | null
  $NEXT_MAJOR_VERSION_PATCH: string | null
  $NEXT_MINOR_VERSION: string
  $NEXT_MINOR_VERSION_MAJOR: string | null
  $NEXT_MINOR_VERSION_MINOR: string | null
  $NEXT_MINOR_VERSION_PATCH: string | null
  $NEXT_PATCH_VERSION: string
  $NEXT_PATCH_VERSION_MAJOR: string | null
  $NEXT_PATCH_VERSION_MINOR: string | null
  $NEXT_PATCH_VERSION_PATCH: string | null
  $NEXT_PRERELEASE_VERSION: string
  $NEXT_PRERELEASE_VERSION_PRERELEASE: string | null
  $RESOLVED_VERSION: string
  $RESOLVED_VERSION_MAJOR: string | null
  $RESOLVED_VERSION_MINOR: string | null
  $RESOLVED_VERSION_PATCH: string | null
  $RESOLVED_VERSION_PRERELEASE: string | null
}

const VERSION_TEMPLATE_VARIABLE_KEYS: Readonly<
  Record<keyof VersionInfo, true>
> = {
  $NEXT_MAJOR_VERSION: true,
  $NEXT_MAJOR_VERSION_MAJOR: true,
  $NEXT_MAJOR_VERSION_MINOR: true,
  $NEXT_MAJOR_VERSION_PATCH: true,
  $NEXT_MINOR_VERSION: true,
  $NEXT_MINOR_VERSION_MAJOR: true,
  $NEXT_MINOR_VERSION_MINOR: true,
  $NEXT_MINOR_VERSION_PATCH: true,
  $NEXT_PATCH_VERSION: true,
  $NEXT_PATCH_VERSION_MAJOR: true,
  $NEXT_PATCH_VERSION_MINOR: true,
  $NEXT_PATCH_VERSION_PATCH: true,
  $NEXT_PRERELEASE_VERSION: true,
  $NEXT_PRERELEASE_VERSION_PRERELEASE: true,
  $RESOLVED_VERSION: true,
  $RESOLVED_VERSION_MAJOR: true,
  $RESOLVED_VERSION_MINOR: true,
  $RESOLVED_VERSION_PATCH: true,
  $RESOLVED_VERSION_PRERELEASE: true,
}

export const getVersionInfo = (params: {
  lastRelease: Pick<Release, 'tagName' | 'name'> | undefined
  config: Pick<
    Config,
    'version-template' | 'tag-prefix' | 'prerelease-identifier'
  >
  input: Pick<ReleaseInput, 'version' | 'tag'>
  versionKeyIncrement: ReleaseType
  logger: Logger
}): VersionInfo => {
  const {
    lastRelease,
    config,
    input,
    logger,
    versionKeyIncrement: _versionKeyIncrement,
  } = params

  const tagVersionInput =
    input.tag && !hasTemplateVariable(input.tag, VERSION_TEMPLATE_VARIABLE_KEYS)
      ? input.tag
      : undefined
  const versionInput = input.version || tagVersionInput

  if (!input.version && input.tag && !tagVersionInput) {
    logger.debug(
      `Ignoring tag input "${input.tag}" for version resolution because it contains version template variables.`,
    )
  }

  logger.info(`Resolving version info based on:`)
  logger.info(`   - last release: ${lastRelease?.tagName || 'none'}`)
  logger.info(`   - version input: ${versionInput || 'none'}`)
  logger.info(`   - version key increment: ${_versionKeyIncrement}`)

  let localIncrement: ReleaseType | 'no_increment' = _versionKeyIncrement

  const parseOptions = { logger, tagPrefix: config['tag-prefix'] }
  logger.info(`Coerce and parse versions from last release...`)
  const versionFromLastRelease = parseVersion(lastRelease, parseOptions)
  logger.info(
    `Parsed version from last release: ${normalize(versionFromLastRelease.version ?? '') || 'none'}.`,
  )

  logger.info(`Coerce and parse versions from input...`)
  const versionFromInput = parseVersion(versionInput, parseOptions)
  logger.info(
    `Parsed version from input: ${normalize(versionFromInput.version ?? '') || 'none'}.`,
  )

  let referenceVersion: ParsedVersion
  if (versionFromInput.version) {
    // Use version input
    localIncrement = 'no_increment' // use that exact input version
    referenceVersion = versionFromInput
  } else if (versionFromLastRelease.version) {
    // Use previous published release
    referenceVersion = versionFromLastRelease

    // Handle prereleases
    const incrementsToPrerelease = localIncrement.startsWith('pre')
    const lastReleaseIsPrerelease = referenceVersion.prerelease?.length
    if (
      incrementsToPrerelease &&
      lastReleaseIsPrerelease &&
      localIncrement !== 'prerelease'
    ) {
      // Set local increment to 'prerelease', so that we simply
      // increment the prerelease number (e.g., 1.2.3-beta.6 -> 1.2.3-beta.7).
      // When publishing prerelease releases, the first published prerelease is supposed to set
      // the stage for the semver increment (e.g. 1.2.2 --(prepatch)--> 1.2.3-beta.0).
      // Subsequent prerelease increments should only increment the prerelease number (e.g. 1.2.3-beta.0 --(prerelease)--> 1.2.3-beta.1).
      // The following increments are considered invalid :
      //    - 1.2.3-beta.1 --(prepatch)--> ??????
      //    - 1.2.3-beta.1 --(preminor)--> ??????
      //    - 1.2.3-beta.1 --(premajor)--> ??????
      logger.info(
        `versionKeyIncrement is set to "${localIncrement}", but the last release is already a prerelease (${normalize(referenceVersion.version ?? '') || 'none'}). The version will be incremented as a prerelease instead.`,
      )
      localIncrement = 'prerelease'
    }
  } else {
    // No previous release and no input version
    referenceVersion = parseVersion('0.0.0', parseOptions)
  }

  const versionTemplate = config['version-template']
  const preReleaseIdentifier = config['prerelease-identifier']
  const nextMajor = incrementVersion(
    referenceVersion,
    'major',
    preReleaseIdentifier,
  )
  const nextMinor = incrementVersion(
    referenceVersion,
    'minor',
    preReleaseIdentifier,
  )
  const nextPatch = incrementVersion(
    referenceVersion,
    'patch',
    preReleaseIdentifier,
  )
  const nextPrerelease = incrementVersion(
    referenceVersion,
    'prerelease',
    preReleaseIdentifier,
  )
  const resolved = incrementVersion(
    referenceVersion,
    localIncrement,
    preReleaseIdentifier,
  )

  return {
    $NEXT_MAJOR_VERSION: renderVersion(nextMajor, versionTemplate),
    $NEXT_MAJOR_VERSION_MAJOR: nextMajor.major,
    $NEXT_MAJOR_VERSION_MINOR: nextMajor.minor,
    $NEXT_MAJOR_VERSION_PATCH: nextMajor.patch,
    $NEXT_MINOR_VERSION: renderVersion(nextMinor, versionTemplate),
    $NEXT_MINOR_VERSION_MAJOR: nextMinor.major,
    $NEXT_MINOR_VERSION_MINOR: nextMinor.minor,
    $NEXT_MINOR_VERSION_PATCH: nextMinor.patch,
    $NEXT_PATCH_VERSION: renderVersion(nextPatch, versionTemplate),
    $NEXT_PATCH_VERSION_MAJOR: nextPatch.major,
    $NEXT_PATCH_VERSION_MINOR: nextPatch.minor,
    $NEXT_PATCH_VERSION_PATCH: nextPatch.patch,
    $NEXT_PRERELEASE_VERSION: renderVersion(nextPrerelease, versionTemplate),
    $NEXT_PRERELEASE_VERSION_PRERELEASE: nextPrerelease.prerelease,
    $RESOLVED_VERSION: renderVersion(resolved, versionTemplate),
    $RESOLVED_VERSION_MAJOR: resolved.major,
    $RESOLVED_VERSION_MINOR: resolved.minor,
    $RESOLVED_VERSION_PATCH: resolved.patch,
    $RESOLVED_VERSION_PRERELEASE: resolved.prerelease,
  }
}
