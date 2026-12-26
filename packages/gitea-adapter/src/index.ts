import {
  createGiteaCompatibleRestProfile,
  GitHubCompatibleRestAdapter,
  type RestAdapterOptions,
} from '@release-drafter/rest-adapter'
export const GITEA_ADAPTER_PACKAGE_NAME =
  '@release-drafter/gitea-adapter' as const

/** Explicit Gitea REST protocol profile. */
export const giteaProfile = createGiteaCompatibleRestProfile('normalize')

export class GiteaAdapter extends GitHubCompatibleRestAdapter {
  constructor(options: RestAdapterOptions) {
    super(giteaProfile, options)
  }
}
