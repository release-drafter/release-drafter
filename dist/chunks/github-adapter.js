import { E as stripBranchRefPrefix, O as trimTrailingSlashes, Q as formatErrorMessage, a as validatePullRequestMetadata, c as computeRetryDelayMs, d as parseRateLimitDelayMs, f as parseRetryAfterMs, g as decodeBase64Content, h as getNextLinkUrl, i as extractLabelNames, l as isAbortError, m as getHeaderValue, n as collectClosedIssuesInWindow, o as mapConcurrent, p as waitWithAbort, r as createEmptyChangeSet, s as ForgeHttpError, t as uploadSinglePhaseReleaseAssets, u as normalizeRetries, v as sanitizeReleaseAssetName, y as noopLogger } from "./core.js";
import { setTimeout } from "node:timers/promises";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { n as Octokit, t as paginateRest } from "./vendor.js";
// packages/github-adapter/src/types/github.graphql.generated.ts
var TypedDocumentString = class extends String {
	__apiType;
	value;
	__meta__;
	constructor(value, __meta__) {
		super(value), this.value = value, this.__meta__ = __meta__;
	}
	toString() {
		return this.value;
	}
}, FindClosedIssuesDocument = new TypedDocumentString("\n    query findClosedIssues($name: String!, $owner: String!, $cursor: String, $limit: Int!, $since: DateTime, $withIssueBody: Boolean!, $withIssueURL: Boolean!) {\n  repository(name: $name, owner: $owner) {\n    issues(\n      states: [CLOSED]\n      filterBy: { since: $since }\n      orderBy: { field: UPDATED_AT, direction: DESC }\n      first: $limit\n      after: $cursor\n    ) {\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      nodes {\n        number\n        title\n        body @include(if: $withIssueBody)\n        url @include(if: $withIssueURL)\n        createdAt\n        closedAt\n        stateReason\n        author {\n          __typename\n          login\n          url\n        }\n        labels(first: 100) {\n          nodes {\n            name\n          }\n        }\n      }\n    }\n  }\n}\n    "), FindPullRequestChangedFilesDocument = new TypedDocumentString("\n    query findPullRequestChangedFiles($name: String!, $owner: String!, $number: Int!, $cursor: String) {\n  repository(name: $name, owner: $owner) {\n    pullRequest(number: $number) {\n      files(first: 100, after: $cursor) {\n        pageInfo {\n          hasNextPage\n          endCursor\n        }\n        nodes {\n          path\n        }\n      }\n    }\n  }\n}\n    "), FindPullRequestLinkedIssuesDocument = new TypedDocumentString("\n    query findPullRequestLinkedIssues($name: String!, $owner: String!, $number: Int!, $cursor: String, $withIssueBody: Boolean!) {\n  repository(name: $name, owner: $owner) {\n    pullRequest(number: $number) {\n      closingIssuesReferences(first: 100, after: $cursor) {\n        pageInfo {\n          hasNextPage\n          endCursor\n        }\n        nodes {\n          number\n          title\n          url\n          body @include(if: $withIssueBody)\n          createdAt\n          closedAt\n          repository {\n            nameWithOwner\n          }\n          author {\n            __typename\n            login\n            url\n          }\n          labels(first: 100) {\n            nodes {\n              name\n            }\n          }\n        }\n      }\n    }\n  }\n}\n    "), FindPullRequestStackDocument = new TypedDocumentString("\n    query findPullRequestStack($owner: String!, $name: String!, $number: Int!, $cursor: String, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {\n  repository(owner: $owner, name: $name) {\n    pullRequest(number: $number) {\n      stack {\n        id\n        entries(first: 100, after: $cursor) {\n          pageInfo {\n            hasNextPage\n            endCursor\n          }\n          nodes {\n            position\n            pullRequest {\n              ...AdapterPullRequestFields\n              mergeCommit {\n                oid\n              }\n            }\n          }\n        }\n      }\n    }\n  }\n}\n    fragment AdapterPullRequestFields on PullRequest {\n  title\n  number\n  url @include(if: $withPullRequestURL)\n  body @include(if: $withPullRequestBody)\n  author {\n    __typename\n    login\n    url\n  }\n  baseRepository {\n    nameWithOwner\n  }\n  isCrossRepository\n  mergedAt\n  labels(first: 100) {\n    nodes {\n      name\n    }\n  }\n  merged\n  baseRefName @include(if: $withBaseRefName)\n  headRefName @include(if: $withHeadRefName)\n}"), FindRecentMergedPullRequestsDocument = new TypedDocumentString("\n    query findRecentMergedPullRequests($name: String!, $owner: String!, $baseRefName: String, $limit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {\n  repository(name: $name, owner: $owner) {\n    pullRequests(\n      states: [MERGED]\n      baseRefName: $baseRefName\n      orderBy: { field: UPDATED_AT, direction: DESC }\n      first: $limit\n    ) {\n      nodes {\n        ...AdapterPullRequestFields\n        mergeCommit {\n          oid\n        }\n      }\n    }\n  }\n}\n    fragment AdapterPullRequestFields on PullRequest {\n  title\n  number\n  url @include(if: $withPullRequestURL)\n  body @include(if: $withPullRequestBody)\n  author {\n    __typename\n    login\n    url\n  }\n  baseRepository {\n    nameWithOwner\n  }\n  isCrossRepository\n  mergedAt\n  labels(first: 100) {\n    nodes {\n      name\n    }\n  }\n  merged\n  baseRefName @include(if: $withBaseRefName)\n  headRefName @include(if: $withHeadRefName)\n}"), HydrateComparisonCommitsByIdsDocument = new TypedDocumentString("\n    query hydrateComparisonCommitsByIds($ids: [ID!]!, $pullRequestLimit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {\n  nodes(ids: $ids) {\n    __typename\n    ...AdapterCommitFields\n  }\n}\n    fragment AdapterCommitFields on Commit {\n  id\n  oid\n  url\n  authoredDate\n  committedDate\n  message\n  parents {\n    totalCount\n  }\n  author {\n    name\n    email\n    avatarUrl\n    user {\n      __typename\n      login\n      url\n    }\n  }\n  authors(first: 100) {\n    nodes {\n      name\n      email\n      avatarUrl\n      user {\n        __typename\n        login\n        url\n      }\n    }\n  }\n  associatedPullRequests(first: $pullRequestLimit) {\n    totalCount\n    nodes {\n      ...AdapterPullRequestFields\n    }\n  }\n}\nfragment AdapterPullRequestFields on PullRequest {\n  title\n  number\n  url @include(if: $withPullRequestURL)\n  body @include(if: $withPullRequestBody)\n  author {\n    __typename\n    login\n    url\n  }\n  baseRepository {\n    nameWithOwner\n  }\n  isCrossRepository\n  mergedAt\n  labels(first: 100) {\n    nodes {\n      name\n    }\n  }\n  merged\n  baseRefName @include(if: $withBaseRefName)\n  headRefName @include(if: $withHeadRefName)\n}"), HydrateComparisonCommitsDocument = new TypedDocumentString("\n    query hydrateComparisonCommits($name: String!, $owner: String!, $headRef: String!, $cursor: String, $historyLimit: Int!, $pullRequestLimit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {\n  repository(name: $name, owner: $owner) {\n    object(expression: $headRef) {\n      __typename\n      ... on Commit {\n        history(first: $historyLimit, after: $cursor) {\n          pageInfo {\n            hasNextPage\n            endCursor\n          }\n          nodes {\n            ...AdapterCommitFields\n          }\n        }\n      }\n    }\n  }\n}\n    fragment AdapterCommitFields on Commit {\n  id\n  oid\n  url\n  authoredDate\n  committedDate\n  message\n  parents {\n    totalCount\n  }\n  author {\n    name\n    email\n    avatarUrl\n    user {\n      __typename\n      login\n      url\n    }\n  }\n  authors(first: 100) {\n    nodes {\n      name\n      email\n      avatarUrl\n      user {\n        __typename\n        login\n        url\n      }\n    }\n  }\n  associatedPullRequests(first: $pullRequestLimit) {\n    totalCount\n    nodes {\n      ...AdapterPullRequestFields\n    }\n  }\n}\nfragment AdapterPullRequestFields on PullRequest {\n  title\n  number\n  url @include(if: $withPullRequestURL)\n  body @include(if: $withPullRequestBody)\n  author {\n    __typename\n    login\n    url\n  }\n  baseRepository {\n    nameWithOwner\n  }\n  isCrossRepository\n  mergedAt\n  labels(first: 100) {\n    nodes {\n      name\n    }\n  }\n  merged\n  baseRefName @include(if: $withBaseRefName)\n  headRefName @include(if: $withHeadRefName)\n}"), PollCommitAssociationsDocument = new TypedDocumentString("\n    query pollCommitAssociations($ids: [ID!]!, $pullRequestLimit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {\n  nodes(ids: $ids) {\n    ... on Commit {\n      id\n      associatedPullRequests(first: $pullRequestLimit) {\n        totalCount\n        nodes {\n          ...AdapterPullRequestFields\n          mergeCommit {\n            oid\n          }\n        }\n      }\n    }\n  }\n}\n    fragment AdapterPullRequestFields on PullRequest {\n  title\n  number\n  url @include(if: $withPullRequestURL)\n  body @include(if: $withPullRequestBody)\n  author {\n    __typename\n    login\n    url\n  }\n  baseRepository {\n    nameWithOwner\n  }\n  isCrossRepository\n  mergedAt\n  labels(first: 100) {\n    nodes {\n      name\n    }\n  }\n  merged\n  baseRefName @include(if: $withBaseRefName)\n  headRefName @include(if: $withHeadRefName)\n}"), ResolveCommitishDocument = new TypedDocumentString("\n    query resolveCommitish($name: String!, $owner: String!, $expression: String!) {\n  repository(name: $name, owner: $owner) {\n    object(expression: $expression) {\n      __typename\n      oid\n    }\n  }\n}\n    "), ResolvePullRequestCommitishDocument = new TypedDocumentString("\n    query resolvePullRequestCommitish($name: String!, $owner: String!, $number: Int!) {\n  repository(name: $name, owner: $owner) {\n    pullRequest(number: $number) {\n      headRefOid\n      mergeCommit {\n        oid\n      }\n      potentialMergeCommit {\n        oid\n      }\n    }\n  }\n}\n    "), GRAPHQL_NODE_LIMIT_BUDGET = 45e4, pullRequestKey = (pullRequest) => `${pullRequest.baseRepository?.nameWithOwner}#${pullRequest.number}`, clampPullRequestLimit = (pullRequestLimit) => Math.min(Math.max(1, pullRequestLimit), 100), maxCommitBatchSizeByNodeLimit = (pullRequestLimit) => Math.max(1, Math.floor(GRAPHQL_NODE_LIMIT_BUDGET / (101 + pullRequestLimit * 101))), chunkItems = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, index * size + size)), toPullRequestFieldVariables = (fields) => ({
	withPullRequestBody: fields.body,
	withPullRequestURL: fields.url,
	withBaseRefName: fields.baseRefName,
	withHeadRefName: fields.headRefName
}), getGraphqlErrorPayload = (error) => {
	if (typeof error != "object" || !error || !("errors" in error)) return;
	let { errors, data } = error;
	if (Array.isArray(errors) && errors.length !== 0) return {
		errors,
		data
	};
}, recoverPartialGraphqlData = (error, isRecoverableEntry) => {
	let payload = getGraphqlErrorPayload(error);
	if (payload) return payload.errors.every((entry) => typeof entry != "object" || !entry ? !1 : isRecoverableEntry(entry, payload.data)) ? { data: payload.data } : void 0;
}, buildBatchedPullRequestQuery = (params) => {
	let { operationName, repository, numbers, selection, extraParams = [], extraVariables = {} } = params;
	return {
		query: `query ${operationName}(${[
			"$owner: String!",
			"$name: String!",
			...extraParams,
			...numbers.map((_, index) => `$number${index}: Int!`)
		].join(", ")}) {
        repository(owner: $owner, name: $name) {
          ${numbers.map((_, index) => `pr${index}: pullRequest(number: $number${index}) { ${selection} }`).join("\n")}
        }
      }`,
		variables: {
			owner: repository.owner,
			name: repository.name,
			...extraVariables,
			...Object.fromEntries(numbers.map((number, index) => [`number${index}`, number]))
		}
	};
}, normalizeGraphAuthor = (author) => author && {
	login: author.login,
	...author.url === void 0 ? {} : { url: author.url },
	...author.__typename === void 0 ? {} : { type: author.__typename }
}, normalizeGraphCommitAuthor = (author) => author && {
	...author.name === void 0 ? {} : { name: author.name },
	...author.user?.login === void 0 ? {} : { login: author.user.login },
	...author.email === void 0 ? {} : { email: author.email },
	...author.avatarUrl === void 0 ? {} : { avatarUrl: author.avatarUrl },
	...author.user?.url === void 0 ? {} : { url: author.user.url },
	...author.user?.__typename === void 0 ? {} : { type: author.user.__typename }
}, normalizeRelease = (release) => ({
	id: release.id,
	tagName: release.tag_name,
	...release.name === void 0 ? {} : { name: release.name },
	...release.body === void 0 ? {} : { body: release.body },
	...release.target_commitish === void 0 ? {} : { targetCommitish: release.target_commitish },
	...release.created_at === void 0 ? {} : { createdAt: release.created_at },
	...release.published_at ? { publishedAt: release.published_at } : {},
	...release.draft === void 0 ? {} : { draft: release.draft },
	...release.prerelease === void 0 ? {} : { prerelease: release.prerelease },
	...release.html_url === void 0 ? {} : { url: release.html_url },
	...release.upload_url === void 0 ? {} : { uploadUrl: release.upload_url }
}), normalizeIssue = (issue, fallbackRepository) => {
	if (typeof issue.number != "number" || !Number.isSafeInteger(issue.number) || issue.number <= 0 || !issue.title) return;
	let repository = "repository" in issue ? issue.repository?.nameWithOwner ?? fallbackRepository ?? null : fallbackRepository ?? null, author = normalizeGraphAuthor(issue.author);
	return {
		number: issue.number,
		title: issue.title,
		...issue.body === void 0 ? {} : { body: issue.body },
		...issue.url ? { url: issue.url } : {},
		...issue.createdAt === void 0 ? {} : { createdAt: issue.createdAt },
		...issue.closedAt === void 0 ? {} : { closedAt: issue.closedAt },
		repository,
		...author === void 0 ? {} : { author },
		labels: extractLabelNames(issue.labels?.nodes)
	};
}, normalizePullRequest = (pullRequest) => {
	let author = normalizeGraphAuthor(pullRequest.author);
	return {
		number: pullRequest.number,
		title: pullRequest.title,
		...pullRequest.body === void 0 ? {} : { body: pullRequest.body },
		...pullRequest.url === void 0 ? {} : { url: pullRequest.url },
		...pullRequest.mergedAt === void 0 ? {} : { mergedAt: pullRequest.mergedAt },
		...pullRequest.baseRefName === void 0 ? {} : { baseRefName: pullRequest.baseRefName },
		...pullRequest.headRefName === void 0 ? {} : { headRefName: pullRequest.headRefName },
		baseRepository: pullRequest.baseRepository?.nameWithOwner ?? null,
		...pullRequest.isCrossRepository === void 0 ? {} : { isCrossRepository: pullRequest.isCrossRepository },
		...author === void 0 ? {} : { author },
		labels: extractLabelNames(pullRequest.labels?.nodes),
		...pullRequest.mergeCommit?.oid === void 0 ? {} : { mergeCommitOid: pullRequest.mergeCommit.oid }
	};
}, normalizeCommit = (commit) => {
	let author = normalizeGraphCommitAuthor(commit.author);
	return {
		...commit.id === void 0 ? {} : { id: commit.id },
		oid: commit.oid,
		...commit.url === void 0 ? {} : { url: commit.url },
		...commit.authoredDate === void 0 ? {} : { authoredAt: commit.authoredDate },
		...commit.committedDate === void 0 ? {} : { committedAt: commit.committedDate },
		...commit.message === void 0 ? {} : { message: commit.message },
		...typeof commit.parents?.totalCount == "number" ? { parentCount: commit.parents.totalCount } : {},
		...author === void 0 ? {} : { author },
		...commit.authors === void 0 ? {} : { authors: commit.authors ? (commit.authors.nodes ?? []).map((entry) => normalizeGraphCommitAuthor(entry) ?? null) : null },
		associationStatus: (commit.associatedPullRequests?.totalCount ?? 0) > 0 || (commit.associatedPullRequests?.nodes?.length ?? 0) > 0 ? "associated" : "unresolved",
		...commit.associatedPullRequests === void 0 ? {} : { associatedPullRequests: commit.associatedPullRequests ? (commit.associatedPullRequests.nodes ?? []).map((pullRequest) => pullRequest && {
			number: pullRequest.number,
			baseRepository: pullRequest.baseRepository?.nameWithOwner ?? null
		}) : null }
	};
}, CLOSED_ISSUES_PAGE_SIZE = Math.min(100, Math.max(1, Math.floor(GRAPHQL_NODE_LIMIT_BUDGET / 101))), CLOSED_ISSUES_MAX_PAGES = 20, findGitHubClosedIssues = (params) => {
	let { graphql, logger, request, since } = params, repositoryName = `${request.repository.owner}/${request.repository.name}`;
	return collectClosedIssuesInWindow({
		since,
		until: request.until,
		baseRef: request.comparison.baseRef,
		logger,
		loadIssues: async (window) => {
			let collected = [], cursor = null;
			for (let page = 1; page <= CLOSED_ISSUES_MAX_PAGES; page += 1) {
				let connection = (await graphql(FindClosedIssuesDocument.toString(), {
					name: request.repository.name,
					owner: request.repository.owner,
					cursor,
					limit: CLOSED_ISSUES_PAGE_SIZE,
					since: window.since,
					withIssueBody: request.issueFields?.body ?? !0,
					withIssueURL: request.issueFields?.url ?? !0
				})).repository?.issues;
				if (!connection) throw Error("Query returned no closed issues connection");
				for (let node of connection.nodes ?? []) node && (node.stateReason == null || node.stateReason === "COMPLETED") && collected.push(node);
				if (!connection.pageInfo.hasNextPage) break;
				if (!connection.pageInfo.endCursor) throw Error("Query returned no end cursor for the next closed issues page");
				if (page === CLOSED_ISSUES_MAX_PAGES) {
					logger.warning(`Closed issues query reached the ${CLOSED_ISSUES_MAX_PAGES} page limit. Some older closed issues may be omitted.`);
					break;
				}
				cursor = connection.pageInfo.endCursor;
			}
			return collected;
		},
		getClosedAt: (issue) => issue.closedAt,
		normalize: (issue) => normalizeIssue(issue, repositoryName)
	});
}, timers = { sleep: (milliseconds) => setTimeout(milliseconds) }, sleep = (milliseconds) => timers.sleep(milliseconds), ASSOCIATION_INITIAL_QUIET_PERIOD_MS = 15e3, ASSOCIATION_POLL_INTERVAL_MS = 5e3, ASSOCIATION_POLL_TIMEOUT_MS = 6e4, ASSOCIATION_SETTLING_DELAY_MS = 2500, ASSOCIATION_POLL_BATCH_SIZE = 50, ASSOCIATION_POLL_ATTEMPTS = Math.ceil(45e3 / ASSOCIATION_POLL_INTERVAL_MS), hasPullRequestAssociation = (commit) => (commit.associatedPullRequests?.totalCount ?? 0) > 0 || (commit.associatedPullRequests?.nodes?.length ?? 0) > 0, pullRequestKeysForCommit = (commit) => new Set((commit.associatedPullRequests?.nodes ?? []).flatMap((pullRequest) => pullRequest ? [pullRequestKey(pullRequest)] : [])), hasExpectedPullRequestAssociation = ({ commit, expectedPullRequestKeys }) => {
	let associatedKeys = pullRequestKeysForCommit(commit);
	for (let key of expectedPullRequestKeys) if (associatedKeys.has(key)) return !0;
	return !1;
}, groupPullRequestsByMergeOid = (pullRequests) => {
	let byMergeOid = new Map();
	for (let pullRequest of pullRequests) {
		let mergeCommitOid = pullRequest.mergeCommit?.oid;
		if (!mergeCommitOid) continue;
		let existing = byMergeOid.get(mergeCommitOid);
		existing ? existing.push(pullRequest) : byMergeOid.set(mergeCommitOid, [pullRequest]);
	}
	return byMergeOid;
}, mergeGraphPullRequest = (existing, incoming, preferIncoming) => {
	if (existing.merged && !incoming.merged) return existing;
	if (!existing.merged && incoming.merged || preferIncoming && incoming.merged) {
		let mergeCommit = incoming.mergeCommit?.oid ? incoming.mergeCommit : existing.mergeCommit;
		return {
			...existing,
			...incoming,
			...mergeCommit === void 0 ? {} : { mergeCommit }
		};
	}
	return !existing.mergeCommit?.oid && incoming.mergeCommit?.oid ? {
		...existing,
		mergeCommit: incoming.mergeCommit
	} : existing;
}, findMatchingRecentMergedPullRequests = async (params) => {
	let { graphql, request, comparisonOids, baseRefName } = params, pullRequestConnection = (await graphql(FindRecentMergedPullRequestsDocument.toString(), {
		name: request.repository.name,
		owner: request.repository.owner,
		baseRefName,
		limit: 5,
		...toPullRequestFieldVariables(request.pullRequestFields)
	})).repository?.pullRequests;
	if (!pullRequestConnection) throw Error("Query returned no recent pull request connection");
	return (pullRequestConnection.nodes ?? []).flatMap((pullRequest) => {
		let mergeCommitOid = pullRequest?.mergeCommit?.oid;
		return pullRequest && mergeCommitOid && comparisonOids.has(mergeCommitOid) ? [pullRequest] : [];
	});
}, findContradictoryCommitAssociations = (matchingPullRequests, commitsByOid, stackEquivalenceByCommitAndPr) => {
	let seenContradictions = new Set(), contradictoryAssociations = [];
	for (let pullRequest of matchingPullRequests) {
		let mergeCommitOid = pullRequest.mergeCommit?.oid, mergeCommit = mergeCommitOid ? commitsByOid.get(mergeCommitOid) : void 0;
		if (!mergeCommit) continue;
		let key = pullRequestKey(pullRequest), expectedPullRequestKeys = stackEquivalenceByCommitAndPr.get(`${mergeCommitOid} ${key}`) ?? new Set([key]), contradiction = {
			commit: mergeCommit,
			expectedPullRequestKeys
		};
		if (hasExpectedPullRequestAssociation(contradiction)) continue;
		let dedupeKey = `${mergeCommitOid} ${[...expectedPullRequestKeys].sort().join(",")}`;
		seenContradictions.has(dedupeKey) || (seenContradictions.add(dedupeKey), contradictoryAssociations.push(contradiction));
	}
	return contradictoryAssociations;
}, refreshCommitAssociations = async (params) => {
	let { graphql, request, commits, signal } = params, newlyAssociatedCount = 0, commitsById = new Map(commits.flatMap((commit) => commit.id ? [[commit.id, commit]] : [])), nodeIds = [...commitsById.keys()], returnedNodeIds = new Set(), pullRequestLimit = clampPullRequestLimit(request.pullRequestLimit), batchSize = Math.min(ASSOCIATION_POLL_BATCH_SIZE, maxCommitBatchSizeByNodeLimit(pullRequestLimit));
	for (let ids of chunkItems(nodeIds, batchSize)) {
		let data = await graphql(PollCommitAssociationsDocument.toString(), {
			ids,
			pullRequestLimit,
			...toPullRequestFieldVariables(request.pullRequestFields),
			...signal ? { request: { signal } } : {}
		});
		for (let refreshedCommit of data.nodes ?? []) {
			if (!refreshedCommit?.id) continue;
			returnedNodeIds.add(refreshedCommit.id);
			let commit = commitsById.get(refreshedCommit.id);
			if (!commit || !refreshedCommit.associatedPullRequests) continue;
			let wasUnassociated = !hasPullRequestAssociation(commit);
			commit.associatedPullRequests = refreshedCommit.associatedPullRequests, wasUnassociated && hasPullRequestAssociation(commit) && (newlyAssociatedCount += 1);
		}
	}
	return {
		newlyAssociatedCount,
		missingNodeIds: nodeIds.filter((nodeId) => !returnedNodeIds.has(nodeId))
	};
}, performFinalAssociationRefresh = async (params) => {
	let { graphql, logger, request, commits, reason } = params, commitsWithNodeIds = commits.filter((commit) => commit.id).length;
	if (commitsWithNodeIds !== commits.length) {
		let missingNodeIdCount = commits.length - commitsWithNodeIds;
		return logger.warning(`GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? "" : "s"}. Release Drafter cannot perform the final association refresh, so those commits will be omitted.`), !1;
	}
	logger.info(`${reason} Waiting ${ASSOCIATION_SETTLING_DELAY_MS / 1e3} seconds before one final refresh of ${commits.length} possible sibling or direct commit${commits.length === 1 ? "" : "s"}.`), await sleep(ASSOCIATION_SETTLING_DELAY_MS);
	let finalRefreshSignal = AbortSignal.timeout(ASSOCIATION_POLL_INTERVAL_MS), finalRefresh;
	try {
		finalRefresh = await refreshCommitAssociations({
			graphql,
			request,
			commits,
			signal: finalRefreshSignal
		});
	} catch (error) {
		if (finalRefreshSignal.aborted) return logger.warning(`GitHub's final association refresh exceeded ${ASSOCIATION_POLL_INTERVAL_MS / 1e3} seconds. Release Drafter cannot safely classify the remaining empty associations.`), !1;
		throw error;
	}
	return finalRefresh.missingNodeIds.length > 0 ? (logger.warning(`GitHub omitted ${finalRefresh.missingNodeIds.length} commit${finalRefresh.missingNodeIds.length === 1 ? "" : "s"} from the final association response. Release Drafter cannot safely classify their empty associations.`), !1) : (logger.debug(`Final association refresh found ${finalRefresh.newlyAssociatedCount} newly associated commit${finalRefresh.newlyAssociatedCount === 1 ? "" : "s"}.`), !0);
}, waitForCommitAssociations = async (params) => {
	let { graphql, logger, request, commits, contradictoryAssociations } = params, missingNodeIdCount = commits.filter((commit) => !hasPullRequestAssociation(commit) && !commit.id).length;
	if (missingNodeIdCount > 0) return logger.warning(`GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? "" : "s"}. Release Drafter cannot poll their pull request associations safely, so those commits will be omitted.`), !1;
	logger.info(`GitHub returned contradictory pull request data for ${contradictoryAssociations.length} merge commit${contradictoryAssociations.length === 1 ? "" : "s"}. Polling commit associations for up to ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3} seconds before classifying individual commits.`);
	let pollingDeadline = Date.now() + ASSOCIATION_POLL_TIMEOUT_MS;
	logger.debug(`Waiting ${ASSOCIATION_INITIAL_QUIET_PERIOD_MS / 1e3} seconds before the first association refresh.`), await sleep(ASSOCIATION_INITIAL_QUIET_PERIOD_MS);
	for (let attempt = 1; attempt <= ASSOCIATION_POLL_ATTEMPTS && !(attempt > 1 && Date.now() >= pollingDeadline); attempt += 1) {
		let unresolvedContradictions = contradictoryAssociations.filter((contradiction) => !hasExpectedPullRequestAssociation(contradiction));
		logger.debug(`Refreshing ${unresolvedContradictions.length} contradictory merge commit association${unresolvedContradictions.length === 1 ? "" : "s"} (attempt ${attempt}).`);
		let remainingMilliseconds = pollingDeadline - Date.now();
		if (remainingMilliseconds <= 0) break;
		let attemptSignal = AbortSignal.timeout(remainingMilliseconds), refresh;
		try {
			refresh = await refreshCommitAssociations({
				graphql,
				request,
				commits: unresolvedContradictions.map(({ commit }) => commit),
				signal: attemptSignal
			});
		} catch (error) {
			if (attemptSignal.aborted || Date.now() >= pollingDeadline) return logger.warning(`GitHub commit association polling exceeded the ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3}-second limit. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`), !1;
			throw error;
		}
		if (refresh.missingNodeIds.length > 0) return logger.warning(`GitHub omitted ${refresh.missingNodeIds.length} contradictory merge commit${refresh.missingNodeIds.length === 1 ? "" : "s"} from the association response. Release Drafter cannot continue polling safely.`), !1;
		if (logger.debug(`Association refresh found ${refresh.newlyAssociatedCount} newly associated commit${refresh.newlyAssociatedCount === 1 ? "" : "s"}.`), contradictoryAssociations.every(hasExpectedPullRequestAssociation)) {
			let unresolvedSiblingCandidates = commits.filter((commit) => !hasPullRequestAssociation(commit));
			return logger.info(`GitHub's delayed merge commit association became available after ${attempt} refresh attempt${attempt === 1 ? "" : "s"}.`), unresolvedSiblingCandidates.length > 0 && !await performFinalAssociationRefresh({
				graphql,
				logger,
				request,
				commits: unresolvedSiblingCandidates,
				reason: "The contradictory merge commit association is now available."
			}) ? !1 : (logger.info("GitHub commit association polling settled. Remaining empty associations will be classified as unassociated commits."), !0);
		}
		if (attempt < ASSOCIATION_POLL_ATTEMPTS) {
			let delayMilliseconds = Math.min(ASSOCIATION_POLL_INTERVAL_MS, Math.max(0, pollingDeadline - Date.now()));
			if (delayMilliseconds === 0) break;
			logger.debug(`Merge commit associations are still delayed; retrying in ${delayMilliseconds / 1e3} seconds.`), await sleep(delayMilliseconds);
		}
	}
	return logger.warning(`GitHub still returned contradictory pull request data after ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3} seconds. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`), !1;
}, backfillRecentPullRequestAssociations = (commitsByOid, pullRequests, initiallyEmptyCommitOids) => {
	for (let [mergeCommitOid, matchingPullRequests] of groupPullRequestsByMergeOid(pullRequests)) {
		let commit = commitsByOid.get(mergeCommitOid);
		if (!commit || hasPullRequestAssociation(commit) && !initiallyEmptyCommitOids.has(mergeCommitOid)) continue;
		let existingNodes = (commit.associatedPullRequests?.nodes ?? []).filter((node) => !!node), seenKeys = new Set(existingNodes.map(pullRequestKey)), added = [];
		for (let pullRequest of matchingPullRequests) {
			let key = pullRequestKey(pullRequest);
			seenKeys.has(key) || (seenKeys.add(key), added.push(pullRequest));
		}
		if (added.length === 0) continue;
		let mergedNodes = [...existingNodes, ...added];
		commit.associatedPullRequests = {
			totalCount: Math.max((commit.associatedPullRequests?.totalCount ?? existingNodes.length) + added.length, mergedNodes.length),
			nodes: mergedNodes
		};
	}
}, mergeStackPullRequestAssociations = (commitsByOid, pullRequests) => {
	if (pullRequests.length !== 0) for (let [mergeCommitOid, stackPullRequests] of groupPullRequestsByMergeOid(pullRequests)) {
		let commit = commitsByOid.get(mergeCommitOid);
		if (!commit) continue;
		let existingNodes = (commit.associatedPullRequests?.nodes ?? []).filter((node) => !!node), existingByKey = new Map(existingNodes.map((node) => [pullRequestKey(node), node])), stackByKey = new Map();
		for (let pullRequest of stackPullRequests) {
			let key = pullRequestKey(pullRequest);
			stackByKey.has(key) || stackByKey.set(key, pullRequest);
		}
		let orderedStackNodes = [...stackByKey.entries()].map(([key, stackPr]) => {
			let existing = existingByKey.get(key);
			return existing ? mergeGraphPullRequest(existing, stackPr, !0) : stackPr;
		}), addedCount = [...stackByKey.keys()].filter((key) => !existingByKey.has(key)).length, firstStackIndex = existingNodes.findIndex((node) => stackByKey.has(pullRequestKey(node))), unrelatedNodes = existingNodes.filter((node) => !stackByKey.has(pullRequestKey(node))), insertAt = firstStackIndex === -1 ? unrelatedNodes.length : firstStackIndex, mergedNodes = [
			...unrelatedNodes.slice(0, insertAt),
			...orderedStackNodes,
			...unrelatedNodes.slice(insertAt)
		];
		commit.associatedPullRequests = {
			totalCount: Math.max((commit.associatedPullRequests?.totalCount ?? existingNodes.length) + addedCount, mergedNodes.length),
			nodes: mergedNodes
		};
	}
}, COMMIT_HYDRATION_BATCH_SIZE = 50, recoverPartialCommitNodes = (error) => {
	let recovered = recoverPartialGraphqlData(error, ({ type, path }) => type === "NOT_FOUND" && Array.isArray(path) && path[0] === "nodes");
	return recovered ? recovered.data?.nodes ?? [] : void 0;
}, hydrateComparisonCommitsByNodeIds = async (params) => {
	let { graphql, request, comparisonOids, nodeIds, concurrency } = params, needed = new Set(comparisonOids), found = new Map(), pullRequestLimit = clampPullRequestLimit(request.pullRequestLimit), chunks = chunkItems(nodeIds, Math.min(Math.max(1, request.historyLimit), COMMIT_HYDRATION_BATCH_SIZE, maxCommitBatchSizeByNodeLimit(pullRequestLimit))), pages = await mapConcurrent(chunks, concurrency, async (ids) => {
		try {
			return (await graphql(HydrateComparisonCommitsByIdsDocument.toString(), {
				ids,
				pullRequestLimit,
				...toPullRequestFieldVariables(request.pullRequestFields)
			})).nodes ?? [];
		} catch (error) {
			let partialNodes = recoverPartialCommitNodes(error);
			if (partialNodes) return partialNodes;
			throw error;
		}
	});
	for (let nodes of pages) for (let node of nodes) node && (!node.__typename || node.__typename === "Commit") && node.oid && needed.has(node.oid) && found.set(node.oid, node);
	return found;
}, hydrateComparisonCommitsByHistory = async (params) => {
	let { graphql, request, comparisonOids } = params, needed = new Set(comparisonOids), found = new Map(), pullRequestLimit = clampPullRequestLimit(request.pullRequestLimit), historyLimit = Math.min(Math.max(1, request.historyLimit), 100, maxCommitBatchSizeByNodeLimit(pullRequestLimit)), cursor = null, shouldContinue = !0;
	for (; shouldContinue;) {
		let object = (await graphql(HydrateComparisonCommitsDocument.toString(), {
			name: request.repository.name,
			owner: request.repository.owner,
			headRef: `${request.comparison.headRef}^{commit}`,
			cursor,
			historyLimit,
			pullRequestLimit,
			...toPullRequestFieldVariables(request.pullRequestFields)
		})).repository?.object;
		if (object?.__typename !== "Commit" || !object.history) throw Error(`GitHub GraphQL head ref ${request.comparison.headRef} did not resolve to a commit`);
		for (let commit of object.history.nodes ?? []) commit && needed.has(commit.oid) && found.set(commit.oid, commit);
		found.size === needed.size || !object.history.pageInfo.hasNextPage ? shouldContinue = !1 : (cursor = object.history.pageInfo.endCursor ?? null) || (shouldContinue = !1);
	}
	return found;
}, hydrateGitHubComparisonCommits = async (params) => {
	let { graphql, request, comparisonCommits, concurrency } = params, nodeIds = comparisonCommits.flatMap((commit) => commit.nodeId ? [commit.nodeId] : []), comparisonOids = comparisonCommits.map((commit) => commit.sha);
	if (nodeIds.length === comparisonCommits.length) {
		let commitsByOid = await hydrateComparisonCommitsByNodeIds({
			graphql,
			request,
			comparisonOids,
			nodeIds,
			concurrency
		}), missingOids = comparisonOids.filter((oid) => !commitsByOid.has(oid));
		if (missingOids.length === 0) return commitsByOid;
		let fallbackCommits = await hydrateComparisonCommitsByHistory({
			graphql,
			request,
			comparisonOids: missingOids
		});
		for (let [oid, commit] of fallbackCommits) commitsByOid.set(oid, commit);
		return commitsByOid;
	}
	return hydrateComparisonCommitsByHistory({
		graphql,
		request,
		comparisonOids
	});
}, CONTRIBUTOR_SEARCH_BATCH_SIZE = 20, searchPreviousContributions = async (params) => {
	let { graphql, repository, entries, concurrency } = params, chunks = chunkItems(entries, CONTRIBUTOR_SEARCH_BATCH_SIZE);
	return (await mapConcurrent(chunks, concurrency, async (chunk) => {
		let variables = Object.fromEntries(chunk.map(([login, cutoff], index) => [`query${index}`, `repo:${repository.owner}/${repository.name} is:pr is:merged author:${login} merged:<${cutoff}`])), data = await graphql(`query findPreviousContributions(${chunk.map((_, index) => `$query${index}: String!`).join(", ")}) {
          ${chunk.map((_, index) => `author${index}: search(query: $query${index}, type: ISSUE, first: 1) { issueCount }`).join("\n")}
        }`, variables);
		return chunk.map((_, index) => data[`author${index}`]?.issueCount === 0);
	})).flat();
}, findGitHubNewContributors = async (params) => {
	let { graphql, octokit, logger, concurrency, request, pullRequests, commits } = params, firstMergedAtByLogin = new Map();
	for (let pullRequest of pullRequests) {
		if (pullRequest.author?.__typename !== "User" || !pullRequest.mergedAt) continue;
		let previous = firstMergedAtByLogin.get(pullRequest.author.login);
		(!previous || pullRequest.mergedAt < previous) && firstMergedAtByLogin.set(pullRequest.author.login, pullRequest.mergedAt);
	}
	let earliestCommitByLogin = new Map();
	if (request.includeCommits) for (let commit of commits) {
		if (commit.associationStatus !== "unassociated" || !commit.author?.login || !commit.committedAt) continue;
		let previous = earliestCommitByLogin.get(commit.author.login);
		(!previous || commit.committedAt < previous) && earliestCommitByLogin.set(commit.author.login, commit.committedAt);
	}
	let searchEntries = [], prSearchIndex = new Map();
	for (let [login, mergedAt] of firstMergedAtByLogin) prSearchIndex.set(login, searchEntries.length), searchEntries.push([login, mergedAt]);
	let commitSearchIndex = new Map();
	for (let [login, committedAt] of earliestCommitByLogin) {
		let firstMergedAt = firstMergedAtByLogin.get(login);
		firstMergedAt && firstMergedAt < committedAt || (firstMergedAt === committedAt ? commitSearchIndex.set(login, prSearchIndex.get(login)) : (commitSearchIndex.set(login, searchEntries.length), searchEntries.push([login, committedAt])));
	}
	let hasZeroPrior = await searchPreviousContributions({
		graphql,
		repository: request.repository,
		entries: searchEntries,
		concurrency
	}), newContributorLogins = new Set([...prSearchIndex].flatMap(([login, index]) => hasZeroPrior[index] ? [login] : []));
	if (!request.includeCommits || commitSearchIndex.size === 0) return {
		newContributorLogins,
		newCommitContributors: []
	};
	let noPriorPullRequest = [...commitSearchIndex].flatMap(([login, index]) => hasZeroPrior[index] ? [login] : []), candidates = noPriorPullRequest.slice(0, request.historyLimit);
	return noPriorPullRequest.length > candidates.length && logger.warning(`Skipped new-contributor checks for ${noPriorPullRequest.length - candidates.length} direct commit authors beyond the history-limit of ${request.historyLimit}.`), {
		newContributorLogins,
		newCommitContributors: (await mapConcurrent(candidates, concurrency, async (login) => {
			try {
				return (await octokit.request("GET /repos/{owner}/{repo}/commits", {
					owner: request.repository.owner,
					repo: request.repository.name,
					sha: request.comparison.baseRef,
					author: login,
					per_page: 1
				})).data.length === 0 ? { login } : void 0;
			} catch (error) {
				logger.warning(`Could not determine whether ${login} is a new commit contributor. The contributor will not be labeled new. ${formatErrorMessage(error)}`);
			}
		})).filter((author) => author !== void 0)
	};
}, findErroredPullRequestNumbers = (error, numbers) => {
	let payload = getGraphqlErrorPayload(error);
	if (!payload) return [];
	let failed = new Set();
	for (let entry of payload.errors) {
		let path = typeof entry == "object" && entry && "path" in entry ? entry.path : void 0;
		if (!Array.isArray(path) || path[0] !== "repository") continue;
		let match = typeof path[1] == "string" ? /^pr(\d+)$/.exec(path[1]) : null, number = match ? numbers[Number(match[1])] : void 0;
		number !== void 0 && failed.add(number);
	}
	return [...failed];
}, wrapPullRequestResourceError = (resource, numbers, cause) => Error(numbers.length === 1 ? `Failed to list ${resource} for pull request #${numbers[0]}.` : `Failed to list ${resource} for pull requests ${numbers.map((number) => `#${number}`).join(", ")}.`, { cause }), loadPullRequestConnection = async (params) => {
	let { pullRequests, batchSize, concurrency, resource, fetchFirstPageBatch, fetchRemainingPages } = params;
	if (pullRequests.length === 0) return new Map();
	let chunks = chunkItems(pullRequests.map((pullRequest) => pullRequest.number), batchSize), firstPages = (await mapConcurrent(chunks, concurrency, fetchFirstPageBatch)).flat(), results = new Map(), paginated = [];
	for (let page of firstPages) page.nextCursor ? paginated.push({
		number: page.number,
		items: page.items,
		nextCursor: page.nextCursor
	}) : results.set(page.number, page.items);
	if (paginated.length > 0) {
		let remaining = await mapConcurrent(paginated, concurrency, async ({ number, items, nextCursor }) => {
			try {
				let moreItems = await fetchRemainingPages(number, nextCursor);
				return [number, [...items, ...moreItems]];
			} catch (error) {
				throw wrapPullRequestResourceError(resource, [number], error);
			}
		});
		for (let [number, items] of remaining) results.set(number, items);
	}
	return results;
}, CHANGED_FILES_BATCH_SIZE = 20, findGitHubPullRequestChangedFiles = async (graphql, params) => {
	let paths = [], cursor = params.initialCursor ?? null, shouldContinue = !0;
	for (; shouldContinue;) {
		let files = (await graphql(FindPullRequestChangedFilesDocument.toString(), {
			name: params.repository.name,
			owner: params.repository.owner,
			number: params.number,
			cursor
		})).repository?.pullRequest?.files;
		if (!files) throw Error("Query returned no pull request file connection");
		if (paths.push(...(files.nodes ?? []).flatMap((file) => file?.path ? [file.path] : [])), files.pageInfo.hasNextPage && !files.pageInfo.endCursor) throw Error("Query returned no end cursor for the next pull request file page");
		cursor = files.pageInfo.endCursor ?? null, shouldContinue = files.pageInfo.hasNextPage && !!cursor;
	}
	return paths;
}, fetchChangedFilesBatch = async (graphql, repository, numbers) => {
	let { query, variables } = buildBatchedPullRequestQuery({
		operationName: "findPullRequestsChangedFiles",
		repository,
		numbers,
		selection: "files(first: 100) { pageInfo { hasNextPage endCursor } nodes { path } }"
	}), data;
	try {
		data = await graphql(query, variables);
	} catch (error) {
		let failedNumbers = findErroredPullRequestNumbers(error, numbers);
		throw wrapPullRequestResourceError("changed files", failedNumbers.length > 0 ? failedNumbers : numbers, error);
	}
	return numbers.map((number, index) => {
		let files = data?.repository?.[`pr${index}`]?.files;
		if (!files) throw wrapPullRequestResourceError("changed files", [number], Error("Query returned no pull request file connection"));
		let items = (files.nodes ?? []).flatMap((file) => file?.path ? [file.path] : []);
		if (files.pageInfo.hasNextPage) {
			if (!files.pageInfo.endCursor) throw wrapPullRequestResourceError("changed files", [number], Error("Query returned no end cursor for the next pull request file page"));
			return {
				number,
				items,
				nextCursor: files.pageInfo.endCursor
			};
		}
		return {
			number,
			items
		};
	});
}, loadGitHubChangedFiles = (params) => loadPullRequestConnection({
	pullRequests: params.pullRequests,
	batchSize: CHANGED_FILES_BATCH_SIZE,
	concurrency: params.concurrency,
	resource: "changed files",
	fetchFirstPageBatch: (chunk) => fetchChangedFilesBatch(params.graphql, params.repository, chunk),
	fetchRemainingPages: (number, nextCursor) => findGitHubPullRequestChangedFiles(params.graphql, {
		repository: params.repository,
		number,
		initialCursor: nextCursor
	})
}), LINKED_ISSUES_PAGE_SIZE = 100, LINKED_ISSUE_LABELS_LIMIT = 100, LINKED_ISSUES_BATCH_SIZE = Math.min(20, Math.max(1, Math.floor(GRAPHQL_NODE_LIMIT_BUDGET / 10101))), isSkippedLinkedIssueNodeError = (repository, path, matchesPullRequestSegment) => {
	if (path[0] !== "repository" || typeof path[1] != "string" || !matchesPullRequestSegment(path[1]) || path[2] !== "closingIssuesReferences" || path[3] !== "nodes" || typeof path[4] != "number" || !Number.isInteger(path[4]) || path[4] < 0) return !1;
	let nodes = repository?.[path[1]]?.closingIssuesReferences?.nodes;
	return Array.isArray(nodes) && path[4] < nodes.length && nodes[path[4]] == null;
}, recoverPartialLinkedIssuesData = (error, matchesPullRequestSegment) => recoverPartialGraphqlData(error, ({ type, path }, data) => !!data && (type === "FORBIDDEN" || type === "NOT_FOUND") && Array.isArray(path) && isSkippedLinkedIssueNodeError(data?.repository, path, matchesPullRequestSegment))?.data ?? void 0, extractNormalizedIssues = (nodes) => {
	let issues = [], skippedCount = 0;
	for (let node of nodes ?? []) {
		if (!node) {
			skippedCount += 1;
			continue;
		}
		let normalized = normalizeIssue(node);
		normalized ? issues.push(normalized) : skippedCount += 1;
	}
	return {
		issues,
		skippedCount
	};
}, fetchRemainingLinkedIssues = async (params) => {
	let { graphql, logger, repository, number, withIssueBody, initialCursor } = params, issues = [], cursor = initialCursor, shouldContinue = !0, totalSkipped = 0;
	for (; shouldContinue;) {
		let data;
		try {
			data = await graphql(FindPullRequestLinkedIssuesDocument.toString(), {
				name: repository.name,
				owner: repository.owner,
				number,
				cursor,
				withIssueBody
			});
		} catch (error) {
			let recovered = recoverPartialLinkedIssuesData(error, (segment) => segment === "pullRequest");
			if (!recovered) throw error;
			data = recovered;
		}
		let closingIssues = data.repository?.pullRequest?.closingIssuesReferences;
		if (!closingIssues) throw Error("Query returned no pull request closing issues connection");
		let extracted = extractNormalizedIssues(closingIssues.nodes);
		if (issues.push(...extracted.issues), totalSkipped += extracted.skippedCount, closingIssues.pageInfo.hasNextPage && !closingIssues.pageInfo.endCursor) throw Error("Query returned no end cursor for the next pull request closing issues page");
		cursor = closingIssues.pageInfo.endCursor ?? null, shouldContinue = closingIssues.pageInfo.hasNextPage && !!cursor;
	}
	return totalSkipped > 0 && logger.warning(`Skipped ${totalSkipped} inaccessible or incomplete linked issue${totalSkipped === 1 ? "" : "s"} for pull request #${number}.`), issues;
}, fetchLinkedIssuesBatch = async (params) => {
	let { graphql, logger, repository, numbers, withIssueBody } = params, { query, variables } = buildBatchedPullRequestQuery({
		operationName: "findPullRequestsLinkedIssues",
		repository,
		numbers,
		extraParams: ["$withIssueBody: Boolean!"],
		extraVariables: { withIssueBody },
		selection: `closingIssuesReferences(first: ${LINKED_ISSUES_PAGE_SIZE}) { pageInfo { hasNextPage endCursor } nodes { number title url body @include(if: $withIssueBody) createdAt closedAt repository { nameWithOwner } author { __typename login url } labels(first: ${LINKED_ISSUE_LABELS_LIMIT}) { nodes { name } } } }`
	}), data;
	try {
		data = await graphql(query, variables);
	} catch (error) {
		let recovered = recoverPartialLinkedIssuesData(error, (segment) => /^pr\d+$/.test(segment));
		if (recovered) data = recovered;
		else {
			let failedNumbers = findErroredPullRequestNumbers(error, numbers);
			throw wrapPullRequestResourceError("linked issues", failedNumbers.length > 0 ? failedNumbers : numbers, error);
		}
	}
	return numbers.map((number, index) => {
		let closingIssues = data?.repository?.[`pr${index}`]?.closingIssuesReferences;
		if (!closingIssues) throw wrapPullRequestResourceError("linked issues", [number], Error("Query returned no pull request closing issues connection"));
		let { issues: items, skippedCount } = extractNormalizedIssues(closingIssues.nodes);
		if (skippedCount > 0 && logger.warning(`Skipped ${skippedCount} inaccessible or incomplete linked issue${skippedCount === 1 ? "" : "s"} for pull request #${number}.`), closingIssues.pageInfo.hasNextPage) {
			if (!closingIssues.pageInfo.endCursor) throw wrapPullRequestResourceError("linked issues", [number], Error("Query returned no end cursor for the next pull request closing issues page"));
			return {
				number,
				items,
				nextCursor: closingIssues.pageInfo.endCursor
			};
		}
		return {
			number,
			items
		};
	});
}, loadGitHubLinkedIssues = (params) => loadPullRequestConnection({
	pullRequests: params.pullRequests,
	batchSize: LINKED_ISSUES_BATCH_SIZE,
	concurrency: params.concurrency,
	resource: "linked issues",
	fetchFirstPageBatch: (chunk) => fetchLinkedIssuesBatch({
		graphql: params.graphql,
		logger: params.logger,
		repository: params.repository,
		numbers: chunk,
		withIssueBody: params.withIssueBody
	}),
	fetchRemainingPages: (number, nextCursor) => fetchRemainingLinkedIssues({
		graphql: params.graphql,
		logger: params.logger,
		repository: params.repository,
		number,
		withIssueBody: params.withIssueBody,
		initialCursor: nextCursor
	})
}), STACK_PROBE_BATCH_SIZE = 100, UNSUPPORTED_STACK_FIELD_PATTERN = /(?:Field ['"]?(?:stack|entries|position)['"]? doesn't exist on type ['"]?(?:PullRequest|PullRequestStack|PullRequestStackEntry)['"]?|Cannot query field ['"]?(?:stack|entries|position)['"]? on type ['"]?(?:PullRequest|PullRequestStack|PullRequestStackEntry)['"]?)/i, SECONDARY_VALIDATION_CASCADE_PATTERN = /(?:Variable \$?\w+ is declared by \w+ but not used|Variable "\$?\w+" is never used|Fragment \w+ was defined, but not used|Fragment "\w+" is never used)/i, isUnsupportedStackGraphqlErrorEntry = (entry) => {
	if (typeof entry != "object" || !entry) return !1;
	let { type, message, extensions } = entry;
	return !!(typeof message == "string" && UNSUPPORTED_STACK_FIELD_PATTERN.test(message) || (type === "FIELD_NOT_FOUND" || type === "UNDEFINED_FIELD") && typeof message == "string" && /\b(?:stack|PullRequestStack(?:Entry)?)\b/i.test(message) || extensions && (extensions.code === "undefinedField" || extensions.code === "FIELD_NOT_FOUND") && (extensions.typeName === "PullRequest" && extensions.fieldName === "stack" || extensions.typeName === "PullRequestStack" || extensions.typeName === "PullRequestStackEntry" || !extensions.typeName && (extensions.fieldName === "stack" || extensions.fieldName === "entries" || extensions.fieldName === "position")));
}, isSecondaryValidationCascadeErrorEntry = (entry) => {
	if (typeof entry != "object" || !entry) return !1;
	let { type, message, extensions } = entry;
	return extensions && (extensions.code === "variableNotUsed" || extensions.code === "useAndDefineFragment") || type === "VARIABLE_NOT_USED" || type === "FRAGMENT_NOT_USED" ? !0 : typeof message == "string" && SECONDARY_VALIDATION_CASCADE_PATTERN.test(message);
}, isUnsupportedStackSchemaError = (error) => {
	if (typeof error != "object" || !error) return !1;
	let { errors, message } = error;
	if (Array.isArray(errors) && errors.length > 0) {
		let hasUnsupportedStackError = !1;
		for (let entry of errors) if (isUnsupportedStackGraphqlErrorEntry(entry)) hasUnsupportedStackError = !0;
		else if (!isSecondaryValidationCascadeErrorEntry(entry)) return !1;
		return hasUnsupportedStackError;
	}
	return typeof message == "string" && UNSUPPORTED_STACK_FIELD_PATTERN.test(message);
}, recoverPartialStackProbeRepository = (error) => recoverPartialGraphqlData(error, ({ type, path }) => type === "NOT_FOUND" && Array.isArray(path) && path[0] === "repository" && typeof path[1] == "string" && /^pr\d+$/.test(path[1]))?.data?.repository ?? void 0, probePullRequestStacksBatch = async (graphql, request, numbers) => {
	let { query, variables } = buildBatchedPullRequestQuery({
		operationName: "probePullRequestStacks",
		repository: request.repository,
		numbers,
		selection: "stack { id }"
	}), repositoryData;
	try {
		repositoryData = (await graphql(query, variables))?.repository;
	} catch (error) {
		let partialRepository = recoverPartialStackProbeRepository(error);
		if (partialRepository !== void 0) repositoryData = partialRepository;
		else throw error;
	}
	return numbers.map((number, index) => ({
		number,
		stack: repositoryData?.[`pr${index}`]?.stack ?? null
	}));
}, fetchPullRequestStackEntries = async (graphql, request, number) => {
	let entries = [], stackId = null, cursor = null, shouldContinue = !0;
	for (; shouldContinue;) {
		let stack = (await graphql(FindPullRequestStackDocument.toString(), {
			owner: request.repository.owner,
			name: request.repository.name,
			number,
			cursor,
			...toPullRequestFieldVariables(request.pullRequestFields)
		}))?.repository?.pullRequest?.stack;
		stack?.id && !stackId && (stackId = stack.id);
		let connection = stack?.entries;
		if (!connection) break;
		for (let node of connection.nodes ?? []) node && entries.push(node);
		if (!connection.pageInfo?.hasNextPage) shouldContinue = !1;
		else {
			if (!connection.pageInfo.endCursor) throw Error("Query returned no end cursor for the next pull request stack page");
			cursor = connection.pageInfo.endCursor;
		}
	}
	return {
		stackId,
		entries
	};
}, discoverGitHubPullRequestStacks = async ({ graphql, logger, request, comparisonOidSet, pullRequests, checkedNumbers, concurrency, stackQuerySupported }) => {
	let repositoryName = `${request.repository.owner}/${request.repository.name}`;
	if (stackQuerySupported === !1) return {
		pullRequests: [],
		stackEquivalenceByCommitAndPr: new Map(),
		stackQuerySupported: !1
	};
	let candidateNumbers = [], seenCandidates = new Set();
	for (let pullRequest of pullRequests) pullRequest.baseRepository?.nameWithOwner === repositoryName && pullRequest.merged && (checkedNumbers.has(pullRequest.number) || seenCandidates.has(pullRequest.number) || (seenCandidates.add(pullRequest.number), candidateNumbers.push(pullRequest.number)));
	if (candidateNumbers.length === 0) return {
		pullRequests: [],
		stackEquivalenceByCommitAndPr: new Map(),
		stackQuerySupported
	};
	let chunks = chunkItems(candidateNumbers, STACK_PROBE_BATCH_SIZE), nextStackQuerySupported = stackQuerySupported, markUnsupported = () => {
		nextStackQuerySupported !== !1 && (nextStackQuerySupported = !1, logger.debug("GitHub GraphQL schema does not support PullRequest.stack; skipping stacked pull request discovery."));
	}, probeResults = [], runProbeChunk = async (chunk) => {
		try {
			return await probePullRequestStacksBatch(graphql, request, chunk);
		} catch (error) {
			if (isUnsupportedStackSchemaError(error)) {
				markUnsupported();
				return;
			}
			throw error;
		}
	};
	if (nextStackQuerySupported === void 0) {
		let firstBatch = await runProbeChunk(chunks[0]);
		if (!firstBatch) return {
			pullRequests: [],
			stackEquivalenceByCommitAndPr: new Map(),
			stackQuerySupported: !1
		};
		if (nextStackQuerySupported = !0, probeResults.push(...firstBatch), chunks.length > 1) {
			let remainingBatches = await mapConcurrent(chunks.slice(1), concurrency, runProbeChunk);
			for (let batch of remainingBatches) batch && probeResults.push(...batch);
		}
	} else {
		let batches = await mapConcurrent(chunks, concurrency, runProbeChunk);
		for (let batch of batches) batch && probeResults.push(...batch);
	}
	let representativeByStackId = new Map(), unidentifiedRepresentatives = [];
	for (let { number, stack } of probeResults) checkedNumbers.add(number), stack && (stack.id ? representativeByStackId.has(stack.id) || representativeByStackId.set(stack.id, number) : unidentifiedRepresentatives.push(number));
	let representativeNumbers = [...representativeByStackId.values(), ...unidentifiedRepresentatives];
	if (representativeNumbers.length === 0) return {
		pullRequests: [],
		stackEquivalenceByCommitAndPr: new Map(),
		stackQuerySupported: nextStackQuerySupported
	};
	let hydratedStacks = await mapConcurrent(representativeNumbers, concurrency, async (number) => {
		try {
			return await fetchPullRequestStackEntries(graphql, request, number);
		} catch (error) {
			if (isUnsupportedStackSchemaError(error)) {
				markUnsupported();
				return;
			}
			throw error;
		}
	}), discoveredByKey = new Map(), stackEquivalenceByCommitAndPr = new Map(), seenHydratedStackIds = new Set();
	for (let hydrated of hydratedStacks) {
		if (!hydrated) continue;
		if (hydrated.stackId) {
			if (seenHydratedStackIds.has(hydrated.stackId)) continue;
			seenHydratedStackIds.add(hydrated.stackId);
		}
		let sortedEntries = [...hydrated.entries].sort((left, right) => (typeof left.position == "number" ? left.position : 2 ** 53 - 1) - (typeof right.position == "number" ? right.position : 2 ** 53 - 1)), validEntries = [];
		for (let entry of sortedEntries) {
			let entryPr = entry.pullRequest;
			if (!entryPr) continue;
			entryPr.baseRepository?.nameWithOwner === repositoryName && entryPr.merged && checkedNumbers.add(entryPr.number);
			let mergeCommitOid = entryPr.mergeCommit?.oid;
			if (!entryPr.merged || entryPr.baseRepository?.nameWithOwner !== repositoryName || !mergeCommitOid || !comparisonOidSet.has(mergeCommitOid)) continue;
			validEntries.push(entryPr);
			let key = pullRequestKey(entryPr);
			discoveredByKey.has(key) || discoveredByKey.set(key, entryPr);
		}
		let entriesByMergeOid = new Map();
		for (let entryPr of validEntries) {
			let mergeCommitOid = entryPr.mergeCommit?.oid;
			if (!mergeCommitOid) continue;
			let keys = entriesByMergeOid.get(mergeCommitOid) ?? new Set();
			keys.add(pullRequestKey(entryPr)), entriesByMergeOid.set(mergeCommitOid, keys);
		}
		for (let [mergeCommitOid, keys] of entriesByMergeOid) if (!(keys.size <= 1)) for (let key of keys) {
			let mapKey = `${mergeCommitOid} ${key}`, existing = stackEquivalenceByCommitAndPr.get(mapKey);
			stackEquivalenceByCommitAndPr.set(mapKey, existing ? new Set([...existing, ...keys]) : keys);
		}
	}
	return {
		pullRequests: [...discoveredByKey.values()],
		stackEquivalenceByCommitAndPr,
		stackQuerySupported: nextStackQuerySupported
	};
}, DEFAULT_REQUEST_RETRIES = 3, DEFAULT_DO_NOT_RETRY_SET = new Set([
	400,
	401,
	403,
	404,
	410,
	422,
	451
]), DEFAULT_RETRY_AFTER_BASE_MS = 1e3, DEFAULT_MAX_RETRY_DELAY_MS = 6e4, TRANSIENT_GRAPHQL_ERROR_PATTERN = /Something went wrong while executing your query/, getErrorStatus = (error) => {
	if (typeof error != "object" || !error) return;
	let { status } = error;
	return typeof status == "number" && Number.isFinite(status) ? status : void 0;
}, getErrorHeaders = (error) => {
	let headers = error?.response?.headers;
	return typeof headers == "object" && headers ? headers : void 0;
}, isGraphqlRequest = (options) => options.method?.toUpperCase() === "POST" && typeof options.query == "string", isTransientGraphqlResponse = (response) => {
	let errors = response?.data?.errors;
	return !Array.isArray(errors) || errors.length === 0 ? !1 : errors.every((entry) => {
		let message = entry?.message;
		return typeof message == "string" && TRANSIENT_GRAPHQL_ERROR_PATTERN.test(message);
	});
}, buildAssetUploadUrl = (uploadUrl, name) => {
	let baseUrl = uploadUrl.replace(/\{[^}]*\}$/, ""), url = new URL(baseUrl);
	return url.searchParams.set("name", name), url.toString();
}, getMatchingAssetKeys = (name) => new Set([name.toLowerCase(), sanitizeReleaseAssetName(name).toLowerCase()]), listReleaseAssets = async (params) => {
	let requestOption = params.signal ? { request: { signal: params.signal } } : {}, firstPage = await params.octokit.request("GET /repos/{owner}/{repo}/releases/{release_id}/assets", {
		owner: params.owner,
		repo: params.repo,
		release_id: params.releaseId,
		per_page: 100,
		...requestOption
	}), assets = [...firstPage.data], nextUrl = getNextLinkUrl(firstPage.headers.link);
	for (; nextUrl;) {
		if (params.signal?.aborted) return assets;
		let nextPage = await params.octokit.request({
			method: "GET",
			url: nextUrl,
			...requestOption
		});
		assets.push(...nextPage.data), nextUrl = getNextLinkUrl(nextPage.headers.link);
	}
	return assets;
}, uploadGitHubReleaseAssets = async (params) => {
	let { assets, octokit, release, repository } = params;
	if (!release.uploadUrl) throw Error(`Release ${release.id} has no upload URL.`);
	let owner = repository.owner, repo = repository.name, releaseId = Number(release.id), uploadUrlTemplate = release.uploadUrl;
	await uploadSinglePhaseReleaseAssets({
		assets,
		isNewRelease: params.isNewRelease,
		concurrency: params.concurrency,
		maxRetries: params.maxRetries,
		retryBaseDelayMs: params.retryBaseDelayMs,
		signal: params.signal,
		logger: params.logger ?? noopLogger,
		sanitizeName: sanitizeReleaseAssetName,
		getMatchingKeys: getMatchingAssetKeys,
		listAssets: ({ signal }) => listReleaseAssets({
			octokit,
			owner,
			repo,
			releaseId,
			signal
		}),
		deleteAssetIgnoring404: async (assetId, signal) => {
			try {
				await octokit.request("DELETE /repos/{owner}/{repo}/releases/assets/{asset_id}", {
					owner,
					repo,
					asset_id: assetId,
					request: { signal }
				});
			} catch (error) {
				if (getErrorStatus(error) !== 404) throw error;
			}
		},
		uploadAsset: async ({ name, file, size, signal }) => {
			let fileStream = createReadStream(file);
			try {
				return await octokit.request({
					method: "POST",
					url: buildAssetUploadUrl(uploadUrlTemplate, name),
					data: Readable.toWeb(fileStream),
					headers: {
						"content-type": "application/octet-stream",
						"content-length": size
					},
					request: {
						retries: 0,
						...signal ? { signal } : {}
					}
				});
			} finally {
				fileStream.destroyed || fileStream.destroy();
			}
		},
		getRetryInfo: (error) => {
			let status = getErrorStatus(error), headers = getErrorHeaders(error);
			return {
				...status === void 0 ? {} : { status },
				...headers === void 0 ? {} : { headers }
			};
		}
	});
}, fetchGitHubRepositoryConfig = async (octokit, { repository, path, ref }) => {
	let target = `${repository.owner}/${repository.name}:${path}${ref ? `@${ref}` : ""}`, canonicalRef = ref ? stripBranchRefPrefix(ref) : void 0, fetchConfig = () => octokit.request("GET /repos/{owner}/{repo}/contents/{path}", {
		owner: repository.owner,
		repo: repository.name,
		path,
		...canonicalRef ? { ref: canonicalRef } : {},
		mediaType: { format: "raw" }
	}), response;
	try {
		response = await fetchConfig();
	} catch (error) {
		let status = getErrorStatus(error);
		if (status === 404) throw new ForgeHttpError(`Config file not found with error 404. (target: ${target})`, 404, {}, { cause: error });
		let message = `Failed to fetch config from repo: ${formatErrorMessage(error)}`;
		throw status === void 0 ? Error(message, { cause: error }) : new ForgeHttpError(message, status, {}, { cause: error });
	}
	let data = response.data;
	if (data == null) throw Error(`Fetched content is null, expected a file. (target: ${target})`);
	if (Array.isArray(data)) throw Error(`Fetched content is a directory (array), expected a file. (target: ${target})`);
	let contentType = response.headers?.["content-type"], isContentObject = typeof data == "object" && "content" in data;
	if (contentType && !contentType.startsWith("application/vnd.github.v3.raw") && !contentType.startsWith("text/plain") && !isContentObject) throw Error(`Fetched content has wrong content-type (${contentType}), expected a raw file. (target: ${target})`);
	if (typeof data == "string") return data;
	if (typeof data == "object") {
		let file = data;
		if ("type" in file && file.type !== "file") throw Error(`Fetched content has wrong type (${String(file.type)}), expected a file. (target: ${target})`);
		if (typeof file.content == "string") return file.encoding === "base64" ? decodeBase64Content(file.content) : file.content;
	}
	throw Error(`Fetched content is not a string. (target: ${target})`);
}, GitHubOctokitClient = Octokit.plugin(paginateRest, function(octokit) {
	octokit.hook.wrap("request", async (request, options) => {
		let retries = normalizeRetries(options.request.retries, DEFAULT_REQUEST_RETRIES), signal = options.request.signal, graphqlRequest = isGraphqlRequest(options);
		for (let attempt = 0;; attempt += 1) try {
			let response = await request(options);
			if (graphqlRequest && isTransientGraphqlResponse(response) && !signal?.aborted && attempt < retries) {
				let retryAfterMs = parseRetryAfterMs(getHeaderValue(response.headers, "retry-after"));
				if (retryAfterMs !== void 0 && retryAfterMs > DEFAULT_MAX_RETRY_DELAY_MS) return octokit.log.debug(`GitHub GraphQL transient error with retry delay ${retryAfterMs}ms exceeding max retry delay ${DEFAULT_MAX_RETRY_DELAY_MS}ms; not retrying.`), response;
				let delayMs = computeRetryDelayMs({
					attempt,
					retryAfterMs,
					baseDelayMs: DEFAULT_RETRY_AFTER_BASE_MS,
					maxDelayMs: DEFAULT_MAX_RETRY_DELAY_MS
				});
				octokit.log.debug(`GitHub GraphQL transient error; retrying in ${delayMs}ms (attempt ${attempt + 1}/${retries}).`), await waitWithAbort(delayMs, signal);
				continue;
			}
			return response;
		} catch (error) {
			if (signal?.aborted || isAbortError(error)) throw error;
			let status = getErrorStatus(error), errorHeaders = getErrorHeaders(error), rateLimitDelayMs = parseRateLimitDelayMs(errorHeaders, status), isRetryable403RateLimit = status === 403 && rateLimitDelayMs !== void 0;
			if (status === void 0 || status < 400 || DEFAULT_DO_NOT_RETRY_SET.has(status) && !isRetryable403RateLimit || attempt >= retries) throw error;
			if (rateLimitDelayMs !== void 0 && rateLimitDelayMs > DEFAULT_MAX_RETRY_DELAY_MS) throw octokit.log.debug(`GitHub request failed with status ${status} and rate-limit delay ${rateLimitDelayMs}ms exceeding max retry delay ${DEFAULT_MAX_RETRY_DELAY_MS}ms; not retrying.`), error;
			let delayMs = computeRetryDelayMs({
				attempt,
				retryAfterMs: rateLimitDelayMs,
				baseDelayMs: DEFAULT_RETRY_AFTER_BASE_MS,
				maxDelayMs: DEFAULT_MAX_RETRY_DELAY_MS
			});
			octokit.log.debug(`GitHub request failed with status ${status}; retrying in ${delayMs}ms (attempt ${attempt + 1}/${retries}).`), await waitWithAbort(delayMs, signal);
		}
	});
}), getGitHubHostedApiOrigin = (serverUrl) => {
	try {
		let server = new URL(serverUrl);
		if (server.protocol !== "https:" || server.port !== "" || trimTrailingSlashes(server.pathname) !== "") return;
		let hostname = server.hostname.toLowerCase();
		return hostname === "github.com" ? "https://api.github.com" : hostname.endsWith(".ghe.com") ? `https://api.${hostname}` : void 0;
	} catch {}
}, deriveEndpoints = (options) => {
	let serverUrl = trimTrailingSlashes(options.serverUrl ?? "https://github.com"), hostedApiOrigin = getGitHubHostedApiOrigin(serverUrl);
	return {
		serverUrl,
		apiUrl: trimTrailingSlashes(options.apiUrl ?? hostedApiOrigin ?? `${serverUrl}/api/v3`),
		graphqlUrl: trimTrailingSlashes(options.graphqlUrl ?? (hostedApiOrigin ? `${hostedApiOrigin}/graphql` : `${serverUrl}/api/graphql`))
	};
}, createGitHubOctokit = (options) => {
	if (!options.token.trim()) throw Error("GitHub authentication token is required");
	if (options.octokit) return options.octokit;
	let endpoints = deriveEndpoints(options), logger = options.logger ?? noopLogger;
	return new GitHubOctokitClient({
		auth: options.token,
		baseUrl: endpoints.apiUrl,
		log: {
			...logger,
			warn: logger.warning.bind(logger)
		},
		request: {
			fetch: options.fetch ?? globalThis.fetch,
			...options.requestAgent ? { agent: options.requestAgent } : {},
			...options.requestRetries === void 0 ? {} : { retries: options.requestRetries }
		}
	});
}, createGitHubGraphql = (octokit, graphqlUrl) => {
	let graphqlEndpoint = new URL(graphqlUrl), graphqlWithDefaults = octokit.graphql;
	return graphqlWithDefaults.defaults ? graphqlWithDefaults.defaults({
		baseUrl: graphqlEndpoint.origin,
		url: `${graphqlEndpoint.pathname}${graphqlEndpoint.search}`
	}) : octokit.graphql;
}, RELEASE_COUNT_LIMIT = 1e3, DEFAULT_CONCURRENCY = 5, GitHubAdapter = class {
	capabilities = {
		draftReleases: !0,
		releaseAssets: !0,
		releaseDiscussions: !0,
		linkedIssues: !0,
		issues: !0
	};
	serverUrl;
	apiUrl;
	graphqlUrl;
	octokit;
	graphql;
	logger;
	changedFilesConcurrency;
	contributorConcurrency;
	stackQuerySupported = void 0;
	constructor(options) {
		if (!options.token.trim()) throw Error("GitHub authentication token is required");
		let endpoints = deriveEndpoints(options);
		this.serverUrl = endpoints.serverUrl, this.apiUrl = endpoints.apiUrl, this.graphqlUrl = endpoints.graphqlUrl, this.logger = options.logger ?? noopLogger, this.changedFilesConcurrency = options.changedFilesConcurrency ?? DEFAULT_CONCURRENCY, this.contributorConcurrency = options.contributorConcurrency ?? DEFAULT_CONCURRENCY;
		for (let [name, value] of [["changedFilesConcurrency", this.changedFilesConcurrency], ["contributorConcurrency", this.contributorConcurrency]]) if (!Number.isSafeInteger(value) || value <= 0) throw Error(`${name} must be a positive safe integer`);
		this.octokit = createGitHubOctokit(options), this.graphql = options.graphql ?? createGitHubGraphql(this.octokit, this.graphqlUrl);
	}
	async listReleases({ repository }) {
		let releaseCount = 0;
		return (await this.octokit.paginate("GET /repos/{owner}/{repo}/releases", {
			owner: repository.owner,
			repo: repository.name,
			per_page: 100
		}, (response, done) => {
			let remaining = RELEASE_COUNT_LIMIT - releaseCount, page = response.data.slice(0, remaining);
			return (releaseCount += page.length) >= RELEASE_COUNT_LIMIT && done(), page;
		})).map(normalizeRelease);
	}
	async getReleaseByTag({ repository, tag }) {
		try {
			return normalizeRelease((await this.octokit.request("GET /repos/{owner}/{repo}/releases/tags/{tag}", {
				owner: repository.owner,
				repo: repository.name,
				tag
			})).data);
		} catch (error) {
			if (getErrorStatus(error) === 404) return;
			throw error;
		}
	}
	async getDefaultBranch(repository) {
		let rawBranch = (await this.octokit.request("GET /repos/{owner}/{repo}", {
			owner: repository.owner,
			repo: repository.name
		})).data.default_branch, branch = typeof rawBranch == "string" ? rawBranch.trim() : "";
		if (!branch) throw Error("GitHub returned a blank default branch");
		return branch;
	}
	async findChanges(params) {
		let { repository, comparison } = params, comparisonCommits = [], baseCommitDate;
		for await (let response of this.octokit.paginate.iterator("GET /repos/{owner}/{repo}/compare/{basehead}", {
			owner: repository.owner,
			repo: repository.name,
			basehead: `${comparison.baseRef}...${comparison.headRef}`,
			per_page: 100
		})) {
			let data = response.data;
			baseCommitDate ??= data.base_commit?.commit?.committer?.date ?? data.base_commit?.commit?.author?.date ?? void 0;
			for (let commit of data.commits) {
				let nodeId = commit.node_id?.trim();
				comparisonCommits.push({
					sha: commit.sha,
					...nodeId ? { nodeId } : {}
				});
			}
		}
		let effectiveSince = params.since ?? baseCommitDate;
		if (comparisonCommits.length === 0) {
			let issues = params.includeIssues ? await findGitHubClosedIssues({
				graphql: this.graphql,
				logger: this.logger,
				request: params,
				since: effectiveSince
			}) : void 0;
			return createEmptyChangeSet({
				includeIssues: params.includeIssues,
				issues
			});
		}
		let comparisonOids = comparisonCommits.map((commit) => commit.sha), commitsByOid = await hydrateGitHubComparisonCommits({
			graphql: this.graphql,
			request: params,
			comparisonCommits,
			concurrency: DEFAULT_CONCURRENCY
		}), missingOids = comparisonOids.filter((oid) => !commitsByOid.has(oid));
		if (missingOids.length > 0) throw Error(`GitHub GraphQL did not return data for ${missingOids.length} comparison commits: ${missingOids.join(", ")}`);
		let orderedGraphCommits = comparisonOids.map((oid) => commitsByOid.get(oid)), comparisonOidSet = new Set(comparisonOids), repositoryName = `${repository.owner}/${repository.name}`, isBranchRef = comparison.headRef.startsWith("refs/heads/"), isPullRequestRef = comparison.headRef.startsWith("refs/pull/"), emptyAssociationsCanBeClassifiedAsUnassociated = !1, matchingRecentPullRequests = [], stackPullRequests = [], checkedStackPullRequestNumbers = new Set();
		if (isPullRequestRef) {
			this.logger.debug(`Skipping recent pull request recovery for ephemeral ref ${comparison.headRef}.`);
			let initialStackDiscovery = await this.discoverStackPullRequests({
				request: params,
				comparisonOidSet,
				pullRequests: this.collectRepositoryMergedPullRequests(orderedGraphCommits, repositoryName),
				checkedNumbers: checkedStackPullRequestNumbers
			});
			stackPullRequests.push(...initialStackDiscovery.pullRequests);
		} else {
			let baseRefName = isBranchRef ? stripBranchRefPrefix(comparison.headRef) : null;
			this.logger.debug(`Checking the 5 most recently updated merged pull requests${baseRefName ? ` targeting ${baseRefName}` : ""} for delayed commit associations.`), matchingRecentPullRequests = await findMatchingRecentMergedPullRequests({
				graphql: this.graphql,
				request: params,
				comparisonOids: comparisonOidSet,
				baseRefName
			});
			let initialStackDiscovery = await this.discoverStackPullRequests({
				request: params,
				comparisonOidSet,
				pullRequests: [...this.collectRepositoryMergedPullRequests(orderedGraphCommits, repositoryName), ...matchingRecentPullRequests],
				checkedNumbers: checkedStackPullRequestNumbers
			});
			stackPullRequests.push(...initialStackDiscovery.pullRequests);
			let contradictoryAssociations = findContradictoryCommitAssociations(matchingRecentPullRequests, commitsByOid, initialStackDiscovery.stackEquivalenceByCommitAndPr);
			this.logger.debug(`Recent pull request check matched ${matchingRecentPullRequests.length} pull request${matchingRecentPullRequests.length === 1 ? "" : "s"} in the comparison and found ${contradictoryAssociations.length} contradictory merge commit association${contradictoryAssociations.length === 1 ? "" : "s"}.`);
			let commitsWithEmptyAssociations = orderedGraphCommits.filter((commit) => !hasPullRequestAssociation(commit)), refreshedAssociations = !1;
			if (contradictoryAssociations.length === 0 ? params.includeCommits && matchingRecentPullRequests.length > 0 && commitsWithEmptyAssociations.length > 0 ? (refreshedAssociations = !0, emptyAssociationsCanBeClassifiedAsUnassociated = await performFinalAssociationRefresh({
				graphql: this.graphql,
				logger: this.logger,
				request: params,
				commits: commitsWithEmptyAssociations,
				reason: "Recent merged pull requests and empty commit associations were returned together."
			})) : (emptyAssociationsCanBeClassifiedAsUnassociated = !0, this.logger.debug("The recent pull request check found no contradictory or unsettled commit associations; empty associations can be classified as unassociated.")) : params.includeCommits ? (refreshedAssociations = !0, emptyAssociationsCanBeClassifiedAsUnassociated = await waitForCommitAssociations({
				graphql: this.graphql,
				logger: this.logger,
				request: params,
				commits: orderedGraphCommits,
				contradictoryAssociations
			})) : this.logger.debug("Skipping commit association polling because individual commits are disabled."), refreshedAssociations) {
				let postRefreshStackDiscovery = await this.discoverStackPullRequests({
					request: params,
					comparisonOidSet,
					pullRequests: this.collectRepositoryMergedPullRequests(orderedGraphCommits, repositoryName),
					checkedNumbers: checkedStackPullRequestNumbers
				});
				stackPullRequests.push(...postRefreshStackDiscovery.pullRequests);
			}
		}
		let initiallyEmptyCommitOids = new Set(orderedGraphCommits.filter((commit) => !hasPullRequestAssociation(commit)).map((commit) => commit.oid));
		mergeStackPullRequestAssociations(commitsByOid, stackPullRequests), isPullRequestRef || backfillRecentPullRequestAssociations(commitsByOid, matchingRecentPullRequests, initiallyEmptyCommitOids);
		let pullRequestsByKey = new Map(), mergePullRequest = (pullRequest, { preferIncoming = !1 } = {}) => {
			let key = pullRequestKey(pullRequest), existing = pullRequestsByKey.get(key);
			pullRequestsByKey.set(key, existing ? mergeGraphPullRequest(existing, pullRequest, preferIncoming) : pullRequest);
		};
		for (let commit of orderedGraphCommits) for (let pullRequest of commit.associatedPullRequests?.nodes ?? []) pullRequest && mergePullRequest(pullRequest);
		for (let pullRequest of stackPullRequests) mergePullRequest(pullRequest, { preferIncoming: !0 });
		for (let pullRequest of matchingRecentPullRequests) mergePullRequest(pullRequest, { preferIncoming: !0 });
		let graphPullRequests = [...pullRequestsByKey.values()].filter((pullRequest) => pullRequest.baseRepository?.nameWithOwner === repositoryName && pullRequest.merged), commits = orderedGraphCommits.map(normalizeCommit);
		if (emptyAssociationsCanBeClassifiedAsUnassociated) {
			let directCommitCount = 0;
			for (let commit of commits) commit.associationStatus === "unresolved" && (commit.associationStatus = "unassociated", directCommitCount += 1);
			this.logger.debug(`Classified ${directCommitCount} commit${directCommitCount === 1 ? "" : "s"} with empty pull request associations as unassociated.`);
		}
		let [changedFiles, linkedIssues, { newContributorLogins, newCommitContributors }, issues] = await Promise.all([
			params.includeChangedFiles ? loadGitHubChangedFiles({
				graphql: this.graphql,
				repository,
				pullRequests: graphPullRequests,
				concurrency: this.changedFilesConcurrency
			}) : Promise.resolve(new Map()),
			params.includeLinkedIssues ? loadGitHubLinkedIssues({
				graphql: this.graphql,
				logger: this.logger,
				repository,
				pullRequests: graphPullRequests,
				withIssueBody: params.issueFields?.body ?? !0,
				concurrency: DEFAULT_CONCURRENCY
			}) : Promise.resolve(new Map()),
			params.includeNewContributors ? findGitHubNewContributors({
				graphql: this.graphql,
				octokit: this.octokit,
				logger: this.logger,
				concurrency: this.contributorConcurrency,
				request: params,
				pullRequests: graphPullRequests,
				commits
			}) : Promise.resolve({
				newContributorLogins: new Set(),
				newCommitContributors: []
			}),
			params.includeIssues ? findGitHubClosedIssues({
				graphql: this.graphql,
				logger: this.logger,
				request: params,
				since: effectiveSince
			}) : Promise.resolve(void 0)
		]);
		return {
			commits,
			pullRequests: graphPullRequests.map((pullRequest) => ({
				...normalizePullRequest(pullRequest),
				...params.includeChangedFiles ? { changedFiles: changedFiles.get(pullRequest.number) ?? [] } : {},
				...params.includeLinkedIssues ? { linkedIssues: linkedIssues.get(pullRequest.number) ?? [] } : {}
			})),
			...params.includeIssues ? { issues: issues ?? [] } : {},
			newContributorLogins,
			newCommitContributors
		};
	}
	collectRepositoryMergedPullRequests(commits, repositoryName) {
		let pullRequests = [];
		for (let commit of commits) for (let pullRequest of commit.associatedPullRequests?.nodes ?? []) pullRequest && pullRequest.baseRepository?.nameWithOwner === repositoryName && pullRequest.merged && pullRequests.push(pullRequest);
		return pullRequests;
	}
	async discoverStackPullRequests(params) {
		let result = await discoverGitHubPullRequestStacks({
			graphql: this.graphql,
			logger: this.logger,
			request: params.request,
			comparisonOidSet: params.comparisonOidSet,
			pullRequests: params.pullRequests,
			checkedNumbers: params.checkedNumbers,
			concurrency: DEFAULT_CONCURRENCY,
			stackQuerySupported: this.stackQuerySupported
		});
		return this.stackQuerySupported = result.stackQuerySupported, result;
	}
	async getPullRequest({ repository, number }) {
		let response = await this.octokit.request("GET /repos/{owner}/{repo}/pulls/{pull_number}", {
			owner: repository.owner,
			repo: repository.name,
			pull_number: number
		});
		return validatePullRequestMetadata({
			label: `Pull request #${number}`,
			number,
			title: response.data.title,
			baseRefName: response.data.base?.ref,
			baseFieldLabel: "base branch",
			labels: response.data.labels
		});
	}
	async resolveCommitish({ repository, commitish }) {
		if (commitish.startsWith("refs/heads/")) return stripBranchRefPrefix(commitish);
		if (commitish.startsWith("refs/tags/")) try {
			return await this.resolveObject(repository, `${commitish}^{commit}`);
		} catch {
			return this.logger.warning(`GitHub could not resolve ${commitish} to a commit SHA. Release Drafter will use the default branch.`), "";
		}
		if (commitish.startsWith("refs/pull/")) {
			let match = /^refs\/pull\/(\d+)\/(head|merge)$/.exec(commitish);
			if (!match) return this.logger.warning(`${commitish} is not a supported pull request ref. Release Drafter will use the default branch.`), "";
			try {
				let pullRequest = (await this.graphql(ResolvePullRequestCommitishDocument.toString(), {
					name: repository.name,
					owner: repository.owner,
					number: Number(match[1])
				})).repository?.pullRequest, oid = match[2] === "head" ? pullRequest?.headRefOid : pullRequest?.potentialMergeCommit?.oid ?? pullRequest?.mergeCommit?.oid;
				if (!oid) throw Error(`Pull request #${match[1]} does not have a ${match[2]} commit`);
				return oid;
			} catch {
				return this.logger.warning(`GitHub could not resolve ${commitish} to a commit SHA. Release Drafter will use the default branch.`), "";
			}
		}
		return commitish;
	}
	async resolveObject(repository, expression) {
		let data = await this.graphql(ResolveCommitishDocument.toString(), {
			name: repository.name,
			owner: repository.owner,
			expression
		});
		if (data.repository?.object?.__typename !== "Commit" || !data.repository.object.oid) throw Error(`${expression} does not point to a commit`);
		return data.repository.object.oid;
	}
	async createRelease({ repository, payload }) {
		let discussionCategoryName = this.toDiscussionCategoryName(payload);
		return normalizeRelease((await this.octokit.request("POST /repos/{owner}/{repo}/releases", {
			owner: repository.owner,
			repo: repository.name,
			body: payload.body,
			draft: payload.draft,
			prerelease: payload.prerelease,
			make_latest: this.toMakeLatest(payload),
			...discussionCategoryName ? { discussion_category_name: discussionCategoryName } : {},
			name: payload.name,
			tag_name: payload.tag,
			target_commitish: payload.targetCommitish
		})).data);
	}
	async updateRelease({ repository, release, payload }) {
		let discussionCategoryName = this.toDiscussionCategoryName(payload), releaseName = payload.name || release.name;
		return normalizeRelease((await this.octokit.request("PATCH /repos/{owner}/{repo}/releases/{release_id}", {
			owner: repository.owner,
			repo: repository.name,
			release_id: Number(release.id),
			body: payload.body,
			draft: payload.draft,
			prerelease: payload.prerelease,
			make_latest: this.toMakeLatest(payload),
			...discussionCategoryName ? { discussion_category_name: discussionCategoryName } : {},
			...releaseName ? { name: releaseName } : {},
			...payload.tag || release.tagName ? { tag_name: payload.tag || release.tagName } : {},
			...payload.targetCommitish ? { target_commitish: payload.targetCommitish } : {}
		})).data);
	}
	async uploadReleaseAssets(params) {
		await uploadGitHubReleaseAssets({
			...params,
			octokit: this.octokit,
			logger: this.logger
		});
	}
	toMakeLatest(payload) {
		return payload.prerelease ? "false" : payload.makeLatest === "legacy" ? "legacy" : payload.makeLatest ? "true" : "false";
	}
	toDiscussionCategoryName(payload) {
		let categoryName = payload.discussionCategoryName?.trim();
		if (categoryName && !payload.draft) return categoryName;
	}
	getRepositoryConfig(request) {
		return fetchGitHubRepositoryConfig(this.octokit, request);
	}
}, createGitHubAdapter = (options) => new GitHubAdapter(options);
export { fetchGitHubRepositoryConfig as a, deriveEndpoints as i, createGitHubGraphql as n, findGitHubPullRequestChangedFiles as o, createGitHubOctokit as r, recoverPartialGraphqlData as s, createGitHubAdapter as t };
