import { $ as failsAt, A as plainObject, C as apply1v5ctub0djtycx, Ct as setOwnValue, D as intersection5et56k08qt8isAllows, Dt as transformedInApply, E as intersection5et56k08qt8is, Et as throwOnDefault, Ft as info, G as applyNodeErrors, J as checkFacts, K as assign, M as create1qlp00v14uo0jp, N as hole1rmk9hu1qbyv9h, Ot as transformsValid, P as union1k1fv9g0ordwel, Q as describeShape, R as union70lvwf156dqqy, S as createg8kf581qpoa61, St as runtimeConfig, T as intersectionovbqhc0t5nbksAllows, Tt as silentCtx, U as unionmzsp1a11bklze, W as emptyCollectionDefaults, X as checkInput, Y as checkHeld, Z as contextualValidatorPrototype, _t as describePredicate, at as internIn, bt as listedIssue, ct as unfrozenMeta, dt as ThrownIssues, et as failsBranches, ft as TransformErrors, gt as copyOf, ht as computeDefaultValueMorph, it as freeze, j as held, k as commonConfigDefinition, kt as createPathMatcher, mt as addMorphErrs, n as ConfigError, nt as failsKeyWith, ot as siteOf, pt as Traversal, r as describeConfigTarget, rt as failsWith, st as type, t as composeConfigGet, tt as failsIn, ut as Issues, vt as failsVal, w as intersectionovbqhc0t5nbks, wt as setPrototypeOf, x as stringToRegex, yt as keepOwn } from "./config.js";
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
		commit.references = commit.references.filter((reference) => {
			let uid = `${reference.action} ${reference.raw}`.toLocaleLowerCase(), ok = !referencesSet.has(uid);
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
}, splitCommitMessage = (message = "") => {
	let [title = "", ...body] = message.replaceAll("\r\n", "\n").split("\n");
	return {
		title,
		body: body.join("\n").replace(/^\n+/, "").trimEnd()
	};
}, changeTitle = (change) => change.type === "pull-request" ? change.pullRequest.title : splitCommitMessage(change.commit.message).title || change.commit.oid, changeDate = (change) => change.type === "pull-request" ? change.pullRequest.mergedAt : change.commit.committedAt, changeForCategory = (change) => change.type === "pull-request" ? change.pullRequest : { title: change.commit.message }, commitAuthors = (commit) => {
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
}), priority = {
	patch: 1,
	minor: 2,
	major: 3
}, unique = (values) => [...new Set(values)], getPullRequestLabels = (pullRequest) => (pullRequest.labels ?? []).filter((label) => label.length > 0), matchesValues = (actualValues, expectedValues, mode) => {
	let actual = unique(actualValues), expected = unique(expectedValues);
	if (expected.length === 0) return !0;
	switch (mode) {
		case "all": return expected.every((value) => actual.includes(value));
		case "only": return actual.length > 0 && actual.every((value) => expected.includes(value));
		case "exactly": return actual.length === expected.length && actual.every((value) => expected.includes(value));
		default: return expected.some((value) => actual.includes(value));
	}
}, matchesPullRequestPaths = (condition, pullRequest) => {
	if (condition.paths.length === 0) return !0;
	let changedFiles = unique(pullRequest.changedFiles ?? []);
	if (changedFiles.length === 0) return !1;
	let matchers = unique(condition.paths).map((path) => createPathMatcher([path])), allPatternsMatch = matchers.every((matcher) => changedFiles.some(matcher)), onlyPatternsMatch = changedFiles.every((file) => matchers.some((matcher) => matcher(file)));
	switch (condition["paths-mode"]) {
		case "all": return allPatternsMatch;
		case "only": return onlyPatternsMatch;
		case "exactly": return allPatternsMatch && onlyPatternsMatch;
		default: return changedFiles.some((file) => matchers.some((matcher) => matcher(file)));
	}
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
}, matchesCategoryCondition = (condition, pullRequest) => matchesValues(getPullRequestLabels(pullRequest), condition.labels, condition["labels-mode"]) && matchesPullRequestPaths(condition, pullRequest) && matchesConventionalTitle(condition, pullRequest), matchesCategory = (category, pullRequest) => category.when.length === 0 || category.when.some((condition) => matchesCategoryCondition(condition, pullRequest)), selectCategories = (categories, pullRequest) => {
	let matched = [];
	for (let category of categories) if (category.when.length !== 0 && matchesCategory(category, pullRequest) && (matched.push(category), category.exclusive)) break;
	let fallback = categories.find((category) => category.when.length === 0);
	return {
		categories: matched.length > 0 ? matched : fallback ? [fallback] : [],
		usedFallback: matched.length === 0 && fallback !== void 0
	};
}, evaluateCategories = (pullRequest, categories) => {
	let preIncludes = categories.filter((category) => category.type === "pre-include"), preExcludes = categories.filter((category) => category.type === "pre-exclude"), includedByPrecondition = preIncludes.length === 0 || preIncludes.some((category) => matchesCategory(category, pullRequest)), excluded = includedByPrecondition && preExcludes.some((category) => matchesCategory(category, pullRequest)), included = includedByPrecondition && !excluded, changelog = included ? selectCategories(getChangelogCategories(categories), pullRequest) : {
		categories: [],
		usedFallback: !1
	}, version = included ? selectCategories(getVersionResolverCategories(categories), pullRequest) : {
		categories: [],
		usedFallback: !1
	}, highest = [...changelog.categories, ...version.categories].map((category) => category["semver-increment"]).filter((increment) => increment in priority).reduce((current, increment) => !current || priority[increment] > priority[current] ? increment : current, void 0), matchedCategories = [
		...preIncludes.filter((category) => matchesCategory(category, pullRequest)),
		...includedByPrecondition ? preExcludes.filter((category) => matchesCategory(category, pullRequest)) : [],
		...changelog.categories,
		...version.categories
	], actualLabels = getPullRequestLabels(pullRequest);
	return {
		included,
		excluded,
		matchedLabels: unique(matchedCategories.flatMap((category) => category.when.filter((condition) => matchesCategoryCondition(condition, pullRequest)).flatMap((condition) => condition.labels.filter((label) => actualLabels.includes(label))))).sort(),
		changelogCategories: changelog.categories,
		versionResolverCategories: version.categories,
		usedChangelogFallback: changelog.usedFallback,
		usedVersionFallback: version.usedFallback,
		fallbackOnly: included && (changelog.categories.length > 0 || version.categories.length > 0) && changelog.categories.every((category) => category.when.length === 0) && version.categories.every((category) => category.when.length === 0),
		versionIncrement: highest
	};
}, filterChangesByPreCategories = (changes, categories) => changes.filter((change) => evaluateCategories(changeForCategory(change), categories).included), needsPullRequestChangedFiles = (categories) => categories.some((category) => category.when.some((condition) => condition.paths.length > 0)), getChangelogCategories = (categories) => categories.filter((category) => category.type === "changelog"), getVersionResolverCategories = (categories) => categories.filter((category) => category.type === "version-resolver"), localplp86m0247trv = ([intersection5et56k08qt8isAllows], [intersectionovbqhc0t5nbksAllows], [unionmzsp1a11bklzeAllows], ...refs) => {
	let intersectionlkiuc0z1dszxR0 = refs[0], intersectionlkiuc0z1dszxR1 = refs[1], intersectionlkiuc0z1dszxR3 = refs[2], intersectionlkiuc0z1dszxR4 = refs[3], intersectionlkiuc0z1dszxR5 = refs[4], intersectionlkiuc0z1dszxR6 = refs[5], intersectionlkiuc0z1dszxR7 = refs[6], intersectionlkiuc0z1dszxAllows = (data) => !(!(data instanceof Object || Object(data) === data) || "breaking" in data && typeof data.breaking != "boolean" || "type" in data && !intersection5et56k08qt8isAllows(data.type) || "scope" in data && !intersection5et56k08qt8isAllows(data.scope) || "types" in data && !intersectionovbqhc0t5nbksAllows(data.types) || "scopes" in data && !intersectionovbqhc0t5nbksAllows(data.scopes) || !intersectionlkiuc0z1dszxR0(data, intersectionlkiuc0z1dszxR1)), intersectionlkiuc0z1dszxApply = (data, ctx) => {
		if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
		let errN = ctx.errN;
		if (!structured2qvjt0g77ppsAllows(data, ctx)) {
			if ("type" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "type") || "types" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "types") || "scope" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "scope") || "scopes" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "scopes") || "breaking" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "breaking")) return !1;
			if (ctx.errN > errN) return !0;
		}
		return predicate1vhgqp21v2yfm0Apply(data, ctx);
	}, structured2qvjt0g77ppsAllows = (data) => !("breaking" in data && typeof data.breaking != "boolean" || "type" in data && !intersection5et56k08qt8isAllows(data.type) || "scope" in data && !intersection5et56k08qt8isAllows(data.scope) || "types" in data && !intersectionovbqhc0t5nbksAllows(data.types) || "scopes" in data && !intersectionovbqhc0t5nbksAllows(data.scopes)), structured2qvjt0g77ppsTransform = (data) => {
		let failed, out = data;
		if (failed) return failed;
		if (!("types" in data)) {
			out = intersectionlkiuc0z1dszxR3(data);
			let defaulted = intersectionlkiuc0z1dszxR4(out);
			defaulted !== out && (failed = defaulted.addTo(failed));
		}
		if (!("scopes" in data)) {
			out === data && (out = intersectionlkiuc0z1dszxR3(data));
			let defaulted = intersectionlkiuc0z1dszxR5(out);
			defaulted !== out && (failed = defaulted.addTo(failed));
		}
		return failed || (out !== data && intersectionlkiuc0z1dszxR6(out, data, "type", "types", "scope", "scopes", "breaking"), out);
	}, predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
		let errN = ctx.errN;
		return !intersectionlkiuc0z1dszxR0(data, ctx) && ctx.errN === errN ? !failsAt(ctx, intersectionlkiuc0z1dszxR7, data) : !ctx.failFast || ctx.errN === errN;
	};
	return [
		intersectionlkiuc0z1dszxAllows,
		intersectionlkiuc0z1dszxApply,
		structured2qvjt0g77ppsTransform
	];
}, unitm6wbtp15ljksq = [(data, ctx) => data === !0 || !failsWith(ctx, data, "unit", "true")], localc2dk8i02vrybz = ([intersectionlkiuc0z1dszxAllows, intersectionlkiuc0z1dszxApply, intersectionlkiuc0z1dszxTransform], [unitm6wbtp15ljksqAllows], ...refs) => [
	(data) => !!(data === !0 || intersectionlkiuc0z1dszxAllows(data)),
	(data, ctx) => (typeof data == "object" ? data !== null : typeof data == "function") ? intersectionlkiuc0z1dszxApply(data, ctx) : typeof data == "boolean" ? unitm6wbtp15ljksqAllows(data, ctx) : !failsWith(ctx, data, "discriminant", "an object or boolean"),
	(data) => (typeof data == "object" ? data !== null : typeof data == "function") ? intersectionlkiuc0z1dszxTransform(data) : data
], union1pryo3f00kvto7 = [(data, ctx) => {
	switch (data) {
		case "all":
		case "any":
		case "exactly":
		case "only": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"all\", \"any\", \"exactly\" or \"only\"");
}], localnw0tun14iovf8 = ([union1dy3rjj1rhbrznAllows, union1dy3rjj1rhbrznApply, union1dy3rjj1rhbrznTransform], [intersection5et56k08qt8isAllows], [intersectionovbqhc0t5nbksAllows], [union1pryo3f00kvto7Allows], ...refs) => {
	let intersection1utt56b1b9hrx9R0 = refs[0], intersection1utt56b1b9hrx9R1 = refs[1], intersection1utt56b1b9hrx9R3 = refs[2], intersection1utt56b1b9hrx9R4 = refs[3], intersection1utt56b1b9hrx9R5 = refs[4], intersection1utt56b1b9hrx9R6 = refs[5], intersection1utt56b1b9hrx9R7 = refs[6], intersection1utt56b1b9hrx9R8 = refs[7], intersection1utt56b1b9hrx9R9 = refs[8], intersection1utt56b1b9hrx9R10 = refs[9], intersection1utt56b1b9hrx9R11 = refs[10], intersection1utt56b1b9hrx9Allows = (data) => !(!(data instanceof Object || Object(data) === data) || "conventional" in data && !union1dy3rjj1rhbrznAllows(data.conventional) || "label" in data && !intersection5et56k08qt8isAllows(data.label) || "labels-mode" in data && data["labels-mode"] !== "all" && data["labels-mode"] !== "any" && data["labels-mode"] !== "exactly" && data["labels-mode"] !== "only" || "path" in data && !intersection5et56k08qt8isAllows(data.path) || "paths-mode" in data && data["paths-mode"] !== "all" && data["paths-mode"] !== "any" && data["paths-mode"] !== "exactly" && data["paths-mode"] !== "only" || "labels" in data && !intersectionovbqhc0t5nbksAllows(data.labels) || "paths" in data && !intersectionovbqhc0t5nbksAllows(data.paths) || !intersection1utt56b1b9hrx9R0(data, intersection1utt56b1b9hrx9R1)), intersection1utt56b1b9hrx9Apply = (data, ctx) => {
		if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
		let errN = ctx.errN;
		if (!structure1rufq7n13yint5Allows(data, ctx)) {
			if (!optional896eua0pwczusApply(data, ctx) || "label" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "label") || "labels" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "labels") || "labels-mode" in data && failsIn(ctx, union1pryo3f00kvto7Allows, data, "labels-mode") || "path" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "path") || "paths" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "paths") || "paths-mode" in data && failsIn(ctx, union1pryo3f00kvto7Allows, data, "paths-mode")) return !1;
			if (ctx.errN > errN) return !0;
		}
		return predicate1vhgqp21v2yfm0Apply(data, ctx);
	}, structure1rufq7n13yint5Allows = (data) => !("conventional" in data && !union1dy3rjj1rhbrznAllows(data.conventional) || "label" in data && !intersection5et56k08qt8isAllows(data.label) || "labels-mode" in data && data["labels-mode"] !== "all" && data["labels-mode"] !== "any" && data["labels-mode"] !== "exactly" && data["labels-mode"] !== "only" || "path" in data && !intersection5et56k08qt8isAllows(data.path) || "paths-mode" in data && data["paths-mode"] !== "all" && data["paths-mode"] !== "any" && data["paths-mode"] !== "exactly" && data["paths-mode"] !== "only" || "labels" in data && !intersectionovbqhc0t5nbksAllows(data.labels) || "paths" in data && !intersectionovbqhc0t5nbksAllows(data.paths)), structure1rufq7n13yint5Transform = (data) => {
		let failed, out = data, value0 = data.conventional, transformed0 = value0;
		if ("conventional" in data && (transformed0 = union1dy3rjj1rhbrznTransform(value0)), Object.is(transformed0, value0) || (typeof transformed0 == "function" && transformed0 instanceof intersection1utt56b1b9hrx9R3 ? failed = transformed0.addTo(failed, "conventional") : (out = intersection1utt56b1b9hrx9R4(data), intersection1utt56b1b9hrx9R5(out, "conventional", transformed0))), failed) return failed;
		if (!("labels" in data)) {
			out === data && (out = intersection1utt56b1b9hrx9R4(data));
			let defaulted = intersection1utt56b1b9hrx9R6(out);
			defaulted !== out && (failed = defaulted.addTo(failed));
		}
		if ("labels-mode" in data || (out === data && (out = intersection1utt56b1b9hrx9R4(data)), out["labels-mode"] = "any"), !("paths" in data)) {
			out === data && (out = intersection1utt56b1b9hrx9R4(data));
			let defaulted = intersection1utt56b1b9hrx9R7(out);
			defaulted !== out && (failed = defaulted.addTo(failed));
		}
		return "paths-mode" in data || (out === data && (out = intersection1utt56b1b9hrx9R4(data)), out["paths-mode"] = "any"), failed || (out !== data && intersection1utt56b1b9hrx9R8(out, data, "conventional", "label", "labels", "labels-mode", "path", "paths", "paths-mode"), out);
	}, optional896eua0pwczusApply = (data, ctx) => {
		if ("conventional" in data) {
			if (ctx.path.push("conventional"), intersection1utt56b1b9hrx9R9(ctx) && union1dy3rjj1rhbrznAllows(data.conventional, ctx)) intersection1utt56b1b9hrx9R10(ctx, union1dy3rjj1rhbrznTransform(data.conventional, ctx));
			else if (!union1dy3rjj1rhbrznApply(data.conventional, ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		}
		return !0;
	}, predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
		let errN = ctx.errN;
		return !intersection1utt56b1b9hrx9R0(data, ctx) && ctx.errN === errN ? !failsAt(ctx, intersection1utt56b1b9hrx9R11, data) : !ctx.failFast || ctx.errN === errN;
	};
	return [
		intersection1utt56b1b9hrx9Allows,
		intersection1utt56b1b9hrx9Apply,
		structure1rufq7n13yint5Transform
	];
}, local2nhopt0f9egf2 = ([intersection1utt56b1b9hrx9Allows, intersection1utt56b1b9hrx9Apply, intersection1utt56b1b9hrx9Transform], ...refs) => {
	let intersectiona25knd1domgj5R1 = refs[0], intersectiona25knd1domgj5R2 = refs[1], intersectiona25knd1domgj5R3 = refs[2], intersectiona25knd1domgj5R4 = refs[3], intersectiona25knd1domgj5Allows = (data) => !(!Array.isArray(data) || !sequence1jx7aw50n5qrk2Allows(data)), intersectiona25knd1domgj5Apply = (data, ctx) => Array.isArray(data) ? sequence1jx7aw50n5qrk2Apply(data, ctx) : !failsWith(ctx, data, "proto", "an array"), intersectiona25knd1domgj5Transform = (data) => structurekngqj197u3j2Transform(data), sequence1jx7aw50n5qrk2Allows = (data) => {
		for (let i = 0; i < data.length; i++) if (!intersection1utt56b1b9hrx9Allows(data[i])) return !1;
		return !0;
	}, sequence1jx7aw50n5qrk2Apply = (data, ctx) => {
		for (let i = 0; i < data.length; i++) {
			if (ctx.path.push(i), intersectiona25knd1domgj5R1(ctx) && intersection1utt56b1b9hrx9Allows(data[i], ctx)) intersectiona25knd1domgj5R2(ctx, intersection1utt56b1b9hrx9Transform(data[i], ctx));
			else if (!intersection1utt56b1b9hrx9Apply(data[i], ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		}
		return !0;
	}, sequence1jx7aw50n5qrk2Transform = (data) => {
		let failed, out = data;
		for (let i = 0; i < data.length; i++) {
			let element0 = data[i], elementTf0 = intersection1utt56b1b9hrx9Transform(element0);
			elementTf0 !== element0 && (typeof elementTf0 == "function" && elementTf0 instanceof intersectiona25knd1domgj5R4 ? failed = elementTf0.addTo(failed, i) : (out === data && (out = intersectiona25knd1domgj5R3(data)), out[i] = elementTf0));
		}
		return failed || out;
	}, structurekngqj197u3j2Transform = (data) => {
		let failed, out = data, transformedSequence = sequence1jx7aw50n5qrk2Transform(data);
		return transformedSequence !== data && (typeof transformedSequence == "function" && transformedSequence instanceof intersectiona25knd1domgj5R4 ? failed = transformedSequence.addTo(failed) : out = transformedSequence), failed || out;
	};
	return [
		intersectiona25knd1domgj5Allows,
		intersectiona25knd1domgj5Apply,
		intersectiona25knd1domgj5Transform
	];
}, hole1ge47oz0d9dxrx, domainxcql2w1i59qhaAllows = (data, ctx) => data instanceof Object || Object(data) === data || !failsWith(ctx, data, "domain", "an object"), morphen7ku20ozzyr5R1 = type.errors, morphen7ku20ozzyr5 = [
	(data) => domainxcql2w1i59qhaAllows(data),
	(data, ctx) => domainxcql2w1i59qhaAllows(data, ctx),
	(data) => {
		let morphed1 = hole1ge47oz0d9dxrx(data);
		return morphed1 instanceof morphen7ku20ozzyr5R1 ? new TransformErrors(morphed1, data) : morphed1;
	}
], morphen7ku20ozzyr5Node = freeze({
	tfs: !0,
	tApply: morphen7ku20ozzyr5[1],
	tTransform: morphen7ku20ozzyr5[2],
	allows: morphen7ku20ozzyr5[0]
}), apply1jmcrs71xe019e = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$5 = TransformErrors) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let result = tTransform(data);
	if (result !== data && typeof result == "function" && result instanceof TransformErrors$5) {
		let ctx = new Traversal(data, runtimeConfig);
		return addMorphErrs(ctx, result), ctx.fin(onFail);
	}
	return result;
}, create1qjpmal167q2ol = (make, parts, meta = unfrozenMeta) => {
	let rootApply = make(parts), validator = setPrototypeOf((data, pipedFromCtx, onFail) => rootApply(data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail), contextualValidatorPrototype);
	return validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault), validator.meta = meta, validator.allows = parts.allows, validator;
}, holepak33s1q8cc7f, default1c6bku812p9s93 = computeDefaultValueMorph("when", create1qjpmal167q2ol(apply1jmcrs71xe019e, morphen7ku20ozzyr5Node), () => holepak33s1q8cc7f(), {
	alters: !0,
	tfs: !0
}, !0), intersectionwve2cq1v1laqo = [(data, ctx) => Number.isFinite(data) ? !(data % 1 != 0 && failsWith(ctx, data, "divisor", "an integer") || !(data >= -1) && failsWith(ctx, data, "min", "at least -1")) : !failsWith(ctx, data, "domain", "a number")], union1e85a5u0imqz4s = [(data, ctx) => {
	switch (data) {
		case "changelog":
		case "pre-exclude":
		case "pre-include":
		case "version-resolver": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"changelog\", \"pre-exclude\", \"pre-include\" or \"version-resolver\"");
}], union1pgndel0gv93rhAllows = (data, ctx) => {
	switch (data) {
		case "major":
		case "minor":
		case "patch": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"major\", \"minor\" or \"patch\"");
}, union1pgndel0gv93rh = [union1pgndel0gv93rhAllows], local141coj408bidnr = ([intersectionwve2cq1v1laqoAllows], [intersection5et56k08qt8isAllows], [intersectionovbqhc0t5nbksAllows], [morphen7ku20ozzyr5Allows, morphen7ku20ozzyr5Apply, morphen7ku20ozzyr5Transform], [union1e85a5u0imqz4sAllows], [unionmzsp1a11bklzeAllows], [union1pgndel0gv93rhAllows], ...refs) => {
	let intersectioniz85171iox0yjR0 = refs[0], intersectioniz85171iox0yjR1 = refs[1], intersectioniz85171iox0yjR3 = refs[2], intersectioniz85171iox0yjR4 = refs[3], intersectioniz85171iox0yjR5 = refs[4], intersectioniz85171iox0yjR6 = refs[5], intersectioniz85171iox0yjR7 = refs[6], intersectioniz85171iox0yjR8 = refs[7], intersectioniz85171iox0yjR9 = refs[8], intersectioniz85171iox0yjR10 = refs[9], intersectioniz85171iox0yjR11 = refs[10], intersectioniz85171iox0yjAllows = (data) => !(!(data instanceof Object || Object(data) === data) || "exclusive" in data && typeof data.exclusive != "boolean" || "collapse-after" in data && !intersectionwve2cq1v1laqoAllows(data["collapse-after"]) || "title" in data && !intersection5et56k08qt8isAllows(data.title) || "type" in data && data.type !== "changelog" && data.type !== "pre-exclude" && data.type !== "pre-include" && data.type !== "version-resolver" || "semver-increment" in data && data["semver-increment"] !== "major" && data["semver-increment"] !== "minor" && data["semver-increment"] !== "patch" || "label" in data && !intersection5et56k08qt8isAllows(data.label) || "labels" in data && !intersectionovbqhc0t5nbksAllows(data.labels) || "when" in data && !morphen7ku20ozzyr5Allows(data.when) || !intersectioniz85171iox0yjR0(data, intersectioniz85171iox0yjR1)), intersectioniz85171iox0yjApply = (data, ctx) => {
		if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
		let errN = ctx.errN;
		if (!structure3g1ag810a19ydAllows(data, ctx)) {
			if ("title" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "title") || "type" in data && failsIn(ctx, union1e85a5u0imqz4sAllows, data, "type") || "exclusive" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "exclusive") || "collapse-after" in data && failsIn(ctx, intersectionwve2cq1v1laqoAllows, data, "collapse-after") || "semver-increment" in data && failsIn(ctx, union1pgndel0gv93rhAllows, data, "semver-increment") || "labels" in data && failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "labels") || "label" in data && failsIn(ctx, intersection5et56k08qt8isAllows, data, "label") || !optional1jjfjey1dk1015Apply(data, ctx)) return !1;
			if (ctx.errN > errN) return !0;
		}
		return predicate1vhgqp21v2yfm0Apply(data, ctx);
	}, structure3g1ag810a19ydAllows = (data) => !("exclusive" in data && typeof data.exclusive != "boolean" || "collapse-after" in data && !intersectionwve2cq1v1laqoAllows(data["collapse-after"]) || "title" in data && !intersection5et56k08qt8isAllows(data.title) || "type" in data && data.type !== "changelog" && data.type !== "pre-exclude" && data.type !== "pre-include" && data.type !== "version-resolver" || "semver-increment" in data && data["semver-increment"] !== "major" && data["semver-increment"] !== "minor" && data["semver-increment"] !== "patch" || "label" in data && !intersection5et56k08qt8isAllows(data.label) || "labels" in data && !intersectionovbqhc0t5nbksAllows(data.labels) || "when" in data && !morphen7ku20ozzyr5Allows(data.when)), structure3g1ag810a19ydTransform = (data) => {
		let failed, out = data, value0 = data.when, transformed0 = value0;
		if ("when" in data && (transformed0 = morphen7ku20ozzyr5Transform(value0)), Object.is(transformed0, value0) || (typeof transformed0 == "function" && transformed0 instanceof intersectioniz85171iox0yjR3 ? failed = transformed0.addTo(failed, "when") : (out = intersectioniz85171iox0yjR4(data), intersectioniz85171iox0yjR5(out, "when", transformed0))), failed) return failed;
		if ("type" in data || (out === data && (out = intersectioniz85171iox0yjR4(data)), out.type = "changelog"), "exclusive" in data || (out === data && (out = intersectioniz85171iox0yjR4(data)), out.exclusive = !1), "collapse-after" in data || (out === data && (out = intersectioniz85171iox0yjR4(data)), out["collapse-after"] = -1), "semver-increment" in data || (out === data && (out = intersectioniz85171iox0yjR4(data)), out["semver-increment"] = "patch"), !("labels" in data)) {
			out === data && (out = intersectioniz85171iox0yjR4(data));
			let defaulted = intersectioniz85171iox0yjR6(out);
			defaulted !== out && (failed = defaulted.addTo(failed));
		}
		if (!("when" in data)) {
			out === data && (out = intersectioniz85171iox0yjR4(data));
			let defaulted = intersectioniz85171iox0yjR7(out);
			defaulted !== out && (failed = defaulted.addTo(failed));
		}
		return failed || (out !== data && intersectioniz85171iox0yjR8(out, data, "title", "type", "exclusive", "collapse-after", "semver-increment", "labels", "label", "when"), out);
	}, optional1jjfjey1dk1015Apply = (data, ctx) => {
		if ("when" in data) {
			if (ctx.path.push("when"), intersectioniz85171iox0yjR9(ctx) && morphen7ku20ozzyr5Allows(data.when, ctx)) intersectioniz85171iox0yjR10(ctx, morphen7ku20ozzyr5Transform(data.when, ctx));
			else if (!morphen7ku20ozzyr5Apply(data.when, ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		}
		return !0;
	}, predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
		let errN = ctx.errN;
		return !intersectioniz85171iox0yjR0(data, ctx) && ctx.errN === errN ? !failsAt(ctx, intersectioniz85171iox0yjR11, data) : !ctx.failFast || ctx.errN === errN;
	};
	return [
		intersectioniz85171iox0yjAllows,
		intersectioniz85171iox0yjApply,
		structure3g1ag810a19ydTransform
	];
}, apply12ytkfv06fruvj = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$4 = TransformErrors) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let result = tTransform(data);
	if (result !== data && typeof result == "function" && result instanceof TransformErrors$4) {
		let ctx = new Traversal(data, runtimeConfig);
		return addMorphErrs(ctx, result), ctx.fin(onFail);
	}
	return result;
}, local16ofy8z0bj9p6l = ([intersectioniz85171iox0yjAllows, intersectioniz85171iox0yjApply, intersectioniz85171iox0yjTransform], ...refs) => {
	let intersection1buz7j0jkw6q4R1 = refs[0], intersection1buz7j0jkw6q4R2 = refs[1], intersection1buz7j0jkw6q4R3 = refs[2], intersection1buz7j0jkw6q4R4 = refs[3], intersection1buz7j0jkw6q4Allows = (data) => !(!Array.isArray(data) || !sequence1laq3b0rmddqnAllows(data)), intersection1buz7j0jkw6q4Apply = (data, ctx) => Array.isArray(data) ? sequence1laq3b0rmddqnApply(data, ctx) : !failsWith(ctx, data, "proto", "an array"), intersection1buz7j0jkw6q4Transform = (data) => structurefcrt6k0llx38eTransform(data), sequence1laq3b0rmddqnAllows = (data) => {
		for (let i = 0; i < data.length; i++) if (!intersectioniz85171iox0yjAllows(data[i])) return !1;
		return !0;
	}, sequence1laq3b0rmddqnApply = (data, ctx) => {
		for (let i = 0; i < data.length; i++) {
			if (ctx.path.push(i), intersection1buz7j0jkw6q4R1(ctx) && intersectioniz85171iox0yjAllows(data[i], ctx)) intersection1buz7j0jkw6q4R2(ctx, intersectioniz85171iox0yjTransform(data[i], ctx));
			else if (!intersectioniz85171iox0yjApply(data[i], ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		}
		return !0;
	}, sequence1laq3b0rmddqnTransform = (data) => {
		let failed, out = data;
		for (let i = 0; i < data.length; i++) {
			let element0 = data[i], elementTf0 = intersectioniz85171iox0yjTransform(element0);
			elementTf0 !== element0 && (typeof elementTf0 == "function" && elementTf0 instanceof intersection1buz7j0jkw6q4R4 ? failed = elementTf0.addTo(failed, i) : (out === data && (out = intersection1buz7j0jkw6q4R3(data)), out[i] = elementTf0));
		}
		return failed || out;
	}, structurefcrt6k0llx38eTransform = (data) => {
		let failed, out = data, transformedSequence = sequence1laq3b0rmddqnTransform(data);
		return transformedSequence !== data && (typeof transformedSequence == "function" && transformedSequence instanceof intersection1buz7j0jkw6q4R4 ? failed = transformedSequence.addTo(failed) : out = transformedSequence), failed || out;
	};
	return [
		intersection1buz7j0jkw6q4Allows,
		intersection1buz7j0jkw6q4Apply,
		intersection1buz7j0jkw6q4Transform
	];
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
}, intersection1vjsj8o1bji5p1Allows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersection5et56k08qt8isAllows, data, "search", "a string") && (typeof data.replace == "string" || !failsKeyWith(ctx, data, "replace", "domain", "a string")) && (!("section" in data) || !(!ctx?._e || ctx._k(union4l1g7x1n1ktm4Allows, data, "section"))) && (!("target" in data) || !failsIn(ctx, union1q4sc5402zeon2Allows, data, "target")) && (!("not-found" in data) || !failsIn(ctx, union1yfuuqd1e56wtqAllows, data, "not-found")) : !failsWith(ctx, data, "domain", "an object"), intersection1zim5t1qg2ec5R0 = /^#{1,6}[ \t]+(?=[^\r\n]*[^# \t\r\n])\S[^\r\n]*$/, intersection1zim5t1qg2ec5Allows = (data, ctx) => typeof data == "string" ? intersection1zim5t1qg2ec5R0.test(data) || !failsWith(ctx, data, "pattern", "a nonempty ATX heading, such as ## Release information") : !failsWith(ctx, data, "domain", "a nonempty ATX heading, such as ## Release information"), intersection62i3p01yszmt8Allows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersection1zim5t1qg2ec5Allows, data, "section", "a string") && (data.target === "change-body" || !failsKeyWith(ctx, data, "target", "unit", "\"change-body\"")) && (!("search" in data) || !(!ctx?._e || ctx._k(union4l1g7x1n1ktm4Allows, data, "search"))) && (!("replace" in data) || !(!ctx?._e || ctx._k(union4l1g7x1n1ktm4Allows, data, "replace"))) && (!("not-found" in data) || !failsIn(ctx, union1yfuuqd1e56wtqAllows, data, "not-found")) : !failsWith(ctx, data, "domain", "an object"), unionbfe50c159oce1Allows = (data, ctx) => intersection1vjsj8o1bji5p1Allows(data) || intersection62i3p01yszmt8Allows(data) ? !0 : !failsBranches(ctx, [intersection1vjsj8o1bji5p1Allows, intersection62i3p01yszmt8Allows], data, listedIssue), intersection1mzp2wk1ku2rhvAllows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (failsIn(ctx, unionbfe50c159oce1Allows, data, i)) return !1;
	return !0;
}, intersection1mzp2wk1ku2rhv = [intersection1mzp2wk1ku2rhvAllows], hole1bvjce31ffwro5, default17bewnx1wsbzt6 = computeDefaultValueMorph("replacers", createg8kf581qpoa61(intersection1mzp2wk1ku2rhvAllows), () => hole1bvjce31ffwro5(), {}, !0), intersection9vnb5803vfke5Allows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersection5et56k08qt8isAllows, data, "pattern", "a string") && !failsIn(ctx, intersection5et56k08qt8isAllows, data, "title-template", "a string") : !failsWith(ctx, data, "domain", "an object"), intersection1orb00o0wqud35Allows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (failsIn(ctx, intersection9vnb5803vfke5Allows, data, i)) return !1;
	return !0;
}, intersection1orb00o0wqud35 = [intersection1orb00o0wqud35Allows], hole163497k0ifc9d1, defaultsp7jf10ml5zv5 = computeDefaultValueMorph("group-changes", createg8kf581qpoa61(intersection1orb00o0wqud35Allows), () => hole163497k0ifc9d1(), {}, !0), holemy4wbl1lytj4a, intersectionutie9v07e2x60Allows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "labels", "an array") : !failsWith(ctx, data, "domain", "an object"), hole13hi14i0se3l62, default1xtl8hj1xhz47t = computeDefaultValueMorph("major", createg8kf581qpoa61(intersectionutie9v07e2x60Allows), () => hole13hi14i0se3l62(), {}, !0), holen69ooq1k2cfhu, default1qj6phw1wjryre = computeDefaultValueMorph("minor", createg8kf581qpoa61(intersectionutie9v07e2x60Allows), () => holen69ooq1k2cfhu(), {}, !0), hole105k54p1lhm7oa, default19z3ow91jqtvt7 = computeDefaultValueMorph("patch", createg8kf581qpoa61(intersectionutie9v07e2x60Allows), () => hole105k54p1lhm7oa(), {}, !0), intersection9jcrzl0tg3atzR4 = default1xtl8hj1xhz47t, intersection9jcrzl0tg3atzR5 = default1qj6phw1wjryre, intersection9jcrzl0tg3atzR6 = default19z3ow91jqtvt7, intersection9jcrzl0tg3atzApply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	let errN = ctx.errN;
	if (!structureh6nagt17oqbe0Allows(data, ctx)) {
		if ("major" in data && failsIn(ctx, intersectionutie9v07e2x60Allows, data, "major") || "minor" in data && failsIn(ctx, intersectionutie9v07e2x60Allows, data, "minor") || "patch" in data && failsIn(ctx, intersectionutie9v07e2x60Allows, data, "patch") || "default" in data && failsIn(ctx, union1pgndel0gv93rhAllows, data, "default")) return !1;
		if (ctx.errN > errN) return !0;
	}
	return predicate1vhgqp21v2yfm0Apply(data, ctx);
}, structureh6nagt17oqbe0Allows = (data) => !("default" in data && data.default !== "major" && data.default !== "minor" && data.default !== "patch" || "major" in data && !intersectionutie9v07e2x60Allows(data.major) || "minor" in data && !intersectionutie9v07e2x60Allows(data.minor) || "patch" in data && !intersectionutie9v07e2x60Allows(data.patch)), structureh6nagt17oqbe0Transform = (data) => {
	let failed, out = data;
	if (failed) return failed;
	if (!("major" in data)) {
		out = copyOf(data);
		let defaulted = intersection9jcrzl0tg3atzR4(out);
		defaulted !== out && (failed = defaulted.addTo(failed));
	}
	if (!("minor" in data)) {
		out === data && (out = copyOf(data));
		let defaulted = intersection9jcrzl0tg3atzR5(out);
		defaulted !== out && (failed = defaulted.addTo(failed));
	}
	if (!("patch" in data)) {
		out === data && (out = copyOf(data));
		let defaulted = intersection9jcrzl0tg3atzR6(out);
		defaulted !== out && (failed = defaulted.addTo(failed));
	}
	return "default" in data || (out === data && (out = copyOf(data)), out.default = "patch"), failed || (out !== data && keepOwn(out, data, "major", "minor", "patch", "default"), out);
}, predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
	let errN = ctx.errN;
	return !hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN ? !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data) : !ctx.failFast || ctx.errN === errN;
}, intersection9jcrzl0tg3atz = [
	(data) => !(!(data instanceof Object || Object(data) === data) || "default" in data && data.default !== "major" && data.default !== "minor" && data.default !== "patch" || "major" in data && !intersectionutie9v07e2x60Allows(data.major) || "minor" in data && !intersectionutie9v07e2x60Allows(data.minor) || "patch" in data && !intersectionutie9v07e2x60Allows(data.patch) || !hole1rmk9hu1qbyv9h(data, silentCtx)),
	intersection9jcrzl0tg3atzApply,
	structureh6nagt17oqbe0Transform
], intersection9jcrzl0tg3atzNode = freeze({
	tfs: !0,
	reportsPred: !0,
	tApply: intersection9jcrzl0tg3atz[1],
	tTransform: intersection9jcrzl0tg3atz[2],
	allows: intersection9jcrzl0tg3atz[0]
}), applyrwh7c90ex0tgv = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$3 = TransformErrors) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let result = tTransform(data);
	if (result !== data && typeof result == "function" && result instanceof TransformErrors$3) {
		let ctx = new Traversal(data, runtimeConfig);
		return addMorphErrs(ctx, result), ctx.fin(onFail);
	}
	return result;
}, holerimbjp0hlx5p3, default1kmxvrc1e04pit = computeDefaultValueMorph("version-resolver", create1qjpmal167q2ol(applyrwh7c90ex0tgv, intersection9jcrzl0tg3atzNode), () => holerimbjp0hlx5p3(), {
	alters: !0,
	tfs: !0
}, !0), intersectionjwoce80uu70f1Allows = (data, ctx) => Number.isFinite(data) ? !(data % 1 != 0 && failsWith(ctx, data, "divisor", "an integer") || !(data > 0) && failsWith(ctx, data, "min", "positive")) : !failsWith(ctx, data, "domain", "a number"), intersectionjwoce80uu70f1 = [intersectionjwoce80uu70f1Allows], intersectionrha7g01v95v9iAllows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (typeof data[i] != "string" && (!ctx?._e || failsVal(ctx, data, i, "domain", "a string"))) return !1;
	return !0;
}, intersectionrha7g01v95v9i = [intersectionrha7g01v95v9iAllows], unionfefm5c1qr4l32 = [(data, ctx) => {
	switch (data) {
		case "date":
		case "title": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"date\" or \"title\"");
}], union2an7911ydl9nm = [(data, ctx) => {
	switch (data) {
		case "ascending":
		case "descending": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"ascending\" or \"descending\"");
}], local17r7ivu02k2ekl = ([intersectionjwoce80uu70f1Allows], [intersectionrha7g01v95v9iAllows], [intersection1mzp2wk1ku2rhvAllows], [intersection1orb00o0wqud35Allows], [intersection1buz7j0jkw6q4Allows, intersection1buz7j0jkw6q4Apply, intersection1buz7j0jkw6q4Transform], [intersection9jcrzl0tg3atzAllows, intersection9jcrzl0tg3atzApply, intersection9jcrzl0tg3atzTransform], [union1k1fv9g0ordwelAllows, union1k1fv9g0ordwelApply, union1k1fv9g0ordwelTransform], [union70lvwf156dqqyAllows, union70lvwf156dqqyApply, union70lvwf156dqqyTransform], [unionmzsp1a11bklzeAllows], [unionfefm5c1qr4l32Allows], [union2an7911ydl9nmAllows], ...refs) => {
	let intersection1l1qkpj1mj98laR0 = refs[0], intersection1l1qkpj1mj98laR1 = refs[1], intersection1l1qkpj1mj98laR4 = refs[2], intersection1l1qkpj1mj98laR5 = refs[3], intersection1l1qkpj1mj98laR6 = refs[4], intersection1l1qkpj1mj98laR7 = refs[5], intersection1l1qkpj1mj98laR8 = refs[6], intersection1l1qkpj1mj98laR9 = refs[7], intersection1l1qkpj1mj98laR10 = refs[8], intersection1l1qkpj1mj98laR11 = refs[9], intersection1l1qkpj1mj98laR12 = refs[10], intersection1l1qkpj1mj98laR13 = refs[11], intersection1l1qkpj1mj98laR14 = refs[12], intersection1l1qkpj1mj98laR15 = refs[13], intersection1l1qkpj1mj98laR16 = refs[14], intersection1l1qkpj1mj98laR17 = refs[15], intersection1l1qkpj1mj98laR18 = refs[16], intersection1l1qkpj1mj98laR19 = refs[17], intersection1l1qkpj1mj98laR20 = refs[18], intersection1l1qkpj1mj98laAllows = (data) => !(!(data instanceof Object || Object(data) === data) || "include-commits" in data && typeof data["include-commits"] != "boolean" || "change-authors-exclude-bots" in data && typeof data["change-authors-exclude-bots"] != "boolean" || "filter-by-commitish" in data && typeof data["filter-by-commitish"] != "boolean" || "pull-request-limit" in data && !intersectionjwoce80uu70f1Allows(data["pull-request-limit"]) || "history-limit" in data && !intersectionjwoce80uu70f1Allows(data["history-limit"]) || "change-template" in data && typeof data["change-template"] != "string" || "pr-template" in data && typeof data["pr-template"] != "string" || "commit-template" in data && typeof data["commit-template"] != "string" || "change-author-template" in data && typeof data["change-author-template"] != "string" || "change-authors-separator" in data && typeof data["change-authors-separator"] != "string" || "change-authors-final-separator" in data && typeof data["change-authors-final-separator"] != "string" || "change-title-escapes" in data && typeof data["change-title-escapes"] != "string" || "change-body-escapes" in data && typeof data["change-body-escapes"] != "string" || "no-changes-template" in data && typeof data["no-changes-template"] != "string" || "version-template" in data && typeof data["version-template"] != "string" || "name-template" in data && typeof data["name-template"] != "string" || "tag-prefix" in data && typeof data["tag-prefix"] != "string" || "tag-template" in data && typeof data["tag-template"] != "string" || "new-contributor-template" in data && typeof data["new-contributor-template"] != "string" || "no-new-contributor-template" in data && typeof data["no-new-contributor-template"] != "string" || "no-contributors-template" in data && typeof data["no-contributors-template"] != "string" || "sort-by" in data && data["sort-by"] !== "date" && data["sort-by"] !== "title" || "sort-direction" in data && data["sort-direction"] !== "ascending" && data["sort-direction"] !== "descending" || "exclude-labels" in data && !intersectionrha7g01v95v9iAllows(data["exclude-labels"]) || "include-labels" in data && !intersectionrha7g01v95v9iAllows(data["include-labels"]) || "include-paths" in data && !intersectionrha7g01v95v9iAllows(data["include-paths"]) || "exclude-paths" in data && !intersectionrha7g01v95v9iAllows(data["exclude-paths"]) || "exclude-contributors" in data && !intersectionrha7g01v95v9iAllows(data["exclude-contributors"]) || "replacers" in data && !intersection1mzp2wk1ku2rhvAllows(data.replacers) || "group-changes" in data && !intersection1orb00o0wqud35Allows(data["group-changes"]) || "categories" in data && !intersection1buz7j0jkw6q4Allows(data.categories) || "version-resolver" in data && !intersection9jcrzl0tg3atzAllows(data["version-resolver"]) || "category-template" in data && typeof data["category-template"] != "string" || "template" in data && typeof data.template != "string" || "latest" in data && !union1k1fv9g0ordwelAllows(data.latest) || "prerelease" in data && !union70lvwf156dqqyAllows(data.prerelease) || "prerelease-identifier" in data && typeof data["prerelease-identifier"] != "string" || "include-pre-releases" in data && !union70lvwf156dqqyAllows(data["include-pre-releases"]) || "commitish" in data && typeof data.commitish != "string" || "header" in data && typeof data.header != "string" || "footer" in data && typeof data.footer != "string" || "filter-by-range" in data && typeof data["filter-by-range"] != "string" || !intersection1l1qkpj1mj98laR0(data, intersection1l1qkpj1mj98laR1)), intersection1l1qkpj1mj98laApply = (data, ctx) => {
		if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
		let errN = ctx.errN;
		if (!structure15dggfs1l2jsdnAllows(data, ctx)) {
			if ("include-commits" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "include-commits") || "change-template" in data && typeof data["change-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-template", "domain", "a string")) || "pr-template" in data && typeof data["pr-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "pr-template", "domain", "a string")) || "commit-template" in data && typeof data["commit-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "commit-template", "domain", "a string")) || "change-author-template" in data && typeof data["change-author-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-author-template", "domain", "a string")) || "change-authors-exclude-bots" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "change-authors-exclude-bots") || "change-authors-separator" in data && typeof data["change-authors-separator"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-authors-separator", "domain", "a string")) || "change-authors-final-separator" in data && typeof data["change-authors-final-separator"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-authors-final-separator", "domain", "a string")) || "change-title-escapes" in data && typeof data["change-title-escapes"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-title-escapes", "domain", "a string")) || "change-body-escapes" in data && typeof data["change-body-escapes"] != "string" && (!ctx?._e || failsVal(ctx, data, "change-body-escapes", "domain", "a string")) || "no-changes-template" in data && typeof data["no-changes-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "no-changes-template", "domain", "a string")) || "version-template" in data && typeof data["version-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "version-template", "domain", "a string")) || "name-template" in data && typeof data["name-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "name-template", "domain", "a string")) || "tag-prefix" in data && typeof data["tag-prefix"] != "string" && (!ctx?._e || failsVal(ctx, data, "tag-prefix", "domain", "a string")) || "tag-template" in data && typeof data["tag-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "tag-template", "domain", "a string")) || "exclude-labels" in data && failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "exclude-labels") || "include-labels" in data && failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "include-labels") || "include-paths" in data && failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "include-paths") || "exclude-paths" in data && failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "exclude-paths") || "exclude-contributors" in data && failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "exclude-contributors") || "new-contributor-template" in data && typeof data["new-contributor-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "new-contributor-template", "domain", "a string")) || "no-new-contributor-template" in data && typeof data["no-new-contributor-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "no-new-contributor-template", "domain", "a string")) || "no-contributors-template" in data && typeof data["no-contributors-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "no-contributors-template", "domain", "a string")) || "sort-by" in data && failsIn(ctx, unionfefm5c1qr4l32Allows, data, "sort-by") || "sort-direction" in data && failsIn(ctx, union2an7911ydl9nmAllows, data, "sort-direction") || "filter-by-commitish" in data && failsIn(ctx, unionmzsp1a11bklzeAllows, data, "filter-by-commitish") || "pull-request-limit" in data && failsIn(ctx, intersectionjwoce80uu70f1Allows, data, "pull-request-limit") || "history-limit" in data && failsIn(ctx, intersectionjwoce80uu70f1Allows, data, "history-limit") || "replacers" in data && failsIn(ctx, intersection1mzp2wk1ku2rhvAllows, data, "replacers") || "group-changes" in data && failsIn(ctx, intersection1orb00o0wqud35Allows, data, "group-changes") || !optional1kw0fjp1xbkcu9Apply(data, ctx) || !optional1c03o8h0mk3044Apply(data, ctx) || "category-template" in data && typeof data["category-template"] != "string" && (!ctx?._e || failsVal(ctx, data, "category-template", "domain", "a string")) || "template" in data && typeof data.template != "string" && (!ctx?._e || failsVal(ctx, data, "template", "domain", "a string")) || !optionall0rmd407ruvmzApply(data, ctx) || !optionalj9fxvx0y3q7gkApply(data, ctx) || "prerelease-identifier" in data && typeof data["prerelease-identifier"] != "string" && (!ctx?._e || failsVal(ctx, data, "prerelease-identifier", "domain", "a string")) || !optional1dey0ae06icf19Apply(data, ctx) || "commitish" in data && typeof data.commitish != "string" && (!ctx?._e || failsVal(ctx, data, "commitish", "domain", "a string")) || "header" in data && typeof data.header != "string" && (!ctx?._e || failsVal(ctx, data, "header", "domain", "a string")) || "footer" in data && typeof data.footer != "string" && (!ctx?._e || failsVal(ctx, data, "footer", "domain", "a string")) || "filter-by-range" in data && typeof data["filter-by-range"] != "string" && (!ctx?._e || failsVal(ctx, data, "filter-by-range", "domain", "a string"))) return !1;
			if (ctx.errN > errN) return !0;
		}
		return predicate1vhgqp21v2yfm0Apply(data, ctx);
	}, structure15dggfs1l2jsdnAllows = (data) => !("include-commits" in data && typeof data["include-commits"] != "boolean" || "change-authors-exclude-bots" in data && typeof data["change-authors-exclude-bots"] != "boolean" || "filter-by-commitish" in data && typeof data["filter-by-commitish"] != "boolean" || "pull-request-limit" in data && !intersectionjwoce80uu70f1Allows(data["pull-request-limit"]) || "history-limit" in data && !intersectionjwoce80uu70f1Allows(data["history-limit"]) || "change-template" in data && typeof data["change-template"] != "string" || "pr-template" in data && typeof data["pr-template"] != "string" || "commit-template" in data && typeof data["commit-template"] != "string" || "change-author-template" in data && typeof data["change-author-template"] != "string" || "change-authors-separator" in data && typeof data["change-authors-separator"] != "string" || "change-authors-final-separator" in data && typeof data["change-authors-final-separator"] != "string" || "change-title-escapes" in data && typeof data["change-title-escapes"] != "string" || "change-body-escapes" in data && typeof data["change-body-escapes"] != "string" || "no-changes-template" in data && typeof data["no-changes-template"] != "string" || "version-template" in data && typeof data["version-template"] != "string" || "name-template" in data && typeof data["name-template"] != "string" || "tag-prefix" in data && typeof data["tag-prefix"] != "string" || "tag-template" in data && typeof data["tag-template"] != "string" || "new-contributor-template" in data && typeof data["new-contributor-template"] != "string" || "no-new-contributor-template" in data && typeof data["no-new-contributor-template"] != "string" || "no-contributors-template" in data && typeof data["no-contributors-template"] != "string" || "sort-by" in data && data["sort-by"] !== "date" && data["sort-by"] !== "title" || "sort-direction" in data && data["sort-direction"] !== "ascending" && data["sort-direction"] !== "descending" || "exclude-labels" in data && !intersectionrha7g01v95v9iAllows(data["exclude-labels"]) || "include-labels" in data && !intersectionrha7g01v95v9iAllows(data["include-labels"]) || "include-paths" in data && !intersectionrha7g01v95v9iAllows(data["include-paths"]) || "exclude-paths" in data && !intersectionrha7g01v95v9iAllows(data["exclude-paths"]) || "exclude-contributors" in data && !intersectionrha7g01v95v9iAllows(data["exclude-contributors"]) || "replacers" in data && !intersection1mzp2wk1ku2rhvAllows(data.replacers) || "group-changes" in data && !intersection1orb00o0wqud35Allows(data["group-changes"]) || "categories" in data && !intersection1buz7j0jkw6q4Allows(data.categories) || "version-resolver" in data && !intersection9jcrzl0tg3atzAllows(data["version-resolver"]) || "category-template" in data && typeof data["category-template"] != "string" || "template" in data && typeof data.template != "string" || "latest" in data && !union1k1fv9g0ordwelAllows(data.latest) || "prerelease" in data && !union70lvwf156dqqyAllows(data.prerelease) || "prerelease-identifier" in data && typeof data["prerelease-identifier"] != "string" || "include-pre-releases" in data && !union70lvwf156dqqyAllows(data["include-pre-releases"]) || "commitish" in data && typeof data.commitish != "string" || "header" in data && typeof data.header != "string" || "footer" in data && typeof data.footer != "string" || "filter-by-range" in data && typeof data["filter-by-range"] != "string"), structure15dggfs1l2jsdnTransform = (data, ctx) => {
		let errN = ctx.errN, out = data, value0 = data.categories, transformed0 = value0;
		"categories" in data && (transformed0 = intersection1buz7j0jkw6q4Transform(value0)), transformed0 !== value0 && (typeof transformed0 == "function" && transformed0 instanceof intersection1l1qkpj1mj98laR4 ? intersection1l1qkpj1mj98laR5(ctx, transformed0, "categories") : (out = intersection1l1qkpj1mj98laR6(data), intersection1l1qkpj1mj98laR7(out, "categories", transformed0)));
		let value1 = data["version-resolver"], transformed1 = value1;
		"version-resolver" in data && (transformed1 = intersection9jcrzl0tg3atzTransform(value1)), transformed1 !== value1 && (typeof transformed1 == "function" && transformed1 instanceof intersection1l1qkpj1mj98laR4 ? intersection1l1qkpj1mj98laR5(ctx, transformed1, "version-resolver") : (out === data && (out = intersection1l1qkpj1mj98laR6(data)), intersection1l1qkpj1mj98laR7(out, "version-resolver", transformed1)));
		let value2 = data.latest, transformed2 = value2;
		"latest" in data && (ctx.path.push("latest"), transformed2 = union1k1fv9g0ordwelTransform(value2, ctx), ctx.path.pop()), Object.is(transformed2, value2) || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), intersection1l1qkpj1mj98laR7(out, "latest", transformed2));
		let value3 = data.prerelease, transformed3 = value3;
		"prerelease" in data && (ctx.path.push("prerelease"), transformed3 = union70lvwf156dqqyTransform(value3, ctx), ctx.path.pop()), Object.is(transformed3, value3) || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), intersection1l1qkpj1mj98laR7(out, "prerelease", transformed3));
		let value4 = data["include-pre-releases"], transformed4 = value4;
		if ("include-pre-releases" in data && (ctx.path.push("include-pre-releases"), transformed4 = union70lvwf156dqqyTransform(value4, ctx), ctx.path.pop()), Object.is(transformed4, value4) || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), intersection1l1qkpj1mj98laR7(out, "include-pre-releases", transformed4)), ctx.errN > errN) return data;
		if ("include-commits" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["include-commits"] = !1), "change-template" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["change-template"] = "* $CHANGE_TITLE ($CHANGE_REFERENCE) $CHANGE_AUTHORS"), "change-author-template" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["change-author-template"] = "$AUTHOR_MENTION"), "change-authors-exclude-bots" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["change-authors-exclude-bots"] = !1), "change-authors-separator" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["change-authors-separator"] = ", "), "no-changes-template" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["no-changes-template"] = "* No changes"), "version-template" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["version-template"] = "$MAJOR.$MINOR.$PATCH$PRERELEASE"), !("exclude-labels" in data)) {
			out === data && (out = intersection1l1qkpj1mj98laR6(data));
			let defaulted = intersection1l1qkpj1mj98laR8(out);
			defaulted !== out && intersection1l1qkpj1mj98laR5(ctx, defaulted);
		}
		if (!("include-labels" in data)) {
			out === data && (out = intersection1l1qkpj1mj98laR6(data));
			let defaulted = intersection1l1qkpj1mj98laR9(out);
			defaulted !== out && intersection1l1qkpj1mj98laR5(ctx, defaulted);
		}
		if (!("include-paths" in data)) {
			out === data && (out = intersection1l1qkpj1mj98laR6(data));
			let defaulted = intersection1l1qkpj1mj98laR10(out);
			defaulted !== out && intersection1l1qkpj1mj98laR5(ctx, defaulted);
		}
		if (!("exclude-paths" in data)) {
			out === data && (out = intersection1l1qkpj1mj98laR6(data));
			let defaulted = intersection1l1qkpj1mj98laR11(out);
			defaulted !== out && intersection1l1qkpj1mj98laR5(ctx, defaulted);
		}
		if (!("exclude-contributors" in data)) {
			out === data && (out = intersection1l1qkpj1mj98laR6(data));
			let defaulted = intersection1l1qkpj1mj98laR12(out);
			defaulted !== out && intersection1l1qkpj1mj98laR5(ctx, defaulted);
		}
		if ("new-contributor-template" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["new-contributor-template"] = "* $AUTHOR_MENTION made their first contribution in $CHANGE_REFERENCE"), "no-new-contributor-template" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["no-new-contributor-template"] = "* No new contributors"), "no-contributors-template" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["no-contributors-template"] = "No contributors"), "sort-by" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["sort-by"] = "date"), "sort-direction" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["sort-direction"] = "descending"), "filter-by-commitish" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["filter-by-commitish"] = !1), "pull-request-limit" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["pull-request-limit"] = 5), "history-limit" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["history-limit"] = 15), !("replacers" in data)) {
			out === data && (out = intersection1l1qkpj1mj98laR6(data));
			let defaulted = intersection1l1qkpj1mj98laR13(out);
			defaulted !== out && intersection1l1qkpj1mj98laR5(ctx, defaulted);
		}
		if (!("group-changes" in data)) {
			out === data && (out = intersection1l1qkpj1mj98laR6(data));
			let defaulted = intersection1l1qkpj1mj98laR14(out);
			defaulted !== out && intersection1l1qkpj1mj98laR5(ctx, defaulted);
		}
		if (!("categories" in data)) {
			out === data && (out = intersection1l1qkpj1mj98laR6(data));
			let defaulted = intersection1l1qkpj1mj98laR15(out);
			defaulted !== out && intersection1l1qkpj1mj98laR5(ctx, defaulted);
		}
		if (!("version-resolver" in data)) {
			out === data && (out = intersection1l1qkpj1mj98laR6(data));
			let defaulted = intersection1l1qkpj1mj98laR16(out);
			defaulted !== out && intersection1l1qkpj1mj98laR5(ctx, defaulted);
		}
		return "category-template" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out["category-template"] = "## $TITLE"), "template" in data || (out === data && (out = intersection1l1qkpj1mj98laR6(data)), out.template = ""), ctx.errN > errN ? data : (out !== data && intersection1l1qkpj1mj98laR17(out, data, "include-commits", "change-template", "pr-template", "commit-template", "change-author-template", "change-authors-exclude-bots", "change-authors-separator", "change-authors-final-separator", "change-title-escapes", "change-body-escapes", "no-changes-template", "version-template", "name-template", "tag-prefix", "tag-template", "exclude-labels", "include-labels", "include-paths", "exclude-paths", "exclude-contributors", "new-contributor-template", "no-new-contributor-template", "no-contributors-template", "sort-by", "sort-direction", "filter-by-commitish", "pull-request-limit", "history-limit", "replacers", "group-changes", "categories", "version-resolver", "category-template", "template", "latest", "prerelease", "prerelease-identifier", "include-pre-releases", "commitish", "header", "footer", "filter-by-range"), out);
	}, optional1kw0fjp1xbkcu9Apply = (data, ctx) => {
		if ("categories" in data) {
			if (ctx.path.push("categories"), intersection1l1qkpj1mj98laR18(ctx) && intersection1buz7j0jkw6q4Allows(data.categories, ctx)) intersection1l1qkpj1mj98laR19(ctx, intersection1buz7j0jkw6q4Transform(data.categories, ctx));
			else if (!intersection1buz7j0jkw6q4Apply(data.categories, ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		}
		return !0;
	}, optional1c03o8h0mk3044Apply = (data, ctx) => {
		if ("version-resolver" in data) {
			if (ctx.path.push("version-resolver"), intersection1l1qkpj1mj98laR18(ctx) && intersection9jcrzl0tg3atzAllows(data["version-resolver"], ctx)) intersection1l1qkpj1mj98laR19(ctx, intersection9jcrzl0tg3atzTransform(data["version-resolver"], ctx));
			else if (!intersection9jcrzl0tg3atzApply(data["version-resolver"], ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		}
		return !0;
	}, optionall0rmd407ruvmzApply = (data, ctx) => {
		if ("latest" in data) {
			if (ctx.path.push("latest"), intersection1l1qkpj1mj98laR18(ctx) && union1k1fv9g0ordwelAllows(data.latest, ctx)) intersection1l1qkpj1mj98laR19(ctx, union1k1fv9g0ordwelTransform(data.latest, ctx));
			else if (!union1k1fv9g0ordwelApply(data.latest, ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		}
		return !0;
	}, optionalj9fxvx0y3q7gkApply = (data, ctx) => {
		if ("prerelease" in data) {
			if (ctx.path.push("prerelease"), intersection1l1qkpj1mj98laR18(ctx) && union70lvwf156dqqyAllows(data.prerelease, ctx)) intersection1l1qkpj1mj98laR19(ctx, union70lvwf156dqqyTransform(data.prerelease, ctx));
			else if (!union70lvwf156dqqyApply(data.prerelease, ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		}
		return !0;
	}, optional1dey0ae06icf19Apply = (data, ctx) => {
		if ("include-pre-releases" in data) {
			if (ctx.path.push("include-pre-releases"), intersection1l1qkpj1mj98laR18(ctx) && union70lvwf156dqqyAllows(data["include-pre-releases"], ctx)) intersection1l1qkpj1mj98laR19(ctx, union70lvwf156dqqyTransform(data["include-pre-releases"], ctx));
			else if (!union70lvwf156dqqyApply(data["include-pre-releases"], ctx)) return ctx.path.pop(), !1;
			ctx.path.pop();
		}
		return !0;
	}, predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
		let errN = ctx.errN;
		return !intersection1l1qkpj1mj98laR0(data, ctx) && ctx.errN === errN ? !failsAt(ctx, intersection1l1qkpj1mj98laR20, data) : !ctx.failFast || ctx.errN === errN;
	};
	return [
		intersection1l1qkpj1mj98laAllows,
		intersection1l1qkpj1mj98laApply,
		structure15dggfs1l2jsdnTransform
	];
}, apply106evgj07p5a3x = (node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, applyq6q0ur0nl1sss = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$2 = TransformErrors) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let result = tTransform(data);
	if (result !== data && typeof result == "function" && result instanceof TransformErrors$2) {
		let ctx = new Traversal(data, runtimeConfig);
		return addMorphErrs(ctx, result), ctx.fin(onFail);
	}
	return result;
}, applyo3lozd0epudhm = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$1 = TransformErrors) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let result = tTransform(data);
	if (result !== data && typeof result == "function" && result instanceof TransformErrors$1) {
		let ctx = new Traversal(data, runtimeConfig);
		return addMorphErrs(ctx, result), ctx.fin(onFail);
	}
	return result;
}, interned0 = {}, interned1 = {}, interned2 = {}, interned4 = {}, interned6 = {}, factory0 = (p0) => (checkHeld(p0), internIn(interned0, [], () => {
	let shape0 = {}, traversals0 = localplp86m0247trv(intersection5et56k08qt8is, intersectionovbqhc0t5nbks, unionmzsp1a11bklze, hole1rmk9hu1qbyv9h, silentCtx, copyOf, (data, ctx) => default0(data, ctx), (data, ctx) => default1(data, ctx), keepOwn, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
	freeze(assign(shape0, {
		tfs: !0,
		reportsPred: !0,
		tApply: traversals0[1],
		tTransform: traversals0[2],
		allows: traversals0[0]
	}));
	let validator0 = create1qlp00v14uo0jp(apply1v5ctub0djtycx, shape0), validator1 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows), default0 = computeDefaultValueMorph("types", validator1, emptyCollectionDefaults["[]"], {}, !0), default1 = computeDefaultValueMorph("scopes", validator1, emptyCollectionDefaults["[]"], {}, !0);
	return validator0;
})), factory1 = (p0, p1) => (checkHeld(p0), checkHeld(p1), internIn(interned1, [], () => {
	let shape0 = {}, traversals2 = localnw0tun14iovf8(localc2dk8i02vrybz(localplp86m0247trv(intersection5et56k08qt8is, intersectionovbqhc0t5nbks, unionmzsp1a11bklze, hole1rmk9hu1qbyv9h, silentCtx, copyOf, (data, ctx) => default0(data, ctx), (data, ctx) => default1(data, ctx), keepOwn, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h }))), unitm6wbtp15ljksq), intersection5et56k08qt8is, intersectionovbqhc0t5nbks, union1pryo3f00kvto7, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, copyOf, setOwnValue, (data, ctx) => default2(data, ctx), (data, ctx) => default3(data, ctx), keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
	freeze(assign(shape0, {
		tfs: !0,
		reportsPred: !0,
		tApply: traversals2[1],
		tTransform: traversals2[2],
		allows: traversals2[0]
	}));
	let validator0 = create1qlp00v14uo0jp(apply1v5ctub0djtycx, shape0), validator1 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows), default0 = computeDefaultValueMorph("types", validator1, emptyCollectionDefaults["[]"], {}, !0), default1 = computeDefaultValueMorph("scopes", validator1, emptyCollectionDefaults["[]"], {}, !0), default2 = computeDefaultValueMorph("labels", validator1, emptyCollectionDefaults["[]"], {}, !0), default3 = computeDefaultValueMorph("paths", validator1, emptyCollectionDefaults["[]"], {}, !0);
	return validator0;
})), factory2 = (p0, p1) => (checkHeld(p0), checkHeld(p1), internIn(interned2, [], () => {
	let shape0 = {}, traversals3 = local2nhopt0f9egf2(localnw0tun14iovf8(localc2dk8i02vrybz(localplp86m0247trv(intersection5et56k08qt8is, intersectionovbqhc0t5nbks, unionmzsp1a11bklze, hole1rmk9hu1qbyv9h, silentCtx, copyOf, (data, ctx) => default0(data, ctx), (data, ctx) => default1(data, ctx), keepOwn, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h }))), unitm6wbtp15ljksq), intersection5et56k08qt8is, intersectionovbqhc0t5nbks, union1pryo3f00kvto7, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, copyOf, setOwnValue, (data, ctx) => default2(data, ctx), (data, ctx) => default3(data, ctx), keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h }))), transformsValid, transformedInApply, copyOf, TransformErrors);
	freeze(assign(shape0, {
		tfs: !0,
		reportsPred: !0,
		tApply: traversals3[1],
		tTransform: traversals3[2],
		allows: traversals3[0]
	}));
	let validator0 = create1qlp00v14uo0jp(apply1v5ctub0djtycx, shape0), validator1 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows), default0 = computeDefaultValueMorph("types", validator1, emptyCollectionDefaults["[]"], {}, !0), default1 = computeDefaultValueMorph("scopes", validator1, emptyCollectionDefaults["[]"], {}, !0), default2 = computeDefaultValueMorph("labels", validator1, emptyCollectionDefaults["[]"], {}, !0), default3 = computeDefaultValueMorph("paths", validator1, emptyCollectionDefaults["[]"], {}, !0);
	return validator0;
})), factory4 = (p0, p1, p2) => (function() {
	return holepak33s1q8cc7f = arguments[0], !0;
}(p2), checkHeld(p0), checkHeld(p1), internIn(interned4, [], () => {
	let shape0 = {}, traversals0 = local141coj408bidnr(intersectionwve2cq1v1laqo, intersection5et56k08qt8is, intersectionovbqhc0t5nbks, morphen7ku20ozzyr5, union1e85a5u0imqz4s, unionmzsp1a11bklze, union1pgndel0gv93rh, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, copyOf, setOwnValue, (data, ctx) => default0(data, ctx), default1c6bku812p9s93, keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
	freeze(assign(shape0, {
		tfs: !0,
		reportsPred: !0,
		tApply: traversals0[1],
		tTransform: traversals0[2],
		allows: traversals0[0]
	}));
	let validator0 = create1qlp00v14uo0jp(apply1v5ctub0djtycx, shape0), validator4 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows), default0 = computeDefaultValueMorph("labels", validator4, emptyCollectionDefaults["[]"], {}, !0);
	return validator0;
})), factory6 = (p0, p1, p2, p3, p4, p5, p6, p7) => (function() {
	return hole1bvjce31ffwro5 = arguments[0], !0;
}(p1), function() {
	return hole163497k0ifc9d1 = arguments[0], !0;
}(p2), function() {
	return holemy4wbl1lytj4a = arguments[0], !0;
}(p4), function() {
	return holerimbjp0hlx5p3 = arguments[0], !0;
}(p6), checkHeld(p0), checkHeld(p3), checkHeld(p5), checkFacts(describeShape(p7), "an object with keys latest?, prerelease?, prerelease-identifier?, include-pre-releases?, commitish?, header?, footer?, filter-by-range?"), checkInput(p7["prerelease-identifier?"], "string"), checkInput(p7["commitish?"], "string"), checkInput(p7["header?"], "string"), checkInput(p7["footer?"], "string"), checkInput(p7["filter-by-range?"], "string"), internIn(interned6, [], () => {
	let shape0 = {}, shape1 = {}, traversals1 = local16ofy8z0bj9p6l(local141coj408bidnr(intersectionwve2cq1v1laqo, intersection5et56k08qt8is, intersectionovbqhc0t5nbks, morphen7ku20ozzyr5, union1e85a5u0imqz4s, unionmzsp1a11bklze, union1pgndel0gv93rh, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, copyOf, setOwnValue, (data, ctx) => default0(data, ctx), default1c6bku812p9s93, keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h }))), transformsValid, transformedInApply, copyOf, TransformErrors), traversals2 = local17r7ivu02k2ekl(intersectionjwoce80uu70f1, intersectionrha7g01v95v9i, intersection1mzp2wk1ku2rhv, intersection1orb00o0wqud35, traversals1, intersection9jcrzl0tg3atz, union1k1fv9g0ordwel, union70lvwf156dqqy, unionmzsp1a11bklze, unionfefm5c1qr4l32, union2an7911ydl9nm, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, addMorphErrs, copyOf, setOwnValue, (data, ctx) => default1(data, ctx), (data, ctx) => default2(data, ctx), (data, ctx) => default3(data, ctx), (data, ctx) => default4(data, ctx), (data, ctx) => default5(data, ctx), default17bewnx1wsbzt6, defaultsp7jf10ml5zv5, (data, ctx) => default6(data, ctx), default1kmxvrc1e04pit, keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
	local16ofy8z0bj9p6l(local141coj408bidnr(intersectionwve2cq1v1laqo, intersection5et56k08qt8is, intersectionovbqhc0t5nbks, morphen7ku20ozzyr5, union1e85a5u0imqz4s, unionmzsp1a11bklze, union1pgndel0gv93rh, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, copyOf, setOwnValue, (data, ctx) => default0(data, ctx), default1c6bku812p9s93, keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h }))), transformsValid, transformedInApply, copyOf, TransformErrors), freeze(assign(shape0, {
		tfs: !0,
		reportsPred: !0,
		tApply: traversals2[1],
		tTransform: traversals2[2],
		allows: traversals2[0]
	})), freeze(assign(shape1, {
		tfs: !0,
		reportsPred: !0,
		tApply: traversals1[1],
		tTransform: traversals1[2],
		allows: traversals1[0]
	}));
	let validator0 = create1qlp00v14uo0jp(apply106evgj07p5a3x, shape0), validator4 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows), validator8 = create1qjpmal167q2ol(applyq6q0ur0nl1sss, shape1), validator11 = createg8kf581qpoa61(intersectionrha7g01v95v9iAllows), default0 = computeDefaultValueMorph("labels", validator4, emptyCollectionDefaults["[]"], {}, !0), default1 = computeDefaultValueMorph("exclude-labels", validator11, emptyCollectionDefaults["[]"], {}, !0), default2 = computeDefaultValueMorph("include-labels", validator11, emptyCollectionDefaults["[]"], {}, !0), default3 = computeDefaultValueMorph("include-paths", validator11, emptyCollectionDefaults["[]"], {}, !0), default4 = computeDefaultValueMorph("exclude-paths", validator11, emptyCollectionDefaults["[]"], {}, !0), default5 = computeDefaultValueMorph("exclude-contributors", validator11, emptyCollectionDefaults["[]"], {}, !0), default6 = computeDefaultValueMorph("categories", validator8, holemy4wbl1lytj4a, {
		alters: !0,
		tfs: !0
	}, !0);
	return validator0;
})), changeConditionSchema = factory1(plainObject, factory0(plainObject)), changeConditionArraySchema = factory2(changeConditionSchema, plainObject), whenSchema = held(create1qlp00v14uo0jp(apply12ytkfv06fruvj, morphen7ku20ozzyr5Node), function() {
	return hole1ge47oz0d9dxrx = arguments[0], !0;
}((value) => Array.isArray(value) ? changeConditionArraySchema(value) : changeConditionSchema(value))), changeConditionSchemaDefaults = {
	labels: [],
	"labels-mode": "any",
	paths: [],
	"paths-mode": "any"
}, categorySchema = factory4(plainObject, whenSchema, () => []), categorySchemaDefaults = {
	type: "changelog",
	exclusive: !1,
	"collapse-after": -1,
	"semver-increment": "patch",
	labels: [],
	when: []
}, versionResolverSchema = held(create1qlp00v14uo0jp(applyo3lozd0epudhm, intersection9jcrzl0tg3atzNode), plainObject, function() {
	return hole13hi14i0se3l62 = arguments[0], !0;
}(() => ({ labels: [] })), function() {
	return holen69ooq1k2cfhu = arguments[0], !0;
}(() => ({ labels: [] })), function() {
	return hole105k54p1lhm7oa = arguments[0], !0;
}(() => ({ labels: [] }))), defaultVersionResolver = () => ({
	major: { labels: [] },
	minor: { labels: [] },
	patch: { labels: [] },
	default: "patch"
}), versionResolverDefaults = defaultVersionResolver(), configSchema = factory6(plainObject, () => [], () => [], categorySchema, () => [], versionResolverSchema, defaultVersionResolver, commonConfigDefinition), LETTER_DASH_NUMBER = "[a-zA-Z0-9-]", NUMERIC_IDENTIFIER = String.raw`0|[1-9]\d*`, NUMERIC_IDENTIFIER_LOOSE = String.raw`\d+`, NON_NUMERIC_IDENTIFIER = String.raw`\d*[a-zA-Z-]${LETTER_DASH_NUMBER}*`, MAIN_VERSION = String.raw`(${NUMERIC_IDENTIFIER})\.(${NUMERIC_IDENTIFIER})\.(${NUMERIC_IDENTIFIER})`, MAIN_VERSION_LOOSE = String.raw`(${NUMERIC_IDENTIFIER_LOOSE})\.(${NUMERIC_IDENTIFIER_LOOSE})\.(${NUMERIC_IDENTIFIER_LOOSE})`, PRERELEASE_IDENTIFIER = `(?:${NON_NUMERIC_IDENTIFIER}|${NUMERIC_IDENTIFIER})`, PRERELEASE_IDENTIFIER_LOOSE = `(?:${NON_NUMERIC_IDENTIFIER}|${NUMERIC_IDENTIFIER_LOOSE})`, PRERELEASE = String.raw`(?:-(${PRERELEASE_IDENTIFIER}(?:\.${PRERELEASE_IDENTIFIER})*))`, PRERELEASE_LOOSE = String.raw`(?:-?(${PRERELEASE_IDENTIFIER_LOOSE}(?:\.${PRERELEASE_IDENTIFIER_LOOSE})*))`, BUILD_IDENTIFIER = `${LETTER_DASH_NUMBER}+`, BUILD = String.raw`(?:\+(${BUILD_IDENTIFIER}(?:\.${BUILD_IDENTIFIER})*))`, FULL_PLAIN = `v?${MAIN_VERSION}${PRERELEASE}?${BUILD}?`, LOOSE_PLAIN = String.raw`[v=\s]*${MAIN_VERSION_LOOSE}${PRERELEASE_LOOSE}?${BUILD}?`, GREATER_LESS_THAN = "((?:<|>)?=?)", XRANGE_IDENTIFIER = String.raw`${NUMERIC_IDENTIFIER}|x|X|\*`, XRANGE_IDENTIFIER_LOOSE = String.raw`${NUMERIC_IDENTIFIER_LOOSE}|x|X|\*`, XRANGE_PLAIN = String.raw`[v=\s]*(${XRANGE_IDENTIFIER})(?:\.(${XRANGE_IDENTIFIER})(?:\.(${XRANGE_IDENTIFIER})(?:${PRERELEASE})?${BUILD}?)?)?`, XRANGE_PLAIN_LOOSE = String.raw`[v=\s]*(${XRANGE_IDENTIFIER_LOOSE})(?:\.(${XRANGE_IDENTIFIER_LOOSE})(?:\.(${XRANGE_IDENTIFIER_LOOSE})(?:${PRERELEASE_LOOSE})?${BUILD}?)?)?`, LONE_TILDE = "(?:~>?)", LONE_CARET = String.raw`(?:\^)`, COERCE_PLAIN = String.raw`(^|[^\d])(\d{1,${16}})(?:\.(\d{1,${16}}))?(?:\.(\d{1,${16}}))?`, COERCE = String.raw`${COERCE_PLAIN}(?:$|[^\d])`, COERCE_FULL = String.raw`${COERCE_PLAIN}(?:${PRERELEASE})?(?:${BUILD})?(?:$|[^\d])`;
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
// packages/core/src/config/parse-categories.ts
var categoryMigrationDocumentationUrl = "https://github.com/release-drafter/release-drafter/pull/1558", withMigrationDocumentationLink = (message) => `${message} Migration documentation: ${categoryMigrationDocumentationUrl}`, normalizeConventional = (conventional, logger) => {
	if (conventional) return conventional === !0 ? {
		types: [],
		scopes: [],
		breaking: void 0
	} : (Object.keys(conventional).length === 0 && logger.warning("Use 'conventional: true' instead of 'conventional: {}' to match any conventional title."), {
		types: [...conventional.types || [], ...conventional.type ? [conventional.type] : []],
		scopes: [...conventional.scopes || [], ...conventional.scope ? [conventional.scope] : []],
		breaking: conventional.breaking
	});
};
function parseCategories(categories, deprecatedConfig, logger) {
	let parsedCategories = structuredClone(categories.categories).map((cat) => {
		let { labels, label, when: _when, "collapse-after": rawCollapseAfter, "semver-increment": rawSemverIncrement, exclusive: rawExclusive, title, ..._cat } = cat, collapseAfter = rawCollapseAfter ?? categorySchemaDefaults["collapse-after"], semverIncrement = rawSemverIncrement ?? categorySchemaDefaults["semver-increment"], exclusive = rawExclusive ?? categorySchemaDefaults.exclusive, deprecatedLabels = [...labels || [], ...label ? [label] : []];
		deprecatedLabels.length > 0 && logger.warning(withMigrationDocumentationLink(`Use of deprecated 'categories[*].label' or 'categories[*].labels' field detected${title ? ` on category "${title}"` : ""}. Please migrate. This field will be removed in a future release. To migrate, move the labels into the category's 'when' condition.`));
		let parsedWhenConditions = (_when === void 0 ? deprecatedLabels.length > 0 ? [{}] : [] : Array.isArray(_when) ? _when.length > 0 || deprecatedLabels.length === 0 ? _when : [{}] : [_when]).map((condition) => {
			let { path, label, conventional, ..._cond } = condition, normalizedConventional = normalizeConventional(conventional, logger);
			return {
				..._cond,
				"labels-mode": condition["labels-mode"] ?? changeConditionSchemaDefaults["labels-mode"],
				"paths-mode": condition["paths-mode"] ?? changeConditionSchemaDefaults["paths-mode"],
				paths: [...condition.paths || [], ...path ? [path] : []],
				labels: [
					...deprecatedLabels,
					...condition.labels || [],
					...label ? [label] : []
				],
				...normalizedConventional ? { conventional: normalizedConventional } : {}
			};
		}).filter((condition) => condition.paths.length > 0 || condition.labels.length > 0 || !!condition.conventional), categoryType = _cat.type ?? categorySchemaDefaults.type;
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
	if ((deprecatedConfig["exclude-labels"] && deprecatedConfig["exclude-labels"].length > 0 || deprecatedConfig["exclude-paths"] && deprecatedConfig["exclude-paths"].length > 0) && logger.warning(withMigrationDocumentationLink("Use of deprecated 'exclude-labels' or 'exclude-paths' field detected. Please migrate. This field will be removed in a future release. To migrate, add the correspoding labels or paths to a 'type: \"pre-exclude\"' category.")), deprecatedConfig["exclude-labels"] && deprecatedConfig["exclude-labels"].length > 0 || deprecatedConfig["exclude-paths"] && deprecatedConfig["exclude-paths"].length > 0) {
		if (parsedCategories.findIndex((cat) => cat.type === "pre-exclude") !== -1) throw Error("A 'pre-exclude' category already exists. Cannot migrate deprecated exclude-labels field. Please either remove the deprecated field or remove the existing 'pre-exclude' category to resolve this conflict.");
		parsedCategories.push({
			type: "pre-exclude",
			when: [{
				labels: deprecatedConfig["exclude-labels"] || [],
				"labels-mode": "any",
				paths: deprecatedConfig["exclude-paths"] || [],
				"paths-mode": "any"
			}]
		});
	}
	if (deprecatedConfig["include-labels"] && deprecatedConfig["include-labels"].length > 0 || deprecatedConfig["include-paths"] && deprecatedConfig["include-paths"].length > 0) {
		if (logger.warning(withMigrationDocumentationLink("Use of deprecated 'include-labels' or 'include-paths' field detected. Please migrate. This field will be removed in a future release. To migrate, add the correspoding labels or paths to a 'type: \"pre-include\"' category.")), parsedCategories.findIndex((cat) => cat.type === "pre-include") !== -1) throw Error("A 'pre-include' category already exists. Cannot migrate deprecated include-labels or include-paths fields. Please either remove the deprecated fields or remove the existing 'pre-include' category to resolve this conflict.");
		parsedCategories.push({
			type: "pre-include",
			when: [{
				labels: deprecatedConfig["include-labels"] || [],
				"labels-mode": "any",
				paths: deprecatedConfig["include-paths"] || [],
				"paths-mode": "any"
			}]
		});
	}
	if (deprecatedConfig["version-resolver"].default !== versionResolverDefaults.default) {
		if (logger.warning(withMigrationDocumentationLink(`Use of deprecated 'version-resolver.default' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: "${deprecatedConfig["version-resolver"].default}"' to 'type: changelog' category with no 'when' condition (uncategorized changes), or move the default resolver to a new category with type 'version-resolver' and 'semver-increment' set to "${deprecatedConfig["version-resolver"].default}" - also without 'when' conditions.`)), parsedCategories.findIndex((cat) => cat.type === "version-resolver" && cat.when.length === 0) !== -1) throw Error("A 'version-resolver' category with no 'when' condition already exists. Cannot migrate deprecated 'version-resolver.default' field. Please either remove the deprecated field or remove the existing 'version-resolver' category to resolve this conflict.");
		parsedCategories.push({
			type: "version-resolver",
			"semver-increment": deprecatedConfig["version-resolver"].default,
			when: [],
			exclusive: !1
		});
	}
	return deprecatedConfig["version-resolver"].major.labels.length > 0 && (logger.warning(withMigrationDocumentationLink("Use of deprecated 'version-resolver.major.labels' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: \"major\"' to a pre-existing 'type: changelog' category, or move the labels from 'version-resolver.major.labels' to a new category with type 'version-resolver' and 'semver-increment' set to 'major'.")), parsedCategories.push({
		type: "version-resolver",
		"semver-increment": "major",
		when: [{
			labels: deprecatedConfig["version-resolver"].major.labels || [],
			"labels-mode": "any",
			paths: [],
			"paths-mode": "any"
		}],
		exclusive: !1
	})), deprecatedConfig["version-resolver"].minor.labels.length > 0 && (logger.warning(withMigrationDocumentationLink("Use of deprecated 'version-resolver.minor.labels' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: \"minor\"' to a pre-existing 'type: changelog' category, or move the labels from 'version-resolver.minor.labels' to a new category with type 'version-resolver' and 'semver-increment' set to 'minor'.")), parsedCategories.push({
		type: "version-resolver",
		"semver-increment": "minor",
		when: [{
			labels: deprecatedConfig["version-resolver"].minor.labels || [],
			"labels-mode": "any",
			paths: [],
			"paths-mode": "any"
		}],
		exclusive: !1
	})), deprecatedConfig["version-resolver"].patch.labels.length > 0 && (logger.warning(withMigrationDocumentationLink("Use of deprecated 'version-resolver.patch.labels' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: \"patch\"' to a pre-existing 'type: changelog' category, or move the labels from 'version-resolver.patch.labels' to a new category with type 'version-resolver' and 'semver-increment' set to 'patch'.")), parsedCategories.push({
		type: "version-resolver",
		"semver-increment": "patch",
		when: [{
			labels: deprecatedConfig["version-resolver"].patch.labels || [],
			"labels-mode": "any",
			paths: [],
			"paths-mode": "any"
		}],
		exclusive: !1
	})), parsedCategories;
}
// packages/core/src/config/parse-group-changes.ts
var templatableName = /^[A-Za-z_]+$/, isGroupName = (name) => /^group(_|$)/i.test(name), parseGroupChanges = (params) => {
	let { groupChanges, logger } = params;
	return groupChanges.flatMap((groupChange) => {
		let pattern;
		try {
			let converted = stringToRegex(groupChange.pattern);
			pattern = new RegExp(converted.source, converted.flags.replace(/[gy]/g, ""));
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
	let { config: originalConfig, input, defaultCommitish, logger } = params, { "exclude-labels": excludeLabels, "include-labels": includeLabels, "include-paths": includePaths, "exclude-paths": excludePaths, "version-resolver": versionResolver, ...config } = structuredClone(originalConfig), deprecatedCategoryConfig = {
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
	applyStringOverride(config, input, "commitish", logger), applyStringOverride(config, input, "header", logger), applyStringOverride(config, input, "footer", logger), applyStringOverride(config, input, "prerelease-identifier", logger), applyBooleanOverride(config, input, "prerelease", logger), applyBooleanOverride(config, input, "include-pre-releases", logger), applyLatestOverride(config, input, logger), applyStringOverride(config, input, "filter-by-range", logger), applyReleaseModeOverrides(config, input, logger);
}, applyLatestOverride = (config, input, logger) => {
	let inputValue = input.latest;
	if (inputValue === void 0) return;
	let configValue = config.latest;
	configValue !== void 0 && configValue !== inputValue && logger.info(`Input's latest "${inputValue}" overrides config's latest "${configValue}"`), config.latest = inputValue;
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
		"commit-template"
	]) {
		let template = parsedConfig[key];
		if (!template) continue;
		let legacyVariables = [...template.matchAll(/\$(?:CATEGORY|TITLE|NUMBERS|NUMBER|AUTHORS|AUTHOR|AUTHOR_URL|BODY|URL|BASE_REF_NAME|HEAD_REF_NAME)\b/g)].map(([variable]) => variable);
		if (legacyVariables.length > 0) throw Error(`'${key}' uses variables removed from change-entry templates: ${[...new Set(legacyVariables)].join(", ")}. Use the namespaced $CHANGE_* variables, plus $PR_* in 'pr-template' or $COMMIT_* in 'commit-template'.`);
	}
	let legacyNewContributorVariables = [...parsedConfig["new-contributor-template"].matchAll(/\$(?:NUMBER|URL)\b/g)].map(([variable]) => variable);
	if (legacyNewContributorVariables.length > 0) throw Error(`'new-contributor-template' uses removed variables: ${[...new Set(legacyNewContributorVariables)].join(", ")}. Use $CHANGE_REFERENCE or $CHANGE_URL instead.`);
}, getReleaseDrafterConfig = async (configName, currentContext, token) => {
	let { config, contexts } = await composeConfigGet(configName, currentContext, token);
	contexts.forEach(({ filepath, ref, repo, scheme }) => {
		let remotePath = `${repo.owner}/${repo.repo}/${filepath}${ref ? `@${ref}` : ""}`, location = scheme === "file" ? `locally from "${filepath}"` : `from "${remotePath}"${ref ? "" : " on the default branch"}`;
		info(`Config fetched ${location}.`);
	});
	let result = configSchema(config);
	if (result instanceof Issues) throw new ConfigError(`Invalid Release Drafter config composed from ${contexts.map(describeConfigTarget).join(", ")}:
${result.summary}`, contexts, void 0, { cause: new ThrownIssues(result) });
	return result;
};
export { changeDate as C, commitAuthors as D, commitAuthorKey as E, splitCommitMessage as O, needsPullRequestChangedFiles as S, changeTitle as T, evaluateCategories as _, COERCE as a, getVersionResolverCategories as b, PRERELEASE_LOOSE as c, formatFullVersion as d, parse as f, create1qjpmal167q2ol as g, intersectionjwoce80uu70f1Allows as h, satisfies as i, compareIdentifiers as l, tryParse as m, mergeInputAndConfig as n, COERCE_FULL as o, safeRegex as p, normalizeRange as r, PRERELEASE as s, getReleaseDrafterConfig as t, formatComparableVersion as u, filterChangesByPreCategories as v, changeForCategory as w, matchesCategoryCondition as x, getChangelogCategories as y };
