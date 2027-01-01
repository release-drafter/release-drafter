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
} from './types.ts'

export type * from './types.ts'

/** Constructs a bundled forge adapter from a stable structural option shape. */
export const createForgeAdapter = (
  options: CreateForgeAdapterOptions,
): BundledForgeAdapter => {
  const serverUrl = options.serverUrl ?? DEFAULT_SERVER_URLS[options.forge]
  if (options.forge === 'github') {
    const { forge: _forge, ...adapterOptions } = options
    return createCliForgeAdapter({
      forge: 'github',
      options: { ...adapterOptions, serverUrl },
    })
  }
  if (options.forge === 'gitlab') {
    const { forge: _forge, ...adapterOptions } = options
    return createCliForgeAdapter({
      forge: 'gitlab',
      options: { ...adapterOptions, serverUrl },
    })
  }
  const { forge, ...adapterOptions } = options
  return createCliForgeAdapter({
    forge,
    options: { ...adapterOptions, serverUrl },
  })
}

/** Loads, validates, and normalizes standard configuration using the selected forge. */
export const loadConfig = async (
  options: LoadConfigOptions,
): Promise<DraftReleaseConfig> =>
  releaseDrafterCore.loadAndMergeConfig({
    adapter: options.adapter,
    repository: options.repository,
    target: options.target ?? 'release-drafter.yml',
    ref: options.ref,
    cwd: options.cwd ?? process.cwd(),
    overrides: options.overrides,
    logger: options.logger ?? releaseDrafterCore.noopLogger,
    readLocalFile: releaseDrafterCore.createNodeLocalConfigFileReader(),
  })

/**
 * Calculates and optionally creates or updates a release through an injected
 * forge adapter.
 */
export const draftRelease = async (
  options: DraftReleaseOptions,
): Promise<DraftReleaseResult> => {
  const result = await releaseDrafterCore.draftRelease({
    adapter: options.adapter,
    config: options.config,
    input: options.input,
    logger: options.logger ?? releaseDrafterCore.noopLogger,
    repository: options.repository,
    ...(options.assets ? { assets: options.assets } : {}),
  })

  return {
    plan: result.plan,
    release: result.release,
    releasePayload: result.releasePayload,
    labels: result.labels,
    pullRequests: result.pullRequests,
    issues: result.issues,
  }
}

/** Package identity for the public Release Drafter facade. */
export const RELEASE_DRAFTER_PACKAGE_NAME = 'release-drafter' as const
