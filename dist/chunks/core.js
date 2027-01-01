import { $ as describePredicate, A as failsBranches, B as unreadErrors, F as freeze, H as ThrownIssues, J as allowsUntracked, K as addMorphErrs, L as siteOf, M as failsKeyWith, N as failsListed, P as failsWith, Q as copyOf, R as type, S as checkDigest, U as TransformErrors, V as Issues, W as Traversal, Y as arrayPathKeyOf, a as normalizeRange, at as pipeChecked, b as applyErrors, ct as runtimeScope, dt as silentCtx, et as failsVal, ft as throwOnDefault, gt as CommitParser, ht as $, i as load, j as failsIn, k as failsAt, lt as setOwnValue, mt as transformsValid, nt as listedIssue, pt as transformedInApply, q as allowsInContext, r as YAMLException, st as runtimeConfig, w as checkHeld, x as applyNodeErrors } from "./vendor.js";
import { open, readFile, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, posix, relative, resolve, sep } from "node:path";
// packages/core/src/timestamps.ts
var subMillisecondRemainder = (timestamp) => {
	let match = /:\d{2}\.(\d+)/.exec(timestamp);
	return !match || match[1].length <= 3 ? "" : match[1].slice(3).replace(/0+$/, "");
}, parseTimestampMs = (timestamp) => {
	if (!timestamp) return;
	let ms = Date.parse(timestamp);
	return Number.isFinite(ms) ? ms : void 0;
}, compareTimestamps = (a, b) => {
	let aTime = parseTimestampMs(a), bTime = parseTimestampMs(b);
	if (aTime !== void 0 && bTime !== void 0) {
		if (aTime !== bTime) return aTime - bTime;
		let aSubMs = subMillisecondRemainder(a), bSubMs = subMillisecondRemainder(b);
		return aSubMs === bSubMs ? 0 : aSubMs < bSubMs ? -1 : 1;
	}
	return a === b ? 0 : a < b ? -1 : 1;
}, compareOptionalTimestamps = (left, right) => left && right ? compareTimestamps(left, right) : !left && !right ? 0 : left ? 1 : -1, isTimestampInWindow = (timestamp, window) => {
	let valueMs = parseTimestampMs(timestamp);
	if (valueMs === void 0) return !1;
	if (window.since !== void 0) {
		let sinceMs = parseTimestampMs(window.since);
		if (sinceMs === void 0 || valueMs <= sinceMs) return !1;
	}
	if (window.until !== void 0) {
		let untilMs = parseTimestampMs(window.until);
		if (untilMs === void 0 || valueMs > untilMs) return !1;
	}
	return !0;
}, isEmptyTimestampWindow = (window) => {
	if (window.since !== void 0) {
		let sinceMs = parseTimestampMs(window.since);
		if (sinceMs === void 0) return !0;
		if (window.until !== void 0) {
			let untilMs = parseTimestampMs(window.until);
			if (untilMs === void 0 || untilMs <= sinceMs) return !0;
		}
	} else if (window.until !== void 0 && parseTimestampMs(window.until) === void 0) return !0;
	return !1;
}, pullRequestKey = (pullRequest) => `${pullRequest.baseRepository ?? ""}#${pullRequest.number}`, issueKey = (issue, fallbackRepository) => `${(issue.repository ?? fallbackRepository ?? "").toLowerCase()}#${issue.number}`, comparePullRequestsByMergeOrder = (a, b) => compareOptionalTimestamps(a.mergedAt, b.mergedAt) || a.number - b.number, pullRequestsForChange = (change) => change.type === "pull-request" ? [change.pullRequest] : change.type === "issue" ? change.pullRequests : [], latestPullRequestMergedAt = (pullRequests) => {
	let latest;
	for (let pullRequest of pullRequests) pullRequest.mergedAt && (!latest || compareTimestamps(pullRequest.mergedAt, latest) > 0) && (latest = pullRequest.mergedAt);
	return latest;
}, splitCommitMessage = (message = "") => {
	let [title = "", ...body] = message.replaceAll("\r\n", "\n").split("\n");
	return {
		title,
		body: body.join("\n").replace(/^\n+/, "").trimEnd()
	};
}, changeTitle = (change) => change.type === "pull-request" ? change.pullRequest.title : change.type === "issue" ? change.issue.title : splitCommitMessage(change.commit.message).title || change.commit.oid, changeReference = (change) => {
	if (change.type === "pull-request") return `#${change.pullRequest.number}`;
	if (change.type === "issue") {
		let baseRepository = change.pullRequests.find((pullRequest) => pullRequest.baseRepository)?.baseRepository, issueRepository = change.issue.repository;
		return issueRepository && baseRepository && issueRepository.toLowerCase() !== baseRepository.toLowerCase() ? `${issueRepository}#${change.issue.number}` : `#${change.issue.number}`;
	}
	let shortSha = change.commit.oid.slice(0, 7);
	return change.commit.url ? `[\`${shortSha}\`](${change.commit.url})` : `\`${shortSha}\``;
}, changeDate = (change) => change.type === "pull-request" ? change.pullRequest.mergedAt : change.type === "issue" ? change.issue.closedAt ?? latestPullRequestMergedAt(change.pullRequests) : change.commit.committedAt, changeUrl = (change) => change.type === "pull-request" ? change.pullRequest.url : change.type === "issue" ? change.issue.url : change.commit.url, changeForCategory = (change) => {
	if (change.type === "pull-request") return {
		...change.pullRequest,
		changeType: "pull-request"
	};
	if (change.type === "issue") {
		let changedFiles = [...new Set(change.pullRequests.flatMap((pullRequest) => pullRequest.changedFiles ?? []))];
		return {
			title: change.issue.title,
			labels: change.issue.labels,
			changeType: "issue",
			...changedFiles.length > 0 ? { changedFiles } : {}
		};
	}
	return {
		title: change.commit.message,
		changeType: "commit"
	};
}, commitAuthors = (commit) => {
	if (commit.authors) return commit.authors.filter((author) => author != null);
	let authors = commit.author ? [commit.author] : [], coauthorPattern = new RegExp(["^Co-authored-by:", String.raw`\s*(.+?)\s*<([^>]+)>\s*$`].join(""), "gim");
	for (let match of (commit.message ?? "").matchAll(coauthorPattern)) {
		let [, name, email] = match;
		authors.some((author) => email && author.email?.toLowerCase() === email.toLowerCase() || name && author.name === name) || authors.push({
			name,
			email
		});
	}
	return authors;
}, commitAuthorKey = (author) => {
	if (author?.login) return `login:${author.login.toLowerCase()}`;
	if (author?.email) return `email:${author.email.toLowerCase()}`;
	if (author?.name) return `name:${author.name}`;
}, formatErrorMessage = (error) => error instanceof Error ? error.message : String(error), regexLiteral = /^\/.+\/[AJUXgimsuxy]*$/, supportedFlags = new Set("gimsuy"), parseRegexLiteral = (value) => {
	if (!regexLiteral.test(value)) return;
	let delimiter = value.lastIndexOf("/"), flags = [...new Set(value.slice(delimiter + 1))].filter((flag) => supportedFlags.has(flag)).join("");
	return {
		source: value.slice(1, delimiter),
		flags
	};
}, stringToRegex = (search) => {
	let literal = parseRegexLiteral(search);
	return literal ? new RegExp(literal.source, literal.flags) : new RegExp(RegExp.escape(search), "g");
}, stringToStatelessRegex = (search) => {
	let literal = parseRegexLiteral(search);
	return literal ? new RegExp(literal.source, literal.flags.replace(/[gy]/g, "")) : new RegExp(RegExp.escape(search));
}, createLabelMatcher = (pattern) => {
	let literal = parseRegexLiteral(pattern);
	if (literal) {
		let flags = literal.flags.replace(/[gy]/g, ""), regex;
		try {
			regex = new RegExp(literal.source, flags);
		} catch (error) {
			throw Error(`Invalid label regular expression "${pattern}": ${formatErrorMessage(error)}`, { cause: error });
		}
		return (label) => regex.test(label);
	}
	if (pattern.includes("*")) {
		let source = pattern.replace(/\*+/g, "*").split("*").map((segment) => RegExp.escape(segment)).join(".*"), regex = RegExp(`^${source}$`, "s");
		return (label) => regex.test(label);
	}
	return (label) => label === pattern;
}, collectLabelPatternError = (errors, fieldPath, pattern) => {
	try {
		createLabelMatcher(pattern);
	} catch (error) {
		errors.push(`${fieldPath}: ${formatErrorMessage(error)}`);
	}
}, collectLabelPatternList = (errors, fieldPath, patterns) => {
	patterns?.forEach((pattern, index) => {
		collectLabelPatternError(errors, `${fieldPath}[${index}]`, pattern);
	});
}, validateConfigLabelPatterns = (config) => {
	let errors = [];
	config.categories?.forEach((category, categoryIndex) => {
		let prefix = `categories[${categoryIndex}]`;
		category.label !== void 0 && collectLabelPatternError(errors, `${prefix}.label`, category.label), collectLabelPatternList(errors, `${prefix}.labels`, category.labels);
		let when = category.when;
		if (!when) return;
		let conditions = Array.isArray(when) ? when.map((condition, whenIndex) => ({
			condition,
			path: `${prefix}.when[${whenIndex}]`
		})) : [{
			condition: when,
			path: `${prefix}.when`
		}];
		for (let { condition, path } of conditions) condition.label !== void 0 && collectLabelPatternError(errors, `${path}.label`, condition.label), collectLabelPatternList(errors, `${path}.labels`, condition.labels), condition["exclude-label"] !== void 0 && collectLabelPatternError(errors, `${path}.exclude-label`, condition["exclude-label"]), collectLabelPatternList(errors, `${path}.exclude-labels`, condition["exclude-labels"]);
	}), collectLabelPatternList(errors, "exclude-labels", config["exclude-labels"]), collectLabelPatternList(errors, "include-labels", config["include-labels"]);
	for (let increment of [
		"major",
		"minor",
		"patch"
	]) collectLabelPatternList(errors, `version-resolver.${increment}.labels`, config["version-resolver"]?.[increment]?.labels);
	return errors;
}, trimTrailingUnescapedSpaces = (pattern) => {
	let end = pattern.length;
	for (; end > 0 && pattern[end - 1] === " ";) {
		let backslashes = 0;
		for (let index = end - 2; index >= 0 && pattern[index] === "\\"; index--) backslashes++;
		if (backslashes % 2 == 1) break;
		end--;
	}
	return pattern.slice(0, end);
}, compileRule = (pattern) => {
	let source = trimTrailingUnescapedSpaces(pattern);
	if (!source || source.startsWith("#")) return;
	let negated = source.startsWith("!");
	negated && (source = source.slice(1));
	let directoryOnly = source.endsWith("/") && !source.endsWith("/**/");
	(directoryOnly || source.endsWith("/**/")) && (source = source.slice(0, -1));
	let anchored = source.startsWith("/");
	if (anchored && (source = source.slice(1)), source) return {
		directoryOnly,
		negated,
		matcher: new $(source, {
			dot: !0,
			matchBase: !anchored && !source.includes("/"),
			nobrace: !0,
			nocomment: !0,
			noext: !0,
			nonegate: !0,
			platform: "linux"
		})
	};
}, createPathMatcher = (patterns) => {
	let rules = patterns.flatMap((pattern) => {
		let rule = compileRule(pattern);
		return rule ? [rule] : [];
	});
	return (path) => {
		let segments = path.split("/").filter(Boolean);
		for (let [index] of segments.entries()) {
			let candidate = segments.slice(0, index + 1).join("/"), directory = index < segments.length - 1, ignored = !1;
			for (let rule of rules) (!rule.directoryOnly || directory) && rule.matcher.match(candidate) && (ignored = !rule.negated);
			if (directory && ignored) return !0;
			if (!directory) return ignored;
		}
		return !1;
	};
}, conventionalParser = new CommitParser({
	headerPattern: /^(\w*)(?:\((.*)\))?!?: (.*)$/,
	breakingHeaderPattern: /^(\w*)(?:\((.*)\))?!: (.*)$/
}), semverIncrementPriority = {
	patch: 1,
	minor: 2,
	major: 3
}, highestSemverIncrement = (increments) => increments.reduce((current, increment) => !current || semverIncrementPriority[increment] > semverIncrementPriority[current] ? increment : current, void 0), unique = (values) => [...new Set(values)], getPullRequestLabels = (pullRequest) => (pullRequest.labels ?? []).filter((label) => label.length > 0), compilePathMatcher = (path) => createPathMatcher([path]), compileConditionMatchers = (condition) => ({
	labels: unique(condition.labels).map(createLabelMatcher),
	excludeLabels: unique(condition["exclude-labels"] ?? []).map(createLabelMatcher),
	paths: unique(condition.paths).map(compilePathMatcher)
}), getConditionMatchers = (condition, cache) => cache?.get(condition) ?? compileConditionMatchers(condition), matchesMode = (values, matchers, mode) => {
	switch (mode) {
		case "all": return matchers.every((matcher) => values.some(matcher));
		case "only": return values.every((value) => matchers.some((matcher) => matcher(value)));
		case "exactly": return matchers.every((matcher) => values.some(matcher)) && values.every((value) => matchers.some((matcher) => matcher(value)));
		default: return values.some((value) => matchers.some((matcher) => matcher(value)));
	}
}, matchesPullRequestLabels = (condition, actualLabels, matchers) => condition.labels.length === 0 || actualLabels.length !== 0 && matchesMode(actualLabels, matchers.labels, condition["labels-mode"]), matchesExcludedLabels = (condition, actualLabels, matchers) => (condition["exclude-labels"] ?? []).length === 0 || actualLabels.length === 0 || !matchesMode(actualLabels, matchers.excludeLabels, condition["exclude-labels-mode"] ?? "any"), matchesPullRequestPaths = (condition, pullRequest, matchers) => {
	if (condition.paths.length === 0) return !0;
	let changedFiles = unique(pullRequest.changedFiles ?? []);
	return changedFiles.length !== 0 && matchesMode(changedFiles, matchers.paths, condition["paths-mode"]);
}, parseConventionalTitle = (title) => {
	if (!title) return;
	let parsed = conventionalParser.parse(title);
	if (typeof parsed.type == "string") return {
		type: parsed.type,
		scope: typeof parsed.scope == "string" ? parsed.scope : void 0,
		breaking: parsed.notes.length > 0
	};
}, matchesConventionalTitle = (condition, pullRequest) => {
	if (!condition.conventional) return !0;
	let parsed = parseConventionalTitle(pullRequest.title);
	if (!parsed) return !1;
	let { types, scopes, breaking } = condition.conventional;
	return (types.length === 0 || types.includes(parsed.type)) && (scopes.length === 0 || parsed.scope !== void 0 && scopes.includes(parsed.scope)) && (breaking === void 0 || breaking === parsed.breaking);
}, matchesChangeType = (condition, pullRequest) => {
	let expectedTypes = condition["change-types"];
	if (!expectedTypes || expectedTypes.length === 0) return !0;
	let actualType = pullRequest.changeType ?? "pull-request";
	return expectedTypes.includes(actualType);
}, matchesConditionWithMatchers = (condition, pullRequest, cache) => {
	let actualLabels = unique(getPullRequestLabels(pullRequest)), matchers = getConditionMatchers(condition, cache);
	return matchesChangeType(condition, pullRequest) && matchesPullRequestLabels(condition, actualLabels, matchers) && matchesExcludedLabels(condition, actualLabels, matchers) && matchesPullRequestPaths(condition, pullRequest, matchers) && matchesConventionalTitle(condition, pullRequest);
}, matchesCategoryCondition = (condition, pullRequest) => matchesConditionWithMatchers(condition, pullRequest), matchCategoryConditions = (category, pullRequest, cache) => {
	if (category.when.length === 0) return {
		matched: !0,
		matchedConditions: []
	};
	let matchedConditions = category.when.filter((condition) => matchesConditionWithMatchers(condition, pullRequest, cache));
	return {
		matched: matchedConditions.length > 0,
		matchedConditions
	};
}, selectCategories = (categories, pullRequest, cache) => {
	let matched = [], matchedConditions = [], fallback;
	for (let category of categories) {
		if (category.when.length === 0) {
			fallback ??= category;
			continue;
		}
		let result = matchCategoryConditions(category, pullRequest, cache);
		if (result.matched && (matched.push(category), matchedConditions.push(...result.matchedConditions), category.exclusive)) break;
	}
	return {
		categories: matched.length > 0 ? matched : fallback ? [fallback] : [],
		matchedConditions,
		usedFallback: matched.length === 0 && fallback !== void 0
	};
}, partitionCategories = (categories) => {
	let preIncludes = [], preExcludes = [], changelogCategories = [], versionResolverCategories = [], compiledMatchers = new Map();
	for (let category of categories) {
		for (let condition of category.when) compiledMatchers.has(condition) || compiledMatchers.set(condition, compileConditionMatchers(condition));
		category.type === "pre-include" ? preIncludes.push(category) : category.type === "pre-exclude" ? preExcludes.push(category) : category.type === "changelog" ? changelogCategories.push(category) : category.type === "version-resolver" && versionResolverCategories.push(category);
	}
	return {
		preIncludes,
		preExcludes,
		changelogCategories,
		versionResolverCategories,
		compiledMatchers
	};
}, evaluatePreCategories = (pullRequest, preIncludes, preExcludes, cache) => {
	let matchedConditions = [], matchedPreIncludeCount = 0;
	for (let category of preIncludes) {
		let result = matchCategoryConditions(category, pullRequest, cache);
		result.matched && (matchedPreIncludeCount += 1, matchedConditions.push(...result.matchedConditions));
	}
	let includedByPrecondition = preIncludes.length === 0 || matchedPreIncludeCount > 0, excluded = !1;
	if (includedByPrecondition) for (let category of preExcludes) {
		let result = matchCategoryConditions(category, pullRequest, cache);
		result.matched && (excluded = !0, matchedConditions.push(...result.matchedConditions));
	}
	return {
		included: includedByPrecondition && !excluded,
		excluded,
		matchedConditions
	};
}, evaluatePartitionedCategories = (pullRequest, partitioned) => {
	let { preIncludes, preExcludes, changelogCategories, versionResolverCategories, compiledMatchers } = partitioned, { included, excluded, matchedConditions } = evaluatePreCategories(pullRequest, preIncludes, preExcludes, compiledMatchers), changelog = included ? selectCategories(changelogCategories, pullRequest, compiledMatchers) : {
		categories: [],
		matchedConditions: [],
		usedFallback: !1
	}, version = included ? selectCategories(versionResolverCategories, pullRequest, compiledMatchers) : {
		categories: [],
		matchedConditions: [],
		usedFallback: !1
	};
	matchedConditions.push(...changelog.matchedConditions, ...version.matchedConditions);
	let highest = highestSemverIncrement([...changelog.categories, ...version.categories].map((category) => category["semver-increment"]).filter((increment) => increment in semverIncrementPriority)), actualLabels = unique(getPullRequestLabels(pullRequest));
	return {
		included,
		excluded,
		matchedLabels: unique(matchedConditions.flatMap((condition) => {
			if (condition.labels.length === 0) return [];
			let matchers = getConditionMatchers(condition, compiledMatchers).labels;
			return actualLabels.filter((label) => matchers.some((matcher) => matcher(label)));
		})).sort(),
		changelogCategories: changelog.categories,
		versionResolverCategories: version.categories,
		usedChangelogFallback: changelog.usedFallback,
		usedVersionFallback: version.usedFallback,
		fallbackOnly: included && (changelog.categories.length > 0 || version.categories.length > 0) && changelog.categories.every((category) => category.when.length === 0) && version.categories.every((category) => category.when.length === 0),
		versionIncrement: highest
	};
}, evaluateCategories = (pullRequest, categories) => evaluatePartitionedCategories(pullRequest, partitionCategories(categories)), evaluateChanges = (changes, categories) => {
	let partitioned = partitionCategories(categories);
	return new Map(changes.map((change) => [change, evaluatePartitionedCategories(changeForCategory(change), partitioned)]));
}, isIncludedByPreCategories = (pullRequest, categories) => {
	let { preIncludes, preExcludes, compiledMatchers } = partitionCategories(categories);
	return evaluatePreCategories(pullRequest, preIncludes, preExcludes, compiledMatchers).included;
}, filterChangesByPreCategories = (changes, categories) => {
	let { preIncludes, preExcludes, compiledMatchers } = partitionCategories(categories);
	return changes.filter((change) => evaluatePreCategories(changeForCategory(change), preIncludes, preExcludes, compiledMatchers).included);
}, needsPullRequestChangedFiles = (categories) => categories.some((category) => category.when.some((condition) => condition.paths.length > 0)), getChangelogCategories = (categories) => categories.filter((category) => category.type === "changelog"), getVersionResolverCategories = (categories) => categories.filter((category) => category.type === "version-resolver"), hole1rmk9hu1qbyv9h, unionp8batl0sdnsnhAllows = (data, ctx) => {
	switch (data) {
		case "legacy":
		case !1:
		case !0: return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"legacy\", false or true");
}, unionmzsp1a11bklzeAllows = (data, ctx) => {
	switch (data) {
		case !1:
		case !0: return !0;
	}
	return !failsWith(ctx, data, "discriminant", "boolean");
}, create1vh395w0jelxgl = (allows, apply) => {
	let validator = (data, pipedFromCtx, onFail) => allows(data) ? data : applyErrors(apply, data, runtimeConfig, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail, Traversal);
	return validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault), validator.allows = allows, validator;
}, intersection1rfsk611exfzqaApply = (data, ctx) => data instanceof Object || Object(data) === data ? predicate1vhgqp21v2yfm0Apply$6(data, ctx) : !failsWith(ctx, data, "domain", "an object"), predicate1vhgqp21v2yfm0Apply$6 = (data, ctx) => {
	let errN = ctx.errN;
	return !hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN ? !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data) : !ctx.failFast || ctx.errN === errN;
}, held = (validator, ...inputs) => {
	if (inputs.includes(void 0)) throw Error("A precompiled validator reads a value that isn't set");
	return validator;
}, nonArrayObject = (value, ctx) => typeof value == "object" && !Array.isArray(value) || ctx.mustBe("an object"), plainObject = held(create1vh395w0jelxgl((data) => !(!(data instanceof Object || Object(data) === data) || !hole1rmk9hu1qbyv9h(data, silentCtx)), intersection1rfsk611exfzqaApply), function() {
	return hole1rmk9hu1qbyv9h = arguments[0], !0;
}(nonArrayObject)), commonConfigDefinition = {
	"latest?": "boolean | 'legacy'",
	"discussion-category-name?": "string",
	"prerelease?": "boolean",
	"prerelease-identifier?": "string",
	"include-pre-releases?": "boolean",
	"commitish?": "string",
	"header?": "string",
	"footer?": "string",
	"filter-by-range?": "string"
}, conventionalObjectDefaults = {
	types: [],
	scopes: []
}, changeConditionSchemaDefaults = {
	labels: [],
	"labels-mode": "any",
	"exclude-labels": [],
	"exclude-labels-mode": "any",
	paths: [],
	"paths-mode": "any"
}, categorySchemaDefaults = {
	type: "changelog",
	exclusive: !1,
	"collapse-after": -1,
	"semver-increment": "patch",
	labels: [],
	when: []
}, versionResolverDefaults = {
	major: { labels: [] },
	minor: { labels: [] },
	patch: { labels: [] },
	default: "patch"
}, configSchemaDefaults = {
	"include-commits": !1,
	"use-linked-issues": !1,
	"include-issues": !1,
	"change-template": "* $CHANGE_TITLE ($CHANGE_REFERENCE) $CHANGE_AUTHORS",
	"change-author-template": "$AUTHOR_MENTION",
	"change-authors-exclude-bots": !1,
	"change-authors-exclude-merge-commits": !1,
	"change-authors-separator": ", ",
	"no-changes-template": "* No changes",
	"version-template": "$MAJOR.$MINOR.$PATCH$PRERELEASE",
	"exclude-labels": [],
	"include-labels": [],
	"include-paths": [],
	"exclude-paths": [],
	"exclude-contributors": [],
	"new-contributor-template": "* $AUTHOR_MENTION made their first contribution in $CHANGE_REFERENCE",
	"no-new-contributor-template": "* No new contributors",
	"no-contributors-template": "No contributors",
	"sort-by": "date",
	"sort-direction": "descending",
	"filter-by-commitish": !1,
	"pull-request-limit": 5,
	"history-limit": 15,
	replacers: [],
	"group-changes": [],
	categories: [],
	"version-resolver": versionResolverDefaults,
	"category-template": "## $TITLE",
	template: "",
	"preserve-manual-content": !1
}, applyConditionDefaults = (condition) => {
	let { conventional, ...rest } = condition;
	return {
		...rest,
		...conventional === void 0 ? {} : { conventional: conventional === !0 || {
			...conventional,
			types: [...conventional.types ?? conventionalObjectDefaults.types],
			scopes: [...conventional.scopes ?? conventionalObjectDefaults.scopes]
		} },
		labels: [...condition.labels ?? changeConditionSchemaDefaults.labels],
		"labels-mode": condition["labels-mode"] ?? changeConditionSchemaDefaults["labels-mode"],
		"exclude-labels": [...condition["exclude-labels"] ?? changeConditionSchemaDefaults["exclude-labels"]],
		"exclude-labels-mode": condition["exclude-labels-mode"] ?? changeConditionSchemaDefaults["exclude-labels-mode"],
		paths: [...condition.paths ?? changeConditionSchemaDefaults.paths],
		"paths-mode": condition["paths-mode"] ?? changeConditionSchemaDefaults["paths-mode"]
	};
}, applyCategoryDefaults = (category) => {
	let rawWhen = category.when, when = rawWhen === void 0 ? [] : (Array.isArray(rawWhen) ? rawWhen : [rawWhen]).map(applyConditionDefaults);
	return {
		...category,
		type: category.type ?? categorySchemaDefaults.type,
		exclusive: category.exclusive ?? categorySchemaDefaults.exclusive,
		"collapse-after": category["collapse-after"] ?? categorySchemaDefaults["collapse-after"],
		"semver-increment": category["semver-increment"] ?? categorySchemaDefaults["semver-increment"],
		labels: [...category.labels ?? categorySchemaDefaults.labels],
		when
	};
}, applyConfigDefaults = (raw) => {
	let versionResolver = raw["version-resolver"];
	return {
		...raw,
		"include-commits": raw["include-commits"] ?? configSchemaDefaults["include-commits"],
		"use-linked-issues": raw["use-linked-issues"] ?? configSchemaDefaults["use-linked-issues"],
		"include-issues": raw["include-issues"] ?? configSchemaDefaults["include-issues"],
		"change-template": raw["change-template"] ?? configSchemaDefaults["change-template"],
		"change-author-template": raw["change-author-template"] ?? configSchemaDefaults["change-author-template"],
		"change-authors-exclude-bots": raw["change-authors-exclude-bots"] ?? configSchemaDefaults["change-authors-exclude-bots"],
		"change-authors-exclude-merge-commits": raw["change-authors-exclude-merge-commits"] ?? configSchemaDefaults["change-authors-exclude-merge-commits"],
		"change-authors-separator": raw["change-authors-separator"] ?? configSchemaDefaults["change-authors-separator"],
		"no-changes-template": raw["no-changes-template"] ?? configSchemaDefaults["no-changes-template"],
		"version-template": raw["version-template"] ?? configSchemaDefaults["version-template"],
		"exclude-labels": [...raw["exclude-labels"] ?? configSchemaDefaults["exclude-labels"]],
		"include-labels": [...raw["include-labels"] ?? configSchemaDefaults["include-labels"]],
		"include-paths": [...raw["include-paths"] ?? configSchemaDefaults["include-paths"]],
		"exclude-paths": [...raw["exclude-paths"] ?? configSchemaDefaults["exclude-paths"]],
		"exclude-contributors": [...raw["exclude-contributors"] ?? configSchemaDefaults["exclude-contributors"]],
		"new-contributor-template": raw["new-contributor-template"] ?? configSchemaDefaults["new-contributor-template"],
		"no-new-contributor-template": raw["no-new-contributor-template"] ?? configSchemaDefaults["no-new-contributor-template"],
		"no-contributors-template": raw["no-contributors-template"] ?? configSchemaDefaults["no-contributors-template"],
		"sort-by": raw["sort-by"] ?? configSchemaDefaults["sort-by"],
		"sort-direction": raw["sort-direction"] ?? configSchemaDefaults["sort-direction"],
		"filter-by-commitish": raw["filter-by-commitish"] ?? configSchemaDefaults["filter-by-commitish"],
		"pull-request-limit": raw["pull-request-limit"] ?? configSchemaDefaults["pull-request-limit"],
		"history-limit": raw["history-limit"] ?? configSchemaDefaults["history-limit"],
		replacers: (raw.replacers ?? configSchemaDefaults.replacers).map((replacer) => ({ ...replacer })),
		"group-changes": (raw["group-changes"] ?? configSchemaDefaults["group-changes"]).map((group) => ({ ...group })),
		categories: (raw.categories ?? []).map(applyCategoryDefaults),
		"version-resolver": {
			major: { labels: [...versionResolver?.major?.labels ?? versionResolverDefaults.major.labels] },
			minor: { labels: [...versionResolver?.minor?.labels ?? versionResolverDefaults.minor.labels] },
			patch: { labels: [...versionResolver?.patch?.labels ?? versionResolverDefaults.patch.labels] },
			default: versionResolver?.default ?? versionResolverDefaults.default
		},
		"category-template": raw["category-template"] ?? configSchemaDefaults["category-template"],
		template: raw.template ?? configSchemaDefaults.template,
		"preserve-manual-content": raw["preserve-manual-content"] ?? configSchemaDefaults["preserve-manual-content"]
	};
}, intersection5et56k08qt8isAllows = (data, ctx) => typeof data == "string" ? data.length >= 1 || !failsWith(ctx, data, "minLength", "non-empty") : !failsWith(ctx, data, "domain", "a string"), intersectionovbqhc0t5nbksAllows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (!intersection5et56k08qt8isAllows(data[i]) && (typeof data[i] == "string" ? !ctx?._e || failsVal(ctx, data, i, "minLength", "non-empty") : !ctx?._e || failsVal(ctx, data, i, "domain", "a string"))) return !1;
	return !0;
}, intersectiontoefef1mt9ck6Allows = (data) => !(!(data instanceof Object || Object(data) === data) || "breaking" in data && typeof data.breaking != "boolean" || "type" in data && !intersection5et56k08qt8isAllows(data.type) || "scope" in data && !intersection5et56k08qt8isAllows(data.scope) || "types" in data && !intersectionovbqhc0t5nbksAllows(data.types) || "scopes" in data && !intersectionovbqhc0t5nbksAllows(data.scopes) || !hole1rmk9hu1qbyv9h(data, silentCtx)), intersectiontoefef1mt9ck6Apply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	let errN = ctx.errN;
	return "type" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "type") || "types" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "types") || "scope" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "scope") || "scopes" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "scopes") || "breaking" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "breaking") ? !1 : ctx.errN > errN || predicate1vhgqp21v2yfm0Apply$5(data, ctx);
}, predicate1vhgqp21v2yfm0Apply$5 = (data, ctx) => {
	let errN = ctx.errN;
	return !hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN ? !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data) : !ctx.failFast || ctx.errN === errN;
}, unionpjppyp15588epAllows = (data, ctx) => {
	switch (data) {
		case "commit":
		case "issue":
		case "pull-request": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"commit\", \"issue\" or \"pull-request\"");
}, intersectiong99i7l0zjcaztAllows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (data[i] !== "commit" && data[i] !== "issue" && data[i] !== "pull-request" && (!ctx?._e || ctx._k(unionpjppyp15588epAllows, data, i))) return !1;
	return !0;
}, unitm6wbtp15ljksqAllows = (data, ctx) => data === !0 || !failsWith(ctx, data, "unit", "true"), union1s8rvb008x6dhuAllows = (data) => !!(data === !0 || intersectiontoefef1mt9ck6Allows(data)), union1s8rvb008x6dhuApply = (data, ctx) => (typeof data == "object" ? data !== null : typeof data == "function") ? intersectiontoefef1mt9ck6Apply(data, ctx) : typeof data == "boolean" ? unitm6wbtp15ljksqAllows(data, ctx) : !failsWith(ctx, data, "discriminant", "an object or boolean"), union1pryo3f00kvto7Allows = (data, ctx) => {
	switch (data) {
		case "all":
		case "any":
		case "exactly":
		case "only": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"all\", \"any\", \"exactly\" or \"only\"");
}, unionchpous0hxlji9Allows = (data, ctx) => {
	switch (data) {
		case "all":
		case "any": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"all\" or \"any\"");
}, intersectionow2dlu0h9hw3hAllows = (data) => !(!(data instanceof Object || Object(data) === data) || "change-type" in data && data["change-type"] !== "commit" && data["change-type"] !== "issue" && data["change-type"] !== "pull-request" || "change-types" in data && !intersectiong99i7l0zjcaztAllows(data["change-types"]) || "conventional" in data && !union1s8rvb008x6dhuAllows(data.conventional) || "label" in data && !intersection5et56k08qt8isAllows(data.label) || "labels-mode" in data && data["labels-mode"] !== "all" && data["labels-mode"] !== "any" && data["labels-mode"] !== "exactly" && data["labels-mode"] !== "only" || "exclude-label" in data && !intersection5et56k08qt8isAllows(data["exclude-label"]) || "exclude-labels-mode" in data && data["exclude-labels-mode"] !== "all" && data["exclude-labels-mode"] !== "any" || "path" in data && !intersection5et56k08qt8isAllows(data.path) || "paths-mode" in data && data["paths-mode"] !== "all" && data["paths-mode"] !== "any" && data["paths-mode"] !== "exactly" && data["paths-mode"] !== "only" || "labels" in data && !intersectionovbqhc0t5nbksAllows(data.labels) || "exclude-labels" in data && !intersectionovbqhc0t5nbksAllows(data["exclude-labels"]) || "paths" in data && !intersectionovbqhc0t5nbksAllows(data.paths) || !hole1rmk9hu1qbyv9h(data, silentCtx)), intersectionow2dlu0h9hw3hApply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	let errN = ctx.errN;
	return "change-type" in data && failsIn(ctx, unionpjppyp15588epAllows, data, "change-type") || "change-types" in data && failsIn(ctx, intersectiong99i7l0zjcaztAllows, data, "change-types") || "conventional" in data && (ctx?._e ? ctx._k(union1s8rvb008x6dhuApply, data, "conventional") : !union1s8rvb008x6dhuAllows(data.conventional, ctx)) || "label" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "label") || "labels" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "labels") || "labels-mode" in data && failsIn(ctx, union1pryo3f00kvto7Allows, data, "labels-mode") || "exclude-label" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "exclude-label") || "exclude-labels" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "exclude-labels") || "exclude-labels-mode" in data && failsIn(ctx, unionchpous0hxlji9Allows, data, "exclude-labels-mode") || "path" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "path") || "paths" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "paths") || "paths-mode" in data && failsIn(ctx, union1pryo3f00kvto7Allows, data, "paths-mode") ? !1 : ctx.errN > errN || predicate1vhgqp21v2yfm0Apply$4(data, ctx);
}, predicate1vhgqp21v2yfm0Apply$4 = (data, ctx) => {
	let errN = ctx.errN;
	return !hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN ? !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data) : !ctx.failFast || ctx.errN === errN;
}, intersectionwve2cq1v1laqoAllows = (data, ctx) => Number.isFinite(data) ? !(data % 1 != 0 && failsWith(ctx, data, "divisor", "an integer") || !(data >= -1) && failsWith(ctx, data, "min", "at least -1")) : !failsWith(ctx, data, "domain", "a number"), intersection1vma4le0gt6h1hAllows = (data) => {
	if (!Array.isArray(data)) return !1;
	for (let i = 0; i < data.length; i++) if (!intersectionow2dlu0h9hw3hAllows(data[i])) return !1;
	return !0;
}, intersection1vma4le0gt6h1hApply = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (ctx?._e ? ctx._k(intersectionow2dlu0h9hw3hApply, data, i) : !intersectionow2dlu0h9hw3hAllows(data[i], ctx)) return !1;
	return !0;
}, unionbvyuxr1648q2lAllows = (data) => !!(intersectionow2dlu0h9hw3hAllows(data) || intersection1vma4le0gt6h1hAllows(data)), unionbvyuxr1648q2lApply = (data, ctx) => {
	let errors = [];
	return ctx.pushBr(), intersectionow2dlu0h9hw3hApply(data, ctx), !ctx.hasError() || (errors.push(ctx.popBr().error), ctx.pushBr(), intersection1vma4le0gt6h1hApply(data, ctx), !ctx.hasError()) ? (ctx.popBr(), !0) : (errors.push(ctx.popBr().error), !failsListed(ctx, errors, data, listedIssue));
}, union1e85a5u0imqz4sAllows = (data, ctx) => {
	switch (data) {
		case "changelog":
		case "pre-exclude":
		case "pre-include":
		case "version-resolver": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"changelog\", \"pre-exclude\", \"pre-include\" or \"version-resolver\"");
}, union1pgndel0gv93rhAllows = (data, ctx) => {
	switch (data) {
		case "major":
		case "minor":
		case "patch": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"major\", \"minor\" or \"patch\"");
}, intersectionlg52om1gq634aAllows = (data) => !(!(data instanceof Object || Object(data) === data) || "exclusive" in data && typeof data.exclusive != "boolean" || "collapse-after" in data && !intersectionwve2cq1v1laqoAllows(data["collapse-after"]) || "title" in data && !intersection5et56k08qt8isAllows(data.title) || "type" in data && data.type !== "changelog" && data.type !== "pre-exclude" && data.type !== "pre-include" && data.type !== "version-resolver" || "semver-increment" in data && data["semver-increment"] !== "major" && data["semver-increment"] !== "minor" && data["semver-increment"] !== "patch" || "label" in data && !intersection5et56k08qt8isAllows(data.label) || "labels" in data && !intersectionovbqhc0t5nbksAllows(data.labels) || "when" in data && !unionbvyuxr1648q2lAllows(data.when) || !hole1rmk9hu1qbyv9h(data, silentCtx)), intersectionlg52om1gq634aApply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	let errN = ctx.errN;
	return "title" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "title") || "type" in data && failsIn(ctx, union1e85a5u0imqz4sAllows, data, "type") || "exclusive" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "exclusive") || "collapse-after" in data && failsIn(ctx, intersectionwve2cq1v1laqoAllows, data, "collapse-after") || "semver-increment" in data && failsIn(ctx, union1pgndel0gv93rhAllows, data, "semver-increment") || "labels" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "labels") || "label" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "label") || "when" in data && (ctx?._e ? ctx._k(unionbvyuxr1648q2lApply, data, "when") : !unionbvyuxr1648q2lAllows(data.when, ctx)) ? !1 : ctx.errN > errN || predicate1vhgqp21v2yfm0Apply$3(data, ctx);
}, predicate1vhgqp21v2yfm0Apply$3 = (data, ctx) => {
	let errN = ctx.errN;
	return !hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN ? !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data) : !ctx.failFast || ctx.errN === errN;
}, intersection9vnb5803vfke5Allows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersection5et56k08qt8isAllows, data, "pattern", "a string") && !failsIn(ctx, intersection5et56k08qt8isAllows, data, "title-template", "a string") : !failsWith(ctx, data, "domain", "an object"), create1u4lwxh08sz9pd = (allows, transform) => {
	let validator = (data, pipedFromCtx, onFail) => allows(data) ? transform ? transform(data) : data : unreadErrors(allows, data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail);
	return validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault), validator.allows = allows, validator;
}, union4l1g7x1n1ktm4Allows = (data, ctx) => !failsWith(ctx, data, "union", "never"), union1q4sc5402zeon2Allows = (data, ctx) => {
	switch (data) {
		case "change-body":
		case "change-title":
		case "global": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"change-body\", \"change-title\" or \"global\"");
}, union1yfuuqd1e56wtqAllows = (data, ctx) => {
	switch (data) {
		case "empty":
		case "full": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"empty\" or \"full\"");
}, intersection1vjsj8o1bji5p1Allows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersection5et56k08qt8isAllows, data, "search", "a string") && (typeof data.replace == "string" || !failsKeyWith(ctx, data, "replace", "domain", "a string")) && (!("section" in data) || !(!ctx?._e || ctx._k(union4l1g7x1n1ktm4Allows, data, "section"))) && (!("target" in data) || !failsIn(ctx, union1q4sc5402zeon2Allows, data, "target")) && (!("not-found" in data) || !failsIn(ctx, union1yfuuqd1e56wtqAllows, data, "not-found")) : !failsWith(ctx, data, "domain", "an object"), intersection1zim5t1qg2ec5R0 = /^#{1,6}[ \t]+(?=[^\r\n]*[^# \t\r\n])\S[^\r\n]*$/, intersection1zim5t1qg2ec5Allows = (data, ctx) => typeof data == "string" ? intersection1zim5t1qg2ec5R0.test(data) || !failsWith(ctx, data, "pattern", "a nonempty ATX heading, such as ## Release information") : !failsWith(ctx, data, "domain", "a nonempty ATX heading, such as ## Release information"), intersection62i3p01yszmt8Allows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersection1zim5t1qg2ec5Allows, data, "section", "a string") && (data.target === "change-body" || !failsKeyWith(ctx, data, "target", "unit", "\"change-body\"")) && (!("search" in data) || !(!ctx?._e || ctx._k(union4l1g7x1n1ktm4Allows, data, "search"))) && (!("replace" in data) || !(!ctx?._e || ctx._k(union4l1g7x1n1ktm4Allows, data, "replace"))) && (!("not-found" in data) || !failsIn(ctx, union1yfuuqd1e56wtqAllows, data, "not-found")) : !failsWith(ctx, data, "domain", "an object"), unionbfe50c159oce1Allows = (data, ctx) => intersection1vjsj8o1bji5p1Allows(data) || intersection62i3p01yszmt8Allows(data) ? !0 : !failsBranches(ctx, [intersection1vjsj8o1bji5p1Allows, intersection62i3p01yszmt8Allows], data, listedIssue), intersectionutie9v07e2x60Allows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "labels", "an array") : !failsWith(ctx, data, "domain", "an object"), intersection1acieqv0ntbzruAllows = (data) => !(!(data instanceof Object || Object(data) === data) || "default" in data && data.default !== "major" && data.default !== "minor" && data.default !== "patch" || "major" in data && !intersectionutie9v07e2x60Allows(data.major) || "minor" in data && !intersectionutie9v07e2x60Allows(data.minor) || "patch" in data && !intersectionutie9v07e2x60Allows(data.patch) || !hole1rmk9hu1qbyv9h(data, silentCtx)), intersection1acieqv0ntbzruApply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	let errN = ctx.errN;
	return "major" in data && failsIn(ctx, intersectionutie9v07e2x60Allows, data, "major") || "minor" in data && failsIn(ctx, intersectionutie9v07e2x60Allows, data, "minor") || "patch" in data && failsIn(ctx, intersectionutie9v07e2x60Allows, data, "patch") || "default" in data && failsIn(ctx, union1pgndel0gv93rhAllows, data, "default") ? !1 : ctx.errN > errN || predicate1vhgqp21v2yfm0Apply$2(data, ctx);
}, predicate1vhgqp21v2yfm0Apply$2 = (data, ctx) => {
	let errN = ctx.errN;
	return !hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN ? !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data) : !ctx.failFast || ctx.errN === errN;
}, intersectionjwoce80uu70f1Allows = (data, ctx) => Number.isFinite(data) ? !(data % 1 != 0 && failsWith(ctx, data, "divisor", "an integer") || !(data > 0) && failsWith(ctx, data, "min", "positive")) : !failsWith(ctx, data, "domain", "a number"), intersectionjwoce80uu70f1 = [intersectionjwoce80uu70f1Allows], intersectionjwoce80uu70f1Node = freeze({
	tApply: intersectionjwoce80uu70f1[0],
	allows: intersectionjwoce80uu70f1[0]
}), intersectionrha7g01v95v9iAllows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (typeof data[i] != "string" && (!ctx?._e || failsVal(ctx, data, i, "domain", "a string"))) return !1;
	return !0;
}, intersection1mzp2wk1ku2rhvAllows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (failsIn(ctx, unionbfe50c159oce1Allows, data, i)) return !1;
	return !0;
}, intersection1orb00o0wqud35Allows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (failsIn(ctx, intersection9vnb5803vfke5Allows, data, i)) return !1;
	return !0;
}, intersection1w2nl5d1wulhmcAllows = (data) => {
	if (!Array.isArray(data)) return !1;
	for (let i = 0; i < data.length; i++) if (!intersectionlg52om1gq634aAllows(data[i])) return !1;
	return !0;
}, intersection1w2nl5d1wulhmcApply = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (ctx?._e ? ctx._k(intersectionlg52om1gq634aApply, data, i) : !intersectionlg52om1gq634aAllows(data[i], ctx)) return !1;
	return !0;
}, unionfefm5c1qr4l32Allows = (data, ctx) => {
	switch (data) {
		case "date":
		case "title": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"date\" or \"title\"");
}, union2an7911ydl9nmAllows = (data, ctx) => {
	switch (data) {
		case "ascending":
		case "descending": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"ascending\" or \"descending\"");
}, intersection1hdj7kw07nmp3yAllows = (data) => !(!(data instanceof Object || Object(data) === data) || "include-commits" in data && typeof data["include-commits"] != "boolean" || "use-linked-issues" in data && typeof data["use-linked-issues"] != "boolean" || "include-issues" in data && typeof data["include-issues"] != "boolean" || "change-authors-exclude-bots" in data && typeof data["change-authors-exclude-bots"] != "boolean" || "change-authors-exclude-merge-commits" in data && typeof data["change-authors-exclude-merge-commits"] != "boolean" || "filter-by-commitish" in data && typeof data["filter-by-commitish"] != "boolean" || "pull-request-limit" in data && !intersectionjwoce80uu70f1Allows(data["pull-request-limit"]) || "history-limit" in data && !intersectionjwoce80uu70f1Allows(data["history-limit"]) || "change-template" in data && typeof data["change-template"] != "string" || "pr-template" in data && typeof data["pr-template"] != "string" || "commit-template" in data && typeof data["commit-template"] != "string" || "issue-template" in data && typeof data["issue-template"] != "string" || "change-author-template" in data && typeof data["change-author-template"] != "string" || "change-authors-separator" in data && typeof data["change-authors-separator"] != "string" || "change-authors-final-separator" in data && typeof data["change-authors-final-separator"] != "string" || "change-title-escapes" in data && typeof data["change-title-escapes"] != "string" || "change-body-escapes" in data && typeof data["change-body-escapes"] != "string" || "no-changes-template" in data && typeof data["no-changes-template"] != "string" || "version-template" in data && typeof data["version-template"] != "string" || "name-template" in data && typeof data["name-template"] != "string" || "tag-prefix" in data && typeof data["tag-prefix"] != "string" || "tag-template" in data && typeof data["tag-template"] != "string" || "new-contributor-template" in data && typeof data["new-contributor-template"] != "string" || "no-new-contributor-template" in data && typeof data["no-new-contributor-template"] != "string" || "no-contributors-template" in data && typeof data["no-contributors-template"] != "string" || "sort-by" in data && data["sort-by"] !== "date" && data["sort-by"] !== "title" || "sort-direction" in data && data["sort-direction"] !== "ascending" && data["sort-direction"] !== "descending" || "exclude-labels" in data && !intersectionrha7g01v95v9iAllows(data["exclude-labels"]) || "include-labels" in data && !intersectionrha7g01v95v9iAllows(data["include-labels"]) || "include-paths" in data && !intersectionrha7g01v95v9iAllows(data["include-paths"]) || "exclude-paths" in data && !intersectionrha7g01v95v9iAllows(data["exclude-paths"]) || "exclude-contributors" in data && !intersectionrha7g01v95v9iAllows(data["exclude-contributors"]) || "replacers" in data && !intersection1mzp2wk1ku2rhvAllows(data.replacers) || "group-changes" in data && !intersection1orb00o0wqud35Allows(data["group-changes"]) || "categories" in data && !intersection1w2nl5d1wulhmcAllows(data.categories) || "version-resolver" in data && !intersection1acieqv0ntbzruAllows(data["version-resolver"]) || "preserve-manual-content" in data && typeof data["preserve-manual-content"] != "boolean" || "prerelease" in data && typeof data.prerelease != "boolean" || "include-pre-releases" in data && typeof data["include-pre-releases"] != "boolean" || "category-template" in data && typeof data["category-template"] != "string" || "template" in data && typeof data.template != "string" || "latest" in data && data.latest !== "legacy" && data.latest !== !1 && data.latest !== !0 || "discussion-category-name" in data && typeof data["discussion-category-name"] != "string" || "prerelease-identifier" in data && typeof data["prerelease-identifier"] != "string" || "commitish" in data && typeof data.commitish != "string" || "header" in data && typeof data.header != "string" || "footer" in data && typeof data.footer != "string" || "filter-by-range" in data && typeof data["filter-by-range"] != "string" || !hole1rmk9hu1qbyv9h(data, silentCtx)), intersection1hdj7kw07nmp3yApply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	let errN = ctx.errN;
	return "include-commits" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "include-commits") || "use-linked-issues" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "use-linked-issues") || "include-issues" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "include-issues") || "change-template" in data && typeof data["change-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-template", "domain", "a string")) || "pr-template" in data && typeof data["pr-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "pr-template", "domain", "a string")) || "commit-template" in data && typeof data["commit-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "commit-template", "domain", "a string")) || "issue-template" in data && typeof data["issue-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "issue-template", "domain", "a string")) || "change-author-template" in data && typeof data["change-author-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-author-template", "domain", "a string")) || "change-authors-exclude-bots" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "change-authors-exclude-bots") || "change-authors-exclude-merge-commits" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "change-authors-exclude-merge-commits") || "change-authors-separator" in data && typeof data["change-authors-separator"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-authors-separator", "domain", "a string")) || "change-authors-final-separator" in data && typeof data["change-authors-final-separator"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-authors-final-separator", "domain", "a string")) || "change-title-escapes" in data && typeof data["change-title-escapes"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-title-escapes", "domain", "a string")) || "change-body-escapes" in data && typeof data["change-body-escapes"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-body-escapes", "domain", "a string")) || "no-changes-template" in data && typeof data["no-changes-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "no-changes-template", "domain", "a string")) || "version-template" in data && typeof data["version-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "version-template", "domain", "a string")) || "name-template" in data && typeof data["name-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "name-template", "domain", "a string")) || "tag-prefix" in data && typeof data["tag-prefix"] != "string" && (!ctx?._e || failsVal(ctx, data, "tag-prefix", "domain", "a string")) || "tag-template" in data && typeof data["tag-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "tag-template", "domain", "a string")) || "exclude-labels" in data && failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "exclude-labels") || "include-labels" in data && failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "include-labels") || "include-paths" in data && failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "include-paths") || "exclude-paths" in data && failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "exclude-paths") || "exclude-contributors" in data && failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "exclude-contributors") || "new-contributor-template" in data && typeof data["new-contributor-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "new-contributor-template", "domain", "a string")) || "no-new-contributor-template" in data && typeof data["no-new-contributor-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "no-new-contributor-template", "domain", "a string")) || "no-contributors-template" in data && typeof data["no-contributors-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "no-contributors-template", "domain", "a string")) || "sort-by" in data && failsIn(ctx, unionfefm5c1qr4l32Allows, data, "sort-by") || "sort-direction" in data && failsIn(ctx, union2an7911ydl9nmAllows, data, "sort-direction") || "filter-by-commitish" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "filter-by-commitish") || "pull-request-limit" in data && failsIn(ctx, intersectionjwoce80uu70f1Allows, data, "pull-request-limit") || "history-limit" in data && failsIn(ctx, intersectionjwoce80uu70f1Allows, data, "history-limit") || "replacers" in data && failsIn(ctx, intersection1mzp2wk1ku2rhvAllows, data, "replacers") || "group-changes" in data && failsIn(ctx, intersection1orb00o0wqud35Allows, data, "group-changes") || "categories" in data && (ctx?._e ? ctx._k(intersection1w2nl5d1wulhmcApply, data, "categories") : !intersection1w2nl5d1wulhmcAllows(data.categories, ctx)) || "version-resolver" in data && (ctx?._e ? ctx._k(intersection1acieqv0ntbzruApply, data, "version-resolver") : !intersection1acieqv0ntbzruAllows(data["version-resolver"], ctx)) || "category-template" in data && typeof data["category-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "category-template", "domain", "a string")) || "template" in data && typeof data.template != "string" && (!ctx?._e || failsVal(ctx, data, "template", "domain", "a string")) || "preserve-manual-content" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "preserve-manual-content") || "latest" in data && failsIn(ctx, unionp8batl0sdnsnhAllows, data, "latest") || "discussion-category-name" in data && typeof data["discussion-category-name"] != "string" && (!ctx?._e || failsVal(ctx, data, "discussion-category-name", "domain", "a string")) || "prerelease" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "prerelease") || "prerelease-identifier" in data && typeof data["prerelease-identifier"] != "string" && (!ctx?._e || failsVal(ctx, data, "prerelease-identifier", "domain", "a string")) || "include-pre-releases" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "include-pre-releases") || "commitish" in data && typeof data.commitish != "string" && (!ctx?._e || failsVal(ctx, data, "commitish", "domain", "a string")) || "header" in data && typeof data.header != "string" && (!ctx?._e || failsVal(ctx, data, "header", "domain", "a string")) || "footer" in data && typeof data.footer != "string" && (!ctx?._e || failsVal(ctx, data, "footer", "domain", "a string")) || "filter-by-range" in data && typeof data["filter-by-range"] != "string" && (!ctx?._e || failsVal(ctx, data, "filter-by-range", "domain", "a string")) ? !1 : ctx.errN > errN || predicate1vhgqp21v2yfm0Apply$1(data, ctx);
}, predicate1vhgqp21v2yfm0Apply$1 = (data, ctx) => {
	let errN = ctx.errN;
	return !hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN ? !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data) : !ctx.failFast || ctx.errN === errN;
}, created9 = create1vh395w0jelxgl(intersection1hdj7kw07nmp3yAllows, intersection1hdj7kw07nmp3yApply), configSchema = ((p0, p1, p2, p3) => (checkHeld(p0), checkHeld(p1), checkHeld(p2), checkDigest(p3, "uj7l3sfgmv"), created9))(plainObject, held(create1vh395w0jelxgl(intersectionlg52om1gq634aAllows, intersectionlg52om1gq634aApply), plainObject, held(create1vh395w0jelxgl(intersectionow2dlu0h9hw3hAllows, intersectionow2dlu0h9hw3hApply), plainObject, held(create1vh395w0jelxgl(intersectiontoefef1mt9ck6Allows, intersectiontoefef1mt9ck6Apply), plainObject))), held(create1vh395w0jelxgl(intersection1acieqv0ntbzruAllows, intersection1acieqv0ntbzruApply), plainObject), commonConfigDefinition), union96hiyp16pyfspAllows = (data, ctx) => {
	switch (data) {
		case "append":
		case "override":
		case "prepend": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"append\", \"override\" or \"prepend\"");
}, domainahiy0c0rn7cmrAllows = (data, ctx) => typeof data == "string" || !failsWith(ctx, data, "domain", "a string"), intersection1lv8za61j2lvbfAllows = (data) => !(!(data instanceof Object || Object(data) === data) || !structurenb92km0tnogqzAllows(data) || !hole1rmk9hu1qbyv9h(data, silentCtx)), intersection1lv8za61j2lvbfApply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	let errN = ctx.errN;
	return structurenb92km0tnogqzAllows(data, ctx) ? ctx.errN > errN || predicate1vhgqp21v2yfm0Apply(data, ctx) : !1;
}, structurenb92km0tnogqzAllows = (data, ctx) => {
	let keys = Object.keys(data), isArray = Array.isArray(data);
	for (let i = 0; i < keys.length; i++) {
		let k = keys[i];
		if (domainahiy0c0rn7cmrAllows(k) && data[k] !== "append" && data[k] !== "override" && data[k] !== "prepend" && (!ctx?._e || ctx._k(union96hiyp16pyfspAllows, data, isArray ? arrayPathKeyOf(k) : k))) return !1;
	}
	return !0;
}, predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
	let errN = ctx.errN;
	return !hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN ? !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data) : !ctx.failFast || ctx.errN === errN;
}, intersectionc2qtjr1srbxqaR0 = /\S/, intersectionc2qtjr1srbxqaAllows = (data, ctx) => typeof data == "string" ? intersectionc2qtjr1srbxqaR0.test(data) || !failsWith(ctx, data, "pattern", "matched by \\S", "'from' must not be blank") : !failsWith(ctx, data, "domain", "a string"), unionebnawb0xnsqucAllows = (data) => !!(data === null || intersection1lv8za61j2lvbfAllows(data)), unionebnawb0xnsqucApply = (data, ctx) => (typeof data == "object" ? data !== null : typeof data == "function") ? intersection1lv8za61j2lvbfApply(data, ctx) : data === null || !failsWith(ctx, data, "discriminant", "an object or null"), intersectionyp21k212u2ri5Apply = (data, ctx) => data instanceof Object || Object(data) === data ? structure145yrsm0z9u9coApply$1(data, ctx) : !failsWith(ctx, data, "domain", "an object"), structure145yrsm0z9u9coAllows$1 = (data) => {
	if (!intersectionc2qtjr1srbxqaAllows(data.from) || "strategy" in data && !unionebnawb0xnsqucAllows(data.strategy)) return !1;
	for (let k in data) if (Object.prototype.hasOwnProperty.call(data, k)) {
		switch (k) {
			case "from":
			case "strategy": continue;
		}
		return !1;
	}
	return !0;
}, structure145yrsm0z9u9coApply$1 = (data, ctx) => {
	if (failsIn(ctx, intersectionc2qtjr1srbxqaAllows, data, "from", "a string") || "strategy" in data && (ctx?._e ? ctx._k(unionebnawb0xnsqucApply, data, "strategy") : !unionebnawb0xnsqucAllows(data.strategy, ctx))) return !1;
	for (let k in data) {
		switch (k) {
			case "from":
			case "strategy": continue;
		}
		if (Object.prototype.hasOwnProperty.call(data, k) && (!ctx?._e || failsVal(ctx, data, k, "undeclared", "removed"))) return !1;
	}
	return !0;
}, intersectionl5psuz11lt5sfAllows = (data) => !!structure145yrsm0z9u9coAllows(data), structure145yrsm0z9u9coAllows = (data) => {
	if (!intersectionc2qtjr1srbxqaAllows(data.from) || "strategy" in data && !unionebnawb0xnsqucAllows(data.strategy)) return !1;
	for (let k in data) if (Object.prototype.hasOwnProperty.call(data, k)) {
		switch (k) {
			case "from":
			case "strategy": continue;
		}
		return !1;
	}
	return !0;
}, intersectionl5psuz11lt5sfApply = (data, ctx) => {
	if (failsIn(ctx, intersectionc2qtjr1srbxqaAllows, data, "from", "a string") || "strategy" in data && (ctx?._e ? ctx._k(unionebnawb0xnsqucApply, data, "strategy") : !unionebnawb0xnsqucAllows(data.strategy, ctx))) return !1;
	for (let k in data) {
		switch (k) {
			case "from":
			case "strategy": continue;
		}
		if (Object.prototype.hasOwnProperty.call(data, k) && (!ctx?._e || failsVal(ctx, data, k, "undeclared", "removed"))) return !1;
	}
	return !0;
}, unionz76tvp15zuzihApply = (data, ctx) => typeof data == "string" ? !0 : (typeof data == "object" ? data !== null : typeof data == "function") ? intersectionl5psuz11lt5sfApply(data, ctx) : data === null || !failsWith(ctx, data, "discriminant", "a string, an object or null"), hole16i9eia1nrwmq0, union1otzqup13e61xpAllows = (data) => typeof data == "string" ? !0 : (typeof data == "object" ? data !== null : typeof data == "function") ? intersectionl5psuz11lt5sfAllows(data) : data == null, union1otzqup13e61xpApply = (data, ctx) => typeof data == "string" ? !0 : (typeof data == "object" ? data !== null : typeof data == "function") ? intersectionl5psuz11lt5sfApply(data, ctx) : data == null || !failsWith(ctx, data, "discriminant", "a string, an object, undefined or null"), morphyvnhtr03o5nnqR1 = type.errors, morphyvnhtr03o5nnqAllows = (data) => union1otzqup13e61xpAllows(data), morphyvnhtr03o5nnqApply = (data, ctx) => union1otzqup13e61xpApply(data, ctx), morphyvnhtr03o5nnqTransform = (data) => {
	let morphed1 = hole16i9eia1nrwmq0(data);
	return morphed1 instanceof morphyvnhtr03o5nnqR1 ? new TransformErrors(morphed1, data) : morphed1;
}, morphyvnhtr03o5nnq = [
	morphyvnhtr03o5nnqAllows,
	morphyvnhtr03o5nnqApply,
	morphyvnhtr03o5nnqTransform
], morphyvnhtr03o5nnqNode = freeze({
	tfs: !0,
	reportsPred: !0,
	tApply: morphyvnhtr03o5nnq[1],
	tTransform: morphyvnhtr03o5nnq[2],
	allows: morphyvnhtr03o5nnq[0]
}), apply1ix18tg1da6ssk = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$1 = TransformErrors) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let result = tTransform(data);
	if (result !== data && typeof result == "function" && result instanceof TransformErrors$1) {
		let ctx = new Traversal(data, runtimeConfig);
		return addMorphErrs(ctx, result), ctx.fin(onFail);
	}
	return result;
}, create1qlp00v14uo0jp = (make, parts) => {
	let rootApply = make(parts), validator = (data, pipedFromCtx, onFail) => rootApply(data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail);
	return validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault), validator.allows = parts.allows, validator;
}, hole7c4hlz094a3hv, predicate1mg9z540rlqegvAllows = (data, ctx) => hole7c4hlz094a3hv(data, ctx), intersectionhmwjq90qdh5o6 = [(data, ctx) => !!predicate1mg9z540rlqegvAllows(data, ctx), (data, ctx) => {
	let errN = ctx.errN;
	return !hole7c4hlz094a3hv(data, ctx) && ctx.errN === errN ? !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole7c4hlz094a3hv })), data) : !ctx.failFast || ctx.errN === errN;
}], intersectionhmwjq90qdh5o6Node = freeze({
	allowsCtx: !0,
	checksCtx: !0,
	tAllows: intersectionhmwjq90qdh5o6[0],
	tApply: intersectionhmwjq90qdh5o6[1],
	allows: (data) => allowsUntracked(intersectionhmwjq90qdh5o6Node, data) ?? allowsInContext(intersectionhmwjq90qdh5o6Node, data, runtimeConfig),
	$: runtimeScope
}), intersection1ouglfh1yst1clAllows = (data) => !(!(data instanceof Object || Object(data) === data) || "_extends" in data && !morphyvnhtr03o5nnqAllows(data._extends)), intersection1ouglfh1yst1clApply = (data, ctx) => data instanceof Object || Object(data) === data ? optionalsk4zk715m6e07Apply(data, ctx) : !failsWith(ctx, data, "domain", "an object"), optionalsk4zk715m6e07Apply = (data, ctx) => {
	if ("_extends" in data) {
		if (ctx.path.push("_extends"), transformsValid(ctx) && morphyvnhtr03o5nnqAllows(data._extends, ctx)) transformedInApply(ctx, morphyvnhtr03o5nnqTransform(data._extends, ctx));
		else if (!morphyvnhtr03o5nnqApply(data._extends, ctx)) return ctx.path.pop(), !1;
		ctx.path.pop();
	}
	return !0;
}, intersection1ouglfh1yst1clTransform = (data) => {
	let failed, out = data, value0 = data._extends, transformed0 = value0;
	return "_extends" in data && (transformed0 = morphyvnhtr03o5nnqTransform(value0)), Object.is(transformed0, value0) || (typeof transformed0 == "function" && transformed0 instanceof TransformErrors ? failed = transformed0.addTo(failed, "_extends") : (out = copyOf(data), setOwnValue(out, "_extends", transformed0))), failed || out;
}, morph15xtw5x0qsq92eR3 = intersectionhmwjq90qdh5o6Node, morph15xtw5x0qsq92e = [
	(data) => intersection1ouglfh1yst1clAllows(data),
	(data, ctx) => intersection1ouglfh1yst1clApply(data, ctx),
	(data, ctx) => {
		let errN = ctx.errN, transformedIn = intersection1ouglfh1yst1clTransform(data);
		if (transformedIn !== data && typeof transformedIn == "function" && transformedIn instanceof TransformErrors && addMorphErrs(ctx, transformedIn), ctx.errN > errN) return data;
		let morphed1 = pipeChecked(ctx, morph15xtw5x0qsq92eR3, transformedIn);
		return ctx._errors !== void 0 && morphed1 === ctx._errors ? data : morphed1;
	}
], morph15xtw5x0qsq92eNode = freeze({
	tfs: !0,
	reportsPred: !0,
	tApply: morph15xtw5x0qsq92e[1],
	tTransform: morph15xtw5x0qsq92e[2],
	allows: morph15xtw5x0qsq92e[0]
}), apply15u7he602tqor9 = (node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, mergeStrategiesSchema = held(create1vh395w0jelxgl(intersection1lv8za61j2lvbfAllows, intersection1lv8za61j2lvbfApply), plainObject), extendsObjectSchema = held(create1vh395w0jelxgl((data) => !(!(data instanceof Object || Object(data) === data) || !structure145yrsm0z9u9coAllows$1(data)), intersectionyp21k212u2ri5Apply), mergeStrategiesSchema, plainObject), extendsDeclarationInputSchema = held(create1vh395w0jelxgl((data) => typeof data == "string" ? !0 : (typeof data == "object" ? data !== null : typeof data == "function") ? intersectionl5psuz11lt5sfAllows(data) : data === null, unionz76tvp15zuzihApply), extendsObjectSchema, plainObject, mergeStrategiesSchema), configFileSchema = held(create1qlp00v14uo0jp(apply15u7he602tqor9, morph15xtw5x0qsq92eNode), held(create1qlp00v14uo0jp(apply1ix18tg1da6ssk, morphyvnhtr03o5nnqNode), extendsDeclarationInputSchema, function() {
	return hole16i9eia1nrwmq0 = arguments[0], !0;
}((value) => {
	if (!(value == null || typeof value == "string" && value.trim() === "")) return typeof value == "string" ? {
		from: value.trim(),
		strategy: {}
	} : {
		from: value.from.trim(),
		strategy: value.strategy ?? {}
	};
}), plainObject, mergeStrategiesSchema, extendsObjectSchema), function() {
	return hole7c4hlz094a3hv = arguments[0], !0;
}((value, ctx) => nonArrayObject(value, ctx)), plainObject, mergeStrategiesSchema, extendsObjectSchema, extendsDeclarationInputSchema), trimTrailingSlashes = (value) => value.replace(/\/+$/, ""), stripBranchRefPrefix = (ref) => ref.replace(/^refs\/heads\//, ""), stripTagRefPrefix = (ref) => ref.replace(/^refs\/tags\//, ""), LocalConfigFileBoundaryError = class extends Error {
	reason;
	constructor(message, reason = "outside-cwd") {
		super(message), this.reason = reason, this.name = "LocalConfigFileBoundaryError";
	}
}, isPathWithinBase = (parent, candidate) => {
	let relativePath = relative(parent, candidate);
	return !(!relativePath || relativePath === ".." || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath));
}, createLocalConfigFileReader = (fileSystem) => async (path, cwd) => {
	let [canonicalCwd, canonicalPath] = await Promise.all([fileSystem.realpath(cwd), fileSystem.realpath(path)]);
	if (!isPathWithinBase(canonicalCwd, canonicalPath)) throw new LocalConfigFileBoundaryError("Local config path must remain within cwd.", "outside-cwd");
	return {
		contents: await fileSystem.readFile(canonicalPath, { encoding: "utf8" }),
		canonicalCwd,
		canonicalPath
	};
}, createNodeLocalConfigFileReader = () => createLocalConfigFileReader({
	realpath,
	readFile
}), sameRepository = (left, right) => left.owner === right.owner && left.name === right.name && trimTrailingSlashes(left.serverUrl) === trimTrailingSlashes(right.serverUrl), describeTarget = (target) => {
	let repository = `${target.repository.owner}/${target.repository.name}`, ref = target.ref ? `@${target.ref}` : "";
	return `${target.scheme}:${repository}:${target.path}${ref}`;
}, safeTargetText = (target) => target.replace(/[?#].*$/, "").replace(/^(https?:\/\/)[^/@]+@/i, "$1"), targetError = (target, detail) => Error(`Invalid config target "${safeTargetText(target)}": ${detail} Expected [github:][[owner/]repo:]filepath[@ref], file:relative/path, or a matching repository blob URL.`), parseBlobUrl = (target, repository) => {
	if (!/^https?:\/\//i.test(target)) return;
	let targetUrl, serverUrl;
	try {
		targetUrl = new URL(target), serverUrl = new URL(repository.serverUrl);
	} catch {
		throw targetError(target, "The URL is malformed.");
	}
	if (targetUrl.origin !== serverUrl.origin) throw targetError(target, "The URL origin does not match the repository server.");
	let serverPrefix = serverUrl.pathname.replace(/^\/+|\/+$/g, ""), targetParts = targetUrl.pathname.split("/").filter(Boolean), prefixParts = serverPrefix ? serverPrefix.split("/") : [];
	if (!prefixParts.every((part, index) => targetParts[index] === part)) throw targetError(target, "The URL path does not match the repository server.");
	let parts = targetParts.slice(prefixParts.length);
	if (parts.length < 5 || parts[2] !== "blob") throw targetError(target, "The URL must be a repository blob URL.");
	let [owner, name, , ...refAndPathParts] = parts;
	if (!owner || !name || refAndPathParts.length < 2) throw targetError(target, "The blob URL is missing a repository, ref, or path.");
	let targetRepository = {
		owner: decodeURIComponent(owner),
		name: decodeURIComponent(name),
		serverUrl: trimTrailingSlashes(repository.serverUrl)
	}, decodedParts = refAndPathParts.map((part) => decodeURIComponent(part)), [primary, ...alternatives] = decodedParts.slice(0, -1).map((_, splitIndex) => ({
		scheme: "github",
		repository: targetRepository,
		path: `/${decodedParts.slice(splitIndex + 1).join("/")}`,
		ref: stripBranchRefPrefix(decodedParts.slice(0, splitIndex + 1).join("/"))
	}));
	return {
		...primary,
		hasExplicitRepository: !0,
		alternatives
	};
}, parseConfigTarget = (value, context) => {
	let target = value.trim();
	if (!target) throw targetError(value, "The target is blank.");
	if (/\s/.test(target)) throw targetError(target, "Spaces are not allowed.");
	let blobTarget = parseBlobUrl(target, context.repository);
	if (blobTarget) return blobTarget;
	let scheme = target.startsWith("file:") ? "file" : "github", body = target;
	body.startsWith("file:") ? body = body.slice(5) : body.startsWith("github:") && (body = body.slice(7));
	let inheritedRef = context.ref === void 0 ? void 0 : stripBranchRefPrefix(context.ref);
	if (scheme === "file") {
		if (!body) throw targetError(target, "The local path is missing.");
		if (body.includes(":") || body.includes("@")) throw targetError(target, "Local targets cannot contain repository or ref specifiers.");
		return {
			scheme,
			repository: context.repository,
			path: body,
			ref: inheritedRef,
			hasExplicitRepository: !1
		};
	}
	let colonIndex = body.indexOf(":");
	if (colonIndex !== body.lastIndexOf(":")) throw targetError(target, "\":\" may be specified at most once.");
	let repositorySpecifier, pathAndRef = body;
	if (colonIndex >= 0) {
		if (repositorySpecifier = body.slice(0, colonIndex), pathAndRef = body.slice(colonIndex + 1), !repositorySpecifier) throw targetError(target, "The repository specifier is missing.");
	} else {
		let atIndex = body.lastIndexOf("@"), withoutRef = atIndex >= 0 ? body.slice(0, atIndex) : body, basename = withoutRef.split("/").at(-1) ?? "";
		basename !== ".github" && basename.includes(".") || (repositorySpecifier = withoutRef, pathAndRef = atIndex >= 0 ? body.slice(atIndex) : "");
	}
	let targetRepository = context.repository;
	if (repositorySpecifier !== void 0) {
		let repositoryParts = repositorySpecifier.split("/");
		if (repositoryParts.length > 2 || repositoryParts.some((part) => part.length === 0)) throw targetError(target, "The repository must be `repo` or `owner/repo`.");
		targetRepository = {
			owner: repositoryParts.length === 2 ? repositoryParts[0] : context.repository.owner,
			name: repositoryParts.length === 2 ? repositoryParts[1] : repositoryParts[0],
			serverUrl: trimTrailingSlashes(context.repository.serverUrl)
		};
	}
	let atIndex = pathAndRef.lastIndexOf("@");
	if (atIndex !== pathAndRef.indexOf("@")) throw targetError(target, "\"@\" may be specified at most once.");
	let path = atIndex >= 0 ? pathAndRef.slice(0, atIndex) : pathAndRef, explicitRef = atIndex >= 0 ? pathAndRef.slice(atIndex + 1) : void 0;
	if (atIndex >= 0 && !explicitRef) throw targetError(target, "The ref specifier is empty.");
	return {
		scheme,
		repository: targetRepository,
		path,
		ref: (explicitRef === void 0 ? void 0 : stripBranchRefPrefix(explicitRef)) ?? (sameRepository(targetRepository, context.repository) ? inheritedRef : void 0),
		hasExplicitRepository: repositorySpecifier !== void 0
	};
}, normalizeRepositoryPath = (target, parent) => {
	let rawPath = target.path.replaceAll("\\", "/"), normalized;
	if (rawPath.startsWith("/")) normalized = posix.normalize(rawPath).replace(/^\/+/, "");
	else if (parent && sameRepository(target.repository, parent.repository) && target.ref === parent.ref) normalized = posix.normalize(posix.join(posix.dirname(parent.path.replaceAll("\\", "/")), rawPath));
	else {
		let trimmed = rawPath.replace(/^(?:\.\/)+/, "");
		normalized = posix.normalize(trimmed.startsWith(".github/") ? trimmed : posix.join(".github", rawPath));
	}
	if (!normalized || normalized === ".." || normalized.startsWith("../")) throw Error(`Repository config path escapes the repository for ${describeTarget(target)}.`);
	return normalized;
}, toMergeableList = (value, strategy, key, description) => {
	if (value == null) return [];
	if (!Array.isArray(value)) throw Error(`Cannot ${strategy} '${key}': ${description} is not a list (got ${typeof value}).`);
	return value;
}, mergeConfigChain = (files, logger) => {
	let merged = {};
	for (let { config, target } of [...files].reverse()) {
		let { _extends, ...ownConfig } = config, strategies = _extends?.strategy ?? {};
		for (let key of Object.keys(strategies)) Object.hasOwn(ownConfig, key) || logger.warning(`_extends strategy declares '${key}' in ${describeTarget(target)}, but that file does not set '${key}'.`);
		for (let [key, value] of Object.entries(ownConfig)) {
			let strategy = Object.hasOwn(strategies, key) ? strategies[key] : "override";
			if (strategy === "override") {
				Object.defineProperty(merged, key, {
					value,
					enumerable: !0,
					writable: !0,
					configurable: !0
				});
				continue;
			}
			let inherited = toMergeableList(Object.hasOwn(merged, key) ? merged[key] : void 0, strategy, key, `the value inherited by ${describeTarget(target)}`), own = toMergeableList(value, strategy, key, `the value in ${describeTarget(target)}`);
			Object.defineProperty(merged, key, {
				value: strategy === "append" ? [...inherited, ...own] : [...own, ...inherited],
				enumerable: !0,
				writable: !0,
				configurable: !0
			}), logger.info(`_extends strategy ${strategy} merged ${own.length} '${key}' item(s) in ${describeTarget(target)}.`);
		}
	}
	return merged;
}, categoryMigrationDocumentationUrl = "https://github.com/release-drafter/release-drafter/pull/1558", withMigrationDocumentationLink = (message) => `${message} Migration documentation: ${categoryMigrationDocumentationUrl}`, mergeSingularAndPlural = (plural, singular) => [...plural ?? [], ...singular === void 0 ? [] : [singular]], normalizeConventional = (conventional, logger) => {
	if (!conventional) return;
	if (conventional === !0) return {
		types: [],
		scopes: [],
		breaking: void 0
	};
	let types = mergeSingularAndPlural(conventional.types, conventional.type), scopes = mergeSingularAndPlural(conventional.scopes, conventional.scope), breaking = conventional.breaking;
	return types.length === 0 && scopes.length === 0 && breaking === void 0 && logger.warning("Use 'conventional: true' instead of 'conventional: {}' to match any conventional title."), {
		types,
		scopes,
		breaking
	};
};
function parseCategories(categories, deprecatedConfig, logger) {
	let parsedCategories = (categories.categories ?? []).map((cat) => {
		let { labels, label, when: _when, "collapse-after": rawCollapseAfter, "semver-increment": rawSemverIncrement, exclusive: rawExclusive, title, ..._cat } = cat, collapseAfter = rawCollapseAfter ?? categorySchemaDefaults["collapse-after"], semverIncrement = rawSemverIncrement ?? categorySchemaDefaults["semver-increment"], exclusive = rawExclusive ?? categorySchemaDefaults.exclusive, deprecatedLabels = mergeSingularAndPlural(labels, label);
		deprecatedLabels.length > 0 && logger.warning(withMigrationDocumentationLink(`Use of deprecated 'categories[*].label' or 'categories[*].labels' field detected${title ? ` on category "${title}"` : ""}. Please migrate. This field will be removed in a future release. To migrate, move the labels into the category's 'when' condition.`));
		let parsedWhenConditions = (_when === void 0 ? deprecatedLabels.length > 0 ? [{}] : [] : Array.isArray(_when) ? _when.length > 0 || deprecatedLabels.length === 0 ? _when : [{}] : [_when]).map((condition) => {
			let { path, label, "exclude-label": excludeLabel, conventional, "change-type": changeType, "change-types": rawChangeTypes, ..._cond } = condition, normalizedConventional = normalizeConventional(conventional, logger), changeTypes = [...new Set(mergeSingularAndPlural(rawChangeTypes, changeType))];
			return {
				..._cond,
				"labels-mode": condition["labels-mode"] ?? changeConditionSchemaDefaults["labels-mode"],
				"exclude-labels-mode": condition["exclude-labels-mode"] ?? changeConditionSchemaDefaults["exclude-labels-mode"],
				"paths-mode": condition["paths-mode"] ?? changeConditionSchemaDefaults["paths-mode"],
				paths: mergeSingularAndPlural(condition.paths, path),
				labels: [...deprecatedLabels, ...mergeSingularAndPlural(condition.labels, label)],
				"exclude-labels": mergeSingularAndPlural(condition["exclude-labels"], excludeLabel),
				...changeTypes.length > 0 ? { "change-types": changeTypes } : {},
				...normalizedConventional ? { conventional: normalizedConventional } : {}
			};
		}).filter((condition) => condition.paths.length > 0 || condition.labels.length > 0 || condition["exclude-labels"].length > 0 || !!condition.conventional || (condition["change-types"]?.length ?? 0) > 0), categoryType = _cat.type ?? categorySchemaDefaults.type;
		switch (categoryType) {
			case "changelog": return {
				type: "changelog",
				when: parsedWhenConditions,
				"collapse-after": collapseAfter,
				"semver-increment": semverIncrement,
				exclusive,
				title
			};
			case "version-resolver": return title && logger.warning(`Title "${title}" ignored for category of type "${categoryType}"`), collapseAfter !== -1 && logger.warning(`"collapse-after" "${collapseAfter}" ignored for category of type "${categoryType}"`), {
				type: "version-resolver",
				when: parsedWhenConditions,
				"semver-increment": semverIncrement,
				exclusive
			};
			case "pre-exclude":
			case "pre-include":
				if (title && logger.warning(`Title "${title}" ignored for category of type "${categoryType}"`), collapseAfter !== -1 && logger.warning(`"collapse-after" "${collapseAfter}" ignored for category of type "${categoryType}"`), exclusive) throw Error(`"exclusive" can only be set on categories of type "changelog" or "version-resolver"; it cannot be used on category of type "${categoryType}".`);
				return semverIncrement !== "patch" && logger.warning(`"semver-increment" "${semverIncrement}" ignored for category of type "${categoryType}"`), {
					type: categoryType,
					when: parsedWhenConditions
				};
			default: throw Error(`Unsupported category type: ${String(categoryType)}`);
		}
	});
	for (let { type, labelsKey, pathsKey } of [{
		type: "pre-exclude",
		labelsKey: "exclude-labels",
		pathsKey: "exclude-paths"
	}, {
		type: "pre-include",
		labelsKey: "include-labels",
		pathsKey: "include-paths"
	}]) {
		let labels = deprecatedConfig[labelsKey] ?? [], paths = deprecatedConfig[pathsKey] ?? [];
		if (labels.length !== 0 || paths.length !== 0) {
			if (logger.warning(withMigrationDocumentationLink(`Use of deprecated '${labelsKey}' or '${pathsKey}' field detected. Please migrate. This field will be removed in a future release. To migrate, add the corresponding labels or paths to a 'type: "${type}"' category.`)), parsedCategories.some((cat) => cat.type === type)) throw Error(`A '${type}' category already exists. Cannot migrate deprecated ${labelsKey} or ${pathsKey} fields. Please either remove the deprecated fields or remove the existing '${type}' category to resolve this conflict.`);
			parsedCategories.push({
				type,
				when: [{
					labels,
					"labels-mode": "any",
					"exclude-labels": [],
					"exclude-labels-mode": "any",
					paths,
					"paths-mode": "any"
				}]
			});
		}
	}
	let versionResolverDefault = deprecatedConfig["version-resolver"]?.default ?? versionResolverDefaults.default;
	if (versionResolverDefault !== versionResolverDefaults.default) {
		if (logger.warning(withMigrationDocumentationLink(`Use of deprecated 'version-resolver.default' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: "${versionResolverDefault}"' to 'type: changelog' category with no 'when' condition (uncategorized changes), or move the default resolver to a new category with type 'version-resolver' and 'semver-increment' set to "${versionResolverDefault}" - also without 'when' conditions.`)), parsedCategories.findIndex((cat) => cat.type === "version-resolver" && cat.when.length === 0) !== -1) throw Error("A 'version-resolver' category with no 'when' condition already exists. Cannot migrate deprecated 'version-resolver.default' field. Please either remove the deprecated field or remove the existing 'version-resolver' category to resolve this conflict.");
		parsedCategories.push({
			type: "version-resolver",
			"semver-increment": versionResolverDefault,
			when: [],
			exclusive: !1
		});
	}
	for (let increment of [
		"major",
		"minor",
		"patch"
	]) {
		let labels = deprecatedConfig["version-resolver"]?.[increment]?.labels ?? [];
		labels.length !== 0 && (logger.warning(withMigrationDocumentationLink(`Use of deprecated 'version-resolver.${increment}.labels' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: "${increment}"' to a pre-existing 'type: changelog' category, or move the labels from 'version-resolver.${increment}.labels' to a new category with type 'version-resolver' and 'semver-increment' set to '${increment}'.`)), parsedCategories.push({
			type: "version-resolver",
			"semver-increment": increment,
			when: [{
				labels,
				"labels-mode": "any",
				"exclude-labels": [],
				"exclude-labels-mode": "any",
				paths: [],
				"paths-mode": "any"
			}],
			exclusive: !1
		}));
	}
	for (let category of parsedCategories) for (let condition of category.when) {
		for (let label of condition.labels) createLabelMatcher(label);
		for (let label of condition["exclude-labels"]) createLabelMatcher(label);
	}
	return parsedCategories;
}
// packages/core/src/config/parse-group-changes.ts
var templatableName = /^[A-Za-z_]+$/, isGroupName = (name) => /^group(_|$)/i.test(name), parseGroupChanges = (params) => {
	let { groupChanges, logger } = params;
	return groupChanges.flatMap((groupChange) => {
		let pattern;
		try {
			pattern = stringToStatelessRegex(groupChange.pattern);
		} catch {
			return logger.warning(`Bad group-changes pattern: '${groupChange.pattern}'`), [];
		}
		let names = captureNamesOf(pattern), groupNames = names.filter(isGroupName);
		if (groupNames.length === 0) return logger.warning(`The group-changes pattern '${groupChange.pattern}' must be a regular expression literal, such as '/\u2026/', with a 'group' capture group.`), [];
		let templatable = names.filter((name) => templatableName.test(name) ? !0 : (logger.warning(`The group-changes capture group '${name}' is not available in 'title-template'. Use letters and underscores only.`), !1));
		return [{
			...groupChange,
			pattern,
			groupNames,
			captureNames: templatable.filter((name) => !isGroupName(name))
		}];
	});
}, captureNamesOf = (pattern) => {
	try {
		let probe = RegExp(`|${pattern.source}`, pattern.flags);
		return Object.keys(probe.exec("")?.groups ?? {});
	} catch {
		return [];
	}
}, mergeInputAndConfig = (params) => {
	let { config: originalConfig, input, defaultCommitish, logger } = params, { "exclude-labels": excludeLabels, "include-labels": includeLabels, "include-paths": includePaths, "exclude-paths": excludePaths, "version-resolver": versionResolver, ...config } = applyConfigDefaults(originalConfig), deprecatedCategoryConfig = {
		"exclude-labels": excludeLabels,
		"include-labels": includeLabels,
		"include-paths": includePaths,
		"exclude-paths": excludePaths,
		"version-resolver": versionResolver
	};
	applyOverrides(config, input, logger);
	let commitish = config.commitish || defaultCommitish || "", latest = config.latest ?? !0, prerelease = typeof config.prerelease == "boolean" && config.prerelease, replacers = config.replacers.map((replacer) => {
		if (replacer.section !== void 0) return replacer;
		try {
			return {
				...replacer,
				search: stringToRegex(replacer.search)
			};
		} catch {
			return logger.warning(`Bad replacer regex: '${replacer.search}'`), !1;
		}
	}).filter((replacer) => !!replacer), categories = parseCategories(config, deprecatedCategoryConfig, logger), groupChanges = parseGroupChanges({
		groupChanges: config["group-changes"],
		logger
	}), parsedConfig = {
		...config,
		commitish,
		latest,
		prerelease,
		replacers,
		categories,
		"group-changes": groupChanges
	};
	return validateParsedConfig(parsedConfig), parsedConfig;
}, applyOverrides = (config, input, logger) => {
	applyStringOverride(config, input, "commitish", logger), applyStringOverride(config, input, "header", logger), applyStringOverride(config, input, "footer", logger), applyStringOverride(config, input, "prerelease-identifier", logger), applyBooleanOverride(config, input, "prerelease", logger), applyBooleanOverride(config, input, "include-pre-releases", logger), applyLatestOverride(config, input, logger), applyDiscussionCategoryNameOverride(config, input, logger), applyStringOverride(config, input, "filter-by-range", logger), applyReleaseModeOverrides(config, input, logger);
}, applyLatestOverride = (config, input, logger) => {
	let inputValue = input.latest;
	if (inputValue === void 0) return;
	let configValue = config.latest;
	configValue !== void 0 && configValue !== inputValue && logger.info(`Input's latest "${inputValue}" overrides config's latest "${configValue}"`), config.latest = inputValue;
}, applyDiscussionCategoryNameOverride = (config, input, logger) => {
	let configValue = config["discussion-category-name"]?.trim() || void 0, inputValue = input["discussion-category-name"]?.trim() || void 0, resolved = inputValue ?? configValue;
	inputValue && configValue && configValue !== inputValue && logger.info(`Input's discussion-category-name "${inputValue}" overrides config's discussion-category-name "${configValue}"`), resolved ? config["discussion-category-name"] = resolved : delete config["discussion-category-name"];
}, applyReleaseModeOverrides = (config, input, logger) => {
	let hasInputPrerelease = typeof input.prerelease == "boolean", hasInputPrereleaseIdentifier = !!input["prerelease-identifier"];
	config["prerelease-identifier"] && !config.prerelease && (!hasInputPrerelease || hasInputPrereleaseIdentifier) && (logger.warning(`You specified a 'prerelease-identifier' (${config["prerelease-identifier"]}), but 'prerelease' is set to false. Switching to true.`), config.prerelease = !0), config.prerelease && (config.latest === !0 ? logger.warning("'prerelease' and 'latest' cannot be both true. Switch 'latest' to false - release will be a pre-release.") : config.latest === "legacy" && logger.warning("'latest' cannot be 'legacy' when 'prerelease' is true. Switch 'latest' to false - release will be a pre-release."), config.latest = !1);
}, applyBooleanOverride = (config, input, key, logger) => {
	let inputValue = input[key];
	if (typeof inputValue != "boolean") return;
	let configValue = config[key];
	typeof configValue == "boolean" && configValue !== inputValue && logger.info(`Input's ${key} "${inputValue}" overrides config's ${key} "${configValue}"`), config[key] = inputValue;
}, applyStringOverride = (config, input, key, logger) => {
	let inputValue = input[key];
	if (!inputValue) return;
	let configValue = config[key];
	configValue && configValue !== inputValue && logger.info(`Input's ${key} "${inputValue}" overrides config's ${key} "${configValue}"`), config[key] = inputValue;
}, validateParsedConfig = (parsedConfig) => {
	if (!parsedConfig.commitish) throw Error("'commitish' is required. Please set 'commitish' to a valid value. (defaults to the current ref, but it seems to be undefined in this context)");
	if (parsedConfig.categories.some((category) => category.type === "changelog" && !category.title)) throw Error("Every 'type: \"changelog\"' category must define a non-empty 'title'.");
	if (parsedConfig.categories.filter((category) => category.type === "changelog" && category.when.length === 0).length > 1) throw Error("Multiple 'type: \"changelog\"' categories detected with no 'when' condition. Only one such category is supported for uncategorized changes.");
	if (parsedConfig["filter-by-range"] && !normalizeRange(parsedConfig["filter-by-range"])) throw Error(`'filter-by-range' value "${parsedConfig["filter-by-range"]}" could not be parsed as a valid semver range.`);
	for (let key of [
		"change-template",
		"pr-template",
		"commit-template",
		"issue-template"
	]) {
		let template = parsedConfig[key];
		if (!template) continue;
		let legacyVariables = [...template.matchAll(/\$(?:CATEGORY|TITLE|NUMBERS|NUMBER|AUTHORS|AUTHOR|AUTHOR_URL|BODY|URL|BASE_REF_NAME|HEAD_REF_NAME)\b/g)].map(([variable]) => variable);
		if (legacyVariables.length > 0) throw Error(`'${key}' uses variables removed from change-entry templates: ${[...new Set(legacyVariables)].join(", ")}. Use the namespaced $CHANGE_* variables, plus $PR_* in 'pr-template', $COMMIT_* in 'commit-template', or $ISSUE_* in 'issue-template'.`);
	}
	let legacyNewContributorVariables = [...parsedConfig["new-contributor-template"].matchAll(/\$(?:NUMBER|URL)\b/g)].map(([variable]) => variable);
	if (legacyNewContributorVariables.length > 0) throw Error(`'new-contributor-template' uses removed variables: ${[...new Set(legacyNewContributorVariables)].join(", ")}. Use $CHANGE_REFERENCE or $CHANGE_URL instead.`);
}, ConfigLoadError = class extends Error {
	kind;
	targets;
	position;
	detail;
	configNotFound;
	constructor(message, kind, targets, position, detail, options) {
		super(message, options), this.kind = kind, this.targets = targets, this.position = position, this.detail = detail, this.name = "ConfigLoadError", this.configNotFound = options?.configNotFound;
	}
}, getYamlErrorPosition = (error) => {
	if (error instanceof YAMLException && error.mark) return {
		line: error.mark.line + 1,
		col: error.mark.column + 1
	};
}, DANGEROUS_CONFIG_KEYS = new Set([
	"__proto__",
	"constructor",
	"prototype"
]), rejectDangerousConfigKeys = (value, target, path = "$", visited = new WeakSet()) => {
	if (typeof value == "object" && value && !visited.has(value)) {
		visited.add(value);
		for (let key of Object.keys(value)) {
			let keyPath = `${path}.${key}`;
			if (DANGEROUS_CONFIG_KEYS.has(key)) {
				let detail = `Unsafe config key '${key}' at ${keyPath}.`;
				throw target ? new ConfigLoadError(`Unsafe config key '${key}' at ${keyPath} in ${describeTarget(target)}.`, "unsafe-key", [target], void 0, detail) : Error(detail);
			}
			rejectDangerousConfigKeys(value[key], target, keyPath, visited);
		}
	}
}, parseYaml = (contents) => load(contents, { maxAliases: 25 }), parseConfigDocument = (contents, target) => {
	let extension = target.path.split(".").pop()?.toLowerCase(), rawConfig;
	try {
		rawConfig = extension === "json" ? JSON.parse(contents) : parseYaml(contents);
	} catch (error) {
		let detail = formatErrorMessage(error);
		throw new ConfigLoadError(`Could not parse config syntax in ${describeTarget(target)}.`, "syntax", [target], getYamlErrorPosition(error), detail, { cause: error });
	}
	rejectDangerousConfigKeys(rawConfig, target);
	let parsed = configFileSchema(rawConfig);
	if (parsed instanceof Issues) throw new ConfigLoadError(`Invalid config inheritance envelope in ${describeTarget(target)}:
${parsed.summary}`, "envelope", [target], void 0, parsed.summary, { cause: new ThrownIssues(parsed) });
	return parsed;
}, validateDrafterConfig = (rawConfig, targets = []) => {
	let location = targets.length > 0 ? ` rooted at ${describeTarget(targets[0])}` : "", parsed = configSchema(rawConfig);
	if (parsed instanceof Issues) throw new ConfigLoadError(`Invalid merged config${location}:
${parsed.summary}`, "schema", targets, void 0, parsed.summary, { cause: new ThrownIssues(parsed) });
	let labelPatternErrors = validateConfigLabelPatterns(parsed);
	if (labelPatternErrors.length > 0) {
		let summary = labelPatternErrors.join("\n");
		throw new ConfigLoadError(`Invalid merged config${location}:
${summary}`, "schema", targets, void 0, summary);
	}
	return applyConfigDefaults(parsed);
}, SUPPORTED_EXTENSIONS = [
	"json",
	"yml",
	"yaml"
], MAX_EXTENDS_DEPTH = 33, ensureSupportedExtension = (target) => {
	let extension = target.path.split(".").pop()?.toLowerCase();
	if (!extension || !SUPPORTED_EXTENSIONS.includes(extension)) throw Error(`Unsupported config extension for ${describeTarget(target)}. Supported extensions are .json, .yml, and .yaml.`);
}, normalizeLocalPathLexically = (target, parent, cwd) => {
	if (isAbsolute(target.path)) throw Error(`Local config path must be relative for ${describeTarget(target)}.`);
	let base = parent?.scheme === "file" ? dirname(parent.path) : "", resolvedCwd = resolve(cwd), candidate = resolve(cwd, base, target.path);
	if (!isPathWithinBase(resolvedCwd, candidate)) throw Error(`Local config path must remain within cwd for ${describeTarget(target)}.`);
	return {
		absolutePath: candidate,
		relativePath: relative(resolvedCwd, candidate).split(sep).join("/")
	};
}, getNumericStatus = (error) => {
	if (typeof error.status == "number") return error.status;
	if (typeof error.statusCode == "number") return error.statusCode;
	if (typeof error.response?.status == "number") return error.response.status;
}, isNotFoundError = (error) => {
	if (!error || typeof error != "object") return !1;
	let candidate = error, status = getNumericStatus(candidate);
	return status === void 0 ? candidate.code === "ENOENT" || candidate.code === "NOT_FOUND" : status === 404;
}, assertAllowedSchemeTransition = (target, parent) => {
	if (parent?.scheme === "github" && target.scheme === "file") throw Error(`The _extends chain cannot transition from github to file at ${describeTarget(target)}.`);
}, normalizeTargetPath = (target, parent, options) => {
	if (assertAllowedSchemeTransition(target, parent), target.scheme === "file") {
		if (options.localPathMode === "repository") {
			let relativePath = normalizeRepositoryPath(target, parent);
			return {
				absolutePath: options.cwd ? resolve(options.cwd, relativePath) : relativePath,
				relativePath
			};
		}
		return normalizeLocalPathLexically(target, parent, options.cwd);
	}
	return { relativePath: normalizeRepositoryPath(target, parent) };
}, loadSingleConfigFile = async (target, options, parent) => {
	let normalizedPath = normalizeTargetPath(target, parent, options);
	if (target.scheme === "file") {
		let fetchedTarget = {
			...target,
			path: normalizedPath.relativePath
		}, contents;
		if (ensureSupportedExtension(fetchedTarget), !options.readLocalFile) throw Error(`No local file reader was provided for ${describeTarget(fetchedTarget)}.`);
		try {
			let localFile = await options.readLocalFile(normalizedPath.absolutePath ?? normalizedPath.relativePath, options.cwd);
			fetchedTarget.path = relative(localFile.canonicalCwd, localFile.canonicalPath).split(sep).join("/"), contents = localFile.contents;
		} catch (error) {
			if (error instanceof LocalConfigFileBoundaryError) throw Error(`Local config path must remain within cwd for ${describeTarget(fetchedTarget)}.`);
			let detail = formatErrorMessage(error);
			throw new ConfigLoadError(`Could not read local config ${describeTarget(fetchedTarget)}.`, "read-local", [fetchedTarget], void 0, detail, { cause: error });
		}
		return {
			config: parseConfigDocument(contents, fetchedTarget),
			target: fetchedTarget
		};
	}
	let fetchedTarget = {
		...target,
		path: normalizedPath.relativePath
	}, contents;
	ensureSupportedExtension(fetchedTarget);
	try {
		contents = await options.reader.getRepositoryConfig({
			repository: fetchedTarget.repository,
			path: fetchedTarget.path,
			ref: fetchedTarget.ref
		});
	} catch (error) {
		let detail = formatErrorMessage(error);
		throw new ConfigLoadError(`Could not read repository config ${describeTarget(fetchedTarget)}.`, "read-repo", [fetchedTarget], void 0, detail, {
			cause: error,
			configNotFound: isNotFoundError(error)
		});
	}
	return {
		config: parseConfigDocument(contents, fetchedTarget),
		target: fetchedTarget
	};
}, loadConfigFile = async (target, options, parent) => {
	let { alternatives = [], ...primary } = target, candidates = [primary, ...alternatives], lastNotFound;
	for (let candidate of candidates) try {
		return await loadSingleConfigFile(candidate, options, parent);
	} catch (error) {
		if (!(error instanceof ConfigLoadError && error.configNotFound)) throw error;
		lastNotFound = error;
	}
	throw lastNotFound;
}, recursionKey = (target) => [
	target.scheme,
	trimTrailingSlashes(target.repository.serverUrl),
	target.repository.owner,
	target.repository.name,
	target.ref ?? "",
	target.path
].join("\0"), localFileAlreadyLoaded = (files, candidate) => candidate.scheme === "github" && files.some(({ target }) => target.scheme === "file" && sameRepository(target.repository, candidate.repository) && target.path.replaceAll("\\", "/") === candidate.path.replaceAll("\\", "/"));
async function loadConfigChain(options) {
	let initialTarget = parseConfigTarget(options.target, {
		repository: options.repository,
		ref: options.ref
	}), canUseOrgFallback = initialTarget.scheme === "github" && !initialTarget.hasExplicitRepository && sameRepository(initialTarget.repository, options.repository) && options.repository.name !== ".github", initial;
	options.logger.debug(`Loading config ${describeTarget(initialTarget)}.`);
	try {
		initial = await loadConfigFile(initialTarget, options);
	} catch (error) {
		if (!canUseOrgFallback || !(error instanceof ConfigLoadError && error.configNotFound)) throw error;
		let fallbackTarget = {
			...initialTarget,
			repository: {
				...options.repository,
				name: ".github"
			},
			ref: void 0
		};
		options.logger.info(`Config not found in ${options.repository.owner}/${options.repository.name}; falling back to ${options.repository.owner}/.github.`), initial = await loadConfigFile(fallbackTarget, options);
	}
	let files = [initial], loadedTargets = new Set([recursionKey(initial.target)]), current = initial, depth = 0;
	for (; current.config._extends;) {
		if ((depth += 1) > MAX_EXTENDS_DEPTH) throw options.logger.error(`Maximum _extends depth (${MAX_EXTENDS_DEPTH}) exceeded at ${describeTarget(current.target)}.`), Error(`Maximum _extends depth (${MAX_EXTENDS_DEPTH}) exceeded at ${describeTarget(current.target)}.`);
		let declaration = current.config._extends, parsedParent = parseConfigTarget(declaration.from, current.target);
		parsedParent.path ||= posix.basename(current.target.path.replaceAll("\\", "/"));
		let normalizedParent = {
			...parsedParent,
			path: normalizeTargetPath(parsedParent, current.target, options).relativePath
		}, key = recursionKey(normalizedParent);
		if (loadedTargets.has(key) || localFileAlreadyLoaded(files, normalizedParent)) {
			options.logger.warning(`Recursion detected. Ignoring "_extends: ${safeTargetText(declaration.from)}" in ${describeTarget(current.target)}.`);
			break;
		}
		options.logger.debug(`Loading inherited config ${describeTarget(normalizedParent)}.`);
		let inherited = await loadConfigFile(parsedParent, options, current.target), inheritedKey = recursionKey(inherited.target);
		if (loadedTargets.has(inheritedKey) || localFileAlreadyLoaded(files, inherited.target)) {
			options.logger.warning(`Recursion detected. Ignoring "_extends: ${safeTargetText(declaration.from)}" in ${describeTarget(current.target)}.`);
			break;
		}
		files.push(inherited), loadedTargets.add(inheritedKey), current = inherited;
	}
	return {
		config: mergeConfigChain(files, options.logger),
		files
	};
}
// packages/core/src/ports.ts
var noopLogger = {
	debug() {},
	info() {},
	warning() {},
	error() {}
}, getReadableFileSize = async (file) => {
	if (!(await stat(file)).isFile()) throw Error(`Release asset "${file}" is not a regular file.`);
	let handle = await open(file, "r");
	try {
		let fileStat = await handle.stat();
		if (!fileStat.isFile()) throw Error(`Release asset "${file}" is not a regular file.`);
		return fileStat.size;
	} finally {
		await handle.close();
	}
}, sanitizeAssetFilename = (name, options) => {
	let normalized = name.normalize("NFD").replace(/\p{Mn}/gu, ""), firstDot = normalized.indexOf("."), needsDefaultPrefix = firstDot !== -1 && !options.allowedCharPattern.test(normalized.slice(0, firstDot)), value = normalized.replace(options.disallowedRunsPattern, ".");
	return value = value.replace(/\.{2,}/g, "."), (value = value.replace(/^\.+|\.+$/g, "")) ? (value = needsDefaultPrefix ? `default.${value}` : value, options.maxLength !== void 0 && value.length > options.maxLength && (value = value.slice(0, options.maxLength).replace(/\.+$/g, "")), value || "default") : "default";
}, sanitizeReleaseAssetName = (name) => sanitizeAssetFilename(name, {
	allowedCharPattern: /[a-zA-Z0-9\-_+@]/,
	disallowedRunsPattern: /[^a-zA-Z0-9\-_+@]+/g
}), formatAssetCollisionError = (params) => {
	let { existingFile, existingName, existingSanitizedName, file, name, sanitizedName, normalizedKey } = params;
	return existingName === name ? `Release assets must have unique names: "${existingFile}" and "${file}" both upload as "${name}".` : existingSanitizedName === sanitizedName ? `Release assets must have unique names: "${existingFile}" ("${existingName}") and "${file}" ("${name}") both normalize to "${sanitizedName}".` : `Release assets must have unique names: "${existingFile}" ("${existingName}") and "${file}" ("${name}") collide case-insensitively as "${normalizedKey}".`;
}, registerUniqueAssetName = (seen, params) => {
	let sanitizedName = params.sanitizeName(params.name), normalizedKey = sanitizedName.toLowerCase(), existing = seen.get(normalizedKey);
	if (existing) {
		if (params.canonical !== void 0 && existing.canonical === params.canonical) return !1;
		throw Error(formatAssetCollisionError({
			existingFile: existing.file,
			existingName: existing.name,
			existingSanitizedName: existing.sanitizedName,
			file: params.file,
			name: params.name,
			sanitizedName,
			normalizedKey
		}));
	}
	return seen.set(normalizedKey, {
		name: params.name,
		sanitizedName,
		file: params.file,
		canonical: params.canonical
	}), !0;
}, assertUniqueUploadAssetNames = (entries, sanitizeName = sanitizeReleaseAssetName) => {
	let seen = new Map();
	for (let [name, file] of entries) registerUniqueAssetName(seen, {
		name,
		file,
		sanitizeName
	});
}, decodeBase64Content = (content) => Buffer.from(content.replace(/\s/gu, ""), "base64").toString("utf8"), getHeaderValue = (headers, headerName) => {
	if (!headers) return;
	let lower = headerName.toLowerCase();
	for (let [key, value] of Object.entries(headers)) if (key.toLowerCase() === lower && (typeof value == "string" || typeof value == "number")) return String(value);
}, getNextLinkUrl = (linkHeader) => linkHeader?.match(/<([^<>]+)>;\s*rel="next"/)?.[1], NUMERIC_RETRY_AFTER = /^-?\d+(?:\.\d+)?$/, HTTP_DATE_PATTERN = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+.+\d{2}:\d{2}:\d{2}\s+(?:GMT|\d{4})$/i, parseRetryAfterMs = (value, now = Date.now()) => {
	let trimmed = value?.trim();
	if (!trimmed) return;
	if (NUMERIC_RETRY_AFTER.test(trimmed)) {
		let ms = Math.round(Number(trimmed) * 1e3);
		return Number.isFinite(ms) && ms >= 0 ? ms : void 0;
	}
	if (!HTTP_DATE_PATTERN.test(trimmed)) return;
	let timestamp = Date.parse(/GMT$/i.test(trimmed) ? trimmed : `${trimmed} GMT`);
	if (Number.isFinite(timestamp)) return Math.max(0, timestamp - now);
}, parseRateLimitDelayMs = (headers, status, now = Date.now()) => {
	let retryAfterMs = parseRetryAfterMs(getHeaderValue(headers, "retry-after"), now);
	if (retryAfterMs !== void 0) return retryAfterMs;
	if (status !== 403 && status !== 429) return;
	let remaining = (getHeaderValue(headers, "x-ratelimit-remaining") ?? getHeaderValue(headers, "ratelimit-remaining"))?.trim(), reset = (getHeaderValue(headers, "x-ratelimit-reset") ?? getHeaderValue(headers, "ratelimit-reset"))?.trim();
	if (remaining === "0" && reset !== void 0 && /^\d+$/.test(reset)) {
		let resetMs = Number(reset) * 1e3;
		if (Number.isFinite(resetMs)) return Math.max(0, resetMs - now);
	}
}, normalizeRetries = (value, fallback) => typeof value != "number" || !Number.isFinite(value) ? fallback : Math.max(0, Math.floor(value)), normalizeDelayMs = (value, fallback) => typeof value != "number" || !Number.isFinite(value) || value < 0 ? fallback : value, computeRetryDelayMs = (params) => {
	let rawDelay = params.retryAfterMs ?? (params.attempt + 1) ** 2 * params.baseDelayMs;
	return Math.min(Math.max(0, rawDelay), params.maxDelayMs);
}, isAbortError = (error) => error instanceof Error && error.name === "AbortError", createAbortError = (signal) => {
	if (signal.reason != null) return signal.reason;
	let error = Error("Aborted");
	return error.name = "AbortError", error;
}, waitWithAbort = (delayMs, signal) => signal?.aborted ? Promise.reject(createAbortError(signal)) : delayMs <= 0 ? Promise.resolve() : new Promise((resolve, reject) => {
	let onAbort = () => {
		clearTimeout(timer), reject(signal ? createAbortError(signal) : Error("Aborted"));
	}, timer = setTimeout(() => {
		signal?.removeEventListener("abort", onAbort), resolve();
	}, delayMs);
	signal?.addEventListener("abort", onAbort, { once: !0 });
}), ForgeHttpError = class extends Error {
	status;
	headers;
	constructor(message, status, headers, options) {
		super(message, options), this.name = "ForgeHttpError", this.status = status, this.headers = headers;
	}
}, ForgeTransportError = class extends Error {
	timedOut;
	retryable;
	constructor(message, timedOut = !1, retryable = !timedOut) {
		super(message), this.name = "ForgeTransportError", this.timedOut = timedOut, this.retryable = retryable;
	}
}, mapConcurrent = async (inputs, concurrency, callback) => {
	if (!Number.isSafeInteger(concurrency) || concurrency <= 0) throw Error("Concurrency must be a positive safe integer");
	let outputs = [], next = 0, failed = !1, workers = Array.from({ length: Math.min(concurrency, inputs.length) }, async () => {
		for (; !failed && next < inputs.length;) {
			let index = next;
			next += 1;
			try {
				outputs[index] = await callback(inputs[index], index);
			} catch (error) {
				throw failed = !0, error;
			}
		}
	});
	return await Promise.all(workers), outputs;
}, extractLabelNames = (labels) => (labels ?? []).flatMap((label) => typeof label == "string" ? label ? [label] : [] : label?.name ? [label.name] : []), compareIssuesStably = (left, right) => {
	let leftMs = parseTimestampMs(left.closedAt), rightMs = parseTimestampMs(right.closedAt);
	return leftMs !== void 0 == (rightMs !== void 0) ? leftMs !== void 0 && rightMs !== void 0 && leftMs !== rightMs ? leftMs - rightMs : (left.repository ?? "").localeCompare(right.repository ?? "") || left.number - right.number : leftMs === void 0 ? 1 : -1;
}, createEmptyChangeSet = (options) => ({
	commits: [],
	pullRequests: [],
	...options.includeIssues ? { issues: options.issues ?? [] } : {},
	newContributorLogins: new Set(),
	...options.includeEmptyNewCommitContributors ? { newCommitContributors: [] } : {}
}), collectClosedIssuesInWindow = async (params) => {
	let { since, until, baseRef, logger, loadIssues, getClosedAt, normalize } = params;
	if (!since) return logger.warning(`Skipping closed issues because no baseline timestamp could be determined for ${baseRef}.`), [];
	let window = {
		since,
		until
	};
	if (isEmptyTimestampWindow(window)) return [];
	let rawIssues = await loadIssues(window), issuesByNumber = new Map();
	for (let rawIssue of rawIssues) {
		if (!isTimestampInWindow(getClosedAt(rawIssue), window)) continue;
		let issue = normalize(rawIssue);
		issue && (issuesByNumber.has(issue.number) || issuesByNumber.set(issue.number, issue));
	}
	return [...issuesByNumber.values()].sort(compareIssuesStably);
}, validatePullRequestMetadata = (params) => {
	if (params.verifyNumber && params.returnedNumber !== params.number) throw Error(`${params.label} returned a different ${params.numberFieldLabel ?? "number"}`);
	let title = params.title?.trim(), baseRefName = params.baseRefName?.trim();
	if (!title) throw Error(`${params.label} returned a blank title`);
	if (!baseRefName) throw Error(`${params.label} returned a blank ${params.baseFieldLabel}`);
	return {
		number: params.number,
		title,
		baseRefName,
		labels: extractLabelNames(params.labels)
	};
}, DEFAULT_UPLOAD_CONCURRENCY = 5, DEFAULT_UPLOAD_RETRIES = 3, DEFAULT_UPLOAD_RETRY_BASE_MS = 1e3, DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS = 6e4, NON_RETRYABLE_UPLOAD_STATUSES = new Set([
	400,
	401,
	403,
	404,
	410,
	422,
	451
]), isRetryableUploadStatus = (status, headers) => status === void 0 || status < 400 ? !1 : status === 403 ? parseRateLimitDelayMs(headers, status) !== void 0 : !NON_RETRYABLE_UPLOAD_STATUSES.has(status), waitForRetry = async (delayMs, signal) => {
	try {
		return await waitWithAbort(delayMs, signal), !signal.aborted;
	} catch {
		return !1;
	}
}, retryAssetOperation = async (params) => {
	let { description, maxRetries, retryBaseDelayMs, maxRetryDelayMs = DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS, signal, logger, getRetryInfo, operation, onRetry, transformFinalError } = params;
	for (let attempt = 0;; attempt += 1) try {
		await operation(attempt);
		return;
	} catch (error) {
		let isTransport = !isAbortError(error) && error instanceof ForgeTransportError && error.retryable, retryInfo = isAbortError(error) || isTransport ? void 0 : getRetryInfo(error);
		if (!(isTransport || retryInfo !== void 0 && isRetryableUploadStatus(retryInfo.status, retryInfo.headers)) || attempt >= maxRetries) throw transformFinalError ? transformFinalError(error) : error;
		if (signal.aborted) return;
		let rateLimitDelayMs = retryInfo ? parseRateLimitDelayMs(retryInfo.headers, retryInfo.status) : void 0;
		if (rateLimitDelayMs !== void 0 && rateLimitDelayMs > maxRetryDelayMs) throw logger.warning(`${description} rate-limited with retry delay ${rateLimitDelayMs}ms exceeding max retry delay ${maxRetryDelayMs}ms; not retrying.`), transformFinalError ? transformFinalError(error) : error;
		let delayMs = computeRetryDelayMs({
			attempt,
			retryAfterMs: rateLimitDelayMs,
			baseDelayMs: retryBaseDelayMs,
			maxDelayMs: maxRetryDelayMs
		}), reason = isTransport ? "transport error" : `status ${retryInfo?.status}`;
		if (logger.warning(`${description} failed (${reason}); retrying in ${delayMs}ms (attempt ${attempt + 1}/${maxRetries})...`), !await waitForRetry(delayMs, signal) || onRetry && (await onRetry(attempt), signal.aborted)) return;
	}
}, runConcurrentAssetUploads = async (params) => {
	let { items, concurrency = DEFAULT_UPLOAD_CONCURRENCY, signal, worker } = params;
	if (items.length === 0) return;
	if (signal?.aborted) throw createAbortError(signal);
	let workerCount = Math.min(Number.isFinite(concurrency) && concurrency >= 1 ? Math.floor(concurrency) : 1, items.length), nextIndex = 0, failed = !1, retryController = new AbortController(), onExternalAbort = () => {
		failed = !0, retryController.abort(signal?.reason);
	};
	signal?.addEventListener("abort", onExternalAbort, { once: !0 });
	let errors = Array.from({ length: items.length }), hasError = Array.from({ length: items.length }, () => !1), runWorker = async () => {
		for (; !failed && !retryController.signal.aborted;) {
			let index = nextIndex;
			if (index >= items.length) return;
			nextIndex += 1;
			try {
				await worker(items[index], index, {
					isFailed: () => failed || retryController.signal.aborted,
					signal: retryController.signal
				});
			} catch (error) {
				if (failed && retryController.signal.aborted && !signal?.aborted && (error === retryController.signal.reason || isAbortError(error))) return;
				failed = !0, retryController.abort(), errors[index] = error, hasError[index] = !0;
			}
		}
	};
	try {
		await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
	} finally {
		signal?.removeEventListener("abort", onExternalAbort);
	}
	let firstErrorIndex = hasError.indexOf(!0);
	if (firstErrorIndex !== -1) throw errors[firstErrorIndex];
	if (signal?.aborted) throw createAbortError(signal);
}, uploadSinglePhaseReleaseAssets = async (params) => {
	let { assets, isNewRelease = !1, concurrency = DEFAULT_UPLOAD_CONCURRENCY, signal, logger, sanitizeName = (name) => name, getMatchingKeys = (name) => new Set([name.toLowerCase()]), listAssets, deleteAssetIgnoring404, uploadAsset, getRetryInfo } = params, maxRetries = normalizeRetries(params.maxRetries, DEFAULT_UPLOAD_RETRIES), retryBaseDelayMs = normalizeDelayMs(params.retryBaseDelayMs, DEFAULT_UPLOAD_RETRY_BASE_MS), entries = [...assets];
	if (entries.length === 0) return;
	if (signal?.aborted) throw createAbortError(signal);
	assertUniqueUploadAssetNames(entries, sanitizeName);
	let existingAssetIds = new Map();
	if (!isNewRelease) {
		let existingAssets = await listAssets({ signal });
		for (let asset of existingAssets) {
			let key = asset.name.toLowerCase(), ids = existingAssetIds.get(key);
			ids ? ids.push(asset.id) : existingAssetIds.set(key, [asset.id]);
		}
	}
	let collectMatchingIds = (name) => {
		let matched = new Set();
		for (let key of getMatchingKeys(name)) for (let id of existingAssetIds.get(key) ?? []) matched.add(id);
		return [...matched];
	}, deleteAssetsByName = async (name, retrySignal) => {
		let targetNames = getMatchingKeys(name), currentAssets = await listAssets({ signal: retrySignal });
		for (let asset of currentAssets) {
			if (retrySignal.aborted) return;
			targetNames.has(asset.name.toLowerCase()) && await deleteAssetIgnoring404(asset.id, retrySignal);
		}
	};
	await runConcurrentAssetUploads({
		items: entries,
		concurrency,
		signal,
		worker: async ([name, file], _index, context) => {
			let size = await getReadableFileSize(file);
			if (context.isFailed()) return;
			let matchingIds = collectMatchingIds(name);
			if (matchingIds.length > 0) {
				logger.info(`Replacing release asset ${name}...`);
				for (let assetId of matchingIds) {
					if (context.isFailed()) return;
					await deleteAssetIgnoring404(assetId, context.signal);
				}
			}
			context.isFailed() || (logger.info(`Uploading ${file} as release asset ${name}...`), await retryAssetOperation({
				description: `Uploading release asset ${name}`,
				maxRetries,
				retryBaseDelayMs,
				signal: context.signal,
				logger,
				getRetryInfo,
				operation: async () => {
					let response = await uploadAsset({
						name,
						file,
						size,
						signal
					});
					if (response.status !== 201) throw Error(`Unexpected status ${response.status} while uploading release asset "${name}".`);
				},
				onRetry: async () => {
					size = await getReadableFileSize(file), context.signal.aborted || await deleteAssetsByName(name, context.signal);
				}
			}));
		}
	});
};
export { createPathMatcher as $, create1qlp00v14uo0jp as A, create1vh395w0jelxgl as B, ConfigLoadError as C, stripBranchRefPrefix as D, createNodeLocalConfigFileReader as E, intersectionovbqhc0t5nbksAllows as F, filterChangesByPreCategories as G, hole1rmk9hu1qbyv9h as H, intersection5et56k08qt8isAllows as I, highestSemverIncrement as J, getChangelogCategories as K, commonConfigDefinition as L, intersectionjwoce80uu70f1Allows as M, intersectionjwoce80uu70f1Node as N, stripTagRefPrefix as O, create1u4lwxh08sz9pd as P, semverIncrementPriority as Q, plainObject as R, validateDrafterConfig as S, mergeSingularAndPlural as T, evaluateCategories as U, unionmzsp1a11bklzeAllows as V, evaluateChanges as W, matchesCategoryCondition as X, isIncludedByPreCategories as Y, needsPullRequestChangedFiles as Z, decodeBase64Content as _, validatePullRequestMetadata as a, changeTitle as at, noopLogger as b, computeRetryDelayMs as c, commitAuthors as ct, normalizeRetries as d, pullRequestKey as dt, stringToRegex as et, parseRateLimitDelayMs as f, pullRequestsForChange as ft, getNextLinkUrl as g, getHeaderValue as h, parseTimestampMs as ht, extractLabelNames as i, changeReference as it, domainahiy0c0rn7cmrAllows as j, trimTrailingSlashes as k, isAbortError as l, comparePullRequestsByMergeOrder as lt, waitWithAbort as m, compareOptionalTimestamps as mt, collectClosedIssuesInWindow as n, changeDate as nt, mapConcurrent as o, changeUrl as ot, parseRetryAfterMs as p, splitCommitMessage as pt, getVersionResolverCategories as q, createEmptyChangeSet as r, changeForCategory as rt, ForgeHttpError as s, commitAuthorKey as st, uploadSinglePhaseReleaseAssets as t, formatErrorMessage as tt, normalizeDelayMs as u, issueKey as ut, registerUniqueAssetName as v, mergeInputAndConfig as w, loadConfigChain as x, sanitizeReleaseAssetName as y, held as z };
