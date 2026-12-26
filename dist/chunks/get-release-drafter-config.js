import { $ as internIn, C as plainObject, Ct as $, D as union1k1fv9g0ordwel, Dt as info, E as hole1rmk9hu1qbyv9h, G as describeShape, H as checkHeld, I as unionmzsp1a11bklze, J as failsIn, K as failsAt, L as emptyCollectionDefaults, Q as freeze, R as applyNodeErrors, S as commonConfigDefinition, St as transformsValid, T as create1qlp00v14uo0jp, U as checkInput, V as checkFacts, W as contextualValidatorPrototype, Y as failsKeyWith, Z as failsWith, _ as intersectionovbqhc0t5nbks, _t as setOwnValue, at as ThrownIssues, b as intersection5et56k08qt8isAllows, bt as throwOnDefault, ct as addMorphErrs, dt as describePredicate, et as siteOf, ft as failsVal, g as apply1v5ctub0djtycx, gt as runtimeConfig, h as createg8kf581qpoa61, it as Issues, j as union70lvwf156dqqy, lt as computeDefaultValueMorph, m as escapeStringRegexp, mt as listedIssue, n as describeConfigTarget, nt as unfrozenMeta, ot as TransformErrors, pt as keepOwn, q as failsBranches, r as ConfigError, st as Traversal, t as composeConfigGet, tt as type, ut as copyOf, v as intersectionovbqhc0t5nbksAllows, vt as setPrototypeOf, w as held, xt as transformedInApply, y as intersection5et56k08qt8is, yt as silentCtx, z as assign } from "./config.js";
// node_modules/conventional-commits-parser/dist/regex.js
var nomatchRegex = /(?!.*)/;
function escape(string) {
	return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function joinOr(parts) {
	return parts.map((val) => typeof val === "string" ? escape(val.trim()) : val.source).filter(Boolean).join("|");
}
function getNotesRegex(noteKeywords, notesPattern) {
	if (!noteKeywords) return nomatchRegex;
	const noteKeywordsSelection = joinOr(noteKeywords);
	if (!notesPattern) return new RegExp(`^(?:\\*\\s+)?(${noteKeywordsSelection}):\\s*(.*)`, "i");
	return notesPattern(noteKeywordsSelection);
}
function getReferencePartsRegex(issuePrefixes, issuePrefixesCaseSensitive) {
	if (!issuePrefixes) return nomatchRegex;
	const flags = issuePrefixesCaseSensitive ? "gy" : "giy";
	const repositoryChar = "[\\w-\\.\\/]";
	return new RegExp(`.*?(?<!${repositoryChar})(?:(${repositoryChar}+)(?!${repositoryChar}))?(${joinOr(issuePrefixes)})((?=[\\w-]*\\d)[\\w-]+)(?=\\s|$|[,;.)\\]])`, flags);
}
function getReferencesRegex(referenceActions, separator = "") {
	if (!referenceActions) return /()(.+)/gi;
	const joinedKeywords = joinOr(referenceActions);
	const nextKeyword = `(?<!\\w)(?:${joinedKeywords})(?!\\w)`;
	return new RegExp(`(?<!\\w)(${joinedKeywords})${separator}(?:\\s+(.*?))(?=${nextKeyword}|$)`, "gi");
}
function getFooterTokenRegex(issuePrefixes) {
	const issuePrefixSeparator = issuePrefixes ? `|\\s+(?:${joinOr(issuePrefixes)})` : "";
	return new RegExp(`^(?:BREAKING CHANGE|[\\w-]+)(?::\\s+${issuePrefixSeparator}).+`, "i");
}
/**
* Make the regexes used to parse a commit.
* @param options
* @returns Regexes.
*/
function getParserRegexes(options = {}) {
	return {
		notes: getNotesRegex(options.noteKeywords, options.notesPattern),
		referenceParts: getReferencePartsRegex(options.issuePrefixes, options.issuePrefixesCaseSensitive),
		references: getReferencesRegex(options.referenceActions),
		footerReferences: getReferencesRegex(options.referenceActions, ":?"),
		footerToken: getFooterTokenRegex(options.issuePrefixes),
		mentions: /@([\w-]+)/g,
		url: /\b(?:https?):\/\/(?:www\.)?([-a-zA-Z0-9@:%_+.~#?&//=])+\b/
	};
}
// node_modules/conventional-commits-parser/dist/utils.js
var SCISSOR = "------------------------ >8 ------------------------";
/**
* Remove leading and trailing newlines.
* @param input
* @returns String without leading and trailing newlines.
*/
function trimNewLines(input) {
	const matches = input.match(/[^\r\n]/);
	if (typeof matches?.index !== "number") return "";
	const firstIndex = matches.index;
	let lastIndex = input.length - 1;
	while (input[lastIndex] === "\r" || input[lastIndex] === "\n") lastIndex--;
	return input.substring(firstIndex, lastIndex + 1);
}
/**
* Append a newline to a string.
* @param src
* @param line
* @returns String with appended newline.
*/
function appendLine(src, line) {
	return src ? `${src}\n${line || ""}` : line || "";
}
/**
* Creates a function that filters out comments lines.
* @param char
* @returns Comment filter function.
*/
function getCommentFilter(char) {
	return char ? (line) => !line.startsWith(char) : () => true;
}
/**
* Select lines before the scissor.
* @param lines
* @param commentChar
* @returns Lines before the scissor.
*/
function truncateToScissor(lines, commentChar) {
	const scissorIndex = lines.indexOf(`${commentChar} ${SCISSOR}`);
	if (scissorIndex === -1) return lines;
	return lines.slice(0, scissorIndex);
}
/**
* Filter out GPG sign lines.
* @param line
* @returns True if the line is not a GPG sign line.
*/
function gpgFilter(line) {
	return !line.match(/^\s*gpg:/);
}
/**
* Assign matched correspondence to the target object.
* @param target - The target object to assign values to.
* @param matches - The RegExp match array containing the matched groups.
* @param correspondence - An array of keys that correspond to the matched groups.
* @returns The target object with assigned values.
*/
function assignMatchedCorrespondence(target, matches, correspondence) {
	const { groups } = matches;
	for (let i = 0, len = correspondence.length, key; i < len; i++) {
		key = correspondence[i];
		target[key] = (groups ? groups[key] : matches[i + 1]) || null;
	}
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
/**
* Helper to create commit object.
* @param initialData - Initial commit data.
* @returns Commit object with empty data.
*/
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
/**
* Commit message parser.
*/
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
		};
		this.regexes = getParserRegexes(this.options);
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
		const { regexes } = this;
		if (regexes.url.test(input)) return null;
		const matches = regexes.referenceParts.exec(input);
		if (!matches) return null;
		let [raw, repository = null, prefix, issue] = matches;
		let owner = null;
		if (repository) {
			const slashIndex = repository.indexOf("/");
			if (slashIndex !== -1) {
				owner = repository.slice(0, slashIndex);
				repository = repository.slice(slashIndex + 1);
			}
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
	parseReferences(input, isFooterToken = false) {
		const { regexes } = this;
		const regex = isFooterToken ? regexes.footerReferences : regexes.references;
		const sentences = [];
		let lastIndex = 0;
		let matches;
		while (true) {
			matches = regex.exec(input);
			if (!matches) break;
			sentences.push([null, input.slice(lastIndex, matches.index)], [matches[1] || null, matches[2] || ""]);
			lastIndex = regex.lastIndex;
		}
		sentences.push([null, input.slice(lastIndex)]);
		const references = [];
		let reference;
		for (const [action, sentence] of sentences) while (true) {
			reference = this.parseReference(sentence, action);
			if (!reference) break;
			references.push(reference);
		}
		return references;
	}
	skipEmptyLines() {
		let line = this.currentLine();
		while (line !== void 0 && !line.trim()) {
			this.nextLine();
			line = this.currentLine();
		}
	}
	parseMerge() {
		const { commit, options } = this;
		const correspondence = options.mergeCorrespondence || [];
		const merge = this.currentLine();
		const matches = merge && options.mergePattern ? merge.match(options.mergePattern) : null;
		if (matches) {
			this.nextLine();
			commit.merge = matches[0] || null;
			assignMatchedCorrespondence(commit, matches, correspondence);
			return true;
		}
		return false;
	}
	parseHeader(isMergeCommit) {
		if (isMergeCommit) this.skipEmptyLines();
		const { commit, options } = this;
		const correspondence = options.headerCorrespondence || [];
		const header = commit.header ?? this.nextLine();
		let matches = null;
		if (header) {
			if (options.breakingHeaderPattern) matches = header.match(options.breakingHeaderPattern);
			if (!matches && options.headerPattern) matches = header.match(options.headerPattern);
		}
		if (header) commit.header = header;
		if (matches) assignMatchedCorrespondence(commit, matches, correspondence);
	}
	parseMeta() {
		const { options, commit } = this;
		if (!options.fieldPattern || !this.isLineAvailable()) return false;
		let matches;
		let field = null;
		let parsed = false;
		while (this.isLineAvailable()) {
			matches = this.currentLine().match(options.fieldPattern);
			if (matches) {
				field = matches[1] || null;
				this.nextLine();
				continue;
			}
			if (field) {
				parsed = true;
				commit[field] = appendLine(commit[field], this.currentLine());
				this.nextLine();
			} else break;
		}
		return parsed;
	}
	parseNotes() {
		const { regexes, commit } = this;
		if (!this.isLineAvailable()) return false;
		const matches = this.currentLine().match(regexes.notes);
		let isFooterToken;
		if (matches) {
			const note = {
				title: matches[1],
				text: matches[2]
			};
			commit.notes.push(note);
			commit.footer = appendLine(commit.footer, this.currentLine());
			this.nextLine();
			while (this.isLineAvailable()) {
				if (this.parseMeta() || !this.isLineAvailable()) return true;
				if (this.parseNotes()) return true;
				isFooterToken = regexes.footerToken.test(this.currentLine());
				commit.references.push(...this.parseReferences(this.currentLine(), isFooterToken));
				if (!isFooterToken) note.text = appendLine(note.text, this.currentLine());
				commit.footer = appendLine(commit.footer, this.currentLine());
				this.nextLine();
				if (isFooterToken) break;
			}
			return true;
		}
		return false;
	}
	parseBodyAndFooter(isBody) {
		const { commit, regexes } = this;
		if (!this.isLineAvailable()) return isBody;
		const isFooterToken = regexes.footerToken.test(this.currentLine());
		const isStillBody = !isFooterToken && isBody;
		commit.references.push(...this.parseReferences(this.currentLine(), isFooterToken));
		if (isStillBody) commit.body = appendLine(commit.body, this.currentLine());
		else commit.footer = appendLine(commit.footer, this.currentLine());
		this.nextLine();
		return isStillBody;
	}
	parseBreakingHeader() {
		const { commit, options } = this;
		if (!options.breakingHeaderPattern || commit.notes.length || !commit.header) return;
		const matches = commit.header.match(options.breakingHeaderPattern);
		if (matches) commit.notes.push({
			title: "BREAKING CHANGE",
			text: matches[3]
		});
	}
	parseMentions(input) {
		const { commit, regexes } = this;
		let matches;
		for (;;) {
			matches = regexes.mentions.exec(input);
			if (!matches) break;
			commit.mentions.push(matches[1]);
		}
	}
	parseRevert(input) {
		const { commit, options } = this;
		const correspondence = options.revertCorrespondence || [];
		const matches = options.revertPattern ? input.match(options.revertPattern) : null;
		if (matches) commit.revert = assignMatchedCorrespondence({}, matches, correspondence);
	}
	cleanupCommit() {
		const { commit } = this;
		commit.body &&= trimNewLines(commit.body);
		commit.footer &&= trimNewLines(commit.footer);
		commit.notes.forEach((note) => {
			note.text = trimNewLines(note.text);
		});
		const referencesSet = /* @__PURE__ */ new Set();
		commit.references = commit.references.filter((reference) => {
			const uid = `${reference.action} ${reference.raw}`.toLocaleLowerCase();
			const ok = !referencesSet.has(uid);
			if (ok) referencesSet.add(uid);
			return ok;
		});
	}
	/**
	* Parse commit message string into an object.
	* @param input - Commit message string.
	* @returns Commit object.
	*/
	parse(input) {
		if (!input.trim()) throw new TypeError("Expected a raw commit");
		const { commentChar } = this.options;
		const commentFilter = getCommentFilter(commentChar);
		const rawLines = trimNewLines(input).split(/\r?\n/);
		const lines = commentChar ? truncateToScissor(rawLines, commentChar).filter((line) => commentFilter(line) && gpgFilter(line)) : rawLines.filter((line) => gpgFilter(line));
		const commit = createCommitObject();
		this.lines = lines;
		this.lineIndex = 0;
		this.commit = commit;
		const isMergeCommit = this.parseMerge();
		this.parseHeader(isMergeCommit);
		if (commit.header) commit.references = this.parseReferences(commit.header);
		let isBody = true;
		while (this.isLineAvailable()) {
			this.parseMeta();
			if (this.parseNotes()) {
				isBody = false;
				continue;
			}
			if (!this.parseBodyAndFooter(isBody)) isBody = false;
		}
		this.parseBreakingHeader();
		this.parseMentions(input);
		this.parseRevert(input);
		this.cleanupCommit();
		return commit;
	}
};
// packages/core/src/change.ts
var splitCommitMessage = (message = "") => {
	const [title = "", ...body] = message.replaceAll("\r\n", "\n").split("\n");
	return {
		title,
		body: body.join("\n").replace(/^\n+/, "").trimEnd()
	};
};
var changeTitle = (change) => change.type === "pull-request" ? change.pullRequest.title : splitCommitMessage(change.commit.message).title || change.commit.oid;
var changeDate = (change) => change.type === "pull-request" ? change.pullRequest.mergedAt : change.commit.committedAt;
var changeForCategory = (change) => change.type === "pull-request" ? change.pullRequest : { title: change.commit.message };
/** Uses adapter-provided authors when available, falling back to commit trailers. */
var commitAuthors = (commit) => {
	if (commit.authors) return commit.authors.filter((author) => author != null);
	const authors = commit.author ? [commit.author] : [];
	const coauthorPattern = new RegExp(["^Co-authored-by:", String.raw`\s*(.+?)\s*<([^>]+)>\s*$`].join(""), "gim");
	for (const match of (commit.message ?? "").matchAll(coauthorPattern)) {
		const [, name, email] = match;
		if (!authors.some((author) => email && author.email?.toLowerCase() === email.toLowerCase() || name && author.name === name)) authors.push({
			name,
			email
		});
	}
	return authors;
};
/** Returns the strongest available stable identity: login, then email, then name. */
var commitAuthorKey = (author) => {
	if (author?.login) return `login:${author.login.toLowerCase()}`;
	if (author?.email) return `email:${author.email.toLowerCase()}`;
	if (author?.name) return `name:${author.name}`;
};
// packages/core/src/path-matcher.ts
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
// packages/core/src/category-matching.ts
var conventionalParser = new CommitParser({
	headerPattern: /^(\w*)(?:\((.*)\))?!?: (.*)$/,
	breakingHeaderPattern: /^(\w*)(?:\((.*)\))?!: (.*)$/
});
var priority = {
	patch: 1,
	minor: 2,
	major: 3
};
var unique = (values) => [...new Set(values)];
var getPullRequestLabels = (pullRequest) => (pullRequest.labels ?? []).filter((label) => label.length > 0);
var matchesValues = (actualValues, expectedValues, mode) => {
	const actual = unique(actualValues);
	const expected = unique(expectedValues);
	if (expected.length === 0) return true;
	switch (mode) {
		case "all": return expected.every((value) => actual.includes(value));
		case "only": return actual.length > 0 && actual.every((value) => expected.includes(value));
		case "exactly": return actual.length === expected.length && actual.every((value) => expected.includes(value));
		default: return expected.some((value) => actual.includes(value));
	}
};
var matchesPullRequestPaths = (condition, pullRequest) => {
	if (condition.paths.length === 0) return true;
	const changedFiles = unique(pullRequest.changedFiles ?? []);
	if (changedFiles.length === 0) return false;
	const matchers = unique(condition.paths).map((path) => createPathMatcher([path]));
	const allPatternsMatch = matchers.every((matcher) => changedFiles.some(matcher));
	const onlyPatternsMatch = changedFiles.every((file) => matchers.some((matcher) => matcher(file)));
	switch (condition["paths-mode"]) {
		case "all": return allPatternsMatch;
		case "only": return onlyPatternsMatch;
		case "exactly": return allPatternsMatch && onlyPatternsMatch;
		default: return changedFiles.some((file) => matchers.some((matcher) => matcher(file)));
	}
};
var parseConventionalTitle = (title) => {
	if (!title) return void 0;
	const parsed = conventionalParser.parse(title);
	if (typeof parsed.type !== "string") return void 0;
	return {
		type: parsed.type,
		scope: typeof parsed.scope === "string" ? parsed.scope : void 0,
		breaking: parsed.notes.length > 0
	};
};
var matchesConventionalTitle = (condition, pullRequest) => {
	if (!condition.conventional) return true;
	const parsed = parseConventionalTitle(pullRequest.title);
	if (!parsed) return false;
	const { types, scopes, breaking } = condition.conventional;
	return (types.length === 0 || types.includes(parsed.type)) && (scopes.length === 0 || parsed.scope !== void 0 && scopes.includes(parsed.scope)) && (breaking === void 0 || breaking === parsed.breaking);
};
var matchesCategoryCondition = (condition, pullRequest) => matchesValues(getPullRequestLabels(pullRequest), condition.labels, condition["labels-mode"]) && matchesPullRequestPaths(condition, pullRequest) && matchesConventionalTitle(condition, pullRequest);
var matchesCategory = (category, pullRequest) => category.when.length === 0 || category.when.some((condition) => matchesCategoryCondition(condition, pullRequest));
var selectCategories = (categories, pullRequest) => {
	const matched = [];
	for (const category of categories) {
		if (category.when.length === 0) continue;
		if (!matchesCategory(category, pullRequest)) continue;
		matched.push(category);
		if (category.exclusive) break;
	}
	const fallback = categories.find((category) => category.when.length === 0);
	return {
		categories: matched.length > 0 ? matched : fallback ? [fallback] : [],
		usedFallback: matched.length === 0 && fallback !== void 0
	};
};
/**
* Evaluates every category concern for one change in one deterministic pass.
*/
var evaluateCategories = (pullRequest, categories) => {
	const preIncludes = categories.filter((category) => category.type === "pre-include");
	const preExcludes = categories.filter((category) => category.type === "pre-exclude");
	const includedByPrecondition = preIncludes.length === 0 || preIncludes.some((category) => matchesCategory(category, pullRequest));
	const excluded = includedByPrecondition && preExcludes.some((category) => matchesCategory(category, pullRequest));
	const included = includedByPrecondition && !excluded;
	const changelog = included ? selectCategories(getChangelogCategories(categories), pullRequest) : {
		categories: [],
		usedFallback: false
	};
	const version = included ? selectCategories(getVersionResolverCategories(categories), pullRequest) : {
		categories: [],
		usedFallback: false
	};
	const highest = [...changelog.categories, ...version.categories].map((category) => category["semver-increment"]).filter((increment) => increment in priority).reduce((current, increment) => !current || priority[increment] > priority[current] ? increment : current, void 0);
	const matchedCategories = [
		...preIncludes.filter((category) => matchesCategory(category, pullRequest)),
		...includedByPrecondition ? preExcludes.filter((category) => matchesCategory(category, pullRequest)) : [],
		...changelog.categories,
		...version.categories
	];
	const actualLabels = getPullRequestLabels(pullRequest);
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
};
var filterChangesByPreCategories = (changes, categories) => changes.filter((change) => evaluateCategories(changeForCategory(change), categories).included);
var needsPullRequestChangedFiles = (categories) => categories.some((category) => category.when.some((condition) => condition.paths.length > 0));
var getChangelogCategories = (categories) => categories.filter((category) => category.type === "changelog");
var getVersionResolverCategories = (categories) => categories.filter((category) => category.type === "version-resolver");
// \0~arktype/localplp86m0247trv
var localplp86m0247trv = ([intersection5et56k08qt8isAllows], [intersectionovbqhc0t5nbksAllows], [unionmzsp1a11bklzeAllows], ...refs) => {
	const intersectionlkiuc0z1dszxR0 = refs[0];
	const intersectionlkiuc0z1dszxR1 = refs[1];
	const intersectionlkiuc0z1dszxR3 = refs[2];
	const intersectionlkiuc0z1dszxR4 = refs[3];
	const intersectionlkiuc0z1dszxR5 = refs[4];
	const intersectionlkiuc0z1dszxR6 = refs[5];
	const intersectionlkiuc0z1dszxR7 = refs[6];
	const intersectionlkiuc0z1dszxAllows = (data) => {
		if (!(data instanceof Object || Object(data) === data)) return false;
		if (!((!("breaking" in data) || !!(typeof data.breaking === "boolean")) && (!("type" in data) || !!intersection5et56k08qt8isAllows(data.type)) && (!("scope" in data) || !!intersection5et56k08qt8isAllows(data.scope)) && (!("types" in data) || !!intersectionovbqhc0t5nbksAllows(data.types)) && (!("scopes" in data) || !!intersectionovbqhc0t5nbksAllows(data.scopes)))) return false;
		if (!intersectionlkiuc0z1dszxR0(data, intersectionlkiuc0z1dszxR1)) return false;
		return true;
	};
	const intersectionlkiuc0z1dszxApply = (data, ctx) => {
		if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
		const errN = ctx.errN;
		if (!structured2qvjt0g77ppsAllows(data, ctx)) {
			if (!((!("type" in data) || !failsIn(ctx, intersection5et56k08qt8isAllows, data, "type")) && (!("types" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "types")) && (!("scope" in data) || !failsIn(ctx, intersection5et56k08qt8isAllows, data, "scope")) && (!("scopes" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "scopes")) && (!("breaking" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "breaking")))) return false;
			if (ctx.errN > errN) return true;
		}
		return predicate1vhgqp21v2yfm0Apply(data, ctx);
	};
	const structured2qvjt0g77ppsAllows = (data) => {
		if (!(!("breaking" in data) || !!(typeof data.breaking === "boolean"))) return false;
		if (!(!("type" in data) || !!intersection5et56k08qt8isAllows(data.type))) return false;
		if (!(!("scope" in data) || !!intersection5et56k08qt8isAllows(data.scope))) return false;
		if (!(!("types" in data) || !!intersectionovbqhc0t5nbksAllows(data.types))) return false;
		if (!(!("scopes" in data) || !!intersectionovbqhc0t5nbksAllows(data.scopes))) return false;
		return true;
	};
	const structured2qvjt0g77ppsTransform = (data) => {
		"use strict";
		let failed;
		let out = data;
		if (failed) return failed;
		if (!("types" in data)) {
			out = intersectionlkiuc0z1dszxR3(data);
			const defaulted = intersectionlkiuc0z1dszxR4(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (!("scopes" in data)) {
			if (out === data) out = intersectionlkiuc0z1dszxR3(data);
			const defaulted = intersectionlkiuc0z1dszxR5(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (failed) return failed;
		if (out !== data) intersectionlkiuc0z1dszxR6(out, data, "type", "types", "scope", "scopes", "breaking");
		return out;
	};
	const predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
		const errN = ctx.errN;
		if (!intersectionlkiuc0z1dszxR0(data, ctx) && ctx.errN === errN) return !failsAt(ctx, intersectionlkiuc0z1dszxR7, data);
		return !ctx.failFast || ctx.errN === errN;
	};
	return [
		intersectionlkiuc0z1dszxAllows,
		intersectionlkiuc0z1dszxApply,
		structured2qvjt0g77ppsTransform
	];
};
// \0~arktype/unitm6wbtp15ljksq-urmwn61rit6yd
var unitm6wbtp15ljksq = [(data, ctx) => {
	return data === true || !failsWith(ctx, data, "unit", "true");
}];
// \0~arktype/localc2dk8i02vrybz
var localc2dk8i02vrybz = ([intersectionlkiuc0z1dszxAllows, intersectionlkiuc0z1dszxApply, intersectionlkiuc0z1dszxTransform], [unitm6wbtp15ljksqAllows], ...refs) => {
	const union1dy3rjj1rhbrznAllows = (data) => {
		if (data === true) return true;
		if (intersectionlkiuc0z1dszxAllows(data)) return true;
		return false;
	};
	const union1dy3rjj1rhbrznApply = (data, ctx) => {
		return (typeof data === "object" ? data !== null : typeof data === "function") ? intersectionlkiuc0z1dszxApply(data, ctx) : typeof data === "boolean" ? unitm6wbtp15ljksqAllows(data, ctx) : !failsWith(ctx, data, "discriminant", "an object or boolean");
	};
	const union1dy3rjj1rhbrznTransform = (data) => {
		"use strict";
		return (typeof data === "object" ? data !== null : typeof data === "function") ? intersectionlkiuc0z1dszxTransform(data) : data;
	};
	return [
		union1dy3rjj1rhbrznAllows,
		union1dy3rjj1rhbrznApply,
		union1dy3rjj1rhbrznTransform
	];
};
// \0~arktype/union1pryo3f00kvto7-jgktxh0i5dtbo
var union1pryo3f00kvto7 = [(data, ctx) => {
	switch (data) {
		case "all":
		case "any":
		case "exactly":
		case "only": return true;
	}
	return !failsWith(ctx, data, "discriminant", "\"all\", \"any\", \"exactly\" or \"only\"");
}];
// \0~arktype/localnw0tun14iovf8
var localnw0tun14iovf8 = ([union1dy3rjj1rhbrznAllows, union1dy3rjj1rhbrznApply, union1dy3rjj1rhbrznTransform], [intersection5et56k08qt8isAllows], [intersectionovbqhc0t5nbksAllows], [union1pryo3f00kvto7Allows], ...refs) => {
	const intersection1utt56b1b9hrx9R0 = refs[0];
	const intersection1utt56b1b9hrx9R1 = refs[1];
	const intersection1utt56b1b9hrx9R3 = refs[2];
	const intersection1utt56b1b9hrx9R4 = refs[3];
	const intersection1utt56b1b9hrx9R5 = refs[4];
	const intersection1utt56b1b9hrx9R6 = refs[5];
	const intersection1utt56b1b9hrx9R7 = refs[6];
	const intersection1utt56b1b9hrx9R8 = refs[7];
	const intersection1utt56b1b9hrx9R9 = refs[8];
	const intersection1utt56b1b9hrx9R10 = refs[9];
	const intersection1utt56b1b9hrx9R11 = refs[10];
	const intersection1utt56b1b9hrx9Allows = (data) => {
		if (!(data instanceof Object || Object(data) === data)) return false;
		if (!((!("conventional" in data) || !!union1dy3rjj1rhbrznAllows(data.conventional)) && (!("label" in data) || !!intersection5et56k08qt8isAllows(data.label)) && (!("labels-mode" in data) || !!(data["labels-mode"] === "all" || data["labels-mode"] === "any" || data["labels-mode"] === "exactly" || data["labels-mode"] === "only")) && (!("path" in data) || !!intersection5et56k08qt8isAllows(data.path)) && (!("paths-mode" in data) || !!(data["paths-mode"] === "all" || data["paths-mode"] === "any" || data["paths-mode"] === "exactly" || data["paths-mode"] === "only")) && (!("labels" in data) || !!intersectionovbqhc0t5nbksAllows(data.labels)) && (!("paths" in data) || !!intersectionovbqhc0t5nbksAllows(data.paths)))) return false;
		if (!intersection1utt56b1b9hrx9R0(data, intersection1utt56b1b9hrx9R1)) return false;
		return true;
	};
	const intersection1utt56b1b9hrx9Apply = (data, ctx) => {
		if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
		const errN = ctx.errN;
		if (!structure1rufq7n13yint5Allows(data, ctx)) {
			if (!(optional896eua0pwczusApply(data, ctx) && (!("label" in data) || !failsIn(ctx, intersection5et56k08qt8isAllows, data, "label")) && (!("labels" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "labels")) && (!("labels-mode" in data) || !failsIn(ctx, union1pryo3f00kvto7Allows, data, "labels-mode")) && (!("path" in data) || !failsIn(ctx, intersection5et56k08qt8isAllows, data, "path")) && (!("paths" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "paths")) && (!("paths-mode" in data) || !failsIn(ctx, union1pryo3f00kvto7Allows, data, "paths-mode")))) return false;
			if (ctx.errN > errN) return true;
		}
		return predicate1vhgqp21v2yfm0Apply(data, ctx);
	};
	const structure1rufq7n13yint5Allows = (data) => {
		if (!(!("conventional" in data) || !!union1dy3rjj1rhbrznAllows(data.conventional))) return false;
		if (!(!("label" in data) || !!intersection5et56k08qt8isAllows(data.label))) return false;
		if (!(!("labels-mode" in data) || !!(data["labels-mode"] === "all" || data["labels-mode"] === "any" || data["labels-mode"] === "exactly" || data["labels-mode"] === "only"))) return false;
		if (!(!("path" in data) || !!intersection5et56k08qt8isAllows(data.path))) return false;
		if (!(!("paths-mode" in data) || !!(data["paths-mode"] === "all" || data["paths-mode"] === "any" || data["paths-mode"] === "exactly" || data["paths-mode"] === "only"))) return false;
		if (!(!("labels" in data) || !!intersectionovbqhc0t5nbksAllows(data.labels))) return false;
		if (!(!("paths" in data) || !!intersectionovbqhc0t5nbksAllows(data.paths))) return false;
		return true;
	};
	const structure1rufq7n13yint5Transform = (data) => {
		"use strict";
		let failed;
		let out = data;
		const value0 = data.conventional;
		let transformed0 = value0;
		if ("conventional" in data) transformed0 = union1dy3rjj1rhbrznTransform(value0);
		if (!Object.is(transformed0, value0)) {
			if (typeof transformed0 === "function" && transformed0 instanceof intersection1utt56b1b9hrx9R3) failed = transformed0.addTo(failed, "conventional");
			else {
				out = intersection1utt56b1b9hrx9R4(data);
				intersection1utt56b1b9hrx9R5(out, "conventional", transformed0);
			}
		}
		if (failed) return failed;
		if (!("labels" in data)) {
			if (out === data) out = intersection1utt56b1b9hrx9R4(data);
			const defaulted = intersection1utt56b1b9hrx9R6(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (!("labels-mode" in data)) {
			if (out === data) out = intersection1utt56b1b9hrx9R4(data);
			out["labels-mode"] = "any";
		}
		if (!("paths" in data)) {
			if (out === data) out = intersection1utt56b1b9hrx9R4(data);
			const defaulted = intersection1utt56b1b9hrx9R7(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (!("paths-mode" in data)) {
			if (out === data) out = intersection1utt56b1b9hrx9R4(data);
			out["paths-mode"] = "any";
		}
		if (failed) return failed;
		if (out !== data) intersection1utt56b1b9hrx9R8(out, data, "conventional", "label", "labels", "labels-mode", "path", "paths", "paths-mode");
		return out;
	};
	const optional896eua0pwczusApply = (data, ctx) => {
		if ("conventional" in data) {
			ctx.path.push("conventional");
			if (intersection1utt56b1b9hrx9R9(ctx) && union1dy3rjj1rhbrznAllows(data.conventional, ctx)) intersection1utt56b1b9hrx9R10(ctx, union1dy3rjj1rhbrznTransform(data.conventional, ctx));
			else if (!union1dy3rjj1rhbrznApply(data.conventional, ctx)) {
				ctx.path.pop();
				return false;
			}
			ctx.path.pop();
		}
		return true;
	};
	const predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
		const errN = ctx.errN;
		if (!intersection1utt56b1b9hrx9R0(data, ctx) && ctx.errN === errN) return !failsAt(ctx, intersection1utt56b1b9hrx9R11, data);
		return !ctx.failFast || ctx.errN === errN;
	};
	return [
		intersection1utt56b1b9hrx9Allows,
		intersection1utt56b1b9hrx9Apply,
		structure1rufq7n13yint5Transform
	];
};
// \0~arktype/local2nhopt0f9egf2
var local2nhopt0f9egf2 = ([intersection1utt56b1b9hrx9Allows, intersection1utt56b1b9hrx9Apply, intersection1utt56b1b9hrx9Transform], ...refs) => {
	const intersectiona25knd1domgj5R1 = refs[0];
	const intersectiona25knd1domgj5R2 = refs[1];
	const intersectiona25knd1domgj5R3 = refs[2];
	const intersectiona25knd1domgj5R4 = refs[3];
	const intersectiona25knd1domgj5Allows = (data) => {
		if (!Array.isArray(data)) return false;
		if (!sequence1jx7aw50n5qrk2Allows(data)) return false;
		return true;
	};
	const intersectiona25knd1domgj5Apply = (data, ctx) => {
		if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
		return sequence1jx7aw50n5qrk2Apply(data, ctx);
	};
	const intersectiona25knd1domgj5Transform = (data) => {
		"use strict";
		return structurekngqj197u3j2Transform(data);
	};
	const sequence1jx7aw50n5qrk2Allows = (data) => {
		for (let i = 0; i < data.length; i++) if (!intersection1utt56b1b9hrx9Allows(data[i])) return false;
		return true;
	};
	const sequence1jx7aw50n5qrk2Apply = (data, ctx) => {
		for (let i = 0; i < data.length; i++) {
			ctx.path.push(i);
			if (intersectiona25knd1domgj5R1(ctx) && intersection1utt56b1b9hrx9Allows(data[i], ctx)) intersectiona25knd1domgj5R2(ctx, intersection1utt56b1b9hrx9Transform(data[i], ctx));
			else if (!intersection1utt56b1b9hrx9Apply(data[i], ctx)) {
				ctx.path.pop();
				return false;
			}
			ctx.path.pop();
		}
		return true;
	};
	const sequence1jx7aw50n5qrk2Transform = (data) => {
		"use strict";
		let failed;
		let out = data;
		for (let i = 0; i < data.length; i++) {
			const element0 = data[i];
			const elementTf0 = intersection1utt56b1b9hrx9Transform(element0);
			if (elementTf0 !== element0) {
				if (typeof elementTf0 === "function" && elementTf0 instanceof intersectiona25knd1domgj5R4) failed = elementTf0.addTo(failed, i);
				else {
					if (out === data) out = intersectiona25knd1domgj5R3(data);
					out[i] = elementTf0;
				}
			}
		}
		if (failed) return failed;
		return out;
	};
	const structurekngqj197u3j2Transform = (data) => {
		"use strict";
		let failed;
		let out = data;
		const transformedSequence = sequence1jx7aw50n5qrk2Transform(data);
		if (transformedSequence !== data) {
			if (typeof transformedSequence === "function" && transformedSequence instanceof intersectiona25knd1domgj5R4) failed = transformedSequence.addTo(failed);
			else out = transformedSequence;
		}
		if (failed) return failed;
		return out;
	};
	return [
		intersectiona25knd1domgj5Allows,
		intersectiona25knd1domgj5Apply,
		intersectiona25knd1domgj5Transform
	];
};
// \0~arktype/cell/hole1ge47oz0d9dxrx
var hole1ge47oz0d9dxrx;
function sethole1ge47oz0d9dxrx() {
	hole1ge47oz0d9dxrx = arguments[0];
	return true;
}
// \0~arktype/domainxcql2w1i59qha
var domainxcql2w1i59qhaAllows = (data, ctx) => {
	return data instanceof Object || Object(data) === data || !failsWith(ctx, data, "domain", "an object");
};
// \0~arktype/morphen7ku20ozzyr5-yzamsn0yrfkth
var morphen7ku20ozzyr5R1 = type.errors;
var morphen7ku20ozzyr5Apply = (data, ctx) => {
	return domainxcql2w1i59qhaAllows(data, ctx);
};
var morphen7ku20ozzyr5Transform = (data) => {
	"use strict";
	const morphed1 = hole1ge47oz0d9dxrx(data);
	if (morphed1 instanceof morphen7ku20ozzyr5R1) return new TransformErrors(morphed1, data);
	return morphed1;
};
var morphen7ku20ozzyr5 = [
	(data) => {
		return domainxcql2w1i59qhaAllows(data);
	},
	morphen7ku20ozzyr5Apply,
	morphen7ku20ozzyr5Transform
];
var morphen7ku20ozzyr5Node = /* @__PURE__ */ (() => freeze({
	tfs: true,
	tApply: morphen7ku20ozzyr5[1],
	tTransform: morphen7ku20ozzyr5[2],
	allows: morphen7ku20ozzyr5[0]
}))();
// \0~arktype/apply1jmcrs71xe019e
var apply1jmcrs71xe019e = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$5 = TransformErrors) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const result = tTransform(data);
		if (result !== data && typeof result === "function" && result instanceof TransformErrors$5) {
			const ctx = new Traversal(data, runtimeConfig);
			addMorphErrs(ctx, result);
			return ctx.fin(onFail);
		}
		return result;
	};
};
// \0~arktype/create1qjpmal167q2ol
var create1qjpmal167q2ol = (make, parts, meta = unfrozenMeta) => {
	const rootApply = make(parts);
	const validator = setPrototypeOf((data, pipedFromCtx, onFail) => rootApply(data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail), contextualValidatorPrototype);
	validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault);
	validator.meta = meta;
	validator.allows = parts.allows;
	return validator;
};
// \0~arktype/cell/holepak33s1q8cc7f
var holepak33s1q8cc7f;
function setholepak33s1q8cc7f() {
	holepak33s1q8cc7f = arguments[0];
	return true;
}
// \0~arktype/default1c6bku812p9s93-1ai2il71p4pg66
var default1c6bku812p9s93 = /* @__PURE__ */ (() => (() => {
	const morphen7ku20ozzyr5 = morphen7ku20ozzyr5Node;
	return computeDefaultValueMorph("when", create1qjpmal167q2ol(apply1jmcrs71xe019e, morphen7ku20ozzyr5), () => holepak33s1q8cc7f(), {
		alters: true,
		tfs: true
	}, true);
})())();
// \0~arktype/intersectionwve2cq1v1laqo-106gijg0jxq2cy
var intersectionwve2cq1v1laqo = [(data, ctx) => {
	if (!Number.isFinite(data)) return !failsWith(ctx, data, "domain", "a number");
	if (!(data % 1 === 0) && failsWith(ctx, data, "divisor", "an integer")) return false;
	if (!(data >= -1) && failsWith(ctx, data, "min", "at least -1")) return false;
	return true;
}];
// \0~arktype/union1e85a5u0imqz4s-4m2b0j15143cv
var union1e85a5u0imqz4s = [(data, ctx) => {
	switch (data) {
		case "changelog":
		case "pre-exclude":
		case "pre-include":
		case "version-resolver": return true;
	}
	return !failsWith(ctx, data, "discriminant", "\"changelog\", \"pre-exclude\", \"pre-include\" or \"version-resolver\"");
}];
// \0~arktype/union1pgndel0gv93rh
var union1pgndel0gv93rhAllows = (data, ctx) => {
	switch (data) {
		case "major":
		case "minor":
		case "patch": return true;
	}
	return !failsWith(ctx, data, "discriminant", "\"major\", \"minor\" or \"patch\"");
};
var union1pgndel0gv93rh = [union1pgndel0gv93rhAllows];
// \0~arktype/local141coj408bidnr
var local141coj408bidnr = ([intersectionwve2cq1v1laqoAllows], [intersection5et56k08qt8isAllows], [intersectionovbqhc0t5nbksAllows], [morphen7ku20ozzyr5Allows, morphen7ku20ozzyr5Apply, morphen7ku20ozzyr5Transform], [union1e85a5u0imqz4sAllows], [unionmzsp1a11bklzeAllows], [union1pgndel0gv93rhAllows], ...refs) => {
	const intersectioniz85171iox0yjR0 = refs[0];
	const intersectioniz85171iox0yjR1 = refs[1];
	const intersectioniz85171iox0yjR3 = refs[2];
	const intersectioniz85171iox0yjR4 = refs[3];
	const intersectioniz85171iox0yjR5 = refs[4];
	const intersectioniz85171iox0yjR6 = refs[5];
	const intersectioniz85171iox0yjR7 = refs[6];
	const intersectioniz85171iox0yjR8 = refs[7];
	const intersectioniz85171iox0yjR9 = refs[8];
	const intersectioniz85171iox0yjR10 = refs[9];
	const intersectioniz85171iox0yjR11 = refs[10];
	const intersectioniz85171iox0yjAllows = (data) => {
		if (!(data instanceof Object || Object(data) === data)) return false;
		if (!((!("exclusive" in data) || !!(typeof data.exclusive === "boolean")) && (!("collapse-after" in data) || !!intersectionwve2cq1v1laqoAllows(data["collapse-after"])) && (!("title" in data) || !!intersection5et56k08qt8isAllows(data.title)) && (!("type" in data) || !!(data.type === "changelog" || data.type === "pre-exclude" || data.type === "pre-include" || data.type === "version-resolver")) && (!("semver-increment" in data) || !!(data["semver-increment"] === "major" || data["semver-increment"] === "minor" || data["semver-increment"] === "patch")) && (!("label" in data) || !!intersection5et56k08qt8isAllows(data.label)) && (!("labels" in data) || !!intersectionovbqhc0t5nbksAllows(data.labels)) && (!("when" in data) || !!morphen7ku20ozzyr5Allows(data.when)))) return false;
		if (!intersectioniz85171iox0yjR0(data, intersectioniz85171iox0yjR1)) return false;
		return true;
	};
	const intersectioniz85171iox0yjApply = (data, ctx) => {
		if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
		const errN = ctx.errN;
		if (!structure3g1ag810a19ydAllows(data, ctx)) {
			if (!((!("title" in data) || !failsIn(ctx, intersection5et56k08qt8isAllows, data, "title")) && (!("type" in data) || !failsIn(ctx, union1e85a5u0imqz4sAllows, data, "type")) && (!("exclusive" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "exclusive")) && (!("collapse-after" in data) || !failsIn(ctx, intersectionwve2cq1v1laqoAllows, data, "collapse-after")) && (!("semver-increment" in data) || !failsIn(ctx, union1pgndel0gv93rhAllows, data, "semver-increment")) && (!("labels" in data) || !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "labels")) && (!("label" in data) || !failsIn(ctx, intersection5et56k08qt8isAllows, data, "label")) && optional1jjfjey1dk1015Apply(data, ctx))) return false;
			if (ctx.errN > errN) return true;
		}
		return predicate1vhgqp21v2yfm0Apply(data, ctx);
	};
	const structure3g1ag810a19ydAllows = (data) => {
		if (!(!("exclusive" in data) || !!(typeof data.exclusive === "boolean"))) return false;
		if (!(!("collapse-after" in data) || !!intersectionwve2cq1v1laqoAllows(data["collapse-after"]))) return false;
		if (!(!("title" in data) || !!intersection5et56k08qt8isAllows(data.title))) return false;
		if (!(!("type" in data) || !!(data.type === "changelog" || data.type === "pre-exclude" || data.type === "pre-include" || data.type === "version-resolver"))) return false;
		if (!(!("semver-increment" in data) || !!(data["semver-increment"] === "major" || data["semver-increment"] === "minor" || data["semver-increment"] === "patch"))) return false;
		if (!(!("label" in data) || !!intersection5et56k08qt8isAllows(data.label))) return false;
		if (!(!("labels" in data) || !!intersectionovbqhc0t5nbksAllows(data.labels))) return false;
		if (!(!("when" in data) || !!morphen7ku20ozzyr5Allows(data.when))) return false;
		return true;
	};
	const structure3g1ag810a19ydTransform = (data) => {
		"use strict";
		let failed;
		let out = data;
		const value0 = data.when;
		let transformed0 = value0;
		if ("when" in data) transformed0 = morphen7ku20ozzyr5Transform(value0);
		if (!Object.is(transformed0, value0)) {
			if (typeof transformed0 === "function" && transformed0 instanceof intersectioniz85171iox0yjR3) failed = transformed0.addTo(failed, "when");
			else {
				out = intersectioniz85171iox0yjR4(data);
				intersectioniz85171iox0yjR5(out, "when", transformed0);
			}
		}
		if (failed) return failed;
		if (!("type" in data)) {
			if (out === data) out = intersectioniz85171iox0yjR4(data);
			out.type = "changelog";
		}
		if (!("exclusive" in data)) {
			if (out === data) out = intersectioniz85171iox0yjR4(data);
			out.exclusive = false;
		}
		if (!("collapse-after" in data)) {
			if (out === data) out = intersectioniz85171iox0yjR4(data);
			out["collapse-after"] = -1;
		}
		if (!("semver-increment" in data)) {
			if (out === data) out = intersectioniz85171iox0yjR4(data);
			out["semver-increment"] = "patch";
		}
		if (!("labels" in data)) {
			if (out === data) out = intersectioniz85171iox0yjR4(data);
			const defaulted = intersectioniz85171iox0yjR6(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (!("when" in data)) {
			if (out === data) out = intersectioniz85171iox0yjR4(data);
			const defaulted = intersectioniz85171iox0yjR7(out);
			if (defaulted !== out) failed = defaulted.addTo(failed);
		}
		if (failed) return failed;
		if (out !== data) intersectioniz85171iox0yjR8(out, data, "title", "type", "exclusive", "collapse-after", "semver-increment", "labels", "label", "when");
		return out;
	};
	const optional1jjfjey1dk1015Apply = (data, ctx) => {
		if ("when" in data) {
			ctx.path.push("when");
			if (intersectioniz85171iox0yjR9(ctx) && morphen7ku20ozzyr5Allows(data.when, ctx)) intersectioniz85171iox0yjR10(ctx, morphen7ku20ozzyr5Transform(data.when, ctx));
			else if (!morphen7ku20ozzyr5Apply(data.when, ctx)) {
				ctx.path.pop();
				return false;
			}
			ctx.path.pop();
		}
		return true;
	};
	const predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
		const errN = ctx.errN;
		if (!intersectioniz85171iox0yjR0(data, ctx) && ctx.errN === errN) return !failsAt(ctx, intersectioniz85171iox0yjR11, data);
		return !ctx.failFast || ctx.errN === errN;
	};
	return [
		intersectioniz85171iox0yjAllows,
		intersectioniz85171iox0yjApply,
		structure3g1ag810a19ydTransform
	];
};
// \0~arktype/apply12ytkfv06fruvj
var apply12ytkfv06fruvj = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$4 = TransformErrors) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const result = tTransform(data);
		if (result !== data && typeof result === "function" && result instanceof TransformErrors$4) {
			const ctx = new Traversal(data, runtimeConfig);
			addMorphErrs(ctx, result);
			return ctx.fin(onFail);
		}
		return result;
	};
};
// \0~arktype/local16ofy8z0bj9p6l
var local16ofy8z0bj9p6l = ([intersectioniz85171iox0yjAllows, intersectioniz85171iox0yjApply, intersectioniz85171iox0yjTransform], ...refs) => {
	const intersection1buz7j0jkw6q4R1 = refs[0];
	const intersection1buz7j0jkw6q4R2 = refs[1];
	const intersection1buz7j0jkw6q4R3 = refs[2];
	const intersection1buz7j0jkw6q4R4 = refs[3];
	const intersection1buz7j0jkw6q4Allows = (data) => {
		if (!Array.isArray(data)) return false;
		if (!sequence1laq3b0rmddqnAllows(data)) return false;
		return true;
	};
	const intersection1buz7j0jkw6q4Apply = (data, ctx) => {
		if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
		return sequence1laq3b0rmddqnApply(data, ctx);
	};
	const intersection1buz7j0jkw6q4Transform = (data) => {
		"use strict";
		return structurefcrt6k0llx38eTransform(data);
	};
	const sequence1laq3b0rmddqnAllows = (data) => {
		for (let i = 0; i < data.length; i++) if (!intersectioniz85171iox0yjAllows(data[i])) return false;
		return true;
	};
	const sequence1laq3b0rmddqnApply = (data, ctx) => {
		for (let i = 0; i < data.length; i++) {
			ctx.path.push(i);
			if (intersection1buz7j0jkw6q4R1(ctx) && intersectioniz85171iox0yjAllows(data[i], ctx)) intersection1buz7j0jkw6q4R2(ctx, intersectioniz85171iox0yjTransform(data[i], ctx));
			else if (!intersectioniz85171iox0yjApply(data[i], ctx)) {
				ctx.path.pop();
				return false;
			}
			ctx.path.pop();
		}
		return true;
	};
	const sequence1laq3b0rmddqnTransform = (data) => {
		"use strict";
		let failed;
		let out = data;
		for (let i = 0; i < data.length; i++) {
			const element0 = data[i];
			const elementTf0 = intersectioniz85171iox0yjTransform(element0);
			if (elementTf0 !== element0) {
				if (typeof elementTf0 === "function" && elementTf0 instanceof intersection1buz7j0jkw6q4R4) failed = elementTf0.addTo(failed, i);
				else {
					if (out === data) out = intersection1buz7j0jkw6q4R3(data);
					out[i] = elementTf0;
				}
			}
		}
		if (failed) return failed;
		return out;
	};
	const structurefcrt6k0llx38eTransform = (data) => {
		"use strict";
		let failed;
		let out = data;
		const transformedSequence = sequence1laq3b0rmddqnTransform(data);
		if (transformedSequence !== data) {
			if (typeof transformedSequence === "function" && transformedSequence instanceof intersection1buz7j0jkw6q4R4) failed = transformedSequence.addTo(failed);
			else out = transformedSequence;
		}
		if (failed) return failed;
		return out;
	};
	return [
		intersection1buz7j0jkw6q4Allows,
		intersection1buz7j0jkw6q4Apply,
		intersection1buz7j0jkw6q4Transform
	];
};
// \0~arktype/union4l1g7x1n1ktm4
var union4l1g7x1n1ktm4Allows = (data, ctx) => {
	return !failsWith(ctx, data, "union", "never");
};
// \0~arktype/union1q4sc5402zeon2
var union1q4sc5402zeon2Allows = (data, ctx) => {
	switch (data) {
		case "change-body":
		case "change-title":
		case "global": return true;
	}
	return !failsWith(ctx, data, "discriminant", "\"change-body\", \"change-title\" or \"global\"");
};
// \0~arktype/union1yfuuqd1e56wtq
var union1yfuuqd1e56wtqAllows = (data, ctx) => {
	switch (data) {
		case "empty":
		case "full": return true;
	}
	return !failsWith(ctx, data, "discriminant", "\"empty\" or \"full\"");
};
// \0~arktype/intersection1vjsj8o1bji5p1
var intersection1vjsj8o1bji5p1Allows = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return !failsIn(ctx, intersection5et56k08qt8isAllows, data, "search", "a string") && (typeof data.replace === "string" || !failsKeyWith(ctx, data, "replace", "domain", "a string")) && (!("section" in data) || !(!ctx?._e || ctx._k(union4l1g7x1n1ktm4Allows, data, "section"))) && (!("target" in data) || !failsIn(ctx, union1q4sc5402zeon2Allows, data, "target")) && (!("not-found" in data) || !failsIn(ctx, union1yfuuqd1e56wtqAllows, data, "not-found"));
};
// \0~arktype/intersection1zim5t1qg2ec5
var intersection1zim5t1qg2ec5R0 = /^#{1,6}[ \t]+(?=[^\r\n]*[^# \t\r\n])\S[^\r\n]*$/;
var intersection1zim5t1qg2ec5Allows = (data, ctx) => {
	if (!(typeof data === "string")) return !failsWith(ctx, data, "domain", "a nonempty ATX heading, such as ## Release information");
	return intersection1zim5t1qg2ec5R0.test(data) || !failsWith(ctx, data, "pattern", "a nonempty ATX heading, such as ## Release information");
};
// \0~arktype/intersection62i3p01yszmt8
var intersection62i3p01yszmt8Allows = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return !failsIn(ctx, intersection1zim5t1qg2ec5Allows, data, "section", "a string") && (data.target === "change-body" || !failsKeyWith(ctx, data, "target", "unit", "\"change-body\"")) && (!("search" in data) || !(!ctx?._e || ctx._k(union4l1g7x1n1ktm4Allows, data, "search"))) && (!("replace" in data) || !(!ctx?._e || ctx._k(union4l1g7x1n1ktm4Allows, data, "replace"))) && (!("not-found" in data) || !failsIn(ctx, union1yfuuqd1e56wtqAllows, data, "not-found"));
};
// \0~arktype/unionbfe50c159oce1
var unionbfe50c159oce1Allows = (data, ctx) => {
	if (intersection1vjsj8o1bji5p1Allows(data)) return true;
	if (intersection62i3p01yszmt8Allows(data)) return true;
	return !failsBranches(ctx, [intersection1vjsj8o1bji5p1Allows, intersection62i3p01yszmt8Allows], data, listedIssue);
};
// \0~arktype/intersection1mzp2wk1ku2rhv
var intersection1mzp2wk1ku2rhvAllows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (failsIn(ctx, unionbfe50c159oce1Allows, data, i)) return false;
	return true;
};
var intersection1mzp2wk1ku2rhv = [intersection1mzp2wk1ku2rhvAllows];
// \0~arktype/cell/hole1bvjce31ffwro5
var hole1bvjce31ffwro5;
function sethole1bvjce31ffwro5() {
	hole1bvjce31ffwro5 = arguments[0];
	return true;
}
// \0~arktype/default17bewnx1wsbzt6
var default17bewnx1wsbzt6 = /* @__PURE__ */ (() => computeDefaultValueMorph("replacers", createg8kf581qpoa61(intersection1mzp2wk1ku2rhvAllows), () => hole1bvjce31ffwro5(), {}, true))();
// \0~arktype/intersection9vnb5803vfke5
var intersection9vnb5803vfke5Allows = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return !failsIn(ctx, intersection5et56k08qt8isAllows, data, "pattern", "a string") && !failsIn(ctx, intersection5et56k08qt8isAllows, data, "title-template", "a string");
};
// \0~arktype/intersection1orb00o0wqud35
var intersection1orb00o0wqud35Allows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (failsIn(ctx, intersection9vnb5803vfke5Allows, data, i)) return false;
	return true;
};
var intersection1orb00o0wqud35 = [intersection1orb00o0wqud35Allows];
// \0~arktype/cell/hole163497k0ifc9d1
var hole163497k0ifc9d1;
function sethole163497k0ifc9d1() {
	hole163497k0ifc9d1 = arguments[0];
	return true;
}
// \0~arktype/defaultsp7jf10ml5zv5
var defaultsp7jf10ml5zv5 = /* @__PURE__ */ (() => computeDefaultValueMorph("group-changes", createg8kf581qpoa61(intersection1orb00o0wqud35Allows), () => hole163497k0ifc9d1(), {}, true))();
// \0~arktype/cell/holemy4wbl1lytj4a
var holemy4wbl1lytj4a;
function setholemy4wbl1lytj4a() {
	holemy4wbl1lytj4a = arguments[0];
	return true;
}
// \0~arktype/intersectionutie9v07e2x60
var intersectionutie9v07e2x60Allows = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return !failsIn(ctx, intersectionovbqhc0t5nbksAllows, data, "labels", "an array");
};
// \0~arktype/cell/hole13hi14i0se3l62
var hole13hi14i0se3l62;
function sethole13hi14i0se3l62() {
	hole13hi14i0se3l62 = arguments[0];
	return true;
}
// \0~arktype/default1xtl8hj1xhz47t
var default1xtl8hj1xhz47t = /* @__PURE__ */ (() => computeDefaultValueMorph("major", createg8kf581qpoa61(intersectionutie9v07e2x60Allows), () => hole13hi14i0se3l62(), {}, true))();
// \0~arktype/cell/holen69ooq1k2cfhu
var holen69ooq1k2cfhu;
function setholen69ooq1k2cfhu() {
	holen69ooq1k2cfhu = arguments[0];
	return true;
}
// \0~arktype/default1qj6phw1wjryre
var default1qj6phw1wjryre = /* @__PURE__ */ (() => computeDefaultValueMorph("minor", createg8kf581qpoa61(intersectionutie9v07e2x60Allows), () => holen69ooq1k2cfhu(), {}, true))();
// \0~arktype/cell/hole105k54p1lhm7oa
var hole105k54p1lhm7oa;
function sethole105k54p1lhm7oa() {
	hole105k54p1lhm7oa = arguments[0];
	return true;
}
// \0~arktype/default19z3ow91jqtvt7
var default19z3ow91jqtvt7 = /* @__PURE__ */ (() => computeDefaultValueMorph("patch", createg8kf581qpoa61(intersectionutie9v07e2x60Allows), () => hole105k54p1lhm7oa(), {}, true))();
// \0~arktype/intersection9jcrzl0tg3atz-mvio770vsypdv
var intersection9jcrzl0tg3atzR4 = default1xtl8hj1xhz47t;
var intersection9jcrzl0tg3atzR5 = default1qj6phw1wjryre;
var intersection9jcrzl0tg3atzR6 = default19z3ow91jqtvt7;
var intersection9jcrzl0tg3atzApply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	const errN = ctx.errN;
	if (!structureh6nagt17oqbe0Allows(data, ctx)) {
		if (!((!("major" in data) || !failsIn(ctx, intersectionutie9v07e2x60Allows, data, "major")) && (!("minor" in data) || !failsIn(ctx, intersectionutie9v07e2x60Allows, data, "minor")) && (!("patch" in data) || !failsIn(ctx, intersectionutie9v07e2x60Allows, data, "patch")) && (!("default" in data) || !failsIn(ctx, union1pgndel0gv93rhAllows, data, "default")))) return false;
		if (ctx.errN > errN) return true;
	}
	return predicate1vhgqp21v2yfm0Apply(data, ctx);
};
var structureh6nagt17oqbe0Allows = (data) => {
	if (!(!("default" in data) || !!(data.default === "major" || data.default === "minor" || data.default === "patch"))) return false;
	if (!(!("major" in data) || !!intersectionutie9v07e2x60Allows(data.major))) return false;
	if (!(!("minor" in data) || !!intersectionutie9v07e2x60Allows(data.minor))) return false;
	if (!(!("patch" in data) || !!intersectionutie9v07e2x60Allows(data.patch))) return false;
	return true;
};
var structureh6nagt17oqbe0Transform = (data) => {
	"use strict";
	let failed;
	let out = data;
	if (failed) return failed;
	if (!("major" in data)) {
		out = copyOf(data);
		const defaulted = intersection9jcrzl0tg3atzR4(out);
		if (defaulted !== out) failed = defaulted.addTo(failed);
	}
	if (!("minor" in data)) {
		if (out === data) out = copyOf(data);
		const defaulted = intersection9jcrzl0tg3atzR5(out);
		if (defaulted !== out) failed = defaulted.addTo(failed);
	}
	if (!("patch" in data)) {
		if (out === data) out = copyOf(data);
		const defaulted = intersection9jcrzl0tg3atzR6(out);
		if (defaulted !== out) failed = defaulted.addTo(failed);
	}
	if (!("default" in data)) {
		if (out === data) out = copyOf(data);
		out.default = "patch";
	}
	if (failed) return failed;
	if (out !== data) keepOwn(out, data, "major", "minor", "patch", "default");
	return out;
};
var predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
	const errN = ctx.errN;
	if (!hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN) return !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data);
	return !ctx.failFast || ctx.errN === errN;
};
var intersection9jcrzl0tg3atzTransform = structureh6nagt17oqbe0Transform;
var intersection9jcrzl0tg3atz = [
	(data) => {
		if (!(data instanceof Object || Object(data) === data)) return false;
		if (!((!("default" in data) || !!(data.default === "major" || data.default === "minor" || data.default === "patch")) && (!("major" in data) || !!intersectionutie9v07e2x60Allows(data.major)) && (!("minor" in data) || !!intersectionutie9v07e2x60Allows(data.minor)) && (!("patch" in data) || !!intersectionutie9v07e2x60Allows(data.patch)))) return false;
		if (!hole1rmk9hu1qbyv9h(data, silentCtx)) return false;
		return true;
	},
	intersection9jcrzl0tg3atzApply,
	intersection9jcrzl0tg3atzTransform
];
var intersection9jcrzl0tg3atzNode = /* @__PURE__ */ (() => freeze({
	tfs: true,
	reportsPred: true,
	tApply: intersection9jcrzl0tg3atz[1],
	tTransform: intersection9jcrzl0tg3atz[2],
	allows: intersection9jcrzl0tg3atz[0]
}))();
// \0~arktype/applyrwh7c90ex0tgv
var applyrwh7c90ex0tgv = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$3 = TransformErrors) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const result = tTransform(data);
		if (result !== data && typeof result === "function" && result instanceof TransformErrors$3) {
			const ctx = new Traversal(data, runtimeConfig);
			addMorphErrs(ctx, result);
			return ctx.fin(onFail);
		}
		return result;
	};
};
// \0~arktype/cell/holerimbjp0hlx5p3
var holerimbjp0hlx5p3;
function setholerimbjp0hlx5p3() {
	holerimbjp0hlx5p3 = arguments[0];
	return true;
}
// \0~arktype/default1kmxvrc1e04pit-125jcuk1vtu6yq
var default1kmxvrc1e04pit = /* @__PURE__ */ (() => (() => {
	const intersection9jcrzl0tg3atz = intersection9jcrzl0tg3atzNode;
	return computeDefaultValueMorph("version-resolver", create1qjpmal167q2ol(applyrwh7c90ex0tgv, intersection9jcrzl0tg3atz), () => holerimbjp0hlx5p3(), {
		alters: true,
		tfs: true
	}, true);
})())();
// \0~arktype/intersectionjwoce80uu70f1
var intersectionjwoce80uu70f1Allows = (data, ctx) => {
	if (!Number.isFinite(data)) return !failsWith(ctx, data, "domain", "a number");
	if (!(data % 1 === 0) && failsWith(ctx, data, "divisor", "an integer")) return false;
	if (!(data > 0) && failsWith(ctx, data, "min", "positive")) return false;
	return true;
};
var intersectionjwoce80uu70f1 = [intersectionjwoce80uu70f1Allows];
// \0~arktype/intersectionrha7g01v95v9i
var intersectionrha7g01v95v9iAllows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (!(typeof data[i] === "string") && (!ctx?._e || failsVal(ctx, data, i, "domain", "a string"))) return false;
	return true;
};
var intersectionrha7g01v95v9i = [intersectionrha7g01v95v9iAllows];
// \0~arktype/unionfefm5c1qr4l32-1ryirv71l523op
var unionfefm5c1qr4l32 = [(data, ctx) => {
	switch (data) {
		case "date":
		case "title": return true;
	}
	return !failsWith(ctx, data, "discriminant", "\"date\" or \"title\"");
}];
// \0~arktype/union2an7911ydl9nm-113rnra1oz9vpr
var union2an7911ydl9nm = [(data, ctx) => {
	switch (data) {
		case "ascending":
		case "descending": return true;
	}
	return !failsWith(ctx, data, "discriminant", "\"ascending\" or \"descending\"");
}];
// \0~arktype/local1xujhmh1jpfifg
var local1xujhmh1jpfifg = ([intersectionjwoce80uu70f1Allows], [intersectionrha7g01v95v9iAllows], [intersection1mzp2wk1ku2rhvAllows], [intersection1orb00o0wqud35Allows], [intersection1buz7j0jkw6q4Allows, intersection1buz7j0jkw6q4Apply, intersection1buz7j0jkw6q4Transform], [intersection9jcrzl0tg3atzAllows, intersection9jcrzl0tg3atzApply, intersection9jcrzl0tg3atzTransform], [union1k1fv9g0ordwelAllows, union1k1fv9g0ordwelApply, union1k1fv9g0ordwelTransform], [union70lvwf156dqqyAllows, union70lvwf156dqqyApply, union70lvwf156dqqyTransform], [unionmzsp1a11bklzeAllows], [unionfefm5c1qr4l32Allows], [union2an7911ydl9nmAllows], ...refs) => {
	const intersection1v8en7v0sdemxqR0 = refs[0];
	const intersection1v8en7v0sdemxqR1 = refs[1];
	const intersection1v8en7v0sdemxqR4 = refs[2];
	const intersection1v8en7v0sdemxqR5 = refs[3];
	const intersection1v8en7v0sdemxqR6 = refs[4];
	const intersection1v8en7v0sdemxqR7 = refs[5];
	const intersection1v8en7v0sdemxqR8 = refs[6];
	const intersection1v8en7v0sdemxqR9 = refs[7];
	const intersection1v8en7v0sdemxqR10 = refs[8];
	const intersection1v8en7v0sdemxqR11 = refs[9];
	const intersection1v8en7v0sdemxqR12 = refs[10];
	const intersection1v8en7v0sdemxqR13 = refs[11];
	const intersection1v8en7v0sdemxqR14 = refs[12];
	const intersection1v8en7v0sdemxqR15 = refs[13];
	const intersection1v8en7v0sdemxqR16 = refs[14];
	const intersection1v8en7v0sdemxqR17 = refs[15];
	const intersection1v8en7v0sdemxqR18 = refs[16];
	const intersection1v8en7v0sdemxqR19 = refs[17];
	const intersection1v8en7v0sdemxqR20 = refs[18];
	const intersection1v8en7v0sdemxqAllows = (data) => {
		if (!(data instanceof Object || Object(data) === data)) return false;
		if (!((!("include-commits" in data) || !!(typeof data["include-commits"] === "boolean")) && (!("change-authors-exclude-bots" in data) || !!(typeof data["change-authors-exclude-bots"] === "boolean")) && (!("filter-by-commitish" in data) || !!(typeof data["filter-by-commitish"] === "boolean")) && (!("pull-request-limit" in data) || !!intersectionjwoce80uu70f1Allows(data["pull-request-limit"])) && (!("history-limit" in data) || !!intersectionjwoce80uu70f1Allows(data["history-limit"])) && (!("change-template" in data) || !!(typeof data["change-template"] === "string")) && (!("pr-template" in data) || !!(typeof data["pr-template"] === "string")) && (!("commit-template" in data) || !!(typeof data["commit-template"] === "string")) && (!("change-author-template" in data) || !!(typeof data["change-author-template"] === "string")) && (!("change-authors-separator" in data) || !!(typeof data["change-authors-separator"] === "string")) && (!("change-authors-final-separator" in data) || !!(typeof data["change-authors-final-separator"] === "string")) && (!("change-title-escapes" in data) || !!(typeof data["change-title-escapes"] === "string")) && (!("change-body-escapes" in data) || !!(typeof data["change-body-escapes"] === "string")) && (!("no-changes-template" in data) || !!(typeof data["no-changes-template"] === "string")) && (!("version-template" in data) || !!(typeof data["version-template"] === "string")) && (!("name-template" in data) || !!(typeof data["name-template"] === "string")) && (!("tag-prefix" in data) || !!(typeof data["tag-prefix"] === "string")) && (!("tag-template" in data) || !!(typeof data["tag-template"] === "string")) && (!("new-contributor-template" in data) || !!(typeof data["new-contributor-template"] === "string")) && (!("no-new-contributor-template" in data) || !!(typeof data["no-new-contributor-template"] === "string")) && (!("no-contributors-template" in data) || !!(typeof data["no-contributors-template"] === "string")) && (!("sort-by" in data) || !!(data["sort-by"] === "date" || data["sort-by"] === "title")) && (!("sort-direction" in data) || !!(data["sort-direction"] === "ascending" || data["sort-direction"] === "descending")) && (!("exclude-labels" in data) || !!intersectionrha7g01v95v9iAllows(data["exclude-labels"])) && (!("include-labels" in data) || !!intersectionrha7g01v95v9iAllows(data["include-labels"])) && (!("include-paths" in data) || !!intersectionrha7g01v95v9iAllows(data["include-paths"])) && (!("exclude-paths" in data) || !!intersectionrha7g01v95v9iAllows(data["exclude-paths"])) && (!("exclude-contributors" in data) || !!intersectionrha7g01v95v9iAllows(data["exclude-contributors"])) && (!("replacers" in data) || !!intersection1mzp2wk1ku2rhvAllows(data.replacers)) && (!("group-changes" in data) || !!intersection1orb00o0wqud35Allows(data["group-changes"])) && (!("categories" in data) || !!intersection1buz7j0jkw6q4Allows(data.categories)) && (!("version-resolver" in data) || !!intersection9jcrzl0tg3atzAllows(data["version-resolver"])) && (!("category-template" in data) || !!(typeof data["category-template"] === "string")) && (!("template" in data) || !!(typeof data.template === "string")) && (!("latest" in data) || !!union1k1fv9g0ordwelAllows(data.latest)) && (!("prerelease" in data) || !!union70lvwf156dqqyAllows(data.prerelease)) && (!("prerelease-identifier" in data) || !!(typeof data["prerelease-identifier"] === "string")) && (!("include-pre-releases" in data) || !!union70lvwf156dqqyAllows(data["include-pre-releases"])) && (!("commitish" in data) || !!(typeof data.commitish === "string")) && (!("header" in data) || !!(typeof data.header === "string")) && (!("footer" in data) || !!(typeof data.footer === "string")) && (!("filter-by-range" in data) || !!(typeof data["filter-by-range"] === "string")))) return false;
		if (!intersection1v8en7v0sdemxqR0(data, intersection1v8en7v0sdemxqR1)) return false;
		return true;
	};
	const intersection1v8en7v0sdemxqApply = (data, ctx) => {
		if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
		const errN = ctx.errN;
		if (!structure18ki3ty1xr8ze6Allows(data, ctx)) {
			if (!((!("include-commits" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "include-commits")) && (!("change-template" in data) || !(!(typeof data["change-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "change-template", "domain", "a string")))) && (!("pr-template" in data) || !(!(typeof data["pr-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "pr-template", "domain", "a string")))) && (!("commit-template" in data) || !(!(typeof data["commit-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "commit-template", "domain", "a string")))) && (!("change-author-template" in data) || !(!(typeof data["change-author-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "change-author-template", "domain", "a string")))) && (!("change-authors-exclude-bots" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "change-authors-exclude-bots")) && (!("change-authors-separator" in data) || !(!(typeof data["change-authors-separator"] === "string") && (!ctx?._e || failsVal(ctx, data, "change-authors-separator", "domain", "a string")))) && (!("change-authors-final-separator" in data) || !(!(typeof data["change-authors-final-separator"] === "string") && (!ctx?._e || failsVal(ctx, data, "change-authors-final-separator", "domain", "a string")))) && (!("change-title-escapes" in data) || !(!(typeof data["change-title-escapes"] === "string") && (!ctx?._e || failsVal(ctx, data, "change-title-escapes", "domain", "a string")))) && (!("change-body-escapes" in data) || !(!(typeof data["change-body-escapes"] === "string") && (!ctx?._e || failsVal(ctx, data, "change-body-escapes", "domain", "a string")))) && (!("no-changes-template" in data) || !(!(typeof data["no-changes-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "no-changes-template", "domain", "a string")))) && (!("version-template" in data) || !(!(typeof data["version-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "version-template", "domain", "a string")))) && (!("name-template" in data) || !(!(typeof data["name-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "name-template", "domain", "a string")))) && (!("tag-prefix" in data) || !(!(typeof data["tag-prefix"] === "string") && (!ctx?._e || failsVal(ctx, data, "tag-prefix", "domain", "a string")))) && (!("tag-template" in data) || !(!(typeof data["tag-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "tag-template", "domain", "a string")))) && (!("exclude-labels" in data) || !failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "exclude-labels")) && (!("include-labels" in data) || !failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "include-labels")) && (!("include-paths" in data) || !failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "include-paths")) && (!("exclude-paths" in data) || !failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "exclude-paths")) && (!("exclude-contributors" in data) || !failsIn(ctx, intersectionrha7g01v95v9iAllows, data, "exclude-contributors")) && (!("new-contributor-template" in data) || !(!(typeof data["new-contributor-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "new-contributor-template", "domain", "a string")))) && (!("no-new-contributor-template" in data) || !(!(typeof data["no-new-contributor-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "no-new-contributor-template", "domain", "a string")))) && (!("no-contributors-template" in data) || !(!(typeof data["no-contributors-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "no-contributors-template", "domain", "a string")))) && (!("sort-by" in data) || !failsIn(ctx, unionfefm5c1qr4l32Allows, data, "sort-by")) && (!("sort-direction" in data) || !failsIn(ctx, union2an7911ydl9nmAllows, data, "sort-direction")) && (!("filter-by-commitish" in data) || !failsIn(ctx, unionmzsp1a11bklzeAllows, data, "filter-by-commitish")) && (!("pull-request-limit" in data) || !failsIn(ctx, intersectionjwoce80uu70f1Allows, data, "pull-request-limit")) && (!("history-limit" in data) || !failsIn(ctx, intersectionjwoce80uu70f1Allows, data, "history-limit")) && (!("replacers" in data) || !failsIn(ctx, intersection1mzp2wk1ku2rhvAllows, data, "replacers")) && (!("group-changes" in data) || !failsIn(ctx, intersection1orb00o0wqud35Allows, data, "group-changes")) && optional1kw0fjp1xbkcu9Apply(data, ctx) && optional1c03o8h0mk3044Apply(data, ctx) && (!("category-template" in data) || !(!(typeof data["category-template"] === "string") && (!ctx?._e || failsVal(ctx, data, "category-template", "domain", "a string")))) && (!("template" in data) || !(!(typeof data.template === "string") && (!ctx?._e || failsVal(ctx, data, "template", "domain", "a string")))) && optionall0rmd407ruvmzApply(data, ctx) && optionalj9fxvx0y3q7gkApply(data, ctx) && (!("prerelease-identifier" in data) || !(!(typeof data["prerelease-identifier"] === "string") && (!ctx?._e || failsVal(ctx, data, "prerelease-identifier", "domain", "a string")))) && optional1dey0ae06icf19Apply(data, ctx) && (!("commitish" in data) || !(!(typeof data.commitish === "string") && (!ctx?._e || failsVal(ctx, data, "commitish", "domain", "a string")))) && (!("header" in data) || !(!(typeof data.header === "string") && (!ctx?._e || failsVal(ctx, data, "header", "domain", "a string")))) && (!("footer" in data) || !(!(typeof data.footer === "string") && (!ctx?._e || failsVal(ctx, data, "footer", "domain", "a string")))) && (!("filter-by-range" in data) || !(!(typeof data["filter-by-range"] === "string") && (!ctx?._e || failsVal(ctx, data, "filter-by-range", "domain", "a string")))))) return false;
			if (ctx.errN > errN) return true;
		}
		return predicate1vhgqp21v2yfm0Apply(data, ctx);
	};
	const structure18ki3ty1xr8ze6Allows = (data) => {
		if (!(!("include-commits" in data) || !!(typeof data["include-commits"] === "boolean"))) return false;
		if (!(!("change-authors-exclude-bots" in data) || !!(typeof data["change-authors-exclude-bots"] === "boolean"))) return false;
		if (!(!("filter-by-commitish" in data) || !!(typeof data["filter-by-commitish"] === "boolean"))) return false;
		if (!(!("pull-request-limit" in data) || !!intersectionjwoce80uu70f1Allows(data["pull-request-limit"]))) return false;
		if (!(!("history-limit" in data) || !!intersectionjwoce80uu70f1Allows(data["history-limit"]))) return false;
		if (!(!("change-template" in data) || !!(typeof data["change-template"] === "string"))) return false;
		if (!(!("pr-template" in data) || !!(typeof data["pr-template"] === "string"))) return false;
		if (!(!("commit-template" in data) || !!(typeof data["commit-template"] === "string"))) return false;
		if (!(!("change-author-template" in data) || !!(typeof data["change-author-template"] === "string"))) return false;
		if (!(!("change-authors-separator" in data) || !!(typeof data["change-authors-separator"] === "string"))) return false;
		if (!(!("change-authors-final-separator" in data) || !!(typeof data["change-authors-final-separator"] === "string"))) return false;
		if (!(!("change-title-escapes" in data) || !!(typeof data["change-title-escapes"] === "string"))) return false;
		if (!(!("change-body-escapes" in data) || !!(typeof data["change-body-escapes"] === "string"))) return false;
		if (!(!("no-changes-template" in data) || !!(typeof data["no-changes-template"] === "string"))) return false;
		if (!(!("version-template" in data) || !!(typeof data["version-template"] === "string"))) return false;
		if (!(!("name-template" in data) || !!(typeof data["name-template"] === "string"))) return false;
		if (!(!("tag-prefix" in data) || !!(typeof data["tag-prefix"] === "string"))) return false;
		if (!(!("tag-template" in data) || !!(typeof data["tag-template"] === "string"))) return false;
		if (!(!("new-contributor-template" in data) || !!(typeof data["new-contributor-template"] === "string"))) return false;
		if (!(!("no-new-contributor-template" in data) || !!(typeof data["no-new-contributor-template"] === "string"))) return false;
		if (!(!("no-contributors-template" in data) || !!(typeof data["no-contributors-template"] === "string"))) return false;
		if (!(!("sort-by" in data) || !!(data["sort-by"] === "date" || data["sort-by"] === "title"))) return false;
		if (!(!("sort-direction" in data) || !!(data["sort-direction"] === "ascending" || data["sort-direction"] === "descending"))) return false;
		if (!(!("exclude-labels" in data) || !!intersectionrha7g01v95v9iAllows(data["exclude-labels"]))) return false;
		if (!(!("include-labels" in data) || !!intersectionrha7g01v95v9iAllows(data["include-labels"]))) return false;
		if (!(!("include-paths" in data) || !!intersectionrha7g01v95v9iAllows(data["include-paths"]))) return false;
		if (!(!("exclude-paths" in data) || !!intersectionrha7g01v95v9iAllows(data["exclude-paths"]))) return false;
		if (!(!("exclude-contributors" in data) || !!intersectionrha7g01v95v9iAllows(data["exclude-contributors"]))) return false;
		if (!(!("replacers" in data) || !!intersection1mzp2wk1ku2rhvAllows(data.replacers))) return false;
		if (!(!("group-changes" in data) || !!intersection1orb00o0wqud35Allows(data["group-changes"]))) return false;
		if (!(!("categories" in data) || !!intersection1buz7j0jkw6q4Allows(data.categories))) return false;
		if (!(!("version-resolver" in data) || !!intersection9jcrzl0tg3atzAllows(data["version-resolver"]))) return false;
		if (!(!("category-template" in data) || !!(typeof data["category-template"] === "string"))) return false;
		if (!(!("template" in data) || !!(typeof data.template === "string"))) return false;
		if (!(!("latest" in data) || !!union1k1fv9g0ordwelAllows(data.latest))) return false;
		if (!(!("prerelease" in data) || !!union70lvwf156dqqyAllows(data.prerelease))) return false;
		if (!(!("prerelease-identifier" in data) || !!(typeof data["prerelease-identifier"] === "string"))) return false;
		if (!(!("include-pre-releases" in data) || !!union70lvwf156dqqyAllows(data["include-pre-releases"]))) return false;
		if (!(!("commitish" in data) || !!(typeof data.commitish === "string"))) return false;
		if (!(!("header" in data) || !!(typeof data.header === "string"))) return false;
		if (!(!("footer" in data) || !!(typeof data.footer === "string"))) return false;
		if (!(!("filter-by-range" in data) || !!(typeof data["filter-by-range"] === "string"))) return false;
		return true;
	};
	const structure18ki3ty1xr8ze6Transform = (data, ctx) => {
		"use strict";
		const errN = ctx.errN;
		let out = data;
		const value0 = data.categories;
		let transformed0 = value0;
		if ("categories" in data) transformed0 = intersection1buz7j0jkw6q4Transform(value0);
		if (transformed0 !== value0) {
			if (typeof transformed0 === "function" && transformed0 instanceof intersection1v8en7v0sdemxqR4) intersection1v8en7v0sdemxqR5(ctx, transformed0, "categories");
			else {
				out = intersection1v8en7v0sdemxqR6(data);
				intersection1v8en7v0sdemxqR7(out, "categories", transformed0);
			}
		}
		const value1 = data["version-resolver"];
		let transformed1 = value1;
		if ("version-resolver" in data) transformed1 = intersection9jcrzl0tg3atzTransform(value1);
		if (transformed1 !== value1) {
			if (typeof transformed1 === "function" && transformed1 instanceof intersection1v8en7v0sdemxqR4) intersection1v8en7v0sdemxqR5(ctx, transformed1, "version-resolver");
			else {
				if (out === data) out = intersection1v8en7v0sdemxqR6(data);
				intersection1v8en7v0sdemxqR7(out, "version-resolver", transformed1);
			}
		}
		const value2 = data.latest;
		let transformed2 = value2;
		if ("latest" in data) {
			ctx.path.push("latest");
			transformed2 = union1k1fv9g0ordwelTransform(value2, ctx);
			ctx.path.pop();
		}
		if (!Object.is(transformed2, value2)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			intersection1v8en7v0sdemxqR7(out, "latest", transformed2);
		}
		const value3 = data.prerelease;
		let transformed3 = value3;
		if ("prerelease" in data) {
			ctx.path.push("prerelease");
			transformed3 = union70lvwf156dqqyTransform(value3, ctx);
			ctx.path.pop();
		}
		if (!Object.is(transformed3, value3)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			intersection1v8en7v0sdemxqR7(out, "prerelease", transformed3);
		}
		const value4 = data["include-pre-releases"];
		let transformed4 = value4;
		if ("include-pre-releases" in data) {
			ctx.path.push("include-pre-releases");
			transformed4 = union70lvwf156dqqyTransform(value4, ctx);
			ctx.path.pop();
		}
		if (!Object.is(transformed4, value4)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			intersection1v8en7v0sdemxqR7(out, "include-pre-releases", transformed4);
		}
		if (ctx.errN > errN) return data;
		if (!("include-commits" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["include-commits"] = false;
		}
		if (!("change-template" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["change-template"] = "* $CHANGE_TITLE ($CHANGE_REFERENCE) $CHANGE_AUTHORS";
		}
		if (!("change-author-template" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["change-author-template"] = "$AUTHOR_MENTION";
		}
		if (!("change-authors-exclude-bots" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["change-authors-exclude-bots"] = false;
		}
		if (!("change-authors-separator" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["change-authors-separator"] = ", ";
		}
		if (!("no-changes-template" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["no-changes-template"] = "* No changes";
		}
		if (!("version-template" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["version-template"] = "$MAJOR.$MINOR.$PATCH$PRERELEASE";
		}
		if (!("exclude-labels" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			const defaulted = intersection1v8en7v0sdemxqR8(out);
			if (defaulted !== out) intersection1v8en7v0sdemxqR5(ctx, defaulted);
		}
		if (!("include-labels" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			const defaulted = intersection1v8en7v0sdemxqR9(out);
			if (defaulted !== out) intersection1v8en7v0sdemxqR5(ctx, defaulted);
		}
		if (!("include-paths" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			const defaulted = intersection1v8en7v0sdemxqR10(out);
			if (defaulted !== out) intersection1v8en7v0sdemxqR5(ctx, defaulted);
		}
		if (!("exclude-paths" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			const defaulted = intersection1v8en7v0sdemxqR11(out);
			if (defaulted !== out) intersection1v8en7v0sdemxqR5(ctx, defaulted);
		}
		if (!("exclude-contributors" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			const defaulted = intersection1v8en7v0sdemxqR12(out);
			if (defaulted !== out) intersection1v8en7v0sdemxqR5(ctx, defaulted);
		}
		if (!("new-contributor-template" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["new-contributor-template"] = "* $AUTHOR_MENTION made their first contribution in $CHANGE_REFERENCE";
		}
		if (!("no-new-contributor-template" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["no-new-contributor-template"] = "* No new contributors";
		}
		if (!("no-contributors-template" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["no-contributors-template"] = "No contributors";
		}
		if (!("sort-by" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["sort-by"] = "date";
		}
		if (!("sort-direction" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["sort-direction"] = "descending";
		}
		if (!("filter-by-commitish" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["filter-by-commitish"] = false;
		}
		if (!("pull-request-limit" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["pull-request-limit"] = 5;
		}
		if (!("history-limit" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["history-limit"] = 15;
		}
		if (!("replacers" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			const defaulted = intersection1v8en7v0sdemxqR13(out);
			if (defaulted !== out) intersection1v8en7v0sdemxqR5(ctx, defaulted);
		}
		if (!("group-changes" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			const defaulted = intersection1v8en7v0sdemxqR14(out);
			if (defaulted !== out) intersection1v8en7v0sdemxqR5(ctx, defaulted);
		}
		if (!("categories" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			const defaulted = intersection1v8en7v0sdemxqR15(out);
			if (defaulted !== out) intersection1v8en7v0sdemxqR5(ctx, defaulted);
		}
		if (!("version-resolver" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			const defaulted = intersection1v8en7v0sdemxqR16(out);
			if (defaulted !== out) intersection1v8en7v0sdemxqR5(ctx, defaulted);
		}
		if (!("category-template" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out["category-template"] = "## $TITLE";
		}
		if (!("template" in data)) {
			if (out === data) out = intersection1v8en7v0sdemxqR6(data);
			out.template = "";
		}
		if (ctx.errN > errN) return data;
		if (out !== data) intersection1v8en7v0sdemxqR17(out, data, "include-commits", "change-template", "pr-template", "commit-template", "change-author-template", "change-authors-exclude-bots", "change-authors-separator", "change-authors-final-separator", "change-title-escapes", "change-body-escapes", "no-changes-template", "version-template", "name-template", "tag-prefix", "tag-template", "exclude-labels", "include-labels", "include-paths", "exclude-paths", "exclude-contributors", "new-contributor-template", "no-new-contributor-template", "no-contributors-template", "sort-by", "sort-direction", "filter-by-commitish", "pull-request-limit", "history-limit", "replacers", "group-changes", "categories", "version-resolver", "category-template", "template", "latest", "prerelease", "prerelease-identifier", "include-pre-releases", "commitish", "header", "footer", "filter-by-range");
		return out;
	};
	const optional1kw0fjp1xbkcu9Apply = (data, ctx) => {
		if ("categories" in data) {
			ctx.path.push("categories");
			if (intersection1v8en7v0sdemxqR18(ctx) && intersection1buz7j0jkw6q4Allows(data.categories, ctx)) intersection1v8en7v0sdemxqR19(ctx, intersection1buz7j0jkw6q4Transform(data.categories, ctx));
			else if (!intersection1buz7j0jkw6q4Apply(data.categories, ctx)) {
				ctx.path.pop();
				return false;
			}
			ctx.path.pop();
		}
		return true;
	};
	const optional1c03o8h0mk3044Apply = (data, ctx) => {
		if ("version-resolver" in data) {
			ctx.path.push("version-resolver");
			if (intersection1v8en7v0sdemxqR18(ctx) && intersection9jcrzl0tg3atzAllows(data["version-resolver"], ctx)) intersection1v8en7v0sdemxqR19(ctx, intersection9jcrzl0tg3atzTransform(data["version-resolver"], ctx));
			else if (!intersection9jcrzl0tg3atzApply(data["version-resolver"], ctx)) {
				ctx.path.pop();
				return false;
			}
			ctx.path.pop();
		}
		return true;
	};
	const optionall0rmd407ruvmzApply = (data, ctx) => {
		if ("latest" in data) {
			ctx.path.push("latest");
			if (intersection1v8en7v0sdemxqR18(ctx) && union1k1fv9g0ordwelAllows(data.latest, ctx)) intersection1v8en7v0sdemxqR19(ctx, union1k1fv9g0ordwelTransform(data.latest, ctx));
			else if (!union1k1fv9g0ordwelApply(data.latest, ctx)) {
				ctx.path.pop();
				return false;
			}
			ctx.path.pop();
		}
		return true;
	};
	const optionalj9fxvx0y3q7gkApply = (data, ctx) => {
		if ("prerelease" in data) {
			ctx.path.push("prerelease");
			if (intersection1v8en7v0sdemxqR18(ctx) && union70lvwf156dqqyAllows(data.prerelease, ctx)) intersection1v8en7v0sdemxqR19(ctx, union70lvwf156dqqyTransform(data.prerelease, ctx));
			else if (!union70lvwf156dqqyApply(data.prerelease, ctx)) {
				ctx.path.pop();
				return false;
			}
			ctx.path.pop();
		}
		return true;
	};
	const optional1dey0ae06icf19Apply = (data, ctx) => {
		if ("include-pre-releases" in data) {
			ctx.path.push("include-pre-releases");
			if (intersection1v8en7v0sdemxqR18(ctx) && union70lvwf156dqqyAllows(data["include-pre-releases"], ctx)) intersection1v8en7v0sdemxqR19(ctx, union70lvwf156dqqyTransform(data["include-pre-releases"], ctx));
			else if (!union70lvwf156dqqyApply(data["include-pre-releases"], ctx)) {
				ctx.path.pop();
				return false;
			}
			ctx.path.pop();
		}
		return true;
	};
	const predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
		const errN = ctx.errN;
		if (!intersection1v8en7v0sdemxqR0(data, ctx) && ctx.errN === errN) return !failsAt(ctx, intersection1v8en7v0sdemxqR20, data);
		return !ctx.failFast || ctx.errN === errN;
	};
	return [
		intersection1v8en7v0sdemxqAllows,
		intersection1v8en7v0sdemxqApply,
		structure18ki3ty1xr8ze6Transform
	];
};
// \0~arktype/apply106evgj07p5a3x
var apply106evgj07p5a3x = (node, allows = node.allows, tTransform = node.tTransform) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const ctx = new Traversal(data, runtimeConfig);
		const result = tTransform(data, ctx);
		return ctx.hasError() ? ctx.fin(onFail) : result;
	};
};
// \0~arktype/applyq6q0ur0nl1sss
var applyq6q0ur0nl1sss = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$2 = TransformErrors) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const result = tTransform(data);
		if (result !== data && typeof result === "function" && result instanceof TransformErrors$2) {
			const ctx = new Traversal(data, runtimeConfig);
			addMorphErrs(ctx, result);
			return ctx.fin(onFail);
		}
		return result;
	};
};
// \0~arktype/applyo3lozd0epudhm
var applyo3lozd0epudhm = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$1 = TransformErrors) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const result = tTransform(data);
		if (result !== data && typeof result === "function" && result instanceof TransformErrors$1) {
			const ctx = new Traversal(data, runtimeConfig);
			addMorphErrs(ctx, result);
			return ctx.fin(onFail);
		}
		return result;
	};
};
// \0~arktype/1tcow5r0ru1517-1ld2phr0zaz5z3
var interned0 = {};
var interned1 = {};
var interned2 = {};
var interned4 = {};
var interned6 = {};
var factory0 = (p0) => {
	checkHeld(p0);
	return internIn(interned0, [], () => {
		const shape0 = {};
		const traversals0 = localplp86m0247trv(intersection5et56k08qt8is, intersectionovbqhc0t5nbks, unionmzsp1a11bklze, hole1rmk9hu1qbyv9h, silentCtx, copyOf, (data, ctx) => default0(data, ctx), (data, ctx) => default1(data, ctx), keepOwn, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
		freeze(assign(shape0, {
			tfs: true,
			reportsPred: true,
			tApply: traversals0[1],
			tTransform: traversals0[2],
			allows: traversals0[0]
		}));
		const validator0 = create1qlp00v14uo0jp(apply1v5ctub0djtycx, shape0);
		const validator1 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows);
		const default0 = computeDefaultValueMorph("types", validator1, emptyCollectionDefaults["[]"], {}, true);
		const default1 = computeDefaultValueMorph("scopes", validator1, emptyCollectionDefaults["[]"], {}, true);
		return validator0;
	});
};
var factory1 = (p0, p1) => {
	checkHeld(p0);
	checkHeld(p1);
	return internIn(interned1, [], () => {
		const shape0 = {};
		const traversals0 = localplp86m0247trv(intersection5et56k08qt8is, intersectionovbqhc0t5nbks, unionmzsp1a11bklze, hole1rmk9hu1qbyv9h, silentCtx, copyOf, (data, ctx) => default0(data, ctx), (data, ctx) => default1(data, ctx), keepOwn, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
		const traversals1 = localc2dk8i02vrybz(traversals0, unitm6wbtp15ljksq);
		const traversals2 = localnw0tun14iovf8(traversals1, intersection5et56k08qt8is, intersectionovbqhc0t5nbks, union1pryo3f00kvto7, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, copyOf, setOwnValue, (data, ctx) => default2(data, ctx), (data, ctx) => default3(data, ctx), keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
		freeze(assign(shape0, {
			tfs: true,
			reportsPred: true,
			tApply: traversals2[1],
			tTransform: traversals2[2],
			allows: traversals2[0]
		}));
		const validator0 = create1qlp00v14uo0jp(apply1v5ctub0djtycx, shape0);
		const validator1 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows);
		const default0 = computeDefaultValueMorph("types", validator1, emptyCollectionDefaults["[]"], {}, true);
		const default1 = computeDefaultValueMorph("scopes", validator1, emptyCollectionDefaults["[]"], {}, true);
		const default2 = computeDefaultValueMorph("labels", validator1, emptyCollectionDefaults["[]"], {}, true);
		const default3 = computeDefaultValueMorph("paths", validator1, emptyCollectionDefaults["[]"], {}, true);
		return validator0;
	});
};
var factory2 = (p0, p1) => {
	checkHeld(p0);
	checkHeld(p1);
	return internIn(interned2, [], () => {
		const shape0 = {};
		const traversals0 = localplp86m0247trv(intersection5et56k08qt8is, intersectionovbqhc0t5nbks, unionmzsp1a11bklze, hole1rmk9hu1qbyv9h, silentCtx, copyOf, (data, ctx) => default0(data, ctx), (data, ctx) => default1(data, ctx), keepOwn, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
		const traversals1 = localc2dk8i02vrybz(traversals0, unitm6wbtp15ljksq);
		const traversals2 = localnw0tun14iovf8(traversals1, intersection5et56k08qt8is, intersectionovbqhc0t5nbks, union1pryo3f00kvto7, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, copyOf, setOwnValue, (data, ctx) => default2(data, ctx), (data, ctx) => default3(data, ctx), keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
		const traversals3 = local2nhopt0f9egf2(traversals2, transformsValid, transformedInApply, copyOf, TransformErrors);
		freeze(assign(shape0, {
			tfs: true,
			reportsPred: true,
			tApply: traversals3[1],
			tTransform: traversals3[2],
			allows: traversals3[0]
		}));
		const validator0 = create1qlp00v14uo0jp(apply1v5ctub0djtycx, shape0);
		const validator1 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows);
		const default0 = computeDefaultValueMorph("types", validator1, emptyCollectionDefaults["[]"], {}, true);
		const default1 = computeDefaultValueMorph("scopes", validator1, emptyCollectionDefaults["[]"], {}, true);
		const default2 = computeDefaultValueMorph("labels", validator1, emptyCollectionDefaults["[]"], {}, true);
		const default3 = computeDefaultValueMorph("paths", validator1, emptyCollectionDefaults["[]"], {}, true);
		return validator0;
	});
};
var factory4 = (p0, p1, p2) => {
	setholepak33s1q8cc7f(p2);
	checkHeld(p0);
	checkHeld(p1);
	return internIn(interned4, [], () => {
		const shape0 = {};
		const traversals0 = local141coj408bidnr(intersectionwve2cq1v1laqo, intersection5et56k08qt8is, intersectionovbqhc0t5nbks, morphen7ku20ozzyr5, union1e85a5u0imqz4s, unionmzsp1a11bklze, union1pgndel0gv93rh, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, copyOf, setOwnValue, (data, ctx) => default0(data, ctx), default1c6bku812p9s93, keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
		freeze(assign(shape0, {
			tfs: true,
			reportsPred: true,
			tApply: traversals0[1],
			tTransform: traversals0[2],
			allows: traversals0[0]
		}));
		const validator0 = create1qlp00v14uo0jp(apply1v5ctub0djtycx, shape0);
		const validator4 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows);
		const default0 = computeDefaultValueMorph("labels", validator4, emptyCollectionDefaults["[]"], {}, true);
		return validator0;
	});
};
var factory6 = (p0, p1, p2, p3, p4, p5, p6, p7) => {
	sethole1bvjce31ffwro5(p1);
	sethole163497k0ifc9d1(p2);
	setholemy4wbl1lytj4a(p4);
	setholerimbjp0hlx5p3(p6);
	checkHeld(p0);
	checkHeld(p3);
	checkHeld(p5);
	checkFacts(describeShape(p7), "an object with keys latest?, prerelease?, prerelease-identifier?, include-pre-releases?, commitish?, header?, footer?, filter-by-range?");
	checkInput(p7["prerelease-identifier?"], "string");
	checkInput(p7["commitish?"], "string");
	checkInput(p7["header?"], "string");
	checkInput(p7["footer?"], "string");
	checkInput(p7["filter-by-range?"], "string");
	return internIn(interned6, [], () => {
		const shape0 = {};
		const shape1 = {};
		const traversals0 = local141coj408bidnr(intersectionwve2cq1v1laqo, intersection5et56k08qt8is, intersectionovbqhc0t5nbks, morphen7ku20ozzyr5, union1e85a5u0imqz4s, unionmzsp1a11bklze, union1pgndel0gv93rh, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, copyOf, setOwnValue, (data, ctx) => default0(data, ctx), default1c6bku812p9s93, keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
		const traversals1 = local16ofy8z0bj9p6l(traversals0, transformsValid, transformedInApply, copyOf, TransformErrors);
		const traversals2 = local1xujhmh1jpfifg(intersectionjwoce80uu70f1, intersectionrha7g01v95v9i, intersection1mzp2wk1ku2rhv, intersection1orb00o0wqud35, traversals1, intersection9jcrzl0tg3atz, union1k1fv9g0ordwel, union70lvwf156dqqy, unionmzsp1a11bklze, unionfefm5c1qr4l32, union2an7911ydl9nm, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, addMorphErrs, copyOf, setOwnValue, (data, ctx) => default1(data, ctx), (data, ctx) => default2(data, ctx), (data, ctx) => default3(data, ctx), (data, ctx) => default4(data, ctx), (data, ctx) => default5(data, ctx), default17bewnx1wsbzt6, defaultsp7jf10ml5zv5, (data, ctx) => default6(data, ctx), default1kmxvrc1e04pit, keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
		const traversals3 = local141coj408bidnr(intersectionwve2cq1v1laqo, intersection5et56k08qt8is, intersectionovbqhc0t5nbks, morphen7ku20ozzyr5, union1e85a5u0imqz4s, unionmzsp1a11bklze, union1pgndel0gv93rh, hole1rmk9hu1qbyv9h, silentCtx, TransformErrors, copyOf, setOwnValue, (data, ctx) => default0(data, ctx), default1c6bku812p9s93, keepOwn, transformsValid, transformedInApply, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })));
		local16ofy8z0bj9p6l(traversals3, transformsValid, transformedInApply, copyOf, TransformErrors);
		freeze(assign(shape0, {
			tfs: true,
			reportsPred: true,
			tApply: traversals2[1],
			tTransform: traversals2[2],
			allows: traversals2[0]
		}));
		freeze(assign(shape1, {
			tfs: true,
			reportsPred: true,
			tApply: traversals1[1],
			tTransform: traversals1[2],
			allows: traversals1[0]
		}));
		const validator0 = create1qlp00v14uo0jp(apply106evgj07p5a3x, shape0);
		const validator4 = createg8kf581qpoa61(intersectionovbqhc0t5nbksAllows);
		const validator8 = create1qjpmal167q2ol(applyq6q0ur0nl1sss, shape1);
		const validator11 = createg8kf581qpoa61(intersectionrha7g01v95v9iAllows);
		const default0 = computeDefaultValueMorph("labels", validator4, emptyCollectionDefaults["[]"], {}, true);
		const default1 = computeDefaultValueMorph("exclude-labels", validator11, emptyCollectionDefaults["[]"], {}, true);
		const default2 = computeDefaultValueMorph("include-labels", validator11, emptyCollectionDefaults["[]"], {}, true);
		const default3 = computeDefaultValueMorph("include-paths", validator11, emptyCollectionDefaults["[]"], {}, true);
		const default4 = computeDefaultValueMorph("exclude-paths", validator11, emptyCollectionDefaults["[]"], {}, true);
		const default5 = computeDefaultValueMorph("exclude-contributors", validator11, emptyCollectionDefaults["[]"], {}, true);
		const default6 = computeDefaultValueMorph("categories", validator8, holemy4wbl1lytj4a, {
			alters: true,
			tfs: true
		}, true);
		return validator0;
	});
};
// packages/core/src/config/config.schema.ts
var conventionalObjectSchema = /* @__PURE__ */ factory0(plainObject);
/**
* A single set of predicates that are combined with AND logic.
* All specified predicates must be satisfied for a change to match.
*/
var changeConditionSchema = /* @__PURE__ */ factory1(plainObject, conventionalObjectSchema);
var changeConditionArraySchema = /* @__PURE__ */ factory2(changeConditionSchema, plainObject);
var whenSchema = /* @__PURE__ */ held(/* @__PURE__ */ create1qlp00v14uo0jp(apply12ytkfv06fruvj, morphen7ku20ozzyr5Node), /* @__PURE__ */ sethole1ge47oz0d9dxrx((value) => Array.isArray(value) ? changeConditionArraySchema(value) : changeConditionSchema(value)));
var changeConditionSchemaDefaults = {
	labels: [],
	"labels-mode": "any",
	paths: [],
	"paths-mode": "any"
};
var categorySchema = /* @__PURE__ */ factory4(plainObject, whenSchema, () => []);
var categorySchemaDefaults = {
	type: "changelog",
	exclusive: false,
	"collapse-after": -1,
	"semver-increment": "patch",
	labels: [],
	when: []
};
var versionResolverSchema = /* @__PURE__ */ held(/* @__PURE__ */ create1qlp00v14uo0jp(applyo3lozd0epudhm, intersection9jcrzl0tg3atzNode), plainObject, /* @__PURE__ */ sethole13hi14i0se3l62(() => ({ labels: [] })), /* @__PURE__ */ setholen69ooq1k2cfhu(() => ({ labels: [] })), /* @__PURE__ */ sethole105k54p1lhm7oa(() => ({ labels: [] })));
var defaultVersionResolver = () => ({
	major: { labels: [] },
	minor: { labels: [] },
	patch: { labels: [] },
	default: "patch"
});
var versionResolverDefaults = defaultVersionResolver();
var configSchema = /* @__PURE__ */ factory6(plainObject, () => [], () => [], categorySchema, () => [], versionResolverSchema, defaultVersionResolver, commonConfigDefinition);
// node_modules/verkit/dist/comparison-CmVirWIW.js
var LETTER_DASH_NUMBER = "[a-zA-Z0-9-]";
var NUMERIC_IDENTIFIER = String.raw`0|[1-9]\d*`;
var NUMERIC_IDENTIFIER_LOOSE = String.raw`\d+`;
var NON_NUMERIC_IDENTIFIER = String.raw`\d*[a-zA-Z-]${LETTER_DASH_NUMBER}*`;
var MAIN_VERSION = String.raw`(${NUMERIC_IDENTIFIER})\.(${NUMERIC_IDENTIFIER})\.(${NUMERIC_IDENTIFIER})`;
var MAIN_VERSION_LOOSE = String.raw`(${NUMERIC_IDENTIFIER_LOOSE})\.(${NUMERIC_IDENTIFIER_LOOSE})\.(${NUMERIC_IDENTIFIER_LOOSE})`;
var PRERELEASE_IDENTIFIER = `(?:${NON_NUMERIC_IDENTIFIER}|${NUMERIC_IDENTIFIER})`;
var PRERELEASE_IDENTIFIER_LOOSE = `(?:${NON_NUMERIC_IDENTIFIER}|${NUMERIC_IDENTIFIER_LOOSE})`;
var PRERELEASE = String.raw`(?:-(${PRERELEASE_IDENTIFIER}(?:\.${PRERELEASE_IDENTIFIER})*))`;
var PRERELEASE_LOOSE = String.raw`(?:-?(${PRERELEASE_IDENTIFIER_LOOSE}(?:\.${PRERELEASE_IDENTIFIER_LOOSE})*))`;
var BUILD_IDENTIFIER = `${LETTER_DASH_NUMBER}+`;
var BUILD = String.raw`(?:\+(${BUILD_IDENTIFIER}(?:\.${BUILD_IDENTIFIER})*))`;
var FULL_PLAIN = `v?${MAIN_VERSION}${PRERELEASE}?${BUILD}?`;
var LOOSE_PLAIN = String.raw`[v=\s]*${MAIN_VERSION_LOOSE}${PRERELEASE_LOOSE}?${BUILD}?`;
var GREATER_LESS_THAN = "((?:<|>)?=?)";
var XRANGE_IDENTIFIER = String.raw`${NUMERIC_IDENTIFIER}|x|X|\*`;
var XRANGE_IDENTIFIER_LOOSE = String.raw`${NUMERIC_IDENTIFIER_LOOSE}|x|X|\*`;
var XRANGE_PLAIN = String.raw`[v=\s]*(${XRANGE_IDENTIFIER})(?:\.(${XRANGE_IDENTIFIER})(?:\.(${XRANGE_IDENTIFIER})(?:${PRERELEASE})?${BUILD}?)?)?`;
var XRANGE_PLAIN_LOOSE = String.raw`[v=\s]*(${XRANGE_IDENTIFIER_LOOSE})(?:\.(${XRANGE_IDENTIFIER_LOOSE})(?:\.(${XRANGE_IDENTIFIER_LOOSE})(?:${PRERELEASE_LOOSE})?${BUILD}?)?)?`;
var LONE_TILDE = "(?:~>?)";
var LONE_CARET = String.raw`(?:\^)`;
var COERCE_PLAIN = String.raw`(^|[^\d])(\d{1,${16}})(?:\.(\d{1,${16}}))?(?:\.(\d{1,${16}}))?`;
var COERCE = String.raw`${COERCE_PLAIN}(?:$|[^\d])`;
var COERCE_FULL = String.raw`${COERCE_PLAIN}(?:${PRERELEASE})?(?:${BUILD})?(?:$|[^\d])`;
function makeSafeRegexSource(source) {
	const replacements = [
		[String.raw`\s`, 1],
		[String.raw`\d`, 256],
		[LETTER_DASH_NUMBER, 250]
	];
	for (const [token, maximum] of replacements) source = source.split(`${token}*`).join(`${token}{0,${maximum}}`).split(`${token}+`).join(`${token}{1,${maximum}}`);
	return source;
}
function safeRegex(source, flags) {
	return new RegExp(makeSafeRegexSource(source), flags);
}
var FULL = safeRegex(`^${FULL_PLAIN}$`);
var LOOSE = safeRegex(`^${LOOSE_PLAIN}$`);
var NUMERIC$1 = /^\d+$/;
function formatComparableVersion(version) {
	const base = `${version.major}.${version.minor}.${version.patch}`;
	return version.prerelease?.length ? `${base}-${version.prerelease.join(".")}` : base;
}
function formatFullVersion(version) {
	const comparable = formatComparableVersion(version);
	return version.build?.length ? `${comparable}+${version.build.join(".")}` : comparable;
}
function parse(version, options = {}) {
	if (typeof version !== "string") return version;
	if (version.length > 256) throw new TypeError(`Version exceeds the maximum length of 256 characters`);
	const match = version.trim().match(options.loose ? LOOSE : FULL);
	if (!match) throw new TypeError(`Invalid version syntax: ${version}`);
	const major = Number(match[1]);
	const minor = Number(match[2]);
	const patch = Number(match[3]);
	if (major > Number.MAX_SAFE_INTEGER || major < 0) throw new TypeError(`Invalid major version: ${match[1]}`);
	if (minor > Number.MAX_SAFE_INTEGER || minor < 0) throw new TypeError(`Invalid minor version: ${match[2]}`);
	if (patch > Number.MAX_SAFE_INTEGER || patch < 0) throw new TypeError(`Invalid patch version: ${match[3]}`);
	const prerelease = match[4] ? match[4].split(".").map((identifier) => {
		if (NUMERIC$1.test(identifier)) {
			const numeric = Number(identifier);
			if (numeric >= 0 && numeric < Number.MAX_SAFE_INTEGER) return numeric;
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
	if (typeof left === "number" && typeof right === "number") return left === right ? 0 : left < right ? -1 : 1;
	const leftNumeric = NUMERIC.test(String(left));
	const rightNumeric = NUMERIC.test(String(right));
	const normalizedLeft = leftNumeric ? Number(left) : left;
	const normalizedRight = rightNumeric ? Number(right) : right;
	return normalizedLeft === normalizedRight ? 0 : leftNumeric && !rightNumeric ? -1 : rightNumeric && !leftNumeric ? 1 : normalizedLeft < normalizedRight ? -1 : 1;
}
function compareMainParsed(left, right) {
	return left.major === right.major ? left.minor === right.minor ? left.patch === right.patch ? 0 : left.patch < right.patch ? -1 : 1 : left.minor < right.minor ? -1 : 1 : left.major < right.major ? -1 : 1;
}
function comparePrereleaseParsed(left, right) {
	const leftPrerelease = left.prerelease;
	const rightPrerelease = right.prerelease;
	if (leftPrerelease?.length && !rightPrerelease?.length) return -1;
	if (!leftPrerelease?.length && rightPrerelease?.length) return 1;
	if (!leftPrerelease?.length && !rightPrerelease?.length) return 0;
	for (let index = 0;; index++) {
		const leftIdentifier = leftPrerelease?.[index];
		const rightIdentifier = rightPrerelease?.[index];
		if (leftIdentifier === void 0 && rightIdentifier === void 0) return 0;
		if (rightIdentifier === void 0) return 1;
		if (leftIdentifier === void 0) return -1;
		if (leftIdentifier !== rightIdentifier) return compareIdentifiers(leftIdentifier, rightIdentifier);
	}
}
function compareParsed(left, right) {
	return compareMainParsed(left, right) || comparePrereleaseParsed(left, right);
}
// node_modules/verkit/dist/set-BGFWKKE8.js
var STRICT_COMPARATOR = safeRegex(String.raw`^${GREATER_LESS_THAN}\s*(${FULL_PLAIN})$|^$`);
var LOOSE_COMPARATOR$1 = safeRegex(String.raw`^${GREATER_LESS_THAN}\s*(${LOOSE_PLAIN})$|^$`);
function formatComparator(comparator) {
	return comparator.version ? `${comparator.operator}${formatComparableVersion(comparator.version)}` : "";
}
function parseComparator(comparator, options = {}) {
	if (typeof comparator !== "string") return comparator;
	const normalized = comparator.trim().replaceAll(/\s+/g, " ");
	const match = normalized.match(options.loose ? LOOSE_COMPARATOR$1 : STRICT_COMPARATOR);
	if (!match) throw new TypeError(`Invalid comparator: ${normalized}`);
	const operator = match[1] === "=" ? "" : match[1] || "";
	const version = match[2] ? parse(match[2], options) : null;
	return {
		operator,
		options,
		value: version ? `${operator}${formatComparableVersion(version)}` : "",
		version
	};
}
function testParsedComparator(comparator, version) {
	if (!comparator.version) return true;
	const comparison = compareParsed(version, comparator.version);
	switch (comparator.operator) {
		case "": return comparison === 0;
		case ">": return comparison > 0;
		case ">=": return comparison >= 0;
		case "<": return comparison < 0;
		case "<=": return comparison <= 0;
	}
}
function comparatorAllowsPrerelease(comparator, version) {
	const allowed = comparator.version;
	return allowed !== null && !!allowed.prerelease?.length && allowed.major === version.major && allowed.minor === version.minor && allowed.patch === version.patch;
}
function testComparatorSet(set, version, options) {
	if (set.some((comparator) => !testParsedComparator(comparator, version))) return false;
	return !version.prerelease?.length || !!options.includePrerelease || set.some((comparator) => comparatorAllowsPrerelease(comparator, version));
}
// node_modules/verkit/dist/range-C5wjdo9a.js
function formatRange(range) {
	return range.sets.map((set) => set.map(formatComparator).join(" ")).join("||");
}
var BUILD_STRIP = new RegExp(BUILD, "g");
var BUILD_SAFE = safeRegex(BUILD);
var STRICT_HYPHEN = safeRegex(String.raw`^\s*(${XRANGE_PLAIN})\s+-\s+(${XRANGE_PLAIN})\s*$`);
var LOOSE_HYPHEN = safeRegex(String.raw`^\s*(${XRANGE_PLAIN_LOOSE})\s+-\s+(${XRANGE_PLAIN_LOOSE})\s*$`);
var COMPARATOR_TRIM = safeRegex(String.raw`(\s*)${GREATER_LESS_THAN}\s*(${LOOSE_PLAIN}|${XRANGE_PLAIN})`, "g");
var TILDE_TRIM = safeRegex(String.raw`(\s*)${LONE_TILDE}\s+`, "g");
var CARET_TRIM = safeRegex(String.raw`(\s*)${LONE_CARET}\s+`, "g");
var STRICT_TILDE = safeRegex(`^${LONE_TILDE}${XRANGE_PLAIN}$`);
var LOOSE_TILDE = safeRegex(`^${LONE_TILDE}${XRANGE_PLAIN_LOOSE}$`);
var STRICT_CARET = safeRegex(`^${LONE_CARET}${XRANGE_PLAIN}$`);
var LOOSE_CARET = safeRegex(`^${LONE_CARET}${XRANGE_PLAIN_LOOSE}$`);
var STRICT_XRANGE = safeRegex(String.raw`^${GREATER_LESS_THAN}\s*${XRANGE_PLAIN}$`);
var LOOSE_XRANGE = safeRegex(String.raw`^${GREATER_LESS_THAN}\s*${XRANGE_PLAIN_LOOSE}$`);
var STAR = safeRegex(String.raw`(<|>)?=?\s*\*`);
var GTE_ZERO = /^\s*>=\s*0\.0\.0\s*$/;
var GTE_ZERO_PRERELEASE = /^\s*>=\s*0\.0\.0-0\s*$/;
var LOOSE_COMPARATOR = safeRegex(String.raw`^${GREATER_LESS_THAN}\s*(${LOOSE_PLAIN})$|^$`);
function isWildcard(value) {
	return !value || String(value).toLowerCase() === "x" || String(value) === "*";
}
function hasInvalidWildcardOrder(major, minor, patch) {
	return isWildcard(major) && !isWildcard(minor) || isWildcard(minor) && Boolean(patch) && !isWildcard(patch);
}
function replaceTilde(comparator, options) {
	const expression = options.loose ? LOOSE_TILDE : STRICT_TILDE;
	const lowerPrerelease = options.includePrerelease ? "-0" : "";
	return comparator.replace(expression, (_match, major, minor, patch, prerelease) => {
		if (isWildcard(major)) return "";
		if (isWildcard(minor)) return `>=${major}.0.0${lowerPrerelease} <${Number(major) + 1}.0.0-0`;
		if (isWildcard(patch)) return `>=${major}.${minor}.0${lowerPrerelease} <${major}.${Number(minor) + 1}.0-0`;
		return prerelease ? `>=${major}.${minor}.${patch}-${prerelease} <${major}.${Number(minor) + 1}.0-0` : `>=${major}.${minor}.${patch} <${major}.${Number(minor) + 1}.0-0`;
	});
}
function replaceTildes(comparator, options) {
	return comparator.trim().split(/\s+/).map((part) => replaceTilde(part, options)).join(" ");
}
function replaceCaret(comparator, options) {
	const expression = options.loose ? LOOSE_CARET : STRICT_CARET;
	const lowerPrerelease = options.includePrerelease ? "-0" : "";
	return comparator.replace(expression, (_match, major, minor, patch, prerelease) => {
		if (isWildcard(major)) return "";
		if (isWildcard(minor)) return `>=${major}.0.0${lowerPrerelease} <${Number(major) + 1}.0.0-0`;
		if (isWildcard(patch)) return major === "0" ? `>=${major}.${minor}.0${lowerPrerelease} <${major}.${Number(minor) + 1}.0-0` : `>=${major}.${minor}.0${lowerPrerelease} <${Number(major) + 1}.0.0-0`;
		if (prerelease) return major === "0" ? minor === "0" ? `>=${major}.${minor}.${patch}-${prerelease} <${major}.${minor}.${Number(patch) + 1}-0` : `>=${major}.${minor}.${patch}-${prerelease} <${major}.${Number(minor) + 1}.0-0` : `>=${major}.${minor}.${patch}-${prerelease} <${Number(major) + 1}.0.0-0`;
		return major === "0" ? minor === "0" ? `>=${major}.${minor}.${patch} <${major}.${minor}.${Number(patch) + 1}-0` : `>=${major}.${minor}.${patch} <${major}.${Number(minor) + 1}.0-0` : `>=${major}.${minor}.${patch} <${Number(major) + 1}.0.0-0`;
	});
}
function replaceCarets(comparator, options) {
	return comparator.trim().split(/\s+/).map((part) => replaceCaret(part, options)).join(" ");
}
function replaceXRange(comparator, options) {
	const expression = options.loose ? LOOSE_XRANGE : STRICT_XRANGE;
	return comparator.trim().replace(expression, (match, rawOperator, rawMajor, rawMinor, rawPatch) => {
		let operator = rawOperator;
		let major = rawMajor;
		let minor = rawMinor;
		let patch = rawPatch;
		if (hasInvalidWildcardOrder(String(major), minor === void 0 ? void 0 : String(minor), patch === void 0 ? void 0 : String(patch))) return comparator;
		const wildcardMajor = isWildcard(major);
		const wildcardMinor = wildcardMajor || isWildcard(minor);
		const wildcardPatch = wildcardMinor || isWildcard(patch);
		if (operator === "=" && wildcardPatch) operator = "";
		if (wildcardMajor) return operator === ">" || operator === "<" ? "<0.0.0-0" : "*";
		let prerelease = options.includePrerelease ? "-0" : "";
		if (operator && wildcardPatch) {
			if (wildcardMinor) minor = 0;
			patch = 0;
			if (operator === ">") {
				operator = ">=";
				if (wildcardMinor) {
					major = Number(major) + 1;
					minor = 0;
				} else minor = Number(minor) + 1;
			} else if (operator === "<=") {
				operator = "<";
				if (wildcardMinor) major = Number(major) + 1;
				else minor = Number(minor) + 1;
			}
			if (operator === "<") prerelease = "-0";
			return `${operator}${major}.${minor}.${patch}${prerelease}`;
		}
		if (wildcardMinor) return `>=${major}.0.0${prerelease} <${Number(major) + 1}.0.0-0`;
		if (wildcardPatch) return `>=${major}.${minor}.0${prerelease} <${major}.${Number(minor) + 1}.0-0`;
		return match;
	});
}
function replaceXRanges(comparator, options) {
	return comparator.split(/\s+/).map((part) => replaceXRange(part, options)).join(" ");
}
function replaceHyphenRange(range, options) {
	const expression = options.loose ? LOOSE_HYPHEN : STRICT_HYPHEN;
	return range.replace(expression, (_match, rawFrom, fromMajor, fromMinor, fromPatch, fromPrerelease, _fromBuild, rawTo, toMajor, toMinor, toPatch, toPrerelease) => {
		let from = rawFrom;
		let to = rawTo;
		if (isWildcard(fromMajor)) from = "";
		else if (isWildcard(fromMinor)) from = `>=${fromMajor}.0.0${options.includePrerelease ? "-0" : ""}`;
		else if (isWildcard(fromPatch)) from = `>=${fromMajor}.${fromMinor}.0${options.includePrerelease ? "-0" : ""}`;
		else if (fromPrerelease) from = `>=${from}`;
		else from = `>=${from}${options.includePrerelease ? "-0" : ""}`;
		if (isWildcard(toMajor)) to = "";
		else if (isWildcard(toMinor)) to = `<${Number(toMajor) + 1}.0.0-0`;
		else if (isWildcard(toPatch)) to = `<${toMajor}.${Number(toMinor) + 1}.0-0`;
		else if (toPrerelease) to = `<=${toMajor}.${toMinor}.${toPatch}-${toPrerelease}`;
		else if (options.includePrerelease) to = `<${toMajor}.${toMinor}.${Number(toPatch) + 1}-0`;
		else to = `<=${to}`;
		return `${from} ${to}`.trim();
	});
}
function expandComparator(comparator, options) {
	return replaceXRanges(replaceTildes(replaceCarets(comparator.replace(BUILD_SAFE, ""), options), options), options).trim().replace(STAR, "");
}
function parseSimpleRange(input, options) {
	let parts = replaceHyphenRange(input.replace(BUILD_STRIP, ""), options).replace(COMPARATOR_TRIM, "$1$2$3").replace(TILDE_TRIM, "$1~").replace(CARET_TRIM, "$1^").split(" ").map((part) => expandComparator(part, options)).join(" ").split(/\s+/).map((part) => part.trim().replace(options.includePrerelease ? GTE_ZERO_PRERELEASE : GTE_ZERO, ""));
	if (options.loose) parts = parts.filter((part) => LOOSE_COMPARATOR.test(part));
	const unique = /* @__PURE__ */ new Map();
	for (const comparator of parts.map((part) => parseComparator(part, options))) {
		if (comparator.value === "<0.0.0-0") return [comparator];
		unique.set(comparator.value, comparator);
	}
	if (unique.size > 1) unique.delete("");
	return [...unique.values()];
}
function parseRange(range, options = {}) {
	if (typeof range !== "string") return range;
	const parsedOptions = { ...options };
	const normalizedRange = range.trim().replaceAll(/\s+/g, " ");
	let sets = normalizedRange.split("||").map((part) => parseSimpleRange(part.trim(), parsedOptions)).filter((set) => set.length);
	if (!sets.length) throw new TypeError(`Range contains no valid comparator sets: ${normalizedRange}`);
	if (sets.length > 1) {
		const first = sets[0];
		sets = sets.filter((set) => set[0]?.value !== "<0.0.0-0");
		if (!sets.length) sets = [first];
		else if (sets.length > 1) {
			const any = sets.find((set) => set.length === 1 && set[0]?.value === "");
			if (any) sets = [any];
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
	return range.sets.some((set) => testComparatorSet(set, version, range.options));
}
function testRangeVersion(range, version) {
	const parsed = tryParse(version, range.options);
	return parsed ? testParsedRange(range, parsed) : false;
}
function normalizeRange(range, options = {}) {
	const parsed = tryParseRange(range, options);
	return parsed ? formatRange(parsed) || "*" : null;
}
function satisfies(version, range, options = {}) {
	const parsed = tryParseRange(range, options);
	return parsed ? testRangeVersion(parsed, version) : false;
}
// packages/core/src/string-to-regex.ts
var regexLiteral = /^\/.+\/[AJUXgimsux]*$/;
var supportedFlags = /* @__PURE__ */ new Set("gimsuy");
/** Converts a regex literal or plain text matcher into a regular expression. */
var stringToRegex = (search) => {
	if (!regexLiteral.test(search)) return new RegExp(escapeStringRegexp(search), "g");
	const delimiter = search.lastIndexOf("/");
	const flags = [...new Set(search.slice(delimiter + 1))].filter((flag) => supportedFlags.has(flag)).join("");
	return new RegExp(search.slice(1, delimiter), flags);
};
// packages/core/src/config/parse-categories.ts
var categoryMigrationDocumentationUrl = "https://github.com/release-drafter/release-drafter/pull/1558";
var withMigrationDocumentationLink = (message) => `${message} Migration documentation: ${categoryMigrationDocumentationUrl}`;
var normalizeConventional = (conventional, logger) => {
	if (!conventional) return;
	if (conventional === true) return {
		types: [],
		scopes: [],
		breaking: void 0
	};
	if (Object.keys(conventional).length === 0) logger.warning("Use 'conventional: true' instead of 'conventional: {}' to match any conventional title.");
	return {
		types: [...conventional.types || [], ...conventional.type ? [conventional.type] : []],
		scopes: [...conventional.scopes || [], ...conventional.scope ? [conventional.scope] : []],
		breaking: conventional.breaking
	};
};
/**
* Parses all categories from the config, normalizing conditions and
* handling backward compatibility with deprecated fields.
*
* This function:
* - Normalizes a missing `type` to `changelog` to match schema defaults
* - Normalizes the `when` field to always be an array of conditions
* - Applies deprecated category-level `label`/`labels` shorthands to every
*   normalized `when` condition
* - Warns when deprecated compatibility fields are used
* - Preserves all other category fields as-is
*
* Accepts both fully-typed and partial category objects for flexibility.
*
* @param categories - Categories from the raw config
* @returns Array of fully parsed categories with normalized conditions
*/
function parseCategories(categories, deprecatedConfig, logger) {
	const parsedCategories = structuredClone(categories.categories).map((cat) => {
		const { labels, label, when: _when, "collapse-after": rawCollapseAfter, "semver-increment": rawSemverIncrement, exclusive: rawExclusive, title, ..._cat } = cat;
		const collapseAfter = rawCollapseAfter ?? categorySchemaDefaults["collapse-after"];
		const semverIncrement = rawSemverIncrement ?? categorySchemaDefaults["semver-increment"];
		const exclusive = rawExclusive ?? categorySchemaDefaults.exclusive;
		const deprecatedLabels = [...labels || [], ...label ? [label] : []];
		if (deprecatedLabels.length > 0) logger.warning(withMigrationDocumentationLink(`Use of deprecated 'categories[*].label' or 'categories[*].labels' field detected${title ? ` on category "${title}"` : ""}. Please migrate. This field will be removed in a future release. To migrate, move the labels into the category's 'when' condition.`));
		const parsedWhenConditions = (_when !== void 0 ? Array.isArray(_when) ? _when.length > 0 || deprecatedLabels.length === 0 ? _when : [{}] : [_when] : deprecatedLabels.length > 0 ? [{}] : []).map((condition) => {
			const { path, label, conventional, ..._cond } = condition;
			const normalizedConventional = normalizeConventional(conventional, logger);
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
		}).filter((condition) => condition.paths.length > 0 || condition.labels.length > 0 || !!condition.conventional);
		const categoryType = _cat.type ?? categorySchemaDefaults.type;
		switch (categoryType) {
			case "changelog": return {
				type: "changelog",
				when: parsedWhenConditions,
				"collapse-after": collapseAfter,
				"semver-increment": semverIncrement,
				exclusive,
				title
			};
			case "version-resolver":
				if (title) logger.warning(`Title "${title}" ignored for category of type "${categoryType}"`);
				if (collapseAfter !== -1) logger.warning(`"collapse-after" "${collapseAfter}" ignored for category of type "${categoryType}"`);
				return {
					type: "version-resolver",
					when: parsedWhenConditions,
					"semver-increment": semverIncrement,
					exclusive
				};
			case "pre-exclude":
			case "pre-include":
				if (title) logger.warning(`Title "${title}" ignored for category of type "${categoryType}"`);
				if (collapseAfter !== -1) logger.warning(`"collapse-after" "${collapseAfter}" ignored for category of type "${categoryType}"`);
				if (exclusive) throw new Error(`"exclusive" can only be set on categories of type "changelog" or "version-resolver"; it cannot be used on category of type "${categoryType}".`);
				if (semverIncrement !== "patch") logger.warning(`"semver-increment" "${semverIncrement}" ignored for category of type "${categoryType}"`);
				return {
					type: categoryType,
					when: parsedWhenConditions
				};
			default: throw new Error(`Unsupported category type: ${String(categoryType)}`);
		}
	});
	if (deprecatedConfig["exclude-labels"] && deprecatedConfig["exclude-labels"].length > 0 || deprecatedConfig["exclude-paths"] && deprecatedConfig["exclude-paths"].length > 0) logger.warning(withMigrationDocumentationLink(`Use of deprecated 'exclude-labels' or 'exclude-paths' field detected. Please migrate. This field will be removed in a future release. To migrate, add the correspoding labels or paths to a 'type: "pre-exclude"' category.`));
	if (deprecatedConfig["exclude-labels"] && deprecatedConfig["exclude-labels"].length > 0 || deprecatedConfig["exclude-paths"] && deprecatedConfig["exclude-paths"].length > 0) {
		if (parsedCategories.findIndex((cat) => cat.type === "pre-exclude") !== -1) throw new Error("A 'pre-exclude' category already exists. Cannot migrate deprecated exclude-labels field. Please either remove the deprecated field or remove the existing 'pre-exclude' category to resolve this conflict.");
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
		logger.warning(withMigrationDocumentationLink(`Use of deprecated 'include-labels' or 'include-paths' field detected. Please migrate. This field will be removed in a future release. To migrate, add the correspoding labels or paths to a 'type: "pre-include"' category.`));
		if (parsedCategories.findIndex((cat) => cat.type === "pre-include") !== -1) throw new Error("A 'pre-include' category already exists. Cannot migrate deprecated include-labels or include-paths fields. Please either remove the deprecated fields or remove the existing 'pre-include' category to resolve this conflict.");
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
		logger.warning(withMigrationDocumentationLink(`Use of deprecated 'version-resolver.default' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: "${deprecatedConfig["version-resolver"].default}"' to 'type: changelog' category with no 'when' condition (uncategorized changes), or move the default resolver to a new category with type 'version-resolver' and 'semver-increment' set to "${deprecatedConfig["version-resolver"].default}" - also without 'when' conditions.`));
		if (parsedCategories.findIndex((cat) => cat.type === "version-resolver" && cat.when.length === 0) !== -1) throw new Error("A 'version-resolver' category with no 'when' condition already exists. Cannot migrate deprecated 'version-resolver.default' field. Please either remove the deprecated field or remove the existing 'version-resolver' category to resolve this conflict.");
		parsedCategories.push({
			type: "version-resolver",
			"semver-increment": deprecatedConfig["version-resolver"].default,
			when: [],
			exclusive: false
		});
	}
	if (deprecatedConfig["version-resolver"].major.labels.length > 0) {
		logger.warning(withMigrationDocumentationLink(`Use of deprecated 'version-resolver.major.labels' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: "major"' to a pre-existing 'type: changelog' category, or move the labels from 'version-resolver.major.labels' to a new category with type 'version-resolver' and 'semver-increment' set to 'major'.`));
		parsedCategories.push({
			type: "version-resolver",
			"semver-increment": "major",
			when: [{
				labels: deprecatedConfig["version-resolver"].major.labels || [],
				"labels-mode": "any",
				paths: [],
				"paths-mode": "any"
			}],
			exclusive: false
		});
	}
	if (deprecatedConfig["version-resolver"].minor.labels.length > 0) {
		logger.warning(withMigrationDocumentationLink(`Use of deprecated 'version-resolver.minor.labels' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: "minor"' to a pre-existing 'type: changelog' category, or move the labels from 'version-resolver.minor.labels' to a new category with type 'version-resolver' and 'semver-increment' set to 'minor'.`));
		parsedCategories.push({
			type: "version-resolver",
			"semver-increment": "minor",
			when: [{
				labels: deprecatedConfig["version-resolver"].minor.labels || [],
				"labels-mode": "any",
				paths: [],
				"paths-mode": "any"
			}],
			exclusive: false
		});
	}
	if (deprecatedConfig["version-resolver"].patch.labels.length > 0) {
		logger.warning(withMigrationDocumentationLink(`Use of deprecated 'version-resolver.patch.labels' field detected. Please migrate. This field will be removed in a future release. To migrate, either add 'semver-increment: "patch"' to a pre-existing 'type: changelog' category, or move the labels from 'version-resolver.patch.labels' to a new category with type 'version-resolver' and 'semver-increment' set to 'patch'.`));
		parsedCategories.push({
			type: "version-resolver",
			"semver-increment": "patch",
			when: [{
				labels: deprecatedConfig["version-resolver"].patch.labels || [],
				"labels-mode": "any",
				paths: [],
				"paths-mode": "any"
			}],
			exclusive: false
		});
	}
	return parsedCategories;
}
// packages/core/src/config/parse-group-changes.ts
/** Capture group names that `renderTemplate` can expand as `$FIRST_<NAME>`/`$LAST_<NAME>`. */
var templatableName = /^[A-Za-z_]+$/;
/** Capture group names that build the grouping key: `group` and every `group_<name>`. */
var isGroupName = (name) => /^group(_|$)/i.test(name);
/**
* Converts the configured `group-changes` patterns into regular expressions and
* collects the capture group names their `title-template` can reference.
*
* Rules that cannot be used are dropped with a warning so that a single bad
* pattern never fails the whole release, matching how `replacers` are handled.
*/
var parseGroupChanges = (params) => {
	const { groupChanges, logger } = params;
	return groupChanges.flatMap((groupChange) => {
		let pattern;
		try {
			const converted = stringToRegex(groupChange.pattern);
			pattern = new RegExp(converted.source, converted.flags.replace(/[gy]/g, ""));
		} catch {
			logger.warning(`Bad group-changes pattern: '${groupChange.pattern}'`);
			return [];
		}
		const names = captureNamesOf(pattern);
		const groupNames = names.filter(isGroupName);
		if (groupNames.length === 0) {
			logger.warning(`The group-changes pattern '${groupChange.pattern}' must be a regular expression literal, such as '/\u2026/', with a 'group' capture group.`);
			return [];
		}
		const templatable = names.filter((name) => {
			if (templatableName.test(name)) return true;
			logger.warning(`The group-changes capture group '${name}' is not available in 'title-template'. Use letters and underscores only.`);
			return false;
		});
		return [{
			...groupChange,
			pattern,
			groupNames,
			captureNames: templatable.filter((name) => !isGroupName(name))
		}];
	});
};
/**
* Lists every named capture group of a pattern. Prefixing the source with an
* empty alternative makes the expression match an empty string, so the match
* reports all group names at once.
*/
var captureNamesOf = (pattern) => {
	try {
		const probe = new RegExp(`|${pattern.source}`, pattern.flags);
		return Object.keys(probe.exec("")?.groups ?? {});
	} catch {
		return [];
	}
};
// packages/core/src/config/merge-input-and-config.ts
var mergeInputAndConfig = (params) => {
	const { config: originalConfig, input, defaultCommitish, logger } = params;
	const { "exclude-labels": excludeLabels, "include-labels": includeLabels, "include-paths": includePaths, "exclude-paths": excludePaths, "version-resolver": versionResolver, ...config } = structuredClone(originalConfig);
	const deprecatedCategoryConfig = {
		"exclude-labels": excludeLabels,
		"include-labels": includeLabels,
		"include-paths": includePaths,
		"exclude-paths": excludePaths,
		"version-resolver": versionResolver
	};
	applyOverrides(config, input, logger);
	const commitish = config.commitish || defaultCommitish || "";
	const latest = config.latest ?? true;
	const prerelease = typeof config.prerelease !== "boolean" ? false : config.prerelease;
	const replacers = config.replacers.map((replacer) => {
		if (replacer.section !== void 0) return replacer;
		try {
			return {
				...replacer,
				search: stringToRegex(replacer.search)
			};
		} catch {
			logger.warning(`Bad replacer regex: '${replacer.search}'`);
			return false;
		}
	}).filter((replacer) => !!replacer);
	const categories = parseCategories(config, deprecatedCategoryConfig, logger);
	const groupChanges = parseGroupChanges({
		groupChanges: config["group-changes"],
		logger
	});
	const parsedConfig = {
		...config,
		commitish,
		latest,
		prerelease,
		replacers,
		categories,
		"group-changes": groupChanges
	};
	validateParsedConfig(parsedConfig);
	return parsedConfig;
};
var applyOverrides = (config, input, logger) => {
	applyStringOverride(config, input, "commitish", logger);
	applyStringOverride(config, input, "header", logger);
	applyStringOverride(config, input, "footer", logger);
	applyStringOverride(config, input, "prerelease-identifier", logger);
	applyBooleanOverride(config, input, "prerelease", logger);
	applyBooleanOverride(config, input, "include-pre-releases", logger);
	applyLatestOverride(config, input, logger);
	applyStringOverride(config, input, "filter-by-range", logger);
	applyReleaseModeOverrides(config, input, logger);
};
var applyLatestOverride = (config, input, logger) => {
	const inputValue = input.latest;
	if (inputValue === void 0) return;
	const configValue = config.latest;
	if (configValue !== void 0 && configValue !== inputValue) logger.info(`Input's latest "${inputValue}" overrides config's latest "${configValue}"`);
	config.latest = inputValue;
};
var applyReleaseModeOverrides = (config, input, logger) => {
	const hasInputPrerelease = typeof input.prerelease === "boolean";
	const hasInputPrereleaseIdentifier = !!input["prerelease-identifier"];
	if (config["prerelease-identifier"] && !config.prerelease && (!hasInputPrerelease || hasInputPrereleaseIdentifier)) {
		logger.warning(`You specified a 'prerelease-identifier' (${config["prerelease-identifier"]}), but 'prerelease' is set to false. Switching to true.`);
		config.prerelease = true;
	}
	if (config.prerelease) {
		if (config.latest === true) logger.warning("'prerelease' and 'latest' cannot be both true. Switch 'latest' to false - release will be a pre-release.");
		else if (config.latest === "legacy") logger.warning("'latest' cannot be 'legacy' when 'prerelease' is true. Switch 'latest' to false - release will be a pre-release.");
		config.latest = false;
	}
};
var applyBooleanOverride = (config, input, key, logger) => {
	const inputValue = input[key];
	if (typeof inputValue !== "boolean") return;
	const configValue = config[key];
	if (typeof configValue === "boolean" && configValue !== inputValue) logger.info(`Input's ${key} "${inputValue}" overrides config's ${key} "${configValue}"`);
	config[key] = inputValue;
};
var applyStringOverride = (config, input, key, logger) => {
	const inputValue = input[key];
	if (!inputValue) return;
	const configValue = config[key];
	if (configValue && configValue !== inputValue) logger.info(`Input's ${key} "${inputValue}" overrides config's ${key} "${configValue}"`);
	config[key] = inputValue;
};
var validateParsedConfig = (parsedConfig) => {
	if (!parsedConfig.commitish) throw new Error("'commitish' is required. Please set 'commitish' to a valid value. (defaults to the current ref, but it seems to be undefined in this context)");
	if (parsedConfig.categories.some((category) => category.type === "changelog" && !category.title)) throw new Error("Every 'type: \"changelog\"' category must define a non-empty 'title'.");
	if (parsedConfig.categories.filter((category) => category.type === "changelog" && category.when.length === 0).length > 1) throw new Error("Multiple 'type: \"changelog\"' categories detected with no 'when' condition. Only one such category is supported for uncategorized changes.");
	if (parsedConfig["filter-by-range"] && !normalizeRange(parsedConfig["filter-by-range"])) throw new Error(`'filter-by-range' value "${parsedConfig["filter-by-range"]}" could not be parsed as a valid semver range.`);
	for (const key of [
		"change-template",
		"pr-template",
		"commit-template"
	]) {
		const template = parsedConfig[key];
		if (!template) continue;
		const legacyVariables = [...template.matchAll(/\$(?:CATEGORY|TITLE|NUMBERS|NUMBER|AUTHORS|AUTHOR|AUTHOR_URL|BODY|URL|BASE_REF_NAME|HEAD_REF_NAME)\b/g)].map(([variable]) => variable);
		if (legacyVariables.length > 0) throw new Error(`'${key}' uses variables removed from change-entry templates: ${[...new Set(legacyVariables)].join(", ")}. Use the namespaced $CHANGE_* variables, plus $PR_* in 'pr-template' or $COMMIT_* in 'commit-template'.`);
	}
	const legacyNewContributorVariables = [...parsedConfig["new-contributor-template"].matchAll(/\$(?:NUMBER|URL)\b/g)].map(([variable]) => variable);
	if (legacyNewContributorVariables.length > 0) throw new Error(`'new-contributor-template' uses removed variables: ${[...new Set(legacyNewContributorVariables)].join(", ")}. Use $CHANGE_REFERENCE or $CHANGE_URL instead.`);
};
// packages/gh-actions/src/common/config/get-release-drafter-config.ts
/** Load and validate the standard Release Drafter configuration. */
var getReleaseDrafterConfig = async (configName, currentContext, token) => {
	const { config, contexts } = await composeConfigGet(configName, currentContext, token);
	contexts.forEach(({ filepath, ref, repo, scheme }) => {
		const remotePath = `${repo.owner}/${repo.repo}/${filepath}${ref ? `@${ref}` : ""}`;
		const location = scheme === "file" ? `locally from "${filepath}"` : `from "${remotePath}"${ref ? "" : " on the default branch"}`;
		info(`Config fetched ${location}.`);
	});
	const result = configSchema(config);
	if (result instanceof Issues) throw new ConfigError(`Invalid Release Drafter config composed from ${contexts.map(describeConfigTarget).join(", ")}:\n${result.summary}`, contexts, void 0, { cause: new ThrownIssues(result) });
	return result;
};
export { changeDate as C, commitAuthors as D, commitAuthorKey as E, splitCommitMessage as O, needsPullRequestChangedFiles as S, changeTitle as T, evaluateCategories as _, COERCE as a, getVersionResolverCategories as b, PRERELEASE_LOOSE as c, formatFullVersion as d, parse as f, create1qjpmal167q2ol as g, intersectionjwoce80uu70f1Allows as h, satisfies as i, compareIdentifiers as l, tryParse as m, mergeInputAndConfig as n, COERCE_FULL as o, safeRegex as p, normalizeRange as r, PRERELEASE as s, getReleaseDrafterConfig as t, formatComparableVersion as u, filterChangesByPreCategories as v, changeForCategory as w, matchesCategoryCondition as x, getChangelogCategories as y };
