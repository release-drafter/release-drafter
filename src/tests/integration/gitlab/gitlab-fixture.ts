import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Repository } from '@release-drafter/core'
import type { ForgeConformanceFixture } from '#tests/integration/forge-conformance/contract.ts'
import {
  type ForgeInstance,
  startForgeInstance,
} from '#tests/integration/forge-conformance/forge-instance.ts'
import { FORGE_IMAGES } from '#tests/integration/forge-conformance/images.ts'

// The image's documented root token for disposable test instances.
const GITLAB_TOKEN = 'glpat-gitlab-ce-warm-root-token'
const SEED_PATH = '/etc/gitlab-ce-warm/seed.json'

const HTTP_PORT = 8181
const STARTUP_TIMEOUT_MS = 5 * 60_000
const READY_POLL_INTERVAL_SECONDS = '0.05'
const READY_URL = `http://127.0.0.1:${HTTP_PORT}/-/readiness?all=1`
const READY_TIMEOUT_EXIT_CODE = 124
// Leave room inside the host deadline so the in-container loop can capture a
// final readiness diagnostic before the host aborts `docker exec`.
const DIAGNOSTIC_GRACE_MS = 3_000
const artifactsDirectory = resolve(
  process.env.GITLAB_TEST_ARTIFACTS ?? 'artifacts/gitlab',
)

/** Identifiers generated when the image seeded the conformance project. */
type GitLabSeed = {
  baseCommit: string
  headCommit: string
  mergeRequestNumber: number
  mergeCommit: string
  mergeRequestUrl: string
  mergedAt: string | null
}

// GitLab answers readiness checks only from localhost, so poll in a single
// in-container shell loop (readiness already implies liveness/health) and
// output the seed file immediately once ready.
export const buildGitLabReadyCommand = (timeoutMs: number): string => {
  const budgetMs = Math.max(1, Math.trunc(timeoutMs))
  return [
    `deadline=$(($(date +%s%3N) + ${budgetMs}))`,
    `until curl --fail --silent --connect-timeout 2 --max-time 10 '${READY_URL}' >/dev/null 2>&1; do`,
    '  if [ "$(date +%s%3N)" -ge "$deadline" ]; then',
    `    curl --silent --show-error --connect-timeout 1 --max-time 2 --write-out '\\nHTTP %{http_code}\\n' '${READY_URL}' 2>&1 || true`,
    `    exit ${READY_TIMEOUT_EXIT_CODE}`,
    '  fi',
    `  sleep ${READY_POLL_INTERVAL_SECONDS}`,
    'done',
    `cat '${SEED_PATH}'`,
  ].join('\n')
}

