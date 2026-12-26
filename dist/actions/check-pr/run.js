import { Dt as error, H as checkFacts, K as describeShape, Ot as info, Q as failsWith, Tt as context, V as checkDigest, W as checkInput, X as failsKeyWith, Y as failsIn, a as sharedActionInputDefinition, at as Issues, c as readActionInputs, dt as copyOf, gt as missingTextOf, i as resolveActionToken, it as unreadErrors, kt as setFailed, l as writeActionOutputs, mt as keepOwn, o as intersectionva77sf1b4nkweAllows, ot as ThrownIssues, pt as failsVal, r as ConfigError, s as defineActionInputNames, tt as siteOf, u as actionLogger, x as intersection5et56k08qt8isAllows, xt as throwOnDefault } from "../../chunks/config.js";
import { _ as evaluateCategories, h as intersectionjwoce80uu70f1Allows, n as mergeInputAndConfig, t as getReleaseDrafterConfig, x as matchesCategoryCondition } from "../../chunks/get-release-drafter-config.js";
// \0~arktype/create1u4lwxh08sz9pd-1py7g121k28i9p
var create1u4lwxh08sz9pd = (allows, transform) => {
	const validator = (data, pipedFromCtx, onFail) => allows(data) ? transform ? transform(data) : data : unreadErrors(allows, data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail);
	validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault);
	validator.allows = allows;
	return validator;
};
// packages/core/src/pull-request-validation.ts
/** Remove path predicates and conditions that contain only path predicates. */
var projectPullRequestValidationCategories = (categories) => categories.flatMap((category) => {
	if (category.when.length === 0) return [category];
	const when = category.when.flatMap((condition) => {
		if (condition.conventional === void 0 && condition.labels.length === 0) return [];
		return [{
			...condition,
			paths: []
		}];
	});
	return when.length > 0 ? [{
		...category,
		when
	}] : [];
});
/** Evaluate whether a pull request's title or labels select a non-fallback category. */
var evaluatePullRequest = (pullRequest, categories) => {
	const evaluation = evaluateCategories(pullRequest, projectPullRequestValidationCategories(categories));
	if (!evaluation.included) return {
		valid: true,
		skipped: true,
		labels: evaluation.matchedLabels
	};
	const selectedCount = evaluation.changelogCategories.length + evaluation.versionResolverCategories.length;
	return {
		labels: evaluation.matchedLabels,
		valid: selectedCount > 0 && !evaluation.fallbackOnly,
		skipped: false,
		selectedCategoryCount: selectedCount
	};
};
// packages/gh-actions/src/check-pr/action-metadata.ts
var actionInputNames = defineActionInputNames()(["config-name", "token"]);
var actionOutputNames = ["labels"];
// \0~arktype/intersection9437lk1ao10rs
var intersection9437lk1ao10rsAllows = (data, ctx) => {
	return typeof data.name === "string" || !failsKeyWith(ctx, data, "name", "domain", "a string");
};
// \0~arktype/union5r8vuo03b3os8
var union5r8vuo03b3os8Allows = (data, ctx) => {
	return typeof data === "string" ? true : (typeof data === "object" ? data !== null : typeof data === "function") ? intersection9437lk1ao10rsAllows(data, ctx) : !failsWith(ctx, data, "discriminant", "a string or an object");
};
// \0~arktype/union1wnx9rr09njy6z
var union1wnx9rr09njy6zAllows = (data, ctx) => {
	switch (data) {
		case "edited":
		case "labeled":
		case "opened":
		case "ready_for_review":
		case "reopened":
		case "synchronize":
		case "unlabeled": return true;
	}
	return !failsWith(ctx, data, "discriminant", "\"edited\", \"labeled\", \"opened\", \"ready_for_review\", \"reopened\", \"synchronize\" or \"unlabeled\"");
};
// \0~arktype/intersectionaop45s176mvzr
var intersectionaop45s176mvzrAllows = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return !failsIn(ctx, intersection5et56k08qt8isAllows, data, "ref", "a string");
};
// \0~arktype/intersection104vf1d1hokt1q
var intersection104vf1d1hokt1qAllows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (failsIn(ctx, union5r8vuo03b3os8Allows, data, i)) return false;
	return true;
};
// \0~arktype/intersection1ntld7y183ovts
var intersection1ntld7y183ovtsAllows = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return !failsIn(ctx, intersection5et56k08qt8isAllows, data, "title", "a string") && !failsIn(ctx, intersection104vf1d1hokt1qAllows, data, "labels", "an array") && !failsIn(ctx, intersectionaop45s176mvzrAllows, data, "base", "an object");
};
// \0~arktype/intersection1zjtfl0ly9d9r
var intersection1zjtfl0ly9d9rAllows = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return !failsIn(ctx, union1wnx9rr09njy6zAllows, data, "action", "\"edited\", \"labeled\", \"opened\", \"ready_for_review\", \"reopened\", \"synchronize\" or \"unlabeled\"") && !failsIn(ctx, intersectionjwoce80uu70f1Allows, data, "number", "a number") && !failsIn(ctx, intersection1ntld7y183ovtsAllows, data, "pull_request", "an object");
};
// \0~arktype/f1owpb02pq95k-jqin0o1254j9g
var created1 = /* @__PURE__ */ (() => {
	return create1u4lwxh08sz9pd(intersection1zjtfl0ly9d9rAllows);
})();
var factory0$1 = (p0) => {
	checkDigest(p0, "1vc9w9omhzz");
	return created1;
};
// packages/gh-actions/src/check-pr/event.ts
var supportedPullRequestActions = [
	"opened",
	"edited",
	"synchronize",
	"reopened",
	"labeled",
	"unlabeled",
	"ready_for_review"
];
var pullRequestEventSchema = /* @__PURE__ */ factory0$1(supportedPullRequestActions);
/** Validate and normalize the current pull request webhook payload. */
var parsePullRequestEvent = (eventName, payload) => {
	if (eventName !== "pull_request" && eventName !== "pull_request_target") throw new Error(`Unsupported event '${eventName || "[undefined]"}'. Expected 'pull_request' or 'pull_request_target'.`);
	const result = pullRequestEventSchema(payload);
	if (result instanceof Issues) {
		const actionIssue = result.issues.find((issue) => issue.path.length === 1 && issue.path[0] === "action" && issue.code !== "required");
		if (actionIssue) throw new Error(`Unsupported pull request action '${String(actionIssue.data)}'. Supported actions: ${supportedPullRequestActions.join(", ")}.`, { cause: new ThrownIssues(result) });
		throw new Error(`Malformed pull request event: ${result.summary}`, { cause: new ThrownIssues(result) });
	}
	return {
		number: result.number,
		title: result.pull_request.title,
		labels: result.pull_request.labels.map((label) => typeof label === "string" ? label : label.name),
		baseRef: result.pull_request.base.ref
	};
};
// \0~arktype/intersection1u5g4q214g90k9
var intersection1u5g4q214g90k9R2 = { m: siteOf("required", "a string", "Unable to find a token. Please see input 'token'.") };
var intersection1u5g4q214g90k9Allows = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return (!("config-name" in data) || !(!(typeof data["config-name"] === "string") && (!ctx?._e || failsVal(ctx, data, "config-name", "domain", "a string")))) && !failsIn(ctx, intersectionva77sf1b4nkweAllows, data, "token", ...missingTextOf(intersection1u5g4q214g90k9R2.m));
};
var structurezbsd9416lxw4zTransform = (data) => {
	"use strict";
	let out = data;
	if (!("config-name" in data)) {
		out = copyOf(data);
		out["config-name"] = "release-drafter.yml";
	}
	if (out !== data) keepOwn(out, data, "config-name", "token");
	return out;
};
var intersection1u5g4q214g90k9Transform = structurezbsd9416lxw4zTransform;
// \0~arktype/createl3dydf1m9ejyc-1s5s8rl035n8zo
var createl3dydf1m9ejyc = (allows, transform) => create1u4lwxh08sz9pd(allows, transform);
// \0~arktype/17e9vx0ch3ho6-sdsiy11oqdene
var created0 = /* @__PURE__ */ (() => {
	return createl3dydf1m9ejyc(intersection1u5g4q214g90k9Allows, intersection1u5g4q214g90k9Transform);
})();
var factory0 = (p0) => {
	checkFacts(describeShape(p0), "an object with keys config-name, token");
	checkInput(p0["config-name"], "string = 'release-drafter.yml'");
	return created0;
};
// packages/gh-actions/src/check-pr/action-input.schema.ts
var actionInputSchema = /* @__PURE__ */ factory0(sharedActionInputDefinition);
// packages/gh-actions/src/check-pr/get-action-inputs.ts
var getActionInput = () => actionInputSchema.assert(resolveActionToken(readActionInputs(actionInputNames)));
// packages/gh-actions/src/check-pr/get-config.ts
var getConfig = async (configName, token, ref = context.ref) => getReleaseDrafterConfig(configName, {
	ref,
	repo: context.repo
}, token);
// packages/gh-actions/src/check-pr/runner.ts
var defaultDependencies = () => ({
	eventName: context.eventName,
	payload: context.payload,
	getInput: getActionInput,
	getConfig
});
/** Check the current pull request without performing any write operation. */
async function checkPullRequest(dependencies = defaultDependencies()) {
	if (dependencies.eventName !== "pull_request" && dependencies.eventName !== "pull_request_target") throw new Error(`Unsupported event \`${dependencies.eventName}\`. Expected \`pull_request\` or \`pull_request_target\`.`);
	const pullRequest = parsePullRequestEvent(dependencies.eventName, dependencies.payload);
	const input = dependencies.getInput();
	const snapshots = [{
		name: "Base configuration",
		ref: pullRequest.baseRef
	}, {
		name: "Proposed configuration",
		ref: `refs/pull/${pullRequest.number}/head`
	}];
	const failures = [];
	const evaluations = [];
	for (const snapshot of snapshots) {
		info(`${snapshot.name}: loading ${input["config-name"]} (repository ref: ${snapshot.ref}).`);
		try {
			const config = mergeInputAndConfig({
				config: await dependencies.getConfig(input["config-name"], input.token, snapshot.ref),
				input: {},
				defaultCommitish: pullRequest.baseRef,
				logger: actionLogger
			});
			const evaluation = evaluatePullRequest(pullRequest, config.categories);
			evaluations.push(evaluation);
			if (!evaluation.valid) {
				logMatchingRules(pullRequest, config.categories);
				throw new Error(`No configured changelog or version-resolver category matches the title or labels of pull request #${pullRequest.number}. Path-only conditions and fallback categories cannot pass Check PR.`);
			}
			info(evaluation.skipped ? `${snapshot.name}: skipping excluded pull request #${pullRequest.number}.` : `${snapshot.name}: pull request #${pullRequest.number} matches the configuration.`);
		} catch (error$1) {
			const message = `${snapshot.name} (${snapshot.ref}): ${error$1 instanceof Error ? error$1.message : String(error$1)}`;
			failures.push(message);
			error(message, {
				...error$1 instanceof ConfigError ? error$1.annotation(context.repo, snapshots[1].ref) : {},
				title: `${snapshot.name}: Check PR failed`
			});
		}
	}
	if (evaluations.length === snapshots.length) writeActionOutputs(actionOutputNames, { labels: JSON.stringify(evaluations[0].labels) });
	if (failures.length > 0) throw new Error(failures.join("\n"));
}
var logMatchingRules = (pullRequest, categories) => {
	info(`PR title: ${JSON.stringify(pullRequest.title)}`);
	info(`PR labels: ${JSON.stringify(pullRequest.labels)}`);
	categories.forEach((category, index) => {
		const name = "title" in category ? category.title : void 0;
		info(`Category ${index + 1}${name ? ` (${JSON.stringify(name)})` : ""}, type ${category.type}: ${JSON.stringify(category.when)}`);
		if (category.when.length === 0) info("Fallback category: cannot satisfy Check PR on its own.");
		category.when.forEach((condition, conditionIndex) => {
			if (!condition.conventional && condition.labels.length === 0) {
				info(`Condition ${conditionIndex + 1}: ignored (path-only).`);
				return;
			}
			const titleMatches = matchesCategoryCondition({
				...condition,
				paths: [],
				labels: []
			}, pullRequest);
			const labelsMatch = matchesCategoryCondition({
				...condition,
				paths: [],
				conventional: void 0
			}, pullRequest);
			info(`Condition ${conditionIndex + 1}: title ${titleMatches ? "matches" : "does not match"}, labels ${labelsMatch ? "match" : "do not match"}. Path predicates are ignored.`);
		});
	});
};
async function run() {
	try {
		await checkPullRequest();
	} catch (error) {
		setFailed(error instanceof Error ? error.message : String(error));
	}
}
// packages/gh-actions/src/check-pr/run.ts
/*! release-drafter-action-entry:check-pr */
/* node:coverage ignore file -- @preserve */
await run();
export {};
