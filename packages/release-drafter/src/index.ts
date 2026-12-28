import {
  createForgeAdapter as createCliForgeAdapter,
  DEFAULT_SERVER_URLS,
} from '@release-drafter/cli'
import * as releaseDrafterCore from '@release-drafter/core'
import type {
  BundledForgeAdapter,
  CreateForgeAdapterOptions,
  DraftReleaseConfig,
  DraftReleaseOptions,
  DraftReleaseResult,
  LoadConfigOptions,
} from './types.js'

export type * from './types.js'

/** Constructs a bundled forge adapter from a stable structural option shape. */
export const createForgeAdapter = (
  options: CreateForgeAdapterOptions,
): BundledForgeAdapter =>
  createCliForgeAdapter({
    forge: options.forge,
    options: {
      ...options,
      serverUrl: options.serverUrl ?? DEFAULT_SERVER_URLS[options.forge],
    },
  })

/** Loads, validates, and normalizes standard configuration using the selected forge. */
export const loadConfig = async (
  options: LoadConfigOptions,
): Promise<DraftReleaseConfig> => {
  const logger = options.logger ?? releaseDrafterCore.noopLogger
  const ref =
    options.ref ?? (await options.adapter.getDefaultBranch(options.repository))
  const config = await releaseDrafterCore.loadConfig({
    target: options.target ?? 'release-drafter.yml',
    repository: options.repository,
    ref,
    cwd: options.cwd ?? process.cwd(),
    reader: options.adapter,
    logger,
    readLocalFile: releaseDrafterCore.createNodeLocalConfigFileReader(),
  })
  return releaseDrafterCore.mergeInputAndConfig({
    config,
    input: options.overrides ?? {},
    defaultCommitish: ref,
    logger,
  })
}

/**
 * Calculates and optionally creates or updates a release through an injected
 * forge adapter.
 */
export const draftRelease = async (
  options: DraftReleaseOptions,
): Promise<DraftReleaseResult> => {
  const result = (await releaseDrafterCore.draftRelease({
    adapter: options.adapter,
    config: options.config,
    input: options.input,
    logger: options.logger ?? releaseDrafterCore.noopLogger,
    repository: options.repository,
    ...(options.assets ? { assets: options.assets } : {}),
  })) as DraftReleaseResult

  return {
    plan: result.plan,
    release: result.release,
    releasePayload: result.releasePayload,
    labels: result.labels,
    pullRequests: result.pullRequests,
  }
}

/** Package identity for the public Release Drafter facade. */
export const RELEASE_DRAFTER_PACKAGE_NAME = 'release-drafter' as const
