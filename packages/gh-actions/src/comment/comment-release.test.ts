import {
  createGitHubAdapter,
  createGitHubGraphql,
  createGitHubOctokit,
} from '@release-drafter/github-adapter'
import nock from 'nock'
import { describe, expect, it, vi } from 'vite-plus/test'
import {
  commentOnResolvedIssues,
  DEFAULT_COMMENT_TEMPLATE,
  formatReleaseComment,
  formatReleaseCommentMarker,
  parseIssueNumbers,
  parsePullRequestNumbers,
  type CommentResolvedIssuesOptions,
  type ReleaseCommentClient,
  type ReleaseCommentLogger,
} from './comment-release.ts'

const owner = 'release-drafter'
const repo = 'release-drafter'
const repository = `${owner}/${repo}`
const tagName = 'v8.0.0'
const releaseUrl = `https://github.com/${repository}/releases/tag/${tagName}`

const closingIssue = (
  number: number,
  overrides: {
    state?: string
    stateReason?: string | null
    nameWithOwner?: string | null
  } = {},
) => ({
  number,
  state: overrides.state ?? 'CLOSED',
  ...(overrides.stateReason !== undefined
    ? { stateReason: overrides.stateReason }
    : { stateReason: 'COMPLETED' }),
  repository:
    overrides.nameWithOwner === null
      ? null
      : { nameWithOwner: overrides.nameWithOwner ?? repository },
})

type FixturePullRequestPage = {
  hasNextPage?: boolean
  endCursor?: string | null
  nodes?: Array<unknown> | null
  repositoryNull?: boolean
  pullRequestNull?: boolean
  connectionNull?: boolean
  error?: unknown
}

type FixtureComment = {
  body?: string | null
  user?: { type?: string | null; login?: string } | null
  author_association?: string
}

type FixtureIssueDetails = {
  state?: string
  state_reason?: string | null
  pull_request?: Record<string, unknown> | null
  error?: unknown
}

const botComment = (body: string): FixtureComment => ({
  body,
  user: { type: 'Bot', login: 'github-actions[bot]' },
  author_association: 'NONE',
})

const createFixture = (config?: {
  graphqlPages?: Record<number, FixturePullRequestPage[]>
  commentPages?: Record<number, Array<Array<FixtureComment>>>
  issueDetails?: Record<number, FixtureIssueDetails>
}) => {
  const graphqlPageIndex = new Map<number, number>()
  const graphql = vi.fn<
    (query: string, variables: Record<string, unknown>) => Promise<unknown>
  >(async (_query, variables) => {
    const prNumber = Number(variables.number)
    const pages = config?.graphqlPages?.[prNumber] ?? [
      { hasNextPage: false, endCursor: null, nodes: [] },
    ]
    const index = graphqlPageIndex.get(prNumber) ?? 0
    graphqlPageIndex.set(prNumber, index + 1)
    const page = pages.at(index) ?? pages.at(-1)
    if (!page) {
      return {
        repository: {
          pullRequest: {
            closingIssuesReferences: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [],
            },
          },
        },
      }
    }
    if (page.error) throw page.error
    if (page.repositoryNull) {
      return { repository: null }
    }
    if (page.pullRequestNull) {
      return { repository: { pullRequest: null } }
    }
    if (page.connectionNull) {
      return {
        repository: {
          pullRequest: {
            closingIssuesReferences: null,
          },
        },
      }
    }
    return {
      repository: {
        pullRequest: {
          closingIssuesReferences: {
            pageInfo: {
              hasNextPage: page.hasNextPage ?? false,
              endCursor: page.endCursor ?? null,
            },
            nodes: page.nodes ?? [],
          },
        },
      },
    }
  })

  const iterateComments = vi.fn<
    (
      route: string,
      params: Record<string, unknown>,
    ) => AsyncIterable<{ data: Array<FixtureComment> }>
  >((route, params) => {
    if (route !== 'GET /repos/{owner}/{repo}/issues/{issue_number}/comments') {
      throw new Error(`Unexpected paginate route: ${route}`)
    }
    const issueNumber = Number(params.issue_number)
    const pages = config?.commentPages?.[issueNumber] ?? [[]]
    return (async function* () {
      for (const data of pages) yield { data }
    })()
  })

  const createComment = vi
    .fn<(params: Record<string, unknown>) => Promise<unknown>>()
    .mockResolvedValue({ data: { id: 1 } })

  const request = vi.fn<
    (route: string, params: Record<string, unknown>) => Promise<unknown>
  >(async (route, params) => {
    if (route === 'POST /repos/{owner}/{repo}/issues/{issue_number}/comments') {
      return createComment(params)
    }
    if (route === 'GET /repos/{owner}/{repo}/issues/{issue_number}') {
      const issueNumber = Number(params.issue_number)
      const details = config?.issueDetails?.[issueNumber]
      if (details?.error) throw details.error
      return {
        data: {
          number: issueNumber,
          state: details?.state ?? 'closed',
          state_reason:
            details?.state_reason !== undefined
              ? details.state_reason
              : 'completed',
          ...(details?.pull_request !== undefined
            ? { pull_request: details.pull_request }
            : {}),
        },
      }
    }
    throw new Error(`Unexpected route: ${route}`)
  })

  const logger: Required<ReleaseCommentLogger> = {
    info: vi.fn<(message: string) => void>(),
    warning: vi.fn<(message: string) => void>(),
  }

  const client = {
    octokit: {
      request,
      paginate: { iterator: iterateComments },
    },
    graphql,
  } as unknown as ReleaseCommentClient

  return {
    client,
    graphql,
    iterateComments,
    createComment,
    logger,
    run: (overrides: Partial<CommentResolvedIssuesOptions> = {}) =>
      commentOnResolvedIssues(client, {
        owner,
        repo,
        tagName,
        releaseUrl,
        pullRequests: [100],
        logger,
        ...overrides,
      }),
  }
}

