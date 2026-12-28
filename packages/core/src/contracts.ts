export type ReleaseAuthor = {
  login: string
  url?: string
  type?: string
}

export type Issue = {
  number: number
  title: string
  body?: string | null
  url?: string
  createdAt?: string | null
  closedAt?: string | null
  repository?: string | null
  author?: ReleaseAuthor | null
  labels?: string[]
}

export type PullRequest = {
  number: number
  title: string
  body?: string | null
  url?: string
  mergedAt?: string | null
  baseRefName?: string
  headRefName?: string
  baseRepository?: string | null
  isCrossRepository?: boolean
  author?: ReleaseAuthor | null
  labels?: string[]
  changedFiles?: string[]
  linkedIssues?: Issue[]
  mergeCommitOid?: string | null
}

export type CommitAuthor = {
  name?: string | null
  login?: string | null
  email?: string | null
  avatarUrl?: string
  url?: string
  type?: string
}

export type Commit = {
  id?: string
  oid: string
  url?: string
  authoredAt?: string
  committedAt?: string
  message?: string
  parentCount?: number
  author?: CommitAuthor | null
  authors?: (CommitAuthor | null)[] | null
  /**
   * `associated`: positive forge evidence links this commit to a pull request.
   * `unassociated`: a completed forge lookup found no pull request.
   * `unresolved`: the forge could not safely decide, so the commit is omitted.
   */
  associationStatus: 'associated' | 'unassociated' | 'unresolved'
  associatedPullRequests?:
    | (Pick<PullRequest, 'number' | 'baseRepository'> | null)[]
    | null
}

export type Change =
  | { type: 'pull-request'; pullRequest: PullRequest }
  | { type: 'commit'; commit: Commit }
  | { type: 'issue'; issue: Issue; pullRequests: PullRequest[] }

export type ChangeType = Change['type']

export type Release = {
  id: string | number
  tagName: string
  name?: string | null
  body?: string | null
  targetCommitish?: string
  createdAt?: string
  publishedAt?: string
  draft?: boolean
  prerelease?: boolean
  url?: string
  uploadUrl?: string
}

export type ChangeSet = {
  commits: Commit[]
  pullRequests: PullRequest[]
  issues?: Issue[]
  newContributorLogins: ReadonlySet<string>
  newCommitContributors?: readonly CommitAuthor[]
}

export type PreviousReleases = {
  draftRelease?: Release
  lastRelease?: Release
}

export type Repository = {
  owner: string
  name: string
  serverUrl: string
}

export type ForgeCapabilities = {
  draftReleases: boolean
  releaseAssets?: boolean
  releaseDiscussions?: boolean
  linkedIssues?: boolean
  issues?: boolean
}

export type RefComparison = {
  baseRef: string
  headRef: string
}

export type PullRequestFieldSelection = {
  body: boolean
  url: boolean
  baseRefName: boolean
  headRefName: boolean
}

export type IssueFieldSelection = {
  body: boolean
  url?: boolean
}

export type FindChangesRequest = {
  repository: Repository
  comparison: RefComparison
  pullRequestFields: PullRequestFieldSelection
  issueFields?: IssueFieldSelection
  pullRequestLimit: number
  historyLimit: number
  includeChangedFiles: boolean
  includeNewContributors: boolean
  includeCommits?: boolean
  includeLinkedIssues?: boolean
  includeIssues?: boolean
  /** Exclusive lower ISO-8601 timestamp bound for timestamp-scoped changes such as closed issues. */
  since?: string
  /** Inclusive upper ISO-8601 timestamp bound for timestamp-scoped changes such as closed issues. */
  until?: string
}

export type GetPullRequestRequest = {
  repository: Repository
  number: number
}

export type PullRequestValidationData = Pick<
  PullRequest,
  'number' | 'title'
> & {
  labels: string[]
  baseRefName: string
}

export type ListReleasesRequest = {
  repository: Repository
}

export type GetReleaseByTagRequest = {
  repository: Repository
  tag: string
}

export type ResolveCommitishRequest = {
  repository: Repository
  commitish: string
}

export type CreateReleaseRequest = {
  repository: Repository
  payload: ReleasePayload
}

