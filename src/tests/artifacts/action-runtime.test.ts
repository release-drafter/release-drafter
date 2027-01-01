import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { connect as netConnect } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test'

const execFileAsync = promisify(execFile)
const repositoryRoot = resolve(import.meta.dirname, '../../..')

const readRequestBody = async (req: IncomingMessage): Promise<string> => {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

const parseGitHubOutput = (raw: string): Record<string, string> => {
  const outputs: Record<string, string> = {}
  const lines = raw.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (!line) continue
    const heredocMatch = line.match(/^([^=]+)<<(.+)$/)
    if (heredocMatch) {
      const [, key, delimiter] = heredocMatch
      if (!key || !delimiter) continue
      const valueLines: string[] = []
      for (index += 1; index < lines.length; index += 1) {
        const valueLine = lines[index]
        if (valueLine === undefined || valueLine === delimiter) break
        valueLines.push(valueLine)
      }
      outputs[key] = valueLines.join('\n')
      continue
    }
    const equalsIndex = line.indexOf('=')
    if (equalsIndex !== -1) {
      outputs[line.slice(0, equalsIndex)] = line.slice(equalsIndex + 1)
    }
  }
  return outputs
}

type BundleRunResult = {
  exitCode: number
  stdout: string
  stderr: string
  outputs: Record<string, string>
}

