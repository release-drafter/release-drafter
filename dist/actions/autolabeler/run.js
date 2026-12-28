import { $ as failsWith, A as stringToRegex, Ct as transformedInApply, Dt as formatErrorMessage, E as union70lvwf156dqqyApply, Ft as setFailed, G as checkInput, N as intersectionovbqhc0t5nbksAllows, O as union70lvwf156dqqyTransform, P as intersection5et56k08qt8isAllows, Pt as info, R as unionmzsp1a11bklzeAllows, T as union70lvwf156dqqyAllows, Tt as createPathMatcher, U as checkFacts, V as applyNodeErrors, X as failsIn, _ as writeActionOutputs, b as sharedActionInputDefinition, c as getGitHubOctokit, dt as copyOf, et as freeze, g as parseActionInputs, gt as missingTextOf, h as defineActionInputNames, i as actionLogger, j as create1qlp00v14uo0jp, l as getRepository, m as context, mt as keepOwn, pt as failsVal, q as describeShape, s as getGitHubGraphql, st as Traversal, t as composeConfigGet, tt as siteOf, v as actionBooleanSchema, vt as runtimeConfig, wt as transformsValid, x as intersectionva77sf1b4nkweAllows, yt as setOwnValue } from "../../chunks/config.js";
import { t as findGitHubPullRequestChangedFiles } from "../../chunks/pull-request-files.js";
import { t as create1u4lwxh08sz9pd } from "../../chunks/create1u4lwxh08sz9pd-1py7g121k28i9p.js";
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
}, intersection10298ir0cxub8jAllows = (data, ctx) => data instanceof Object || Object(data) === data ? (!("fallback" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "fallback")) && (!("stop-on-match" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "stop-on-match")) && (!("files" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "files")) && (!("branch" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "branch")) && (!("title" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "title")) && (!("body" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "body")) && (!("labels" in data) || !failsIn(ctx, intersectionzelt4x1uc5mh0Allows, data, "labels")) && (!("label" in data) || !failsIn(ctx, intersectionqfrh040nqlhnmAllows, data, "label")) : !failsWith(ctx, data, "domain", "an object"), intersection1xter251ipxji9Allows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (failsIn(ctx, intersection10298ir0cxub8jAllows, data, i)) return !1;
	return !0;
}, configSchema = create1u4lwxh08sz9pd((data, ctx) => data instanceof Object || Object(data) === data ? (!("sync-labels" in data) || !failsIn(ctx, union1nyvu7913oj9epAllows, data, "sync-labels")) && !failsIn(ctx, intersection1xter251ipxji9Allows, data, "autolabeler", "an array") : !failsWith(ctx, data, "domain", "an object")), autolabelerConfigDefaults = { "sync-labels": !1 }, autolabelerRuleDefaults = {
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
				labels: [...rule.labels ?? [], ...rule.label === void 0 ? [] : [rule.label]],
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
}, test = (matcher, value) => (matcher.lastIndex = 0, matcher.test(value)), matchesFiles = (patterns, files) => patterns.length === 0 || files.length === 0 ? !1 : files.some(createPathMatcher(patterns)), matchLabels = (params) => {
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
}, intersection14wtwqx0u9zzlqR2 = { m: siteOf("required", "a string", "Unable to find a token. Please see input 'token'.") }, intersection14wtwqx0u9zzlqApply = (data, ctx) => data instanceof Object || Object(data) === data ? (!("config-name" in data) || typeof data["config-name"] == "string" || !!ctx?._e && !failsVal(ctx, data, "config-name", "domain", "a string")) && !failsIn(ctx, intersectionva77sf1b4nkweAllows, data, "token", ...missingTextOf(intersection14wtwqx0u9zzlqR2.m)) && optional1fwzlle1rytr73Apply(data, ctx) : !failsWith(ctx, data, "domain", "an object"), optional1fwzlle1rytr73Apply = (data, ctx) => {
	if ("dry-run" in data) {
		if (ctx.path.push("dry-run"), transformsValid(ctx) && union70lvwf156dqqyAllows(data["dry-run"], ctx)) transformedInApply(ctx, union70lvwf156dqqyTransform(data["dry-run"], ctx));
		else if (!union70lvwf156dqqyApply(data["dry-run"], ctx)) return ctx.path.pop(), !1;
		ctx.path.pop();
	}
	return !0;
}, intersection14wtwqx0u9zzlq = [
	(data) => !(!(data instanceof Object || Object(data) === data) || "config-name" in data && typeof data["config-name"] != "string" || !intersectionva77sf1b4nkweAllows(data.token) || "dry-run" in data && !union70lvwf156dqqyAllows(data["dry-run"])),
	intersection14wtwqx0u9zzlqApply,
	(data, ctx) => {
		let errN = ctx.errN, out = data, value0 = data["dry-run"], transformed0 = value0;
		return "dry-run" in data && (ctx.path.push("dry-run"), transformed0 = union70lvwf156dqqyTransform(value0, ctx), ctx.path.pop()), Object.is(transformed0, value0) || (out = copyOf(data), setOwnValue(out, "dry-run", transformed0)), ctx.errN > errN || ("config-name" in data || (out === data && (out = copyOf(data)), out["config-name"] = "release-drafter.yml"), ctx.errN > errN) ? data : (out !== data && keepOwn(out, data, "config-name", "token", "dry-run"), out);
	}
], intersection14wtwqx0u9zzlqNode = freeze({
	tfs: !0,
	tApply: intersection14wtwqx0u9zzlq[1],
	tTransform: intersection14wtwqx0u9zzlq[2],
	allows: intersection14wtwqx0u9zzlq[0]
}), created0 = create1qlp00v14uo0jp((node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, intersection14wtwqx0u9zzlqNode), actionInputSchema = ((p0, p1) => (checkFacts(describeShape(p0), "an object with keys config-name, token"), checkInput(p0["config-name"], "string = 'release-drafter.yml'"), created0))(sharedActionInputDefinition, actionBooleanSchema), actionInputNames = defineActionInputNames()([
	"token",
	"config-name",
	"dry-run"
]), actionOutputNames = ["number", "labels"], getConfig = async (configName, token) => {
	let { config, contexts } = await composeConfigGet(configName, context, token);
	if (contexts.length > 1) info(`Config was fetched from ${contexts.length} different contexts.`);
	else if (contexts.length === 1) {
		let source = contexts[0];
		info(`Config fetched ${source.scheme === "file" ? "locally" : `on remote "${source.repo.owner}/${source.repo.repo}${source.ref ? `@${source.ref}` : ""}"${source.ref ? "" : " on the default branch"}`}.`);
	}
	return parseConfig({
		config: configSchema.assert(config),
		logger: actionLogger
	});
};
// packages/gh-actions/src/autolabeler/run.ts
await async function() {
	try {
		let input = parseActionInputs(actionInputNames, actionInputSchema);
		if (info(`Running for event "${context.eventName || "[undefined]"}.${context.payload.action || "[undefined]"}"`), context.eventName !== "pull_request" && context.eventName !== "pull_request_target") throw Error(`Event type is wrong. Expected 'pull_request' or 'pull_request_target', received '${context.eventName}'`);
		let config = await getConfig(input["config-name"], input.token), octokit = getGitHubOctokit(input.token), payload = context.payload, needsFiles = config.autolabeler.some((rule) => rule.files.length > 0), [filesResult, currentLabelsResult] = await Promise.allSettled([needsFiles ? findGitHubPullRequestChangedFiles(getGitHubGraphql(input.token), {
			repository: getRepository(),
			number: payload.number
		}) : Promise.resolve([]), config["sync-labels"] ? octokit.paginate("GET /repos/{owner}/{repo}/issues/{issue_number}/labels", {
			...context.repo,
			issue_number: payload.number,
			per_page: 100
		}) : Promise.resolve([])]);
		if (filesResult.status === "rejected") throw filesResult.reason;
		if (currentLabelsResult.status === "rejected") throw currentLabelsResult.reason;
		let files = filesResult.value, currentLabels = currentLabelsResult.value, result = matchLabels({
			config,
			pullRequest: {
				files,
				branch: payload.pull_request.head.ref,
				title: payload.pull_request.title,
				body: payload.pull_request.body
			}
		});
		for (let match of result.matches) info(`Found label for ${match.matcher}: '${match.label}'`);
		let labelsToRemove = [];
		if (config["sync-labels"]) {
			let managedLabels = new Set(config.autolabeler.flatMap((rule) => rule.labels.map((label) => label.toLowerCase()))), selectedLabels = new Set(result.labels.map((label) => label.toLowerCase()));
			for (let { name } of currentLabels) managedLabels.has(name.toLowerCase()) && !selectedLabels.has(name.toLowerCase()) && labelsToRemove.push(name);
		}
		result.labels.length > 0 && (input["dry-run"] ? info(`[dry-run] Would add labels [${result.labels.join(", ")}] to PR #${payload.number}`) : await octokit.request("POST /repos/{owner}/{repo}/issues/{issue_number}/labels", {
			...context.repo,
			issue_number: payload.number,
			labels: result.labels
		}));
		for (let name of labelsToRemove) input["dry-run"] ? info(`[dry-run] Would remove label '${name}' from PR #${payload.number}`) : (await octokit.request("DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}", {
			...context.repo,
			issue_number: payload.number,
			name
		}), info(`Removed label '${name}' from PR #${payload.number}`));
		writeActionOutputs(actionOutputNames, {
			number: payload.number.toString(),
			labels: result.labels.length > 0 ? result.labels.join(",") : void 0
		});
	} catch (error) {
		setFailed(formatErrorMessage(error));
	}
}();
export {};
