import type { Repository } from '@release-drafter/core'
import type { RestForgeProfile } from './types.ts'

const encoded = (value: string | number) => encodeURIComponent(String(value))

export const createRestEndpoints = () => {
  const repoPath = (repository: Repository) =>
    `/repos/${encoded(repository.owner)}/${encoded(repository.name)}`
  return {
    repository: (repository: Repository) => repoPath(repository),
    contents: (repository: Repository, path: string) =>
      `${repoPath(repository)}/contents/${path
        .split('/')
        .map(encoded)
        .join('/')}`,
    compare: (repository: Repository, baseHead: string) =>
      `${repoPath(repository)}/compare/${encoded(baseHead)}`,
    commits: (repository: Repository) => `${repoPath(repository)}/commits`,
    commitPull: (repository: Repository, sha: string) =>
      `${repoPath(repository)}/commits/${encoded(sha)}/pull`,
    pullFiles: (repository: Repository, number: number) =>
      `${repoPath(repository)}/pulls/${encoded(number)}/files`,
    pulls: (repository: Repository) => `${repoPath(repository)}/pulls`,
    issues: (repository: Repository) => `${repoPath(repository)}/issues`,
    gitCommit: (repository: Repository, ref: string) =>
      `${repoPath(repository)}/git/commits/${encoded(ref)}`,
    pull: (repository: Repository, number: number) =>
      `${repoPath(repository)}/pulls/${encoded(number)}`,
    releases: (repository: Repository) => `${repoPath(repository)}/releases`,
    release: (repository: Repository, id: string | number) =>
      `${repoPath(repository)}/releases/${encoded(id)}`,
    releaseAssets: (repository: Repository, releaseId: string | number) =>
      `${repoPath(repository)}/releases/${encoded(releaseId)}/assets`,
    releaseAsset: (
      repository: Repository,
      releaseId: string | number,
      assetId: string | number,
    ) =>
      `${repoPath(repository)}/releases/${encoded(releaseId)}/assets/${encoded(assetId)}`,
  } satisfies RestForgeProfile['endpoints']
}

/** Creates the shared REST profile with forge-specific qualified-ref behavior. */
export const createGiteaCompatibleRestProfile = (
  qualifiedRefMode: RestForgeProfile['qualifiedRefMode'],
) =>
  ({
    capabilities: {
      draftReleases: true,
      releaseAssets: true,
      releaseDiscussions: false,
      linkedIssues: false,
      issues: true,
    },
    qualifiedRefMode,
    apiPath: '/api/v1',
    authHeader: (token: string) => `token ${token}`,
    endpoints: createRestEndpoints(),
    response: {
      comparison: { commits: 'commits', totalCommits: 'total_commits' },
      pagination: {
        pageParameter: 'page',
        limitParameter: 'limit',
        totalCountHeader: 'x-total-count',
      },
      pullRequestList: {
        authorParameter: 'poster',
        stateParameter: 'state',
        closedState: 'closed',
        sortParameter: 'sort',
        oldestSort: 'oldest',
      },
    },
  }) as const satisfies RestForgeProfile
