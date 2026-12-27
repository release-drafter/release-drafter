import { readFileSync } from 'node:fs'
import path from 'node:path'
import nock from 'nock'
import { mocks } from './hoisted.ts'

/**
 * Available files in fixtures/pull_requests
 */
type Files = 'files'

const getPrFilesPayload = (f: Files) =>
  JSON.parse(
    readFileSync(
      path.join(
        path.dirname(import.meta.filename),
        '../fixtures/pull_requests',
        `${f}.json`,
      ),
      {
        encoding: 'utf8',
      },
    ),
  )

const nockSinglePrFiles = (params: {
  files?: Files
  filenames?: string[]
  pr?: { owner: string; repo: string; number: number }
}) => {
  const { pr, files, filenames } = params
  const payload = filenames
    ? filenames.map((filename) => ({ filename }))
    : getPrFilesPayload(files || 'files')
  const owner = pr?.owner || 'release-drafter'
  const repo = pr?.repo || 'release-drafter'
  const number = pr?.number || 1475

  return nock('https://api.github.com')
    .post(
      '/graphql',
      (body) =>
        body?.query?.includes('query findPullRequestChangedFiles') &&
        body.variables.owner === owner &&
        body.variables.name === repo &&
        body.variables.number === number,
    )
    .reply(200, {
      data: {
        repository: {
          pullRequest: {
            files: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: payload.map(({ filename }: { filename: string }) => ({
                path: filename,
              })),
            },
          },
        },
      },
    })
}

export function nockGetPrFiles(params: {
  files?: Files
  filenames?: string[]
  pr?: { owner: string; repo: string; number: number }
}): nock.Scope
export function nockGetPrFiles(params: {
  prs: Array<{
    pr: { owner: string; repo: string; number: number }
    filenames: string[]
  }>
}): nock.Scope[]
export function nockGetPrFiles(params: {
  repo?: { owner: string; repo: string }
  entries: Array<[number, string[]]>
}): nock.Scope[]
export function nockGetPrFiles(params: {
  files?: Files
  filenames?: string[]
  pr?: { owner: string; repo: string; number: number }
  prs?: Array<{
    pr: { owner: string; repo: string; number: number }
    filenames: string[]
  }>
  repo?: { owner: string; repo: string }
  entries?: Array<[number, string[]]>
}): nock.Scope | nock.Scope[] {
  if (params.entries) {
    const { repo, entries } = params
    const owner = repo?.owner || 'release-drafter'
    const repoName = repo?.repo || 'release-drafter'
    const filesByNumber = new Map(entries)
    return [
      nock('https://api.github.com')
        .post(
          '/graphql',
          (body) =>
            body?.query?.includes('query findPullRequestsChangedFiles') &&
            body.variables.owner === owner &&
            body.variables.name === repoName,
        )
        .times(Math.ceil(entries.length / 20))
        .reply(200, async (request: Request) => {
          const { variables } = (await request.json()) as {
            variables: Record<string, number>
          }
          const repository: Record<string, unknown> = {}
          for (const [key, value] of Object.entries(variables)) {
            const match = /^number(\d+)$/.exec(key)
            if (!match) continue
            const filenames = filesByNumber.get(value)
            if (!filenames) continue
            repository[`pr${match[1]}`] = {
              files: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: filenames.map((filename) => ({ path: filename })),
              },
            }
          }
          return { data: { repository } }
        }),
    ]
  }

  if (params.prs) {
    return params.prs.map(({ pr, filenames }) =>
      nockSinglePrFiles({ pr, filenames }),
    )
  }

  return nockSinglePrFiles(params)
}

export const nockPostPrLabels = (params: {
  pr?: { owner: string; repo: string; number: number }
}) => {
  const { pr } = params || {}

  return nock('https://api.github.com')
    .post(
      `/repos/${pr?.owner || 'release-drafter'}/${pr?.repo || 'release-drafter'}/issues/${pr?.number || 1475}/labels`,
      mocks.postPrLabelsBody,
    )
    .reply(201)
}