export type UpdateReleaseRequest = {
  repository: Repository
  release: Release
  payload: ReleasePayload
}

export type IfNoFilesFound = 'warn' | 'error' | 'ignore'

export type UploadReleaseAssetsRequest = {
  repository: Repository
  release: Release
  /** Map of asset upload name to local file path. */
  assets: ReadonlyMap<string, string>
  isNewRelease?: boolean
  concurrency?: number
  maxRetries?: number
  retryBaseDelayMs?: number
  signal?: AbortSignal
}

export type LatestReleaseSetting = boolean | 'legacy'

/** Optional values applied after configuration inheritance and validation. */
export interface ConfigOverrides {
  commitish?: string
  header?: string
  footer?: string
  latest?: LatestReleaseSetting
  'discussion-category-name'?: string
  prerelease?: boolean
  'prerelease-identifier'?: string
  'include-pre-releases'?: boolean
  'filter-by-range'?: string
}

export type ParsedChangeCondition = {
  labels: string[]
  'exclude-labels'?: string[]
  paths: string[]
  'labels-mode': 'any' | 'all' | 'only' | 'exactly'
  'exclude-labels-mode'?: 'any' | 'all'
  'paths-mode': 'any' | 'all' | 'only' | 'exactly'
  'change-types'?: ChangeType[]
  conventional?: {
    types: string[]
    scopes: string[]
    breaking?: boolean
  }
}

export type ParsedCategory =
  | {
      type: 'changelog'
      when: ParsedChangeCondition[]
      'collapse-after': number
      'semver-increment': 'major' | 'minor' | 'patch'
      exclusive: boolean
      title?: string
    }
  | {
      type: 'version-resolver'
      when: ParsedChangeCondition[]
      'semver-increment': 'major' | 'minor' | 'patch'
      exclusive: boolean
    }
  | {
      type: 'pre-include' | 'pre-exclude'
      when: ParsedChangeCondition[]
    }

export type ParsedReplacer =
  | {
      search: RegExp
      replace: string
      section?: never
      /** Defaults to `global`, the generated release body. Change title/body targets run before escaping. */
      target?: 'global' | 'change-body' | 'change-title'
      /** Retain the current input (`full`, the default) or clear it when search does not match. */
      'not-found'?: 'empty' | 'full'
    }
  | {
      /** Select the section under an ATX heading, such as `## Release information`. */
      section: string
      target: 'change-body'
      search?: never
      replace?: never
      /** Retain the current body (`full`, the default) or clear it when the heading is absent. */
      'not-found'?: 'empty' | 'full'
    }

export type ParsedGroupChange = {
  pattern: RegExp
  'title-template': string
  /** Names of the capture groups that build the grouping key: `group` and every `group_<name>`. */
  groupNames: string[]
  /** Names of the capture groups exposed as `$FIRST_<NAME>` and `$LAST_<NAME>`, without the grouping ones. */
  captureNames: string[]
}

export type ReleaseInput = {
  /** Ref, tag, branch, or commit SHA used only as the change comparison base. */
  from?: string
  name?: string
  tag?: string
  version?: string
  publish: boolean
  dryRun?: boolean
}

export type ReleasePayload = {
  name: string
  tag: string
  body: string
  targetCommitish: string
  prerelease: boolean
  makeLatest: LatestReleaseSetting
  draft: boolean
  discussionCategoryName?: string
  resolvedVersion?: string
  majorVersion?: string | null
  minorVersion?: string | null
  patchVersion?: string | null
  prereleaseVersion?: string | null
}

export type ReleasePlan =
  | {
      action: 'create'
      draftRelease?: never
      releasePayload: ReleasePayload
    }
  | {
      action: 'update'
      draftRelease: Release
      releasePayload: ReleasePayload
    }
  | {
      action: 'dry-run'
      draftRelease?: Release
      releasePayload: ReleasePayload
    }

export type DraftReleaseResult = {
  plan: ReleasePlan
  release?: Release
  releasePayload: ReleasePayload
  /** Unique, sorted labels matched by configuration conditions on included pull requests and issues. */
  labels: string[]
  /** Unique, sorted numbers of included merged pull requests. */
  pullRequests: number[]
  /** Unique, sorted numbers of included same-repository issues. */
  issues: number[]
}
