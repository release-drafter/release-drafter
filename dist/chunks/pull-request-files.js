// packages/core/src/adapter/pagination.ts
var mapConcurrent = async (inputs, concurrency, callback) => {
	if (!Number.isSafeInteger(concurrency) || concurrency <= 0) throw Error("Concurrency must be a positive safe integer");
	let outputs = [], next = 0, workers = Array.from({ length: Math.min(concurrency, inputs.length) }, async () => {
		for (; next < inputs.length;) {
			let index = next;
			next += 1, outputs[index] = await callback(inputs[index], index);
		}
	});
	return await Promise.all(workers), outputs;
}, TypedDocumentString = class extends String {
	__apiType;
	value;
	__meta__;
	constructor(value, __meta__) {
		super(value), this.value = value, this.__meta__ = __meta__;
	}
	toString() {
		return this.value;
	}
}, FindClosedIssuesDocument = new TypedDocumentString("\n    query findClosedIssues($name: String!, $owner: String!, $cursor: String, $limit: Int!, $since: DateTime, $withIssueBody: Boolean!, $withIssueURL: Boolean!) {\n  repository(name: $name, owner: $owner) {\n    issues(\n      states: [CLOSED]\n      filterBy: { since: $since }\n      orderBy: { field: UPDATED_AT, direction: DESC }\n      first: $limit\n      after: $cursor\n    ) {\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      nodes {\n        number\n        title\n        body @include(if: $withIssueBody)\n        url @include(if: $withIssueURL)\n        createdAt\n        closedAt\n        stateReason\n        author {\n          __typename\n          login\n          url\n        }\n        labels(first: 100) {\n          nodes {\n            name\n          }\n        }\n      }\n    }\n  }\n}\n    "), FindPullRequestChangedFilesDocument = new TypedDocumentString("\n    query findPullRequestChangedFiles($name: String!, $owner: String!, $number: Int!, $cursor: String) {\n  repository(name: $name, owner: $owner) {\n    pullRequest(number: $number) {\n      files(first: 100, after: $cursor) {\n        pageInfo {\n          hasNextPage\n          endCursor\n        }\n        nodes {\n          path\n        }\n      }\n    }\n  }\n}\n    "), FindPullRequestLinkedIssuesDocument = new TypedDocumentString("\n    query findPullRequestLinkedIssues($name: String!, $owner: String!, $number: Int!, $cursor: String, $withIssueBody: Boolean!) {\n  repository(name: $name, owner: $owner) {\n    pullRequest(number: $number) {\n      closingIssuesReferences(first: 100, after: $cursor) {\n        pageInfo {\n          hasNextPage\n          endCursor\n        }\n        nodes {\n          number\n          title\n          url\n          body @include(if: $withIssueBody)\n          createdAt\n          closedAt\n          repository {\n            nameWithOwner\n          }\n          author {\n            __typename\n            login\n            url\n          }\n          labels(first: 100) {\n            nodes {\n              name\n            }\n          }\n        }\n      }\n    }\n  }\n}\n    "), FindPullRequestStackDocument = new TypedDocumentString("\n    query findPullRequestStack($owner: String!, $name: String!, $number: Int!, $cursor: String, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {\n  repository(owner: $owner, name: $name) {\n    pullRequest(number: $number) {\n      stack {\n        id\n        entries(first: 100, after: $cursor) {\n          pageInfo {\n            hasNextPage\n            endCursor\n          }\n          nodes {\n            position\n            pullRequest {\n              ...AdapterPullRequestFields\n              mergeCommit {\n                oid\n              }\n            }\n          }\n        }\n      }\n    }\n  }\n}\n    fragment AdapterPullRequestFields on PullRequest {\n  title\n  number\n  url @include(if: $withPullRequestURL)\n  body @include(if: $withPullRequestBody)\n  author {\n    __typename\n    login\n    url\n  }\n  baseRepository {\n    nameWithOwner\n  }\n  isCrossRepository\n  mergedAt\n  labels(first: 100) {\n    nodes {\n      name\n    }\n  }\n  merged\n  baseRefName @include(if: $withBaseRefName)\n  headRefName @include(if: $withHeadRefName)\n}"), FindRecentMergedPullRequestsDocument = new TypedDocumentString("\n    query findRecentMergedPullRequests($name: String!, $owner: String!, $baseRefName: String, $limit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {\n  repository(name: $name, owner: $owner) {\n    pullRequests(\n      states: [MERGED]\n      baseRefName: $baseRefName\n      orderBy: { field: UPDATED_AT, direction: DESC }\n      first: $limit\n    ) {\n      nodes {\n        ...AdapterPullRequestFields\n        mergeCommit {\n          oid\n        }\n      }\n    }\n  }\n}\n    fragment AdapterPullRequestFields on PullRequest {\n  title\n  number\n  url @include(if: $withPullRequestURL)\n  body @include(if: $withPullRequestBody)\n  author {\n    __typename\n    login\n    url\n  }\n  baseRepository {\n    nameWithOwner\n  }\n  isCrossRepository\n  mergedAt\n  labels(first: 100) {\n    nodes {\n      name\n    }\n  }\n  merged\n  baseRefName @include(if: $withBaseRefName)\n  headRefName @include(if: $withHeadRefName)\n}"), HydrateComparisonCommitsByIdsDocument = new TypedDocumentString("\n    query hydrateComparisonCommitsByIds($ids: [ID!]!, $pullRequestLimit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {\n  nodes(ids: $ids) {\n    __typename\n    ...AdapterCommitFields\n  }\n}\n    fragment AdapterCommitFields on Commit {\n  id\n  oid\n  url\n  authoredDate\n  committedDate\n  message\n  parents {\n    totalCount\n  }\n  author {\n    name\n    email\n    avatarUrl\n    user {\n      __typename\n      login\n      url\n    }\n  }\n  authors(first: 100) {\n    nodes {\n      name\n      email\n      avatarUrl\n      user {\n        __typename\n        login\n        url\n      }\n    }\n  }\n  associatedPullRequests(first: $pullRequestLimit) {\n    totalCount\n    nodes {\n      ...AdapterPullRequestFields\n    }\n  }\n}\nfragment AdapterPullRequestFields on PullRequest {\n  title\n  number\n  url @include(if: $withPullRequestURL)\n  body @include(if: $withPullRequestBody)\n  author {\n    __typename\n    login\n    url\n  }\n  baseRepository {\n    nameWithOwner\n  }\n  isCrossRepository\n  mergedAt\n  labels(first: 100) {\n    nodes {\n      name\n    }\n  }\n  merged\n  baseRefName @include(if: $withBaseRefName)\n  headRefName @include(if: $withHeadRefName)\n}"), HydrateComparisonCommitsDocument = new TypedDocumentString("\n    query hydrateComparisonCommits($name: String!, $owner: String!, $headRef: String!, $cursor: String, $historyLimit: Int!, $pullRequestLimit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {\n  repository(name: $name, owner: $owner) {\n    object(expression: $headRef) {\n      __typename\n      ... on Commit {\n        history(first: $historyLimit, after: $cursor) {\n          pageInfo {\n            hasNextPage\n            endCursor\n          }\n          nodes {\n            ...AdapterCommitFields\n          }\n        }\n      }\n    }\n  }\n}\n    fragment AdapterCommitFields on Commit {\n  id\n  oid\n  url\n  authoredDate\n  committedDate\n  message\n  parents {\n    totalCount\n  }\n  author {\n    name\n    email\n    avatarUrl\n    user {\n      __typename\n      login\n      url\n    }\n  }\n  authors(first: 100) {\n    nodes {\n      name\n      email\n      avatarUrl\n      user {\n        __typename\n        login\n        url\n      }\n    }\n  }\n  associatedPullRequests(first: $pullRequestLimit) {\n    totalCount\n    nodes {\n      ...AdapterPullRequestFields\n    }\n  }\n}\nfragment AdapterPullRequestFields on PullRequest {\n  title\n  number\n  url @include(if: $withPullRequestURL)\n  body @include(if: $withPullRequestBody)\n  author {\n    __typename\n    login\n    url\n  }\n  baseRepository {\n    nameWithOwner\n  }\n  isCrossRepository\n  mergedAt\n  labels(first: 100) {\n    nodes {\n      name\n    }\n  }\n  merged\n  baseRefName @include(if: $withBaseRefName)\n  headRefName @include(if: $withHeadRefName)\n}"), PollCommitAssociationsDocument = new TypedDocumentString("\n    query pollCommitAssociations($ids: [ID!]!, $pullRequestLimit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {\n  nodes(ids: $ids) {\n    ... on Commit {\n      id\n      associatedPullRequests(first: $pullRequestLimit) {\n        totalCount\n        nodes {\n          ...AdapterPullRequestFields\n          mergeCommit {\n            oid\n          }\n        }\n      }\n    }\n  }\n}\n    fragment AdapterPullRequestFields on PullRequest {\n  title\n  number\n  url @include(if: $withPullRequestURL)\n  body @include(if: $withPullRequestBody)\n  author {\n    __typename\n    login\n    url\n  }\n  baseRepository {\n    nameWithOwner\n  }\n  isCrossRepository\n  mergedAt\n  labels(first: 100) {\n    nodes {\n      name\n    }\n  }\n  merged\n  baseRefName @include(if: $withBaseRefName)\n  headRefName @include(if: $withHeadRefName)\n}"), ResolveCommitishDocument = new TypedDocumentString("\n    query resolveCommitish($name: String!, $owner: String!, $expression: String!) {\n  repository(name: $name, owner: $owner) {\n    object(expression: $expression) {\n      __typename\n      oid\n    }\n  }\n}\n    "), ResolvePullRequestCommitishDocument = new TypedDocumentString("\n    query resolvePullRequestCommitish($name: String!, $owner: String!, $number: Int!) {\n  repository(name: $name, owner: $owner) {\n    pullRequest(number: $number) {\n      headRefOid\n      mergeCommit {\n        oid\n      }\n      potentialMergeCommit {\n        oid\n      }\n    }\n  }\n}\n    "), GRAPHQL_NODE_LIMIT_BUDGET = 45e4, chunkItems = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, index * size + size)), toPullRequestFieldVariables = (fields) => ({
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
	let { repository, pullRequests, batchSize, concurrency, resource, fetchFirstPageBatch, fetchRemainingPages } = params;
	if (pullRequests.length === 0) return new Map();
	let keyFor = (number) => `${repository.owner}/${repository.name}#${number}`, firstPages = (await mapConcurrent(chunkItems(pullRequests.map((pullRequest) => pullRequest.number), batchSize), concurrency, fetchFirstPageBatch)).flat(), results = new Map(), paginated = [];
	for (let page of firstPages) page.nextCursor ? paginated.push({
		number: page.number,
		items: page.items,
		nextCursor: page.nextCursor
	}) : results.set(keyFor(page.number), page.items);
	if (paginated.length > 0) {
		let remaining = await mapConcurrent(paginated, concurrency, async ({ number, items, nextCursor }) => {
			try {
				let moreItems = await fetchRemainingPages(number, nextCursor);
				return [keyFor(number), [...items, ...moreItems]];
			} catch (error) {
				throw wrapPullRequestResourceError(resource, [number], error);
			}
		});
		for (let [key, items] of remaining) results.set(key, items);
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
	repository: params.repository,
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
});
export { PollCommitAssociationsDocument as _, wrapPullRequestResourceError as a, mapConcurrent as b, chunkItems as c, FindClosedIssuesDocument as d, FindPullRequestLinkedIssuesDocument as f, HydrateComparisonCommitsDocument as g, HydrateComparisonCommitsByIdsDocument as h, loadPullRequestConnection as i, recoverPartialGraphqlData as l, FindRecentMergedPullRequestsDocument as m, loadGitHubChangedFiles as n, GRAPHQL_NODE_LIMIT_BUDGET as o, FindPullRequestStackDocument as p, findErroredPullRequestNumbers as r, buildBatchedPullRequestQuery as s, findGitHubPullRequestChangedFiles as t, toPullRequestFieldVariables as u, ResolveCommitishDocument as v, ResolvePullRequestCommitishDocument as y };
