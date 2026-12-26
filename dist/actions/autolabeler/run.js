import process from "node:process";
import { Ct as $, Dt as info, F as union70lvwf156dqqyTransform, G as describeShape, I as unionmzsp1a11bklze, J as failsIn, L as emptyCollectionDefaults, M as union70lvwf156dqqyAllows, N as union70lvwf156dqqyApply, Ot as setFailed, Q as freeze, R as applyNodeErrors, St as transformsValid, T as create1qlp00v14uo0jp, Tt as core_exports, U as checkInput, V as checkFacts, X as failsListed, Y as failsKeyWith, Z as failsWith, _ as intersectionovbqhc0t5nbks, _t as setOwnValue, a as sharedActionInputDefinition, b as intersection5et56k08qt8isAllows, c as readActionInputs, d as getGitHubAdapter, et as siteOf, ft as failsVal, g as apply1v5ctub0djtycx, gt as runtimeConfig, h as createg8kf581qpoa61, ht as missingTextOf, i as resolveActionToken, l as writeActionOutputs, lt as computeDefaultValueMorph, m as escapeStringRegexp, mt as listedIssue, o as intersectionva77sf1b4nkweAllows, ot as TransformErrors, pt as keepOwn, s as defineActionInputNames, st as Traversal, t as composeConfigGet, ut as copyOf, v as intersectionovbqhc0t5nbksAllows, wt as context, x as booleanOrStringBoolSchema, xt as transformedInApply, z as assign } from "../../chunks/config.js";
// \0~arktype/intersectionqfrh040nqlhnm-1x2exqy1bzazsj
var intersectionqfrh040nqlhnm = [(data, ctx) => {
	if (!(typeof data === "string")) return !failsWith(ctx, data, "domain", "a non-empty string");
	return data.length >= 1 || !failsWith(ctx, data, "minLength", "a non-empty string");
}];
// \0~arktype/intersectionzelt4x1uc5mh0-1ac3zrf0gl91bv
var intersectionzelt4x1uc5mh0 = [(data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "a non-empty array of non-empty strings");
	if (data.length < 1) return !failsWith(ctx, data, "minLength", "a non-empty array of non-empty strings");
	for (let i = 0; i < data.length; i++) if (!intersection5et56k08qt8isAllows(data[i]) && (typeof data[i] === "string" ? !ctx?._e || failsVal(ctx, data, i, "minLength", "non-empty") : !ctx?._e || failsVal(ctx, data, i, "domain", "a string"))) return false;
	return true;
}];
// \0~arktype/union1nyvu7913oj9ep-w9bu201bdpvow
var union1nyvu7913oj9ep = [(data, ctx) => {
	switch (data) {
		case false:
		case true: return true;
	}
	return !failsWith(ctx, data, "discriminant", "a boolean");
}];
// \0~arktype/local137h9aj0zg814t
var local137h9aj0zg814t = ([intersectionqfrh040nqlhnmAllows], [intersectionovbqhc0t5nbksAllows], [intersectionzelt4x1uc5mh0Allows], [unionmzsp1a11bklzeAllows], ...refs) => {
	const intersection19flhlq1gp3411R2 = refs[0];
	const intersection19flhlq1gp3411R3 = refs[1];
	const intersection19flhlq1gp3411R4 = refs[2];
	const intersection19flhlq1gp3411R5 = refs[3];
	const intersection19flhlq1gp3411R6 = refs[4];
	const intersection19flhlq1gp3411R7 = refs[5];
	const intersection19flhlq1gp3411Allows = (data) => {
		if (!(data instanceof Object || Object(data) === data)) return false;
		if (!((!("fallback" in data) || !!(typeof data.fallback === "boolean")) && (!("stop-on-match" in data) || !!(typeof data["stop-on-match"] === "boolean")) && intersectionqfrh040nqlhnmAllows(data.label) && (!("files" in data) || !!intersectionovbqhc0t5nbksAllows(data.files)) && (!("branch" in data) || !!intersectionovbqhc0t5nbksAllows(data.branch)) && (!("title" in data) || !!intersectionovbqhc0t5nbksAllows(data.title)) && (!("body" in data) || !!intersectionovbqhc0t5nbksAllows(data.body)) && (!("labels" in data) || !!intersectionzelt4x1uc5mh0Allows(data.labels)))) return false;
		return true;
	};
	const intersection19flhlq1gp3411Apply = (data, ctx) => {
		if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
		return (!("fallback" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "fallback")) && (!("stop-on-match" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "stop-on-match")) && (!("files" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "files")) && (!("branch" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "branch")) && (!("title" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "title")) && (!("body" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "body")) && (!("labels" in data) || !failsIn(ctx, intersectionzelt4x1uc5mh0Allows, data, "labels")) && !failsIn(ctx, intersectionqfrh040nqlhnmAllows, data, "label", "a string");
	};
	const structure90kav11agh9f9Transform = (data) => {
		"use strict";
		let failed;
		let out = data;
		if (failed) return failed;
		if (!("fallback" in data)) {
			out = intersection19flhlq1gp3411R2(data);
			out.fallback = false;
		}
		if (!("stop-on-match" in data)) {
			if (out === data) out = intersection19flhlq1gp3411R2(data);
			out["stop-on-match"] = false;
		}
		if (!("files" in data)) {
			if (out === data) out = intersection19flhlq1gp3411R2(data);
			const defaulted = intersection19flhlq1gp3411R3(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (!("branch" in data)) {
			if (out === data) out = intersection19flhlq1gp3411R2(data);
			const defaulted = intersection19flhlq1gp3411R4(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (!("title" in data)) {
			if (out === data) out = intersection19flhlq1gp3411R2(data);
			const defaulted = intersection19flhlq1gp3411R5(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (!("body" in data)) {
			if (out === data) out = intersection19flhlq1gp3411R2(data);
			const defaulted = intersection19flhlq1gp3411R6(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (failed) return failed;
		if (out !== data) intersection19flhlq1gp3411R7(out, data, "fallback", "stop-on-match", "files", "branch", "title", "body", "labels", "label");
		return out;
	};
	return [
		intersection19flhlq1gp3411Allows,
		intersection19flhlq1gp3411Apply,
		structure90kav11agh9f9Transform
	];
};
// \0~arktype/localq3nxy30hbo9uy
var localq3nxy30hbo9uy = ([intersectionqfrh040nqlhnmAllows], [intersectionovbqhc0t5nbksAllows], [intersectionzelt4x1uc5mh0Allows], [unionmzsp1a11bklzeAllows], ...refs) => {
	const intersection67piww0115iczR2 = refs[0];
	const intersection67piww0115iczR3 = refs[1];
	const intersection67piww0115iczR4 = refs[2];
	const intersection67piww0115iczR5 = refs[3];
	const intersection67piww0115iczR6 = refs[4];
	const intersection67piww0115iczR7 = refs[5];
	const intersection67piww0115iczAllows = (data) => {
		if (!(data instanceof Object || Object(data) === data)) return false;
		if (!((!("fallback" in data) || !!(typeof data.fallback === "boolean")) && (!("stop-on-match" in data) || !!(typeof data["stop-on-match"] === "boolean")) && (!("label" in data) || !!intersectionqfrh040nqlhnmAllows(data.label)) && (!("files" in data) || !!intersectionovbqhc0t5nbksAllows(data.files)) && (!("branch" in data) || !!intersectionovbqhc0t5nbksAllows(data.branch)) && (!("title" in data) || !!intersectionovbqhc0t5nbksAllows(data.title)) && (!("body" in data) || !!intersectionovbqhc0t5nbksAllows(data.body)) && intersectionzelt4x1uc5mh0Allows(data.labels))) return false;
		return true;
	};
	const intersection67piww0115iczApply = (data, ctx) => {
		if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
		return (!("fallback" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "fallback")) && (!("stop-on-match" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "stop-on-match")) && (!("files" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "files")) && (!("branch" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "branch")) && (!("title" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "title")) && (!("body" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "body")) && !failsIn(ctx, intersectionzelt4x1uc5mh0Allows, data, "labels", "an array") && (!("label" in data) || !failsIn(ctx, intersectionqfrh040nqlhnmAllows, data, "label"));
	};
	const structure1faqod91vzhw8vTransform = (data) => {
		"use strict";
		let failed;
		let out = data;
		if (failed) return failed;
		if (!("fallback" in data)) {
			out = intersection67piww0115iczR2(data);
			out.fallback = false;
		}
		if (!("stop-on-match" in data)) {
			if (out === data) out = intersection67piww0115iczR2(data);
			out["stop-on-match"] = false;
		}
		if (!("files" in data)) {
			if (out === data) out = intersection67piww0115iczR2(data);
			const defaulted = intersection67piww0115iczR3(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (!("branch" in data)) {
			if (out === data) out = intersection67piww0115iczR2(data);
			const defaulted = intersection67piww0115iczR4(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (!("title" in data)) {
			if (out === data) out = intersection67piww0115iczR2(data);
			const defaulted = intersection67piww0115iczR5(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (!("body" in data)) {
			if (out === data) out = intersection67piww0115iczR2(data);
			const defaulted = intersection67piww0115iczR6(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (failed) return failed;
		if (out !== data) intersection67piww0115iczR7(out, data, "fallback", "stop-on-match", "files", "branch", "title", "body", "labels", "label");
		return out;
	};
	return [
		intersection67piww0115iczAllows,
		intersection67piww0115iczApply,
		structure1faqod91vzhw8vTransform
	];
};
// \0~arktype/local1uajuhp0rh6lbj
var local1uajuhp0rh6lbj = ([intersection19flhlq1gp3411Allows, intersection19flhlq1gp3411Apply, intersection19flhlq1gp3411Transform], [intersection67piww0115iczAllows, intersection67piww0115iczApply, intersection67piww0115iczTransform], ...refs) => {
	const union1w16utr1nwtrk2Allows = (data) => {
		if (intersection19flhlq1gp3411Allows(data)) return true;
		if (intersection67piww0115iczAllows(data)) return true;
		return false;
	};
	const union1w16utr1nwtrk2Apply = (data, ctx) => {
		const errors = [];
		ctx.pushBr();
		intersection19flhlq1gp3411Apply(data, ctx);
		if (!ctx.hasError()) {
			ctx.popBr();
			return true;
		}
		errors.push(ctx.popBr().error);
		ctx.pushBr();
		intersection67piww0115iczApply(data, ctx);
		if (!ctx.hasError()) {
			ctx.popBr();
			return true;
		}
		errors.push(ctx.popBr().error);
		return !failsListed(ctx, errors, data, listedIssue);
	};
	const union1w16utr1nwtrk2Transform = (data) => {
		"use strict";
		if (intersection19flhlq1gp3411Allows(data)) return intersection19flhlq1gp3411Transform(data);
		if (intersection67piww0115iczAllows(data)) return intersection67piww0115iczTransform(data);
		return " unset\u200B";
	};
	return [
		union1w16utr1nwtrk2Allows,
		union1w16utr1nwtrk2Apply,
		union1w16utr1nwtrk2Transform
	];
};
// \0~arktype/localh6qj4b1hmgrbx
var localh6qj4b1hmgrbx = ([union1w16utr1nwtrk2Allows, union1w16utr1nwtrk2Apply, union1w16utr1nwtrk2Transform], ...refs) => {
	const intersectionikoyex0hj4rtrR1 = refs[0];
	const intersectionikoyex0hj4rtrR2 = refs[1];
	const intersectionikoyex0hj4rtrR3 = refs[2];
	const intersectionikoyex0hj4rtrR4 = refs[3];
	const intersectionikoyex0hj4rtrAllows = (data) => {
		if (!Array.isArray(data)) return false;
		if (!sequence1yhdupo0fy8rgiAllows(data)) return false;
		return true;
	};
	const intersectionikoyex0hj4rtrApply = (data, ctx) => {
		if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
		return sequence1yhdupo0fy8rgiApply(data, ctx);
	};
	const intersectionikoyex0hj4rtrTransform = (data) => {
		"use strict";
		return structure1mkf4qg1a9hz6aTransform(data);
	};
	const sequence1yhdupo0fy8rgiAllows = (data) => {
		for (let i = 0; i < data.length; i++) if (!union1w16utr1nwtrk2Allows(data[i])) return false;
		return true;
	};
	const sequence1yhdupo0fy8rgiApply = (data, ctx) => {
		for (let i = 0; i < data.length; i++) {
			ctx.path.push(i);
			if (intersectionikoyex0hj4rtrR1(ctx) && union1w16utr1nwtrk2Allows(data[i], ctx)) intersectionikoyex0hj4rtrR2(ctx, union1w16utr1nwtrk2Transform(data[i], ctx));
			else if (!union1w16utr1nwtrk2Apply(data[i], ctx)) {
				ctx.path.pop();
				return false;
			}
			ctx.path.pop();
		}
		return true;
	};
	const sequence1yhdupo0fy8rgiTransform = (data) => {
		"use strict";
		let failed;
		let out = data;
		for (let i = 0; i < data.length; i++) {
			const element0 = data[i];
			const elementTf0 = union1w16utr1nwtrk2Transform(element0);
			if (elementTf0 !== element0) {
				if (typeof elementTf0 === "function" && elementTf0 instanceof intersectionikoyex0hj4rtrR4) failed = elementTf0.addTo(failed, i);
				else {
					if (out === data) out = intersectionikoyex0hj4rtrR3(data);
					out[i] = elementTf0;
				}
			}
		}
		if (failed) return failed;
		return out;
	};
	const structure1mkf4qg1a9hz6aTransform = (data) => {
		"use strict";
		let failed;
		let out = data;
		const transformedSequence = sequence1yhdupo0fy8rgiTransform(data);
		if (transformedSequence !== data) {
			if (typeof transformedSequence === "function" && transformedSequence instanceof intersectionikoyex0hj4rtrR4) failed = transformedSequence.addTo(failed);
			else out = transformedSequence;
		}
		if (failed) return failed;
		return out;
	};
	return [
		intersectionikoyex0hj4rtrAllows,
		intersectionikoyex0hj4rtrApply,
		intersectionikoyex0hj4rtrTransform
	];
};
// \0~arktype/local1dsw2nl1ny6mu1
var local1dsw2nl1ny6mu1 = ([intersectionikoyex0hj4rtrAllows, intersectionikoyex0hj4rtrApply, intersectionikoyex0hj4rtrTransform], [union1nyvu7913oj9epAllows], ...refs) => {
	const intersection1s3lja501ubio0R1 = refs[0];
	const intersection1s3lja501ubio0R2 = refs[1];
	const intersection1s3lja501ubio0R4 = refs[2];
	const intersection1s3lja501ubio0R5 = refs[3];
	const intersection1s3lja501ubio0R6 = refs[4];
	const intersection1s3lja501ubio0R7 = refs[5];
	const intersection1s3lja501ubio0Allows = (data) => {
		if (!(data instanceof Object || Object(data) === data)) return false;
		if (!((!("sync-labels" in data) || !!(typeof data["sync-labels"] === "boolean")) && intersectionikoyex0hj4rtrAllows(data.autolabeler))) return false;
		return true;
	};
	const intersection1s3lja501ubio0Apply = (data, ctx) => {
		if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
		return (!("sync-labels" in data) || !failsIn(ctx, union1nyvu7913oj9epAllows, data, "sync-labels")) && requiredovscxu1n7ctmrApply(data, ctx);
	};
	const requiredovscxu1n7ctmrApply = (data, ctx) => {
		if ("autolabeler" in data) {
			ctx.path.push("autolabeler");
			if (intersection1s3lja501ubio0R1(ctx) && intersectionikoyex0hj4rtrAllows(data.autolabeler, ctx)) intersection1s3lja501ubio0R2(ctx, intersectionikoyex0hj4rtrTransform(data.autolabeler, ctx));
			else if (!intersectionikoyex0hj4rtrApply(data.autolabeler, ctx)) {
				ctx.path.pop();
				return false;
			}
			ctx.path.pop();
		} else if (failsKeyWith(ctx, data, "autolabeler", "required", "an array")) return false;
		return true;
	};
	const structure1hk83vd1f913z8Transform = (data) => {
		"use strict";
		let failed;
		let out = data;
		const value0 = data.autolabeler;
		const transformed0 = intersectionikoyex0hj4rtrTransform(value0);
		if (transformed0 !== value0) {
			if (typeof transformed0 === "function" && transformed0 instanceof intersection1s3lja501ubio0R4) failed = transformed0.addTo(failed, "autolabeler");
			else {
				out = intersection1s3lja501ubio0R5(data);
				intersection1s3lja501ubio0R6(out, "autolabeler", transformed0);
			}
		}
		if (failed) return failed;
		if (!("sync-labels" in data)) {
			if (out === data) out = intersection1s3lja501ubio0R5(data);
			out["sync-labels"] = false;
		}
		if (failed) return failed;
		if (out !== data) intersection1s3lja501ubio0R7(out, data, "sync-labels", "autolabeler");
		return out;
	};
	return [
		intersection1s3lja501ubio0Allows,
		intersection1s3lja501ubio0Apply,
		structure1hk83vd1f913z8Transform
	];
};
// \0~arktype/1xno45b066ldf6-131lyfw0mon5ri
var created4 = /* @__PURE__ */ (() => {
	const shape0 = {};
	const traversals0 = local137h9aj0zg814t(intersectionqfrh040nqlhnm, intersectionovbqhc0t5nbks, intersectionzelt4x1uc5mh0, unionmzsp1a11bklze, copyOf, (data, ctx) => default0(data, ctx), (data, ctx) => default1(data, ctx), (data, ctx) => default2(data, ctx), (data, ctx) => default3(data, ctx), keepOwn);
	const traversals1 = localq3nxy30hbo9uy(intersectionqfrh040nqlhnm, intersectionovbqhc0t5nbks, intersectionzelt4x1uc5mh0, unionmzsp1a11bklze, copyOf, (data, ctx) => default0(data, ctx), (data, ctx) => default1(data, ctx), (data, ctx) => default2(data, ctx), (data, ctx) => default3(data, ctx), keepOwn);
	const traversals2 = local1uajuhp0rh6lbj(traversals0, traversals1);
	const traversals3 = localh6qj4b1hmgrbx(traversals2, transformsValid, transformedInApply, copyOf, TransformErrors);
	const traversals4 = local1dsw2nl1ny6mu1(traversals3, union1nyvu7913oj9ep, transformsValid, transformedInApply, TransformErrors, copyOf, setOwnValue, keepOwn);
	freeze(assign(shape0, {
		tfs: true,
		tApply: traversals4[1],
		tTransform: traversals4[2],
		allows: traversals4[0]
	}));
	const validator0 = create1qlp00v14uo0jp(apply1v5ctub0djtycx, shape0);
	const validator1 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows);
	const default0 = computeDefaultValueMorph("files", validator1, emptyCollectionDefaults["[]"], {}, true);
	const default1 = computeDefaultValueMorph("branch", validator1, emptyCollectionDefaults["[]"], {}, true);
	const default2 = computeDefaultValueMorph("title", validator1, emptyCollectionDefaults["[]"], {}, true);
	const default3 = computeDefaultValueMorph("body", validator1, emptyCollectionDefaults["[]"], {}, true);
	return validator0;
})();
// packages/autolabeler/src/config/config.schema.ts
var configSchema = created4;
// packages/autolabeler/src/util.ts
var regexLiteral = /^\/.+\/[AJUXgimsux]*$/;
var supportedFlags = /* @__PURE__ */ new Set("gimsuy");
/** Converts a regex literal or plain text matcher into a regular expression. */
var stringToRegex = (search) => {
	if (!regexLiteral.test(search)) return new RegExp(escapeStringRegexp(search), "g");
	const delimiter = search.lastIndexOf("/");
	const flags = [...new Set(search.slice(delimiter + 1))].filter((flag) => supportedFlags.has(flag)).join("");
	return new RegExp(search.slice(1, delimiter), flags);
};
// packages/autolabeler/src/config/validate-config.ts
/** Validates fallback rules after structural configuration parsing. */
var validateConfig = (config) => {
	const fallbacks = config.autolabeler.filter((rule) => rule.fallback);
	if (fallbacks.length > 1) throw new Error("Only one Autolabeler fallback rule is supported.");
	const fallback = fallbacks[0];
	if (fallback?.["stop-on-match"]) throw new Error("An Autolabeler rule cannot enable both 'fallback' and 'stop-on-match'.");
	if (fallback && [
		fallback.files,
		fallback.branch,
		fallback.title,
		fallback.body
	].some((matchers) => matchers.length > 0)) throw new Error("An Autolabeler fallback rule must not specify matchers.");
};
// packages/autolabeler/src/config/parse-config.ts
/** Normalizes label shorthand and compiles configured regex matchers. */
var parseConfig = (params) => {
	validateConfig(params.config);
	const config = structuredClone(params.config);
	const autolabeler = config.autolabeler.map((rule) => {
		try {
			return {
				...rule,
				labels: [...rule.labels ?? [], ...rule.label !== void 0 ? [rule.label] : []],
				branch: rule.branch.map(stringToRegex),
				title: rule.title.map(stringToRegex),
				body: rule.body.map(stringToRegex)
			};
		} catch {
			params.logger.warning(`Bad autolabeler regex: '${rule.branch.join(",")}', '${rule.title.join(",")}' or '${rule.body.join(",")}'`);
			return false;
		}
	}).filter((rule) => !!rule);
	return {
		...config,
		autolabeler
	};
};
// packages/autolabeler/src/path-matcher.ts
var trimTrailingUnescapedSpaces = (pattern) => {
	let end = pattern.length;
	while (end > 0 && pattern[end - 1] === " ") {
		let backslashes = 0;
		for (let index = end - 2; index >= 0 && pattern[index] === "\\"; index--) backslashes++;
		if (backslashes % 2 === 1) break;
		end--;
	}
	return pattern.slice(0, end);
};
var compileRule = (pattern) => {
	let source = trimTrailingUnescapedSpaces(pattern);
	if (!source || source.startsWith("#")) return void 0;
	const negated = source.startsWith("!");
	if (negated) source = source.slice(1);
	const directoryOnly = source.endsWith("/") && !source.endsWith("/**/");
	if (directoryOnly) source = source.slice(0, -1);
	else if (source.endsWith("/**/")) source = source.slice(0, -1);
	const anchored = source.startsWith("/");
	if (anchored) source = source.slice(1);
	if (!source) return void 0;
	return {
		directoryOnly,
		negated,
		matcher: new $(source, {
			dot: true,
			matchBase: !anchored && !source.includes("/"),
			nobrace: true,
			nocomment: true,
			noext: true,
			nonegate: true,
			platform: "linux"
		})
	};
};
/** Compiles ordered gitignore-style patterns into a path predicate. */
var createPathMatcher = (patterns) => {
	const rules = patterns.flatMap((pattern) => {
		const rule = compileRule(pattern);
		return rule ? [rule] : [];
	});
	return (path) => {
		const segments = path.split("/").filter(Boolean);
		for (const [index] of segments.entries()) {
			const candidate = segments.slice(0, index + 1).join("/");
			const directory = index < segments.length - 1;
			let ignored = false;
			for (const rule of rules) {
				if (rule.directoryOnly && !directory) continue;
				if (rule.matcher.match(candidate)) ignored = !rule.negated;
			}
			if (directory && ignored) return true;
			if (!directory) return ignored;
		}
		return false;
	};
};
// packages/autolabeler/src/match-labels.ts
var test = (matcher, value) => {
	matcher.lastIndex = 0;
	return matcher.test(value);
};
var matchesFiles = (patterns, files) => {
	if (patterns.length === 0) return false;
	const matches = createPathMatcher(patterns);
	return files.some(matches);
};
/** Evaluates rules in configuration order, stopping on request or adding a fallback. */
var matchLabels = (params) => {
	const { config, pullRequest } = params;
	const labels = /* @__PURE__ */ new Set();
	const matches = [];
	for (const rule of config.autolabeler) {
		if (rule.fallback) continue;
		const body = pullRequest.body;
		let matcher;
		if (matchesFiles(rule.files, pullRequest.files)) matcher = "files";
		else if (rule.branch.some((regex) => test(regex, pullRequest.branch))) matcher = "branch";
		else if (rule.title.some((regex) => test(regex, pullRequest.title))) matcher = "title";
		else if (body != null && rule.body.some((regex) => test(regex, body))) matcher = "body";
		if (matcher) {
			for (const label of rule.labels) {
				labels.add(label);
				matches.push({
					label,
					matcher
				});
			}
			if (rule["stop-on-match"]) break;
		}
	}
	const fallback = config.autolabeler.find((rule) => rule.fallback);
	if (labels.size === 0 && fallback) for (const label of fallback.labels) {
		labels.add(label);
		matches.push({
			label,
			matcher: "fallback"
		});
	}
	return {
		labels: [...labels],
		matches
	};
};
// packages/gh-actions/src/autolabeler/action-metadata.ts
var actionInputNames = defineActionInputNames()([
	"token",
	"config-name",
	"dry-run"
]);
var actionOutputNames = ["number", "labels"];
// \0~arktype/intersection14wtwqx0u9zzlq-fz8leo0ezni6e
var intersection14wtwqx0u9zzlqR2 = { m: siteOf("required", "a string", "Unable to find a token. Please see input 'token'.") };
var intersection14wtwqx0u9zzlqApply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return (!("config-name" in data) || !(!(typeof data["config-name"] === "string") && (!ctx?._e || failsVal(ctx, data, "config-name", "domain", "a string")))) && !failsIn(ctx, intersectionva77sf1b4nkweAllows, data, "token", ...missingTextOf(intersection14wtwqx0u9zzlqR2.m)) && optional1fwzlle1rytr73Apply(data, ctx);
};
var optional1fwzlle1rytr73Apply = (data, ctx) => {
	if ("dry-run" in data) {
		ctx.path.push("dry-run");
		if (transformsValid(ctx) && union70lvwf156dqqyAllows(data["dry-run"], ctx)) transformedInApply(ctx, union70lvwf156dqqyTransform(data["dry-run"], ctx));
		else if (!union70lvwf156dqqyApply(data["dry-run"], ctx)) {
			ctx.path.pop();
			return false;
		}
		ctx.path.pop();
	}
	return true;
};
var structure3xi2ur079g4mtTransform = (data, ctx) => {
	"use strict";
	const errN = ctx.errN;
	let out = data;
	const value0 = data["dry-run"];
	let transformed0 = value0;
	if ("dry-run" in data) {
		ctx.path.push("dry-run");
		transformed0 = union70lvwf156dqqyTransform(value0, ctx);
		ctx.path.pop();
	}
	if (!Object.is(transformed0, value0)) {
		out = copyOf(data);
		setOwnValue(out, "dry-run", transformed0);
	}
	if (ctx.errN > errN) return data;
	if (!("config-name" in data)) {
		if (out === data) out = copyOf(data);
		out["config-name"] = "release-drafter.yml";
	}
	if (ctx.errN > errN) return data;
	if (out !== data) keepOwn(out, data, "config-name", "token", "dry-run");
	return out;
};
var intersection14wtwqx0u9zzlqTransform = structure3xi2ur079g4mtTransform;
var intersection14wtwqx0u9zzlq = [
	(data) => {
		if (!(data instanceof Object || Object(data) === data)) return false;
		if (!((!("config-name" in data) || !!(typeof data["config-name"] === "string")) && intersectionva77sf1b4nkweAllows(data.token) && (!("dry-run" in data) || !!union70lvwf156dqqyAllows(data["dry-run"])))) return false;
		return true;
	},
	intersection14wtwqx0u9zzlqApply,
	intersection14wtwqx0u9zzlqTransform
];
var intersection14wtwqx0u9zzlqNode = /* @__PURE__ */ (() => freeze({
	tfs: true,
	tApply: intersection14wtwqx0u9zzlq[1],
	tTransform: intersection14wtwqx0u9zzlq[2],
	allows: intersection14wtwqx0u9zzlq[0]
}))();
// \0~arktype/apply13awq4b1pdlv8e
var apply13awq4b1pdlv8e = (node, allows = node.allows, tTransform = node.tTransform) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const ctx = new Traversal(data, runtimeConfig);
		const result = tTransform(data, ctx);
		return ctx.hasError() ? ctx.fin(onFail) : result;
	};
};
// \0~arktype/h8rfx7101t1zo-1nm7h1t15hmss7
var created0 = /* @__PURE__ */ (() => {
	return create1qlp00v14uo0jp(apply13awq4b1pdlv8e, intersection14wtwqx0u9zzlqNode);
})();
var factory0 = (p0, p1) => {
	checkFacts(describeShape(p0), "an object with keys config-name, token");
	checkInput(p0["config-name"], "string = 'release-drafter.yml'");
	return created0;
};
// packages/gh-actions/src/autolabeler/action-input.schema.ts
var actionInputSchema = /* @__PURE__ */ factory0(sharedActionInputDefinition, booleanOrStringBoolSchema);
// packages/gh-actions/src/autolabeler/get-action-inputs.ts
var getActionInput = () => actionInputSchema.assert(resolveActionToken(readActionInputs(actionInputNames)));
// packages/gh-actions/src/autolabeler/get-config.ts
var getConfig = async (configName, token) => {
	const { config, contexts } = await composeConfigGet(configName, context, token);
	if (contexts.length > 1) info(`Config was fetched from ${contexts.length} different contexts.`);
	else if (contexts.length === 1) {
		const source = contexts[0];
		info(`Config fetched ${source.scheme === "file" ? "locally" : `on remote "${source.repo.owner}/${source.repo.repo}${source.ref ? `@${source.ref}` : ""}"${source.ref ? "" : " on the default branch"}`}.`);
	}
	return parseConfig({
		config: configSchema.assert(config),
		logger: core_exports
	});
};
// packages/gh-actions/src/autolabeler/runner.ts
/** Run the Autolabeler action using package-owned config and matching logic. */
async function run() {
	try {
		const input = getActionInput();
		const config = await getConfig(input["config-name"], input.token);
		info(`Running for event "${context.eventName || "[undefined]"}.${context.payload.action || "[undefined]"}"`);
		if (context.eventName !== "pull_request" && context.eventName !== "pull_request_target") throw new Error(`Event type is wrong. Expected 'pull_request' or 'pull_request_target', received '${context.eventName}'`);
		const adapter = getGitHubAdapter(input.token);
		const payload = context.payload;
		const files = await adapter.findPullRequestChangedFiles({
			repository: {
				owner: context.repo.owner,
				name: context.repo.repo,
				serverUrl: process.env.GITHUB_SERVER_URL ?? "https://github.com"
			},
			number: payload.number
		});
		const result = matchLabels({
			config,
			pullRequest: {
				files,
				branch: payload.pull_request.head.ref,
				title: payload.pull_request.title,
				body: payload.pull_request.body
			}
		});
		for (const match of result.matches) info(`Found label for ${match.matcher}: '${match.label}'`);
		const labelsToRemove = [];
		if (config["sync-labels"]) {
			const currentLabels = await adapter.octokit.paginate(adapter.octokit.rest.issues.listLabelsOnIssue, {
				...context.repo,
				issue_number: payload.number,
				per_page: 100
			});
			const managedLabels = new Set(config.autolabeler.flatMap((rule) => rule.labels.map((label) => label.toLowerCase())));
			const selectedLabels = new Set(result.labels.map((label) => label.toLowerCase()));
			for (const { name } of currentLabels) if (managedLabels.has(name.toLowerCase()) && !selectedLabels.has(name.toLowerCase())) labelsToRemove.push(name);
		}
		if (result.labels.length > 0) {
			if (input["dry-run"]) info(`[dry-run] Would add labels [${result.labels.join(", ")}] to PR #${payload.number}`);
			else await adapter.octokit.rest.issues.addLabels({
				...context.repo,
				issue_number: payload.number,
				labels: result.labels
			});
		}
		for (const name of labelsToRemove) if (input["dry-run"]) info(`[dry-run] Would remove label '${name}' from PR #${payload.number}`);
		else {
			await adapter.octokit.rest.issues.removeLabel({
				...context.repo,
				issue_number: payload.number,
				name
			});
			info(`Removed label '${name}' from PR #${payload.number}`);
		}
		writeActionOutputs(actionOutputNames, {
			number: payload.number.toString(),
			labels: result.labels.length > 0 ? result.labels.join(",") : void 0
		});
	} catch (error) {
		if (error instanceof Error) setFailed(error.message);
	}
}
// packages/gh-actions/src/autolabeler/run.ts
/*! release-drafter-action-entry:autolabeler */
/* node:coverage ignore file -- @preserve */
await run();
export {};