describe('parsePullRequestNumbers and parseIssueNumbers', () => {
  it('parses, deduplicates, and sorts valid pull request and issue numbers', () => {
    expect(parsePullRequestNumbers('[]')).toEqual([])
    expect(parsePullRequestNumbers('[42, 7, 42, 100]')).toEqual([7, 42, 100])
    expect(parseIssueNumbers('[]')).toEqual([])
    expect(parseIssueNumbers('[30, 5, 30]')).toEqual([5, 30])
    expect(() => parseIssueNumbers('[0]')).toThrow('Invalid issue number: 0')
  })

  it.each([
    ['', 'Invalid pull_requests JSON payload'],
    ['   ', 'Invalid pull_requests JSON payload'],
    ['{invalid', 'Invalid pull_requests JSON payload'],
    ['{"pr": 1}', 'Expected pull_requests to be a JSON array'],
    ['[0]', 'Invalid pull request number: 0'],
    ['[-5]', 'Invalid pull request number: -5'],
    ['[1.5]', 'Invalid pull request number: 1.5'],
    ['["12"]', 'Invalid pull request number: 12'],
  ])('rejects malformed pull_requests input %j', (input, message) => {
    expect(() => parsePullRequestNumbers(input)).toThrow(message)
  })
})

describe('release comment formatting', () => {
  it('builds a deterministic marker and concise default body', () => {
    expect(DEFAULT_COMMENT_TEMPLATE).toBe(
      'This issue has been resolved in $RELEASE_LINK.',
    )
    expect(formatReleaseCommentMarker(tagName)).toBe(
      '<!-- release-drafter-release-comment: v8.0.0 -->',
    )
    expect(formatReleaseComment({ tagName, releaseUrl })).toBe(
      `<!-- release-drafter-release-comment: v8.0.0 -->\nThis issue has been resolved in [v8.0.0](${releaseUrl}).`,
    )
  })

  it('falls back to valid CommonMark code spans when releaseUrl is omitted and supports custom templates', () => {
    expect(formatReleaseComment({ tagName: 'v8.0.0`rc' })).toBe(
      '<!-- release-drafter-release-comment: v8.0.0`rc -->\nThis issue has been resolved in ``v8.0.0`rc``.',
    )
    expect(formatReleaseComment({ tagName: '`v8.0.0`' })).toBe(
      '<!-- release-drafter-release-comment: `v8.0.0` -->\nThis issue has been resolved in `` `v8.0.0` ``.',
    )
    expect(formatReleaseComment({ tagName: 'v8``rc' })).toBe(
      '<!-- release-drafter-release-comment: v8``rc -->\nThis issue has been resolved in ```v8``rc```.',
    )
    expect(
      formatReleaseComment({
        tagName: '$RELEASE_URL',
        releaseUrl,
        template:
          ':tada: Resolved in $TAG_NAME ($RELEASE_URL) -> $RELEASE_LINK :package::rocket:',
      }),
    ).toBe(
      `<!-- release-drafter-release-comment: $RELEASE_URL -->\n:tada: Resolved in $RELEASE_URL (${releaseUrl}) -> [$RELEASE_URL](${releaseUrl}) :package::rocket:`,
    )
  })

  it('escapes Markdown/HTML characters in link labels and parentheses/backslashes in URLs', () => {
    expect(
      formatReleaseComment({
        tagName: 'v8.0.0[rc]<br>',
        releaseUrl:
          'https://github.com/release-drafter/release-drafter/releases/tag/v8.0.0(rc)?x=\\',
      }),
    ).toBe(
      '<!-- release-drafter-release-comment: v8.0.0[rc]<br> -->\nThis issue has been resolved in [v8.0.0\\[rc\\]&lt;br&gt;](https://github.com/release-drafter/release-drafter/releases/tag/v8.0.0%28rc%29?x=%5C).',
    )
  })

  it.each([
    ['', 'Release tag must not be empty'],
    ['   ', 'Release tag must not be empty'],
    ['v1.0.0\nv2.0.0', 'Invalid release tag'],
    ['v1.0.0 --> bad', 'Invalid release tag'],
    ['v1.0.0 --!> bad', 'Invalid release tag'],
  ])('rejects invalid tag names: %j', (invalidTag, message) => {
    expect(() => formatReleaseCommentMarker(invalidTag)).toThrow(message)
  })

  it.each([
    ['not-a-url', 'Invalid release URL'],
    ['javascript:alert(1)', 'Unsupported release URL protocol'],
    ['file:///tmp/release', 'Unsupported release URL protocol'],
  ])('rejects invalid release URLs: %j', (invalidUrl, message) => {
    expect(() =>
      formatReleaseComment({ tagName, releaseUrl: invalidUrl }),
    ).toThrow(message)
  })
})

