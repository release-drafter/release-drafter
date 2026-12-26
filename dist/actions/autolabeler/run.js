import process from "node:process";
import { Ct as createPathMatcher, Dt as setFailed, Et as info, F as union70lvwf156dqqyTransform, G as describeShape, I as unionmzsp1a11bklze, J as failsIn, L as emptyCollectionDefaults, M as union70lvwf156dqqyAllows, N as union70lvwf156dqqyApply, Q as freeze, R as applyNodeErrors, St as transformsValid, T as create1qlp00v14uo0jp, U as checkInput, V as checkFacts, X as failsListed, Y as failsKeyWith, Z as failsWith, _ as intersectionovbqhc0t5nbks, _t as setOwnValue, a as sharedActionInputDefinition, b as intersection5et56k08qt8isAllows, c as readActionInputs, d as getGitHubAdapter, et as siteOf, ft as failsVal, g as apply1v5ctub0djtycx, gt as runtimeConfig, h as createg8kf581qpoa61, ht as missingTextOf, i as resolveActionToken, l as writeActionOutputs, lt as computeDefaultValueMorph, m as stringToRegex, mt as listedIssue, o as intersectionva77sf1b4nkweAllows, ot as TransformErrors, pt as keepOwn, s as defineActionInputNames, st as Traversal, t as composeConfigGet, u as actionLogger, ut as copyOf, v as intersectionovbqhc0t5nbksAllows, wt as context, x as booleanOrStringBoolSchema, xt as transformedInApply, z as assign } from "../../chunks/config.js";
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
}], local137h9aj0zg814t = ([intersectionqfrh040nqlhnmAllows], [intersectionovbqhc0t5nbksAllows], [intersectionzelt4x1uc5mh0Allows], [unionmzsp1a11bklzeAllows], ...refs) => {
	let intersection19flhlq1gp3411R2 = refs[0], intersection19flhlq1gp3411R3 = refs[1], intersection19flhlq1gp3411R4 = refs[2], intersection19flhlq1gp3411R5 = refs[3], intersection19flhlq1gp3411R6 = refs[4], intersection19flhlq1gp3411R7 = refs[5];
	return [
		(data) => !(!(data instanceof Object || Object(data) === data) || "fallback" in data && typeof data.fallback != "boolean" || "stop-on-match" in data && typeof data["stop-on-match"] != "boolean" || !intersectionqfrh040nqlhnmAllows(data.label) || "files" in data && !intersectionovbqhc0t5nbksAllows(data.files) || "branch" in data && !intersectionovbqhc0t5nbksAllows(data.branch) || "title" in data && !intersectionovbqhc0t5nbksAllows(data.title) || "body" in data && !intersectionovbqhc0t5nbksAllows(data.body) || "labels" in data && !intersectionzelt4x1uc5mh0Allows(data.labels)),
		(data, ctx) => data instanceof Object || Object(data) === data ? (!("fallback" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "fallback")) && (!("stop-on-match" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "stop-on-match")) && (!("files" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "files")) && (!("branch" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "branch")) && (!("title" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "title")) && (!("body" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "body")) && (!("labels" in data) || !failsIn(ctx, intersectionzelt4x1uc5mh0Allows, data, "labels")) && !failsIn(ctx, intersectionqfrh040nqlhnmAllows, data, "label", "a string") : !failsWith(ctx, data, "domain", "an object"),
		(data) => {
			let failed, out = data;
			if (failed) return failed;
			if ("fallback" in data || (out = intersection19flhlq1gp3411R2(data), out.fallback = !1), "stop-on-match" in data || (out === data && (out = intersection19flhlq1gp3411R2(data)), out["stop-on-match"] = !1), !("files" in data)) {
				out === data && (out = intersection19flhlq1gp3411R2(data));
				let defaulted = intersection19flhlq1gp3411R3(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			if (!("branch" in data)) {
				out === data && (out = intersection19flhlq1gp3411R2(data));
				let defaulted = intersection19flhlq1gp3411R4(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			if (!("title" in data)) {
				out === data && (out = intersection19flhlq1gp3411R2(data));
				let defaulted = intersection19flhlq1gp3411R5(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			if (!("body" in data)) {
				out === data && (out = intersection19flhlq1gp3411R2(data));
				let defaulted = intersection19flhlq1gp3411R6(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			return failed || (out !== data && intersection19flhlq1gp3411R7(out, data, "fallback", "stop-on-match", "files", "branch", "title", "body", "labels", "label"), out);
		}
	];
}, localq3nxy30hbo9uy = ([intersectionqfrh040nqlhnmAllows], [intersectionovbqhc0t5nbksAllows], [intersectionzelt4x1uc5mh0Allows], [unionmzsp1a11bklzeAllows], ...refs) => {
	let intersection67piww0115iczR2 = refs[0], intersection67piww0115iczR3 = refs[1], intersection67piww0115iczR4 = refs[2], intersection67piww0115iczR5 = refs[3], intersection67piww0115iczR6 = refs[4], intersection67piww0115iczR7 = refs[5];
	return [
		(data) => !(!(data instanceof Object || Object(data) === data) || "fallback" in data && typeof data.fallback != "boolean" || "stop-on-match" in data && typeof data["stop-on-match"] != "boolean" || "label" in data && !intersectionqfrh040nqlhnmAllows(data.label) || "files" in data && !intersectionovbqhc0t5nbksAllows(data.files) || "branch" in data && !intersectionovbqhc0t5nbksAllows(data.branch) || "title" in data && !intersectionovbqhc0t5nbksAllows(data.title) || "body" in data && !intersectionovbqhc0t5nbksAllows(data.body) || !intersectionzelt4x1uc5mh0Allows(data.labels)),
		(data, ctx) => data instanceof Object || Object(data) === data ? (!("fallback" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "fallback")) && (!("stop-on-match" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "stop-on-match")) && (!("files" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "files")) && (!("branch" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "branch")) && (!("title" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "title")) && (!("body" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "body")) && !failsIn(ctx, intersectionzelt4x1uc5mh0Allows, data, "labels", "an array") && (!("label" in data) || !failsIn(ctx, intersectionqfrh040nqlhnmAllows, data, "label")) : !failsWith(ctx, data, "domain", "an object"),
		(data) => {
			let failed, out = data;
			if (failed) return failed;
			if ("fallback" in data || (out = intersection67piww0115iczR2(data), out.fallback = !1), "stop-on-match" in data || (out === data && (out = intersection67piww0115iczR2(data)), out["stop-on-match"] = !1), !("files" in data)) {
				out === data && (out = intersection67piww0115iczR2(data));
				let defaulted = intersection67piww0115iczR3(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			if (!("branch" in data)) {
				out === data && (out = intersection67piww0115iczR2(data));
				let defaulted = intersection67piww0115iczR4(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			if (!("title" in data)) {
				out === data && (out = intersection67piww0115iczR2(data));
				let defaulted = intersection67piww0115iczR5(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			if (!("body" in data)) {
				out === data && (out = intersection67piww0115iczR2(data));
				let defaulted = intersection67piww0115iczR6(out);
				defaulted !== out && (failed = defaulted.addTo(failed));
			}
			return failed || (out !== data && intersection67piww0115iczR7(out, data, "fallback", "stop-on-match", "files", "branch", "title", "body", "labels", "label"), out);
		}
	];
}, local1uajuhp0rh6lbj = ([intersection19flhlq1gp3411Allows, intersection19flhlq1gp3411Apply, intersection19flhlq1gp3411Transform], [intersection67piww0115iczAllows, intersection67piww0115iczApply, intersection67piww0115iczTransform], ...refs) => [
	(data) => !!(intersection19flhlq1gp3411Allows(data) || intersection67piww0115iczAllows(data)),
	(data, ctx) => {
		let errors = [];
		return ctx.pushBr(), intersection19flhlq1gp3411Apply(data, ctx), !ctx.hasError() || (errors.push(ctx.popBr().error), ctx.pushBr(), intersection67piww0115iczApply(data, ctx), !ctx.hasError()) ? (ctx.popBr(), !0) : (errors.push(ctx.popBr().error), !failsListed(ctx, errors, data, listedIssue));
	},
	(data) => intersection19flhlq1gp3411Allows(data) ? intersection19flhlq1gp3411Transform(data) : intersection67piww0115iczAllows(data) ? intersection67piww0115iczTransform(data) : " unset\u200B"
], localh6qj4b1hmgrbx = ([union1w16utr1nwtrk2Allows, union1w16utr1nwtrk2Apply, union1w16utr1nwtrk2Transform], ...refs) => {
	let intersectionikoyex0hj4rtrR1 = refs[0], intersectionikoyex0hj4rtrR2 = refs[1], intersectionikoyex0hj4rtrR3 = refs[2], intersectionikoyex0hj4rtrR4 = refs[3], intersectionikoyex0hj4rtrAllows = (data) => !(!Array.isArray(data) || !sequence1yhdupo0fy8rgiAllows(data)), intersectionikoyex0hj4rtrApply = (data, ctx) => Array.isArray(data) ? sequence1yhdupo0fy8rgiApply(data, ctx) : !failsWith(ctx, data, "proto", "an array"), intersectionikoyex0hj4rtrTransform = (data) => structure1mkf4qg1a9hz6aTransform(data), sequence1yhdupo0fy8rgiAllows = (data) => {
		for (let i = 0; i < data.length; i++) if (!union1w16utr1nwtrk2Allows(data[i])) return !1;
		return !0;
	}, sequence1yhdupo0fy8rgiApply = (data, ctx) => {
		for (let i = 0; i < data.length; i++) {
			if (ctx.path.push(i), intersectionikoyex0hj4rtrR1(ctx) && union1w16utr1nwtrk2Allows(data[i], ctx)) intersectionikoyex0hj4rtrR2(ctx, union1w16utr1nwtrk2Transform(data[i], ctx));
			else if (!union1w16utr1nwtrk2Apply(data[i], ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		}
		return !0;
	}, sequence1yhdupo0fy8rgiTransform = (data) => {
		let failed, out = data;
		for (let i = 0; i < data.length; i++) {
			let element0 = data[i], elementTf0 = union1w16utr1nwtrk2Transform(element0);
			elementTf0 !== element0 && (typeof elementTf0 == "function" && elementTf0 instanceof intersectionikoyex0hj4rtrR4 ? failed = elementTf0.addTo(failed, i) : (out === data && (out = intersectionikoyex0hj4rtrR3(data)), out[i] = elementTf0));
		}
		return failed || out;
	}, structure1mkf4qg1a9hz6aTransform = (data) => {
		let failed, out = data, transformedSequence = sequence1yhdupo0fy8rgiTransform(data);
		return transformedSequence !== data && (typeof transformedSequence == "function" && transformedSequence instanceof intersectionikoyex0hj4rtrR4 ? failed = transformedSequence.addTo(failed) : out = transformedSequence), failed || out;
	};
	return [
		intersectionikoyex0hj4rtrAllows,
		intersectionikoyex0hj4rtrApply,
		intersectionikoyex0hj4rtrTransform
	];
}, local1dsw2nl1ny6mu1 = ([intersectionikoyex0hj4rtrAllows, intersectionikoyex0hj4rtrApply, intersectionikoyex0hj4rtrTransform], [union1nyvu7913oj9epAllows], ...refs) => {
	let intersection1s3lja501ubio0R1 = refs[0], intersection1s3lja501ubio0R2 = refs[1], intersection1s3lja501ubio0R4 = refs[2], intersection1s3lja501ubio0R5 = refs[3], intersection1s3lja501ubio0R6 = refs[4], intersection1s3lja501ubio0R7 = refs[5], intersection1s3lja501ubio0Allows = (data) => !(!(data instanceof Object || Object(data) === data) || "sync-labels" in data && typeof data["sync-labels"] != "boolean" || !intersectionikoyex0hj4rtrAllows(data.autolabeler)), intersection1s3lja501ubio0Apply = (data, ctx) => data instanceof Object || Object(data) === data ? (!("sync-labels" in data) || !failsIn(ctx, union1nyvu7913oj9epAllows, data, "sync-labels")) && requiredovscxu1n7ctmrApply(data, ctx) : !failsWith(ctx, data, "domain", "an object"), requiredovscxu1n7ctmrApply = (data, ctx) => {
		if ("autolabeler" in data) {
			if (ctx.path.push("autolabeler"), intersection1s3lja501ubio0R1(ctx) && intersectionikoyex0hj4rtrAllows(data.autolabeler, ctx)) intersection1s3lja501ubio0R2(ctx, intersectionikoyex0hj4rtrTransform(data.autolabeler, ctx));
			else if (!intersectionikoyex0hj4rtrApply(data.autolabeler, ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		} else if (failsKeyWith(ctx, data, "autolabeler", "required", "an array")) return !1;
		return !0;
	};
	return [
		intersection1s3lja501ubio0Allows,
		intersection1s3lja501ubio0Apply,
		(data) => {
			let failed, out = data, value0 = data.autolabeler, transformed0 = intersectionikoyex0hj4rtrTransform(value0);
			return transformed0 !== value0 && (typeof transformed0 == "function" && transformed0 instanceof intersection1s3lja501ubio0R4 ? failed = transformed0.addTo(failed, "autolabeler") : (out = intersection1s3lja501ubio0R5(data), intersection1s3lja501ubio0R6(out, "autolabeler", transformed0))), failed || ("sync-labels" in data || (out === data && (out = intersection1s3lja501ubio0R5(data)), out["sync-labels"] = !1), failed) ? failed : (out !== data && intersection1s3lja501ubio0R7(out, data, "sync-labels", "autolabeler"), out);
		}
	];
}, configSchema = (() => {
	let shape0 = {}, traversals4 = local1dsw2nl1ny6mu1(localh6qj4b1hmgrbx(local1uajuhp0rh6lbj(local137h9aj0zg814t(intersectionqfrh040nqlhnm, intersectionovbqhc0t5nbks, intersectionzelt4x1uc5mh0, unionmzsp1a11bklze, copyOf, (data, ctx) => default0(data, ctx), (data, ctx) => default1(data, ctx), (data, ctx) => default2(data, ctx), (data, ctx) => default3(data, ctx), keepOwn), localq3nxy30hbo9uy(intersectionqfrh040nqlhnm, intersectionovbqhc0t5nbks, intersectionzelt4x1uc5mh0, unionmzsp1a11bklze, copyOf, (data, ctx) => default0(data, ctx), (data, ctx) => default1(data, ctx), (data, ctx) => default2(data, ctx), (data, ctx) => default3(data, ctx), keepOwn)), transformsValid, transformedInApply, copyOf, TransformErrors), union1nyvu7913oj9ep, transformsValid, transformedInApply, TransformErrors, copyOf, setOwnValue, keepOwn);
	freeze(assign(shape0, {
		tfs: !0,
		tApply: traversals4[1],
		tTransform: traversals4[2],
		allows: traversals4[0]
	}));
	let validator0 = create1qlp00v14uo0jp(apply1v5ctub0djtycx, shape0), validator1 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows), default0 = computeDefaultValueMorph("files", validator1, emptyCollectionDefaults["[]"], {}, !0), default1 = computeDefaultValueMorph("branch", validator1, emptyCollectionDefaults["[]"], {}, !0), default2 = computeDefaultValueMorph("title", validator1, emptyCollectionDefaults["[]"], {}, !0), default3 = computeDefaultValueMorph("body", validator1, emptyCollectionDefaults["[]"], {}, !0);
	return validator0;
})(), validateConfig = (config) => {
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
		let adapter = getGitHubAdapter(input.token), payload = context.payload, result = matchLabels({
			config,
			pullRequest: {
				files: await adapter.findPullRequestChangedFiles({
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
			let currentLabels = await adapter.octokit.paginate("GET /repos/{owner}/{repo}/issues/{issue_number}/labels", {
				...context.repo,
				issue_number: payload.number,
				per_page: 100
			}), managedLabels = new Set(config.autolabeler.flatMap((rule) => rule.labels.map((label) => label.toLowerCase()))), selectedLabels = new Set(result.labels.map((label) => label.toLowerCase()));
			for (let { name } of currentLabels) managedLabels.has(name.toLowerCase()) && !selectedLabels.has(name.toLowerCase()) && labelsToRemove.push(name);
		}
		result.labels.length > 0 && (input["dry-run"] ? info(`[dry-run] Would add labels [${result.labels.join(", ")}] to PR #${payload.number}`) : await adapter.octokit.request("POST /repos/{owner}/{repo}/issues/{issue_number}/labels", {
			...context.repo,
			issue_number: payload.number,
			labels: result.labels
		}));
		for (let name of labelsToRemove) input["dry-run"] ? info(`[dry-run] Would remove label '${name}' from PR #${payload.number}`) : (await adapter.octokit.request("DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}", {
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
