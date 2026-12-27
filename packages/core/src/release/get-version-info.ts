import { type IncrementType, normalize } from 'verkit'
import type { Config } from '../config/config.schema.ts'
import type { Logger } from '../ports.ts'
import type { Release, ReleaseInput } from '../types.ts'
import { VersionDescriptor } from './version-descriptor.ts'

type ReleaseType = Exclude<IncrementType, 'release'>

export const getVersionInfo = (params: {
  lastRelease: Pick<Release, 'tagName' | 'name'> | undefined
  config: Pick<
    Config,
    'version-template' | 'tag-prefix' | 'prerelease-identifier'
  >
  input: Pick<ReleaseInput, 'version' | 'tag' | 'name'>
  versionKeyIncrement: ReleaseType
  logger: Logger
}) => {
  const {
    lastRelease,
    config,
    input,
    logger,
    versionKeyIncrement: _versionKeyIncrement,
  } = params

  logger.info(`Resolving version info based on:`)
  logger.info(`   - last release: ${lastRelease?.tagName || 'none'}`)
  logger.info(
    `   - version input: ${input.version || input.tag || input.name || 'none'}`,
  )
  logger.info(`   - version key increment: ${_versionKeyIncrement}`)

  let localIncrement: ReleaseType | 'no_increment' = _versionKeyIncrement

  logger.info(`Coerce and parse versions from last release...`)
  const versionFromLastRelease = new VersionDescriptor(lastRelease, {
    logger,
    tagPrefix: config['tag-prefix'],
    preReleaseIdentifier: config['prerelease-identifier'],
  })
  logger.info(
    `Parsed version from last release: ${normalize(versionFromLastRelease.version ?? '') || 'none'}.`,
  )

  logger.info(`Coerce and parse versions from input...`)
  const versionFromInput = new VersionDescriptor(
    input.version || input.tag || input.name,
    {
      logger,
      tagPrefix: config['tag-prefix'],
      preReleaseIdentifier: config['prerelease-identifier'],
    },
  )
  logger.info(
    `Parsed version from input: ${normalize(versionFromInput.version ?? '') || 'none'}.`,
  )

  let referenceVersion: VersionDescriptor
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
    referenceVersion = new VersionDescriptor('0.0.0', {
      logger,
      preReleaseIdentifier: config['prerelease-identifier'],
      tagPrefix: config['tag-prefix'],
    })
  }

  const versionTemplate = config['version-template']
  const nextMajor = referenceVersion.incremented('major')
  const nextMinor = referenceVersion.incremented('minor')
  const nextPatch = referenceVersion.incremented('patch')
  const nextPrerelease = referenceVersion.incremented('prerelease')
  const resolved = referenceVersion.incremented(localIncrement)

  return {
    $NEXT_MAJOR_VERSION: nextMajor.rendered(versionTemplate),
    $NEXT_MAJOR_VERSION_MAJOR: nextMajor.major,
    $NEXT_MAJOR_VERSION_MINOR: nextMajor.minor,
    $NEXT_MAJOR_VERSION_PATCH: nextMajor.patch,
    $NEXT_MINOR_VERSION: nextMinor.rendered(versionTemplate),
    $NEXT_MINOR_VERSION_MAJOR: nextMinor.major,
    $NEXT_MINOR_VERSION_MINOR: nextMinor.minor,
    $NEXT_MINOR_VERSION_PATCH: nextMinor.patch,
    $NEXT_PATCH_VERSION: nextPatch.rendered(versionTemplate),
    $NEXT_PATCH_VERSION_MAJOR: nextPatch.major,
    $NEXT_PATCH_VERSION_MINOR: nextPatch.minor,
    $NEXT_PATCH_VERSION_PATCH: nextPatch.patch,
    $NEXT_PRERELEASE_VERSION: nextPrerelease.rendered(versionTemplate),
    $NEXT_PRERELEASE_VERSION_PRERELEASE: nextPrerelease.prerelease,
    $RESOLVED_VERSION: resolved.rendered(versionTemplate),
    $RESOLVED_VERSION_MAJOR: resolved.major,
    $RESOLVED_VERSION_MINOR: resolved.minor,
    $RESOLVED_VERSION_PATCH: resolved.patch,
    $RESOLVED_VERSION_PRERELEASE: resolved.prerelease,
  }
}
