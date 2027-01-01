import { mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { ForgeConformanceFixture } from './contract.ts'
import { type ForgeInstance, startForgeInstance } from './forge-instance.ts'

export type RestForgeFlavor = 'gitea' | 'forgejo'

const FORGES = {
  gitea: {
    binary: 'gitea',
    expectedVersion: '1.27.1',
  },
  forgejo: {
    binary: 'forgejo',
    expectedVersion: '16.0.2',
  },
} as const

const OWNER = 'rdadmin'
const NEWCOMER = 'newcomer'
const REPOSITORY = 'conformance'
const PASSWORD = 'Passw0rd123!'
const CONFIG = 'template: "$CHANGES"\n'

type JsonObject = Record<string, unknown>

export type RestForgeFixture = ForgeConformanceFixture & {
  flavor: RestForgeFlavor
  serverUrl: string
  apiUrl: string
  token: string
  version: string
  config: string
}

const responseJson = async <T>(response: Response): Promise<T> => {
  const text = await response.text()
  if (!response.ok) {
    throw new Error(
      `${response.url} returned ${response.status}: ${text.slice(0, 1_000)}`,
    )
  }
  return (text ? JSON.parse(text) : undefined) as T
}

const authenticatedFetch = (
  fixture: Pick<RestForgeFixture, 'apiUrl' | 'token'>,
  path: string,
  init: RequestInit = {},
) => {
  const headers = new Headers(init.headers)
  if (!headers.has('accept')) headers.set('accept', 'application/json')
  if (!headers.has('authorization'))
    headers.set('authorization', `token ${fixture.token}`)
  if (init.body !== undefined && !headers.has('content-type'))
    headers.set('content-type', 'application/json')
  return fetch(`${fixture.apiUrl}${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(15_000),
    headers,
  })
}

export const forgeApi = async <T>(
  fixture: Pick<RestForgeFixture, 'apiUrl' | 'token'>,
  path: string,
  init: RequestInit = {},
) => responseJson<T>(await authenticatedFetch(fixture, path, init))

const sleep = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))

export const startRestForge = async (flavor: RestForgeFlavor) => {
  const forge = FORGES[flavor]
  const artifactsDirectory = resolve(
    process.env.REST_FORGE_TEST_ARTIFACTS ?? `artifacts/${flavor}`,
  )
  const containerLogPath = join(artifactsDirectory, 'container.log')
  mkdirSync(artifactsDirectory, { recursive: true })
  rmSync(containerLogPath, { force: true })

  let instance: ForgeInstance | undefined
  const stopContainer = async (collectLogs = false) => {
    await instance?.stop(collectLogs ? containerLogPath : undefined)
  }

  try {
    let version = ''
    const { instance: runningContainer } = await startForgeInstance(flavor, {
      timeoutMs: 180_000,
      pollIntervalMs: 50,
      logPath: containerLogPath,
      ready: async (started) => {
        const response = await fetch(`${started.serverUrl}/api/v1/version`, {
          signal: AbortSignal.timeout(5_000),
        })
        if (!response.ok) return false
        const payload = (await response.json()) as { version?: string }
        if (!payload.version) return false
        version = payload.version
        return true
      },
    })
    instance = runningContainer
    if (!version.startsWith(forge.expectedVersion)) {
      throw new Error(
        `Expected ${flavor} ${forge.expectedVersion}, but the container reported ${version}`,
      )
    }

    const serverUrl = runningContainer.serverUrl
    const apiUrl = `${serverUrl}/api/v1`

    // Create both users and mint their API tokens in one exec call to avoid
    // repeated container exec overhead and Basic Auth password hashing.
    const provisionResult = await runningContainer.exec([
      'su-exec',
      'git',
      '/bin/sh',
      '-e',
      '-c',
      [
        `${forge.binary} admin user create --username ${OWNER} --password '${PASSWORD}' --email ${OWNER}@example.com --must-change-password=false --admin >/dev/null`,
        `${forge.binary} admin user create --username ${NEWCOMER} --password '${PASSWORD}' --email ${NEWCOMER}@example.com --must-change-password=false >/dev/null`,
        `${forge.binary} admin user generate-access-token --username ${OWNER} --token-name release-drafter-conformance --scopes all --raw`,
        `${forge.binary} admin user generate-access-token --username ${NEWCOMER} --token-name release-drafter-conformance --scopes all --raw`,
      ].join('\n'),
    ])
    if (provisionResult.exitCode !== 0) {
      throw new Error(
        `Could not provision ${flavor} users and tokens: ${provisionResult.output}`,
      )
    }
    const provisionedTokens = provisionResult.output
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    const token = provisionedTokens.at(-2)
    const newcomerToken = provisionedTokens.at(-1)
    if (!token || !newcomerToken) {
      throw new Error(
        `${flavor} returned blank API tokens: ${provisionResult.output}`,
      )
    }
    const client = { apiUrl, token }
    const newcomerClient = { apiUrl, token: newcomerToken }
    const api = <T>(path: string, body?: unknown, method = 'POST') =>
      forgeApi<T>(client, path, {
        method: body === undefined && method === 'POST' ? 'GET' : method,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      })
    const newcomerApi = <T>(path: string, body: unknown, method = 'POST') =>
      forgeApi<T>(newcomerClient, path, {
        method,
        body: JSON.stringify(body),
      })

    const waitForChangedFile = async (
      pullNumber: number,
      expectedFile: string,
    ) => {
      let lastFiles: Array<{ filename?: string }> = []
      for (let attempt = 0; attempt < 600; attempt += 1) {
        lastFiles = await api<Array<{ filename?: string }>>(
          `${repoPath}/pulls/${pullNumber}/files`,
        )
        if (lastFiles.some(({ filename }) => filename === expectedFile)) return
        await sleep(50)
      }
      const pull = await api<{
        merge_base?: string
        mergeable?: boolean | null
        merged?: boolean
        state?: string
      }>(`${repoPath}/pulls/${pullNumber}`)
      throw new Error(
        `Pull request #${pullNumber} changed files never became available: ${JSON.stringify({ files: lastFiles, pull })}`,
      )
    }

    const merge = async (pullNumber: number) => {
      for (let attempt = 0; attempt < 600; attempt += 1) {
        const response = await authenticatedFetch(
          client,
          `/repos/${OWNER}/${REPOSITORY}/pulls/${pullNumber}/merge`,
          {
            method: 'POST',
            // Keep the PR head out of the base history. Gitea 1.27.1 can
            // otherwise race a post-merge check and persist the head as its
            // merge base, making the changed-file API permanently empty.
            body: JSON.stringify({ Do: 'squash' }),
          },
        )
        if (response.ok) return
        const text = await response.text()
        if (response.status !== 405) {
          throw new Error(
            `Could not merge pull request #${pullNumber}: ${response.status} ${text}`,
          )
        }
        await sleep(50)
      }
      throw new Error(`Pull request #${pullNumber} never became mergeable`)
    }

    await api('/user/repos', {
      name: REPOSITORY,
      auto_init: true,
      default_branch: 'main',
      private: false,
    })
    const repoPath = `/repos/${OWNER}/${REPOSITORY}`

    const [, label] = await Promise.all([
      api(
        `${repoPath}/collaborators/${NEWCOMER}`,
        { permission: 'write' },
        'PUT',
      ),
      api<{ id: number }>(`${repoPath}/labels`, {
        name: 'feature',
        color: '00aabb',
      }),
      api(`${repoPath}/contents/groundwork.txt`, {
        branch: 'main',
        new_branch: 'groundwork',
        content: Buffer.from('groundwork').toString('base64'),
        message: 'add groundwork',
      }),
    ])
    const preBaselineIssue = await api<{ number: number }>(
      `${repoPath}/issues`,
      {
        title: 'Pre-baseline closed issue',
        body: 'Closed before baseline release',
      },
    )
    const closedPreBaselineIssue = await api<{
      number: number
      closed_at?: string
    }>(
      `${repoPath}/issues/${preBaselineIssue.number}`,
      { state: 'closed' },
      'PATCH',
    )
    const preBaselineClosedAt =
      closedPreBaselineIssue.closed_at ?? new Date().toISOString()

    const groundwork = await api<{ number: number }>(`${repoPath}/pulls`, {
      base: 'main',
      head: 'groundwork',
      title: 'Groundwork before baseline',
    })
    await merge(groundwork.number)

    const configFile = await api<{ commit?: { sha?: string } }>(
      `${repoPath}/contents/${encodeURIComponent('.github/release-drafter.yml')}`,
      {
        branch: 'main',
        content: Buffer.from(CONFIG).toString('base64'),
        message: 'add release drafter config',
      },
    )
    const baselineCommitSha = configFile.commit?.sha
    if (!baselineCommitSha) {
      throw new Error(`${flavor} did not return a commit SHA for config file`)
    }

    const [baseline] = await Promise.all([
      api<JsonObject>(`${repoPath}/releases`, {
        tag_name: 'v1.0.0',
        target_commitish: 'main',
        name: 'Baseline',
        body: 'Baseline release',
        draft: false,
        prerelease: false,
      }),
      newcomerApi(`${repoPath}/contents/feature.txt`, {
        branch: 'main',
        new_branch: 'feature',
        content: Buffer.from('conformance feature').toString('base64'),
        message: 'add conformance feature',
      }),
    ])

    const openedPull = await newcomerApi<{
      number: number
      head?: { sha?: string }
    }>(`${repoPath}/pulls`, {
      base: 'main',
      head: 'feature',
      title: 'Add conformance feature',
      body: 'Conformance pull request body',
      labels: [label.id],
    })
    const beforeMergeHeadSha = openedPull.head?.sha
    if (!beforeMergeHeadSha) {
      throw new Error(`${flavor} did not return head.sha for opened PR`)
    }

    await waitForChangedFile(openedPull.number, 'feature.txt')
    await merge(openedPull.number)
    const [, pull] = await Promise.all([
      waitForChangedFile(openedPull.number, 'feature.txt'),
      api<{
        number: number
        merge_commit_sha: string
        html_url: string
      }>(`${repoPath}/pulls/${openedPull.number}`),
    ])

    const remainingWaitMs = Date.parse(preBaselineClosedAt) + 1_100 - Date.now()
    if (remainingWaitMs > 0) await sleep(remainingWaitMs)

    const [createdInWindowIssue] = await Promise.all([
      newcomerApi<{ number: number; html_url: string }>(`${repoPath}/issues`, {
        title: 'Fix conformance issue',
        body: 'Conformance closed issue body',
        labels: [label.id],
      }),
      api(`${repoPath}/issues`, {
        title: 'Open conformance issue',
        body: 'Still open and must be excluded',
      }),
    ])
    const closedInWindowIssue = await api<{
      number: number
      html_url: string
      closed_at?: string
    }>(
      `${repoPath}/issues/${createdInWindowIssue.number}`,
      { state: 'closed' },
      'PATCH',
    )
    const closedInWindowAt =
      closedInWindowIssue.closed_at ?? new Date().toISOString()

    const fixture: RestForgeFixture = {
      flavor,
      serverUrl,
      apiUrl,
      token,
      version,
      config: CONFIG,
      repository: { owner: OWNER, name: REPOSITORY, serverUrl },
      baselineRelease: {
        id: baseline.id as string | number,
        tagName: 'v1.0.0',
        name: 'Baseline',
        targetCommitish: 'main',
        draft: false,
        prerelease: false,
      },
      commitishCases: [
        { commitish: 'main', expected: 'main' },
        {
          commitish: 'refs/heads/main',
          expected: flavor === 'forgejo' ? 'refs/heads/main' : 'main',
        },
        { commitish: baselineCommitSha, expected: baselineCommitSha },
        {
          commitish: 'refs/tags/v1.0.0',
          expected:
            flavor === 'forgejo' ? 'refs/tags/v1.0.0' : baselineCommitSha,
        },
        {
          commitish: `refs/pull/${pull.number}/head`,
          expected: beforeMergeHeadSha,
        },
        {
          commitish: `refs/pull/${pull.number}/merge`,
          expected: pull.merge_commit_sha,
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
        expectedCommitOids: [pull.merge_commit_sha],
        expectedCommitParentCounts: { [pull.merge_commit_sha]: 1 },
        expectedPullRequests: [
          {
            number: pull.number,
            title: 'Add conformance feature',
            body: 'Conformance pull request body',
            url: pull.html_url,
            baseRefName: 'main',
            headRefName: 'feature',
            baseRepository: `${OWNER}/${REPOSITORY}`,
            isCrossRepository: false,
            author: { login: NEWCOMER },
            labels: ['feature'],
            changedFiles: ['feature.txt'],
            mergeCommitOid: pull.merge_commit_sha,
          },
        ],
        expectedNewContributorLogins: [NEWCOMER],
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
            number: closedInWindowIssue.number,
            title: 'Fix conformance issue',
            body: 'Conformance closed issue body',
            url: closedInWindowIssue.html_url,
            author: { login: NEWCOMER },
            labels: ['feature'],
            repository: `${OWNER}/${REPOSITORY}`,
          },
        ],
      },
      createPayload: {
        name: 'Conformance draft',
        tag: 'v2.0.0-conformance',
        body: 'Created by ForgeAdapter conformance',
        targetCommitish: 'main',
        prerelease: true,
        makeLatest: false,
        draft: true,
      },
      expectedCreatedRelease: {
        tagName: 'v2.0.0-conformance',
        name: 'Conformance draft',
        targetCommitish: 'main',
        prerelease: true,
        draft: true,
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
        targetCommitish: 'main',
        prerelease: false,
        draft: false,
      },
    }

    return {
      fixture,
      stop: (options: { collectLogs?: boolean } = {}) =>
        stopContainer(options.collectLogs),
    }
  } catch (error) {
    await stopContainer(true).catch(() => {})
    throw error
  }
}
