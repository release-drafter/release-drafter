import nock from 'nock'
import { mocks } from './hoisted.ts'

export const nockGetPrFiles = (params: {
  filenames: string[]
  pr?: { owner: string; repo: string; number: number }
}) => {
  const { pr, filenames } = params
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
              nodes: filenames.map((filename) => ({ path: filename })),
            },
          },
        },
      },
    })
}

export const nockPostPrLabels = (params?: {
  pr?: { owner: string; repo: string; number: number }
}) => {
  const { pr } = params ?? {}

  return nock('https://api.github.com')
    .post(
      `/repos/${pr?.owner || 'release-drafter'}/${pr?.repo || 'release-drafter'}/issues/${pr?.number || 1475}/labels`,
      mocks.postPrLabelsBody,
    )
    .reply(201)
}
