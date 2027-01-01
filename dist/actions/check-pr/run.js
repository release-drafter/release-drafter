import { C as checkFacts, H as ThrownIssues, L as siteOf, M as failsKeyWith, O as describeShape, P as failsWith, Q as copyOf, S as checkDigest, T as checkInput, V as Issues, bt as info, et as failsVal, j as failsIn, rt as missingTextOf, tt as keepOwn, vt as error, xt as setFailed } from "../../chunks/vendor.js";
import { F as intersection5et56k08qt8isAllows, H as evaluateCategories, J as matchesCategoryCondition, N as create1u4lwxh08sz9pd, Q as formatErrorMessage, j as intersectionjwoce80uu70f1Allows, x as mergeInputAndConfig } from "../../chunks/core.js";
import { c as context, d as writeActionOutputs, g as intersectionva77sf1b4nkweAllows, h as sharedActionInputDefinition, i as actionLogger, l as ConfigError, o as createActionGitHubClient, t as getReleaseDrafterConfig, u as parseActionInputs } from "../../chunks/gh-actions.js";
import { t as intersectionaop45s176mvzrAllows } from "../../chunks/shared.js";
// packages/core/src/pull-request-validation.ts
var excludesPullRequests = (condition) => {
	let changeTypes = condition["change-types"];
	return !(!changeTypes?.length || changeTypes.includes("pull-request"));
}, classifyPullRequestValidationCondition = (categoryType, condition) => {
	let excludeLabels = condition["exclude-labels"] ?? [], hasPullRequestMetadata = condition.conventional !== void 0 || condition.labels.length > 0 || excludeLabels.length > 0 && condition.paths.length === 0, hasChangeTypes = (condition["change-types"]?.length ?? 0) > 0;
	return hasPullRequestMetadata ? "evaluate" : excludesPullRequests(condition) ? "non-pull-request" : (categoryType === "pre-include" || categoryType === "pre-exclude") && hasChangeTypes && condition.paths.length === 0 ? "evaluate" : excludeLabels.length > 0 && condition.paths.length > 0 ? "ignored-path-gated-exclude" : hasChangeTypes && condition.paths.length === 0 ? "ignored-change-type-only" : "ignored-path-only";
}, diagnosePullRequestValidationCondition = (categoryType, condition, pullRequest) => {
	let disposition = classifyPullRequestValidationCondition(categoryType, condition);
	if (disposition !== "evaluate") return { disposition };
	let changeTypes = condition["change-types"], hasChangeTypes = (changeTypes?.length ?? 0) > 0, changeTypeMatches = !changeTypes?.length || changeTypes.includes("pull-request"), excludeLabels = condition["exclude-labels"] ?? [];
	if (!condition.conventional && condition.labels.length === 0 && excludeLabels.length === 0) return {
		disposition: "evaluate",
		changeTypeOnly: !0,
		changeTypeMatches
	};
	let { "change-types": _changeTypes, ...conditionWithoutChangeTypes } = condition, titleMatches = matchesCategoryCondition({
		...conditionWithoutChangeTypes,
		paths: [],
		labels: [],
		"exclude-labels": []
	}, pullRequest), { conventional: _conventional, ...conditionWithoutConventional } = conditionWithoutChangeTypes;
	return {
		disposition: "evaluate",
		changeTypeOnly: !1,
		hasChangeTypes,
		changeTypeMatches,
		titleMatches,
		labelsMatch: matchesCategoryCondition({
			...conditionWithoutConventional,
			paths: []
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
}), actionInputSchema = ((p0) => (checkFacts(describeShape(p0), "an object with keys config-name, token"), checkInput(p0["config-name"], "string = 'release-drafter.yml'"), created0))(sharedActionInputDefinition), actionInputNames = ["config-name", "token"], actionOutputNames = ["labels"], intersection9437lk1ao10rsAllows = (data, ctx) => typeof data.name == "string" || !failsKeyWith(ctx, data, "name", "domain", "a string"), union5r8vuo03b3os8Allows = (data, ctx) => typeof data == "string" ? !0 : (typeof data == "object" ? data !== null : typeof data == "function") ? intersection9437lk1ao10rsAllows(data, ctx) : !failsWith(ctx, data, "discriminant", "a string or an object"), union1wnx9rr09njy6zAllows = (data, ctx) => {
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
}, intersection104vf1d1hokt1qAllows = (data, ctx) => {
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
}, defaultDependencies = () => {
	let octokit;
	return {
		eventName: context.eventName ?? "",
		payload: context.payload,
		getInput: () => parseActionInputs(actionInputNames, actionInputSchema),
		getConfig: (configName, token, ref = context.ref) => (!octokit && token && (octokit = createActionGitHubClient(token).octokit), getReleaseDrafterConfig(configName, {
			ref,
			repo: context.repo
		}, octokit ?? token))
	};
};
async function checkPullRequest(dependencies = defaultDependencies()) {
	let pullRequest = parsePullRequestEvent(dependencies.eventName, dependencies.payload), input = dependencies.getInput(), baseSnapshot = {
		name: "Base configuration",
		ref: pullRequest.baseRef
	}, proposedSnapshot = {
		name: "Proposed configuration",
		ref: `refs/pull/${pullRequest.number}/head`
	}, loadSnapshotConfig = (snapshot) => (info(`${snapshot.name}: loading ${input["config-name"]} (repository ref: ${snapshot.ref}).`), dependencies.getConfig(input["config-name"], input.token, snapshot.ref)), [baseResult, proposedResult] = await Promise.allSettled([loadSnapshotConfig(baseSnapshot), loadSnapshotConfig(proposedSnapshot)]), failures = [], evaluations = [];
	for (let [snapshot, result] of [[baseSnapshot, baseResult], [proposedSnapshot, proposedResult]]) try {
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
			...error$1 instanceof ConfigError ? error$1.annotation(context.repo, proposedSnapshot.ref) : {},
			title: `${snapshot.name}: Check PR failed`
		});
	}
	let baseEvaluation = evaluations.at(0);
	if (evaluations.length === 2 && baseEvaluation && writeActionOutputs(actionOutputNames, { labels: JSON.stringify(baseEvaluation.labels) }), failures.length > 0) throw Error(failures.join("\n"));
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
