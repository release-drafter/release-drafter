import { $t as error, C as sharedActionInputDefinition, Ct as siteOf, Dt as Issues, Et as unreadErrors, Ft as failsVal, It as keepOwn, Nt as copyOf, Ot as ThrownIssues, Qt as formatErrorMessage, Rt as missingTextOf, Wt as throwOnDefault, _ as defineActionInputNames, dt as checkFacts, en as info, et as intersectionjwoce80uu70f1Allows, g as context, ht as describeShape, i as actionLogger, n as ConfigError, nt as intersection5et56k08qt8isAllows, pt as checkInput, tn as setFailed, ut as checkDigest, v as parseActionInputs, vt as failsIn, w as intersectionva77sf1b4nkweAllows, xt as failsWith, y as writeActionOutputs, yt as failsKeyWith } from "../../chunks/config.js";
import { C as matchesCategoryCondition, g as evaluateCategories, n as mergeInputAndConfig, t as getReleaseDrafterConfig } from "../../chunks/get-release-drafter-config.js";
// \0~arktype/create1u4lwxh08sz9pd-1py7g121k28i9p
var create1u4lwxh08sz9pd = (allows, transform) => {
	let validator = (data, pipedFromCtx, onFail) => allows(data) ? transform ? transform(data) : data : unreadErrors(allows, data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail);
	return validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault), validator.allows = allows, validator;
}, excludesPullRequests = (condition) => (condition["change-types"]?.length ?? 0) > 0 && !condition["change-types"].includes("pull-request"), classifyPullRequestValidationCondition = (categoryType, condition) => {
	let excludeLabels = condition["exclude-labels"] ?? [], hasPullRequestMetadata = condition.conventional !== void 0 || condition.labels.length > 0 || excludeLabels.length > 0 && condition.paths.length === 0, hasChangeTypes = (condition["change-types"]?.length ?? 0) > 0;
	return hasPullRequestMetadata ? "evaluate" : excludesPullRequests(condition) ? "non-pull-request" : (categoryType === "pre-include" || categoryType === "pre-exclude") && hasChangeTypes && condition.paths.length === 0 ? "evaluate" : excludeLabels.length > 0 && condition.paths.length > 0 ? "ignored-path-gated-exclude" : hasChangeTypes && condition.paths.length === 0 ? "ignored-change-type-only" : "ignored-path-only";
}, diagnosePullRequestValidationCondition = (categoryType, condition, pullRequest) => {
	let disposition = classifyPullRequestValidationCondition(categoryType, condition);
	if (disposition !== "evaluate") return { disposition };
	let hasChangeTypes = (condition["change-types"]?.length ?? 0) > 0, changeTypeMatches = !hasChangeTypes || condition["change-types"].includes("pull-request"), excludeLabels = condition["exclude-labels"] ?? [];
	return !condition.conventional && condition.labels.length === 0 && excludeLabels.length === 0 ? {
		disposition: "evaluate",
		changeTypeOnly: !0,
		changeTypeMatches
	} : {
		disposition: "evaluate",
		changeTypeOnly: !1,
		hasChangeTypes,
		changeTypeMatches,
		titleMatches: matchesCategoryCondition({
			...condition,
			"change-types": void 0,
			paths: [],
			labels: [],
			"exclude-labels": []
		}, pullRequest),
		labelsMatch: matchesCategoryCondition({
			...condition,
			"change-types": void 0,
			paths: [],
			conventional: void 0
		}, pullRequest)
	};
}, projectPullRequestValidationCategories = (categories) => {
	let preIncludeCategories = categories.filter((category) => category.type === "pre-include"), hasUnconditionalPreInclude = preIncludeCategories.some((category) => category.when.length === 0), hasEvaluablePrPreInclude = hasUnconditionalPreInclude, hasPathDependentPrPreInclude = !1;
	if (!hasUnconditionalPreInclude) for (let category of preIncludeCategories) for (let condition of category.when) {
		let disposition = classifyPullRequestValidationCondition(category.type, condition);
		disposition === "evaluate" && !excludesPullRequests(condition) ? hasEvaluablePrPreInclude = !0 : (disposition === "ignored-path-only" || disposition === "ignored-path-gated-exclude") && (hasPathDependentPrPreInclude = !0);
	}
	let dropPathOnlyPreIncludes = !hasEvaluablePrPreInclude && hasPathDependentPrPreInclude;
	return categories.flatMap((category) => {
		if (category.type === "pre-include" && dropPathOnlyPreIncludes) return [];
		if (category.when.length === 0) return [category];
		let when = category.when.flatMap((condition) => {
			let disposition = classifyPullRequestValidationCondition(category.type, condition);
			return disposition === "evaluate" || category.type === "pre-include" && disposition === "non-pull-request" ? [{
				...condition,
				paths: []
			}] : [];
		});
		return when.length > 0 ? [{
			...category,
			when
		}] : [];
	});
}, evaluatePullRequest = (pullRequest, categories) => {
	let evaluation = evaluateCategories(pullRequest, projectPullRequestValidationCategories(categories));
	if (!evaluation.included) return {
		valid: !0,
		skipped: !0,
		labels: evaluation.matchedLabels
	};
	let selectedCount = evaluation.changelogCategories.length + evaluation.versionResolverCategories.length;
	return {
		labels: evaluation.matchedLabels,
		valid: selectedCount > 0 && !evaluation.fallbackOnly,
		skipped: !1,
		selectedCategoryCount: selectedCount
	};
}, intersection1u5g4q214g90k9R2 = { m: siteOf("required", "a string", "Unable to find a token. Please see input 'token'.") }, created0 = ((allows, transform) => create1u4lwxh08sz9pd(allows, transform))((data, ctx) => data instanceof Object || Object(data) === data ? (!("config-name" in data) || typeof data["config-name"] == "string" || !!ctx?._e && !failsVal(ctx, data, "config-name", "domain", "a string")) && !failsIn(ctx, intersectionva77sf1b4nkweAllows, data, "token", ...missingTextOf(intersection1u5g4q214g90k9R2.m)) : !failsWith(ctx, data, "domain", "an object"), (data) => {
	let out = data;
	return "config-name" in data || (out = copyOf(data), out["config-name"] = "release-drafter.yml"), out !== data && keepOwn(out, data, "config-name", "token"), out;
}), actionInputSchema = ((p0) => (checkFacts(describeShape(p0), "an object with keys config-name, token"), checkInput(p0["config-name"], "string = 'release-drafter.yml'"), created0))(sharedActionInputDefinition), actionInputNames = defineActionInputNames()(["config-name", "token"]), actionOutputNames = ["labels"], intersection9437lk1ao10rsAllows = (data, ctx) => typeof data.name == "string" || !failsKeyWith(ctx, data, "name", "domain", "a string"), union5r8vuo03b3os8Allows = (data, ctx) => typeof data == "string" ? !0 : (typeof data == "object" ? data !== null : typeof data == "function") ? intersection9437lk1ao10rsAllows(data, ctx) : !failsWith(ctx, data, "discriminant", "a string or an object"), union1wnx9rr09njy6zAllows = (data, ctx) => {
	switch (data) {
		case "edited":
		case "labeled":
		case "opened":
		case "ready_for_review":
		case "reopened":
		case "synchronize":
		case "unlabeled": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"edited\", \"labeled\", \"opened\", \"ready_for_review\", \"reopened\", \"synchronize\" or \"unlabeled\"");
}, intersectionaop45s176mvzrAllows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersection5et56k08qt8isAllows, data, "ref", "a string") : !failsWith(ctx, data, "domain", "an object"), intersection104vf1d1hokt1qAllows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (failsIn(ctx, union5r8vuo03b3os8Allows, data, i)) return !1;
	return !0;
}, intersection1ntld7y183ovtsAllows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersection5et56k08qt8isAllows, data, "title", "a string") && !failsIn(ctx, intersection104vf1d1hokt1qAllows, data, "labels", "an array") && !failsIn(ctx, intersectionaop45s176mvzrAllows, data, "base", "an object") : !failsWith(ctx, data, "domain", "an object"), created1 = create1u4lwxh08sz9pd((data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, union1wnx9rr09njy6zAllows, data, "action", "\"edited\", \"labeled\", \"opened\", \"ready_for_review\", \"reopened\", \"synchronize\" or \"unlabeled\"") && !failsIn(ctx, intersectionjwoce80uu70f1Allows, data, "number", "a number") && !failsIn(ctx, intersection1ntld7y183ovtsAllows, data, "pull_request", "an object") : !failsWith(ctx, data, "domain", "an object")), factory0 = (p0) => (checkDigest(p0, "1vc9w9omhzz"), created1), supportedPullRequestActions = [
	"opened",
	"edited",
	"synchronize",
	"reopened",
	"labeled",
	"unlabeled",
	"ready_for_review"
], pullRequestEventSchema = factory0(supportedPullRequestActions), parsePullRequestEvent = (eventName, payload) => {
	if (eventName !== "pull_request" && eventName !== "pull_request_target") throw Error(`Unsupported event '${eventName || "[undefined]"}'. Expected 'pull_request' or 'pull_request_target'.`);
	let result = pullRequestEventSchema(payload);
	if (result instanceof Issues) {
		let actionIssue = result.issues.find((issue) => issue.path.length === 1 && issue.path[0] === "action" && issue.code !== "required");
		throw Error(actionIssue ? `Unsupported pull request action '${String(actionIssue.data)}'. Supported actions: ${supportedPullRequestActions.join(", ")}.` : `Malformed pull request event: ${result.summary}`, { cause: new ThrownIssues(result) });
	}
	return {
		number: result.number,
		title: result.pull_request.title,
		labels: result.pull_request.labels.map((label) => typeof label == "string" ? label : label.name),
		baseRef: result.pull_request.base.ref
	};
}, getConfig = async (configName, token, ref = context.ref) => getReleaseDrafterConfig(configName, {
	ref,
	repo: context.repo
}, token), defaultDependencies = () => ({
	eventName: context.eventName,
	payload: context.payload,
	getInput: () => parseActionInputs(actionInputNames, actionInputSchema),
	getConfig
});
async function checkPullRequest(dependencies = defaultDependencies()) {
	let pullRequest = parsePullRequestEvent(dependencies.eventName, dependencies.payload), input = dependencies.getInput(), snapshots = [{
		name: "Base configuration",
		ref: pullRequest.baseRef
	}, {
		name: "Proposed configuration",
		ref: `refs/pull/${pullRequest.number}/head`
	}], configResults = await Promise.allSettled(snapshots.map(async (snapshot) => (info(`${snapshot.name}: loading ${input["config-name"]} (repository ref: ${snapshot.ref}).`), dependencies.getConfig(input["config-name"], input.token, snapshot.ref)))), failures = [], evaluations = [];
	for (let [index, snapshot] of snapshots.entries()) try {
		let result = configResults[index];
		if (result.status === "rejected") throw result.reason;
		let config = mergeInputAndConfig({
			config: result.value,
			input: {},
			defaultCommitish: pullRequest.baseRef,
			logger: actionLogger
		}), evaluation = evaluatePullRequest(pullRequest, config.categories);
		if (evaluations.push(evaluation), !evaluation.valid) throw logMatchingRules(pullRequest, config.categories), Error(`No configured changelog or version-resolver category matches the title or labels of pull request #${pullRequest.number}. Path-only conditions and fallback categories cannot pass Check PR.`);
		info(evaluation.skipped ? `${snapshot.name}: skipping excluded pull request #${pullRequest.number}.` : `${snapshot.name}: pull request #${pullRequest.number} matches the configuration.`);
	} catch (error$1) {
		let message = `${snapshot.name} (${snapshot.ref}): ${formatErrorMessage(error$1)}`;
		failures.push(message), error(message, {
			...error$1 instanceof ConfigError ? error$1.annotation(context.repo, snapshots[1].ref) : {},
			title: `${snapshot.name}: Check PR failed`
		});
	}
	if (evaluations.length === snapshots.length && writeActionOutputs(actionOutputNames, { labels: JSON.stringify(evaluations[0].labels) }), failures.length > 0) throw Error(failures.join("\n"));
}
var logMatchingRules = (pullRequest, categories) => {
	info(`PR title: ${JSON.stringify(pullRequest.title)}`), info(`PR labels: ${JSON.stringify(pullRequest.labels)}`), categories.forEach((category, index) => {
		let name = "title" in category ? category.title : void 0;
		info(`Category ${index + 1}${name ? ` (${JSON.stringify(name)})` : ""}, type ${category.type}: ${JSON.stringify(category.when)}`), category.when.length === 0 && info("Fallback category: cannot satisfy Check PR on its own."), category.when.forEach((condition, conditionIndex) => {
			let diagnosis = diagnosePullRequestValidationCondition(category.type, condition, pullRequest);
			if (diagnosis.disposition !== "evaluate") {
				let message = diagnosis.disposition === "ignored-path-only" ? "ignored (path-only)." : diagnosis.disposition === "ignored-path-gated-exclude" ? "ignored (path-gated without positive title or label predicates)." : diagnosis.disposition === "ignored-change-type-only" ? "ignored (change-type-only without title or label predicates)." : "change-type does not match pull requests.";
				info(`Condition ${conditionIndex + 1}: ${message}`);
				return;
			}
			if (diagnosis.changeTypeOnly) {
				info(`Condition ${conditionIndex + 1}: change-type ${diagnosis.changeTypeMatches ? "matches" : "does not match"} pull requests.`);
				return;
			}
			let changeTypeDetail = diagnosis.hasChangeTypes ? `change-type ${diagnosis.changeTypeMatches ? "matches" : "does not match"}, ` : "";
			info(`Condition ${conditionIndex + 1}: ${changeTypeDetail}title ${diagnosis.titleMatches ? "matches" : "does not match"}, labels ${diagnosis.labelsMatch ? "match" : "do not match"}. Path predicates are ignored.`);
		});
	});
};
// packages/gh-actions/src/check-pr/run.ts
await async function() {
	try {
		await checkPullRequest();
	} catch (error) {
		setFailed(formatErrorMessage(error));
	}
}();
export {};
