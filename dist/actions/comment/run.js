import { $ as computeDefaultValueMorph, Ct as setFailed, F as freeze, J as addMorphErrs, K as Traversal, P as failsWith, R as receiverOf, St as info, at as missingTextOf, dt as setOwnValue, et as copyOf, gt as transformsValid, ht as transformedInApply, j as failsIn, lt as runtimeConfig, nt as failsVal, rt as keepOwn, x as applyNodeErrors, z as siteOf } from "../../chunks/vendor.js";
import { C as createrp4f0d09qbxa5, J as formatErrorMessage } from "../../chunks/core.js";
import { D as union70lvwf156dqqyApply, E as union70lvwf156dqqyAllows, O as union70lvwf156dqqyNode, a as actionLogger, c as getGitHubGraphql, f as defineActionInputNames, h as actionBooleanSchema, k as union70lvwf156dqqyTransform, l as getGitHubOctokit, m as writeActionOutputs, p as parseActionInputs, u as getRepository, v as sharedActionInputDefinition, y as intersectionva77sf1b4nkweAllows } from "../../chunks/gh-actions.js";
import { n as createfmjhk61m0t5wa, r as apply1h50d5w1il1ihl } from "../../chunks/shared.js";
// \0~arktype/receive1lml3aw1w7afa2
var receive1lml3aw1w7afa2 = receiverOf("5u706g0u"), defaultabuxgn14bkvkh = computeDefaultValueMorph("dry-run", createfmjhk61m0t5wa(apply1h50d5w1il1ihl, union70lvwf156dqqyNode), !1, {
	alters: !0,
	ctxMorph: !0,
	tfs: !0
}), intersection1om7fmd0dtmot2Allows = (data, ctx) => typeof data == "string" ? data.length >= 1 || !failsWith(ctx, data, "minLength", "non-empty", "Missing required input 'tag-name'.") : !failsWith(ctx, data, "domain", "a string", "Missing required input 'tag-name'."), intersectionils3g60n32bdeR1 = { m: siteOf("required", "a string", "Unable to find a token. Please see input 'token'.") }, intersectionils3g60n32bdeR3 = { m: siteOf("required", "a string", "Missing required input 'tag-name'.") }, intersectionils3g60n32bdeR8 = defaultabuxgn14bkvkh, intersectionils3g60n32bdeApply = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersectionva77sf1b4nkweAllows, data, "token", ...missingTextOf(intersectionils3g60n32bdeR1.m)) && (!("pull-requests" in data) || typeof data["pull-requests"] == "string" || !!ctx?._e && !failsVal(ctx, data, "pull-requests", "domain", "a string")) && (!("issues" in data) || typeof data.issues == "string" || !!ctx?._e && !failsVal(ctx, data, "issues", "domain", "a string")) && !failsIn(ctx, intersection1om7fmd0dtmot2Allows, data, "tag-name", ...missingTextOf(intersectionils3g60n32bdeR3.m)) && (!("release-url" in data) || typeof data["release-url"] == "string" || !!ctx?._e && !failsVal(ctx, data, "release-url", "domain", "a string")) && (!("comment-template" in data) || typeof data["comment-template"] == "string" || !!ctx?._e && !failsVal(ctx, data, "comment-template", "domain", "a string")) && optional1fwzlle1rytr73Apply(data, ctx) : !failsWith(ctx, data, "domain", "an object"), optional1fwzlle1rytr73Apply = (data, ctx) => {
	if ("dry-run" in data) {
		if (ctx.path.push("dry-run"), transformsValid(ctx) && union70lvwf156dqqyAllows(data["dry-run"], ctx)) transformedInApply(ctx, union70lvwf156dqqyTransform(data["dry-run"], ctx));
		else if (!union70lvwf156dqqyApply(data["dry-run"], ctx)) return ctx.path.pop(), !1;
		ctx.path.pop();
	}
	return !0;
}, intersectionils3g60n32bde = [
	(data) => !(!(data instanceof Object || Object(data) === data) || !intersectionva77sf1b4nkweAllows(data.token) || "pull-requests" in data && typeof data["pull-requests"] != "string" || "issues" in data && typeof data.issues != "string" || !intersection1om7fmd0dtmot2Allows(data["tag-name"]) || "release-url" in data && typeof data["release-url"] != "string" || "comment-template" in data && typeof data["comment-template"] != "string" || "dry-run" in data && !union70lvwf156dqqyAllows(data["dry-run"])),
	intersectionils3g60n32bdeApply,
	(data, ctx) => {
		let errN = ctx.errN, out = data, value0 = data["dry-run"], transformed0 = value0;
		if ("dry-run" in data && (ctx.path.push("dry-run"), transformed0 = union70lvwf156dqqyTransform(value0, ctx), ctx.path.pop()), Object.is(transformed0, value0) || (out = copyOf(data), setOwnValue(out, "dry-run", transformed0)), ctx.errN > errN) return data;
		if ("pull-requests" in data || (out === data && (out = copyOf(data)), out["pull-requests"] = "[]"), !("dry-run" in data)) {
			out === data && (out = copyOf(data));
			let defaulted = intersectionils3g60n32bdeR8(out, ctx);
			defaulted !== out && addMorphErrs(ctx, defaulted);
		}
		return ctx.errN > errN ? data : (out !== data && keepOwn(out, data, "token", "pull-requests", "issues", "tag-name", "release-url", "comment-template", "dry-run"), out);
	}
], intersectionils3g60n32bdeNode = freeze({
	tfs: !0,
	tApply: intersectionils3g60n32bde[1],
	tTransform: intersectionils3g60n32bde[2],
	allows: intersectionils3g60n32bde[0]
}), created0 = createrp4f0d09qbxa5((node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, intersectionils3g60n32bdeNode), actionInputSchema = ((p0, p1) => (receive1lml3aw1w7afa2(p0.token), created0))(sharedActionInputDefinition, actionBooleanSchema), actionInputNames = defineActionInputNames()([
	"token",
	"pull-requests",
	"issues",
	"tag-name",
	"release-url",
	"comment-template",
	"dry-run"
]), actionOutputNames = [
	"resolved_issues",
	"commented_issues",
	"skipped_issues"
], FIND_PULL_REQUEST_CLOSING_ISSUES_QUERY = "\nquery findPullRequestClosingIssues(\n  $owner: String!\n  $repo: String!\n  $number: Int!\n  $cursor: String\n) {\n  repository(owner: $owner, name: $repo) {\n    pullRequest(number: $number) {\n      closingIssuesReferences(first: 100, after: $cursor) {\n        pageInfo {\n          hasNextPage\n          endCursor\n        }\n        nodes {\n          number\n          state\n          stateReason\n          repository {\n            nameWithOwner\n          }\n        }\n      }\n    }\n  }\n}\n", normalizeNonEmpty = (value, label) => {
	let normalized = value.trim();
	if (!normalized) throw Error(`${label} must not be empty`);
	return normalized;
}, validateTagName = (tagName) => {
	let normalized = normalizeNonEmpty(tagName, "Release tag");
	if (/[\r\n]/u.test(normalized) || normalized.includes("-->") || normalized.includes("--!>")) throw Error(`Invalid release tag: ${tagName}`);
	return normalized;
}, validateOptionalReleaseUrl = (releaseUrl) => {
	if (releaseUrl === void 0) return;
	let normalized = releaseUrl.trim(), parsed;
	if (normalized) {
		try {
			parsed = new URL(normalized);
		} catch {
			throw Error(`Invalid release URL: ${releaseUrl}`);
		}
		if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw Error(`Unsupported release URL protocol: ${releaseUrl}`);
		return parsed.href;
	}
}, normalizePositiveIntegers = (values, label) => {
	let unique = new Set();
	for (let entry of values) {
		if (typeof entry != "number" || !Number.isSafeInteger(entry) || entry <= 0) throw Error(`Invalid ${label} number: ${String(entry)}`);
		unique.add(entry);
	}
	return [...unique].sort((a, b) => a - b);
}, parsePositiveIntegerArray = (raw, inputName, itemLabel) => {
	let trimmed = raw.trim(), parsed;
	if (!trimmed) throw Error(`Invalid ${inputName} JSON payload`);
	try {
		parsed = JSON.parse(trimmed);
	} catch {
		throw Error(`Invalid ${inputName} JSON payload`);
	}
	if (!Array.isArray(parsed)) throw Error(`Expected ${inputName} to be a JSON array`);
	return normalizePositiveIntegers(parsed, itemLabel);
}, parsePullRequestNumbers = (raw) => parsePositiveIntegerArray(raw, "pull_requests", "pull request"), parseIssueNumbers = (raw) => parsePositiveIntegerArray(raw, "issues", "issue"), formatReleaseCommentMarker = (tagName) => `<!-- release-drafter-release-comment: ${validateTagName(tagName)} -->`, formatReleaseLink = (tagName, releaseUrl) => {
	if (!releaseUrl) {
		let maxTicks = Math.max(0, ...Array.from(tagName.matchAll(/`+/gu), (match) => match[0].length)), fence = "`".repeat(maxTicks + 1);
		return tagName.startsWith("`") || tagName.endsWith("`") || tagName.startsWith(" ") && tagName.endsWith(" ") && tagName.trim() !== "" ? `${fence} ${tagName} ${fence}` : `${fence}${tagName}${fence}`;
	}
	return `[${tagName.replaceAll("\\", "\\\\").replaceAll("[", "\\[").replaceAll("]", "\\]").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}](${releaseUrl.replaceAll("\\", "%5C").replaceAll("(", "%28").replaceAll(")", "%29")})`;
}, formatReleaseComment = (options) => {
	let normalizedTag = validateTagName(options.tagName), normalizedUrl = validateOptionalReleaseUrl(options.releaseUrl), releaseLink = formatReleaseLink(normalizedTag, normalizedUrl), template = options.template?.trim() || "This issue has been resolved in $RELEASE_LINK.", replacements = {
		$TAG_NAME: normalizedTag,
		$RELEASE_URL: normalizedUrl ?? "",
		$RELEASE_LINK: releaseLink
	}, rendered = template.replace(/\$(?:RELEASE_LINK|RELEASE_URL|TAG_NAME)\b/gu, (placeholder) => replacements[placeholder] ?? placeholder);
	return `${formatReleaseCommentMarker(normalizedTag)}
${rendered}`;
}, isMissingPullRequestError = (data, type, path) => type === "NOT_FOUND" && path.length === 2 && path[0] === "repository" && path[1] === "pullRequest" && data.repository != null && data.repository.pullRequest == null, isSkippedClosingIssueError = (data, type, path) => {
	if (type !== "FORBIDDEN" && type !== "NOT_FOUND" || path.length < 5 || path[0] !== "repository" || path[1] !== "pullRequest" || path[2] !== "closingIssuesReferences" || path[3] !== "nodes" || typeof path[4] != "number" || !Number.isInteger(path[4]) || path[4] < 0) return !1;
	let nodes = data.repository?.pullRequest?.closingIssuesReferences?.nodes;
	return Array.isArray(nodes) && path[4] < nodes.length && nodes[path[4]] == null;
}, recoverPartialClosingIssuesData = (error) => {
	if (typeof error != "object" || !error || !("errors" in error)) return;
	let { errors, data } = error;
	if (Array.isArray(errors) && errors.length !== 0 && data) return errors.every((entry) => {
		if (typeof entry != "object" || !entry) return !1;
		let { type, path } = entry;
		return Array.isArray(path) && (isMissingPullRequestError(data, type, path) || isSkippedClosingIssueError(data, type, path));
	}) ? data : void 0;
}, isCompletedCloseReason = (reason) => reason == null || typeof reason == "string" && reason.toUpperCase() === "COMPLETED", findSameRepoClosedIssuesForPullRequest = async (graphql, options) => {
	let { owner, repo, pullRequestNumber, logger } = options, expectedRepo = `${owner}/${repo}`.toLowerCase(), issues = new Set(), cursor = null, skippedInaccessible = 0;
	for (;;) {
		let data;
		try {
			data = await graphql(FIND_PULL_REQUEST_CLOSING_ISSUES_QUERY, {
				owner,
				repo,
				number: pullRequestNumber,
				cursor
			});
		} catch (error) {
			let recovered = recoverPartialClosingIssuesData(error);
			if (!recovered) throw error;
			data = recovered;
		}
		if (!data.repository) throw Error(`Query returned no repository for pull request #${pullRequestNumber}`);
		let pullRequest = data.repository.pullRequest;
		if (pullRequest == null) return logger?.warning?.(`Pull request #${pullRequestNumber} was not found; skipping.`), [];
		let connection = pullRequest.closingIssuesReferences;
		if (!connection) throw Error(`Query returned no closing issues connection for pull request #${pullRequestNumber}`);
		for (let node of connection.nodes ?? []) {
			if (!node) {
				skippedInaccessible += 1;
				continue;
			}
			if (typeof node.number != "number" || !Number.isSafeInteger(node.number) || node.number <= 0) continue;
			let nameWithOwner = node.repository?.nameWithOwner;
			typeof nameWithOwner == "string" && nameWithOwner.toLowerCase() === expectedRepo && node.state === "CLOSED" && isCompletedCloseReason(node.stateReason) && issues.add(node.number);
		}
		if (!connection.pageInfo.hasNextPage) break;
		let nextCursor = connection.pageInfo.endCursor ?? null;
		if (!nextCursor || nextCursor === cursor) throw Error(`Query returned no advancing end cursor for pull request #${pullRequestNumber}`);
		cursor = nextCursor;
	}
	return skippedInaccessible > 0 && logger?.warning?.(`Skipped ${skippedInaccessible} inaccessible linked issue${skippedInaccessible === 1 ? "" : "s"} for pull request #${pullRequestNumber}.`), [...issues];
}, isNotFoundOrGone = (error) => {
	if (typeof error != "object" || !error || !("status" in error)) return !1;
	let status = error.status;
	return status === 404 || status === 410;
}, isResolvedSameRepoIssue = async (octokit, options) => {
	let { owner, repo, issueNumber, logger } = options;
	try {
		let { data } = await octokit.request("GET /repos/{owner}/{repo}/issues/{issue_number}", {
			owner,
			repo,
			issue_number: issueNumber
		});
		return data.pull_request == null ? data.state === "closed" ? isCompletedCloseReason(data.state_reason) ? !0 : (logger?.info?.(`Skipping issue #${issueNumber} closed as ${String(data.state_reason)}.`), !1) : (logger?.info?.(`Skipping open issue #${issueNumber}.`), !1) : (logger?.warning?.(`Target #${issueNumber} is a pull request, not an issue; skipping.`), !1);
	} catch (error) {
		if (isNotFoundOrGone(error)) return logger?.warning?.(`Issue #${issueNumber} was not found; skipping.`), !1;
		throw error;
	}
}, TRUSTED_COMMENT_AUTHOR_ASSOCIATIONS = new Set([
	"OWNER",
	"MEMBER",
	"COLLABORATOR"
]), isTrustedReleaseCommentAuthor = (comment) => comment.user?.type === "Bot" || typeof comment.author_association == "string" && TRUSTED_COMMENT_AUTHOR_ASSOCIATIONS.has(comment.author_association), matchesReleaseCommentMarker = (body, marker) => typeof body == "string" ? body === marker || body.startsWith(`${marker}
`) || body.startsWith(`${marker}\r
`) : !1, hasExistingReleaseComment = async (octokit, options) => {
	let { owner, repo, issueNumber, marker } = options;
	for await (let { data: comments } of octokit.paginate.iterator("GET /repos/{owner}/{repo}/issues/{issue_number}/comments", {
		owner,
		repo,
		issue_number: issueNumber,
		per_page: 100
	})) for (let comment of comments) if (isTrustedReleaseCommentAuthor(comment) && matchesReleaseCommentMarker(comment.body, marker)) return !0;
	return !1;
}, isAmbiguousWriteFailure = (error) => {
	if (typeof error != "object" || !error || !("status" in error)) return !0;
	let status = error.status;
	return typeof status != "number" || status === 408 || status >= 500;
}, postIdempotentIssueComment = async (octokit, options) => {
	let { owner, repo, issueNumber, tagName, marker, body, dryRun, logger } = options;
	if (await hasExistingReleaseComment(octokit, {
		owner,
		repo,
		issueNumber,
		marker
	})) return logger?.info?.(`Skipping issue #${issueNumber}; already commented for ${tagName}.`), "skipped";
	if (dryRun) return logger?.info?.(`[dry-run] Would comment on issue #${issueNumber} for ${tagName}.`), "dry-run";
	try {
		await octokit.request("POST /repos/{owner}/{repo}/issues/{issue_number}/comments", {
			owner,
			repo,
			issue_number: issueNumber,
			body,
			request: { retries: 0 }
		});
	} catch (error) {
		if (isAmbiguousWriteFailure(error)) try {
			if (await hasExistingReleaseComment(octokit, {
				owner,
				repo,
				issueNumber,
				marker
			})) return logger?.info?.(`Confirmed comment on issue #${issueNumber} for ${tagName} after ambiguous response.`), "commented";
		} catch {}
		throw error;
	}
	return logger?.info?.(`Commented on issue #${issueNumber} for ${tagName}.`), "commented";
}, commentOnResolvedIssues = async (client, options) => {
	let owner = normalizeNonEmpty(options.owner, "Repository owner"), repo = normalizeNonEmpty(options.repo, "Repository name"), tagName = validateTagName(options.tagName), releaseUrl = validateOptionalReleaseUrl(options.releaseUrl), pullRequests = normalizePositiveIntegers(options.pullRequests ?? [], "pull request"), explicitIssues = options.issues === void 0 ? void 0 : normalizePositiveIntegers(options.issues, "issue"), dryRun = options.dryRun ?? !1, logger = options.logger;
	if (explicitIssues === void 0 ? pullRequests.length === 0 : explicitIssues.length === 0) return {
		resolvedIssues: [],
		commentedIssues: [],
		skippedIssues: [],
		failedQueries: [],
		failedComments: []
	};
	let marker = formatReleaseCommentMarker(tagName), body = formatReleaseComment({
		tagName,
		releaseUrl,
		template: options.commentTemplate
	}), discoveredIssues = new Set(), failedQueries = [], failedComments = [];
	if (explicitIssues !== void 0) for (let issueNumber of explicitIssues) try {
		await isResolvedSameRepoIssue(client.octokit, {
			owner,
			repo,
			issueNumber,
			logger
		}) && discoveredIssues.add(issueNumber);
	} catch (error) {
		let message = formatErrorMessage(error);
		failedComments.push({
			number: issueNumber,
			message
		}), logger?.warning?.(`Failed to inspect issue #${issueNumber}: ${message}`);
	}
	else for (let pullRequestNumber of pullRequests) try {
		let issues = await findSameRepoClosedIssuesForPullRequest(client.graphql, {
			owner,
			repo,
			pullRequestNumber,
			logger
		});
		for (let issueNumber of issues) discoveredIssues.add(issueNumber);
	} catch (error) {
		let message = formatErrorMessage(error);
		failedQueries.push({
			number: pullRequestNumber,
			message
		}), logger?.warning?.(`Failed to query closing issues for pull request #${pullRequestNumber}: ${message}`);
	}
	let resolvedIssues = [...discoveredIssues].sort((a, b) => a - b), commentedIssues = [], skippedIssues = [];
	for (let issueNumber of resolvedIssues) try {
		let outcome = await postIdempotentIssueComment(client.octokit, {
			owner,
			repo,
			issueNumber,
			tagName,
			marker,
			body,
			dryRun,
			logger
		});
		outcome === "commented" ? commentedIssues.push(issueNumber) : outcome === "skipped" && skippedIssues.push(issueNumber);
	} catch (error) {
		let message = formatErrorMessage(error);
		failedComments.push({
			number: issueNumber,
			message
		}), logger?.warning?.(`Failed to comment on issue #${issueNumber}: ${message}`);
	}
	return {
		resolvedIssues,
		commentedIssues,
		skippedIssues,
		failedQueries,
		failedComments
	};
};
// packages/gh-actions/src/comment/run.ts
await async function() {
	try {
		let input = parseActionInputs(actionInputNames, actionInputSchema), pullRequests = parsePullRequestNumbers(input["pull-requests"]), issues = input.issues === void 0 ? void 0 : parseIssueNumbers(input.issues), repository = getRepository(), result = await commentOnResolvedIssues({
			octokit: getGitHubOctokit(input.token),
			graphql: getGitHubGraphql(input.token)
		}, {
			owner: repository.owner,
			repo: repository.name,
			tagName: input["tag-name"],
			releaseUrl: input["release-url"],
			pullRequests,
			...issues === void 0 ? {} : { issues },
			commentTemplate: input["comment-template"],
			dryRun: input["dry-run"],
			logger: actionLogger
		});
		writeActionOutputs(actionOutputNames, {
			resolved_issues: JSON.stringify(result.resolvedIssues),
			commented_issues: JSON.stringify(result.commentedIssues),
			skipped_issues: JSON.stringify(result.skippedIssues)
		}), info(`Release comment summary for ${input["tag-name"]}: resolved=${result.resolvedIssues.length}, commented=${result.commentedIssues.length}, skipped=${result.skippedIssues.length}`), (result.failedQueries.length > 0 || result.failedComments.length > 0) && setFailed(`Failed to query ${result.failedQueries.length} pull request(s) and failed to comment on ${result.failedComments.length} issue(s).`);
	} catch (error) {
		setFailed(formatErrorMessage(error));
	}
}();
export {};