describe('bundled Action runtime smoke tests (precompiled @ark/aot)', () => {
  let server: Server
  let baseUrl: string
  let workspace: string

  const runBundle = async (
    action: 'drafter' | 'autolabeler' | 'check-pr' | 'comment',
    options: {
      inputs: Record<string, string>
      eventName?: string
      eventPayload?: Record<string, unknown>
      ref?: string
      env?: Record<string, string>
    },
  ): Promise<BundleRunResult> => {
    const runDir = mkdtempSync(join(workspace, `${action}-`))
    const outputFile = join(runDir, 'github-output.txt')
    const eventFile = join(runDir, 'event.json')
    writeFileSync(outputFile, '')
    writeFileSync(eventFile, JSON.stringify(options.eventPayload ?? {}))

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      GITHUB_API_URL: baseUrl,
      GITHUB_GRAPHQL_URL: `${baseUrl}/graphql`,
      GITHUB_SERVER_URL: baseUrl,
      GITHUB_REPOSITORY: 'acme/widgets',
      GITHUB_REF: options.ref ?? 'refs/heads/main',
      GITHUB_EVENT_NAME: options.eventName ?? 'push',
      GITHUB_EVENT_PATH: eventFile,
      GITHUB_OUTPUT: outputFile,
      GITHUB_WORKSPACE: workspace,
      INPUT_TOKEN: 'test-token',
      ...options.env,
    }
    delete env.VITEST
    delete env.GITHUB_TOKEN
    if (!options.env) {
      delete env.HTTP_PROXY
      delete env.http_proxy
      delete env.HTTPS_PROXY
      delete env.https_proxy
      delete env.NO_PROXY
      delete env.no_proxy
      delete env.NODE_USE_ENV_PROXY
    }
    for (const [name, value] of Object.entries(options.inputs)) {
      env[`INPUT_${name.replace(/ /gu, '_').toUpperCase()}`] = value
    }

    const bundlePath = resolve(repositoryRoot, `dist/actions/${action}/run.js`)
    try {
      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [bundlePath],
        { cwd: workspace, env },
      )
      return {
        exitCode: 0,
        stdout,
        stderr,
        outputs: parseGitHubOutput(readFileSync(outputFile, 'utf8')),
      }
    } catch (error) {
      const failed = error as {
        code?: number
        stdout?: string
        stderr?: string
      }
      return {
        exitCode: failed.code ?? 1,
        stdout: failed.stdout ?? '',
        stderr: failed.stderr ?? '',
        outputs: parseGitHubOutput(readFileSync(outputFile, 'utf8')),
      }
    }
  }

  beforeAll(async () => {
    workspace = mkdtempSync(join(tmpdir(), 'action-runtime-'))

    const checkPrConfig = [
      'template: "$CHANGES"',
      'categories:',
      '  - title: Features',
      '    when:',
      '      labels:',
      '        - "/^type\\\\/(feat|feature)$/"',
      '      exclude-label: "status/*"',
      '      change-type: pull-request',
    ].join('\n')

    server = createServer((req, res) => {
      void (async () => {
        const url = new URL(req.url ?? '/', baseUrl)
        const sendJson = (status: number, body: unknown) => {
          res.writeHead(status, { 'content-type': 'application/json' })
          res.end(JSON.stringify(body))
        }

        if (req.method === 'POST' && url.pathname === '/graphql') {
          const body = JSON.parse(await readRequestBody(req)) as {
            query?: string
            variables?: Record<string, unknown>
          }
          const query = body.query ?? ''

          if (query.includes('query hydrateComparisonCommits')) {
            return sendJson(200, {
              data: {
                repository: {
                  object: {
                    __typename: 'Commit',
                    history: {
                      pageInfo: { hasNextPage: false, endCursor: null },
                      nodes: [
                        {
                          id: 'commit-10',
                          oid: 'sha-10',
                          message: 'feat: resolve #42 (#10)',
                          committedDate: '2026-02-02T12:00:00Z',
                          parents: { totalCount: 1 },
                          author: {
                            name: 'Ada',
                            email: 'ada@example.com',
                            user: {
                              login: 'ada',
                              url: 'https://github.com/ada',
                            },
                          },
                          associatedPullRequests: {
                            nodes: [
                              {
                                number: 10,
                                title: 'feat: resolve #42',
                                merged: true,
                                mergedAt: '2026-02-02T12:00:00Z',
                                isCrossRepository: false,
                                url: 'https://github.com/acme/widgets/pull/10',
                                baseRepository: {
                                  nameWithOwner: 'acme/widgets',
                                },
                                author: {
                                  __typename: 'User',
                                  login: 'ada',
                                  url: 'https://github.com/ada',
                                },
                                labels: {
                                  nodes: [{ name: 'type/feature' }],
                                },
                              },
                            ],
                          },
                        },
                      ],
                    },
                  },
                },
              },
            })
          }

          if (query.includes('query findRecentMergedPullRequests')) {
            return sendJson(200, {
              data: {
                repository: {
                  pullRequests: {
                    pageInfo: { hasNextPage: false, endCursor: null },
                    nodes: [],
                  },
                },
              },
            })
          }

          if (query.includes('query probePullRequestStacks')) {
            return sendJson(200, { data: { repository: {} } })
          }

          if (query.includes('query findPullRequestsLinkedIssues')) {
            return sendJson(200, {
              data: {
                repository: {
                  pr0: {
                    closingIssuesReferences: {
                      pageInfo: { hasNextPage: false, endCursor: null },
                      nodes: [
                        {
                          number: 42,
                          title: 'Fix Unicode rendering',
                          url: 'https://github.com/acme/widgets/issues/42',
                          closedAt: '2026-02-02T12:00:00Z',
                          author: {
                            __typename: 'User',
                            login: 'grace',
                            url: 'https://github.com/grace',
                          },
                          labels: { nodes: [{ name: 'type/feature' }] },
                          repository: { nameWithOwner: 'acme/widgets' },
                        },
                      ],
                    },
                  },
                },
              },
            })
          }

          if (query.includes('query findClosedIssues')) {
            return sendJson(200, {
              data: {
                repository: {
                  issues: {
                    pageInfo: { hasNextPage: false, endCursor: null },
                    nodes: [
                      {
                        number: 55,
                        title: 'Standalone closed issue',
                        url: 'https://github.com/acme/widgets/issues/55',
                        closedAt: '2026-02-03T12:00:00Z',
                        stateReason: 'COMPLETED',
                        author: {
                          __typename: 'User',
                          login: 'linus',
                          url: 'https://github.com/linus',
                        },
                        labels: { nodes: [{ name: 'type/feature' }] },
                      },
                    ],
                  },
                },
              },
            })
          }

          if (query.includes('query findPullRequestChangedFiles')) {
            return sendJson(200, {
              data: {
                repository: {
                  pullRequest: {
                    files: {
                      pageInfo: { hasNextPage: false, endCursor: null },
                      nodes: [{ path: 'packages/core/src/index.ts' }],
                    },
                  },
                },
              },
            })
          }

          if (query.includes('query findPullRequestClosingIssues')) {
            return sendJson(200, {
              data: {
                repository: {
                  pullRequest: {
                    closingIssuesReferences: {
                      pageInfo: { hasNextPage: false, endCursor: null },
                      nodes: [
                        {
                          number: 42,
                          state: 'CLOSED',
                          stateReason: 'COMPLETED',
                          repository: { nameWithOwner: 'acme/widgets' },
                        },
                      ],
                    },
                  },
                },
              },
            })
          }

          return sendJson(400, {
            message: `Unhandled GraphQL query: ${query.slice(0, 120)}`,
          })
        }

        if (
          req.method === 'GET' &&
          url.pathname === '/repos/acme/widgets/releases'
        ) {
          return sendJson(200, [
            {
              id: 2,
              tag_name: 'v1.1.0',
              name: 'v1.1.0',
              body: 'Hand-written highlights\n\n<!-- release-drafter:start -->\nOld draft\n<!-- release-drafter:end -->',
              draft: true,
              prerelease: false,
              target_commitish: 'main',
              created_at: '2026-02-03T00:00:00Z',
              published_at: null,
              html_url: 'https://github.com/acme/widgets/releases/tag/v1.1.0',
            },
            {
              id: 1,
              tag_name: 'v1.0.0',
              name: 'v1.0.0',
              body: 'Initial release',
              draft: false,
              prerelease: false,
              target_commitish: 'main',
              created_at: '2026-02-01T00:00:00Z',
              published_at: '2026-02-01T00:00:00Z',
              html_url: 'https://github.com/acme/widgets/releases/tag/v1.0.0',
            },
          ])
        }

        if (
          req.method === 'GET' &&
          url.pathname.startsWith('/repos/acme/widgets/compare/')
        ) {
          return sendJson(200, {
            commits: [{ sha: 'sha-10' }],
          })
        }

        if (
          req.method === 'GET' &&
          url.pathname === '/repos/acme/widgets/pulls/12'
        ) {
          return sendJson(200, {
            number: 12,
            title: 'feat: improve core parser',
            body: 'Implements schema updates',
            head: { ref: 'feat/core-parser' },
          })
        }

        if (
          req.method === 'GET' &&
          decodeURIComponent(url.pathname) ===
            '/repos/acme/widgets/contents/.github/release-drafter.yml'
        ) {
          return sendJson(200, {
            type: 'file',
            encoding: 'base64',
            content: Buffer.from(checkPrConfig, 'utf8').toString('base64'),
          })
        }

        if (
          req.method === 'GET' &&
          url.pathname === '/repos/acme/widgets/issues/42/comments'
        ) {
          return sendJson(200, [])
        }

        return sendJson(404, {
          message: `Unhandled REST route: ${req.method} ${url.pathname}`,
        })
      })()
    })

    await new Promise<void>((resolveListen) => {
      server.listen(0, '127.0.0.1', () => resolveListen())
    })
    const address = server.address()
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind local mock server')
    }
    baseUrl = `http://127.0.0.1:${address.port}`
  })

  afterAll(async () => {
    await new Promise<void>((resolveClose) =>
      server.close(() => resolveClose()),
    )
    rmSync(workspace, { recursive: true, force: true })
  })

  it('executes the bundled drafter action with BOM/Unicode YAML and v8.1.0 config features', async () => {
    writeFileSync(
      join(workspace, 'drafter.yml'),
      [
        '\uFEFFname-template: "v$RESOLVED_VERSION"',
        'tag-template: "v$RESOLVED_VERSION"',
        'header: "\\uFEFF"',
        'template: |',
        '  Résumé 😀',
        '  $CHANGES',
        'use-linked-issues: true',
        'include-issues: true',
        'preserve-manual-content: true',
        'change-authors-exclude-merge-commits: true',
        'categories:',
        '  - title: Features',
        '    semver-increment: minor',
        '    when:',
        '      labels:',
        '        - "/^type\\\\/feature$/"',
        '      exclude-labels:',
        '        - "status/*"',
        'group-changes:',
        '  - pattern: "/^chore\\\\(deps\\\\): bump (?<pkg>\\\\S+) from (?<from>\\\\S+) to (?<to>\\\\S+)$/"',
        '    group-by: pkg',
        '    title-template: "Bump $PKG from $FIRST_FROM to $LAST_TO"',
      ].join('\n'),
    )

    const result = await runBundle('drafter', {
      inputs: {
        'config-name': 'file:/drafter.yml',
        'dry-run': 'true',
      },
    })

    expect(result.exitCode, result.stdout + result.stderr).toBe(0)
    expect(result.outputs.tag_name).toBe('v1.1.0')
    expect(result.outputs.resolved_version).toBe('1.1.0')
    expect(result.outputs.labels).toBe('["type/feature"]')
    expect(result.outputs.pull_requests).toBe('[10]')
    expect(result.outputs.issues).toBe('[42,55]')
    expect(result.outputs.body).toContain('\uFEFF')
    expect(result.outputs.body).toContain('Résumé 😀')
    expect(result.outputs.body).toContain('Hand-written highlights')
    expect(result.outputs.body).toContain('Fix Unicode rendering (#42)')
    expect(result.outputs.body).toContain('Standalone closed issue (#55)')
  })

  it('executes the bundled autolabeler action with pr-number and file/branch/title rules', async () => {
    writeFileSync(
      join(workspace, 'autolabeler.yml'),
      [
        'autolabeler:',
        '  - label: core',
        '    files:',
        '      - "packages/core/**"',
        '  - label: feature',
        '    branch:',
        '      - "/^feat\\\\//"',
        '    title:',
        '      - "/^feat:/"',
        '    stop-on-match: true',
        '  - label: skipped-after-stop',
        '    body:',
        '      - "/schema/"',
      ].join('\n'),
    )

    const result = await runBundle('autolabeler', {
      eventName: 'workflow_dispatch',
      inputs: {
        'config-name': 'file:/autolabeler.yml',
        'pr-number': '12',
        'dry-run': 'true',
      },
    })

    expect(result.exitCode, result.stdout + result.stderr).toBe(0)
    expect(result.outputs.number).toBe('12')
    expect(result.outputs.labels).toBe('core,feature')
    expect(result.stdout).toContain(
      '[dry-run] Would add labels [core, feature] to PR #12',
    )
  })

  it('executes the bundled check-pr action for both passing and failing pull requests', async () => {
    const passing = await runBundle('check-pr', {
      eventName: 'pull_request',
      eventPayload: {
        action: 'opened',
        number: 21,
        pull_request: {
          title: 'feat: add bundled smoke coverage',
          base: { ref: 'main' },
          labels: [{ name: 'type/feat' }],
        },
      },
      inputs: {
        'config-name': 'release-drafter.yml',
      },
    })

    expect(passing.exitCode, passing.stdout + passing.stderr).toBe(0)
    expect(passing.outputs.labels).toBe('["type/feat"]')

    const failing = await runBundle('check-pr', {
      eventName: 'pull_request',
      eventPayload: {
        action: 'opened',
        number: 22,
        pull_request: {
          title: 'chore: excluded label',
          base: { ref: 'main' },
          labels: [{ name: 'type/feat' }, { name: 'status/wip' }],
        },
      },
      inputs: {
        'config-name': 'release-drafter.yml',
      },
    })

    expect(failing.exitCode).toBe(1)
    expect(failing.outputs.labels).toBe('[]')
    expect(failing.stdout).toContain('pull request #22')
  })

  it('executes the bundled comment action in dry-run mode', async () => {
    const result = await runBundle('comment', {
      inputs: {
        'pull-requests': '[10]',
        'tag-name': 'v1.1.0',
        'release-url': 'https://github.com/acme/widgets/releases/tag/v1.1.0',
        'dry-run': 'true',
      },
    })

    expect(result.exitCode, result.stdout + result.stderr).toBe(0)
    expect(result.outputs.resolved_issues).toBe('[42]')
    expect(result.outputs.commented_issues).toBe('[]')
    expect(result.outputs.skipped_issues).toBe('[]')
    expect(result.stdout).toContain(
      '[dry-run] Would comment on issue #42 for v1.1.0.',
    )
  })

  it('routes bundled Action fetch requests through HTTP_PROXY automatically and respects NODE_USE_ENV_PROXY=0', async () => {
    const serverAddress = server.address()
    if (!serverAddress || typeof serverAddress === 'string') {
      throw new Error('Expected local upstream server port')
    }
    const proxiedTargets: string[] = []
    const proxyServer = createServer((_req, res) => {
      res.writeHead(405)
      res.end()
    })
    proxyServer.on('connect', (req, clientSocket, head) => {
      proxiedTargets.push(req.url ?? '')
      const upstreamSocket = netConnect(serverAddress.port, '127.0.0.1', () => {
        clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
        if (head.length > 0) upstreamSocket.write(head)
        upstreamSocket.pipe(clientSocket)
        clientSocket.pipe(upstreamSocket)
      })
      upstreamSocket.on('error', () => clientSocket.destroy())
      clientSocket.on('error', () => upstreamSocket.destroy())
    })
    await new Promise<void>((resolveListen) =>
      proxyServer.listen(0, '127.0.0.1', resolveListen),
    )
    const proxyAddress = proxyServer.address()
    if (!proxyAddress || typeof proxyAddress === 'string') {
      throw new Error('Failed to bind local proxy server')
    }
    const proxyUrl = `http://127.0.0.1:${proxyAddress.port}`
    const proxyEnv = {
      GITHUB_API_URL: 'http://github.invalid',
      GITHUB_GRAPHQL_URL: 'http://github.invalid/graphql',
      GITHUB_SERVER_URL: 'http://github.invalid',
      HTTP_PROXY: proxyUrl,
      NO_PROXY: '',
    }
    const eventPayload = {
      action: 'opened',
      number: 21,
      pull_request: {
        title: 'feat: verify real HTTP proxy routing',
        base: { ref: 'main' },
        labels: [{ name: 'type/feat' }],
      },
    }

    try {
      const proxied = await runBundle('check-pr', {
        eventName: 'pull_request',
        eventPayload,
        inputs: { 'config-name': 'release-drafter.yml' },
        env: proxyEnv,
      })

      expect(proxied.exitCode, proxied.stdout + proxied.stderr).toBe(0)
      expect(proxied.outputs.labels).toBe('["type/feat"]')
      expect(proxiedTargets.length).toBeGreaterThan(0)
      expect(
        proxiedTargets.every((target) => target === 'github.invalid:80'),
      ).toBe(true)

      const countBeforeOptOut = proxiedTargets.length
      const optedOut = await runBundle('check-pr', {
        eventName: 'pull_request',
        eventPayload,
        inputs: { 'config-name': 'release-drafter.yml' },
        env: {
          HTTP_PROXY: proxyUrl,
          NO_PROXY: '',
          NODE_USE_ENV_PROXY: '0',
        },
      })

      expect(optedOut.exitCode, optedOut.stdout + optedOut.stderr).toBe(0)
      expect(optedOut.outputs.labels).toBe('["type/feat"]')
      expect(proxiedTargets).toHaveLength(countBeforeOptOut)
    } finally {
      proxyServer.closeAllConnections()
      await new Promise<void>((resolveClose) =>
        proxyServer.close(() => resolveClose()),
      )
    }
  })
})
