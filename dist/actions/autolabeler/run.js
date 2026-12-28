import { $ as describePredicate, C as checkFacts, F as freeze, H as ThrownIssues, L as siteOf, M as failsKeyWith, O as describeShape, P as failsWith, Q as copyOf, T as checkInput, V as Issues, W as Traversal, bt as info, dt as silentCtx, et as failsVal, j as failsIn, k as failsAt, lt as setOwnValue, mt as transformsValid, pt as transformedInApply, rt as missingTextOf, st as runtimeConfig, tt as keepOwn, x as applyNodeErrors, xt as setFailed } from "../../chunks/vendor.js";
import { C as create1qlp00v14uo0jp, D as create1u4lwxh08sz9pd, F as hole1rmk9hu1qbyv9h, J as formatErrorMessage, K as createPathMatcher, M as held, N as create1vh395w0jelxgl, O as intersectionovbqhc0t5nbksAllows, P as unionmzsp1a11bklzeAllows, T as intersectionjwoce80uu70f1Allows, j as plainObject, k as intersection5et56k08qt8isAllows, q as stringToRegex, v as mergeSingularAndPlural } from "../../chunks/core.js";
import { s as findGitHubPullRequestChangedFiles } from "../../chunks/github-adapter.js";
import { D as union70lvwf156dqqyApply, E as union70lvwf156dqqyAllows, S as union1m1vc7z0yvd7npTransform, _ as actionPositiveIntegerSchema, a as actionLogger, b as union1m1vc7z0yvd7npAllows, c as getGitHubGraphql, d as context, f as defineActionInputNames, h as actionBooleanSchema, k as union70lvwf156dqqyTransform, l as getGitHubOctokit, m as writeActionOutputs, n as logFetchedConfigs, p as parseActionInputs, r as composeConfigGet, u as getRepository, v as sharedActionInputDefinition, x as union1m1vc7z0yvd7npApply, y as intersectionva77sf1b4nkweAllows } from "../../chunks/gh-actions.js";
import { t as intersectionaop45s176mvzrAllows } from "../../chunks/shared.js";
// \0~arktype/intersectionqfrh040nqlhnm
var intersectionqfrh040nqlhnmAllows = (data, ctx) => typeof data == "string" ? data.length >= 1 || !failsWith(ctx, data, "minLength", "a non-empty string") : !failsWith(ctx, data, "domain", "a non-empty string"), intersectionzelt4x1uc5mh0Allows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "a non-empty array of non-empty strings");
	if (data.length < 1) return !failsWith(ctx, data, "minLength", "a non-empty array of non-empty strings");
	for (let i = 0; i < data.length; i++) if (!intersection5et56k08qt8isAllows(data[i]) && (typeof data[i] == "string" ? !ctx?._e || failsVal(ctx, data, i, "minLength", "non-empty") : !ctx?._e || failsVal(ctx, data, i, "domain", "a string"))) return !1;
	return !0;
}, union1nyvu7913oj9epAllows = (data, ctx) => {
	switch (data) {
		case !1:
		case !0: return !0;
	}
	return !failsWith(ctx, data, "discriminant", "a boolean");
}, intersection1nnngdo0berae7Allows = (data) => !(!(data instanceof Object || Object(data) === data) || "fallback" in data && typeof data.fallback != "boolean" || "stop-on-match" in data && typeof data["stop-on-match"] != "boolean" || "label" in data && !intersectionqfrh040nqlhnmAllows(data.label) || "files" in data && !intersectionovbqhc0t5nbksAllows(data.files) || "branch" in data && !intersectionovbqhc0t5nbksAllows(data.branch) || "title" in data && !intersectionovbqhc0t5nbksAllows(data.title) || "body" in data && !intersectionovbqhc0t5nbksAllows(data.body) || "labels" in data && !intersectionzelt4x1uc5mh0Allows(data.labels) || !hole1rmk9hu1qbyv9h(data, silentCtx)), intersection1nnngdo0berae7Apply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	let errN = ctx.errN;
	return "fallback" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "fallback") || "stop-on-match" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "stop-on-match") || "files" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "files") || "branch" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "branch") || "title" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "title") || "body" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "body") || "labels" in data && failsIn(ctx, intersectionzelt4x1uc5mh0Allows, data, "labels") || "label" in data && failsIn(ctx, intersectionqfrh040nqlhnmAllows, data, "label") ? !1 : ctx.errN > errN || predicate1vhgqp21v2yfm0Apply$1(data, ctx);
}, predicate1vhgqp21v2yfm0Apply$1 = (data, ctx) => {
	let errN = ctx.errN;
	return !hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN ? !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data) : !ctx.failFast || ctx.errN === errN;
}, intersection1w3zr2f1js0u4sAllows = (data) => {
	if (!Array.isArray(data)) return !1;
	for (let i = 0; i < data.length; i++) if (!intersection1nnngdo0berae7Allows(data[i])) return !1;
	return !0;
}, intersection1w3zr2f1js0u4sApply = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (ctx?._e ? ctx._k(intersection1nnngdo0berae7Apply, data, i) : !intersection1nnngdo0berae7Allows(data[i], ctx)) return !1;
	return !0;
}, intersection5ysyh0lg4u07Apply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	let errN = ctx.errN;
	return (!("sync-labels" in data) || !failsIn(ctx, union1nyvu7913oj9epAllows, data, "sync-labels")) && (ctx?._e ? !ctx._k(intersection1w3zr2f1js0u4sApply, data, "autolabeler", "an array") : intersection1w3zr2f1js0u4sAllows(data.autolabeler, ctx)) ? ctx.errN > errN || predicate1vhgqp21v2yfm0Apply(data, ctx) : !1;
}, predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
	let errN = ctx.errN;
	return !hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN ? !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data) : !ctx.failFast || ctx.errN === errN;
}, configSchema = held(create1vh395w0jelxgl((data) => !(!(data instanceof Object || Object(data) === data) || "sync-labels" in data && typeof data["sync-labels"] != "boolean" || !intersection1w3zr2f1js0u4sAllows(data.autolabeler) || !hole1rmk9hu1qbyv9h(data, silentCtx)), intersection5ysyh0lg4u07Apply), plainObject, held(create1vh395w0jelxgl(intersection1nnngdo0berae7Allows, intersection1nnngdo0berae7Apply), plainObject)), autolabelerConfigDefaults = { "sync-labels": !1 }, autolabelerRuleDefaults = {
	fallback: !1,
	"stop-on-match": !1,
	files: [],
	branch: [],
	title: [],
	body: []
}, applyRuleDefaults = (rule) => ({
	...rule,
	...rule.labels === void 0 ? {} : { labels: [...rule.labels] },
	fallback: rule.fallback ?? autolabelerRuleDefaults.fallback,
	"stop-on-match": rule["stop-on-match"] ?? autolabelerRuleDefaults["stop-on-match"],
	files: [...rule.files ?? autolabelerRuleDefaults.files],
	branch: [...rule.branch ?? autolabelerRuleDefaults.branch],
	title: [...rule.title ?? autolabelerRuleDefaults.title],
	body: [...rule.body ?? autolabelerRuleDefaults.body]
}), applyAutolabelerDefaults = (raw) => ({
	...raw,
	"sync-labels": raw["sync-labels"] ?? autolabelerConfigDefaults["sync-labels"],
	autolabeler: raw.autolabeler.map(applyRuleDefaults)
}), validateConfig = (config) => {
	for (let rule of config.autolabeler) if (!rule.label && !rule.labels?.length) throw Error("An Autolabeler rule must specify 'labels' or 'label'.");
	let fallbacks = config.autolabeler.filter((rule) => rule.fallback);
	if (fallbacks.length > 1) throw Error("Only one Autolabeler fallback rule is supported.");
	let fallback = fallbacks[0];
	if (fallback?.["stop-on-match"]) throw Error("An Autolabeler rule cannot enable both 'fallback' and 'stop-on-match'.");
	if (fallback && [
		fallback.files,
		fallback.branch,
		fallback.title,
		fallback.body
	].some((matchers) => matchers.length > 0)) throw Error("An Autolabeler fallback rule must not specify matchers.");
}, parseConfig = (params) => {
	let config = applyAutolabelerDefaults(params.config);
	validateConfig(config);
	let autolabeler = config.autolabeler.map((rule) => {
		try {
			return {
				...rule,
				labels: mergeSingularAndPlural(rule.labels, rule.label),
				branch: rule.branch.map(stringToRegex),
				title: rule.title.map(stringToRegex),
				body: rule.body.map(stringToRegex)
			};
		} catch {
			return params.logger.warning(`Bad autolabeler regex: '${rule.branch.join(",")}', '${rule.title.join(",")}' or '${rule.body.join(",")}'`), !1;
		}
	}).filter((rule) => !!rule);
	return {
		...config,
		autolabeler
	};
}, pathMatcherCache = new WeakMap(), getPathMatcher = (patterns) => {
	let cached = pathMatcherCache.get(patterns);
	if (cached && cached.snapshot.length === patterns.length && cached.snapshot.every((pattern, index) => pattern === patterns[index])) return cached.matcher;
	let matcher = createPathMatcher(patterns);
	return pathMatcherCache.set(patterns, {
		snapshot: [...patterns],
		matcher
	}), matcher;
}, test = (matcher, value) => ((matcher.global || matcher.sticky) && (matcher.lastIndex = 0), matcher.test(value)), matchesFiles = (patterns, files) => patterns.length === 0 || files.length === 0 ? !1 : files.some(getPathMatcher(patterns)), matchLabels = (params) => {
	let { config, pullRequest } = params, labels = new Set(), matches = [];
	for (let rule of config.autolabeler) {
		if (rule.fallback) continue;
		let body = pullRequest.body, matcher;
		if (matchesFiles(rule.files, pullRequest.files) ? matcher = "files" : rule.branch.some((regex) => test(regex, pullRequest.branch)) ? matcher = "branch" : rule.title.some((regex) => test(regex, pullRequest.title)) ? matcher = "title" : body != null && rule.body.some((regex) => test(regex, body)) && (matcher = "body"), matcher) {
			for (let label of rule.labels) labels.add(label), matches.push({
				label,
				matcher
			});
			if (rule["stop-on-match"]) break;
		}
	}
	let fallback = config.autolabeler.find((rule) => rule.fallback);
	if (labels.size === 0 && fallback) for (let label of fallback.labels) labels.add(label), matches.push({
		label,
		matcher: "fallback"
	});
	return {
		labels: [...labels],
		matches
	};
}, intersectionzpibuv1el65r9R2 = { m: siteOf("required", "a string", "Unable to find a token. Please see input 'token'.") }, intersectionzpibuv1el65r9Apply = (data, ctx) => data instanceof Object || Object(data) === data ? (!("config-name" in data) || typeof data["config-name"] == "string" || !!ctx?._e && !failsVal(ctx, data, "config-name", "domain", "a string")) && !failsIn(ctx, intersectionva77sf1b4nkweAllows, data, "token", ...missingTextOf(intersectionzpibuv1el65r9R2.m)) && optional1fwzlle1rytr73Apply(data, ctx) && optional17ol5850yqvplvApply(data, ctx) : !failsWith(ctx, data, "domain", "an object"), optional1fwzlle1rytr73Apply = (data, ctx) => {
	if ("dry-run" in data) {
		if (ctx.path.push("dry-run"), transformsValid(ctx) && union70lvwf156dqqyAllows(data["dry-run"], ctx)) transformedInApply(ctx, union70lvwf156dqqyTransform(data["dry-run"], ctx));
		else if (!union70lvwf156dqqyApply(data["dry-run"], ctx)) return ctx.path.pop(), !1;
		ctx.path.pop();
	}
	return !0;
}, optional17ol5850yqvplvApply = (data, ctx) => {
	if ("pr-number" in data) {
		if (ctx.path.push("pr-number"), transformsValid(ctx) && union1m1vc7z0yvd7npAllows(data["pr-number"], ctx)) transformedInApply(ctx, union1m1vc7z0yvd7npTransform(data["pr-number"], ctx));
		else if (!union1m1vc7z0yvd7npApply(data["pr-number"], ctx)) return ctx.path.pop(), !1;
		ctx.path.pop();
	}
	return !0;
}, intersectionzpibuv1el65r9 = [
	(data) => !(!(data instanceof Object || Object(data) === data) || "config-name" in data && typeof data["config-name"] != "string" || !intersectionva77sf1b4nkweAllows(data.token) || "dry-run" in data && !union70lvwf156dqqyAllows(data["dry-run"]) || "pr-number" in data && !union1m1vc7z0yvd7npAllows(data["pr-number"])),
	intersectionzpibuv1el65r9Apply,
	(data, ctx) => {
		let errN = ctx.errN, out = data, value0 = data["dry-run"], transformed0 = value0;
		"dry-run" in data && (ctx.path.push("dry-run"), transformed0 = union70lvwf156dqqyTransform(value0, ctx), ctx.path.pop()), Object.is(transformed0, value0) || (out = copyOf(data), setOwnValue(out, "dry-run", transformed0));
		let value1 = data["pr-number"], transformed1 = value1;
		return "pr-number" in data && (ctx.path.push("pr-number"), transformed1 = union1m1vc7z0yvd7npTransform(value1, ctx), ctx.path.pop()), Object.is(transformed1, value1) || (out === data && (out = copyOf(data)), setOwnValue(out, "pr-number", transformed1)), ctx.errN > errN || ("config-name" in data || (out === data && (out = copyOf(data)), out["config-name"] = "release-drafter.yml"), ctx.errN > errN) ? data : (out !== data && keepOwn(out, data, "config-name", "token", "dry-run", "pr-number"), out);
	}
], intersectionzpibuv1el65r9Node = freeze({
	tfs: !0,
	tApply: intersectionzpibuv1el65r9[1],
	tTransform: intersectionzpibuv1el65r9[2],
	allows: intersectionzpibuv1el65r9[0]
}), created0 = create1qlp00v14uo0jp((node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, intersectionzpibuv1el65r9Node), actionInputSchema = ((p0, p1, p2) => (checkFacts(describeShape(p0), "an object with keys config-name, token"), checkInput(p0["config-name"], "string = 'release-drafter.yml'"), created0))(sharedActionInputDefinition, actionBooleanSchema, actionPositiveIntegerSchema), actionInputNames = defineActionInputNames()([
	"token",
	"config-name",
	"dry-run",
	"pr-number"
]), actionOutputNames = ["number", "labels"], unionlz1fvr0j9unknAllows = (data, ctx) => data === null || typeof data == "string" || !failsWith(ctx, data, "discriminant", "a string or null"), intersectionmbpie70k41r0vAllows = (data, ctx) => data instanceof Object || Object(data) === data ? (typeof data.title == "string" || !failsKeyWith(ctx, data, "title", "domain", "a string")) && (!("body" in data) || !failsIn(ctx, unionlz1fvr0j9unknAllows, data, "body")) && !failsIn(ctx, intersectionaop45s176mvzrAllows, data, "head", "an object") : !failsWith(ctx, data, "domain", "an object"), pullRequestEventSchema = create1u4lwxh08sz9pd((data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersectionjwoce80uu70f1Allows, data, "number", "a number") && !failsIn(ctx, intersectionmbpie70k41r0vAllows, data, "pull_request", "an object") : !failsWith(ctx, data, "domain", "an object")), parseAutolabelerPullRequestEvent = (eventName, payload) => {
	if (eventName !== "pull_request" && eventName !== "pull_request_target") throw Error(`Event type is wrong. Expected 'pull_request' or 'pull_request_target', received '${eventName}'`);
	let result = pullRequestEventSchema(payload);
	if (result instanceof Issues) throw Error(`Malformed pull request event: ${result.summary}`, { cause: new ThrownIssues(result) });
	return {
		number: result.number,
		branch: result.pull_request.head.ref,
		title: result.pull_request.title,
		body: result.pull_request.body ?? null
	};
}, getConfig = async (configName, token, options) => {
	let currentContext = options && "ref" in options ? {
		repo: context.repo,
		ref: options.ref
	} : context, { config, contexts } = await composeConfigGet(configName, currentContext, token);
	return logFetchedConfigs(contexts), parseConfig({
		config: configSchema.assert(config),
		logger: actionLogger
	});
}, fetchPullRequestByNumber = async (octokit, prNumber) => {
	let { data: pullRequest } = await octokit.request("GET /repos/{owner}/{repo}/pulls/{pull_number}", {
		...context.repo,
		pull_number: prNumber
	});
	return {
		number: prNumber,
		branch: pullRequest.head.ref,
		title: pullRequest.title,
		body: pullRequest.body ?? null
	};
};
// packages/gh-actions/src/autolabeler/run.ts
await async function() {
	try {
		let input = parseActionInputs(actionInputNames, actionInputSchema);
		info(`Running for event "${context.eventName || "[undefined]"}.${context.payload.action || "[undefined]"}"`);
		let explicitPrNumber = input["pr-number"], eventPullRequest = explicitPrNumber === void 0 ? parseAutolabelerPullRequestEvent(context.eventName, context.payload) : void 0, configOptions = explicitPrNumber !== void 0 && context.ref?.startsWith("refs/pull/") ? { ref: void 0 } : void 0, config = await getConfig(input["config-name"], input.token, configOptions), octokit = getGitHubOctokit(input.token), pullRequest = eventPullRequest ?? await fetchPullRequestByNumber(octokit, explicitPrNumber), needsFiles = config.autolabeler.some((rule) => rule.files.length > 0), [filesResult, currentLabelsResult] = await Promise.allSettled([needsFiles ? findGitHubPullRequestChangedFiles(getGitHubGraphql(input.token), {
			repository: getRepository(),
			number: pullRequest.number
		}) : Promise.resolve([]), config["sync-labels"] ? octokit.paginate("GET /repos/{owner}/{repo}/issues/{issue_number}/labels", {
			...context.repo,
			issue_number: pullRequest.number,
			per_page: 100
		}) : Promise.resolve([])]);
		if (filesResult.status === "rejected") throw filesResult.reason;
		if (currentLabelsResult.status === "rejected") throw currentLabelsResult.reason;
		let files = filesResult.value, currentLabels = currentLabelsResult.value, result = matchLabels({
			config,
			pullRequest: {
				files,
				branch: pullRequest.branch,
				title: pullRequest.title,
				body: pullRequest.body
			}
		});
		for (let match of result.matches) info(`Found label for ${match.matcher}: '${match.label}'`);
		let labelsToRemove = [];
		if (config["sync-labels"]) {
			let managedLabels = new Set(config.autolabeler.flatMap((rule) => rule.labels.map((label) => label.toLowerCase()))), selectedLabels = new Set(result.labels.map((label) => label.toLowerCase()));
			for (let { name } of currentLabels) managedLabels.has(name.toLowerCase()) && !selectedLabels.has(name.toLowerCase()) && labelsToRemove.push(name);
		}
		result.labels.length > 0 && (input["dry-run"] ? info(`[dry-run] Would add labels [${result.labels.join(", ")}] to PR #${pullRequest.number}`) : await octokit.request("POST /repos/{owner}/{repo}/issues/{issue_number}/labels", {
			...context.repo,
			issue_number: pullRequest.number,
			labels: result.labels
		}));
		for (let name of labelsToRemove) input["dry-run"] ? info(`[dry-run] Would remove label '${name}' from PR #${pullRequest.number}`) : (await octokit.request("DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}", {
			...context.repo,
			issue_number: pullRequest.number,
			name
		}), info(`Removed label '${name}' from PR #${pullRequest.number}`));
		writeActionOutputs(actionOutputNames, {
			number: pullRequest.number.toString(),
			labels: result.labels.length > 0 ? result.labels.join(",") : void 0
		});
	} catch (error) {
		setFailed(formatErrorMessage(error));
	}
}();
export {};