describe('commentOnResolvedIssues', () => {
  it('returns immediately without API calls when no inputs have targets', async () => {
    const { graphql, iterateComments, createComment, run } = createFixture()
    await expect(run({ pullRequests: [] })).resolves.toEqual({
      resolvedIssues: [],
      commentedIssues: [],
      skippedIssues: [],
      failedQueries: [],
      failedComments: [],
    })
    await expect(run({ pullRequests: [100], issues: [] })).resolves.toEqual({
      resolvedIssues: [],
      commentedIssues: [],
      skippedIssues: [],
      failedQueries: [],
      failedComments: [],
    })
    expect(graphql).not.toHaveBeenCalled()
    expect(iterateComments).not.toHaveBeenCalled()
    expect(createComment).not.toHaveBeenCalled()
  })

  it('rejects empty repository metadata or invalid numbers', async () => {
    const { run } = createFixture()
    await expect(run({ owner: '  ' })).rejects.toThrow(
      'Repository owner must not be empty',
    )
    await expect(run({ repo: '' })).rejects.toThrow(
      'Repository name must not be empty',
    )
    await expect(run({ pullRequests: [0] })).rejects.toThrow(
      'Invalid pull request number: 0',
    )
    await expect(run({ issues: [-1] })).rejects.toThrow(
      'Invalid issue number: -1',
    )
  })

  it('deduplicates resolved same-repo closed issues across PRs and comments only on issues in ascending order', async () => {
    const { createComment, run } = createFixture({
      graphqlPages: {
        101: [
          {
            nodes: [
              closingIssue(25),
              closingIssue(10, {
                nameWithOwner: 'Release-Drafter/Release-Drafter',
                stateReason: null,
              }),
              closingIssue(99, { state: 'OPEN' }),
              closingIssue(95, { stateReason: 'NOT_PLANNED' }),
              closingIssue(96, { stateReason: 'DUPLICATE' }),
              closingIssue(77, { nameWithOwner: 'other-org/other-repo' }),
              closingIssue(88, { nameWithOwner: null }),
              {
                number: 'bad',
                state: 'CLOSED',
                repository: { nameWithOwner: repository },
              },
            ],
          },
        ],
        102: [
          {
            nodes: [closingIssue(25), closingIssue(3)],
          },
        ],
      },
    })

    const result = await run({ pullRequests: [102, 101, 101] })
    expect(result).toEqual({
      resolvedIssues: [3, 10, 25],
      commentedIssues: [3, 10, 25],
      skippedIssues: [],
      failedQueries: [],
      failedComments: [],
    })
    expect(
      createComment.mock.calls.map(([params]) => [
        params.issue_number,
        params.body,
      ]),
    ).toEqual([
      [3, formatReleaseComment({ tagName, releaseUrl })],
      [10, formatReleaseComment({ tagName, releaseUrl })],
      [25, formatReleaseComment({ tagName, releaseUrl })],
    ])
  })

  it('validates explicit issues via REST without GraphQL, excluding open issues, PRs, and missing issues', async () => {
    const { graphql, logger, run } = createFixture({
      issueDetails: {
        10: { state: 'closed', state_reason: 'completed' },
        11: { state: 'open' },
        12: { state: 'closed', state_reason: 'not_planned' },
        16: { state: 'closed', state_reason: 'duplicate' },
        13: {
          state: 'closed',
          pull_request: { url: 'https://api.github.com/pulls/13' },
        },
        14: { error: Object.assign(new Error('Not Found'), { status: 404 }) },
        15: {
          error: Object.assign(new Error('Internal Server Error'), {
            status: 500,
          }),
        },
        30: { state: 'closed', state_reason: null },
      },
    })

    const result = await run({
      pullRequests: [100],
      issues: [30, 10, 11, 12, 13, 14, 15, 16, 30],
    })
    expect(graphql).not.toHaveBeenCalled()
    expect(result).toEqual({
      resolvedIssues: [10, 30],
      commentedIssues: [10, 30],
      skippedIssues: [],
      failedQueries: [],
      failedComments: [{ number: 15, message: 'Internal Server Error' }],
    })
    expect(logger.info).toHaveBeenCalledWith('Skipping open issue #11.')
    expect(logger.info).toHaveBeenCalledWith(
      'Skipping issue #12 closed as not_planned.',
    )
    expect(logger.info).toHaveBeenCalledWith(
      'Skipping issue #16 closed as duplicate.',
    )
    expect(logger.warning).toHaveBeenCalledWith(
      'Target #13 is a pull request, not an issue; skipping.',
    )
    expect(logger.warning).toHaveBeenCalledWith(
      'Issue #14 was not found; skipping.',
    )
  })

  it('supports dry-run mode by checking existing comments without posting new ones', async () => {
    const { createComment, logger, run } = createFixture({
      graphqlPages: {
        100: [{ nodes: [closingIssue(10), closingIssue(11)] }],
      },
      commentPages: {
        11: [[botComment(formatReleaseComment({ tagName, releaseUrl }))]],
      },
    })

    const result = await run({ pullRequests: [100], dryRun: true })
    expect(result).toEqual({
      resolvedIssues: [10, 11],
      commentedIssues: [],
      skippedIssues: [11],
      failedQueries: [],
      failedComments: [],
    })
    expect(createComment).not.toHaveBeenCalled()
    expect(logger.info).toHaveBeenCalledWith(
      `[dry-run] Would comment on issue #10 for ${tagName}.`,
    )
  })

  it('paginates closingIssuesReferences across multiple GraphQL pages', async () => {
    const { graphql, run } = createFixture({
      graphqlPages: {
        100: [
          {
            hasNextPage: true,
            endCursor: 'cursor-1',
            nodes: [closingIssue(12)],
          },
          {
            hasNextPage: false,
            endCursor: null,
            nodes: [closingIssue(4)],
          },
        ],
      },
    })

    const result = await run({ pullRequests: [100] })
    expect(result.commentedIssues).toEqual([4, 12])
    expect(graphql).toHaveBeenCalledTimes(2)
    expect(graphql).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.objectContaining({
        number: 100,
        cursor: 'cursor-1',
      }),
    )
  })

  it('recovers partial GraphQL responses for both direct and nested inaccessible issue errors, while rejecting errors on populated nodes', async () => {
    const directPartialError = {
      data: {
        repository: {
          pullRequest: {
            closingIssuesReferences: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [null, closingIssue(55)],
            },
          },
        },
      },
      errors: [
        {
          type: 'FORBIDDEN',
          path: [
            'repository',
            'pullRequest',
            'closingIssuesReferences',
            'nodes',
            0,
          ],
          message: 'Resource not accessible',
        },
      ],
    }
    const nestedPartialError = {
      data: {
        repository: {
          pullRequest: {
            closingIssuesReferences: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [null, closingIssue(56)],
            },
          },
        },
      },
      errors: [
        {
          type: 'FORBIDDEN',
          path: [
            'repository',
            'pullRequest',
            'closingIssuesReferences',
            'nodes',
            0,
            'repository',
          ],
          message: 'Resource not accessible',
        },
      ],
    }
    const populatedNodeError = {
      data: {
        repository: {
          pullRequest: {
            closingIssuesReferences: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [closingIssue(57)],
            },
          },
        },
      },
      errors: [
        {
          type: 'FORBIDDEN',
          path: [
            'repository',
            'pullRequest',
            'closingIssuesReferences',
            'nodes',
            0,
            'repository',
          ],
          message: 'Unexpected nested error on populated node',
        },
      ],
    }
    const { logger, run } = createFixture({
      graphqlPages: {
        100: [{ error: directPartialError }],
        101: [{ error: nestedPartialError }],
        102: [{ error: populatedNodeError }],
      },
    })

    const result = await run({ pullRequests: [100, 101, 102] })
    expect(result.commentedIssues).toEqual([55, 56])
    expect(result.failedQueries).toHaveLength(1)
    expect(result.failedQueries[0]?.number).toBe(102)
    expect(logger.warning).toHaveBeenCalledWith(
      'Skipped 1 inaccessible linked issue for pull request #100.',
    )
    expect(logger.warning).toHaveBeenCalledWith(
      'Skipped 1 inaccessible linked issue for pull request #101.',
    )
  })

  it('skips missing pull requests including GitHub NOT_FOUND GraphQL responses, while failing when repository is null', async () => {
    const missingPrGraphqlError = {
      data: { repository: { pullRequest: null } },
      errors: [
        {
          type: 'NOT_FOUND',
          path: ['repository', 'pullRequest'],
          message: 'Could not resolve to a PullRequest with the number of 101.',
        },
      ],
    }
    const { logger, run } = createFixture({
      graphqlPages: {
        100: [{ pullRequestNull: true }],
        101: [{ error: missingPrGraphqlError }],
        102: [{ repositoryNull: true }],
      },
    })

    const result = await run({ pullRequests: [100, 101, 102] })
    expect(result).toEqual({
      resolvedIssues: [],
      commentedIssues: [],
      skippedIssues: [],
      failedQueries: [
        {
          number: 102,
          message: 'Query returned no repository for pull request #102',
        },
      ],
      failedComments: [],
    })
    expect(logger.warning).toHaveBeenCalledWith(
      'Pull request #100 was not found; skipping.',
    )
    expect(logger.warning).toHaveBeenCalledWith(
      'Pull request #101 was not found; skipping.',
    )
  })

  it('records unrecoverable PR query failures and still processes remaining PRs', async () => {
    const nonRecoverablePartial = {
      data: { repository: null },
      errors: [{ type: 'INTERNAL', path: ['repository'] }],
    }
    const { logger, run } = createFixture({
      graphqlPages: {
        100: [{ error: new Error('GraphQL rate limit') }],
        101: [{ connectionNull: true }],
        102: [{ hasNextPage: true, endCursor: null, nodes: [] }],
        103: [{ error: nonRecoverablePartial }],
        104: [{ nodes: [closingIssue(8)] }],
      },
    })

    const result = await run({ pullRequests: [100, 101, 102, 103, 104] })
    expect(result.resolvedIssues).toEqual([8])
    expect(result.commentedIssues).toEqual([8])
    expect(result.failedQueries).toHaveLength(4)
    expect(result.failedQueries[0]).toEqual({
      number: 100,
      message: 'GraphQL rate limit',
    })
    expect(result.failedQueries[1]).toEqual({
      number: 101,
      message:
        'Query returned no closing issues connection for pull request #101',
    })
    expect(result.failedQueries[2]).toEqual({
      number: 102,
      message: 'Query returned no advancing end cursor for pull request #102',
    })
    expect(logger.warning).toHaveBeenCalledTimes(4)
  })

  it('skips already-commented issues from trusted authors without prefix collisions or untrusted spoofing', async () => {
    const issueComment = formatReleaseComment({ tagName, releaseUrl })
    const { createComment, run } = createFixture({
      graphqlPages: {
        100: [
          {
            nodes: [
              closingIssue(10),
              closingIssue(15),
              closingIssue(20),
              closingIssue(30),
              closingIssue(40),
            ],
          },
        ],
      },
      commentPages: {
        10: [
          [
            {
              body: 'Thanks for reporting!',
              user: { type: 'User' },
              author_association: 'NONE',
            },
          ],
          [botComment(issueComment)],
        ],
        // Maintainer PAT comment (OWNER) starting with marker SHOULD suppress duplicate.
        15: [
          [
            {
              body: issueComment,
              user: { type: 'User', login: 'maintainer' },
              author_association: 'OWNER',
            },
          ],
        ],
        // Prefix tag v8.0.0-rc.1 must NOT collide with v8.0.0.
        20: [
          [
            botComment(
              formatReleaseComment({
                tagName: 'v8.0.0-rc.1',
                releaseUrl: `${releaseUrl}-rc.1`,
              }),
            ),
          ],
        ],
        // Untrusted contributor posting the exact marker must NOT suppress notification.
        30: [
          [
            {
              body: issueComment,
              user: { type: 'User', login: 'external-user' },
              author_association: 'CONTRIBUTOR',
            },
          ],
        ],
        // Quoted marker mid-comment even from a bot must NOT suppress notification.
        40: [[botComment(`> ${issueComment}`)]],
      },
    })

    const result = await run({ pullRequests: [100] })
    expect(result).toEqual({
      resolvedIssues: [10, 15, 20, 30, 40],
      commentedIssues: [20, 30, 40],
      skippedIssues: [10, 15],
      failedQueries: [],
      failedComments: [],
    })
    expect(
      createComment.mock.calls.map(([params]) => params.issue_number),
    ).toEqual([20, 30, 40])
  })

  it('isolates per-issue comment failures so remaining issues still receive comments', async () => {
    const { createComment, logger, run } = createFixture({
      graphqlPages: {
        100: [{ nodes: [closingIssue(1), closingIssue(2)] }],
      },
    })
    createComment
      .mockRejectedValueOnce(new Error('502 Bad Gateway'))
      .mockResolvedValueOnce({ data: { id: 2 } })

    const result = await run({ pullRequests: [100] })
    expect(result).toEqual({
      resolvedIssues: [1, 2],
      commentedIssues: [2],
      skippedIssues: [],
      failedQueries: [],
      failedComments: [{ number: 1, message: '502 Bad Gateway' }],
    })
    expect(logger.warning).toHaveBeenCalledWith(
      'Failed to comment on issue #1: 502 Bad Gateway',
    )
  })
})

