import process from "node:process";
import { At as context, B as union70lvwf156dqqyApply, C as apply1v5ctub0djtycx, Ct as setOwnValue, D as intersection5et56k08qt8isAllows, Dt as transformedInApply, G as applyNodeErrors, H as union70lvwf156dqqyTransform, J as checkFacts, K as assign, M as create1qlp00v14uo0jp, Mt as info, Nt as setFailed, O as booleanOrStringBoolSchema, Ot as transformsValid, Q as describeShape, S as createg8kf581qpoa61, St as runtimeConfig, T as intersectionovbqhc0t5nbksAllows, U as unionmzsp1a11bklze, W as emptyCollectionDefaults, X as checkInput, a as sharedActionInputDefinition, c as readActionInputs, ft as TransformErrors, gt as copyOf, ht as computeDefaultValueMorph, i as resolveActionToken, it as freeze, kt as createPathMatcher, l as writeActionOutputs, m as getGitHubOctokit, nt as failsKeyWith, o as intersectionva77sf1b4nkweAllows, ot as siteOf, p as getGitHubGraphql, pt as Traversal, rt as failsWith, s as defineActionInputNames, t as composeConfigGet, tt as failsIn, u as actionLogger, vt as failsVal, w as intersectionovbqhc0t5nbks, x as stringToRegex, xt as missingTextOf, yt as keepOwn, z as union70lvwf156dqqyAllows } from "../../chunks/config.js";
import { t as findGitHubPullRequestChangedFiles } from "../../chunks/pull-request-files.js";
// \0~arktype/intersectionqfrh040nqlhnm-1x2exqy1bzazsj
var intersectionqfrh040nqlhnm = [(data, ctx) => typeof data == "string" ? data.length >= 1 || !failsWith(ctx, data, "minLength", "a non-empty string") : !failsWith(ctx, data, "domain", "a non-empty string")], intersectionzelt4x1uc5mh0 = [(data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "a non-empty array of non-empty strings");
	if (data.length < 1) return !failsWith(ctx, data, "minLength", "a non-empty array of non-empty strings");
	for (let i = 0; i < data.length; i++) if (!intersection5et56k08qt8isAllows(data[i]) && (typeof data[i] == "string" ? !ctx?._e || failsVal(ctx, data, i, "minLength", "non-empty") : !ctx?._e || failsVal(ctx, data, i, "domain", "a string"))) return !1;
	return !0;
}], union1nyvu7913oj9ep = [(data, ctx) => {
	switch (data) {
		case !1:
		case !0: return !0;
	}
	return !failsWith(ctx, data, "discriminant", "a boolean");
}], local1hl2wf30ayndz4 = ([intersectionqfrh040nqlhnmAllows], [intersectionovbqhc0t5nbksAllows], [intersectionzelt4x1uc5mh0Allows], [unionmzsp1a11bklzeAllows], ...refs) => {
	let intersectionftwk2913w9sc9R1 = refs[0], intersectionftwk2913w9sc9R2 = refs[1], intersectionftwk2913w9sc9R3 = refs[2], intersectionftwk2913w9sc9R4 = refs[3], intersectionftwk2913w9sc9R5 = refs[4], intersectionftwk2913w9sc9R6 = refs[5];
	return [
		(data) => !(!(data instanceof Object || Object(data) === data) || "fallback" in data && typeof data.fallback != "boolean" || "stop-on-match" in data && typeof data["stop-on-match"] != "boolean" || "label" in data && !intersectionqfrh040nqlhnmAllows(data.label) || "files" in data && !intersectionovbqhc0t5nbksAllows(data.files) || "branch" in data && !intersectionovbqhc0t5nbksAllows(data.branch) || "title" in data && !intersectionovbqhc0t5nbksAllows(data.title) || "body" in data && !intersectionovbqhc0t5nbksAllows(data.body) || "labels" in data && !intersectionzelt4x1uc5mh0Allows(data.labels)),
		(data, ctx) => data instanceof Object || Object(data) === data ? (!("fallback" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "fallback")) && (!("stop-on-match" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "stop-on-match")) && (!("files" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "files")) && (!("branch" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "branch")) && (!("title" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "title")) && (!("body" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "body")) && (!("labels" in data) || !failsIn(ctx, intersectionzelt4x1uc5mh0Allows, data, "labels")) && (!("label" in data) || !failsIn(ctx, intersectionqfrh040nqlhnmAllows, data, "label")) : !failsWith(ctx, data, "domain", "an object"),
		(data) => {
			let failed, out = data;
			if (failed) return failed;
			if ("fallback" in data || (out = intersectionftwk2913w9sc9R1(data), out.fallback = !1), "stop-on-match" in data || (out === data && (out = intersectionftwk2913w9sc9R1(data)), out["stop-on-match"] = !1), !("files" in data)) {
				out === data && (out = intersectionftwk2913w9sc9R1(data));
				let defaulted = intersectionftwk2913w9sc9R2(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			if (!("branch" in data)) {
				out === data && (out = intersectionftwk2913w9sc9R1(data));
				let defaulted = intersectionftwk2913w9sc9R3(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			if (!("title" in data)) {
				out === data && (out = intersectionftwk2913w9sc9R1(data));
				let defaulted = intersectionftwk2913w9sc9R4(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			if (!("body" in data)) {
				out === data && (out = intersectionftwk2913w9sc9R1(data));
				let defaulted = intersectionftwk2913w9sc9R5(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			return failed || (out !== data && intersectionftwk2913w9sc9R6(out, data, "fallback", "stop-on-match", "files", "branch", "title", "body", "labels", "label"), out);
		}
	];
}, localvv929r1xd1u06 = ([intersectionftwk2913w9sc9Allows, intersectionftwk2913w9sc9Apply, intersectionftwk2913w9sc9Transform], ...refs) => {
	let intersection1t1gw9t06rncw0R1 = refs[0], intersection1t1gw9t06rncw0R2 = refs[1], intersection1t1gw9t06rncw0R3 = refs[2], intersection1t1gw9t06rncw0R4 = refs[3], intersection1t1gw9t06rncw0Allows = (data) => !(!Array.isArray(data) || !sequencekkl0rl0kn09jgAllows(data)), intersection1t1gw9t06rncw0Apply = (data, ctx) => Array.isArray(data) ? sequencekkl0rl0kn09jgApply(data, ctx) : !failsWith(ctx, data, "proto", "an array"), intersection1t1gw9t06rncw0Transform = (data) => structure16uw1qc0nrdozgTransform(data), sequencekkl0rl0kn09jgAllows = (data) => {
		for (let i = 0; i < data.length; i++) if (!intersectionftwk2913w9sc9Allows(data[i])) return !1;
		return !0;
	}, sequencekkl0rl0kn09jgApply = (data, ctx) => {
		for (let i = 0; i < data.length; i++) {
			if (ctx.path.push(i), intersection1t1gw9t06rncw0R1(ctx) && intersectionftwk2913w9sc9Allows(data[i], ctx)) intersection1t1gw9t06rncw0R2(ctx, intersectionftwk2913w9sc9Transform(data[i], ctx));
			else if (!intersectionftwk2913w9sc9Apply(data[i], ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		}
		return !0;
	}, sequencekkl0rl0kn09jgTransform = (data) => {
		let failed, out = data;
		for (let i = 0; i < data.length; i++) {
			let element0 = data[i], elementTf0 = intersectionftwk2913w9sc9Transform(element0);
			elementTf0 !== element0 && (typeof elementTf0 == "function" && elementTf0 instanceof intersection1t1gw9t06rncw0R4 ? failed = elementTf0.addTo(failed, i) : (out === data && (out = intersection1t1gw9t06rncw0R3(data)), out[i] = elementTf0));
		}
		return failed || out;
	}, structure16uw1qc0nrdozgTransform = (data) => {
		let failed, out = data, transformedSequence = sequencekkl0rl0kn09jgTransform(data);
		return transformedSequence !== data && (typeof transformedSequence == "function" && transformedSequence instanceof intersection1t1gw9t06rncw0R4 ? failed = transformedSequence.addTo(failed) : out = transformedSequence), failed || out;
	};
	return [
		intersection1t1gw9t06rncw0Allows,
		intersection1t1gw9t06rncw0Apply,
		intersection1t1gw9t06rncw0Transform
	];
}, localwk384f0f0fk7w = ([intersection1t1gw9t06rncw0Allows, intersection1t1gw9t06rncw0Apply, intersection1t1gw9t06rncw0Transform], [union1nyvu7913oj9epAllows], ...refs) => {
	let intersectionrajsj1036kllcR1 = refs[0], intersectionrajsj1036kllcR2 = refs[1], intersectionrajsj1036kllcR4 = refs[2], intersectionrajsj1036kllcR5 = refs[3], intersectionrajsj1036kllcR6 = refs[4], intersectionrajsj1036kllcR7 = refs[5], intersectionrajsj1036kllcAllows = (data) => !(!(data instanceof Object || Object(data) === data) || "sync-labels" in data && typeof data["sync-labels"] != "boolean" || !intersection1t1gw9t06rncw0Allows(data.autolabeler)), intersectionrajsj1036kllcApply = (data, ctx) => data instanceof Object || Object(data) === data ? (!("sync-labels" in data) || !failsIn(ctx, union1nyvu7913oj9epAllows, data, "sync-labels")) && required1gj73rn1tl60y6Apply(data, ctx) : !failsWith(ctx, data, "domain", "an object"), required1gj73rn1tl60y6Apply = (data, ctx) => {
		if ("autolabeler" in data) {
			if (ctx.path.push("autolabeler"), intersectionrajsj1036kllcR1(ctx) && intersection1t1gw9t06rncw0Allows(data.autolabeler, ctx)) intersectionrajsj1036kllcR2(ctx, intersection1t1gw9t06rncw0Transform(data.autolabeler, ctx));
			else if (!intersection1t1gw9t06rncw0Apply(data.autolabeler, ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		} else if (failsKeyWith(ctx, data, "autolabeler", "required", "an array")) return !1;
		return !0;
	};
	return [
		intersectionrajsj1036kllcAllows,
		intersectionrajsj1036kllcApply,
		(data) => {
			let failed, out = data, value0 = data.autolabeler, transformed0 = intersection1t1gw9t06rncw0Transform(value0);
			return transformed0 !== value0 && (typeof transformed0 == "function" && transformed0 instanceof intersectionrajsj1036kllcR4 ? failed = transformed0.addTo(failed, "autolabeler") : (out = intersectionrajsj1036kllcR5(data), intersectionrajsj1036kllcR6(out, "autolabeler", transformed0))), failed || ("sync-labels" in data || (out === data && (out = intersectionrajsj1036kllcR5(data)), out["sync-labels"] = !1), failed) ? failed : (out !== data && intersectionrajsj1036kllcR7(out, data, "sync-labels", "autolabeler"), out);
		}
	];
}, configSchema = (() => {
	let shape0 = {}, traversals2 = localwk384f0f0fk7w(localvv929r1xd1u06(local1hl2wf30ayndz4(intersectionqfrh040nqlhnm, intersectionovbqhc0t5nbks, intersectionzelt4x1uc5mh0, unionmzsp1a11bklze, copyOf, (data, ctx) => default0(data, ctx), (data, ctx) => default1(data, ctx), (data, ctx) => default2(data, ctx), (data, ctx) => default3(data, ctx), keepOwn), transformsValid, transformedInApply, copyOf, TransformErrors), union1nyvu7913oj9ep, transformsValid, transformedInApply, TransformErrors, copyOf, setOwnValue, keepOwn);
	freeze(assign(shape0, {
		tfs: !0,
		tApply: traversals2[1],
		tTransform: traversals2[2],
		allows: traversals2[0]
	}));
	let validator0 = create1qlp00v14uo0jp(apply1v5ctub0djtycx, shape0), validator1 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows), default0 = computeDefaultValueMorph("files", validator1, emptyCollectionDefaults["[]"], {}, !0), default1 = computeDefaultValueMorph("branch", validator1, emptyCollectionDefaults["[]"], {}, !0), default2 = computeDefaultValueMorph("title", validator1, emptyCollectionDefaults["[]"], {}, !0), default3 = computeDefaultValueMorph("body", validator1, emptyCollectionDefaults["[]"], {}, !0);
	return validator0;
})(), validateConfig = (config) => {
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
	validateConfig(params.config);
	let config = structuredClone(params.config), autolabeler = config.autolabeler.map((rule) => {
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
}, test = (matcher, value) => (matcher.lastIndex = 0, matcher.test(value)), matchesFiles = (patterns, files) => {
	if (patterns.length === 0) return !1;
	let matches = createPathMatcher(patterns);
	return files.some(matches);
}, matchLabels = (params) => {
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
}, actionInputNames = defineActionInputNames()([
	"token",
	"config-name",
	"dry-run"
]), actionOutputNames = ["number", "labels"], intersection14wtwqx0u9zzlqR2 = { m: siteOf("required", "a string", "Unable to find a token. Please see input 'token'.") }, intersection14wtwqx0u9zzlqApply = (data, ctx) => data instanceof Object || Object(data) === data ? (!("config-name" in data) || typeof data["config-name"] == "string" || !!ctx?._e && !failsVal(ctx, data, "config-name", "domain", "a string")) && !failsIn(ctx, intersectionva77sf1b4nkweAllows, data, "token", ...missingTextOf(intersection14wtwqx0u9zzlqR2.m)) && optional1fwzlle1rytr73Apply(data, ctx) : !failsWith(ctx, data, "domain", "an object"), optional1fwzlle1rytr73Apply = (data, ctx) => {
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
}, intersection14wtwqx0u9zzlqNode), actionInputSchema = ((p0, p1) => (checkFacts(describeShape(p0), "an object with keys config-name, token"), checkInput(p0["config-name"], "string = 'release-drafter.yml'"), created0))(sharedActionInputDefinition, booleanOrStringBoolSchema), getActionInput = () => actionInputSchema.assert(resolveActionToken(readActionInputs(actionInputNames))), getConfig = async (configName, token) => {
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
		let input = getActionInput(), config = await getConfig(input["config-name"], input.token);
		if (info(`Running for event "${context.eventName || "[undefined]"}.${context.payload.action || "[undefined]"}"`), context.eventName !== "pull_request" && context.eventName !== "pull_request_target") throw Error(`Event type is wrong. Expected 'pull_request' or 'pull_request_target', received '${context.eventName}'`);
		let octokit = getGitHubOctokit(input.token), payload = context.payload, result = matchLabels({
			config,
			pullRequest: {
				files: await findGitHubPullRequestChangedFiles(getGitHubGraphql(input.token), {
					repository: {
						owner: context.repo.owner,
						name: context.repo.repo,
						serverUrl: process.env.GITHUB_SERVER_URL ?? "https://github.com"
					},
					number: payload.number
				}),
				branch: payload.pull_request.head.ref,
				title: payload.pull_request.title,
				body: payload.pull_request.body
			}
		});
		for (let match of result.matches) info(`Found label for ${match.matcher}: '${match.label}'`);
		let labelsToRemove = [];
		if (config["sync-labels"]) {
			let currentLabels = await octokit.paginate("GET /repos/{owner}/{repo}/issues/{issue_number}/labels", {
				...context.repo,
				issue_number: payload.number,
				per_page: 100
			}), managedLabels = new Set(config.autolabeler.flatMap((rule) => rule.labels.map((label) => label.toLowerCase()))), selectedLabels = new Set(result.labels.map((label) => label.toLowerCase()));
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
		error instanceof Error && setFailed(error.message);
	}
}();
export {};
