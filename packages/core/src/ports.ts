import type {
  ChangeSet,
  CreateReleaseRequest,
  FindChangesRequest,
  ForgeCapabilities,
  GetPullRequestRequest,
  GetReleaseByTagRequest,
  ListReleasesRequest,
  PullRequestValidationData,
  Release,
  ResolveCommitishRequest,
  UpdateReleaseRequest,
  UploadReleaseAssetsRequest,
} from './types.ts'

export type { Repository } from './types.ts'

export interface Logger {
  debug(message: string): void
  info(message: string): void
  warning(error: string | Error): void
  error(error: string | Error): void
}

export const noopLogger: Logger = {
  debug() {},
  info() {},
  warning() {},
  error() {},
}

export interface ForgeAdapter {
  readonly capabilities: ForgeCapabilities
  listReleases(params: ListReleasesRequest): Promise<Release[]>
  getReleaseByTag?(params: GetReleaseByTagRequest): Promise<Release | undefined>
  findChanges(params: FindChangesRequest): Promise<ChangeSet>
  resolveCommitish(params: ResolveCommitishRequest): Promise<string>
  createRelease(params: CreateReleaseRequest): Promise<Release>
  updateRelease(params: UpdateReleaseRequest): Promise<Release>
  uploadReleaseAssets?(params: UploadReleaseAssetsRequest): Promise<void>
}

export interface PullRequestReader {
  getPullRequest(
    params: GetPullRequestRequest,
  ): Promise<PullRequestValidationData>
}
