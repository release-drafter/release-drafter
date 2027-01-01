import { describe, expect, it } from 'vite-plus/test'
import type {
  GraphCommit,
  GraphLinkedIssue,
  GraphPullRequest,
} from '#/types/github.ts'
import {
  normalizeCommit,
  normalizeIssue,
  normalizePullRequest,
  normalizeRelease,
} from './normalize.ts'

describe('incomplete GitHub GraphQL responses', () => {
  it.each([undefined, null, {}, { nodes: null }])(
    'normalizes absent label connections without inventing labels: %j',
    (labels) => {
      const result = normalizePullRequest({
        number: 1,
        title: 'Change',
        author: null,
        baseRepository: null,
        ...(labels !== undefined ? { labels } : {}),
      })
      expect(result).toMatchObject({
        number: 1,
        title: 'Change',
        author: null,
        baseRepository: null,
        labels: [],
      })
    },
  )

  it('discards null or unnamed labels while preserving named labels', () => {
    const input: GraphPullRequest = {
      number: 1,
      title: 'Change',
      labels: {
        nodes: [null, {}, { name: '' }, { name: null }, { name: 'feature' }],
      },
    }
    expect(normalizePullRequest(input).labels).toEqual(['feature'])
    expect(input.labels?.nodes).toHaveLength(5)
  })

  it.each([undefined, null])(
    'preserves unavailable author and association connections: %s',
    (connection) => {
      const result = normalizeCommit({
        oid: 'sha',
        ...(connection !== undefined
          ? {
              author: connection,
              authors: connection,
              associatedPullRequests: connection,
            }
          : {}),
      })
      expect(result.oid).toBe('sha')
      expect(result.author).toBe(connection)
      expect(result.authors).toBe(connection)
      expect(result.associatedPullRequests).toBe(connection)
    },
  )

  it.each([{}, { nodes: null }])(
    'normalizes present connections with absent nodes to empty lists: %j',
    (connection) => {
      const result = normalizeCommit({
        oid: 'sha',
        authors: connection,
        associatedPullRequests: connection,
      })
      expect(result.authors).toEqual([])
      expect(result.associatedPullRequests).toEqual([])
    },
  )

  it('preserves commit attribution when an author or associated repository is unavailable', () => {
    const input: GraphCommit = {
      oid: 'sha',
      author: { name: 'Person', user: null },
      authors: {
        nodes: [
          null,
          { name: 'Coauthor', user: null },
          { user: { login: 'known' } },
        ],
      },
      associatedPullRequests: {
        nodes: [null, { number: 1, title: 'Change', baseRepository: null }],
      },
    }
    const result = normalizeCommit(input)
    expect(result.author).toEqual({
      name: 'Person',
      login: undefined,
      type: undefined,
    })
    expect(result.authors).toEqual([
      null,
      { name: 'Coauthor', login: undefined, type: undefined },
      { name: undefined, login: 'known', type: undefined },
    ])
    expect(result.associatedPullRequests).toEqual([
      null,
      { number: 1, baseRepository: null },
    ])
    expect(input.associatedPullRequests?.nodes?.[1]?.title).toBe('Change')
  })

  it.each([
    [{ totalCount: 0 }, 0],
    [{ totalCount: 1 }, 1],
    [{ totalCount: 2 }, 2],
    [{ totalCount: null }, undefined],
    [{}, undefined],
    [null, undefined],
    [undefined, undefined],
  ])('normalizes commit parentCount from parents %j', (parents, expected) => {
    const result = normalizeCommit({
      oid: 'sha',
      ...(parents !== undefined ? { parents } : {}),
    })
    expect(result.parentCount).toBe(expected)
    expect('parentCount' in result).toBe(expected !== undefined)
  })

  it('normalizes release body values including strings, empty strings, null, and omitted', () => {
    expect(
      normalizeRelease({
        id: 1,
        tag_name: 'v1.0.0',
        body: 'Manual intro\n\n<!-- release-drafter:start -->\n* PR #1\n<!-- release-drafter:end -->',
      }),
    ).toMatchObject({
      id: 1,
      tagName: 'v1.0.0',
      body: 'Manual intro\n\n<!-- release-drafter:start -->\n* PR #1\n<!-- release-drafter:end -->',
    })
    expect(normalizeRelease({ id: 2, tag_name: 'v1.0.1', body: '' }).body).toBe(
      '',
    )
    expect(
      normalizeRelease({ id: 3, tag_name: 'v1.0.2', body: null }).body,
    ).toBeNull()
    expect(
      Object.hasOwn(normalizeRelease({ id: 4, tag_name: 'v1.0.3' }), 'body'),
    ).toBe(false)
  })

  it('normalizes complete and partial linked issue nodes and rejects malformed ones', () => {
    expect(normalizeIssue({})).toBeUndefined()
    expect(normalizeIssue({ number: 0, title: 'Invalid' })).toBeUndefined()
    expect(normalizeIssue({ number: 5, title: '' })).toBeUndefined()

    const full: GraphLinkedIssue = {
      number: 12,
      title: 'Cross-repo issue',
      body: 'Details',
      url: 'https://github.com/other/repo/issues/12',
      createdAt: '2026-01-01T00:00:00Z',
      closedAt: '2026-01-02T00:00:00Z',
      repository: { nameWithOwner: 'other/repo' },
      author: {
        __typename: 'User',
        login: 'alice',
        url: 'https://github.com/alice',
      },
      labels: { nodes: [null, { name: '' }, { name: 'bug' }] },
    }
    expect(normalizeIssue(full)).toEqual({
      number: 12,
      title: 'Cross-repo issue',
      body: 'Details',
      url: 'https://github.com/other/repo/issues/12',
      createdAt: '2026-01-01T00:00:00Z',
      closedAt: '2026-01-02T00:00:00Z',
      repository: 'other/repo',
      author: {
        login: 'alice',
        url: 'https://github.com/alice',
        type: 'User',
      },
      labels: ['bug'],
    })

    expect(
      normalizeIssue({
        number: 13,
        title: 'Minimal issue',
        author: null,
        repository: null,
        labels: null,
      }),
    ).toEqual({
      number: 13,
      title: 'Minimal issue',
      repository: null,
      author: null,
      labels: [],
    })
  })
})