export const waitForGitLabReady = async (
  instance: ForgeInstance,
  remainingMs: number,
  timeoutMs = STARTUP_TIMEOUT_MS,
): Promise<GitLabSeed> => {
  const inContainerTimeoutMs =
    remainingMs > DIAGNOSTIC_GRACE_MS * 2
      ? remainingMs - DIAGNOSTIC_GRACE_MS
      : Math.max(1, Math.floor(remainingMs / 2))
  const result = await instance.exec(
    ['sh', '-c', buildGitLabReadyCommand(inContainerTimeoutMs)],
    { timeoutMs: remainingMs },
  )
  if (result.exitCode === READY_TIMEOUT_EXIT_CODE) {
    const detail = result.output.trim()
    throw new Error(
      `gitlab did not become ready within ${timeoutMs}ms${detail ? `: ${detail}` : ''}`,
    )
  }
  if (result.exitCode !== 0) {
    throw new Error(
      `Cannot read ${SEED_PATH} (exit ${result.exitCode}): ${result.output.trim()}`,
    )
  }
  try {
    return JSON.parse(result.output) as GitLabSeed
  } catch (error) {
    throw new Error(
      `Invalid JSON in ${SEED_PATH}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    )
  }
}

export type GitLabFixture = {
  token: string
  serverUrl: string
  repository: Repository
  conformance: ForgeConformanceFixture
  configPath: string
  stop(options?: { collectLogs?: boolean }): Promise<void>
}

export const startGitLabFixture = async (): Promise<GitLabFixture> => {
  mkdirSync(artifactsDirectory, { recursive: true })
  const containerLogPath = join(artifactsDirectory, 'container.log')
  rmSync(containerLogPath, { force: true })
  const startedAt = performance.now()
  let instance: ForgeInstance | undefined

  const stopContainer = async (collectLogs = false) => {
    await instance?.stop(collectLogs ? containerLogPath : undefined)
  }

  try {
    const started = await startForgeInstance('gitlab', {
      timeoutMs: STARTUP_TIMEOUT_MS,
      logPath: containerLogPath,
      wait: (candidate, remainingMs) =>
        waitForGitLabReady(candidate, remainingMs, STARTUP_TIMEOUT_MS),
    })
    instance = started.instance
    const seed = started.ready
    const serverUrl = instance.serverUrl
    console.log(
      `GitLab ready ${((performance.now() - startedAt) / 1_000).toFixed(1)}s after the suite started`,
    )
    const repository: Repository = {
      owner: 'release-drafter-tests/nested-fixtures',
      name: 'forge-conformance',
      serverUrl,
    }
    const encodedProject = encodeURIComponent(
      `${repository.owner}/${repository.name}`,
    )
    const gitlabIssueApi = async <T>(
      path: string,
      method: 'POST' | 'PUT',
      body: Record<string, unknown>,
    ): Promise<T> => {
      const response = await fetch(
        `${serverUrl}/api/v4/projects/${encodedProject}/${path}`,
        {
          method,
          signal: AbortSignal.timeout(30_000),
          headers: {
            'Private-Token': GITLAB_TOKEN,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(body),
        },
      )
      const text = await response.text()
      if (!response.ok) {
        throw new Error(
          `GitLab issue seeding ${method} ${path} failed (${response.status}): ${text}`,
        )
      }
      return JSON.parse(text) as T
    }

    const [preIssue] = await Promise.all([
      gitlabIssueApi<{ iid: number }>('issues', 'POST', {
        title: 'Pre-baseline closed issue',
        description: 'Closed before release window',
      }),
      gitlabIssueApi<{ iid: number }>('issues', 'POST', {
        title: 'Open conformance issue',
        description: 'Still open and must be excluded',
      }),
    ])
    const closedPreIssue = await gitlabIssueApi<{
      iid: number
      closed_at?: string
    }>(`issues/${preIssue.iid}`, 'PUT', { state_event: 'close' })
    const preBaselineClosedAt =
      closedPreIssue.closed_at ?? new Date().toISOString()
    const remainingWaitMs = Date.parse(preBaselineClosedAt) + 1_100 - Date.now()
    if (remainingWaitMs > 0) {
      await new Promise((resolveDelay) =>
        setTimeout(resolveDelay, remainingWaitMs),
      )
    }
    const inWindowIssue = await gitlabIssueApi<{ iid: number }>(
      'issues',
      'POST',
      {
        title: 'Fix conformance issue',
        description: 'Conformance closed issue body',
        labels: 'feature',
      },
    )
    const closedInWindowIssue = await gitlabIssueApi<{
      iid: number
      web_url: string
      closed_at?: string
    }>(`issues/${inWindowIssue.iid}`, 'PUT', { state_event: 'close' })
    const closedInWindowAt =
      closedInWindowIssue.closed_at ?? new Date().toISOString()

    writeFileSync(
      join(artifactsDirectory, 'metadata.json'),
      `${JSON.stringify(
        {
          image: FORGE_IMAGES.gitlab,
          containerId: instance.id,
          serverUrl,
          repository: `${repository.owner}/${repository.name}`,
        },
        null,
        2,
      )}\n`,
    )

    return {
      token: GITLAB_TOKEN,
      serverUrl,
      repository,
      conformance: {
        repository,
        baselineRelease: {
          id: 'v1.0.0',
          tagName: 'v1.0.0',
          name: 'Version 1.0.0',
          draft: false,
          prerelease: false,
        },
        commitishCases: [
          { commitish: 'main', expected: 'main' },
          { commitish: 'refs/heads/main', expected: 'main' },
          { commitish: seed.baseCommit, expected: seed.baseCommit },
          { commitish: 'refs/tags/v1.0.0', expected: seed.baseCommit },
          {
            commitish: `refs/merge-requests/${seed.mergeRequestNumber}/head`,
            expected: seed.headCommit,
          },
          {
            commitish: `refs/merge-requests/${seed.mergeRequestNumber}/merge`,
            expected: seed.mergeCommit,
          },
        ],
        findChanges: {
          comparison: { baseRef: 'v1.0.0', headRef: 'main' },
          pullRequestFields: {
            body: true,
            url: true,
            baseRefName: true,
            headRefName: true,
          },
          pullRequestLimit: 20,
          historyLimit: 20,
          includeChangedFiles: true,
          includeNewContributors: true,
          expectedCommitOids: [seed.headCommit, seed.mergeCommit],
          expectedCommitParentCounts: {
            [seed.headCommit]: 1,
            [seed.mergeCommit]: 2,
          },
          expectedPullRequests: [
            {
              number: seed.mergeRequestNumber,
              title: 'feat: exercise forge conformance',
              body: 'Exercises normalized change discovery against GitLab.',
              url: seed.mergeRequestUrl,
              mergedAt: seed.mergedAt,
              baseRefName: 'main',
              headRefName: 'feature/conformance',
              baseRepository: `${repository.owner}/${repository.name}`,
              isCrossRepository: false,
              author: { login: 'root' },
              labels: ['feature', 'integration'],
              changedFiles: ['README.md', 'src/feature.ts'],
              mergeCommitOid: seed.mergeCommit,
            },
          ],
          expectedNewContributorLogins: ['root'],
        },
        findClosedIssues: {
          comparison: { baseRef: 'v1.0.0', headRef: 'main' },
          pullRequestFields: {
            body: false,
            url: false,
            baseRefName: false,
            headRefName: false,
          },
          pullRequestLimit: 20,
          historyLimit: 20,
          includeChangedFiles: false,
          includeNewContributors: false,
          includeIssues: true,
          issueFields: { body: true, url: true },
          since: preBaselineClosedAt,
          until: closedInWindowAt,
          expectedIssues: [
            {
              number: closedInWindowIssue.iid,
              title: 'Fix conformance issue',
              body: 'Conformance closed issue body',
              url: closedInWindowIssue.web_url,
              author: { login: 'root' },
              labels: ['feature'],
              repository: `${repository.owner}/${repository.name}`,
            },
          ],
        },
        createPayload: {
          name: 'Conformance release',
          tag: 'v2.0.0-conformance',
          body: 'Created by ForgeAdapter conformance',
          targetCommitish: 'main',
          prerelease: false,
          makeLatest: false,
          draft: false,
        },
        expectedCreatedRelease: {
          tagName: 'v2.0.0-conformance',
          name: 'Conformance release',
          prerelease: false,
          draft: false,
        },
        updatePayload: {
          name: 'Updated conformance release',
          tag: 'v2.0.0-conformance',
          body: 'Updated by ForgeAdapter conformance',
          targetCommitish: 'main',
          prerelease: false,
          makeLatest: false,
          draft: false,
        },
        expectedUpdatedRelease: {
          tagName: 'v2.0.0-conformance',
          name: 'Updated conformance release',
          prerelease: false,
          draft: false,
        },
      },
      configPath: '.github/release-drafter.yml',
      async stop({ collectLogs = false } = {}) {
        await stopContainer(collectLogs)
      },
    }
  } catch (error) {
    await stopContainer(true).catch(() => {})
    throw error
  }
}
