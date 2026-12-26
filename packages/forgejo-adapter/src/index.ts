import {
  createGiteaCompatibleRestProfile,
  GitHubCompatibleRestAdapter,
  type RestAdapterOptions,
} from '@release-drafter/rest-adapter'
export const FORGEJO_ADAPTER_PACKAGE_NAME =
  '@release-drafter/forgejo-adapter' as const

/** Forgejo implements the shared REST profile while accepting full refs. */
export const forgejoProfile = createGiteaCompatibleRestProfile('preserve')

export class ForgejoAdapter extends GitHubCompatibleRestAdapter {
  constructor(options: RestAdapterOptions) {
    super(forgejoProfile, options)
  }
}
