import { Gt as stringToRegex, K as parseCategories, Kt as stringToStatelessRegex, Ut as createPathMatcher, Wt as createLabelMatcher, tt as applyConfigDefaults } from "./get-release-drafter-config.js";
// node_modules/conventional-commits-parser/dist/regex.js
var nomatchRegex = /(?!.*)/;
function joinOr(parts) {
	return parts.map((val) => typeof val == "string" ? val.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : val.source).filter(Boolean).join("|");
}
function getNotesRegex(noteKeywords, notesPattern) {
	if (!noteKeywords) return nomatchRegex;
	let noteKeywordsSelection = joinOr(noteKeywords);
	return notesPattern ? notesPattern(noteKeywordsSelection) : RegExp(`^(?:\\*\\s+)?(${noteKeywordsSelection}):\\s*(.*)`, "i");
}
function getReferencePartsRegex(issuePrefixes, issuePrefixesCaseSensitive) {
	if (!issuePrefixes) return nomatchRegex;
	let flags = issuePrefixesCaseSensitive ? "gy" : "giy", repositoryChar = "[\\w-\\.\\/]";
	return RegExp(`.*?(?<!${repositoryChar})(?:(${repositoryChar}+)(?!${repositoryChar}))?(${joinOr(issuePrefixes)})((?=[\\w-]*\\d)[\\w-]+)(?=\\s|$|[,;.)\\]])`, flags);
}
function getReferencesRegex(referenceActions, separator = "") {
	if (!referenceActions) return /()(.+)/gi;
	let joinedKeywords = joinOr(referenceActions), nextKeyword = `(?<!\\w)(?:${joinedKeywords})(?!\\w)`;
	return RegExp(`(?<!\\w)(${joinedKeywords})${separator}(?:\\s+(.*?))(?=${nextKeyword}|$)`, "gi");
}
function getParserRegexes(options = {}) {
	return {
		notes: getNotesRegex(options.noteKeywords, options.notesPattern),
		referenceParts: getReferencePartsRegex(options.issuePrefixes, options.issuePrefixesCaseSensitive),
		references: getReferencesRegex(options.referenceActions),
		footerReferences: getReferencesRegex(options.referenceActions, ":?"),
		footerToken: function(issuePrefixes) {
			let issuePrefixSeparator = issuePrefixes ? `|\\s+(?:${joinOr(issuePrefixes)})` : "";
			return RegExp(`^(?:BREAKING CHANGE|[\\w-]+)(?::\\s+${issuePrefixSeparator}).+`, "i");
		}(options.issuePrefixes),
		mentions: /@([\w-]+)/g,
		url: /\b(?:https?):\/\/(?:www\.)?([-a-zA-Z0-9@:%_+.~#?&//=])+\b/
	};
}
// node_modules/conventional-commits-parser/dist/utils.js
var SCISSOR = "------------------------ >8 ------------------------";
function trimNewLines(input) {
	let matches = input.match(/[^\r\n]/);
	if (typeof matches?.index != "number") return "";
	let firstIndex = matches.index, lastIndex = input.length - 1;
	for (; input[lastIndex] === "\r" || input[lastIndex] === "\n";) lastIndex--;
	return input.substring(firstIndex, lastIndex + 1);
}
function appendLine(src, line) {
	return src ? `${src}
${line || ""}` : line || "";
}
function getCommentFilter(char) {
	return char ? (line) => !line.startsWith(char) : () => !0;
}
function truncateToScissor(lines, commentChar) {
	let scissorIndex = lines.indexOf(`${commentChar} ${SCISSOR}`);
	return scissorIndex === -1 ? lines : lines.slice(0, scissorIndex);
}
function gpgFilter(line) {
	return !line.match(/^\s*gpg:/);
}
function assignMatchedCorrespondence(target, matches, correspondence) {
	let { groups } = matches;
	for (let i = 0, len = correspondence.length, key; i < len; i++) key = correspondence[i], target[key] = (groups ? groups[key] : matches[i + 1]) || null;
	return target;
}
// node_modules/conventional-commits-parser/dist/options.js
var defaultOptions = {
	noteKeywords: ["BREAKING CHANGE", "BREAKING-CHANGE"],
	issuePrefixes: ["#"],
	referenceActions: [
		"close",
		"closes",
		"closed",
		"fix",
		"fixes",
		"fixed",
		"resolve",
		"resolves",
		"resolved"
	],
	headerPattern: /^(\w*)(?:\(([\w$@.\-*/ ]*)\))?: (.*)$/,
	headerCorrespondence: [
		"type",
		"scope",
		"subject"
	],
	revertPattern: /^Revert\s"([\s\S]*)"\s*This reverts commit (\w*)\.?/,
	revertCorrespondence: ["header", "hash"],
	fieldPattern: /^-(?=.*\w)(.*?)-$/
};
// node_modules/conventional-commits-parser/dist/CommitParser.js
function createCommitObject(initialData = {}) {
	return {
		merge: null,
		revert: null,
		header: null,
		body: null,
		footer: null,
		notes: [],
		mentions: [],
		references: [],
		...initialData
	};
}
var CommitParser = class {
	options;
	regexes;
	lines = [];
	lineIndex = 0;
	commit = createCommitObject();
	constructor(options = {}) {
		this.options = {
			...defaultOptions,
			...options
		}, this.regexes = getParserRegexes(this.options);
	}
	currentLine() {
		return this.lines[this.lineIndex];
	}
	nextLine() {
		return this.lines[this.lineIndex++];
	}
	isLineAvailable() {
		return this.lineIndex < this.lines.length;
	}
	parseReference(input, action) {
		let { regexes } = this;
		if (regexes.url.test(input)) return null;
		let matches = regexes.referenceParts.exec(input);
		if (!matches) return null;
		let [raw, repository = null, prefix, issue] = matches, owner = null;
		if (repository) {
			let slashIndex = repository.indexOf("/");
			slashIndex !== -1 && (owner = repository.slice(0, slashIndex), repository = repository.slice(slashIndex + 1));
		}
		return {
			raw,
			action,
			owner,
			repository,
			prefix,
			issue
		};
	}
	parseReferences(input, isFooterToken = !1) {
		let { regexes } = this, regex = isFooterToken ? regexes.footerReferences : regexes.references, sentences = [], lastIndex = 0, matches;
		for (; matches = regex.exec(input);) sentences.push([null, input.slice(lastIndex, matches.index)], [matches[1] || null, matches[2] || ""]), lastIndex = regex.lastIndex;
		sentences.push([null, input.slice(lastIndex)]);
		let references = [], reference;
		for (let [action, sentence] of sentences) for (; reference = this.parseReference(sentence, action);) references.push(reference);
		return references;
	}
	skipEmptyLines() {
		let line = this.currentLine();
		for (; line !== void 0 && !line.trim();) this.nextLine(), line = this.currentLine();
	}
	parseMerge() {
		let { commit, options } = this, correspondence = options.mergeCorrespondence || [], merge = this.currentLine(), matches = merge && options.mergePattern ? merge.match(options.mergePattern) : null;
		return matches ? (this.nextLine(), commit.merge = matches[0] || null, assignMatchedCorrespondence(commit, matches, correspondence), !0) : !1;
	}
	parseHeader(isMergeCommit) {
		isMergeCommit && this.skipEmptyLines();
		let { commit, options } = this, correspondence = options.headerCorrespondence || [], header = commit.header ?? this.nextLine(), matches = null;
		header && (options.breakingHeaderPattern && (matches = header.match(options.breakingHeaderPattern)), !matches && options.headerPattern && (matches = header.match(options.headerPattern))), header && (commit.header = header), matches && assignMatchedCorrespondence(commit, matches, correspondence);
	}
	parseMeta() {
		let { options, commit } = this;
		if (!options.fieldPattern || !this.isLineAvailable()) return !1;
		let matches, field = null, parsed = !1;
		for (; this.isLineAvailable();) if (matches = this.currentLine().match(options.fieldPattern)) field = matches[1] || null, this.nextLine();
		else if (field) parsed = !0, commit[field] = appendLine(commit[field], this.currentLine()), this.nextLine();
		else break;
		return parsed;
	}
	parseNotes() {
		let { regexes, commit } = this;
		if (!this.isLineAvailable()) return !1;
		let matches = this.currentLine().match(regexes.notes), isFooterToken;
		if (matches) {
			let note = {
				title: matches[1],
				text: matches[2]
			};
			for (commit.notes.push(note), commit.footer = appendLine(commit.footer, this.currentLine()), this.nextLine(); this.isLineAvailable();) {
				if (this.parseMeta() || !this.isLineAvailable() || this.parseNotes()) return !0;
				if (isFooterToken = regexes.footerToken.test(this.currentLine()), commit.references.push(...this.parseReferences(this.currentLine(), isFooterToken)), isFooterToken || (note.text = appendLine(note.text, this.currentLine())), commit.footer = appendLine(commit.footer, this.currentLine()), this.nextLine(), isFooterToken) break;
			}
			return !0;
		}
		return !1;
	}
	parseBodyAndFooter(isBody) {
		let { commit, regexes } = this;
		if (!this.isLineAvailable()) return isBody;
		let isFooterToken = regexes.footerToken.test(this.currentLine()), isStillBody = !isFooterToken && isBody;
		return commit.references.push(...this.parseReferences(this.currentLine(), isFooterToken)), isStillBody ? commit.body = appendLine(commit.body, this.currentLine()) : commit.footer = appendLine(commit.footer, this.currentLine()), this.nextLine(), isStillBody;
	}
	parseBreakingHeader() {
		let { commit, options } = this;
		if (!options.breakingHeaderPattern || commit.notes.length || !commit.header) return;
		let matches = commit.header.match(options.breakingHeaderPattern);
		matches && commit.notes.push({
			title: "BREAKING CHANGE",
			text: matches[3]
		});
	}
	parseMentions(input) {
		let { commit, regexes } = this, matches;
		for (; matches = regexes.mentions.exec(input);) commit.mentions.push(matches[1]);
	}
	parseRevert(input) {
		let { commit, options } = this, correspondence = options.revertCorrespondence || [], matches = options.revertPattern ? input.match(options.revertPattern) : null;
		matches && (commit.revert = assignMatchedCorrespondence({}, matches, correspondence));
	}
	cleanupCommit() {
		let { commit } = this;
		commit.body &&= trimNewLines(commit.body), commit.footer &&= trimNewLines(commit.footer), commit.notes.forEach((note) => {
			note.text = trimNewLines(note.text);
		});
		let referencesSet = new Set();
		commit.references = commit.references.filter(({ action, owner, repository, prefix, issue }) => {
			let uid = `${action || ""} ${owner || ""}/${repository || ""}${prefix}${issue}`.toLowerCase(), ok = !referencesSet.has(uid);
			return ok && referencesSet.add(uid), ok;
		});
	}
	parse(input) {
		if (!input.trim()) throw TypeError("Expected a raw commit");
		let { commentChar } = this.options, commentFilter = getCommentFilter(commentChar), rawLines = trimNewLines(input).split(/\r?\n/), lines = commentChar ? truncateToScissor(rawLines, commentChar).filter((line) => commentFilter(line) && gpgFilter(line)) : rawLines.filter((line) => gpgFilter(line)), commit = createCommitObject();
		this.lines = lines, this.lineIndex = 0, this.commit = commit;
		let isMergeCommit = this.parseMerge();
		this.parseHeader(isMergeCommit), commit.header && (commit.references = this.parseReferences(commit.header));
		let isBody = !0;
		for (; this.isLineAvailable();) this.parseMeta(), this.parseNotes() ? isBody = !1 : this.parseBodyAndFooter(isBody) || (isBody = !1);
		return this.parseBreakingHeader(), this.parseMentions(input), this.parseRevert(input), this.cleanupCommit(), commit;
	}
}, subMillisecondRemainder = (timestamp) => {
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
}, conventionalParser = new CommitParser({
	headerPattern: /^(\w*)(?:\((.*)\))?!?: (.*)$/,
	breakingHeaderPattern: /^(\w*)(?:\((.*)\))?!: (.*)$/
}), semverIncrementPriority = {
	patch: 1,
	minor: 2,
	major: 3
}, highestSemverIncrement = (increments) => increments.reduce((current, increment) => !current || semverIncrementPriority[increment] > semverIncrementPriority[current] ? increment : current, void 0), unique = (values) => [...new Set(values)], getPullRequestLabels = (pullRequest) => (pullRequest.labels ?? []).filter((label) => label.length > 0), pathMatcherCache = new WeakMap(), labelMatcherCache = new WeakMap(), excludeLabelMatcherCache = new WeakMap(), getCachedMatchers = (cache, condition, patterns, compile) => {
	let cached = cache.get(condition);
	if (cached && cached.patterns.length === patterns.length && cached.patterns.every((pattern, index) => pattern === patterns[index])) return cached.matchers;
	let snapshot = [...patterns], matchers = unique(snapshot).map(compile);
	return cache.set(condition, {
		patterns: snapshot,
		matchers
	}), matchers;
}, compilePathMatcher = (path) => createPathMatcher([path]), getPathMatchers = (condition) => getCachedMatchers(pathMatcherCache, condition, condition.paths, compilePathMatcher), getLabelMatchers = (condition) => getCachedMatchers(labelMatcherCache, condition, condition.labels, createLabelMatcher), getExcludeLabelMatchers = (condition) => getCachedMatchers(excludeLabelMatcherCache, condition, condition["exclude-labels"] ?? [], createLabelMatcher), matchesMode = (values, matchers, mode) => {
	switch (mode) {
		case "all": return matchers.every((matcher) => values.some(matcher));
		case "only": return values.every((value) => matchers.some((matcher) => matcher(value)));
		case "exactly": return matchers.every((matcher) => values.some(matcher)) && values.every((value) => matchers.some((matcher) => matcher(value)));
		default: return values.some((value) => matchers.some((matcher) => matcher(value)));
	}
}, matchesPullRequestLabels = (condition, actualLabels) => condition.labels.length === 0 || actualLabels.length !== 0 && matchesMode(actualLabels, getLabelMatchers(condition), condition["labels-mode"]), matchesExcludedLabels = (condition, actualLabels) => (condition["exclude-labels"] ?? []).length === 0 || actualLabels.length === 0 || !matchesMode(actualLabels, getExcludeLabelMatchers(condition), condition["exclude-labels-mode"] ?? "any"), matchesPullRequestPaths = (condition, pullRequest) => {
	if (condition.paths.length === 0) return !0;
	let changedFiles = unique(pullRequest.changedFiles ?? []);
	return changedFiles.length !== 0 && matchesMode(changedFiles, getPathMatchers(condition), condition["paths-mode"]);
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
}, matchesCategoryCondition = (condition, pullRequest) => {
	let actualLabels = unique(getPullRequestLabels(pullRequest));
	return matchesChangeType(condition, pullRequest) && matchesPullRequestLabels(condition, actualLabels) && matchesExcludedLabels(condition, actualLabels) && matchesPullRequestPaths(condition, pullRequest) && matchesConventionalTitle(condition, pullRequest);
}, matchCategoryConditions = (category, pullRequest) => {
	if (category.when.length === 0) return {
		matched: !0,
		matchedConditions: []
	};
	let matchedConditions = category.when.filter((condition) => matchesCategoryCondition(condition, pullRequest));
	return {
		matched: matchedConditions.length > 0,
		matchedConditions
	};
}, selectCategories = (categories, pullRequest) => {
	let matched = [], matchedConditions = [], fallback;
	for (let category of categories) {
		if (category.when.length === 0) {
			fallback ??= category;
			continue;
		}
		let result = matchCategoryConditions(category, pullRequest);
		if (result.matched && (matched.push(category), matchedConditions.push(...result.matchedConditions), category.exclusive)) break;
	}
	return {
		categories: matched.length > 0 ? matched : fallback ? [fallback] : [],
		matchedConditions,
		usedFallback: matched.length === 0 && fallback !== void 0
	};
}, partitionCategories = (categories) => {
	let preIncludes = [], preExcludes = [], changelogCategories = [], versionResolverCategories = [];
	for (let category of categories) category.type === "pre-include" ? preIncludes.push(category) : category.type === "pre-exclude" ? preExcludes.push(category) : category.type === "changelog" ? changelogCategories.push(category) : category.type === "version-resolver" && versionResolverCategories.push(category);
	return {
		preIncludes,
		preExcludes,
		changelogCategories,
		versionResolverCategories
	};
}, evaluatePreCategories = (pullRequest, preIncludes, preExcludes) => {
	let matchedConditions = [], matchedPreIncludeCount = 0;
	for (let category of preIncludes) {
		let result = matchCategoryConditions(category, pullRequest);
		result.matched && (matchedPreIncludeCount += 1, matchedConditions.push(...result.matchedConditions));
	}
	let includedByPrecondition = preIncludes.length === 0 || matchedPreIncludeCount > 0, excluded = !1;
	if (includedByPrecondition) for (let category of preExcludes) {
		let result = matchCategoryConditions(category, pullRequest);
		result.matched && (excluded = !0, matchedConditions.push(...result.matchedConditions));
	}
	return {
		included: includedByPrecondition && !excluded,
		excluded,
		matchedConditions
	};
}, evaluatePartitionedCategories = (pullRequest, partitioned) => {
	let { preIncludes, preExcludes, changelogCategories, versionResolverCategories } = partitioned, { included, excluded, matchedConditions } = evaluatePreCategories(pullRequest, preIncludes, preExcludes), changelog = included ? selectCategories(changelogCategories, pullRequest) : {
		categories: [],
		matchedConditions: [],
		usedFallback: !1
	}, version = included ? selectCategories(versionResolverCategories, pullRequest) : {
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
			let matchers = getLabelMatchers(condition);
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
	let { preIncludes, preExcludes } = partitionCategories(categories);
	return evaluatePreCategories(pullRequest, preIncludes, preExcludes).included;
}, filterChangesByPreCategories = (changes, categories) => changes.filter((change) => isIncludedByPreCategories(changeForCategory(change), categories)), needsPullRequestChangedFiles = (categories) => categories.some((category) => category.when.some((condition) => condition.paths.length > 0)), getChangelogCategories = (categories) => categories.filter((category) => category.type === "changelog"), getVersionResolverCategories = (categories) => categories.filter((category) => category.type === "version-resolver"), LETTER_DASH_NUMBER = "[a-zA-Z0-9-]", NUMERIC_IDENTIFIER = String.raw`0|[1-9]\d*`, NUMERIC_IDENTIFIER_LOOSE = String.raw`\d+`, NON_NUMERIC_IDENTIFIER = String.raw`\d*[a-zA-Z-]${LETTER_DASH_NUMBER}*`, MAIN_VERSION = String.raw`(${NUMERIC_IDENTIFIER})\.(${NUMERIC_IDENTIFIER})\.(${NUMERIC_IDENTIFIER})`, MAIN_VERSION_LOOSE = String.raw`(${NUMERIC_IDENTIFIER_LOOSE})\.(${NUMERIC_IDENTIFIER_LOOSE})\.(${NUMERIC_IDENTIFIER_LOOSE})`, PRERELEASE_IDENTIFIER = `(?:${NON_NUMERIC_IDENTIFIER}|${NUMERIC_IDENTIFIER})`, PRERELEASE_IDENTIFIER_LOOSE = `(?:${NON_NUMERIC_IDENTIFIER}|${NUMERIC_IDENTIFIER_LOOSE})`, PRERELEASE = String.raw`(?:-(${PRERELEASE_IDENTIFIER}(?:\.${PRERELEASE_IDENTIFIER})*))`, PRERELEASE_LOOSE = String.raw`(?:-?(${PRERELEASE_IDENTIFIER_LOOSE}(?:\.${PRERELEASE_IDENTIFIER_LOOSE})*))`, BUILD_IDENTIFIER = `${LETTER_DASH_NUMBER}+`, BUILD = String.raw`(?:\+(${BUILD_IDENTIFIER}(?:\.${BUILD_IDENTIFIER})*))`, FULL_PLAIN = `v?${MAIN_VERSION}${PRERELEASE}?${BUILD}?`, LOOSE_PLAIN = String.raw`[v=\s]*${MAIN_VERSION_LOOSE}${PRERELEASE_LOOSE}?${BUILD}?`, GREATER_LESS_THAN = "((?:<|>)?=?)", XRANGE_IDENTIFIER = String.raw`${NUMERIC_IDENTIFIER}|x|X|\*`, XRANGE_IDENTIFIER_LOOSE = String.raw`${NUMERIC_IDENTIFIER_LOOSE}|x|X|\*`, XRANGE_PLAIN = String.raw`[v=\s]*(${XRANGE_IDENTIFIER})(?:\.(${XRANGE_IDENTIFIER})(?:\.(${XRANGE_IDENTIFIER})(?:${PRERELEASE})?${BUILD}?)?)?`, XRANGE_PLAIN_LOOSE = String.raw`[v=\s]*(${XRANGE_IDENTIFIER_LOOSE})(?:\.(${XRANGE_IDENTIFIER_LOOSE})(?:\.(${XRANGE_IDENTIFIER_LOOSE})(?:${PRERELEASE_LOOSE})?${BUILD}?)?)?`, LONE_TILDE = "(?:~>?)", LONE_CARET = String.raw`(?:\^)`, COERCE_PLAIN = String.raw`(^|[^\d])(\d{1,${16}})(?:\.(\d{1,${16}}))?(?:\.(\d{1,${16}}))?`, COERCE = String.raw`${COERCE_PLAIN}(?:$|[^\d])`, COERCE_FULL = String.raw`${COERCE_PLAIN}(?:${PRERELEASE})?(?:${BUILD})?(?:$|[^\d])`;
function makeSafeRegexSource(source) {
	let replacements = [
		[String.raw`\s`, 1],
		[String.raw`\d`, 256],
		[LETTER_DASH_NUMBER, 250]
	];
	for (let [token, maximum] of replacements) source = source.split(`${token}*`).join(`${token}{0,${maximum}}`).split(`${token}+`).join(`${token}{1,${maximum}}`);
	return source;
}
function safeRegex(source, flags) {
	return new RegExp(makeSafeRegexSource(source), flags);
}
var FULL = safeRegex(`^${FULL_PLAIN}$`), LOOSE = safeRegex(`^${LOOSE_PLAIN}$`), NUMERIC$1 = /^\d+$/;
function formatComparableVersion(version) {
	let base = `${version.major}.${version.minor}.${version.patch}`;
	return version.prerelease?.length ? `${base}-${version.prerelease.join(".")}` : base;
}
function formatFullVersion(version) {
	let comparable = formatComparableVersion(version);
	return version.build?.length ? `${comparable}+${version.build.join(".")}` : comparable;
}
function parse(version, options = {}) {
	if (typeof version != "string") return version;
	if (version.length > 256) throw TypeError("Version exceeds the maximum length of 256 characters");
	let match = version.trim().match(options.loose ? LOOSE : FULL);
	if (!match) throw TypeError(`Invalid version syntax: ${version}`);
	let major = Number(match[1]), minor = Number(match[2]), patch = Number(match[3]);
	if (major > 2 ** 53 - 1 || major < 0) throw TypeError(`Invalid major version: ${match[1]}`);
	if (minor > 2 ** 53 - 1 || minor < 0) throw TypeError(`Invalid minor version: ${match[2]}`);
	if (patch > 2 ** 53 - 1 || patch < 0) throw TypeError(`Invalid patch version: ${match[3]}`);
	let prerelease = match[4] ? match[4].split(".").map((identifier) => {
		if (NUMERIC$1.test(identifier)) {
			let numeric = Number(identifier);
			if (numeric >= 0 && numeric < 2 ** 53 - 1) return numeric;
		}
		return identifier;
	}) : void 0;
	return {
		build: match[5]?.split("."),
		major,
		minor,
		patch,
		prerelease
	};
}
function tryParse(version, options = {}) {
	try {
		return parse(version, options);
	} catch {
		return null;
	}
}
var NUMERIC = /^\d+$/;
function compareIdentifiers(left, right) {
	if (typeof left == "number" && typeof right == "number") return left === right ? 0 : left < right ? -1 : 1;
	let leftNumeric = NUMERIC.test(String(left)), rightNumeric = NUMERIC.test(String(right)), normalizedLeft = leftNumeric ? Number(left) : left, normalizedRight = rightNumeric ? Number(right) : right;
	return normalizedLeft === normalizedRight ? 0 : leftNumeric && !rightNumeric ? -1 : rightNumeric && !leftNumeric ? 1 : normalizedLeft < normalizedRight ? -1 : 1;
}
function compareMainParsed(left, right) {
	return left.major === right.major ? left.minor === right.minor ? left.patch === right.patch ? 0 : left.patch < right.patch ? -1 : 1 : left.minor < right.minor ? -1 : 1 : left.major < right.major ? -1 : 1;
}
function comparePrereleaseParsed(left, right) {
	let leftPrerelease = left.prerelease, rightPrerelease = right.prerelease;
	if (leftPrerelease?.length && !rightPrerelease?.length) return -1;
	if (!leftPrerelease?.length && rightPrerelease?.length) return 1;
	if (!leftPrerelease?.length && !rightPrerelease?.length) return 0;
	for (let index = 0;; index++) {
		let leftIdentifier = leftPrerelease?.[index], rightIdentifier = rightPrerelease?.[index];
		if (leftIdentifier === void 0 && rightIdentifier === void 0) return 0;
		if (rightIdentifier === void 0) return 1;
		if (leftIdentifier === void 0) return -1;
		if (leftIdentifier !== rightIdentifier) return compareIdentifiers(leftIdentifier, rightIdentifier);
	}
}
// node_modules/verkit/dist/set-BGFWKKE8.js
var STRICT_COMPARATOR = safeRegex(String.raw`^${GREATER_LESS_THAN}\s*(${FULL_PLAIN})$|^$`), LOOSE_COMPARATOR$1 = safeRegex(String.raw`^${GREATER_LESS_THAN}\s*(${LOOSE_PLAIN})$|^$`);
function formatComparator(comparator) {
	return comparator.version ? `${comparator.operator}${formatComparableVersion(comparator.version)}` : "";
}
function parseComparator(comparator, options = {}) {
	if (typeof comparator != "string") return comparator;
	let normalized = comparator.trim().replaceAll(/\s+/g, " "), match = normalized.match(options.loose ? LOOSE_COMPARATOR$1 : STRICT_COMPARATOR);
	if (!match) throw TypeError(`Invalid comparator: ${normalized}`);
	let operator = match[1] === "=" ? "" : match[1] || "", version = match[2] ? parse(match[2], options) : null;
	return {
		operator,
		options,
		value: version ? `${operator}${formatComparableVersion(version)}` : "",
		version
	};
}
function testParsedComparator(comparator, version) {
	if (!comparator.version) return !0;
	let comparison = function(left, right) {
		return compareMainParsed(left, right) || comparePrereleaseParsed(left, right);
	}(version, comparator.version);
	switch (comparator.operator) {
		case "": return comparison === 0;
		case ">": return comparison > 0;
		case ">=": return comparison >= 0;
		case "<": return comparison < 0;
		case "<=": return comparison <= 0;
	}
}
var BUILD_STRIP = new RegExp(BUILD, "g"), BUILD_SAFE = safeRegex(BUILD), STRICT_HYPHEN = safeRegex(String.raw`^\s*(${XRANGE_PLAIN})\s+-\s+(${XRANGE_PLAIN})\s*$`), LOOSE_HYPHEN = safeRegex(String.raw`^\s*(${XRANGE_PLAIN_LOOSE})\s+-\s+(${XRANGE_PLAIN_LOOSE})\s*$`), COMPARATOR_TRIM = safeRegex(String.raw`(\s*)${GREATER_LESS_THAN}\s*(${LOOSE_PLAIN}|${XRANGE_PLAIN})`, "g"), TILDE_TRIM = safeRegex(String.raw`(\s*)${LONE_TILDE}\s+`, "g"), CARET_TRIM = safeRegex(String.raw`(\s*)${LONE_CARET}\s+`, "g"), STRICT_TILDE = safeRegex(`^${LONE_TILDE}${XRANGE_PLAIN}$`), LOOSE_TILDE = safeRegex(`^${LONE_TILDE}${XRANGE_PLAIN_LOOSE}$`), STRICT_CARET = safeRegex(`^${LONE_CARET}${XRANGE_PLAIN}$`), LOOSE_CARET = safeRegex(`^${LONE_CARET}${XRANGE_PLAIN_LOOSE}$`), STRICT_XRANGE = safeRegex(String.raw`^${GREATER_LESS_THAN}\s*${XRANGE_PLAIN}$`), LOOSE_XRANGE = safeRegex(String.raw`^${GREATER_LESS_THAN}\s*${XRANGE_PLAIN_LOOSE}$`), STAR = safeRegex(String.raw`(<|>)?=?\s*\*`), GTE_ZERO = /^\s*>=\s*0\.0\.0\s*$/, GTE_ZERO_PRERELEASE = /^\s*>=\s*0\.0\.0-0\s*$/, LOOSE_COMPARATOR = safeRegex(String.raw`^${GREATER_LESS_THAN}\s*(${LOOSE_PLAIN})$|^$`);
function isWildcard(value) {
	return !value || String(value).toLowerCase() === "x" || String(value) === "*";
}
function replaceTilde(comparator, options) {
	let expression = options.loose ? LOOSE_TILDE : STRICT_TILDE, lowerPrerelease = options.includePrerelease ? "-0" : "";
	return comparator.replace(expression, (_match, major, minor, patch, prerelease) => isWildcard(major) ? "" : isWildcard(minor) ? `>=${major}.0.0${lowerPrerelease} <${Number(major) + 1}.0.0-0` : isWildcard(patch) ? `>=${major}.${minor}.0${lowerPrerelease} <${major}.${Number(minor) + 1}.0-0` : prerelease ? `>=${major}.${minor}.${patch}-${prerelease} <${major}.${Number(minor) + 1}.0-0` : `>=${major}.${minor}.${patch} <${major}.${Number(minor) + 1}.0-0`);
}
function replaceCaret(comparator, options) {
	let expression = options.loose ? LOOSE_CARET : STRICT_CARET, lowerPrerelease = options.includePrerelease ? "-0" : "";
	return comparator.replace(expression, (_match, major, minor, patch, prerelease) => isWildcard(major) ? "" : isWildcard(minor) ? `>=${major}.0.0${lowerPrerelease} <${Number(major) + 1}.0.0-0` : isWildcard(patch) ? major === "0" ? `>=${major}.${minor}.0${lowerPrerelease} <${major}.${Number(minor) + 1}.0-0` : `>=${major}.${minor}.0${lowerPrerelease} <${Number(major) + 1}.0.0-0` : prerelease ? major === "0" ? minor === "0" ? `>=${major}.${minor}.${patch}-${prerelease} <${major}.${minor}.${Number(patch) + 1}-0` : `>=${major}.${minor}.${patch}-${prerelease} <${major}.${Number(minor) + 1}.0-0` : `>=${major}.${minor}.${patch}-${prerelease} <${Number(major) + 1}.0.0-0` : major === "0" ? minor === "0" ? `>=${major}.${minor}.${patch} <${major}.${minor}.${Number(patch) + 1}-0` : `>=${major}.${minor}.${patch} <${major}.${Number(minor) + 1}.0-0` : `>=${major}.${minor}.${patch} <${Number(major) + 1}.0.0-0`);
}
function replaceXRange(comparator, options) {
	let expression = options.loose ? LOOSE_XRANGE : STRICT_XRANGE;
	return comparator.trim().replace(expression, (match, rawOperator, rawMajor, rawMinor, rawPatch) => {
		let operator = rawOperator, major = rawMajor, minor = rawMinor, patch = rawPatch;
		if (function(major, minor, patch) {
			return isWildcard(major) && !isWildcard(minor) || isWildcard(minor) && !!patch && !isWildcard(patch);
		}(String(major), minor === void 0 ? void 0 : String(minor), patch === void 0 ? void 0 : String(patch))) return comparator;
		let wildcardMajor = isWildcard(major), wildcardMinor = wildcardMajor || isWildcard(minor), wildcardPatch = wildcardMinor || isWildcard(patch);
		if (operator === "=" && wildcardPatch && (operator = ""), wildcardMajor) return operator === ">" || operator === "<" ? "<0.0.0-0" : "*";
		let prerelease = options.includePrerelease ? "-0" : "";
		return operator && wildcardPatch ? (wildcardMinor && (minor = 0), patch = 0, operator === ">" ? (operator = ">=", wildcardMinor ? (major = Number(major) + 1, minor = 0) : minor = Number(minor) + 1) : operator === "<=" && (operator = "<", wildcardMinor ? major = Number(major) + 1 : minor = Number(minor) + 1), operator === "<" && (prerelease = "-0"), `${operator}${major}.${minor}.${patch}${prerelease}`) : wildcardMinor ? `>=${major}.0.0${prerelease} <${Number(major) + 1}.0.0-0` : wildcardPatch ? `>=${major}.${minor}.0${prerelease} <${major}.${Number(minor) + 1}.0-0` : match;
	});
}
function replaceHyphenRange(range, options) {
	let expression = options.loose ? LOOSE_HYPHEN : STRICT_HYPHEN;
	return range.replace(expression, (_match, rawFrom, fromMajor, fromMinor, fromPatch, fromPrerelease, _fromBuild, rawTo, toMajor, toMinor, toPatch, toPrerelease) => {
		let from = rawFrom, to = rawTo;
		return from = isWildcard(fromMajor) ? "" : isWildcard(fromMinor) ? `>=${fromMajor}.0.0${options.includePrerelease ? "-0" : ""}` : isWildcard(fromPatch) ? `>=${fromMajor}.${fromMinor}.0${options.includePrerelease ? "-0" : ""}` : fromPrerelease ? `>=${from}` : `>=${from}${options.includePrerelease ? "-0" : ""}`, to = isWildcard(toMajor) ? "" : isWildcard(toMinor) ? `<${Number(toMajor) + 1}.0.0-0` : isWildcard(toPatch) ? `<${toMajor}.${Number(toMinor) + 1}.0-0` : toPrerelease ? `<=${toMajor}.${toMinor}.${toPatch}-${toPrerelease}` : options.includePrerelease ? `<${toMajor}.${toMinor}.${Number(toPatch) + 1}-0` : `<=${to}`, `${from} ${to}`.trim();
	});
}
function expandComparator(comparator, options) {
	return function(comparator, options) {
		return comparator.split(/\s+/).map((part) => replaceXRange(part, options)).join(" ");
	}(function(comparator, options) {
		return comparator.trim().split(/\s+/).map((part) => replaceTilde(part, options)).join(" ");
	}(function(comparator, options) {
		return comparator.trim().split(/\s+/).map((part) => replaceCaret(part, options)).join(" ");
	}(comparator.replace(BUILD_SAFE, ""), options), options), options).trim().replace(STAR, "");
}
function parseSimpleRange(input, options) {
	let parts = replaceHyphenRange(input.replace(BUILD_STRIP, ""), options).replace(COMPARATOR_TRIM, "$1$2$3").replace(TILDE_TRIM, "$1~").replace(CARET_TRIM, "$1^").split(" ").map((part) => expandComparator(part, options)).join(" ").split(/\s+/).map((part) => part.trim().replace(options.includePrerelease ? GTE_ZERO_PRERELEASE : GTE_ZERO, ""));
	options.loose && (parts = parts.filter((part) => LOOSE_COMPARATOR.test(part)));
	let unique = new Map();
	for (let comparator of parts.map((part) => parseComparator(part, options))) {
		if (comparator.value === "<0.0.0-0") return [comparator];
		unique.set(comparator.value, comparator);
	}
	return unique.size > 1 && unique.delete(""), [...unique.values()];
}
function parseRange(range, options = {}) {
	if (typeof range != "string") return range;
	let parsedOptions = { ...options }, normalizedRange = range.trim().replaceAll(/\s+/g, " "), sets = normalizedRange.split("||").map((part) => parseSimpleRange(part.trim(), parsedOptions)).filter((set) => set.length);
	if (!sets.length) throw TypeError(`Range contains no valid comparator sets: ${normalizedRange}`);
	if (sets.length > 1) {
		let first = sets[0];
		if (!(sets = sets.filter((set) => set[0]?.value !== "<0.0.0-0")).length) sets = [first];
		else if (sets.length > 1) {
			let any = sets.find((set) => set.length === 1 && set[0]?.value === "");
			any && (sets = [any]);
		}
	}
	return {
		options: parsedOptions,
		sets
	};
}
function tryParseRange(range, options = {}) {
	try {
		return parseRange(range, options);
	} catch {
		return null;
	}
}
function testParsedRange(range, version) {
	return range.sets.some((set) => function(set, version, options) {
		return set.some((comparator) => !testParsedComparator(comparator, version)) ? !1 : !version.prerelease?.length || !!options.includePrerelease || set.some((comparator) => function(comparator, version) {
			let allowed = comparator.version;
			return allowed !== null && !!allowed.prerelease?.length && allowed.major === version.major && allowed.minor === version.minor && allowed.patch === version.patch;
		}(comparator, version));
	}(set, version, range.options));
}
function normalizeRange(range, options = {}) {
	let parsed = tryParseRange(range, options);
	return parsed ? parsed.sets.map((set) => set.map(formatComparator).join(" ")).join("||") || "*" : null;
}
function satisfies(version, range, options = {}) {
	let parsed = tryParseRange(range, options);
	return parsed ? function(range, version) {
		let parsed = tryParse(version, range.options);
		return parsed ? testParsedRange(range, parsed) : !1;
	}(parsed, version) : !1;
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
};
export { commitAuthors as A, semverIncrementPriority as C, changeTitle as D, changeReference as E, splitCommitMessage as F, compareOptionalTimestamps as I, isEmptyTimestampWindow as L, issueKey as M, pullRequestKey as N, changeUrl as O, pullRequestsForChange as P, isTimestampInWindow as R, needsPullRequestChangedFiles as S, changeForCategory as T, getChangelogCategories as _, COERCE_FULL as a, isIncludedByPreCategories as b, compareIdentifiers as c, parse as d, safeRegex as f, filterChangesByPreCategories as g, evaluateChanges as h, COERCE as i, comparePullRequestsByMergeOrder as j, commitAuthorKey as k, formatComparableVersion as l, evaluateCategories as m, normalizeRange as n, PRERELEASE as o, tryParse as p, satisfies as r, PRERELEASE_LOOSE as s, mergeInputAndConfig as t, formatFullVersion as u, getVersionResolverCategories as v, changeDate as w, matchesCategoryCondition as x, highestSemverIncrement as y, parseTimestampMs as z };
