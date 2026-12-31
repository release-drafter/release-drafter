import { n as Octokit, t as paginateRest } from "./vendor.js";
import { S as stripBranchRefPrefix, X as formatErrorMessage, c as normalizeRetries, d as waitWithAbort, f as getHeaderValue, h as noopLogger, i as computeRetryDelayMs, l as parseRateLimitDelayMs, m as decodeBase64Content, n as ForgeHttpError, o as isAbortError, s as normalizeDelayMs, t as mapConcurrent, u as parseRetryAfterMs, w as trimTrailingSlashes } from "./core.js";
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
	let keyFor = (number) => `${repository.owner}/${repository.name}#${number}`, chunks = chunkItems(pullRequests.map((pullRequest) => pullRequest.number), batchSize), firstPages = (await mapConcurrent(chunks, concurrency, fetchFirstPageBatch)).flat(), results = new Map(), paginated = [];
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
}), DEFAULT_REQUEST_RETRIES = 3, DEFAULT_DO_NOT_RETRY = [
	400,
	401,
	403,
	404,
	410,
	422,
	451
], DEFAULT_RETRY_AFTER_BASE_MS = 1e3, DEFAULT_MAX_RETRY_DELAY_MS = 6e4, TRANSIENT_GRAPHQL_ERROR_PATTERN = /Something went wrong while executing your query/, getErrorStatus = (error) => {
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
		let status = typeof error == "object" && error && "status" in error && typeof error.status == "number" ? error.status : void 0;
		if (status === 404) throw new ForgeHttpError(`Config file not found with error 404. (target: ${target})`, 404, {}, { cause: error });
		let message = `Failed to fetch config from repo: ${formatErrorMessage(error)}`;
		throw status === void 0 ? Error(message, { cause: error }) : new ForgeHttpError(message, status, {}, { cause: error });
	}
	if (response.data == null) throw Error(`Fetched content is null, expected a file. (target: ${target})`);
	if (Array.isArray(response.data)) throw Error(`Fetched content is a directory (array), expected a file. (target: ${target})`);
	let contentType = response.headers?.["content-type"], isContentObject = typeof response.data == "object" && response.data !== null && !Array.isArray(response.data) && "content" in response.data;
	if (contentType && !contentType.startsWith("application/vnd.github.v3.raw") && !contentType.startsWith("text/plain") && !isContentObject) throw Error(`Fetched content has wrong content-type (${contentType}), expected a raw file. (target: ${target})`);
	if (typeof response.data == "string") return response.data;
	if ("type" in response.data && response.data.type !== "file") throw Error(`Fetched content has wrong type (${response.data.type}), expected a file. (target: ${target})`);
	if ("content" in response.data && typeof response.data.content == "string") return response.data.encoding === "base64" ? decodeBase64Content(response.data.content) : response.data.content;
	throw Error(`Fetched content is not a string. (target: ${target})`);
}, GitHubOctokitClient = Octokit.plugin(paginateRest, function(octokit, octokitOptions) {
	let retryOptions = octokitOptions.retry;
	if (retryOptions?.enabled === !1) return;
	let defaultRetries = normalizeRetries(retryOptions?.retries, DEFAULT_REQUEST_RETRIES), allowRateLimited403 = retryOptions?.doNotRetry === void 0, doNotRetry = new Set(retryOptions?.doNotRetry ?? DEFAULT_DO_NOT_RETRY), baseDelayMs = normalizeDelayMs(retryOptions?.retryAfterBaseValue, DEFAULT_RETRY_AFTER_BASE_MS), maxDelayMs = normalizeDelayMs(retryOptions?.maxRetryDelayMs, DEFAULT_MAX_RETRY_DELAY_MS);
	octokit.hook.wrap("request", async (request, options) => {
		let retries = normalizeRetries(options.request?.retries, defaultRetries), signal = options.request?.signal, graphqlRequest = isGraphqlRequest(options);
		for (let attempt = 0;; attempt += 1) try {
			let response = await request(options);
			if (graphqlRequest && isTransientGraphqlResponse(response) && !signal?.aborted && attempt < retries) {
				let retryAfterMs = parseRetryAfterMs(getHeaderValue(response.headers, "retry-after"));
				if (retryAfterMs !== void 0 && retryAfterMs > maxDelayMs) return octokit.log.debug(`GitHub GraphQL transient error with retry delay ${retryAfterMs}ms exceeding max retry delay ${maxDelayMs}ms; not retrying.`), response;
				let delayMs = computeRetryDelayMs({
					attempt,
					retryAfterMs,
					baseDelayMs,
					maxDelayMs
				});
				octokit.log.debug(`GitHub GraphQL transient error; retrying in ${delayMs}ms (attempt ${attempt + 1}/${retries}).`), await waitWithAbort(delayMs, signal);
				continue;
			}
			return response;
		} catch (error) {
			if (signal?.aborted || isAbortError(error)) throw error;
			let status = getErrorStatus(error), errorHeaders = getErrorHeaders(error), rateLimitDelayMs = parseRateLimitDelayMs(errorHeaders, status), isRetryable403RateLimit = allowRateLimited403 && status === 403 && rateLimitDelayMs !== void 0;
			if (status === void 0 || status < 400 || doNotRetry.has(status) && !isRetryable403RateLimit || attempt >= retries) throw error;
			if (rateLimitDelayMs !== void 0 && rateLimitDelayMs > maxDelayMs) throw octokit.log.debug(`GitHub request failed with status ${status} and rate-limit delay ${rateLimitDelayMs}ms exceeding max retry delay ${maxDelayMs}ms; not retrying.`), error;
			let delayMs = computeRetryDelayMs({
				attempt,
				retryAfterMs: rateLimitDelayMs,
				baseDelayMs,
				maxDelayMs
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
	if (!options.token?.trim()) throw Error("GitHub authentication token is required");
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
	let graphqlEndpoint = new URL(graphqlUrl);
	return octokit.graphql.defaults ? octokit.graphql.defaults({
		baseUrl: graphqlEndpoint.origin,
		url: `${graphqlEndpoint.pathname}${graphqlEndpoint.search}`
	}) : octokit.graphql;
};
export { PollCommitAssociationsDocument as C, HydrateComparisonCommitsDocument as S, ResolvePullRequestCommitishDocument as T, FindClosedIssuesDocument as _, getErrorHeaders as a, FindRecentMergedPullRequestsDocument as b, loadGitHubChangedFiles as c, wrapPullRequestResourceError as d, GRAPHQL_NODE_LIMIT_BUDGET as f, toPullRequestFieldVariables as g, recoverPartialGraphqlData as h, fetchGitHubRepositoryConfig as i, findErroredPullRequestNumbers as l, chunkItems as m, createGitHubOctokit as n, getErrorStatus as o, buildBatchedPullRequestQuery as p, deriveEndpoints as r, findGitHubPullRequestChangedFiles as s, createGitHubGraphql as t, loadPullRequestConnection as u, FindPullRequestLinkedIssuesDocument as v, ResolveCommitishDocument as w, HydrateComparisonCommitsByIdsDocument as x, FindPullRequestStackDocument as y };
