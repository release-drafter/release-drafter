import { $ as siteOf, At as warning, B as checkDigest, C as union1k1fv9g0ordwelApply, Ct as mapConcurrent, D as union70lvwf156dqqyNode, E as union70lvwf156dqqyApply, Et as trimTrailingSlashes, G as describeShape, J as failsIn, O as union70lvwf156dqqyTransform, Ot as info, Q as freeze, S as union1k1fv9g0ordwelAllows, St as formatErrorMessage, T as union70lvwf156dqqyAllows, Tt as stripTagPrefix, U as checkInput, V as checkFacts, W as contextualValidatorPrototype, Z as failsWith, _ as writeActionOutputs, _t as throwOnDefault, a as getGitHubAdapterOptions, at as addMorphErrs, b as sharedActionInputDefinition, c as getGitHubOctokit, d as createGitHubOctokit, et as unfrozenMeta, f as deriveEndpoints, ft as missingTextOf, g as parseActionInputs, h as defineActionInputNames, ht as setPrototypeOf, i as actionLogger, it as Traversal, j as create1qlp00v14uo0jp, k as noopLogger, kt as setFailed, l as getRepository, lt as failsVal, m as context, mt as setOwnValue, o as getGitHubClientCacheKey, ot as computeDefaultValueMorph, p as fetchGitHubRepositoryConfig, pt as runtimeConfig, st as copyOf, u as createGitHubGraphql, ut as keepOwn, v as actionBooleanSchema, vt as transformedInApply, w as union1k1fv9g0ordwelTransform, wt as stripBranchRefPrefix, x as intersectionva77sf1b4nkweAllows, xt as extractLabelNames, y as actionLatestSchema, yt as transformsValid, z as applyNodeErrors } from "../../chunks/config.js";
import { C as changeDate, D as commitAuthorKey, E as changeTitle, O as commitAuthors, S as needsPullRequestChangedFiles, T as changeReference, _ as evaluateCategories, a as COERCE, b as getVersionResolverCategories, c as PRERELEASE_LOOSE, d as formatFullVersion, f as parse, g as commonConfigDefinition, i as satisfies, k as splitCommitMessage, l as compareIdentifiers, m as tryParse$1, n as mergeInputAndConfig, o as COERCE_FULL, p as safeRegex, r as normalizeRange, s as PRERELEASE, t as getReleaseDrafterConfig, u as formatComparableVersion, v as filterChangesByPreCategories, w as changeForCategory, y as getChangelogCategories } from "../../chunks/get-release-drafter-config.js";
import { a as ResolveCommitishDocument, i as PollCommitAssociationsDocument, n as FindRecentMergedPullRequestsDocument, o as ResolvePullRequestCommitishDocument, r as HydrateComparisonCommitsDocument, t as findGitHubPullRequestChangedFiles } from "../../chunks/pull-request-files.js";
import { setTimeout } from "node:timers/promises";
import { glob, readFile, stat } from "node:fs/promises";
import path from "node:path";
// node_modules/verkit/dist/version-Co1j9Tpq.js
var COERCE_EXACT = safeRegex(COERCE), COERCE_FULL_EXACT = safeRegex(COERCE_FULL), PRERELEASE_EXACT = safeRegex(`^${PRERELEASE}$`), PRERELEASE_LOOSE_EXACT = safeRegex(`^${PRERELEASE_LOOSE}$`);
function normalize(version, options = {}) {
	let parsed = tryParse$1(version, options);
	return parsed ? formatComparableVersion(parsed) : null;
}
function coerce(value, options = {}) {
	if (typeof value == "object") return value;
	let input = typeof value == "number" ? String(value) : value, match = null;
	if (options.rtl) {
		let source = options.includePrerelease ? COERCE_FULL : COERCE, expression = safeRegex(source, "g"), next;
		for (; (next = expression.exec(input)) && (!match || match.index + match[0].length !== input.length);) match && next.index + next[0].length === match.index + match[0].length || (match = next), expression.lastIndex = next.index + next[1].length + next[2].length;
	} else match = (options.includePrerelease ? COERCE_FULL_EXACT : COERCE_EXACT).exec(input);
	if (!match) return null;
	let major = match[2], minor = match[3] || "0", patch = match[4] || "0", prerelease = options.includePrerelease && match[5] ? `-${match[5]}` : "", build = options.includePrerelease && match[6] ? `+${match[6]}` : "";
	return tryParse$1(`${major}.${minor}.${patch}${prerelease}${build}`, options);
}
function incrementPrerelease(version, identifier, identifierBase) {
	let base = +!!Number(identifierBase), prerelease = version.prerelease;
	if (prerelease?.length) {
		let foundNumeric = !1;
		for (let index = prerelease.length - 1; index >= 0; index--) if (typeof prerelease[index] == "number") {
			prerelease[index] = Number(prerelease[index]) + 1, foundNumeric = !0;
			break;
		}
		if (!foundNumeric) {
			if (identifier === prerelease.join(".") && identifierBase === !1) throw Error("invalid increment argument: identifier already exists");
			prerelease.push(base);
		}
	} else prerelease = [base], version.prerelease = prerelease;
	if (!identifier) return;
	let reset = identifierBase === !1 ? [identifier] : [identifier, base];
	if (function(prerelease, identifier) {
		let identifiers = identifier.split(".");
		return identifiers.length <= prerelease.length && identifiers.every((part, index) => compareIdentifiers(prerelease[index], part) === 0);
	}(prerelease, identifier)) {
		let next = prerelease[identifier.split(".").length];
		Number.isNaN(Number(next)) && (version.prerelease = reset);
	} else version.prerelease = reset;
}
function incrementMutable(version, release, identifier, identifierBase) {
	switch (release) {
		case "premajor":
			version.prerelease = void 0, version.patch = 0, version.minor = 0, version.major++, incrementPrerelease(version, identifier, identifierBase);
			break;
		case "preminor":
			version.prerelease = void 0, version.patch = 0, version.minor++, incrementPrerelease(version, identifier, identifierBase);
			break;
		case "prepatch":
			version.prerelease = void 0, incrementMutable(version, "patch", identifier, identifierBase), incrementPrerelease(version, identifier, identifierBase);
			break;
		case "prerelease":
			version.prerelease?.length || incrementMutable(version, "patch", identifier, identifierBase), incrementPrerelease(version, identifier, identifierBase);
			break;
		case "release":
			if (!version.prerelease?.length) throw Error(`version ${formatFullVersion(version)} is not a prerelease`);
			version.prerelease = void 0;
			break;
		case "major":
			version.minor === 0 && version.patch === 0 && version.prerelease?.length || version.major++, version.minor = 0, version.patch = 0, version.prerelease = void 0;
			break;
		case "minor":
			version.patch === 0 && version.prerelease?.length || version.minor++, version.patch = 0, version.prerelease = void 0;
			break;
		case "patch":
			version.prerelease?.length || version.patch++, version.prerelease = void 0;
			break;
		case "pre":
			incrementPrerelease(version, identifier, identifierBase);
			break;
		default: throw Error(`invalid increment argument: ${release}`);
	}
}
function incrementParsedVersion(parsed, release, identifier, identifierBase, loose = !1) {
	if (release.startsWith("pre")) {
		if (!identifier && identifierBase === !1) throw Error("invalid increment argument: identifier is empty");
		if (identifier) {
			let expression = loose ? PRERELEASE_LOOSE_EXACT : PRERELEASE_EXACT, match = `-${identifier}`.match(expression);
			if (!match || match[1] !== identifier) throw Error(`invalid identifier: ${identifier}`);
		}
	}
	let mutable = {
		build: parsed.build ? [...parsed.build] : void 0,
		major: parsed.major,
		minor: parsed.minor,
		patch: parsed.patch,
		prerelease: parsed.prerelease ? [...parsed.prerelease] : void 0
	};
	return incrementMutable(mutable, release, identifier, identifierBase), formatComparableVersion(mutable);
}
function increment(version, release, options = {}) {
	try {
		return incrementParsedVersion(parse(version, options), release, options.identifier, options.identifierBase, options.loose);
	} catch {
		return null;
	}
}
function getMajor(version, options = {}) {
	return parse(version, options).major;
}
function getMinor(version, options = {}) {
	return parse(version, options).minor;
}
function getPatch(version, options = {}) {
	return parse(version, options).patch;
}
function getPrerelease(version, options = {}) {
	let parsed = tryParse$1(version, options);
	return parsed ? [...parsed.prerelease || []] : null;
}
// packages/core/src/release/categorize-changes.ts
var categorizeChanges = (params) => {
	let { changes, config } = params, changelogCategories = getChangelogCategories(config.categories), categorizedChanges = changelogCategories.map((category) => ({
		...category,
		changes: []
	})), uncategorizedChanges = [];
	for (let change of changes) {
		let evaluation = evaluateCategories(changeForCategory(change), config.categories);
		if (evaluation.included) {
			if (evaluation.changelogCategories.length === 0) uncategorizedChanges.push(change);
			else for (let matchedCategory of evaluation.changelogCategories) {
				let index = changelogCategories.indexOf(matchedCategory);
				index !== -1 && categorizedChanges[index].changes.push(change);
			}
		}
	}
	return [uncategorizedChanges, categorizedChanges];
}, parseHeading = (line) => {
	let match = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|[ \t]*)$/.exec(line);
	if (match) return {
		depth: match[1].length,
		text: (match[2] ?? "").replace(/(?:^|[ \t]+)#+[ \t]*$/, "").trim()
	};
}, selectSection = (input, selector) => {
	let selected = parseHeading(selector);
	if (!selected?.text) throw Error("Section selectors must be nonempty hash-style headings, such as ## Release information");
	let start, fence, inComment = !1;
	for (let match of input.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)) {
		let line = match[0].replace(/(?:\r\n|\r|\n)$/, ""), fenceMatch = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
		if (fence) {
			fenceMatch && fenceMatch[1][0] === fence.character && fenceMatch[1].length >= fence.length && /^[ \t]*$/.test(fenceMatch[2]) && (fence = void 0);
			continue;
		}
		if (!inComment && fenceMatch && (fenceMatch[1][0] === "~" || !fenceMatch[2].includes("`"))) {
			fence = {
				character: fenceMatch[1][0],
				length: fenceMatch[1].length
			};
			continue;
		}
		if (inComment || /^ {0,3}<!--/.test(line)) {
			let offset = 0;
			for (; offset < line.length;) {
				let marker = inComment ? "-->" : "<!--", index = line.indexOf(marker, offset);
				if (index === -1) break;
				inComment = !inComment, offset = index + marker.length;
			}
			continue;
		}
		let heading = parseHeading(line);
		if (heading) {
			if (start !== void 0 && heading.depth <= selected.depth) return input.slice(start, match.index);
			start === void 0 && heading.depth === selected.depth && heading.text === selected.text && (start = match.index + match[0].length);
		}
	}
	return start === void 0 ? void 0 : input.slice(start);
}, CharCode = function(CharCode) {
	return CharCode[CharCode.Backslash = 92] = "Backslash", CharCode[CharCode.Tab = 9] = "Tab", CharCode[CharCode.LineFeed = 10] = "LineFeed", CharCode[CharCode.CarriageReturn = 13] = "CarriageReturn", CharCode[CharCode.Space = 32] = "Space", CharCode[CharCode.Ampersand = 38] = "Ampersand", CharCode[CharCode.DollarSign = 36] = "DollarSign", CharCode[CharCode.Digit0 = 48] = "Digit0", CharCode[CharCode.Digit1 = 49] = "Digit1", CharCode[CharCode.Digit2 = 50] = "Digit2", CharCode[CharCode.Digit3 = 51] = "Digit3", CharCode[CharCode.Digit4 = 52] = "Digit4", CharCode[CharCode.Digit5 = 53] = "Digit5", CharCode[CharCode.Digit6 = 54] = "Digit6", CharCode[CharCode.Digit7 = 55] = "Digit7", CharCode[CharCode.Digit8 = 56] = "Digit8", CharCode[CharCode.Digit9 = 57] = "Digit9", CharCode[CharCode.A = 65] = "A", CharCode[CharCode.E = 69] = "E", CharCode[CharCode.L = 76] = "L", CharCode[CharCode.U = 85] = "U", CharCode[CharCode.a = 97] = "a", CharCode[CharCode.l = 108] = "l", CharCode[CharCode.n = 110] = "n", CharCode[CharCode.t = 116] = "t", CharCode[CharCode.u = 117] = "u", CharCode;
}({});
function buildReplaceStringWithCasePreserved(matches, pattern) {
	if (matches && matches[0] !== "") {
		let containsHyphens = validateSpecificSpecialCharacter(matches, pattern, "-"), containsUnderscores = validateSpecificSpecialCharacter(matches, pattern, "_");
		return containsHyphens && !containsUnderscores ? buildReplaceStringForSpecificSpecialCharacter(matches, pattern, "-") : !containsHyphens && containsUnderscores ? buildReplaceStringForSpecificSpecialCharacter(matches, pattern, "_") : matches[0].toUpperCase() === matches[0] ? pattern.toUpperCase() : matches[0].toLowerCase() === matches[0] ? pattern.toLowerCase() : function(target) {
			return target ? target.toLowerCase() !== target : !1;
		}(matches[0][0]) && pattern.length > 0 ? pattern[0].toUpperCase() + pattern.substring(1) : matches[0][0].toUpperCase() !== matches[0][0] && pattern.length > 0 ? pattern[0].toLowerCase() + pattern.substring(1) : pattern;
	}
	return pattern;
}
function validateSpecificSpecialCharacter(matches, pattern, specialCharacter) {
	return matches[0].indexOf(specialCharacter) !== -1 && pattern.indexOf(specialCharacter) !== -1 && matches[0].split(specialCharacter).length === pattern.split(specialCharacter).length;
}
function buildReplaceStringForSpecificSpecialCharacter(matches, pattern, specialCharacter) {
	let splitPatternAtSpecialCharacter = pattern.split(specialCharacter), splitMatchAtSpecialCharacter = matches[0].split(specialCharacter), replaceString = "";
	return splitPatternAtSpecialCharacter.forEach((splitValue, index) => {
		replaceString += buildReplaceStringWithCasePreserved([splitMatchAtSpecialCharacter[index]], splitValue) + specialCharacter;
	}), replaceString.slice(0, -1);
}
// packages/core/src/release/render-template/util/replacePattern.ts
var StaticValueReplacePattern = class {
	staticValue;
	kind = 0;
	constructor(staticValue) {
		this.staticValue = staticValue;
	}
}, DynamicPiecesReplacePattern = class {
	pieces;
	kind = 1;
	constructor(pieces) {
		this.pieces = pieces;
	}
}, ReplacePattern = class ReplacePattern {
	static fromStaticValue(value) {
		return new ReplacePattern([ReplacePiece.staticValue(value)]);
	}
	_state;
	get hasReplacementPatterns() {
		return this._state.kind === 1;
	}
	constructor(pieces) {
		this._state = !pieces || pieces.length === 0 ? new StaticValueReplacePattern("") : pieces.length === 1 && pieces[0].staticValue !== null ? new StaticValueReplacePattern(pieces[0].staticValue) : new DynamicPiecesReplacePattern(pieces);
	}
	buildReplaceString(matches, preserveCase) {
		if (this._state.kind === 0) return preserveCase ? buildReplaceStringWithCasePreserved(matches, this._state.staticValue) : this._state.staticValue;
		let result = "";
		for (let i = 0, len = this._state.pieces.length; i < len; i++) {
			let piece = this._state.pieces[i];
			if (piece.staticValue !== null) {
				result += piece.staticValue;
				continue;
			}
			let match = ReplacePattern._substitute(piece.matchIndex, matches);
			if (piece.caseOps !== null && piece.caseOps.length > 0) {
				let repl = [], lenOps = piece.caseOps.length, opIdx = 0;
				for (let idx = 0, len = match.length; idx < len; idx++) {
					if (opIdx >= lenOps) {
						repl.push(match.slice(idx));
						break;
					}
					switch (piece.caseOps[opIdx]) {
						case "U":
							repl.push(match[idx].toUpperCase());
							break;
						case "u":
							repl.push(match[idx].toUpperCase()), opIdx++;
							break;
						case "L":
							repl.push(match[idx].toLowerCase());
							break;
						case "l":
							repl.push(match[idx].toLowerCase()), opIdx++;
							break;
						case "E":
							repl.push(match.slice(idx)), idx = len;
							break;
						default: repl.push(match[idx]);
					}
				}
				match = repl.join("");
			}
			result += match;
		}
		return result;
	}
	static _substitute(matchIndex, matches) {
		if (matches === null) return "";
		if (matchIndex === 0) return matches[0];
		let remainder = "";
		for (; matchIndex > 0;) {
			if (matchIndex < matches.length) return (matches[matchIndex] || "") + remainder;
			remainder = String(matchIndex % 10) + remainder, matchIndex = Math.floor(matchIndex / 10);
		}
		return `$${remainder}`;
	}
}, ReplacePiece = class ReplacePiece {
	static staticValue(value) {
		return new ReplacePiece(value, -1, null);
	}
	static matchIndex(index) {
		return new ReplacePiece(null, index, null);
	}
	static caseOps(index, caseOps) {
		return new ReplacePiece(null, index, caseOps);
	}
	staticValue;
	matchIndex;
	caseOps;
	constructor(staticValue, matchIndex, caseOps) {
		this.staticValue = staticValue, this.matchIndex = matchIndex, this.caseOps = !caseOps || caseOps.length === 0 ? null : caseOps.slice(0);
	}
}, ReplacePieceBuilder = class {
	_source;
	_lastCharIndex;
	_result;
	_resultLen;
	_currentStaticPiece;
	constructor(source) {
		this._source = source, this._lastCharIndex = 0, this._result = [], this._resultLen = 0, this._currentStaticPiece = "";
	}
	emitUnchanged(toCharIndex) {
		this._emitStatic(this._source.substring(this._lastCharIndex, toCharIndex)), this._lastCharIndex = toCharIndex;
	}
	emitStatic(value, toCharIndex) {
		this._emitStatic(value), this._lastCharIndex = toCharIndex;
	}
	_emitStatic(value) {
		value.length !== 0 && (this._currentStaticPiece += value);
	}
	emitMatchIndex(index, toCharIndex, caseOps) {
		this._currentStaticPiece.length !== 0 && (this._result[this._resultLen++] = ReplacePiece.staticValue(this._currentStaticPiece), this._currentStaticPiece = ""), this._result[this._resultLen++] = ReplacePiece.caseOps(index, caseOps), this._lastCharIndex = toCharIndex;
	}
	finalize() {
		return this.emitUnchanged(this._source.length), this._currentStaticPiece.length !== 0 && (this._result[this._resultLen++] = ReplacePiece.staticValue(this._currentStaticPiece), this._currentStaticPiece = ""), new ReplacePattern(this._result);
	}
};
function parseReplaceString(replaceString) {
	if (!replaceString || replaceString.length === 0) return new ReplacePattern(null);
	let caseOps = [], result = new ReplacePieceBuilder(replaceString);
	for (let i = 0, len = replaceString.length; i < len; i++) {
		let chCode = replaceString.charCodeAt(i);
		if (chCode === CharCode.Backslash) {
			if (++i >= len) break;
			let nextChCode = replaceString.charCodeAt(i);
			switch (nextChCode) {
				case CharCode.Backslash:
					result.emitUnchanged(i - 1), result.emitStatic("\\", i + 1);
					break;
				case CharCode.n:
					result.emitUnchanged(i - 1), result.emitStatic("\n", i + 1);
					break;
				case CharCode.t:
					result.emitUnchanged(i - 1), result.emitStatic("	", i + 1);
					break;
				case CharCode.u:
				case CharCode.U:
				case CharCode.l:
				case CharCode.L:
				case CharCode.E: result.emitUnchanged(i - 1), result.emitStatic("", i + 1), caseOps.push(String.fromCharCode(nextChCode));
			}
		} else if (chCode === CharCode.DollarSign) {
			if (++i >= len) break;
			let nextChCode = replaceString.charCodeAt(i);
			if (nextChCode === CharCode.DollarSign) {
				result.emitUnchanged(i - 1), result.emitStatic("$", i + 1);
				continue;
			}
			if (nextChCode === CharCode.Digit0 || nextChCode === CharCode.Ampersand) {
				result.emitUnchanged(i - 1), result.emitMatchIndex(0, i + 1, caseOps), caseOps.length = 0;
				continue;
			}
			if (CharCode.Digit1 <= nextChCode && nextChCode <= CharCode.Digit9) {
				let matchIndex = nextChCode - CharCode.Digit0;
				if (i + 1 < len) {
					let nextNextChCode = replaceString.charCodeAt(i + 1);
					if (CharCode.Digit0 <= nextNextChCode && nextNextChCode <= CharCode.Digit9) {
						i++, matchIndex = matchIndex * 10 + (nextNextChCode - CharCode.Digit0), result.emitUnchanged(i - 2), result.emitMatchIndex(matchIndex, i + 1, caseOps), caseOps.length = 0;
						continue;
					}
				}
				result.emitUnchanged(i - 1), result.emitMatchIndex(matchIndex, i + 1, caseOps), caseOps.length = 0;
			}
		}
	}
	return result.finalize();
}
// packages/core/src/release/render-template/apply-replacers.ts
var searchCache = new WeakMap(), getSearch = (search) => {
	let cached = searchCache.get(search);
	if (cached?.source === search.source && cached.flags === search.flags) return cached;
	let compiled = new RegExp(search);
	return searchCache.set(search, compiled), compiled;
}, getReplaceMatches = (args) => {
	let lastArg = args[args.length - 1], hasGroups = typeof lastArg == "object" && !!lastArg, matchCount = args.length - (hasGroups ? 3 : 2);
	return args.slice(0, matchCount);
}, applyReplacers = (input, replacers = [], target = "global") => {
	for (let replacer of replacers) {
		if ((replacer.target ?? "global") !== target) continue;
		if (replacer.section !== void 0) {
			input = selectSection(input, replacer.section) ?? (replacer["not-found"] === "empty" ? "" : input);
			continue;
		}
		let replacePattern = parseReplaceString(replacer.replace), search = getSearch(replacer.search);
		search.lastIndex = 0;
		let matched = !1;
		input = input.replace(search, (...args) => {
			matched = !0;
			let matches = getReplaceMatches(args);
			return replacePattern.buildReplaceString(matches);
		}), !matched && replacer["not-found"] === "empty" && (input = "");
	}
	return input;
}, renderTemplate = (params) => {
	let { template, object, replacers } = params;
	return applyReplacers(template.replace(/(\$[A-Z_]*[A-Z])/g, (_, k) => {
		let result;
		if (!((key) => key in object && object[key] !== void 0 && object[key] !== null)(k)) result = k;
		else if (typeof object[k] == "object") {
			let nested = object[k];
			result = renderTemplate({
				template: nested.template,
				object: nested
			});
		} else result = `${object[k]}`;
		return result;
	}), replacers);
}, botSuffix = "[bot]", pullRequestKey$1 = (pullRequest) => `${pullRequest.baseRepository}#${pullRequest.number}`, normalizeLogin = (login, isBot = !1) => isBot && !login.endsWith(botSuffix) ? `${login}${botSuffix}` : login, renderAuthorMention = (contributor, serverUrl) => {
	if ("name" in contributor) return contributor.name;
	let botUrl = contributor.login.endsWith(botSuffix) ? contributor.url ?? `${trimTrailingSlashes(serverUrl)}/apps/${contributor.login.slice(0, -5)}` : void 0;
	return botUrl ? `[@${contributor.login}](${botUrl})` : `@${contributor.login}`;
}, generateContributorsSentence = (params) => {
	let { commits, changes, config, serverUrl } = params, includedChanges = filterChangesByPreCategories(changes, config.categories);
	return generateAuthorsSentence({
		commits,
		pullRequests: includedChanges.flatMap((change) => change.type === "pull-request" ? [change.pullRequest] : []),
		directCommits: includedChanges.flatMap((change) => change.type === "commit" ? [change.commit] : []),
		serverUrl,
		excludeContributors: config["exclude-contributors"],
		noAuthorsTemplate: config["no-contributors-template"]
	});
}, generateAuthorsSentence = (params) => {
	let { commits, pullRequests, directCommits = [] } = params, includedPullRequestKeys = new Set(pullRequests.map(pullRequestKey$1)), includedMergeCommitOids = new Set(pullRequests.flatMap((pullRequest) => pullRequest.mergeCommitOid ? [pullRequest.mergeCommitOid] : [])), contributors = new Map(), pullRequestAuthorLogins = new Set(), addAuthor = (author) => {
		if (!params.excludeBots || author?.type !== "Bot" && !author?.login?.endsWith(botSuffix)) {
			if (author?.login) {
				let isBot = author.type === "Bot", login = normalizeLogin(author.login, isBot);
				contributors.set(`login:${login}`, {
					login,
					url: author.url,
					isBot
				});
			} else author?.name && contributors.set(author.email ? `email:${author.email.toLowerCase()}` : `name:${author.name}`, {
				name: author.name,
				url: author.url
			});
		}
	};
	for (let commit of commits) if (includedMergeCommitOids.has(commit.oid) || commit.associatedPullRequests?.some((pullRequest) => pullRequest && includedPullRequestKeys.has(pullRequestKey$1(pullRequest)))) for (let author of commit.authors ?? (commit.author ? [commit.author] : [])) addAuthor(author);
	for (let commit of directCommits) for (let author of commitAuthors(commit)) addAuthor(author);
	for (let pullRequest of pullRequests) if (pullRequest.author) {
		let isBot = pullRequest.author.type === "Bot", login = normalizeLogin(pullRequest.author.login, isBot);
		pullRequestAuthorLogins.add(login), contributors.set(`login:${login}`, {
			login,
			url: pullRequest.author.url,
			isBot
		});
	}
	let sortedContributors = [...contributors.values()].filter((contributor) => !(params.excludeContributors ?? []).some((excluded) => "name" in contributor ? excluded === contributor.name : excluded === contributor.login || `${excluded}${botSuffix}` === contributor.login)).sort((a, b) => {
		let aIsPullRequestAuthor = "login" in a && pullRequestAuthorLogins.has(a.login);
		if (aIsPullRequestAuthor !== ("login" in b && pullRequestAuthorLogins.has(b.login))) return aIsPullRequestAuthor ? -1 : 1;
		let aIsBot = "login" in a && (a.isBot || a.login.endsWith(botSuffix));
		if (aIsBot !== ("login" in b && (b.isBot || b.login.endsWith(botSuffix)))) return aIsBot ? 1 : -1;
		let aName = "name" in a ? a.name : a.login, bName = "name" in b ? b.name : b.login;
		return aName.localeCompare(bName);
	});
	if (sortedContributors.length === 0) return params.noAuthorsTemplate ?? "";
	if (params.authorTemplate !== void 0) {
		let authorTemplate = params.authorTemplate, authors = sortedContributors.map((contributor) => {
			let author = "name" in contributor ? contributor.name : contributor.login;
			return renderTemplate({
				template: authorTemplate,
				object: {
					$AUTHOR: author,
					$AUTHOR_MENTION: renderAuthorMention(contributor, params.serverUrl),
					$AUTHOR_URL: contributor.url ?? ""
				}
			});
		}), separator = params.authorsSeparator ?? ", ";
		return params.authorsFinalSeparator !== void 0 && authors.length > 1 ? `${authors.slice(0, -1).join(separator)}${params.authorsFinalSeparator}${authors.at(-1)}` : authors.join(separator);
	}
	let mentions = sortedContributors.map((contributor) => renderAuthorMention(contributor, params.serverUrl));
	return mentions.length > 1 ? `${mentions.slice(0, -1).join(", ")} and ${mentions.slice(-1).join("")}` : mentions[0];
}, generateNewContributorsList = (params) => {
	let { changes, newContributorLogins, newCommitContributors = [], config } = params, includedChanges = filterChangesByPreCategories(changes, config.categories), firstChangeByContributor = new Map(), newCommitContributorKeys = new Set(newCommitContributors.flatMap((author) => {
		let key = commitAuthorKey(author);
		return key ? [key] : [];
	}));
	for (let change of includedChanges) {
		let author = change.type === "pull-request" ? change.pullRequest.author : change.commit.author;
		if (!author) continue;
		let key = commitAuthorKey(author);
		if (!key || !(change.type === "pull-request" ? author.login && newContributorLogins.has(author.login) : newCommitContributorKeys.has(key))) continue;
		let identity = author.login ?? ("name" in author ? author.name : void 0);
		if (identity && config["exclude-contributors"].includes(identity)) continue;
		let previous = firstChangeByContributor.get(key);
		(!previous || (changeDate(change) ?? "") < (changeDate(previous.change) ?? "")) && firstChangeByContributor.set(key, {
			change,
			author
		});
	}
	let entries = [...firstChangeByContributor.values()].sort((a, b) => (changeDate(a.change) ?? "").localeCompare(changeDate(b.change) ?? "") || (a.change.type === "pull-request" && b.change.type === "pull-request" ? a.change.pullRequest.number - b.change.pullRequest.number : 0));
	return entries.length === 0 ? config["no-new-contributor-template"] : entries.map(({ change, author }) => {
		let login = author.login, title = changeTitle(change), url = change.type === "pull-request" ? change.pullRequest.url ?? "" : change.commit.url ?? "", reference = changeReference(change);
		return renderTemplate({
			template: config["new-contributor-template"],
			object: {
				$AUTHOR: login ?? author.name ?? "ghost",
				$AUTHOR_MENTION: login ? `@${login}` : author.name ?? "ghost",
				$AUTHOR_URL: author.url ?? "",
				$CHANGE_TYPE: change.type,
				$CHANGE_TITLE: title,
				$CHANGE_URL: url,
				$CHANGE_REFERENCE: reference,
				$CHANGE_DATE: changeDate(change) ?? ""
			}
		});
	}).join("\n");
}, escapeChangeText = (params) => params.text == null || !params.escapes ? params.text : params.text.replace(RegExp(`[${RegExp.escape(params.escapes)}]|\`.*?\``, params.multiline ? "gs" : "g"), (match, offset, text) => {
	if (match.length > 1) return match;
	if (match === "@" || match === "#") return `${match}<!---->`;
	if (params.multiline && !params.escapes?.includes("\\")) {
		let start = offset;
		for (; start > 0 && text[start - 1] === "\\";) start--;
		if ((offset - start) % 2 == 1) return match;
	}
	return `\\${match}`;
}), commitAuthorName = (author) => author ? author.login ?? author.name ?? "ghost" : "ghost", changeToString = (params) => params.changes.map((change) => {
	let authorTemplate = params.config["change-author-template"], authors = generateAuthorsSentence({
		commits: params.commits,
		pullRequests: change.type === "pull-request" ? change.group?.pullRequests ?? [change.pullRequest] : [],
		directCommits: change.type === "commit" ? [change.commit] : [],
		serverUrl: params.serverUrl,
		excludeBots: params.config["change-authors-exclude-bots"],
		noAuthorsTemplate: renderTemplate({
			template: authorTemplate,
			object: {
				$AUTHOR: "ghost",
				$AUTHOR_MENTION: "@ghost",
				$AUTHOR_URL: ""
			}
		}),
		authorTemplate,
		authorsSeparator: params.config["change-authors-separator"],
		authorsFinalSeparator: params.config["change-authors-final-separator"]
	}), renderText = (text, target) => escapeChangeText({
		text: applyReplacers(text, params.config.replacers, target),
		escapes: params.config[target === "change-title" ? "change-title-escapes" : "change-body-escapes"],
		multiline: target === "change-body"
	});
	if (change.type === "pull-request") {
		let { pullRequest } = change, author = pullRequest.author ? pullRequest.author.type === "Bot" ? `[${pullRequest.author.login}[bot]](${pullRequest.author.url})` : pullRequest.author.login : "ghost", authorUrl = pullRequest.author?.url ?? "", title = renderText(change.group?.title ?? pullRequest.title, "change-title"), hasSectionRule = params.config.replacers.some((rule) => rule.target === "change-body" && rule.section !== void 0), body = pullRequest.body == null && !hasSectionRule ? "" : renderText(pullRequest.body ?? "", "change-body");
		return renderTemplate({
			template: params.config["pr-template"] ?? params.config["change-template"],
			object: {
				$CHANGE_TYPE: "pull-request",
				$CHANGE_CATEGORY: params.categoryTitle ?? "",
				$CHANGE_TITLE: title,
				$CHANGE_BODY: body,
				$CHANGE_URL: pullRequest.url ?? "",
				$CHANGE_REFERENCE: `#${pullRequest.number}`,
				$CHANGE_AUTHOR: author,
				$CHANGE_AUTHOR_URL: authorUrl,
				$CHANGE_AUTHORS: authors,
				$CHANGE_DATE: pullRequest.mergedAt ?? "",
				$PR_NUMBER: pullRequest.number,
				$PR_NUMBERS: (change.group?.pullRequests ?? [pullRequest]).map(({ number }) => `#${number}`).join(", "),
				$PR_TITLE: title,
				$PR_BODY: body,
				$PR_URL: pullRequest.url ?? "",
				$PR_AUTHOR: author,
				$PR_AUTHOR_URL: authorUrl,
				$PR_BASE_REF_NAME: pullRequest.baseRefName ?? "",
				$PR_HEAD_REF_NAME: pullRequest.headRefName ?? "",
				$PR_MERGED_DATE: pullRequest.mergedAt ?? ""
			}
		});
	}
	let { commit } = change, message = splitCommitMessage(commit.message), author = commitAuthorName(commit.author), authorUrl = commit.author?.url ?? "", title = renderText(message.title || commit.oid, "change-title"), body = renderText(message.body, "change-body"), reference = changeReference(change);
	return renderTemplate({
		template: params.config["commit-template"] ?? params.config["change-template"],
		object: {
			$CHANGE_TYPE: "commit",
			$CHANGE_CATEGORY: params.categoryTitle ?? "",
			$CHANGE_TITLE: title,
			$CHANGE_BODY: body,
			$CHANGE_URL: commit.url ?? "",
			$CHANGE_REFERENCE: reference,
			$CHANGE_AUTHOR: author,
			$CHANGE_AUTHOR_URL: authorUrl,
			$CHANGE_AUTHORS: authors,
			$CHANGE_DATE: commit.committedAt ?? "",
			$COMMIT_SHA: commit.oid,
			$COMMIT_SHA_SHORT: commit.oid.slice(0, 7),
			$COMMIT_TITLE: title,
			$COMMIT_BODY: body,
			$COMMIT_MESSAGE: commit.message ?? "",
			$COMMIT_URL: commit.url ?? "",
			$COMMIT_AUTHOR: author,
			$COMMIT_AUTHOR_URL: authorUrl,
			$COMMIT_AUTHORED_DATE: commit.authoredAt ?? "",
			$COMMIT_COMMITTED_DATE: commit.committedAt ?? ""
		}
	});
}).join("\n"), groupChanges = (params) => {
	let { pullRequests, rules = [], logger } = params;
	if (rules.length === 0) return pullRequests.map((pullRequest) => ({
		pullRequests: [pullRequest],
		representative: pullRequest,
		title: pullRequest.title
	}));
	let members = new Map(), ruleOf = new Map(), keys = [];
	for (let [index, pullRequest] of pullRequests.entries()) {
		let match = matchRule(pullRequest, rules);
		if (!match) {
			let key = `ungrouped ${index}`;
			keys.push(key), members.set(key, [pullRequest]);
			continue;
		}
		let key = `rule ${match.index} ${JSON.stringify(match.values)}`, existing = members.get(key);
		existing ? existing.push(pullRequest) : (keys.push(key), members.set(key, [pullRequest]), ruleOf.set(key, match.rule));
	}
	let positions = new Map(pullRequests.map((pullRequest, index) => [pullRequest, index]));
	return keys.map((key) => {
		let grouped = [...members.get(key) ?? []].sort(byMergeOrder), representative = grouped[grouped.length - 1], rule = ruleOf.get(key);
		return {
			pullRequests: grouped,
			representative,
			title: grouped.length > 1 && rule ? groupTitle({
				pullRequests: grouped,
				rule,
				logger
			}) : representative.title
		};
	}).sort((a, b) => (positions.get(a.representative) ?? 0) - (positions.get(b.representative) ?? 0));
}, matchRule = (pullRequest, rules) => {
	for (let [index, rule] of rules.entries()) {
		let groups = rule.pattern.exec(pullRequest.title)?.groups;
		if (!groups) continue;
		let values = rule.groupNames.map((name) => groups[name] ?? "");
		if (values.some((value) => value.trim())) return {
			values,
			index,
			rule
		};
	}
}, byMergeOrder = (a, b) => a.mergedAt && b.mergedAt && a.mergedAt !== b.mergedAt ? a.mergedAt < b.mergedAt ? -1 : 1 : a.number - b.number, groupTitle = (params) => {
	let { pullRequests, rule, logger } = params, oldest = rule.pattern.exec(pullRequests[0].title)?.groups ?? {}, newest = rule.pattern.exec(pullRequests[pullRequests.length - 1].title)?.groups ?? {}, object = {};
	for (let name of rule.groupNames) object[`$${name.toUpperCase()}`] = newest[name] ?? "";
	for (let name of rule.captureNames) object[`$FIRST_${name.toUpperCase()}`] = oldest[name] ?? "", object[`$LAST_${name.toUpperCase()}`] = newest[name] ?? "";
	let title = renderTemplate({
		template: rule["title-template"],
		object
	});
	return logger?.debug(`Grouped ${pullRequests.map(({ number }) => `#${number}`).join(", ")} into '${title}'`), title;
}, generateChangeLog = (params) => {
	let { commits = [], logger = noopLogger, changes, serverUrl, config } = params, [uncategorizedChanges, categorizedChanges] = categorizeChanges({
		changes,
		config
	});
	if (uncategorizedChanges.length + categorizedChanges.reduce((sum, category) => sum + category.changes.length, 0) === 0) return config["no-changes-template"];
	let changeLog = [], toGroupedChanges = (changes) => {
		let groups = groupChanges({
			pullRequests: changes.flatMap((change) => change.type === "pull-request" ? [change.pullRequest] : []),
			rules: config["group-changes"],
			logger
		}), byRepresentative = new Map(groups.map((group) => [group.representative, group]));
		return changes.flatMap((change) => {
			if (change.type === "commit") return [change];
			let group = byRepresentative.get(change.pullRequest);
			return group ? [{
				...change,
				group
			}] : [];
		});
	};
	uncategorizedChanges.length > 0 && changeLog.push(changeToString({
		commits,
		changes: toGroupedChanges(uncategorizedChanges),
		serverUrl,
		config
	}), "\n\n");
	let nonEmptyCategories = categorizedChanges.filter((category) => category.changes.length > 0);
	for (let [index, category] of nonEmptyCategories.entries()) {
		let categoryTitle = renderTemplate({
			template: config["category-template"],
			object: { $TITLE: category.title }
		});
		categoryTitle && changeLog.push(categoryTitle, "\n\n");
		let groupedChanges = toGroupedChanges(category.changes), changeString = changeToString({
			categoryTitle: category.title,
			changes: groupedChanges,
			commits,
			serverUrl,
			config
		});
		category["collapse-after"] !== -1 && groupedChanges.length > category["collapse-after"] ? changeLog.push("<details>", "\n", `<summary>${groupedChanges.length} change${groupedChanges.length > 1 ? "s" : ""}</summary>`, "\n\n", changeString, "\n", "</details>") : changeLog.push(changeString), index + 1 !== nonEmptyCategories.length && changeLog.push("\n\n");
	}
	return changeLog.join("").trim();
}, VersionDescriptor = class VersionDescriptor {
	version = null;
	major = null;
	minor = null;
	patch = null;
	prerelease = null;
	preReleaseIdentifier;
	tagPrefix;
	logger;
	constructor(from, opt) {
		this.logger = opt.logger, this.preReleaseIdentifier = opt.preReleaseIdentifier, this.tagPrefix = opt.tagPrefix, this.version = this.coerce(from), this.major = this.version ? getMajor(this.version).toString() : null, this.minor = this.version ? getMinor(this.version).toString() : null, this.patch = this.version ? getPatch(this.version).toString() : null;
		let prerelease = this.version ? getPrerelease(this.version) : null;
		this.prerelease = this.version ? prerelease?.length ? `-${prerelease.join(".")}` : "" : null;
	}
	coerce(from) {
		return from ? (typeof from == "object" ? this.isRelease(from) ? this.toSemver(this.stripTag(from.tagName)) || this.toSemver(this.stripTag(from.name)) : this.toSemver(from) : this.toSemver(this.stripTag(from))) || (this.logger.warning(`Failed to parse version from input ${typeof from == "string" ? from : JSON.stringify(from)}. Defaulting coerced version to null.`), null) : (this.logger.debug("Building version descriptor without version input. Defaulting coerced version to null."), null);
	}
	isRelease(input) {
		return typeof input == "object" && !!input && (typeof input.tagName == "string" || typeof input.name == "string");
	}
	stripTag(input) {
		return input && stripTagPrefix(input, this.tagPrefix);
	}
	toSemver(version) {
		return version ? tryParse$1(version) ?? coerce(version) : null;
	}
	incremented(incrementType) {
		if (!this.version || incrementType === "no_increment") return this;
		let incrementedVersion = increment(this.version, incrementType, {
			loose: !0,
			identifier: this.preReleaseIdentifier
		});
		if (!incrementedVersion) throw Error(`Failed to increment version ${normalize(this.version)} with increment ${incrementType}`);
		let incrementedSemver = this.toSemver(incrementedVersion);
		if (!incrementedSemver) throw Error(`Failed to parse version ${incrementedVersion} after incrementing ${normalize(this.version)} with increment ${incrementType}`);
		return new VersionDescriptor(incrementedSemver, {
			logger: this.logger,
			tagPrefix: this.tagPrefix,
			preReleaseIdentifier: this.preReleaseIdentifier
		});
	}
	rendered(template) {
		return renderTemplate({
			template,
			object: {
				$MAJOR: this.major ?? void 0,
				$MINOR: this.minor ?? void 0,
				$PATCH: this.patch ?? void 0,
				$PRERELEASE: this.prerelease ?? void 0
			}
		});
	}
}, getVersionInfo = (params) => {
	let { lastRelease, config, input, logger, versionKeyIncrement: _versionKeyIncrement } = params;
	logger.info("Resolving version info based on:"), logger.info(`   - last release: ${lastRelease?.tagName || "none"}`), logger.info(`   - version input: ${input.version || input.tag || input.name || "none"}`), logger.info(`   - version key increment: ${_versionKeyIncrement}`);
	let _localIncrement = structuredClone(_versionKeyIncrement);
	logger.info("Coerce and parse versions from last release...");
	let versionFromLastRelease = new VersionDescriptor(lastRelease, {
		logger,
		tagPrefix: config["tag-prefix"],
		preReleaseIdentifier: config["prerelease-identifier"]
	});
	logger.info(`Parsed version from last release: ${normalize(versionFromLastRelease.version ?? "") || "none"}.`), logger.info("Coerce and parse versions from input...");
	let versionFromInput = new VersionDescriptor(input.version || input.tag || input.name, {
		logger,
		tagPrefix: config["tag-prefix"],
		preReleaseIdentifier: config["prerelease-identifier"]
	}), referenceVersion;
	if (logger.info(`Parsed version from input: ${normalize(versionFromInput.version ?? "") || "none"}.`), versionFromInput.version) _localIncrement = "no_increment", referenceVersion = versionFromInput;
	else if (versionFromLastRelease.version) {
		referenceVersion = versionFromLastRelease;
		let incrementsToPrerelease = _localIncrement?.startsWith("pre"), lastReleaseIsPrerelease = referenceVersion?.prerelease?.length;
		incrementsToPrerelease && lastReleaseIsPrerelease && _localIncrement !== "prerelease" && (logger.info(`versionKeyIncrement is set to "${_localIncrement}", but the last release is already a prerelease (${normalize(referenceVersion.version ?? "") || "none"}). The version will be incremented as a prerelease instead.`), _localIncrement = "prerelease");
	} else referenceVersion = new VersionDescriptor("0.0.0", {
		logger,
		preReleaseIdentifier: config["prerelease-identifier"],
		tagPrefix: config["tag-prefix"]
	});
	return {
		$NEXT_MAJOR_VERSION: referenceVersion.incremented("major").rendered(config["version-template"]),
		$NEXT_MAJOR_VERSION_MAJOR: referenceVersion.incremented("major").major,
		$NEXT_MAJOR_VERSION_MINOR: referenceVersion.incremented("major").minor,
		$NEXT_MAJOR_VERSION_PATCH: referenceVersion.incremented("major").patch,
		$NEXT_MINOR_VERSION: referenceVersion.incremented("minor").rendered(config["version-template"]),
		$NEXT_MINOR_VERSION_MAJOR: referenceVersion.incremented("minor").major,
		$NEXT_MINOR_VERSION_MINOR: referenceVersion.incremented("minor").minor,
		$NEXT_MINOR_VERSION_PATCH: referenceVersion.incremented("minor").patch,
		$NEXT_PATCH_VERSION: referenceVersion.incremented("patch").rendered(config["version-template"]),
		$NEXT_PATCH_VERSION_MAJOR: referenceVersion.incremented("patch").major,
		$NEXT_PATCH_VERSION_MINOR: referenceVersion.incremented("patch").minor,
		$NEXT_PATCH_VERSION_PATCH: referenceVersion.incremented("patch").patch,
		$NEXT_PRERELEASE_VERSION: referenceVersion.incremented("prerelease").rendered(config["version-template"]),
		$NEXT_PRERELEASE_VERSION_PRERELEASE: referenceVersion.incremented("prerelease").prerelease,
		$RESOLVED_VERSION: referenceVersion.incremented(_localIncrement).rendered(config["version-template"]),
		$RESOLVED_VERSION_MAJOR: referenceVersion.incremented(_localIncrement).major,
		$RESOLVED_VERSION_MINOR: referenceVersion.incremented(_localIncrement).minor,
		$RESOLVED_VERSION_PATCH: referenceVersion.incremented(_localIncrement).patch,
		$RESOLVED_VERSION_PRERELEASE: referenceVersion.incremented(_localIncrement).prerelease
	};
}, lastReleaseNotFoundTemplate = "> [!WARNING]\n> Release Drafter could not find a previous **published release** for `$OWNER/$REPOSITORY`. This draft was created **without a comparison baseline**.\n\n> [!IMPORTANT]\n> Treat this draft as a manual starting point.\n> Review the proposed version, tag, and notes before publishing.\n\nIf you did not expect this to happen, [open an issue](https://github.com/release-drafter/release-drafter/issues/new?template=previous-published-release-not-found.yml).\n", renderVersionedTemplate = (params) => {
	let { input, fallbackTemplate, versionInfo } = params;
	return input === void 0 ? versionInfo ? renderTemplate({
		template: fallbackTemplate || "",
		object: versionInfo
	}) : "" : versionInfo ? renderTemplate({
		template: input,
		object: versionInfo
	}) : input;
}, renderReleaseName = (params) => {
	let name = renderVersionedTemplate({
		input: params.inputName,
		fallbackTemplate: params.config["name-template"],
		versionInfo: params.versionInfo
	});
	return params.logger.debug(`name: ${name}`), name;
}, renderTagName = (params) => {
	let tagName = renderVersionedTemplate({
		input: params.inputTagName,
		fallbackTemplate: params.config["tag-template"],
		versionInfo: params.versionInfo
	});
	return params.logger.debug(`tag: ${tagName}`), tagName;
}, priority = {
	patch: 1,
	minor: 2,
	major: 3
}, highestIncrement = (increments, fallback = "patch") => increments.reduce((current, increment) => priority[increment] > priority[current] ? increment : current, fallback), resolveVersionKeyIncrement = (params) => {
	let { changes, config, logger } = params, changelogIncrements = [], explicitResolverIncrements = [];
	for (let change of changes) {
		let evaluation = evaluateCategories(changeForCategory(change), config.categories);
		if (evaluation.included) {
			for (let category of evaluation.changelogCategories) category["semver-increment"] in priority && changelogIncrements.push(category["semver-increment"]);
			if (!evaluation.usedVersionFallback) for (let category of evaluation.versionResolverCategories) category["semver-increment"] in priority && explicitResolverIncrements.push(category["semver-increment"]);
		}
	}
	let resolverFallback = getVersionResolverCategories(config.categories).find((category) => category.when.length === 0)?.["semver-increment"], resolverIncrement = highestIncrement(explicitResolverIncrements.length > 0 ? explicitResolverIncrements : resolverFallback && resolverFallback in priority ? [resolverFallback] : ["patch"]), resolved = highestIncrement([...changelogIncrements, resolverIncrement]);
	logger.debug(`versionKey: ${resolved}`);
	let versionKeyIncrement = resolved;
	return config.prerelease && config["prerelease-identifier"] && (versionKeyIncrement = `pre${versionKeyIncrement}`), logger.info(`Resolved version increment: ${versionKeyIncrement}`), versionKeyIncrement;
}, hasLocalPrAssociation = (commit, mergeCommitOids) => mergeCommitOids.has(commit.oid) || !!commit.associatedPullRequests?.some(Boolean), hasExplicitForgePrAssociation = (commit) => commit.associationStatus === "associated", hasUnresolvedForgePrAssociation = (commit) => commit.associationStatus === "unresolved", associationRank = {
	unresolved: 0,
	unassociated: 1,
	associated: 2
}, selectChanges = (params) => {
	let pullRequests = new Map();
	for (let pullRequest of params.pullRequests) {
		let key = `${pullRequest.baseRepository ?? ""}#${pullRequest.number}`;
		pullRequests.has(key) || pullRequests.set(key, pullRequest);
	}
	let changes = [...pullRequests.values()].map((pullRequest) => ({
		type: "pull-request",
		pullRequest
	}));
	if (!params.config["include-commits"]) return changes;
	let mergeCommitOids = new Set([...pullRequests.values()].flatMap((pullRequest) => pullRequest.mergeCommitOid ? [pullRequest.mergeCommitOid] : [])), commits = new Map();
	for (let commit of params.commits) {
		let existing = commits.get(commit.oid);
		(!existing || associationRank[commit.associationStatus] > associationRank[existing.associationStatus] || !existing.associatedPullRequests?.some(Boolean) && commit.associatedPullRequests?.some(Boolean)) && commits.set(commit.oid, commit);
	}
	let unresolvedCount = 0;
	for (let commit of commits.values()) hasUnresolvedForgePrAssociation(commit) ? unresolvedCount += 1 : hasLocalPrAssociation(commit, mergeCommitOids) || hasExplicitForgePrAssociation(commit) || changes.push({
		type: "commit",
		commit
	});
	return unresolvedCount > 0 && params.logger?.warning(unresolvedCount === 1 ? "Skipped 1 commit because the forge could not determine its pull request association. It was omitted to prevent a potential duplicate release entry." : `Skipped ${unresolvedCount} commits because the forge could not determine their pull request associations. They were omitted to prevent potential duplicate release entries.`), changes;
}, sortChanges = (params) => {
	let { changes, logger, config: { "sort-by": sortBy, "sort-direction": sortDirection } } = params, getSortField = sortBy === "title" ? changeTitle : changeDate, sort = sortDirection === "ascending" ? sortAscending : sortDescending;
	return structuredClone(changes).sort((a, b) => {
		try {
			let left = getSortField(a), right = getSortField(b);
			return sort(sortBy === "date" ? parseDate(left, logger) : left, sortBy === "date" ? parseDate(right, logger) : right);
		} catch (error) {
			return logger.warning(`Failed to sort changes by ${sortBy} in ${sortDirection} order. Returning unsorted.`), logger.error(error), 0;
		}
	});
}, parseDate = (value, logger) => {
	if (value == null) return value;
	let timestamp = Date.parse(value);
	if (Number.isNaN(timestamp)) logger.warning(`Failed to parse change date "${value}". Sorting it last.`);
	else return timestamp;
}, sortAscending = (a, b) => a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : a > b ? 1 : a < b ? -1 : 0, sortDescending = (a, b) => a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : sortAscending(a, b) * -1, buildReleasePayload = async (params) => {
	let { adapter, commits, config, input, lastRelease, logger, newContributorLogins = new Set(), newCommitContributors = [], pullRequests, repository } = params;
	logger.info("Building release payload and body...");
	let changes = sortChanges({
		changes: selectChanges({
			commits,
			pullRequests,
			config,
			logger
		}),
		config,
		logger
	}), body = (config.header || "") + config.template + (!lastRelease && !input.from ? `
---
${renderTemplate({
		template: lastReleaseNotFoundTemplate,
		object: {
			$OWNER: repository.owner,
			$REPOSITORY: repository.name
		}
	})}
---
` : "") + (config.footer || "");
	body = renderTemplate({
		template: body,
		object: {
			$PREVIOUS_TAG: lastRelease?.tagName ?? "",
			$CHANGES: generateChangeLog({
				commits,
				logger,
				changes,
				serverUrl: repository.serverUrl,
				config
			}),
			$CONTRIBUTORS: generateContributorsSentence({
				commits,
				changes,
				serverUrl: repository.serverUrl,
				config
			}),
			$NEW_CONTRIBUTORS: generateNewContributorsList({
				changes,
				newContributorLogins,
				newCommitContributors,
				config
			}),
			$OWNER: repository.owner,
			$REPOSITORY: repository.name
		},
		replacers: config.replacers
	});
	let versionInfo = getVersionInfo({
		lastRelease,
		config,
		input,
		versionKeyIncrement: resolveVersionKeyIncrement({
			changes,
			config,
			logger
		}),
		logger
	});
	logger.debug(`versionInfo: ${JSON.stringify(versionInfo, null, 2)}`);
	let tag = renderTagName({
		inputTagName: input.tag,
		config,
		versionInfo,
		logger
	});
	body = renderTemplate({
		template: body,
		object: {
			...versionInfo,
			$RESOLVED_TAG: tag
		}
	});
	let releasePayload = {
		name: renderReleaseName({
			inputName: input.name,
			config,
			versionInfo,
			logger
		}),
		tag,
		body,
		targetCommitish: await adapter.resolveCommitish({
			repository,
			commitish: config.commitish
		}),
		prerelease: config.prerelease,
		makeLatest: config.latest,
		draft: !input.publish,
		resolvedVersion: versionInfo?.$RESOLVED_VERSION,
		majorVersion: versionInfo?.$RESOLVED_VERSION_MAJOR,
		minorVersion: versionInfo?.$RESOLVED_VERSION_MINOR,
		patchVersion: versionInfo?.$RESOLVED_VERSION_PATCH,
		prereleaseVersion: versionInfo?.$RESOLVED_VERSION_PRERELEASE
	};
	return logger.info("Release payload built successfully"), logger.info(`  name:                        ${releasePayload.name}`), logger.info(`  tag:                         ${releasePayload.tag}`), logger.info(`  body:                        ${releasePayload.body.length} characters long`), logger.info(`  targetCommitish:             ${releasePayload.targetCommitish}`), logger.info(`  prerelease:                  ${releasePayload.prerelease}`), logger.info(`  make_latest:                 ${releasePayload.makeLatest}`), logger.info(`  draft:                       ${releasePayload.draft}${releasePayload.draft ? "" : " (will be published !)"}`), logger.info(`  RESOLVED_VERSION:            ${releasePayload.resolvedVersion}`), logger.info(`  RESOLVED_VERSION_MAJOR:      ${releasePayload.majorVersion}`), logger.info(`  RESOLVED_VERSION_MINOR:      ${releasePayload.minorVersion}`), logger.info(`  RESOLVED_VERSION_PATCH:      ${releasePayload.patchVersion}`), logger.info(`  RESOLVED_VERSION_PRERELEASE: ${releasePayload.prereleaseVersion}`), releasePayload;
}, semver = /^[v^~<>=]*?(\d+)(?:\.([x*]|\d+)(?:\.([x*]|\d+)(?:\.([x*]|\d+))?(?:-([\da-z\-]+(?:\.[\da-z\-]+)*))?(?:\+[\da-z\-]+(?:\.[\da-z\-]+)*)?)?)?$/i, validateAndParse = (version) => {
	if (typeof version != "string") throw TypeError("Invalid argument expected string");
	let match = version.match(semver);
	if (!match) throw Error(`Invalid argument not valid semver ('${version}' received)`);
	return match.shift(), match;
}, isWildcard = (s) => s === "*" || s === "x" || s === "X", tryParse = (v) => {
	let n = parseInt(v, 10);
	return isNaN(n) ? v : n;
}, forceType = (a, b) => typeof a == typeof b ? [a, b] : [String(a), String(b)], compareStrings = (a, b) => {
	if (isWildcard(a) || isWildcard(b)) return 0;
	let [ap, bp] = forceType(tryParse(a), tryParse(b));
	return ap > bp ? 1 : ap < bp ? -1 : 0;
}, compareSegments = (a, b) => {
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		let r = compareStrings(a[i] || "0", b[i] || "0");
		if (r !== 0) return r;
	}
	return 0;
}, compareVersions = (v1, v2) => {
	let n1 = validateAndParse(v1), n2 = validateAndParse(v2), p1 = n1.pop(), p2 = n2.pop(), r = compareSegments(n1, n2);
	return r === 0 ? p1 && p2 ? compareSegments(p1.split("."), p2.split(".")) : p1 || p2 ? p1 ? -1 : 1 : 0 : r;
}, sortReleases = (params) => [...params.releases].sort((first, second) => {
	try {
		let semverOrder = compareVersions(stripTagPrefix(first.tagName, params.tagPrefix), stripTagPrefix(second.tagName, params.tagPrefix));
		if (semverOrder !== 0) return semverOrder;
	} catch {
		let firstCreatedAt = new Date(first.createdAt ?? "").getTime(), secondCreatedAt = new Date(second.createdAt ?? "").getTime();
		if (Number.isFinite(firstCreatedAt) && Number.isFinite(secondCreatedAt) && firstCreatedAt !== secondCreatedAt) return firstCreatedAt - secondCreatedAt;
	}
	return first.tagName.localeCompare(second.tagName) || String(first.id).localeCompare(String(second.id));
}), selectPreviousReleases = (params) => {
	let { config, logger } = params, targetCommitish = stripBranchRefPrefix(config.commitish ?? ""), filterByRange = config["filter-by-range"], shouldFilterByRange = !!filterByRange && filterByRange !== "*", parsedRange = shouldFilterByRange && filterByRange ? normalizeRange(filterByRange) : null, releases = params.releases.filter((release) => {
		if (config["filter-by-commitish"] && targetCommitish !== stripBranchRefPrefix(release.targetCommitish ?? "") || config["tag-prefix"] && !release.tagName.startsWith(config["tag-prefix"])) return !1;
		if (shouldFilterByRange) {
			if (!parsedRange) return !1;
			let coercedVersion = coerce(release.tagName, { loose: !0 });
			return coercedVersion ? satisfies(coercedVersion, parsedRange, { loose: !0 }) : (logger.warning(`Failed to coerce semver version for "${release.tagName}" : will be excluded from releases considered for drafting.`), !1);
		}
		return !0;
	}), draftReleases = releases.filter((release) => config.prerelease ? release.prerelease : !release.prerelease), publishedReleases = releases.filter((release) => !release.draft && (config.prerelease || config["include-pre-releases"] || !release.prerelease));
	return {
		draftRelease: draftReleases.find((release) => release.draft),
		lastRelease: sortReleases({
			releases: publishedReleases,
			tagPrefix: config["tag-prefix"]
		}).at(-1)
	};
}, protectReleaseInput = (params) => {
	let { commitish, input, logger } = params;
	return /^refs\/pull\/\d+\/merge$/.test(commitish) ? (input.dryRun || logger.warning(`${commitish} points to an ephemeral pull request merge commit; forcing dry-run mode and disabling publish. Set dry-run: true explicitly to suppress this warning.`), {
		...input,
		dryRun: !0,
		publish: !1
	}) : input;
}, executeReleasePlan = async (params) => {
	let { adapter, logger, plan, repository } = params;
	if (plan.action === "dry-run") {
		logger.info(plan.draftRelease ? `[dry-run] Would update existing release (id: ${plan.draftRelease.id}) with payload: ${JSON.stringify(plan.releasePayload, null, 2)}` : `[dry-run] Would create a new release with payload: ${JSON.stringify(plan.releasePayload, null, 2)}`);
		return;
	}
	if (plan.action === "update") {
		logger.info("Updating existing release...");
		let release = await adapter.updateRelease({
			repository,
			release: plan.draftRelease,
			payload: plan.releasePayload
		});
		return logger.info("Release updated!"), release;
	}
	logger.info("Creating new release...");
	let release = await adapter.createRelease({
		repository,
		payload: plan.releasePayload
	});
	return logger.info("Release created!"), release;
}, buildReleasePlan = (params) => {
	let { draftRelease, input, releasePayload } = params;
	return input.dryRun ? {
		action: "dry-run",
		draftRelease,
		releasePayload
	} : draftRelease ? {
		action: "update",
		draftRelease,
		releasePayload
	} : {
		action: "create",
		releasePayload
	};
}, draftRelease = async (params) => {
	let { adapter, config, logger, repository } = params, input = protectReleaseInput({
		commitish: config.commitish,
		input: params.input,
		logger
	});
	!adapter.capabilities.draftReleases && !input.publish && (input.dryRun || logger.info("This forge does not support draft releases. Because publish is false, Release Drafter will calculate the release but will not write it."), input = {
		...input,
		dryRun: !0
	});
	let releases = await adapter.listReleases({ repository }), { draftRelease, lastRelease } = selectPreviousReleases({
		config,
		logger,
		releases
	}), comparisonBase = input.from ?? (lastRelease ? `refs/tags/${lastRelease.tagName}` : void 0), pullRequestTemplate = config["pr-template"] ?? config["change-template"], { commits, newContributorLogins, newCommitContributors = [], pullRequests } = comparisonBase ? await adapter.findChanges({
		repository,
		comparison: {
			baseRef: comparisonBase,
			headRef: config.commitish
		},
		pullRequestFields: {
			body: pullRequestTemplate.includes("$CHANGE_BODY") || pullRequestTemplate.includes("$PR_BODY"),
			url: pullRequestTemplate.includes("$CHANGE_URL") || pullRequestTemplate.includes("$PR_URL") || config["new-contributor-template"].includes("$CHANGE_URL"),
			baseRefName: pullRequestTemplate.includes("$PR_BASE_REF_NAME"),
			headRefName: pullRequestTemplate.includes("$PR_HEAD_REF_NAME")
		},
		pullRequestLimit: config["pull-request-limit"],
		historyLimit: config["history-limit"],
		includeChangedFiles: needsPullRequestChangedFiles(config.categories),
		includeNewContributors: [
			config.header,
			config.template,
			config.footer
		].some((template) => template?.includes("$NEW_CONTRIBUTORS")),
		includeCommits: config["include-commits"]
	}) : (logger.warning("A previous (published) release is required to find changes"), {
		commits: [],
		newContributorLogins: new Set(),
		newCommitContributors: [],
		pullRequests: []
	});
	if (pullRequests.length > 0 && logger.info(`Found ${pullRequests.length} merged pull requests targeting ${repository.owner}/${repository.name}: ${pullRequests.map(({ number }) => `#${number}`).join(", ")}`), config["include-commits"]) {
		let directCommitCount = commits.filter((commit) => commit.associationStatus === "unassociated").length;
		directCommitCount > 0 && logger.info(`Found ${directCommitCount} commit${directCommitCount === 1 ? "" : "s"} without pull request associations.`);
	}
	let releasePayload = await buildReleasePayload({
		adapter,
		commits,
		config,
		input,
		lastRelease,
		logger,
		newContributorLogins,
		newCommitContributors,
		pullRequests,
		repository
	}), plan = buildReleasePlan({
		draftRelease: adapter.capabilities.draftReleases ? draftRelease : releases.find((release) => !release.draft && release.tagName === releasePayload.tag),
		input,
		releasePayload
	});
	return {
		plan,
		release: await executeReleasePlan({
			adapter,
			logger,
			plan,
			repository
		}),
		releasePayload,
		labels: [...new Set(pullRequests.flatMap((pullRequest) => {
			let evaluation = evaluateCategories(pullRequest, config.categories);
			return evaluation.included ? evaluation.matchedLabels : [];
		}))].sort()
	};
}, normalizeRelease = (release) => ({
	id: release.id,
	tagName: release.tag_name,
	name: release.name,
	targetCommitish: release.target_commitish,
	createdAt: release.created_at,
	draft: release.draft,
	prerelease: release.prerelease,
	url: release.html_url,
	uploadUrl: release.upload_url
}), normalizePullRequest = (pullRequest) => ({
	number: pullRequest.number,
	title: pullRequest.title,
	body: pullRequest.body,
	url: pullRequest.url,
	mergedAt: pullRequest.mergedAt,
	baseRefName: pullRequest.baseRefName,
	headRefName: pullRequest.headRefName,
	baseRepository: pullRequest.baseRepository?.nameWithOwner ?? null,
	isCrossRepository: pullRequest.isCrossRepository,
	author: pullRequest.author ? {
		login: pullRequest.author.login,
		url: pullRequest.author.url,
		type: pullRequest.author.__typename
	} : pullRequest.author,
	labels: (pullRequest.labels?.nodes ?? []).flatMap((label) => label?.name ? [label.name] : []),
	mergeCommitOid: pullRequest.mergeCommit?.oid
}), normalizeCommit = (commit) => ({
	id: commit.id,
	oid: commit.oid,
	url: commit.url,
	authoredAt: commit.authoredDate,
	committedAt: commit.committedDate,
	message: commit.message,
	author: commit.author ? {
		name: commit.author.name,
		login: commit.author.user?.login,
		email: commit.author.email,
		avatarUrl: commit.author.avatarUrl,
		url: commit.author.user?.url,
		type: commit.author.user?.__typename
	} : commit.author,
	authors: commit.authors ? (commit.authors.nodes ?? []).map((author) => author && {
		name: author.name,
		login: author.user?.login,
		email: author.email,
		avatarUrl: author.avatarUrl,
		url: author.user?.url,
		type: author.user?.__typename
	}) : commit.authors,
	associationStatus: (commit.associatedPullRequests?.totalCount ?? 0) > 0 || (commit.associatedPullRequests?.nodes?.length ?? 0) > 0 ? "associated" : "unresolved",
	associatedPullRequests: commit.associatedPullRequests ? (commit.associatedPullRequests.nodes ?? []).map((pullRequest) => pullRequest && {
		number: pullRequest.number,
		baseRepository: pullRequest.baseRepository?.nameWithOwner ?? null
	}) : commit.associatedPullRequests
}), sleep = (milliseconds) => setTimeout(milliseconds), RELEASE_COUNT_LIMIT = 1e3, RECENT_PULL_REQUEST_LOOKBACK = 5, DEFAULT_CONCURRENCY = 5, ASSOCIATION_INITIAL_QUIET_PERIOD_MS = 15e3, ASSOCIATION_POLL_INTERVAL_MS = 5e3, ASSOCIATION_POLL_TIMEOUT_MS = 6e4, ASSOCIATION_SETTLING_DELAY_MS = 2500, ASSOCIATION_POLL_BATCH_SIZE = 50, ASSOCIATION_POLL_ATTEMPTS = Math.ceil(45e3 / ASSOCIATION_POLL_INTERVAL_MS), hasPullRequestAssociation = (commit) => (commit.associatedPullRequests?.totalCount ?? 0) > 0 || (commit.associatedPullRequests?.nodes?.length ?? 0) > 0, pullRequestKey = (pullRequest) => `${pullRequest.baseRepository?.nameWithOwner}#${pullRequest.number}`, pullRequestKeysForCommit = (commit) => new Set((commit.associatedPullRequests?.nodes ?? []).flatMap((pullRequest) => pullRequest ? [pullRequestKey(pullRequest)] : [])), hasExpectedPullRequestAssociation = ({ commit, expectedPullRequestKey }) => pullRequestKeysForCommit(commit).has(expectedPullRequestKey), GitHubAdapter = class {
	capabilities = { draftReleases: !0 };
	serverUrl;
	apiUrl;
	graphqlUrl;
	octokit;
	graphql;
	logger;
	changedFilesConcurrency;
	contributorConcurrency;
	constructor(options) {
		if (!options.token?.trim()) throw Error("GitHub authentication token is required");
		let endpoints = deriveEndpoints(options);
		this.serverUrl = endpoints.serverUrl, this.apiUrl = endpoints.apiUrl, this.graphqlUrl = endpoints.graphqlUrl, this.logger = options.logger ?? noopLogger, this.changedFilesConcurrency = options.changedFilesConcurrency ?? DEFAULT_CONCURRENCY, this.contributorConcurrency = options.contributorConcurrency ?? DEFAULT_CONCURRENCY;
		for (let [name, value] of [["changedFilesConcurrency", this.changedFilesConcurrency], ["contributorConcurrency", this.contributorConcurrency]]) if (!Number.isSafeInteger(value) || value <= 0) throw Error(`${name} must be a positive safe integer`);
		this.octokit = createGitHubOctokit(options), this.graphql = createGitHubGraphql(this.octokit, this.graphqlUrl);
	}
	async listReleases({ repository }) {
		let releaseCount = 0;
		return (await this.octokit.paginate("GET /repos/{owner}/{repo}/releases", {
			owner: repository.owner,
			repo: repository.name,
			per_page: 100
		}, (response, done) => {
			let remaining = RELEASE_COUNT_LIMIT - releaseCount, page = response.data.slice(0, remaining);
			return (releaseCount += page.length) >= RELEASE_COUNT_LIMIT && done(), page;
		})).map(normalizeRelease);
	}
	async getDefaultBranch(repository) {
		let branch = (await this.octokit.request("GET /repos/{owner}/{repo}", {
			owner: repository.owner,
			repo: repository.name
		})).data.default_branch?.trim();
		if (!branch) throw Error("GitHub returned a blank default branch");
		return branch;
	}
	async findChanges(params) {
		let { repository, comparison } = params, comparisonOids = [];
		for await (let response of this.octokit.paginate.iterator("GET /repos/{owner}/{repo}/compare/{basehead}", {
			owner: repository.owner,
			repo: repository.name,
			basehead: `${comparison.baseRef}...${comparison.headRef}`,
			per_page: 100
		})) {
			let data = response.data;
			comparisonOids.push(...data.commits.map((commit) => commit.sha));
		}
		if (comparisonOids.length === 0) return {
			commits: [],
			pullRequests: [],
			newContributorLogins: new Set()
		};
		let graphCommits = await this.hydrateComparisonCommits(params, comparisonOids), commitsByOid = new Map(graphCommits.map((commit) => [commit.oid, commit])), missingOids = comparisonOids.filter((oid) => !commitsByOid.has(oid));
		if (missingOids.length > 0) throw Error(`GitHub GraphQL did not return data for ${missingOids.length} comparison commits: ${missingOids.join(", ")}`);
		let orderedGraphCommits = comparisonOids.map((oid) => commitsByOid.get(oid)), repositoryName = `${repository.owner}/${repository.name}`, isBranchRef = comparison.headRef.startsWith("refs/heads/"), isPullRequestRef = comparison.headRef.startsWith("refs/pull/"), emptyAssociationsCanBeClassifiedAsUnassociated = !1, matchingRecentPullRequests = [];
		if (isPullRequestRef) this.logger.debug(`Skipping recent pull request recovery for ephemeral ref ${comparison.headRef}.`);
		else {
			let baseRefName = isBranchRef ? stripBranchRefPrefix(comparison.headRef) : null;
			this.logger.debug(`Checking the ${RECENT_PULL_REQUEST_LOOKBACK} most recently updated merged pull requests${baseRefName ? ` targeting ${baseRefName}` : ""} for delayed commit associations.`);
			let recentCheck = await this.checkRecentPullRequestAssociations(params, new Set(comparisonOids), commitsByOid, baseRefName);
			matchingRecentPullRequests = recentCheck.matchingPullRequests, this.logger.debug(`Recent pull request check matched ${matchingRecentPullRequests.length} pull request${matchingRecentPullRequests.length === 1 ? "" : "s"} in the comparison and found ${recentCheck.contradictoryAssociations.length} contradictory merge commit association${recentCheck.contradictoryAssociations.length === 1 ? "" : "s"}.`);
			let commitsWithEmptyAssociations = orderedGraphCommits.filter((commit) => !hasPullRequestAssociation(commit));
			if (recentCheck.contradictoryAssociations.length === 0) {
				if (params.includeCommits && matchingRecentPullRequests.length > 0 && commitsWithEmptyAssociations.length > 0) {
					let commitsById = new Map(orderedGraphCommits.flatMap((commit) => commit.id ? [[commit.id, commit]] : []));
					emptyAssociationsCanBeClassifiedAsUnassociated = await this.performFinalAssociationRefresh({
						params,
						commits: commitsWithEmptyAssociations,
						commitsById,
						reason: "Recent merged pull requests and empty commit associations were returned together."
					});
				} else emptyAssociationsCanBeClassifiedAsUnassociated = !0, this.logger.debug("The recent pull request check found no contradictory or unsettled commit associations; empty associations can be classified as unassociated.");
			} else params.includeCommits ? emptyAssociationsCanBeClassifiedAsUnassociated = await this.waitForCommitAssociations({
				params,
				commits: orderedGraphCommits,
				contradictoryAssociations: recentCheck.contradictoryAssociations
			}) : this.logger.debug("Skipping commit association polling because individual commits are disabled.");
			this.backfillRecentPullRequestAssociations(commitsByOid, matchingRecentPullRequests);
		}
		let pullRequestsByKey = new Map();
		for (let commit of orderedGraphCommits) for (let pullRequest of commit.associatedPullRequests?.nodes ?? []) pullRequest && pullRequestsByKey.set(pullRequestKey(pullRequest), pullRequest);
		for (let pullRequest of matchingRecentPullRequests) pullRequestsByKey.set(pullRequestKey(pullRequest), pullRequest);
		let graphPullRequests = [...pullRequestsByKey.values()].filter((pullRequest) => pullRequest.baseRepository?.nameWithOwner === repositoryName && pullRequest.merged), changedFiles = params.includeChangedFiles ? await this.loadChangedFiles(repository, graphPullRequests) : new Map(), pullRequests = graphPullRequests.map((pullRequest) => ({
			...normalizePullRequest(pullRequest),
			...params.includeChangedFiles ? { changedFiles: changedFiles.get(`${repositoryName}#${pullRequest.number}`) ?? [] } : {}
		})), newContributorLogins = params.includeNewContributors ? await this.findNewContributorLogins(repository, graphPullRequests) : new Set(), commits = orderedGraphCommits.map(normalizeCommit);
		if (emptyAssociationsCanBeClassifiedAsUnassociated) {
			let directCommitCount = 0;
			for (let commit of commits) commit.associationStatus === "unresolved" && (commit.associationStatus = "unassociated", directCommitCount += 1);
			this.logger.debug(`Classified ${directCommitCount} commit${directCommitCount === 1 ? "" : "s"} with empty pull request associations as unassociated.`);
		}
		return {
			commits,
			pullRequests,
			newContributorLogins,
			newCommitContributors: params.includeCommits && params.includeNewContributors ? await this.findNewCommitContributors(params, commits) : []
		};
	}
	async hydrateComparisonCommits(params, comparisonOids) {
		let needed = new Set(comparisonOids), found = new Map(), cursor = null, shouldContinue = !0;
		for (; shouldContinue;) {
			let object = (await this.graphql(HydrateComparisonCommitsDocument.toString(), {
				name: params.repository.name,
				owner: params.repository.owner,
				headRef: `${params.comparison.headRef}^{commit}`,
				cursor,
				historyLimit: Math.min(Math.max(1, params.historyLimit), 100),
				pullRequestLimit: Math.min(Math.max(1, params.pullRequestLimit), 100),
				withPullRequestBody: params.pullRequestFields.body,
				withPullRequestURL: params.pullRequestFields.url,
				withBaseRefName: params.pullRequestFields.baseRefName,
				withHeadRefName: params.pullRequestFields.headRefName
			})).repository?.object;
			if (object?.__typename !== "Commit" || !object.history) throw Error(`GitHub GraphQL head ref ${params.comparison.headRef} did not resolve to a commit`);
			for (let commit of object.history.nodes ?? []) commit && needed.has(commit.oid) && found.set(commit.oid, commit);
			found.size === needed.size || !object.history.pageInfo.hasNextPage ? shouldContinue = !1 : (cursor = object.history.pageInfo.endCursor ?? null) || (shouldContinue = !1);
		}
		return [...found.values()];
	}
	async checkRecentPullRequestAssociations(params, comparisonOids, commitsByOid, baseRefName) {
		let pullRequestConnection = (await this.graphql(FindRecentMergedPullRequestsDocument.toString(), {
			name: params.repository.name,
			owner: params.repository.owner,
			baseRefName,
			limit: RECENT_PULL_REQUEST_LOOKBACK,
			withPullRequestBody: params.pullRequestFields.body,
			withPullRequestURL: params.pullRequestFields.url,
			withBaseRefName: params.pullRequestFields.baseRefName,
			withHeadRefName: params.pullRequestFields.headRefName
		})).repository?.pullRequests;
		if (!pullRequestConnection) throw Error("Query returned no recent pull request connection");
		let matchingPullRequests = (pullRequestConnection.nodes ?? []).flatMap((pullRequest) => {
			let mergeCommitOid = pullRequest?.mergeCommit?.oid;
			return pullRequest && mergeCommitOid && comparisonOids.has(mergeCommitOid) ? [pullRequest] : [];
		});
		return {
			matchingPullRequests,
			contradictoryAssociations: matchingPullRequests.flatMap((pullRequest) => {
				let mergeCommitOid = pullRequest.mergeCommit?.oid, mergeCommit = mergeCommitOid ? commitsByOid.get(mergeCommitOid) : void 0;
				if (!mergeCommit) return [];
				let contradiction = {
					commit: mergeCommit,
					expectedPullRequestKey: pullRequestKey(pullRequest)
				};
				return hasExpectedPullRequestAssociation(contradiction) ? [] : [contradiction];
			})
		};
	}
	async performFinalAssociationRefresh(params) {
		let { params: request, commits, commitsById, reason } = params, commitsWithNodeIds = commits.filter((commit) => commit.id).length;
		if (commitsWithNodeIds !== commits.length) {
			let missingNodeIdCount = commits.length - commitsWithNodeIds;
			return this.logger.warning(`GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? "" : "s"}. Release Drafter cannot perform the final association refresh, so those commits will be omitted.`), !1;
		}
		this.logger.info(`${reason} Waiting ${ASSOCIATION_SETTLING_DELAY_MS / 1e3} seconds before one final refresh of ${commits.length} possible sibling or direct commit${commits.length === 1 ? "" : "s"}.`), await sleep(ASSOCIATION_SETTLING_DELAY_MS);
		let finalRefreshSignal = AbortSignal.timeout(ASSOCIATION_POLL_INTERVAL_MS), finalRefresh;
		try {
			finalRefresh = await this.refreshCommitAssociations(request, commits, commitsById, finalRefreshSignal);
		} catch (error) {
			if (finalRefreshSignal.aborted) return this.logger.warning(`GitHub's final association refresh exceeded ${ASSOCIATION_POLL_INTERVAL_MS / 1e3} seconds. Release Drafter cannot safely classify the remaining empty associations.`), !1;
			throw error;
		}
		return finalRefresh.missingNodeIds.length > 0 ? (this.logger.warning(`GitHub omitted ${finalRefresh.missingNodeIds.length} commit${finalRefresh.missingNodeIds.length === 1 ? "" : "s"} from the final association response. Release Drafter cannot safely classify their empty associations.`), !1) : (this.logger.debug(`Final association refresh found ${finalRefresh.newlyAssociatedCount} newly associated commit${finalRefresh.newlyAssociatedCount === 1 ? "" : "s"}.`), !0);
	}
	async waitForCommitAssociations(params) {
		let { params: request, commits, contradictoryAssociations } = params, commitsById = new Map(commits.flatMap((commit) => commit.id ? [[commit.id, commit]] : [])), missingNodeIdCount = commits.filter((commit) => !hasPullRequestAssociation(commit) && !commit.id).length;
		if (missingNodeIdCount > 0) return this.logger.warning(`GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? "" : "s"}. Release Drafter cannot poll their pull request associations safely, so those commits will be omitted.`), !1;
		this.logger.info(`GitHub returned contradictory pull request data for ${contradictoryAssociations.length} merge commit${contradictoryAssociations.length === 1 ? "" : "s"}. Polling commit associations for up to ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3} seconds before classifying individual commits.`);
		let pollingDeadline = Date.now() + ASSOCIATION_POLL_TIMEOUT_MS;
		this.logger.debug(`Waiting ${ASSOCIATION_INITIAL_QUIET_PERIOD_MS / 1e3} seconds before the first association refresh.`), await sleep(ASSOCIATION_INITIAL_QUIET_PERIOD_MS);
		for (let attempt = 1; attempt <= ASSOCIATION_POLL_ATTEMPTS && !(attempt > 1 && Date.now() >= pollingDeadline); attempt += 1) {
			let unresolvedContradictions = contradictoryAssociations.filter((contradiction) => !hasExpectedPullRequestAssociation(contradiction));
			this.logger.debug(`Refreshing ${unresolvedContradictions.length} contradictory merge commit association${unresolvedContradictions.length === 1 ? "" : "s"} (attempt ${attempt}).`);
			let remainingMilliseconds = pollingDeadline - Date.now(), refresh;
			if (remainingMilliseconds <= 0) break;
			try {
				refresh = await this.refreshCommitAssociations(request, unresolvedContradictions.map(({ commit }) => commit), commitsById, AbortSignal.timeout(remainingMilliseconds));
			} catch (error) {
				if (error instanceof Error && (error.name === "AbortError" || Date.now() >= pollingDeadline)) return this.logger.warning(`GitHub commit association polling exceeded the ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3}-second limit. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`), !1;
				throw error;
			}
			if (refresh.missingNodeIds.length > 0) return this.logger.warning(`GitHub omitted ${refresh.missingNodeIds.length} contradictory merge commit${refresh.missingNodeIds.length === 1 ? "" : "s"} from the association response. Release Drafter cannot continue polling safely.`), !1;
			if (this.logger.debug(`Association refresh found ${refresh.newlyAssociatedCount} newly associated commit${refresh.newlyAssociatedCount === 1 ? "" : "s"}.`), contradictoryAssociations.every(hasExpectedPullRequestAssociation)) {
				let unresolvedSiblingCandidates = [...commitsById.values()].filter((commit) => !hasPullRequestAssociation(commit));
				return this.logger.info(`GitHub's delayed merge commit association became available after ${attempt} refresh attempt${attempt === 1 ? "" : "s"}.`), unresolvedSiblingCandidates.length > 0 && !await this.performFinalAssociationRefresh({
					params: request,
					commits: unresolvedSiblingCandidates,
					commitsById,
					reason: "The contradictory merge commit association is now available."
				}) ? !1 : (this.logger.info("GitHub commit association polling settled. Remaining empty associations will be classified as unassociated commits."), !0);
			}
			if (attempt < ASSOCIATION_POLL_ATTEMPTS) {
				let delayMilliseconds = Math.min(ASSOCIATION_POLL_INTERVAL_MS, Math.max(0, pollingDeadline - Date.now()));
				if (delayMilliseconds === 0) break;
				this.logger.debug(`Merge commit associations are still delayed; retrying in ${delayMilliseconds / 1e3} seconds.`), await sleep(delayMilliseconds);
			}
		}
		return this.logger.warning(`GitHub still returned contradictory pull request data after ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3} seconds. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`), !1;
	}
	async refreshCommitAssociations(params, commits, commitsById, signal) {
		let newlyAssociatedCount = 0, nodeIds = commits.flatMap((commit) => commit.id ? [commit.id] : []), returnedNodeIds = new Set();
		for (let offset = 0; offset < nodeIds.length; offset += ASSOCIATION_POLL_BATCH_SIZE) {
			let ids = nodeIds.slice(offset, offset + ASSOCIATION_POLL_BATCH_SIZE), data = await this.graphql(PollCommitAssociationsDocument.toString(), {
				ids,
				withPullRequestBody: params.pullRequestFields.body,
				withPullRequestURL: params.pullRequestFields.url,
				withBaseRefName: params.pullRequestFields.baseRefName,
				withHeadRefName: params.pullRequestFields.headRefName,
				...signal ? { request: { signal } } : {}
			});
			for (let refreshedCommit of data.nodes ?? []) {
				if (!refreshedCommit?.id) continue;
				returnedNodeIds.add(refreshedCommit.id);
				let commit = commitsById.get(refreshedCommit.id);
				if (!commit || !refreshedCommit.associatedPullRequests) continue;
				let wasUnassociated = !hasPullRequestAssociation(commit);
				commit.associatedPullRequests = refreshedCommit.associatedPullRequests, wasUnassociated && hasPullRequestAssociation(commit) && (newlyAssociatedCount += 1);
			}
		}
		return {
			newlyAssociatedCount,
			missingNodeIds: nodeIds.filter((nodeId) => !returnedNodeIds.has(nodeId))
		};
	}
	backfillRecentPullRequestAssociations(commitsByOid, pullRequests) {
		let pullRequestsByMergeOid = new Map();
		for (let pullRequest of pullRequests) {
			let mergeCommitOid = pullRequest.mergeCommit?.oid;
			if (!mergeCommitOid) continue;
			let existing = pullRequestsByMergeOid.get(mergeCommitOid) ?? [];
			existing.push(pullRequest), pullRequestsByMergeOid.set(mergeCommitOid, existing);
		}
		for (let [mergeCommitOid, matchingPullRequests] of pullRequestsByMergeOid) {
			let commit = commitsByOid.get(mergeCommitOid);
			commit && !hasPullRequestAssociation(commit) && (commit.associatedPullRequests = {
				totalCount: matchingPullRequests.length,
				nodes: matchingPullRequests
			});
		}
	}
	async loadChangedFiles(repository, pullRequests) {
		let entries = await mapConcurrent(pullRequests, this.changedFilesConcurrency, async (pullRequest) => {
			try {
				let paths = await this.findPullRequestChangedFiles({
					repository,
					number: pullRequest.number
				});
				return [`${repository.owner}/${repository.name}#${pullRequest.number}`, paths];
			} catch (error) {
				throw Error(`Failed to list changed files for pull request #${pullRequest.number}.`, { cause: error });
			}
		});
		return new Map(entries);
	}
	async findPullRequestChangedFiles(params) {
		return findGitHubPullRequestChangedFiles(this.graphql, params);
	}
	async getPullRequest({ repository, number }) {
		let response = await this.octokit.request("GET /repos/{owner}/{repo}/pulls/{pull_number}", {
			owner: repository.owner,
			repo: repository.name,
			pull_number: number
		}), title = response.data.title?.trim(), baseRefName = response.data.base?.ref?.trim();
		if (!title) throw Error(`Pull request #${number} returned a blank title`);
		if (!baseRefName) throw Error(`Pull request #${number} returned a blank base branch`);
		return {
			number,
			title,
			baseRefName,
			labels: extractLabelNames(response.data.labels)
		};
	}
	async findNewContributorLogins(repository, pullRequests) {
		let firstMergedAtByLogin = new Map();
		for (let pullRequest of pullRequests) {
			if (pullRequest.author?.__typename !== "User" || !pullRequest.mergedAt) continue;
			let previous = firstMergedAtByLogin.get(pullRequest.author.login);
			(!previous || pullRequest.mergedAt < previous) && firstMergedAtByLogin.set(pullRequest.author.login, pullRequest.mergedAt);
		}
		let candidates = [...firstMergedAtByLogin], chunks = Array.from({ length: Math.ceil(candidates.length / 20) }, (_, index) => candidates.slice(index * 20, index * 20 + 20)), results = await mapConcurrent(chunks, this.contributorConcurrency, async (chunk) => {
			let variables = Object.fromEntries(chunk.map(([login, mergedAt], index) => [`query${index}`, `repo:${repository.owner}/${repository.name} is:pr is:merged author:${login} merged:<${mergedAt}`])), data = await this.graphql(`query findPreviousContributions(${chunk.map((_, index) => `$query${index}: String!`).join(", ")}) {
          ${chunk.map((_, index) => `author${index}: search(query: $query${index}, type: ISSUE, first: 1) { issueCount }`).join("\n")}
        }`, variables);
			return chunk.flatMap(([login], index) => data[`author${index}`]?.issueCount === 0 ? [login] : []);
		});
		return new Set(results.flat());
	}
	async findNewCommitContributors(params, commits) {
		let earliestCommitByLogin = new Map();
		for (let commit of commits) {
			if (commit.associationStatus !== "unassociated" || !commit.author?.login || !commit.committedAt) continue;
			let previous = earliestCommitByLogin.get(commit.author.login);
			(!previous || commit.committedAt < previous) && earliestCommitByLogin.set(commit.author.login, commit.committedAt);
		}
		let noPriorPullRequest = await this.findNewContributorLogins(params.repository, [...earliestCommitByLogin].map(([login, committedAt]) => ({
			number: 0,
			title: "",
			mergedAt: committedAt,
			author: {
				__typename: "User",
				login
			}
		}))), candidates = [...noPriorPullRequest].slice(0, params.historyLimit);
		return noPriorPullRequest.size > candidates.length && this.logger.warning(`Skipped new-contributor checks for ${noPriorPullRequest.size - candidates.length} direct commit authors beyond the history-limit of ${params.historyLimit}.`), (await mapConcurrent(candidates, this.contributorConcurrency, async (login) => {
			try {
				return (await this.octokit.request("GET /repos/{owner}/{repo}/commits", {
					owner: params.repository.owner,
					repo: params.repository.name,
					sha: params.comparison.baseRef,
					author: login,
					per_page: 1
				})).data.length === 0 ? { login } : void 0;
			} catch (error) {
				this.logger.warning(`Could not determine whether ${login} is a new commit contributor. The contributor will not be labeled new. ${formatErrorMessage(error)}`);
			}
		})).filter((author) => author !== void 0);
	}
	async resolveCommitish({ repository, commitish }) {
		if (commitish.startsWith("refs/heads/")) return stripBranchRefPrefix(commitish);
		if (commitish.startsWith("refs/tags/")) try {
			return await this.resolveObject(repository, `${commitish}^{commit}`);
		} catch {
			return this.logger.warning(`GitHub could not resolve ${commitish} to a commit SHA. Release Drafter will use the default branch.`), "";
		}
		if (commitish.startsWith("refs/pull/")) {
			let match = /^refs\/pull\/(\d+)\/(head|merge)$/.exec(commitish);
			if (!match) return this.logger.warning(`${commitish} is not a supported pull request ref. Release Drafter will use the default branch.`), "";
			try {
				let pullRequest = (await this.graphql(ResolvePullRequestCommitishDocument.toString(), {
					name: repository.name,
					owner: repository.owner,
					number: Number(match[1])
				})).repository?.pullRequest, oid = match[2] === "head" ? pullRequest?.headRefOid : pullRequest?.potentialMergeCommit?.oid ?? pullRequest?.mergeCommit?.oid;
				if (!oid) throw Error(`Pull request #${match[1]} does not have a ${match[2]} commit`);
				return oid;
			} catch {
				return this.logger.warning(`GitHub could not resolve ${commitish} to a commit SHA. Release Drafter will use the default branch.`), "";
			}
		}
		return commitish;
	}
	async resolveObject(repository, expression) {
		let data = await this.graphql(ResolveCommitishDocument.toString(), {
			name: repository.name,
			owner: repository.owner,
			expression
		});
		if (data.repository?.object?.__typename !== "Commit" || !data.repository.object.oid) throw Error(`${expression} does not point to a commit`);
		return data.repository.object.oid;
	}
	async createRelease({ repository, payload }) {
		return normalizeRelease((await this.octokit.request("POST /repos/{owner}/{repo}/releases", {
			owner: repository.owner,
			repo: repository.name,
			body: payload.body,
			draft: payload.draft,
			prerelease: payload.prerelease,
			make_latest: this.toMakeLatest(payload),
			name: payload.name,
			tag_name: payload.tag,
			target_commitish: payload.targetCommitish
		})).data);
	}
	async updateRelease({ repository, release, payload }) {
		return normalizeRelease((await this.octokit.request("PATCH /repos/{owner}/{repo}/releases/{release_id}", {
			owner: repository.owner,
			repo: repository.name,
			release_id: Number(release.id),
			body: payload.body,
			draft: payload.draft,
			prerelease: payload.prerelease,
			make_latest: this.toMakeLatest(payload),
			...payload.name || release.name ? { name: payload.name || release.name || void 0 } : {},
			...payload.tag || release.tagName ? { tag_name: payload.tag || release.tagName } : {},
			...payload.targetCommitish ? { target_commitish: payload.targetCommitish } : {}
		})).data);
	}
	toMakeLatest(payload) {
		return payload.prerelease ? "false" : payload.makeLatest === "legacy" ? "legacy" : payload.makeLatest ? "true" : "false";
	}
	async getRepositoryConfig(request) {
		return fetchGitHubRepositoryConfig(this.octokit, request);
	}
}, createGitHubAdapter = (options) => new GitHubAdapter(options), default1ndmbq80u6izbo = computeDefaultValueMorph("publish", ((make, parts, meta = unfrozenMeta) => {
	let rootApply = make(parts), validator = setPrototypeOf((data, pipedFromCtx, onFail) => rootApply(data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail), contextualValidatorPrototype);
	return validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault), validator.meta = meta, validator.allows = parts.allows, validator;
})((node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, union70lvwf156dqqyNode), !1, {
	alters: !0,
	ctxMorph: !0,
	tfs: !0
}), intersection5o5dkz1qs661aR2 = { m: siteOf("required", "a string", "Unable to find a token. Please see input 'token'.") }, intersection5o5dkz1qs661aR7 = default1ndmbq80u6izbo, intersection5o5dkz1qs661aApply = (data, ctx) => data instanceof Object || Object(data) === data ? (!("config-name" in data) || typeof data["config-name"] == "string" || !!ctx?._e && !failsVal(ctx, data, "config-name", "domain", "a string")) && !failsIn(ctx, intersectionva77sf1b4nkweAllows, data, "token", ...missingTextOf(intersection5o5dkz1qs661aR2.m)) && optionall0rmd407ruvmzApply(data, ctx) && optionalj9fxvx0y3q7gkApply(data, ctx) && (!("prerelease-identifier" in data) || typeof data["prerelease-identifier"] == "string" || !!ctx?._e && !failsVal(ctx, data, "prerelease-identifier", "domain", "a string")) && optional1dey0ae06icf19Apply(data, ctx) && (!("commitish" in data) || typeof data.commitish == "string" || !!ctx?._e && !failsVal(ctx, data, "commitish", "domain", "a string")) && (!("header" in data) || typeof data.header == "string" || !!ctx?._e && !failsVal(ctx, data, "header", "domain", "a string")) && (!("footer" in data) || typeof data.footer == "string" || !!ctx?._e && !failsVal(ctx, data, "footer", "domain", "a string")) && (!("filter-by-range" in data) || typeof data["filter-by-range"] == "string" || !!ctx?._e && !failsVal(ctx, data, "filter-by-range", "domain", "a string")) && (!("from" in data) || typeof data.from == "string" || !!ctx?._e && !failsVal(ctx, data, "from", "domain", "a string")) && (!("name" in data) || typeof data.name == "string" || !!ctx?._e && !failsVal(ctx, data, "name", "domain", "a string")) && (!("tag" in data) || typeof data.tag == "string" || !!ctx?._e && !failsVal(ctx, data, "tag", "domain", "a string")) && (!("version" in data) || typeof data.version == "string" || !!ctx?._e && !failsVal(ctx, data, "version", "domain", "a string")) && optionalg6j5460at0usjApply(data, ctx) && (!("files" in data) || typeof data.files == "string" || !!ctx?._e && !failsVal(ctx, data, "files", "domain", "a string")) && optional1fwzlle1rytr73Apply(data, ctx) : !failsWith(ctx, data, "domain", "an object"), optionall0rmd407ruvmzApply = (data, ctx) => {
	if ("latest" in data) {
		if (ctx.path.push("latest"), transformsValid(ctx) && union1k1fv9g0ordwelAllows(data.latest, ctx)) transformedInApply(ctx, union1k1fv9g0ordwelTransform(data.latest, ctx));
		else if (!union1k1fv9g0ordwelApply(data.latest, ctx)) return ctx.path.pop(), !1;
		ctx.path.pop();
	}
	return !0;
}, optionalj9fxvx0y3q7gkApply = (data, ctx) => {
	if ("prerelease" in data) {
		if (ctx.path.push("prerelease"), transformsValid(ctx) && union70lvwf156dqqyAllows(data.prerelease, ctx)) transformedInApply(ctx, union70lvwf156dqqyTransform(data.prerelease, ctx));
		else if (!union70lvwf156dqqyApply(data.prerelease, ctx)) return ctx.path.pop(), !1;
		ctx.path.pop();
	}
	return !0;
}, optional1dey0ae06icf19Apply = (data, ctx) => {
	if ("include-pre-releases" in data) {
		if (ctx.path.push("include-pre-releases"), transformsValid(ctx) && union70lvwf156dqqyAllows(data["include-pre-releases"], ctx)) transformedInApply(ctx, union70lvwf156dqqyTransform(data["include-pre-releases"], ctx));
		else if (!union70lvwf156dqqyApply(data["include-pre-releases"], ctx)) return ctx.path.pop(), !1;
		ctx.path.pop();
	}
	return !0;
}, optionalg6j5460at0usjApply = (data, ctx) => {
	if ("publish" in data) {
		if (ctx.path.push("publish"), transformsValid(ctx) && union70lvwf156dqqyAllows(data.publish, ctx)) transformedInApply(ctx, union70lvwf156dqqyTransform(data.publish, ctx));
		else if (!union70lvwf156dqqyApply(data.publish, ctx)) return ctx.path.pop(), !1;
		ctx.path.pop();
	}
	return !0;
}, optional1fwzlle1rytr73Apply = (data, ctx) => {
	if ("dry-run" in data) {
		if (ctx.path.push("dry-run"), transformsValid(ctx) && union70lvwf156dqqyAllows(data["dry-run"], ctx)) transformedInApply(ctx, union70lvwf156dqqyTransform(data["dry-run"], ctx));
		else if (!union70lvwf156dqqyApply(data["dry-run"], ctx)) return ctx.path.pop(), !1;
		ctx.path.pop();
	}
	return !0;
}, intersection5o5dkz1qs661a = [
	(data) => !(!(data instanceof Object || Object(data) === data) || "config-name" in data && typeof data["config-name"] != "string" || !intersectionva77sf1b4nkweAllows(data.token) || "latest" in data && !union1k1fv9g0ordwelAllows(data.latest) || "prerelease" in data && !union70lvwf156dqqyAllows(data.prerelease) || "prerelease-identifier" in data && typeof data["prerelease-identifier"] != "string" || "include-pre-releases" in data && !union70lvwf156dqqyAllows(data["include-pre-releases"]) || "commitish" in data && typeof data.commitish != "string" || "header" in data && typeof data.header != "string" || "footer" in data && typeof data.footer != "string" || "filter-by-range" in data && typeof data["filter-by-range"] != "string" || "from" in data && typeof data.from != "string" || "name" in data && typeof data.name != "string" || "tag" in data && typeof data.tag != "string" || "version" in data && typeof data.version != "string" || "publish" in data && !union70lvwf156dqqyAllows(data.publish) || "files" in data && typeof data.files != "string" || "dry-run" in data && !union70lvwf156dqqyAllows(data["dry-run"])),
	intersection5o5dkz1qs661aApply,
	(data, ctx) => {
		let errN = ctx.errN, out = data, value0 = data.latest, transformed0 = value0;
		"latest" in data && (ctx.path.push("latest"), transformed0 = union1k1fv9g0ordwelTransform(value0, ctx), ctx.path.pop()), Object.is(transformed0, value0) || (out = copyOf(data), setOwnValue(out, "latest", transformed0));
		let value1 = data.prerelease, transformed1 = value1;
		"prerelease" in data && (ctx.path.push("prerelease"), transformed1 = union70lvwf156dqqyTransform(value1, ctx), ctx.path.pop()), Object.is(transformed1, value1) || (out === data && (out = copyOf(data)), setOwnValue(out, "prerelease", transformed1));
		let value2 = data["include-pre-releases"], transformed2 = value2;
		"include-pre-releases" in data && (ctx.path.push("include-pre-releases"), transformed2 = union70lvwf156dqqyTransform(value2, ctx), ctx.path.pop()), Object.is(transformed2, value2) || (out === data && (out = copyOf(data)), setOwnValue(out, "include-pre-releases", transformed2));
		let value3 = data.publish, transformed3 = value3;
		"publish" in data && (ctx.path.push("publish"), transformed3 = union70lvwf156dqqyTransform(value3, ctx), ctx.path.pop()), Object.is(transformed3, value3) || (out === data && (out = copyOf(data)), setOwnValue(out, "publish", transformed3));
		let value4 = data["dry-run"], transformed4 = value4;
		if ("dry-run" in data && (ctx.path.push("dry-run"), transformed4 = union70lvwf156dqqyTransform(value4, ctx), ctx.path.pop()), Object.is(transformed4, value4) || (out === data && (out = copyOf(data)), setOwnValue(out, "dry-run", transformed4)), ctx.errN > errN) return data;
		if ("config-name" in data || (out === data && (out = copyOf(data)), out["config-name"] = "release-drafter.yml"), !("publish" in data)) {
			out === data && (out = copyOf(data));
			let defaulted = intersection5o5dkz1qs661aR7(out, ctx);
			defaulted !== out && addMorphErrs(ctx, defaulted);
		}
		return ctx.errN > errN ? data : (out !== data && keepOwn(out, data, "config-name", "token", "latest", "prerelease", "prerelease-identifier", "include-pre-releases", "commitish", "header", "footer", "filter-by-range", "from", "name", "tag", "version", "publish", "files", "dry-run"), out);
	}
], intersection5o5dkz1qs661aNode = freeze({
	tfs: !0,
	tApply: intersection5o5dkz1qs661a[1],
	tTransform: intersection5o5dkz1qs661a[2],
	allows: intersection5o5dkz1qs661a[0]
}), created0 = create1qlp00v14uo0jp((node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, intersection5o5dkz1qs661aNode), actionInputSchema = ((p0, p1, p2, p3) => (checkFacts(describeShape(p0), "an object with keys config-name, token"), checkInput(p0["config-name"], "string = 'release-drafter.yml'"), checkDigest(p1, "207rkv3ffcd"), created0))(sharedActionInputDefinition, commonConfigDefinition, actionBooleanSchema, actionLatestSchema), actionInputNames = defineActionInputNames()([
	"config-name",
	"token",
	"name",
	"tag",
	"version",
	"from",
	"publish",
	"latest",
	"prerelease",
	"prerelease-identifier",
	"include-pre-releases",
	"commitish",
	"header",
	"footer",
	"dry-run",
	"filter-by-range",
	"files"
]), actionOutputNames = [
	"id",
	"html_url",
	"upload_url",
	"tag_name",
	"name",
	"resolved_version",
	"major_version",
	"minor_version",
	"patch_version",
	"body",
	"labels"
], getConfig = async (configName, token) => getReleaseDrafterConfig(configName, context, token), defaultAdapter, getGitHubAdapter = (token, octokit, factory = createGitHubAdapter) => {
	if (octokit || factory !== createGitHubAdapter) return factory(getGitHubAdapterOptions(token, octokit));
	let sharedOctokit = getGitHubOctokit(token), options = getGitHubAdapterOptions(token, sharedOctokit), key = getGitHubClientCacheKey(options);
	return defaultAdapter?.key !== key && (defaultAdapter = {
		key,
		adapter: factory(options)
	}), defaultAdapter.adapter;
}, parseFilePatterns = (files) => (files ?? "").split(/\r?\n/).map((pattern) => pattern.trim()).filter(Boolean), resolveReleaseAssets = async (patterns) => {
	let assets = new Map();
	for (let pattern of patterns) {
		let matches = [];
		for await (let match of glob(pattern)) (await stat(match)).isFile() && matches.push(match);
		if (matches.length === 0) warning(`No files matched "${pattern}".`);
		else for (let file of matches.sort()) {
			let name = path.basename(file), existing = assets.get(name);
			if (existing && path.resolve(existing) !== path.resolve(file)) throw Error(`Release assets must have unique names: "${existing}" and "${file}" both upload as "${name}".`);
			assets.set(name, file);
		}
	}
	return assets;
}, uploadReleaseAssets = async (params) => {
	let { assets, octokit, release, repository } = params;
	if (!release.uploadUrl) throw Error(`Release ${release.id} has no upload URL.`);
	let owner = repository.owner, repo = repository.name, existingAssets = await octokit.paginate("GET /repos/{owner}/{repo}/releases/{release_id}/assets", {
		owner,
		repo,
		release_id: Number(release.id),
		per_page: 100
	});
	for (let [name, file] of assets) {
		let data = await readFile(file), existing = existingAssets.find((asset) => asset.name === name);
		existing && (info(`Replacing release asset ${name}...`), await octokit.request("DELETE /repos/{owner}/{repo}/releases/assets/{asset_id}", {
			owner,
			repo,
			asset_id: existing.id
		})), info(`Uploading ${file} as release asset ${name}...`), await octokit.request({
			method: "POST",
			url: release.uploadUrl,
			name,
			data,
			headers: {
				"content-type": "application/octet-stream",
				"content-length": data.byteLength
			}
		});
	}
}, setActionOutput = ({ release, releasePayload, labels }) => {
	info("Set action outputs...");
	let outputName = release?.name ?? releasePayload.name, outputTagName = release?.tagName ?? releasePayload.tag;
	writeActionOutputs(actionOutputNames, {
		id: release?.id && Number.isInteger(release.id) ? release.id.toString() : void 0,
		html_url: release?.url || void 0,
		upload_url: release?.uploadUrl || void 0,
		tag_name: outputTagName || void 0,
		name: outputName || void 0,
		resolved_version: releasePayload.resolvedVersion || void 0,
		major_version: releasePayload.majorVersion || void 0,
		minor_version: releasePayload.minorVersion || void 0,
		patch_version: releasePayload.patchVersion || void 0,
		body: releasePayload.body,
		labels: JSON.stringify(labels)
	}), info("Outputs set!");
}, toReleaseInput = (input) => ({
	...input.from === void 0 ? {} : { from: input.from },
	...input.name === void 0 ? {} : { name: input.name },
	...input.tag === void 0 ? {} : { tag: input.tag },
	...input.version === void 0 ? {} : { version: input.version },
	publish: input.publish,
	...input["dry-run"] === void 0 ? {} : { dryRun: input["dry-run"] }
});
// packages/gh-actions/src/drafter/run.ts
await async function() {
	try {
		info("Parsing inputs and configuration...");
		let input = parseActionInputs(actionInputNames, actionInputSchema), config = mergeInputAndConfig({
			config: await getConfig(input["config-name"], input.token),
			input,
			defaultCommitish: context.ref || context.payload.ref,
			logger: actionLogger
		}), adapter = getGitHubAdapter(input.token), repository = getRepository(), releaseInput = toReleaseInput(input), assets = await resolveReleaseAssets(parseFilePatterns(input.files)), publishAfterUpload = assets.size > 0 && releaseInput.publish && !releaseInput.dryRun, result = await draftRelease({
			adapter,
			config,
			input: publishAfterUpload ? {
				...releaseInput,
				publish: !1
			} : releaseInput,
			logger: actionLogger,
			repository
		});
		assets.size > 0 && !result.release && info(`[dry-run] Would upload release assets: ${[...assets.values()].join(", ")}`), assets.size > 0 && result.release && (await uploadReleaseAssets({
			assets,
			octokit: adapter.octokit,
			release: result.release,
			repository
		}), publishAfterUpload && (info("Publishing release..."), result.release = await adapter.updateRelease({
			repository,
			release: result.release,
			payload: {
				...result.releasePayload,
				draft: !1
			}
		}))), setActionOutput(result);
	} catch (error) {
		setFailed(formatErrorMessage(error));
	}
}();
export {};