describe('GitHub release commenting HTTP contract', () => {
  it('queries GraphQL closingIssuesReferences, checks comments, and posts through the real Octokit client', async () => {
    const expectedIssueBody = formatReleaseComment({ tagName, releaseUrl })
    const scope = nock('https://api.github.com')
      .post('/graphql', (payload: { variables?: Record<string, unknown> }) => {
        return (
          payload.variables?.owner === owner &&
          payload.variables.repo === repo &&
          payload.variables.number === 2031
        )
      })
      .reply(200, {
        data: {
          repository: {
            pullRequest: {
              closingIssuesReferences: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  closingIssue(810),
                  closingIssue(811),
                  closingIssue(999, { nameWithOwner: 'other/repo' }),
                ],
              },
            },
          },
        },
      })
      .get(`/repos/${repository}/issues/810/comments`)
      .query({ per_page: 100 })
      .reply(200, [])
      .post(`/repos/${repository}/issues/810/comments`, {
        body: expectedIssueBody,
      })
      .reply(201, { id: 101 })
      .get(`/repos/${repository}/issues/811/comments`)
      .query({ per_page: 100 })
      .reply(200, [botComment(expectedIssueBody)])

    const octokit = createGitHubAdapter({
      token: 'test',
      fetch: globalThis.fetch,
      requestRetries: 0,
    }).octokit
    const graphql = createGitHubGraphql(
      octokit,
      'https://api.github.com/graphql',
    )

    const result = await commentOnResolvedIssues(
      { octokit, graphql },
      {
        owner,
        repo,
        tagName,
        releaseUrl,
        pullRequests: [2031],
      },
    )

    expect(result).toEqual({
      resolvedIssues: [810, 811],
      commentedIssues: [810],
      skippedIssues: [811],
      failedQueries: [],
      failedComments: [],
    })
    expect(scope.isDone()).toBe(true)
  })

  it('never blindly retries POST comment creation on 504 with default retry plugin enabled', async () => {
    const expectedIssueBody = formatReleaseComment({ tagName, releaseUrl })
    let postAttemptsCommitted = 0
    let postAttemptsUncommitted = 0

    const scope = nock('https://api.github.com')
      .post('/graphql')
      .reply(200, {
        data: {
          repository: {
            pullRequest: {
              closingIssuesReferences: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [closingIssue(810), closingIssue(812)],
              },
            },
          },
        },
      })
      // Issue 810: POST commits server-side but returns 504 -> recheck confirms commit, no second POST.
      .get(`/repos/${repository}/issues/810/comments`)
      .query({ per_page: 100 })
      .reply(200, [])
      .post(`/repos/${repository}/issues/810/comments`, {
        body: expectedIssueBody,
      })
      .reply(() => {
        postAttemptsCommitted += 1
        return [504, { message: 'Gateway Timeout' }]
      })
      .get(`/repos/${repository}/issues/810/comments`)
      .query({ per_page: 100 })
      .reply(200, [botComment(expectedIssueBody)])
      // Issue 812: POST returns 504 without committing -> recheck sees empty, reports failure, no second POST.
      .get(`/repos/${repository}/issues/812/comments`)
      .query({ per_page: 100 })
      .reply(200, [])
      .post(`/repos/${repository}/issues/812/comments`, {
        body: expectedIssueBody,
      })
      .reply(() => {
        postAttemptsUncommitted += 1
        return [504, { message: 'Gateway Timeout' }]
      })
      .get(`/repos/${repository}/issues/812/comments`)
      .query({ per_page: 100 })
      .reply(200, [])

    const octokit = createGitHubOctokit({
      token: 'test',
      fetch: globalThis.fetch,
      requestRetries: 2,
    })
    const graphql = createGitHubGraphql(
      octokit,
      'https://api.github.com/graphql',
    )

    const result = await commentOnResolvedIssues(
      { octokit, graphql },
      {
        owner,
        repo,
        tagName,
        releaseUrl,
        pullRequests: [2031],
      },
    )

    expect(postAttemptsCommitted).toBe(1)
    expect(postAttemptsUncommitted).toBe(1)
    expect(result.commentedIssues).toEqual([810])
    expect(result.failedComments).toEqual([
      {
        number: 812,
        message: 'Gateway Timeout',
      },
    ])
    expect(scope.isDone()).toBe(true)
  })
})
