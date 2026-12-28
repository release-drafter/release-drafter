import { A as union1k1fv9g0ordwelTransform, At as addErrors, B as parseRateLimitDelayMs, Bt as runtimeConfig, C as sharedActionInputDefinition, Ct as siteOf, F as computeRetryDelayMs, Ft as failsVal, Gt as transformedInApply, H as getNextLinkUrl, Ht as setPrototypeOf, I as createAbortError, It as keepOwn, J as stripBranchRefPrefix, Kt as transformsValid, L as isAbortError, M as union70lvwf156dqqyApply, Mt as computeDefaultValueMorph, N as union70lvwf156dqqyNode, Nt as copyOf, O as union1k1fv9g0ordwelAllows, P as union70lvwf156dqqyTransform, Q as domainahiy0c0rn7cmrAllows, Qt as formatErrorMessage, R as normalizeDelayMs, Rt as missingTextOf, St as freeze, Tt as unfrozenMeta, U as noopLogger, V as waitWithAbort, Vt as setOwnValue, Wt as throwOnDefault, X as trimTrailingSlashes, Y as stripTagRefPrefix, Z as create1qlp00v14uo0jp, _ as defineActionInputNames, a as getGitHubAdapterOptions, b as actionBooleanSchema, c as getGitHubOctokit, ct as lowercaseString, d as createGitHubOctokit, dt as checkFacts, en as info, f as deriveEndpoints, g as context, h as getErrorStatus, ht as describeShape, i as actionLogger, j as union70lvwf156dqqyAllows, jt as addMorphErrs, k as union1k1fv9g0ordwelApply, kt as Traversal, l as getRepository, lt as applyNodeErrors, m as getErrorHeaders, mt as contextualValidatorPrototype, o as getGitHubClientCacheKey, p as fetchGitHubRepositoryConfig, pt as checkInput, tn as setFailed, u as createGitHubGraphql, ut as checkDigest, v as parseActionInputs, vt as failsIn, w as intersectionva77sf1b4nkweAllows, wt as type, x as actionLatestSchema, xt as failsWith, y as writeActionOutputs, z as normalizeRetries, zt as pipeApplied } from "../../chunks/config.js";
import { A as changeUrl, B as isTimestampInWindow, D as changeForCategory, E as changeDate, F as pullRequestKey$1, I as pullRequestsForChange, L as splitCommitMessage, M as commitAuthors, N as comparePullRequestsByMergeOrder, O as changeReference, P as issueKey, R as compareOptionalTimestamps, S as isIncludedByPreCategories, T as semverIncrementPriority, V as parseTimestampMs, _ as evaluateChanges, a as COERCE, b as getVersionResolverCategories, c as PRERELEASE_LOOSE, d as formatFullVersion, f as parse, g as evaluateCategories, h as commonConfigDefinition, i as satisfies, j as commitAuthorKey, k as changeTitle, l as compareIdentifiers, m as tryParse$1, n as mergeInputAndConfig, o as COERCE_FULL, p as safeRegex, r as normalizeRange, s as PRERELEASE, t as getReleaseDrafterConfig, u as formatComparableVersion, v as filterChangesByPreCategories, w as needsPullRequestChangedFiles, x as highestSemverIncrement, y as getChangelogCategories, z as isEmptyTimestampWindow } from "../../chunks/get-release-drafter-config.js";
import { glob, open, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { a as FindRecentMergedPullRequestsDocument, c as PollCommitAssociationsDocument, i as FindPullRequestStackDocument, l as ResolveCommitishDocument, n as FindClosedIssuesDocument, o as HydrateComparisonCommitsByIdsDocument, r as FindPullRequestLinkedIssuesDocument, s as HydrateComparisonCommitsDocument, t as findGitHubPullRequestChangedFiles, u as ResolvePullRequestCommitishDocument } from "../../chunks/pull-request-files.js";
import { setTimeout } from "node:timers/promises";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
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
	let { changes, config, evaluations } = params, changelogCategories = getChangelogCategories(config.categories), categorizedByCategory = new Map(changelogCategories.map((category) => [category, {
		...category,
		changes: []
	}])), uncategorizedChanges = [];
	for (let change of changes) {
		let evaluation = evaluations?.get(change) ?? evaluateCategories(changeForCategory(change), config.categories);
		if (evaluation.included) {
			if (evaluation.changelogCategories.length === 0) uncategorizedChanges.push(change);
			else for (let matchedCategory of evaluation.changelogCategories) categorizedByCategory.get(matchedCategory)?.changes.push(change);
		}
	}
	return [uncategorizedChanges, [...categorizedByCategory.values()]];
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
	return CharCode[CharCode.Backslash = 92] = "Backslash", CharCode[CharCode.Ampersand = 38] = "Ampersand", CharCode[CharCode.DollarSign = 36] = "DollarSign", CharCode[CharCode.Digit0 = 48] = "Digit0", CharCode[CharCode.Digit1 = 49] = "Digit1", CharCode[CharCode.Digit9 = 57] = "Digit9", CharCode[CharCode.E = 69] = "E", CharCode[CharCode.L = 76] = "L", CharCode[CharCode.U = 85] = "U", CharCode[CharCode.l = 108] = "l", CharCode[CharCode.n = 110] = "n", CharCode[CharCode.t = 116] = "t", CharCode[CharCode.u = 117] = "u", CharCode;
}({}), StaticValueReplacePattern = class {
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
	_state;
	constructor(pieces) {
		this._state = !pieces || pieces.length === 0 ? new StaticValueReplacePattern("") : pieces.length === 1 && pieces[0].staticValue !== null ? new StaticValueReplacePattern(pieces[0].staticValue) : new DynamicPiecesReplacePattern(pieces);
	}
	buildReplaceString(matches) {
		if (this._state.kind === 0) return this._state.staticValue;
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
var searchCache = new WeakMap(), MAX_REPLACE_PATTERN_CACHE_SIZE = 256, replacePatternCache = new Map(), getReplacePattern = (replace) => {
	let cached = replacePatternCache.get(replace);
	if (cached) return cached;
	let parsed = parseReplaceString(replace);
	return replacePatternCache.size >= MAX_REPLACE_PATTERN_CACHE_SIZE && replacePatternCache.clear(), replacePatternCache.set(replace, parsed), parsed;
}, getSearch = (search) => {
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
		let replacePattern = getReplacePattern(replacer.replace), search = getSearch(replacer.search);
		search.lastIndex = 0;
		let matched = !1;
		input = input.replace(search, (...args) => {
			matched = !0;
			let matches = getReplaceMatches(args);
			return replacePattern.buildReplaceString(matches);
		}), !matched && replacer["not-found"] === "empty" && (input = "");
	}
	return input;
}, TEMPLATE_VARIABLE_PATTERN = /(\$[A-Z_]*[A-Z])/g, hasTemplateVariable = (template, variables) => (template.match(TEMPLATE_VARIABLE_PATTERN) ?? []).some((key) => Object.hasOwn(variables, key)), renderTemplate = (params) => {
	let { template, object, replacers } = params;
	return applyReplacers(template.replace(TEMPLATE_VARIABLE_PATTERN, (_, key) => {
		if (!Object.hasOwn(object, key)) return key;
		let value = object[key];
		return value == null ? key : `${value}`;
	}), replacers);
}, botSuffix = "[bot]", getIncludedChanges = (changes, categories, evaluations) => evaluations ? changes.filter((change) => evaluations.get(change)?.included ?? isIncludedByPreCategories(changeForCategory(change), categories)) : filterChangesByPreCategories(changes, categories), formatBotLogin = (login, isBot = !1) => isBot && !login.endsWith(botSuffix) ? `${login}${botSuffix}` : login, renderAuthorMention = (contributor, serverUrl) => {
	if ("name" in contributor) return contributor.name;
	let botUrl = contributor.login.endsWith(botSuffix) ? contributor.url ?? `${trimTrailingSlashes(serverUrl)}/apps/${contributor.login.slice(0, -5)}` : void 0;
	return botUrl ? `[@${contributor.login}](${botUrl})` : `@${contributor.login}`;
}, generateContributorsSentence = (params) => {
	let { commits, changes, config, evaluations, serverUrl } = params, includedChanges = getIncludedChanges(changes, config.categories, evaluations);
	return generateAuthorsSentence({
		commits,
		pullRequests: [...new Map(includedChanges.flatMap((change) => pullRequestsForChange(change).map((pullRequest) => [pullRequestKey$1(pullRequest), pullRequest]))).values()],
		directCommits: includedChanges.flatMap((change) => change.type === "commit" ? [change.commit] : []),
		issues: includedChanges.flatMap((change) => change.type === "issue" && change.pullRequests.length === 0 ? [change.issue] : []),
		serverUrl,
		excludeContributors: config["exclude-contributors"],
		noAuthorsTemplate: config["no-contributors-template"]
	});
}, collectAndSortAuthors = (params) => {
	let { commits, pullRequests, directCommits = [], issues = [] } = params, includedPullRequestKeys = params.commitsPreFiltered ? void 0 : new Set(pullRequests.map(pullRequestKey$1)), includedMergeCommitOids = params.commitsPreFiltered ? void 0 : new Set(pullRequests.flatMap((pullRequest) => pullRequest.mergeCommitOid ? [pullRequest.mergeCommitOid] : [])), contributors = new Map(), pullRequestAuthorLogins = new Set(), addAuthor = (author) => {
		if (!params.excludeBots || author?.type !== "Bot" && !author?.login?.endsWith(botSuffix)) {
			if (author?.login) {
				let isBot = author.type === "Bot", login = formatBotLogin(author.login, isBot);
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
	for (let commit of commits) if ((params.commitsPreFiltered || includedMergeCommitOids.has(commit.oid) || commit.associatedPullRequests?.some((pullRequest) => pullRequest && includedPullRequestKeys.has(pullRequestKey$1(pullRequest)))) && !(params.excludeMergeCommits && (commit.parentCount ?? 0) > 1)) for (let author of commit.authors ?? (commit.author ? [commit.author] : [])) addAuthor(author);
	for (let commit of directCommits) for (let author of commitAuthors(commit)) addAuthor(author);
	let addReleaseAuthor = (author, isPullRequestAuthor) => {
		if (!author) return;
		let isBot = author.type === "Bot", login = formatBotLogin(author.login, isBot);
		isPullRequestAuthor && pullRequestAuthorLogins.add(login), contributors.set(`login:${login}`, {
			login,
			url: author.url,
			isBot
		});
	};
	for (let pullRequest of pullRequests) addReleaseAuthor(pullRequest.author, !0);
	for (let issue of issues) addReleaseAuthor(issue.author, !1);
	return [...contributors.values()].filter((contributor) => !(params.excludeContributors ?? []).some((excluded) => "name" in contributor ? excluded === contributor.name : excluded === contributor.login || `${excluded}${botSuffix}` === contributor.login)).sort((a, b) => {
		let aIsPullRequestAuthor = "login" in a && pullRequestAuthorLogins.has(a.login);
		if (aIsPullRequestAuthor !== ("login" in b && pullRequestAuthorLogins.has(b.login))) return aIsPullRequestAuthor ? -1 : 1;
		let aIsBot = "login" in a && (a.isBot || a.login.endsWith(botSuffix));
		if (aIsBot !== ("login" in b && (b.isBot || b.login.endsWith(botSuffix)))) return aIsBot ? 1 : -1;
		let aName = "name" in a ? a.name : a.login, bName = "name" in b ? b.name : b.login;
		return aName.localeCompare(bName);
	});
}, formatAuthorsSentence = (params) => {
	let { contributors } = params;
	if (contributors.length === 0) return params.noAuthorsTemplate ?? "";
	if (params.authorTemplate !== void 0) {
		let authorTemplate = params.authorTemplate, authors = contributors.map((contributor) => {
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
	let mentions = contributors.map((contributor) => renderAuthorMention(contributor, params.serverUrl));
	return mentions.length > 1 ? `${mentions.slice(0, -1).join(", ")} and ${mentions.slice(-1).join("")}` : mentions[0];
}, generateAuthorsSentence = (params) => formatAuthorsSentence({
	contributors: collectAndSortAuthors(params),
	serverUrl: params.serverUrl,
	noAuthorsTemplate: params.noAuthorsTemplate,
	authorTemplate: params.authorTemplate,
	authorsSeparator: params.authorsSeparator,
	authorsFinalSeparator: params.authorsFinalSeparator
}), generateNewContributorsList = (params) => {
	let { changes, evaluations, newContributorLogins, newCommitContributors = [], config } = params, includedChanges = getIncludedChanges(changes, config.categories, evaluations), firstChangeByContributor = new Map(), newCommitContributorKeys = new Set(newCommitContributors.flatMap((author) => {
		let key = commitAuthorKey(author);
		return key ? [key] : [];
	})), attributedChanges = includedChanges.flatMap((change) => change.type === "issue" ? change.pullRequests.map((pullRequest) => ({
		type: "pull-request",
		pullRequest
	})) : [change]), compareAttributedChanges = (left, right) => {
		let dateOrder = compareOptionalTimestamps(changeDate(left), changeDate(right));
		return dateOrder === 0 ? left.type === right.type ? left.type === "pull-request" ? left.pullRequest.number - right.pullRequest.number : left.commit.oid.localeCompare(right.commit.oid) : left.type === "pull-request" ? -1 : 1 : dateOrder;
	};
	for (let change of attributedChanges) {
		let author = change.type === "pull-request" ? change.pullRequest.author : change.commit.author;
		if (!author) continue;
		let key = commitAuthorKey(author);
		if (!key || !(change.type === "pull-request" ? author.login && newContributorLogins.has(author.login) : newCommitContributorKeys.has(key))) continue;
		let identity = author.login ?? ("name" in author ? author.name : void 0);
		if (identity && config["exclude-contributors"].includes(identity)) continue;
		let previous = firstChangeByContributor.get(key);
		(!previous || compareAttributedChanges(change, previous.change) < 0) && firstChangeByContributor.set(key, {
			change,
			author
		});
	}
	let entries = [...firstChangeByContributor.values()].sort((a, b) => compareAttributedChanges(a.change, b.change));
	return entries.length === 0 ? config["no-new-contributor-template"] : entries.map(({ change, author }) => {
		let login = author.login, title = changeTitle(change), url = changeUrl(change) ?? "", reference = changeReference(change);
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
}, createEscapeRegex = (escapes, multiline) => escapes ? RegExp(`[${RegExp.escape(escapes)}]|\`.*?\``, multiline ? "gs" : "g") : void 0, escapeChangeText = (params) => params.text == null || !params.pattern ? params.text : params.text.replace(params.pattern, (match, offset, text) => {
	if (match.length > 1) return match;
	if (match === "@" || match === "#") return `${match}<!---->`;
	if (params.multiline && !params.escapes?.includes("\\")) {
		let start = offset;
		for (; start > 0 && text[start - 1] === "\\";) start--;
		if ((offset - start) % 2 == 1) return match;
	}
	return `\\${match}`;
}), formatReleaseAuthor = (author) => {
	if (!author) return "ghost";
	if (author.type === "Bot") {
		let login = formatBotLogin(author.login, !0);
		return author.url ? `[${login}](${author.url})` : login;
	}
	return author.login;
}, createBaseChangeFields = (params) => ({
	$CHANGE_TYPE: params.type,
	$CHANGE_CATEGORY: params.categoryTitle ?? "",
	$CHANGE_TITLE: params.title,
	$CHANGE_BODY: params.body,
	$CHANGE_URL: params.url ?? "",
	$CHANGE_REFERENCE: params.reference,
	$CHANGE_AUTHOR: params.author,
	$CHANGE_AUTHOR_URL: params.authorUrl,
	$CHANGE_AUTHORS: params.authors,
	$CHANGE_DATE: params.date ?? ""
}), commitAuthorName = (author) => author ? author.login ?? author.name ?? "ghost" : "ghost", pushToMap = (map, key, value) => {
	let existing = map.get(key);
	existing ? existing.push(value) : map.set(key, [value]);
}, formatPullRequestNumbers = (pullRequests) => pullRequests.map(({ number }) => `#${number}`).join(", "), indexCommitsForPullRequests = (commits) => {
	let byOid = new Map(), byPullRequest = new Map();
	for (let [index, commit] of commits.entries()) {
		pushToMap(byOid, commit.oid, index);
		for (let pr of commit.associatedPullRequests ?? []) pr && pushToMap(byPullRequest, pullRequestKey$1(pr), index);
	}
	return (pullRequests) => {
		let matchedIndices = new Set();
		for (let pullRequest of pullRequests) {
			if (pullRequest.mergeCommitOid) for (let index of byOid.get(pullRequest.mergeCommitOid) ?? []) matchedIndices.add(index);
			for (let index of byPullRequest.get(pullRequestKey$1(pullRequest)) ?? []) matchedIndices.add(index);
		}
		if (matchedIndices.size <= 1) {
			for (let index of matchedIndices) return [commits[index]];
			return [];
		}
		return [...matchedIndices].sort((a, b) => a - b).map((index) => commits[index]);
	};
}, changeToString = (params) => {
	let { config } = params, prTemplate = config["pr-template"] ?? config["change-template"], commitTemplate = config["commit-template"] ?? config["change-template"], issueTemplate = config["issue-template"] ?? config["change-template"], prNeedsAuthors = prTemplate.includes("$CHANGE_AUTHORS"), commitNeedsAuthors = commitTemplate.includes("$CHANGE_AUTHORS"), issueNeedsAuthors = issueTemplate.includes("$CHANGE_AUTHORS"), authorTemplate = config["change-author-template"], noAuthorsTemplate = prNeedsAuthors || commitNeedsAuthors || issueNeedsAuthors ? renderTemplate({
		template: authorTemplate,
		object: {
			$AUTHOR: "ghost",
			$AUTHOR_MENTION: "@ghost",
			$AUTHOR_URL: ""
		}
	}) : "", titleEscapes = config["change-title-escapes"], bodyEscapes = config["change-body-escapes"], titleEscapePattern = createEscapeRegex(titleEscapes, !1), bodyEscapePattern = createEscapeRegex(bodyEscapes, !0), hasSectionRule = config.replacers.some((rule) => rule.target === "change-body" && rule.section !== void 0), getPullRequestCommits = (prNeedsAuthors || issueNeedsAuthors) && params.commits.length > 0 ? indexCommitsForPullRequests(params.commits) : void 0, renderText = (text, target) => escapeChangeText({
		text: applyReplacers(text, config.replacers, target),
		escapes: target === "change-title" ? titleEscapes : bodyEscapes,
		pattern: target === "change-title" ? titleEscapePattern : bodyEscapePattern,
		multiline: target === "change-body"
	}), renderOptionalBody = (rawBody) => rawBody == null && !hasSectionRule ? "" : renderText(rawBody ?? "", "change-body"), sharedAuthorsOptions = {
		serverUrl: params.serverUrl,
		excludeBots: config["change-authors-exclude-bots"],
		noAuthorsTemplate,
		authorTemplate,
		authorsSeparator: config["change-authors-separator"],
		authorsFinalSeparator: config["change-authors-final-separator"]
	};
	return params.changes.map((change) => {
		if (change.type === "pull-request") {
			let { pullRequest } = change, groupPullRequests = change.group?.pullRequests ?? [pullRequest], authors = prNeedsAuthors ? generateAuthorsSentence({
				...sharedAuthorsOptions,
				commits: getPullRequestCommits?.(groupPullRequests) ?? [],
				commitsPreFiltered: !0,
				pullRequests: groupPullRequests,
				excludeMergeCommits: config["change-authors-exclude-merge-commits"]
			}) : "", author = formatReleaseAuthor(pullRequest.author), authorUrl = pullRequest.author?.url ?? "", title = renderText(change.group?.title ?? pullRequest.title, "change-title"), body = renderOptionalBody(pullRequest.body);
			return renderTemplate({
				template: prTemplate,
				object: {
					...createBaseChangeFields({
						type: "pull-request",
						categoryTitle: params.categoryTitle,
						title,
						body,
						url: pullRequest.url,
						reference: `#${pullRequest.number}`,
						author,
						authorUrl,
						authors,
						date: pullRequest.mergedAt
					}),
					$PR_NUMBER: pullRequest.number,
					$PR_NUMBERS: formatPullRequestNumbers(groupPullRequests),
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
		if (change.type === "issue") {
			let { issue, pullRequests } = change, primaryPullRequest = pullRequests.at(-1), hasClosingPullRequests = pullRequests.length > 0, authors = issueNeedsAuthors ? generateAuthorsSentence({
				...sharedAuthorsOptions,
				commits: hasClosingPullRequests ? getPullRequestCommits?.(pullRequests) ?? [] : [],
				commitsPreFiltered: !0,
				pullRequests,
				issues: hasClosingPullRequests ? [] : [issue],
				excludeMergeCommits: config["change-authors-exclude-merge-commits"]
			}) : "", primaryAuthor = hasClosingPullRequests ? primaryPullRequest?.author : issue.author, changeAuthor = formatReleaseAuthor(primaryAuthor), changeAuthorUrl = primaryAuthor?.url ?? "", issueAuthor = formatReleaseAuthor(issue.author), issueAuthorUrl = issue.author?.url ?? "", title = renderText(issue.title, "change-title"), body = renderOptionalBody(issue.body), reference = changeReference(change), date = changeDate(change) ?? "";
			return renderTemplate({
				template: issueTemplate,
				object: {
					...createBaseChangeFields({
						type: "issue",
						categoryTitle: params.categoryTitle,
						title,
						body,
						url: issue.url,
						reference,
						author: changeAuthor,
						authorUrl: changeAuthorUrl,
						authors,
						date
					}),
					$ISSUE_NUMBER: issue.number,
					$ISSUE_TITLE: title,
					$ISSUE_BODY: body,
					$ISSUE_URL: issue.url ?? "",
					$ISSUE_REPOSITORY: issue.repository ?? "",
					$ISSUE_AUTHOR: issueAuthor,
					$ISSUE_AUTHOR_URL: issueAuthorUrl,
					$ISSUE_CREATED_DATE: issue.createdAt ?? "",
					$ISSUE_CLOSED_DATE: issue.closedAt ?? "",
					$PR_NUMBERS: formatPullRequestNumbers(pullRequests)
				}
			});
		}
		let { commit } = change, authors = commitNeedsAuthors ? generateAuthorsSentence({
			...sharedAuthorsOptions,
			commits: [],
			commitsPreFiltered: !0,
			pullRequests: [],
			directCommits: [commit]
		}) : "", message = splitCommitMessage(commit.message), author = commitAuthorName(commit.author), authorUrl = commit.author?.url ?? "", title = renderText(message.title || commit.oid, "change-title"), body = renderText(message.body, "change-body"), reference = changeReference(change);
		return renderTemplate({
			template: commitTemplate,
			object: {
				...createBaseChangeFields({
					type: "commit",
					categoryTitle: params.categoryTitle,
					title,
					body,
					url: commit.url,
					reference,
					author,
					authorUrl,
					authors,
					date: commit.committedAt
				}),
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
	}).join("\n");
}, groupChanges = (params) => {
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
			keys.push(key), members.set(key, [{ pullRequest }]);
			continue;
		}
		let key = `rule ${match.index} ${JSON.stringify(match.values)}`, existing = members.get(key);
		existing ? existing.push({
			pullRequest,
			groups: match.groups
		}) : (keys.push(key), members.set(key, [{
			pullRequest,
			groups: match.groups
		}]), ruleOf.set(key, match.rule));
	}
	let positions = new Map(pullRequests.map((pullRequest, index) => [pullRequest, index]));
	return keys.map((key) => {
		let grouped = [...members.get(key) ?? []].sort((a, b) => comparePullRequestsByMergeOrder(a.pullRequest, b.pullRequest)), representative = grouped[grouped.length - 1].pullRequest, rule = ruleOf.get(key), groupedPullRequests = grouped.map(({ pullRequest }) => pullRequest);
		return {
			pullRequests: groupedPullRequests,
			representative,
			title: grouped.length > 1 && rule ? groupTitle({
				pullRequests: groupedPullRequests,
				oldestGroups: grouped[0].groups ?? {},
				newestGroups: grouped[grouped.length - 1].groups ?? {},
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
			groups,
			index,
			rule
		};
	}
}, groupTitle = (params) => {
	let { pullRequests, oldestGroups, newestGroups, rule, logger } = params, object = {};
	for (let name of rule.groupNames) object[`$${name.toUpperCase()}`] = newestGroups[name] ?? "";
	for (let name of rule.captureNames) object[`$FIRST_${name.toUpperCase()}`] = oldestGroups[name] ?? "", object[`$LAST_${name.toUpperCase()}`] = newestGroups[name] ?? "";
	let title = renderTemplate({
		template: rule["title-template"],
		object
	});
	return logger?.debug(`Grouped ${pullRequests.map(({ number }) => `#${number}`).join(", ")} into '${title}'`), title;
}, generateChangeLog = (params) => {
	let { commits = [], evaluations, logger = noopLogger, changes, serverUrl, config } = params, [uncategorizedChanges, categorizedChanges] = categorizeChanges({
		changes,
		config,
		evaluations
	});
	if (uncategorizedChanges.length + categorizedChanges.reduce((sum, category) => sum + category.changes.length, 0) === 0) return config["no-changes-template"];
	let changeLog = [], toGroupedChanges = (changes) => {
		let groups = groupChanges({
			pullRequests: changes.flatMap((change) => change.type === "pull-request" ? [change.pullRequest] : []),
			rules: config["group-changes"],
			logger
		}), byRepresentative = new Map(groups.map((group) => [group.representative, group]));
		return changes.flatMap((change) => {
			if (change.type !== "pull-request") return [change];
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
}, stripTagPrefix = (value, tagPrefix) => tagPrefix && value.startsWith(tagPrefix) ? value.slice(tagPrefix.length) : value, VersionDescriptor = class VersionDescriptor {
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
}, VERSION_TEMPLATE_VARIABLE_KEYS = {
	$NEXT_MAJOR_VERSION: !0,
	$NEXT_MAJOR_VERSION_MAJOR: !0,
	$NEXT_MAJOR_VERSION_MINOR: !0,
	$NEXT_MAJOR_VERSION_PATCH: !0,
	$NEXT_MINOR_VERSION: !0,
	$NEXT_MINOR_VERSION_MAJOR: !0,
	$NEXT_MINOR_VERSION_MINOR: !0,
	$NEXT_MINOR_VERSION_PATCH: !0,
	$NEXT_PATCH_VERSION: !0,
	$NEXT_PATCH_VERSION_MAJOR: !0,
	$NEXT_PATCH_VERSION_MINOR: !0,
	$NEXT_PATCH_VERSION_PATCH: !0,
	$NEXT_PRERELEASE_VERSION: !0,
	$NEXT_PRERELEASE_VERSION_PRERELEASE: !0,
	$RESOLVED_VERSION: !0,
	$RESOLVED_VERSION_MAJOR: !0,
	$RESOLVED_VERSION_MINOR: !0,
	$RESOLVED_VERSION_PATCH: !0,
	$RESOLVED_VERSION_PRERELEASE: !0
}, getVersionInfo = (params) => {
	let { lastRelease, config, input, logger, versionKeyIncrement: _versionKeyIncrement } = params, tagVersionInput = input.tag && !hasTemplateVariable(input.tag, VERSION_TEMPLATE_VARIABLE_KEYS) ? input.tag : void 0, versionInput = input.version || tagVersionInput;
	!input.version && input.tag && !tagVersionInput && logger.debug(`Ignoring tag input "${input.tag}" for version resolution because it contains version template variables.`), logger.info("Resolving version info based on:"), logger.info(`   - last release: ${lastRelease?.tagName || "none"}`), logger.info(`   - version input: ${versionInput || "none"}`), logger.info(`   - version key increment: ${_versionKeyIncrement}`);
	let localIncrement = _versionKeyIncrement;
	logger.info("Coerce and parse versions from last release...");
	let versionFromLastRelease = new VersionDescriptor(lastRelease, {
		logger,
		tagPrefix: config["tag-prefix"],
		preReleaseIdentifier: config["prerelease-identifier"]
	});
	logger.info(`Parsed version from last release: ${normalize(versionFromLastRelease.version ?? "") || "none"}.`), logger.info("Coerce and parse versions from input...");
	let versionFromInput = new VersionDescriptor(versionInput, {
		logger,
		tagPrefix: config["tag-prefix"],
		preReleaseIdentifier: config["prerelease-identifier"]
	}), referenceVersion;
	if (logger.info(`Parsed version from input: ${normalize(versionFromInput.version ?? "") || "none"}.`), versionFromInput.version) localIncrement = "no_increment", referenceVersion = versionFromInput;
	else if (versionFromLastRelease.version) {
		referenceVersion = versionFromLastRelease;
		let incrementsToPrerelease = localIncrement.startsWith("pre"), lastReleaseIsPrerelease = referenceVersion.prerelease?.length;
		incrementsToPrerelease && lastReleaseIsPrerelease && localIncrement !== "prerelease" && (logger.info(`versionKeyIncrement is set to "${localIncrement}", but the last release is already a prerelease (${normalize(referenceVersion.version ?? "") || "none"}). The version will be incremented as a prerelease instead.`), localIncrement = "prerelease");
	} else referenceVersion = new VersionDescriptor("0.0.0", {
		logger,
		preReleaseIdentifier: config["prerelease-identifier"],
		tagPrefix: config["tag-prefix"]
	});
	let versionTemplate = config["version-template"], nextMajor = referenceVersion.incremented("major"), nextMinor = referenceVersion.incremented("minor"), nextPatch = referenceVersion.incremented("patch"), nextPrerelease = referenceVersion.incremented("prerelease"), resolved = referenceVersion.incremented(localIncrement);
	return {
		$NEXT_MAJOR_VERSION: nextMajor.rendered(versionTemplate),
		$NEXT_MAJOR_VERSION_MAJOR: nextMajor.major,
		$NEXT_MAJOR_VERSION_MINOR: nextMajor.minor,
		$NEXT_MAJOR_VERSION_PATCH: nextMajor.patch,
		$NEXT_MINOR_VERSION: nextMinor.rendered(versionTemplate),
		$NEXT_MINOR_VERSION_MAJOR: nextMinor.major,
		$NEXT_MINOR_VERSION_MINOR: nextMinor.minor,
		$NEXT_MINOR_VERSION_PATCH: nextMinor.patch,
		$NEXT_PATCH_VERSION: nextPatch.rendered(versionTemplate),
		$NEXT_PATCH_VERSION_MAJOR: nextPatch.major,
		$NEXT_PATCH_VERSION_MINOR: nextPatch.minor,
		$NEXT_PATCH_VERSION_PATCH: nextPatch.patch,
		$NEXT_PRERELEASE_VERSION: nextPrerelease.rendered(versionTemplate),
		$NEXT_PRERELEASE_VERSION_PRERELEASE: nextPrerelease.prerelease,
		$RESOLVED_VERSION: resolved.rendered(versionTemplate),
		$RESOLVED_VERSION_MAJOR: resolved.major,
		$RESOLVED_VERSION_MINOR: resolved.minor,
		$RESOLVED_VERSION_PATCH: resolved.patch,
		$RESOLVED_VERSION_PRERELEASE: resolved.prerelease
	};
}, lastReleaseNotFoundTemplate = "> [!WARNING]\n> Release Drafter could not find a previous **published release** for `$OWNER/$REPOSITORY`. This draft was created **without a comparison baseline**.\n\n> [!IMPORTANT]\n> Treat this draft as a manual starting point.\n> Review the proposed version, tag, and notes before publishing.\n\nIf you did not expect this to happen, [open an issue](https://github.com/release-drafter/release-drafter/issues/new?template=previous-published-release-not-found.yml).\n", MANUAL_CONTENT_START_MARKER = "<!-- release-drafter:start -->", MANUAL_CONTENT_END_MARKER = "<!-- release-drafter:end -->", findMarkerIndices = (text, marker) => {
	let indices = [], fromIndex = 0;
	for (; fromIndex <= text.length;) {
		let index = text.indexOf(marker, fromIndex);
		if (index === -1) break;
		indices.push(index), fromIndex = index + marker.length;
	}
	return indices;
}, stripManualContentMarkers = (text) => {
	let sanitized = text;
	for (; sanitized.includes("<!-- release-drafter:start -->") || sanitized.includes("<!-- release-drafter:end -->");) sanitized = sanitized.replaceAll(MANUAL_CONTENT_START_MARKER, "").replaceAll(MANUAL_CONTENT_END_MARKER, "");
	return sanitized;
}, wrapGeneratedBody = (body) => body.length === 0 ? `${MANUAL_CONTENT_START_MARKER}
${MANUAL_CONTENT_END_MARKER}` : `${MANUAL_CONTENT_START_MARKER}
${body}${body.endsWith("\n") ? "" : "\n"}${MANUAL_CONTENT_END_MARKER}`, mergeManualContent = (params) => {
	let { generatedBody, existingBody, logger } = params, sanitizedGeneratedBody = stripManualContentMarkers(generatedBody);
	sanitizedGeneratedBody !== generatedBody && logger.warning("Removed preserve-manual-content marker from generated release body to prevent marker injection.");
	let wrapped = wrapGeneratedBody(sanitizedGeneratedBody);
	if (existingBody == null || existingBody.trim().length === 0) return wrapped;
	let startIndices = findMarkerIndices(existingBody, MANUAL_CONTENT_START_MARKER), endIndices = findMarkerIndices(existingBody, MANUAL_CONTENT_END_MARKER);
	if (startIndices.length === 0 && endIndices.length === 0) return logger.info(`Existing release body does not contain preserve-manual-content markers (${MANUAL_CONTENT_START_MARKER} and ${MANUAL_CONTENT_END_MARKER}). Adding markers now so manual content outside them will be preserved on subsequent runs.`), wrapped;
	if (startIndices.length === 1 && endIndices.length === 1) {
		let startIndex = startIndices[0], endIndex = endIndices[0];
		return startIndex < endIndex ? `${existingBody.slice(0, startIndex)}${wrapped}${existingBody.slice(endIndex + 28)}` : (logger.warning(`Existing release body contains "${MANUAL_CONTENT_END_MARKER}" before "${MANUAL_CONTENT_START_MARKER}". Keeping the existing release body unchanged to avoid overwriting manual content.`), existingBody);
	}
	return startIndices.length === 1 && endIndices.length === 0 ? (logger.warning(`Existing release body contains "${MANUAL_CONTENT_START_MARKER}" without a matching "${MANUAL_CONTENT_END_MARKER}". Keeping the existing release body unchanged to avoid overwriting manual content.`), existingBody) : startIndices.length === 0 && endIndices.length === 1 ? (logger.warning(`Existing release body contains "${MANUAL_CONTENT_END_MARKER}" without a matching "${MANUAL_CONTENT_START_MARKER}". Keeping the existing release body unchanged to avoid overwriting manual content.`), existingBody) : (logger.warning(`Existing release body contains multiple preserve-manual-content markers (${startIndices.length} start, ${endIndices.length} end). Expected a single "${MANUAL_CONTENT_START_MARKER}" followed by "${MANUAL_CONTENT_END_MARKER}". Keeping the existing release body unchanged to avoid overwriting manual content.`), existingBody);
}, renderVersionedTemplate = (params) => {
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
}, resolveVersionKeyIncrement = (params) => {
	let { changes, config, evaluations, logger } = params, changelogIncrements = [], explicitResolverIncrements = [];
	for (let change of changes) {
		let evaluation = evaluations?.get(change) ?? evaluateCategories(changeForCategory(change), config.categories);
		if (evaluation.included) {
			for (let category of evaluation.changelogCategories) category["semver-increment"] in semverIncrementPriority && changelogIncrements.push(category["semver-increment"]);
			if (!evaluation.usedVersionFallback) for (let category of evaluation.versionResolverCategories) category["semver-increment"] in semverIncrementPriority && explicitResolverIncrements.push(category["semver-increment"]);
		}
	}
	let resolverFallback = getVersionResolverCategories(config.categories).find((category) => category.when.length === 0)?.["semver-increment"], resolverIncrement = highestSemverIncrement(explicitResolverIncrements.length > 0 ? explicitResolverIncrements : resolverFallback && resolverFallback in semverIncrementPriority ? [resolverFallback] : ["patch"]) ?? "patch", resolved = highestSemverIncrement([...changelogIncrements, resolverIncrement]) ?? "patch";
	logger.debug(`versionKey: ${resolved}`);
	let versionKeyIncrement = resolved;
	return config.prerelease && config["prerelease-identifier"] && (versionKeyIncrement = `pre${versionKeyIncrement}`), logger.info(`Resolved version increment: ${versionKeyIncrement}`), versionKeyIncrement;
}, mergeReleaseAuthor = (primary, fallback) => primary ? !fallback || primary.login.toLowerCase() !== fallback.login.toLowerCase() ? primary : {
	login: primary.login,
	...primary.url ? { url: primary.url } : fallback.url ? { url: fallback.url } : {},
	...primary.type ? { type: primary.type } : fallback.type ? { type: fallback.type } : {}
} : fallback, mergeIssueMetadata = (primary, fallback) => ({
	number: primary.number,
	title: primary.title || fallback.title,
	...primary.body == null ? fallback.body === void 0 ? primary.body === void 0 ? {} : { body: primary.body } : { body: fallback.body } : { body: primary.body },
	...primary.url ? { url: primary.url } : fallback.url ? { url: fallback.url } : {},
	...primary.createdAt == null ? fallback.createdAt === void 0 ? {} : { createdAt: fallback.createdAt } : { createdAt: primary.createdAt },
	...primary.closedAt == null ? fallback.closedAt === void 0 ? {} : { closedAt: fallback.closedAt } : { closedAt: primary.closedAt },
	repository: primary.repository ?? fallback.repository,
	author: mergeReleaseAuthor(primary.author, fallback.author),
	labels: primary.labels && primary.labels.length > 0 ? primary.labels : fallback.labels ?? primary.labels
}), hasLocalPrAssociation = (commit, mergeCommitOids) => mergeCommitOids.has(commit.oid) || !!commit.associatedPullRequests?.some(Boolean), hasExplicitForgePrAssociation = (commit) => commit.associationStatus === "associated", hasUnresolvedForgePrAssociation = (commit) => commit.associationStatus === "unresolved", associationRank = {
	unresolved: 0,
	unassociated: 1,
	associated: 2
}, selectChanges = (params) => {
	let defaultRepository = params.repository ? `${params.repository.owner}/${params.repository.name}` : void 0, pullRequests = new Map();
	for (let pullRequest of params.pullRequests) {
		let key = pullRequestKey$1(pullRequest);
		pullRequests.has(key) || pullRequests.set(key, pullRequest);
	}
	let changes = [], issueChanges = new Map();
	if (params.config["use-linked-issues"]) for (let pullRequest of pullRequests.values()) {
		let linkedIssues = pullRequest.linkedIssues ?? [];
		if (linkedIssues.length === 0) {
			changes.push({
				type: "pull-request",
				pullRequest
			});
			continue;
		}
		let prKey = pullRequestKey$1(pullRequest);
		for (let issue of linkedIssues) {
			let key = issueKey(issue, pullRequest.baseRepository ?? defaultRepository), existing = issueChanges.get(key);
			if (existing) {
				existing.issue = mergeIssueMetadata(existing.issue, issue), existing.pullRequests.some((existingPr) => pullRequestKey$1(existingPr) === prKey) || (existing.pullRequests.push(pullRequest), existing.pullRequests.sort(comparePullRequestsByMergeOrder));
				continue;
			}
			let change = {
				type: "issue",
				issue,
				pullRequests: [pullRequest]
			};
			issueChanges.set(key, change), changes.push(change);
		}
	}
	else for (let pullRequest of pullRequests.values()) changes.push({
		type: "pull-request",
		pullRequest
	});
	if (params.config["include-commits"]) {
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
		unresolvedCount > 0 && params.logger?.warning(unresolvedCount === 1 ? "Skipped 1 commit because the forge could not determine its pull request association. It was omitted to prevent a potential duplicate release entry." : `Skipped ${unresolvedCount} commits because the forge could not determine their pull request associations. They were omitted to prevent potential duplicate release entries.`);
	}
	if (params.config["include-issues"]) {
		let fallbackRepository = defaultRepository;
		if (!fallbackRepository) {
			let baseRepositories = new Set([...pullRequests.values()].map((pullRequest) => pullRequest.baseRepository?.toLowerCase()).filter((repository) => !!repository));
			baseRepositories.size === 1 && (fallbackRepository = [...baseRepositories][0]);
		}
		for (let issue of params.issues ?? []) {
			let key = issueKey(issue, fallbackRepository), existing = issueChanges.get(key);
			if (existing) {
				existing.issue = mergeIssueMetadata(existing.issue, issue);
				continue;
			}
			let change = {
				type: "issue",
				issue,
				pullRequests: []
			};
			issueChanges.set(key, change), changes.push(change);
		}
	}
	return changes;
}, sortChanges = (params) => {
	let { changes, logger, config: { "sort-by": sortBy, "sort-direction": sortDirection } } = params, sort = sortDirection === "ascending" ? sortAscending : sortDescending;
	return structuredClone(changes).map((change) => {
		let raw = sortBy === "title" ? changeTitle(change) : changeDate(change);
		return {
			change,
			key: sortBy === "date" ? parseDate(raw, logger) : raw
		};
	}).sort((a, b) => sort(a.key, b.key)).map(({ change }) => change);
}, parseDate = (value, logger) => {
	if (value == null) return value;
	let timestamp = parseTimestampMs(value);
	if (timestamp === void 0) logger.warning(`Failed to parse change date "${value}". Sorting it last.`);
	else return timestamp;
}, sortAscending = (a, b) => a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : a > b ? 1 : a < b ? -1 : 0, sortDescending = (a, b) => a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : sortAscending(a, b) * -1, buildReleasePayloadWithMetadata = async (params) => {
	let { adapter, commits, config, input, issues = [], lastRelease, logger, newContributorLogins = new Set(), newCommitContributors = [], pullRequests, repository } = params;
	logger.info("Building release payload and body...");
	let targetCommitishPromise = params.targetCommitish === void 0 ? adapter.resolveCommitish({
		repository,
		commitish: config.commitish
	}) : Promise.resolve(params.targetCommitish);
	targetCommitishPromise.catch(() => {});
	let changes = sortChanges({
		changes: selectChanges({
			commits,
			pullRequests,
			issues,
			repository,
			config,
			logger
		}),
		config,
		logger
	}), evaluations = evaluateChanges(changes, config.categories), body = (config.header || "") + config.template + (!lastRelease && !input.from ? `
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
			$CHANGES: body.includes("$CHANGES") ? generateChangeLog({
				commits,
				evaluations,
				logger,
				changes,
				serverUrl: repository.serverUrl,
				config
			}) : void 0,
			$CONTRIBUTORS: body.includes("$CONTRIBUTORS") ? generateContributorsSentence({
				commits,
				changes,
				evaluations,
				serverUrl: repository.serverUrl,
				config
			}) : void 0,
			$NEW_CONTRIBUTORS: body.includes("$NEW_CONTRIBUTORS") ? generateNewContributorsList({
				changes,
				evaluations,
				newContributorLogins,
				newCommitContributors,
				config
			}) : void 0,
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
			evaluations,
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
	if (body = renderTemplate({
		template: body,
		object: {
			...versionInfo,
			$RESOLVED_TAG: tag
		}
	}), config["preserve-manual-content"]) {
		let existingBody = params.existingBody === void 0 ? params.resolveExistingBody?.(tag) : params.existingBody;
		body = mergeManualContent({
			generatedBody: body,
			existingBody,
			logger
		});
	}
	let draft = !input.publish, configuredDiscussionCategoryName = config["discussion-category-name"]?.trim() || void 0, discussionCategoryName = draft ? void 0 : configuredDiscussionCategoryName;
	configuredDiscussionCategoryName && draft && !params.suppressDraftDiscussionCategoryNotice && logger.info(`Ignoring 'discussion-category-name' ("${configuredDiscussionCategoryName}") because this release is a draft; GitHub only creates a linked discussion when 'publish' is true.`);
	let releasePayload = {
		name: renderReleaseName({
			inputName: input.name,
			config,
			versionInfo,
			logger
		}),
		tag,
		body,
		targetCommitish: await targetCommitishPromise,
		prerelease: config.prerelease,
		makeLatest: config.latest,
		draft,
		...discussionCategoryName ? { discussionCategoryName } : {},
		resolvedVersion: versionInfo?.$RESOLVED_VERSION,
		majorVersion: versionInfo?.$RESOLVED_VERSION_MAJOR,
		minorVersion: versionInfo?.$RESOLVED_VERSION_MINOR,
		patchVersion: versionInfo?.$RESOLVED_VERSION_PATCH,
		prereleaseVersion: versionInfo?.$RESOLVED_VERSION_PRERELEASE
	};
	logger.info("Release payload built successfully"), logger.info(`  name:                        ${releasePayload.name}`), logger.info(`  tag:                         ${releasePayload.tag}`), logger.info(`  body:                        ${releasePayload.body.length} characters long`), logger.info(`  targetCommitish:             ${releasePayload.targetCommitish}`), logger.info(`  prerelease:                  ${releasePayload.prerelease}`), logger.info(`  make_latest:                 ${releasePayload.makeLatest}`), releasePayload.discussionCategoryName && logger.info(`  discussion_category_name:    ${releasePayload.discussionCategoryName}`), logger.info(`  draft:                       ${releasePayload.draft}${releasePayload.draft ? "" : " (will be published !)"}`), logger.info(`  RESOLVED_VERSION:            ${releasePayload.resolvedVersion}`), logger.info(`  RESOLVED_VERSION_MAJOR:      ${releasePayload.majorVersion}`), logger.info(`  RESOLVED_VERSION_MINOR:      ${releasePayload.minorVersion}`), logger.info(`  RESOLVED_VERSION_PATCH:      ${releasePayload.patchVersion}`), logger.info(`  RESOLVED_VERSION_PRERELEASE: ${releasePayload.prereleaseVersion}`);
	let matchedLabels = new Set(), includedPullRequestNumbers = new Set();
	for (let change of changes) {
		if (change.type === "commit") continue;
		let evaluation = evaluations.get(change);
		if (evaluation?.included) {
			for (let label of evaluation.matchedLabels) matchedLabels.add(label);
			for (let pullRequest of pullRequestsForChange(change)) includedPullRequestNumbers.add(pullRequest.number);
		}
	}
	return {
		releasePayload,
		labels: [...matchedLabels].sort(),
		pullRequests: [...includedPullRequestNumbers].sort((first, second) => first - second)
	};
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
}, DEFAULT_UPLOAD_RETRY_BASE_MS = 1e3, DEFAULT_UPLOAD_MAX_RETRY_DELAY_MS = 6e4, NON_RETRYABLE_UPLOAD_STATUSES = new Set([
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
		let retryInfo = isAbortError(error) ? void 0 : getRetryInfo(error);
		if (!(retryInfo !== void 0 && isRetryableUploadStatus(retryInfo.status, retryInfo.headers)) || attempt >= maxRetries) throw transformFinalError ? transformFinalError(error) : error;
		if (signal.aborted) return;
		let delayMs = computeRetryDelayMs({
			attempt,
			retryAfterMs: parseRateLimitDelayMs(retryInfo.headers, retryInfo.status),
			baseDelayMs: retryBaseDelayMs,
			maxDelayMs: maxRetryDelayMs
		});
		if (logger.warning(`${description} failed (status ${retryInfo.status}); retrying in ${delayMs}ms (attempt ${attempt + 1}/${maxRetries})...`), !await waitForRetry(delayMs, signal) || onRetry && (await onRetry(attempt), signal.aborted)) return;
	}
}, runConcurrentAssetUploads = async (params) => {
	let { items, concurrency = 5, signal, worker } = params;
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
	let { assets, isNewRelease = !1, concurrency = 5, signal, logger, sanitizeName = (name) => name, getMatchingKeys = (name) => new Set([name.toLowerCase()]), listAssets, deleteAssetIgnoring404, uploadAsset, getRetryInfo } = params, maxRetries = normalizeRetries(params.maxRetries, 3), retryBaseDelayMs = normalizeDelayMs(params.retryBaseDelayMs, DEFAULT_UPLOAD_RETRY_BASE_MS), entries = [...assets];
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
		let targetNames = getMatchingKeys(name), currentAssets = await listAssets({
			allowTotalChange: !0,
			signal: retrySignal
		});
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
}, getErrorCode = (error) => {
	if (typeof error != "object" || !error) return;
	let { code } = error;
	return typeof code == "string" ? code : void 0;
}, parseFilePatterns = (files) => (files === void 0 ? [] : typeof files == "string" ? [files] : files).flatMap((value) => value.split(/\r?\n/).map((pattern) => pattern.trim()).filter(Boolean)), resolveReleaseAssets = async (patterns, ifNoFilesFound = "warn", options) => {
	let logger = options?.logger ?? noopLogger, sanitizeName = options?.sanitizeName ?? sanitizeReleaseAssetName, cwd = options?.cwd, assets = new Map(), seenByNormalizedName = new Map();
	for (let pattern of patterns) {
		let matches = [], matchedDirectory = !1, globMatches = cwd ? glob(pattern, { cwd }) : glob(pattern);
		for await (let rawMatch of globMatches) {
			let match = cwd && !path.isAbsolute(rawMatch) ? path.resolve(cwd, rawMatch) : rawMatch;
			try {
				let entryStat = await stat(match);
				entryStat.isFile() ? matches.push(match) : entryStat.isDirectory() && (matchedDirectory = !0);
			} catch (error) {
				let code = getErrorCode(error);
				if (code === "ENOENT" || code === "ELOOP") {
					logger.warning(`Skipping "${match}": unable to stat target (${code}).`);
					continue;
				}
				throw error;
			}
		}
		if (matches.length === 0) {
			let message = matchedDirectory ? `Pattern "${pattern}" matched only directories, which cannot be uploaded as release assets. Use a file glob such as "${pattern.replace(/[/\\]+$/, "")}/**" or archive them first.` : `No files matched "${pattern}".`;
			if (ifNoFilesFound === "error") throw Error(message);
			ifNoFilesFound === "warn" && logger.warning(message);
		} else for (let file of matches.sort()) {
			let name = path.basename(file);
			registerUniqueAssetName(seenByNormalizedName, {
				name,
				file,
				sanitizeName,
				canonical: await realpath(file)
			}) && assets.set(name, file);
		}
	}
	return assets;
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
}, compareCodeUnitsDesc = (first, second) => first === second ? 0 : first > second ? -1 : 1, compareReleaseIdsDesc = (first, second) => {
	let firstIsNumber = typeof first == "number" && Number.isFinite(first), secondIsNumber = typeof second == "number" && Number.isFinite(second);
	return firstIsNumber && secondIsNumber ? Number(second) - Number(first) : firstIsNumber === secondIsNumber ? compareCodeUnitsDesc(String(first), String(second)) : secondIsNumber ? 1 : -1;
}, sortDraftReleases = (releases) => [...releases].sort((first, second) => {
	let firstCreatedAt = parseTimestampMs(first.createdAt), secondCreatedAt = parseTimestampMs(second.createdAt);
	if (firstCreatedAt !== void 0 != (secondCreatedAt !== void 0)) return secondCreatedAt === void 0 ? -1 : 1;
	if (firstCreatedAt !== void 0 && secondCreatedAt !== void 0 && firstCreatedAt !== secondCreatedAt) return secondCreatedAt - firstCreatedAt;
	let idOrder = compareReleaseIdsDesc(first.id, second.id);
	if (idOrder !== 0) return idOrder;
	let tagOrder = compareCodeUnitsDesc(first.tagName, second.tagName);
	return tagOrder === 0 ? compareCodeUnitsDesc(first.name ?? "", second.name ?? "") : tagOrder;
}), sortReleases = (params) => [...params.releases].sort((first, second) => {
	try {
		let semverOrder = compareVersions(stripTagPrefix(first.tagName, params.tagPrefix), stripTagPrefix(second.tagName, params.tagPrefix));
		if (semverOrder !== 0) return semverOrder;
	} catch {
		let firstCreatedAt = parseTimestampMs(first.createdAt), secondCreatedAt = parseTimestampMs(second.createdAt);
		if (firstCreatedAt !== void 0 && secondCreatedAt !== void 0 && firstCreatedAt !== secondCreatedAt) return firstCreatedAt - secondCreatedAt;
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
	}), draftReleases = releases.filter((release) => release.draft && (config.prerelease ? release.prerelease : !release.prerelease)), publishedReleases = releases.filter((release) => !release.draft && (config.prerelease || config["include-pre-releases"] || !release.prerelease)), draftRelease;
	if (draftReleases.length > 1) {
		let [selectedDraft, ...duplicateDrafts] = sortDraftReleases(draftReleases);
		draftRelease = selectedDraft;
		let duplicateIds = duplicateDrafts.map((release) => String(release.id)).join(", ");
		logger.warning(`Found ${draftReleases.length} matching draft releases. Selecting release id ${selectedDraft.id} and leaving the remaining draft release${duplicateDrafts.length === 1 ? "" : "s"} (${duplicateIds}) untouched. Delete duplicate drafts manually and configure workflow concurrency with cancel-in-progress: false to prevent concurrent runs from creating duplicate drafts.`);
	} else draftRelease = draftReleases[0];
	return {
		draftRelease,
		lastRelease: sortReleases({
			releases: publishedReleases,
			tagPrefix: config["tag-prefix"]
		}).at(-1)
	};
}, isPullRequestMergeRef = (commitish) => /^refs\/pull\/\d+\/merge$/.test(commitish), protectReleaseInput = (params) => {
	let { commitish, input, logger } = params;
	return isPullRequestMergeRef(commitish) ? (input.dryRun || logger.warning(`${commitish} points to an ephemeral pull request merge commit; forcing dry-run mode and disabling publish. Set dry-run: true explicitly to suppress this warning.`), {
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
}, RELEASE_LIST_LOOKUP_THRESHOLD = 1e3, isNonTagRef = (ref) => ref.startsWith("refs/heads/") || ref.startsWith("refs/pull/"), findPublishedReleaseByRef = (releases, ref) => {
	let normalizedTag = stripTagRefPrefix(ref);
	return releases.find((release) => !release.draft && release.tagName === normalizedTag);
}, releaseTimestamp = (release) => release?.publishedAt ?? release?.createdAt, resolvePublishedReleaseTimestamp = async (params) => {
	let existing = findPublishedReleaseByRef(params.releases, params.ref);
	if (existing) return releaseTimestamp(existing);
	if (params.releases.length < RELEASE_LIST_LOOKUP_THRESHOLD || !params.adapter.getReleaseByTag || isNonTagRef(params.ref)) return;
	let tag = stripTagRefPrefix(params.ref);
	if (!tag) return;
	let fetched = await params.adapter.getReleaseByTag({
		repository: params.repository,
		tag
	});
	return fetched && !fetched.draft ? releaseTimestamp(fetched) : void 0;
}, resolveEffectiveReleaseSettings = (params) => {
	let { adapter, config, hasAssets, logger } = params, input = protectReleaseInput({
		commitish: config.commitish,
		input: params.input,
		logger
	});
	if (!adapter.capabilities.draftReleases && !input.publish && (input.dryRun || logger.info("This forge does not support draft releases. Because publish is false, Release Drafter will calculate the release but will not write it."), input = {
		...input,
		dryRun: !0
	}), hasAssets && !input.dryRun && (adapter.capabilities.releaseAssets === !1 || !adapter.uploadReleaseAssets)) throw Error("This forge adapter does not support uploading release assets.");
	let includeIssues = !!config["include-issues"];
	if (includeIssues && adapter.capabilities.issues !== !0) throw Error("This forge adapter does not support including closed issues.");
	let publishAfterUpload = hasAssets && adapter.capabilities.draftReleases && input.publish && !input.dryRun;
	publishAfterUpload && logger.info("Drafting release before uploading assets and publishing...");
	let useLinkedIssues = !!(config["use-linked-issues"] && adapter.capabilities.linkedIssues);
	config["use-linked-issues"] && !adapter.capabilities.linkedIssues && logger.warning("This forge adapter does not support linked issues. Falling back to listing pull requests instead.");
	let configuredDiscussionCategoryName = config["discussion-category-name"]?.trim() || void 0, unsupportedDiscussionCategory = configuredDiscussionCategoryName !== void 0 && adapter.capabilities.releaseDiscussions === !1;
	unsupportedDiscussionCategory && logger.warning(`Ignoring 'discussion-category-name' ("${configuredDiscussionCategoryName}") because this forge adapter does not support release discussions.`);
	let effectiveConfig = useLinkedIssues === !!config["use-linked-issues"] && !unsupportedDiscussionCategory ? config : {
		...config,
		"use-linked-issues": useLinkedIssues,
		...unsupportedDiscussionCategory ? { "discussion-category-name": void 0 } : {}
	};
	return {
		input,
		draftInput: publishAfterUpload ? {
			...input,
			publish: !1
		} : input,
		effectiveConfig,
		includeIssues,
		useLinkedIssues,
		publishAfterUpload
	};
}, buildFindChangesRequest = (params) => {
	let { repository, baseRef, config, includeIssues, useLinkedIssues, window } = params, pullRequestTemplate = config["pr-template"] ?? config["change-template"], issueTemplate = config["issue-template"] ?? config["change-template"];
	return {
		repository,
		comparison: {
			baseRef,
			headRef: config.commitish
		},
		pullRequestFields: {
			body: hasTemplateVariable(pullRequestTemplate, {
				$CHANGE_BODY: !0,
				$PR_BODY: !0
			}),
			url: hasTemplateVariable(pullRequestTemplate, {
				$CHANGE_URL: !0,
				$PR_URL: !0
			}) || hasTemplateVariable(config["new-contributor-template"], { $CHANGE_URL: !0 }),
			baseRefName: hasTemplateVariable(pullRequestTemplate, { $PR_BASE_REF_NAME: !0 }),
			headRefName: hasTemplateVariable(pullRequestTemplate, { $PR_HEAD_REF_NAME: !0 })
		},
		pullRequestLimit: config["pull-request-limit"],
		historyLimit: config["history-limit"],
		includeChangedFiles: needsPullRequestChangedFiles(config.categories),
		includeNewContributors: [
			config.header,
			config.template,
			config.footer
		].some((template) => template ? hasTemplateVariable(template, { $NEW_CONTRIBUTORS: !0 }) : !1),
		includeCommits: config["include-commits"],
		includeLinkedIssues: useLinkedIssues,
		...includeIssues ? {
			includeIssues: !0,
			...window?.since === void 0 ? {} : { since: window.since },
			...window?.until === void 0 ? {} : { until: window.until }
		} : {},
		...useLinkedIssues || includeIssues ? { issueFields: {
			body: hasTemplateVariable(issueTemplate, {
				$CHANGE_BODY: !0,
				$ISSUE_BODY: !0
			}),
			...includeIssues ? { url: hasTemplateVariable(issueTemplate, {
				$CHANGE_URL: !0,
				$ISSUE_URL: !0
			}) } : {}
		} } : {}
	};
}, fetchReleaseContext = async (params) => {
	let { adapter, config, effectiveConfig, input, includeIssues, useLinkedIssues, logger, repository } = params, findChangesForBase = (baseRef, window) => adapter.findChanges(buildFindChangesRequest({
		repository,
		baseRef,
		config: effectiveConfig,
		includeIssues,
		useLinkedIssues,
		window
	}));
	if (input.from && !includeIssues) {
		let [releases, changeSet, targetCommitish] = await Promise.all([
			adapter.listReleases({ repository }),
			findChangesForBase(input.from),
			adapter.resolveCommitish({
				repository,
				commitish: config.commitish
			})
		]), { draftRelease, lastRelease } = selectPreviousReleases({
			config,
			logger,
			releases
		});
		return {
			releases,
			draftRelease,
			lastRelease,
			changeSet,
			targetCommitish
		};
	}
	let releases = await adapter.listReleases({ repository }), { draftRelease, lastRelease } = selectPreviousReleases({
		config,
		logger,
		releases
	}), comparisonBase = input.from || (lastRelease ? `refs/tags/${lastRelease.tagName}` : void 0);
	if (!comparisonBase) return logger.warning("A previous (published) release is required to find changes"), {
		releases,
		draftRelease,
		lastRelease,
		changeSet: {
			commits: [],
			issues: [],
			newContributorLogins: new Set(),
			newCommitContributors: [],
			pullRequests: []
		},
		targetCommitish: void 0
	};
	let resolveTimestamp = (ref) => resolvePublishedReleaseTimestamp({
		adapter,
		repository,
		releases,
		ref
	}), window = includeIssues ? await (async () => {
		let [since, until] = await Promise.all([input.from ? resolveTimestamp(input.from) : Promise.resolve(releaseTimestamp(lastRelease)), resolveTimestamp(config.commitish)]);
		return {
			since,
			until
		};
	})() : void 0, [changeSet, targetCommitish] = await Promise.all([findChangesForBase(comparisonBase, window), adapter.resolveCommitish({
		repository,
		commitish: config.commitish
	})]);
	return {
		releases,
		draftRelease,
		lastRelease,
		changeSet,
		targetCommitish
	};
}, logDiscoveredChanges = (params) => {
	let { changeSet, config, includeIssues, logger, repository } = params, { commits, issues = [], pullRequests } = changeSet;
	if (pullRequests.length > 0 && logger.info(`Found ${pullRequests.length} merged pull requests targeting ${repository.owner}/${repository.name}: ${pullRequests.map(({ number }) => `#${number}`).join(", ")}`), config["include-commits"]) {
		let directCommitCount = commits.filter((commit) => commit.associationStatus === "unassociated").length;
		directCommitCount > 0 && logger.info(`Found ${directCommitCount} commit${directCommitCount === 1 ? "" : "s"} without pull request associations.`);
	}
	includeIssues && issues.length > 0 && logger.info(`Found ${issues.length} closed issue${issues.length === 1 ? "" : "s"} in ${repository.owner}/${repository.name}: ${issues.map(({ number }) => `#${number}`).join(", ")}`);
}, uploadAndFinalizeRelease = async (params) => {
	let { adapter, assets, effectiveConfig, logger, plan, publishAfterUpload, releasePayload, repository } = params, { release } = params, finalPlan = plan, finalReleasePayload = releasePayload;
	if (!assets || assets.size === 0) return {
		finalPlan,
		finalReleasePayload,
		release
	};
	if (!release) return logger.info(`[dry-run] Would upload release assets: ${[...assets.values()].join(", ")}`), {
		finalPlan,
		finalReleasePayload,
		release
	};
	if (await adapter.uploadReleaseAssets({
		assets,
		release,
		repository,
		isNewRelease: plan.action === "create"
	}), publishAfterUpload) {
		logger.info("Publishing release...");
		let discussionCategoryName = effectiveConfig["discussion-category-name"]?.trim() || void 0;
		discussionCategoryName && logger.info(`  discussion_category_name:    ${discussionCategoryName}`), finalReleasePayload = {
			...releasePayload,
			draft: !1,
			...discussionCategoryName ? { discussionCategoryName } : {}
		}, finalPlan = {
			...plan,
			releasePayload: finalReleasePayload
		}, release = await adapter.updateRelease({
			repository,
			release,
			payload: finalReleasePayload
		});
	}
	return {
		finalPlan,
		finalReleasePayload,
		release
	};
}, draftRelease = async (params) => {
	let { adapter, assets, config, logger, repository } = params, hasAssets = !!(assets && assets.size > 0), { input, draftInput, effectiveConfig, includeIssues, useLinkedIssues, publishAfterUpload } = resolveEffectiveReleaseSettings({
		adapter,
		config,
		input: params.input,
		hasAssets,
		logger
	}), { releases, draftRelease, lastRelease, changeSet, targetCommitish } = await fetchReleaseContext({
		adapter,
		config,
		effectiveConfig,
		input,
		includeIssues,
		useLinkedIssues,
		logger,
		repository
	});
	logDiscoveredChanges({
		changeSet,
		config,
		includeIssues,
		logger,
		repository
	});
	let resolveTargetRelease = (tag) => adapter.capabilities.draftReleases ? draftRelease : releases.find((release) => !release.draft && release.tagName === tag), { commits, issues = [], newContributorLogins, newCommitContributors = [], pullRequests } = changeSet, { releasePayload, labels, pullRequests: includedPullRequests } = await buildReleasePayloadWithMetadata({
		adapter,
		commits,
		config: effectiveConfig,
		input: draftInput,
		issues,
		lastRelease,
		logger,
		newContributorLogins,
		newCommitContributors,
		pullRequests,
		repository,
		resolveExistingBody: (tag) => resolveTargetRelease(tag)?.body,
		targetCommitish,
		suppressDraftDiscussionCategoryNotice: publishAfterUpload
	}), plan = buildReleasePlan({
		draftRelease: resolveTargetRelease(releasePayload.tag),
		input: draftInput,
		releasePayload
	}), { finalPlan, finalReleasePayload, release } = await uploadAndFinalizeRelease({
		adapter,
		assets,
		effectiveConfig,
		logger,
		plan,
		publishAfterUpload,
		release: await executeReleasePlan({
			adapter,
			logger,
			plan,
			repository
		}),
		releasePayload,
		repository
	});
	return {
		plan: finalPlan,
		release,
		releasePayload: finalReleasePayload,
		labels,
		pullRequests: includedPullRequests
	};
}, mapConcurrent = async (inputs, concurrency, callback) => {
	if (!Number.isSafeInteger(concurrency) || concurrency <= 0) throw Error("Concurrency must be a positive safe integer");
	let outputs = [], next = 0, workers = Array.from({ length: Math.min(concurrency, inputs.length) }, async () => {
		for (; next < inputs.length;) {
			let index = next;
			next += 1, outputs[index] = await callback(inputs[index], index);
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
}, GRAPHQL_NODE_LIMIT_BUDGET = 45e4, chunkItems = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, index * size + size)), toPullRequestFieldVariables = (fields) => ({
	withPullRequestBody: fields.body,
	withPullRequestURL: fields.url,
	withBaseRefName: fields.baseRefName,
	withHeadRefName: fields.headRefName
}), getGraphqlErrorPayload = (error) => {
	if (typeof error != "object" || !error || !("errors" in error)) return;
	let { errors, data } = error;
	if (Array.isArray(errors) && errors.length !== 0) return {
		errors,
		data
	};
}, recoverPartialGraphqlData = (error, isRecoverableEntry) => {
	let payload = getGraphqlErrorPayload(error);
	if (payload) return payload.errors.every((entry) => typeof entry != "object" || !entry ? !1 : isRecoverableEntry(entry, payload.data)) ? { data: payload.data } : void 0;
}, buildBatchedPullRequestQuery = (params) => {
	let { operationName, repository, numbers, selection, extraParams = [], extraVariables = {} } = params;
	return {
		query: `query ${operationName}(${[
			"$owner: String!",
			"$name: String!",
			...extraParams,
			...numbers.map((_, index) => `$number${index}: Int!`)
		].join(", ")}) {
        repository(owner: $owner, name: $name) {
          ${numbers.map((_, index) => `pr${index}: pullRequest(number: $number${index}) { ${selection} }`).join("\n")}
        }
      }`,
		variables: {
			owner: repository.owner,
			name: repository.name,
			...extraVariables,
			...Object.fromEntries(numbers.map((number, index) => [`number${index}`, number]))
		}
	};
}, normalizeGraphAuthor = (author) => author && {
	login: author.login,
	url: author.url,
	type: author.__typename
}, normalizeGraphCommitAuthor = (author) => author && {
	name: author.name,
	login: author.user?.login,
	email: author.email,
	avatarUrl: author.avatarUrl,
	url: author.user?.url,
	type: author.user?.__typename
}, normalizeRelease = (release) => ({
	id: release.id,
	tagName: release.tag_name,
	name: release.name,
	...release.body === void 0 ? {} : { body: release.body },
	targetCommitish: release.target_commitish,
	createdAt: release.created_at,
	...release.published_at ? { publishedAt: release.published_at } : {},
	draft: release.draft,
	prerelease: release.prerelease,
	url: release.html_url,
	uploadUrl: release.upload_url
}), normalizeIssue = (issue, fallbackRepository) => {
	if (typeof issue.number != "number" || !Number.isSafeInteger(issue.number) || issue.number <= 0 || !issue.title) return;
	let repository = "repository" in issue ? issue.repository?.nameWithOwner ?? fallbackRepository ?? null : fallbackRepository ?? null;
	return {
		number: issue.number,
		title: issue.title,
		...issue.body === void 0 ? {} : { body: issue.body },
		...issue.url ? { url: issue.url } : {},
		...issue.createdAt === void 0 ? {} : { createdAt: issue.createdAt },
		...issue.closedAt === void 0 ? {} : { closedAt: issue.closedAt },
		repository,
		author: normalizeGraphAuthor(issue.author),
		labels: extractLabelNames(issue.labels?.nodes)
	};
}, normalizePullRequest = (pullRequest) => ({
	number: pullRequest.number,
	title: pullRequest.title,
	body: pullRequest.body,
	url: pullRequest.url,
	mergedAt: pullRequest.mergedAt,
	baseRefName: pullRequest.baseRefName,
	headRefName: pullRequest.headRefName,
	baseRepository: pullRequest.baseRepository?.nameWithOwner ?? null,
	isCrossRepository: pullRequest.isCrossRepository,
	author: normalizeGraphAuthor(pullRequest.author),
	labels: extractLabelNames(pullRequest.labels?.nodes),
	mergeCommitOid: pullRequest.mergeCommit?.oid
}), normalizeCommit = (commit) => ({
	id: commit.id,
	oid: commit.oid,
	url: commit.url,
	authoredAt: commit.authoredDate,
	committedAt: commit.committedDate,
	message: commit.message,
	...typeof commit.parents?.totalCount == "number" ? { parentCount: commit.parents.totalCount } : {},
	author: normalizeGraphCommitAuthor(commit.author),
	authors: commit.authors ? (commit.authors.nodes ?? []).map((author) => normalizeGraphCommitAuthor(author) ?? null) : commit.authors,
	associationStatus: (commit.associatedPullRequests?.totalCount ?? 0) > 0 || (commit.associatedPullRequests?.nodes?.length ?? 0) > 0 ? "associated" : "unresolved",
	associatedPullRequests: commit.associatedPullRequests ? (commit.associatedPullRequests.nodes ?? []).map((pullRequest) => pullRequest && {
		number: pullRequest.number,
		baseRepository: pullRequest.baseRepository?.nameWithOwner ?? null
	}) : commit.associatedPullRequests
}), CLOSED_ISSUES_PAGE_SIZE = Math.min(100, Math.max(1, Math.floor(GRAPHQL_NODE_LIMIT_BUDGET / 101))), CLOSED_ISSUES_MAX_PAGES = 20, findGitHubClosedIssues = async (params) => {
	let { graphql, logger, request, since } = params, repositoryName = `${request.repository.owner}/${request.repository.name}`;
	return collectClosedIssuesInWindow({
		since,
		until: request.until,
		baseRef: request.comparison.baseRef,
		logger,
		loadIssues: async (window) => {
			let collected = [], cursor = null;
			for (let page = 1; page <= CLOSED_ISSUES_MAX_PAGES; page += 1) {
				let connection = (await graphql(FindClosedIssuesDocument.toString(), {
					name: request.repository.name,
					owner: request.repository.owner,
					cursor,
					limit: CLOSED_ISSUES_PAGE_SIZE,
					since: window.since,
					withIssueBody: request.issueFields?.body ?? !0,
					withIssueURL: request.issueFields?.url ?? !0
				})).repository?.issues;
				if (!connection) throw Error("Query returned no closed issues connection");
				for (let node of connection.nodes ?? []) node && (node.stateReason == null || node.stateReason === "COMPLETED") && collected.push(node);
				if (!connection.pageInfo.hasNextPage) break;
				if (!connection.pageInfo.endCursor) throw Error("Query returned no end cursor for the next closed issues page");
				if (page === CLOSED_ISSUES_MAX_PAGES) {
					logger.warning(`Closed issues query reached the ${CLOSED_ISSUES_MAX_PAGES} page limit. Some older closed issues may be omitted.`);
					break;
				}
				cursor = connection.pageInfo.endCursor;
			}
			return collected;
		},
		getClosedAt: (issue) => issue.closedAt,
		normalize: (issue) => normalizeIssue(issue, repositoryName)
	});
}, STACK_PROBE_BATCH_SIZE = 100, UNSUPPORTED_STACK_FIELD_PATTERN = /(?:Field ['"]?(?:stack|entries|position)['"]? doesn't exist on type ['"]?(?:PullRequest|PullRequestStack|PullRequestStackEntry)['"]?|Cannot query field ['"]?(?:stack|entries|position)['"]? on type ['"]?(?:PullRequest|PullRequestStack|PullRequestStackEntry)['"]?)/i, SECONDARY_VALIDATION_CASCADE_PATTERN = /(?:Variable \$?\w+ is declared by \w+ but not used|Variable "\$?\w+" is never used|Fragment \w+ was defined, but not used|Fragment "\w+" is never used)/i, pullRequestKey = (pullRequest) => `${pullRequest.baseRepository?.nameWithOwner}#${pullRequest.number}`, isUnsupportedStackGraphqlErrorEntry = (entry) => {
	if (typeof entry != "object" || !entry) return !1;
	let { type, message, extensions } = entry;
	return !!(typeof message == "string" && UNSUPPORTED_STACK_FIELD_PATTERN.test(message) || (type === "FIELD_NOT_FOUND" || type === "UNDEFINED_FIELD") && typeof message == "string" && /\b(?:stack|PullRequestStack(?:Entry)?)\b/i.test(message) || extensions && (extensions.code === "undefinedField" || extensions.code === "FIELD_NOT_FOUND") && (extensions.typeName === "PullRequest" && extensions.fieldName === "stack" || extensions.typeName === "PullRequestStack" || extensions.typeName === "PullRequestStackEntry" || !extensions.typeName && (extensions.fieldName === "stack" || extensions.fieldName === "entries" || extensions.fieldName === "position")));
}, isSecondaryValidationCascadeErrorEntry = (entry) => {
	if (typeof entry != "object" || !entry) return !1;
	let { type, message, extensions } = entry;
	return extensions && (extensions.code === "variableNotUsed" || extensions.code === "useAndDefineFragment") || type === "VARIABLE_NOT_USED" || type === "FRAGMENT_NOT_USED" ? !0 : typeof message == "string" && SECONDARY_VALIDATION_CASCADE_PATTERN.test(message);
}, isUnsupportedStackSchemaError = (error) => {
	if (typeof error != "object" || !error) return !1;
	let { errors, message } = error;
	if (Array.isArray(errors) && errors.length > 0) {
		let hasUnsupportedStackError = !1;
		for (let entry of errors) if (isUnsupportedStackGraphqlErrorEntry(entry)) hasUnsupportedStackError = !0;
		else if (!isSecondaryValidationCascadeErrorEntry(entry)) return !1;
		return hasUnsupportedStackError;
	}
	return typeof message == "string" && UNSUPPORTED_STACK_FIELD_PATTERN.test(message);
}, recoverPartialStackProbeRepository = (error) => recoverPartialGraphqlData(error, ({ type, path }) => type === "NOT_FOUND" && Array.isArray(path) && path[0] === "repository" && typeof path[1] == "string" && /^pr\d+$/.test(path[1]))?.data?.repository ?? void 0, probePullRequestStacksBatch = async (graphql, request, numbers) => {
	let { query, variables } = buildBatchedPullRequestQuery({
		operationName: "probePullRequestStacks",
		repository: request.repository,
		numbers,
		selection: "stack { id }"
	}), repositoryData;
	try {
		repositoryData = (await graphql(query, variables))?.repository;
	} catch (error) {
		let partialRepository = recoverPartialStackProbeRepository(error);
		if (partialRepository !== void 0) repositoryData = partialRepository;
		else throw error;
	}
	return numbers.map((number, index) => ({
		number,
		stack: repositoryData?.[`pr${index}`]?.stack ?? null
	}));
}, fetchPullRequestStackEntries = async (graphql, request, number) => {
	let entries = [], stackId = null, cursor = null, shouldContinue = !0;
	for (; shouldContinue;) {
		let stack = (await graphql(FindPullRequestStackDocument.toString(), {
			owner: request.repository.owner,
			name: request.repository.name,
			number,
			cursor,
			...toPullRequestFieldVariables(request.pullRequestFields)
		}))?.repository?.pullRequest?.stack;
		stack?.id && !stackId && (stackId = stack.id);
		let connection = stack?.entries;
		if (!connection) break;
		for (let node of connection.nodes ?? []) node && entries.push(node);
		if (!connection.pageInfo?.hasNextPage) shouldContinue = !1;
		else {
			if (!connection.pageInfo.endCursor) throw Error("Query returned no end cursor for the next pull request stack page");
			cursor = connection.pageInfo.endCursor;
		}
	}
	return {
		stackId,
		entries
	};
}, discoverGitHubPullRequestStacks = async ({ graphql, logger, request, repositoryName, comparisonOidSet, pullRequests, checkedNumbers, concurrency, stackQuerySupported }) => {
	if (stackQuerySupported === !1) return {
		pullRequests: [],
		stackEquivalenceByCommitAndPr: new Map(),
		stackQuerySupported: !1
	};
	let candidateNumbers = [], seenCandidates = new Set();
	for (let pullRequest of pullRequests) pullRequest.baseRepository?.nameWithOwner === repositoryName && pullRequest.merged && (checkedNumbers.has(pullRequest.number) || seenCandidates.has(pullRequest.number) || (seenCandidates.add(pullRequest.number), candidateNumbers.push(pullRequest.number)));
	if (candidateNumbers.length === 0) return {
		pullRequests: [],
		stackEquivalenceByCommitAndPr: new Map(),
		stackQuerySupported
	};
	let chunks = chunkItems(candidateNumbers, STACK_PROBE_BATCH_SIZE), nextStackQuerySupported = stackQuerySupported, markUnsupported = () => {
		nextStackQuerySupported !== !1 && (nextStackQuerySupported = !1, logger.debug("GitHub GraphQL schema does not support PullRequest.stack; skipping stacked pull request discovery."));
	}, probeResults = [], runProbeChunk = async (chunk) => {
		try {
			return await probePullRequestStacksBatch(graphql, request, chunk);
		} catch (error) {
			if (isUnsupportedStackSchemaError(error)) {
				markUnsupported();
				return;
			}
			throw error;
		}
	};
	if (nextStackQuerySupported === void 0) {
		let firstBatch = await runProbeChunk(chunks[0]);
		if (!firstBatch) return {
			pullRequests: [],
			stackEquivalenceByCommitAndPr: new Map(),
			stackQuerySupported: !1
		};
		if (nextStackQuerySupported = !0, probeResults.push(...firstBatch), chunks.length > 1) {
			let remainingBatches = await mapConcurrent(chunks.slice(1), concurrency, runProbeChunk);
			for (let batch of remainingBatches) batch && probeResults.push(...batch);
		}
	} else {
		let batches = await mapConcurrent(chunks, concurrency, runProbeChunk);
		for (let batch of batches) batch && probeResults.push(...batch);
	}
	let representativeByStackId = new Map(), unidentifiedRepresentatives = [];
	for (let { number, stack } of probeResults) checkedNumbers.add(number), stack && (stack.id ? representativeByStackId.has(stack.id) || representativeByStackId.set(stack.id, number) : unidentifiedRepresentatives.push(number));
	let representativeNumbers = [...representativeByStackId.values(), ...unidentifiedRepresentatives];
	if (representativeNumbers.length === 0) return {
		pullRequests: [],
		stackEquivalenceByCommitAndPr: new Map(),
		stackQuerySupported: nextStackQuerySupported
	};
	let hydratedStacks = await mapConcurrent(representativeNumbers, concurrency, async (number) => {
		try {
			return await fetchPullRequestStackEntries(graphql, request, number);
		} catch (error) {
			if (isUnsupportedStackSchemaError(error)) {
				markUnsupported();
				return;
			}
			throw error;
		}
	}), discoveredByKey = new Map(), stackEquivalenceByCommitAndPr = new Map(), seenHydratedStackIds = new Set();
	for (let hydrated of hydratedStacks) {
		if (!hydrated) continue;
		if (hydrated.stackId) {
			if (seenHydratedStackIds.has(hydrated.stackId)) continue;
			seenHydratedStackIds.add(hydrated.stackId);
		}
		let sortedEntries = [...hydrated.entries].sort((left, right) => (typeof left.position == "number" ? left.position : 2 ** 53 - 1) - (typeof right.position == "number" ? right.position : 2 ** 53 - 1)), validEntries = [];
		for (let entry of sortedEntries) {
			let entryPr = entry.pullRequest;
			if (!entryPr) continue;
			entryPr.baseRepository?.nameWithOwner === repositoryName && entryPr.merged && checkedNumbers.add(entryPr.number);
			let mergeCommitOid = entryPr.mergeCommit?.oid;
			if (!entryPr.merged || entryPr.baseRepository?.nameWithOwner !== repositoryName || !mergeCommitOid || !comparisonOidSet.has(mergeCommitOid)) continue;
			validEntries.push(entryPr);
			let key = pullRequestKey(entryPr);
			discoveredByKey.has(key) || discoveredByKey.set(key, entryPr);
		}
		let entriesByMergeOid = new Map();
		for (let entryPr of validEntries) {
			let mergeCommitOid = entryPr.mergeCommit?.oid;
			if (!mergeCommitOid) continue;
			let keys = entriesByMergeOid.get(mergeCommitOid) ?? new Set();
			keys.add(pullRequestKey(entryPr)), entriesByMergeOid.set(mergeCommitOid, keys);
		}
		for (let [mergeCommitOid, keys] of entriesByMergeOid) if (!(keys.size <= 1)) for (let key of keys) {
			let mapKey = `${mergeCommitOid} ${key}`, existing = stackEquivalenceByCommitAndPr.get(mapKey);
			stackEquivalenceByCommitAndPr.set(mapKey, existing ? new Set([...existing, ...keys]) : keys);
		}
	}
	return {
		pullRequests: [...discoveredByKey.values()],
		stackEquivalenceByCommitAndPr,
		stackQuerySupported: nextStackQuerySupported
	};
}, sleep = (milliseconds) => setTimeout(milliseconds), ASSOCIATION_INITIAL_QUIET_PERIOD_MS = 15e3, ASSOCIATION_POLL_INTERVAL_MS = 5e3, ASSOCIATION_POLL_TIMEOUT_MS = 6e4, ASSOCIATION_SETTLING_DELAY_MS = 2500, ASSOCIATION_POLL_BATCH_SIZE = 50, ASSOCIATION_POLL_ATTEMPTS = Math.ceil(45e3 / ASSOCIATION_POLL_INTERVAL_MS), clampPullRequestLimit = (pullRequestLimit) => Math.min(Math.max(1, pullRequestLimit), 100), maxCommitBatchSizeByNodeLimit = (pullRequestLimit) => Math.max(1, Math.floor(GRAPHQL_NODE_LIMIT_BUDGET / (101 + pullRequestLimit * 101))), hasPullRequestAssociation = (commit) => (commit.associatedPullRequests?.totalCount ?? 0) > 0 || (commit.associatedPullRequests?.nodes?.length ?? 0) > 0, pullRequestKeysForCommit = (commit) => new Set((commit.associatedPullRequests?.nodes ?? []).flatMap((pullRequest) => pullRequest ? [pullRequestKey(pullRequest)] : [])), hasExpectedPullRequestAssociation = ({ commit, expectedPullRequestKeys }) => {
	let associatedKeys = pullRequestKeysForCommit(commit);
	for (let key of expectedPullRequestKeys) if (associatedKeys.has(key)) return !0;
	return !1;
}, groupPullRequestsByMergeOid = (pullRequests) => {
	let byMergeOid = new Map();
	for (let pullRequest of pullRequests) {
		let mergeCommitOid = pullRequest.mergeCommit?.oid;
		if (!mergeCommitOid) continue;
		let existing = byMergeOid.get(mergeCommitOid);
		existing ? existing.push(pullRequest) : byMergeOid.set(mergeCommitOid, [pullRequest]);
	}
	return byMergeOid;
}, mergeGraphPullRequest = (existing, incoming, preferIncoming) => existing.merged && !incoming.merged ? existing : !existing.merged && incoming.merged || preferIncoming && incoming.merged ? {
	...existing,
	...incoming,
	mergeCommit: incoming.mergeCommit?.oid ? incoming.mergeCommit : existing.mergeCommit
} : !existing.mergeCommit?.oid && incoming.mergeCommit?.oid ? {
	...existing,
	mergeCommit: incoming.mergeCommit
} : existing, findMatchingRecentMergedPullRequests = async (params) => {
	let { graphql, request, comparisonOids, baseRefName } = params, pullRequestConnection = (await graphql(FindRecentMergedPullRequestsDocument.toString(), {
		name: request.repository.name,
		owner: request.repository.owner,
		baseRefName,
		limit: 5,
		...toPullRequestFieldVariables(request.pullRequestFields)
	})).repository?.pullRequests;
	if (!pullRequestConnection) throw Error("Query returned no recent pull request connection");
	return (pullRequestConnection.nodes ?? []).flatMap((pullRequest) => {
		let mergeCommitOid = pullRequest?.mergeCommit?.oid;
		return pullRequest && mergeCommitOid && comparisonOids.has(mergeCommitOid) ? [pullRequest] : [];
	});
}, findContradictoryCommitAssociations = (matchingPullRequests, commitsByOid, stackEquivalenceByCommitAndPr) => {
	let seenContradictions = new Set(), contradictoryAssociations = [];
	for (let pullRequest of matchingPullRequests) {
		let mergeCommitOid = pullRequest.mergeCommit?.oid, mergeCommit = mergeCommitOid ? commitsByOid.get(mergeCommitOid) : void 0;
		if (!mergeCommit) continue;
		let key = pullRequestKey(pullRequest), expectedPullRequestKeys = stackEquivalenceByCommitAndPr.get(`${mergeCommitOid} ${key}`) ?? new Set([key]), contradiction = {
			commit: mergeCommit,
			expectedPullRequestKeys
		};
		if (hasExpectedPullRequestAssociation(contradiction)) continue;
		let dedupeKey = `${mergeCommitOid} ${[...expectedPullRequestKeys].sort().join(",")}`;
		seenContradictions.has(dedupeKey) || (seenContradictions.add(dedupeKey), contradictoryAssociations.push(contradiction));
	}
	return contradictoryAssociations;
}, refreshCommitAssociations = async (params) => {
	let { graphql, request, commits, commitsById, signal } = params, newlyAssociatedCount = 0, nodeIds = commits.flatMap((commit) => commit.id ? [commit.id] : []), returnedNodeIds = new Set(), pullRequestLimit = clampPullRequestLimit(request.pullRequestLimit), batchSize = Math.min(ASSOCIATION_POLL_BATCH_SIZE, maxCommitBatchSizeByNodeLimit(pullRequestLimit));
	for (let ids of chunkItems(nodeIds, batchSize)) {
		let data = await graphql(PollCommitAssociationsDocument.toString(), {
			ids,
			pullRequestLimit,
			...toPullRequestFieldVariables(request.pullRequestFields),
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
}, performFinalAssociationRefresh = async (params) => {
	let { graphql, logger, request, commits, commitsById, reason } = params, commitsWithNodeIds = commits.filter((commit) => commit.id).length;
	if (commitsWithNodeIds !== commits.length) {
		let missingNodeIdCount = commits.length - commitsWithNodeIds;
		return logger.warning(`GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? "" : "s"}. Release Drafter cannot perform the final association refresh, so those commits will be omitted.`), !1;
	}
	logger.info(`${reason} Waiting ${ASSOCIATION_SETTLING_DELAY_MS / 1e3} seconds before one final refresh of ${commits.length} possible sibling or direct commit${commits.length === 1 ? "" : "s"}.`), await sleep(ASSOCIATION_SETTLING_DELAY_MS);
	let finalRefreshSignal = AbortSignal.timeout(ASSOCIATION_POLL_INTERVAL_MS), finalRefresh;
	try {
		finalRefresh = await refreshCommitAssociations({
			graphql,
			request,
			commits,
			commitsById,
			signal: finalRefreshSignal
		});
	} catch (error) {
		if (finalRefreshSignal.aborted) return logger.warning(`GitHub's final association refresh exceeded ${ASSOCIATION_POLL_INTERVAL_MS / 1e3} seconds. Release Drafter cannot safely classify the remaining empty associations.`), !1;
		throw error;
	}
	return finalRefresh.missingNodeIds.length > 0 ? (logger.warning(`GitHub omitted ${finalRefresh.missingNodeIds.length} commit${finalRefresh.missingNodeIds.length === 1 ? "" : "s"} from the final association response. Release Drafter cannot safely classify their empty associations.`), !1) : (logger.debug(`Final association refresh found ${finalRefresh.newlyAssociatedCount} newly associated commit${finalRefresh.newlyAssociatedCount === 1 ? "" : "s"}.`), !0);
}, waitForCommitAssociations = async (params) => {
	let { graphql, logger, request, commits, contradictoryAssociations } = params, commitsById = new Map(commits.flatMap((commit) => commit.id ? [[commit.id, commit]] : [])), missingNodeIdCount = commits.filter((commit) => !hasPullRequestAssociation(commit) && !commit.id).length;
	if (missingNodeIdCount > 0) return logger.warning(`GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? "" : "s"}. Release Drafter cannot poll their pull request associations safely, so those commits will be omitted.`), !1;
	logger.info(`GitHub returned contradictory pull request data for ${contradictoryAssociations.length} merge commit${contradictoryAssociations.length === 1 ? "" : "s"}. Polling commit associations for up to ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3} seconds before classifying individual commits.`);
	let pollingDeadline = Date.now() + ASSOCIATION_POLL_TIMEOUT_MS;
	logger.debug(`Waiting ${ASSOCIATION_INITIAL_QUIET_PERIOD_MS / 1e3} seconds before the first association refresh.`), await sleep(ASSOCIATION_INITIAL_QUIET_PERIOD_MS);
	for (let attempt = 1; attempt <= ASSOCIATION_POLL_ATTEMPTS && !(attempt > 1 && Date.now() >= pollingDeadline); attempt += 1) {
		let unresolvedContradictions = contradictoryAssociations.filter((contradiction) => !hasExpectedPullRequestAssociation(contradiction));
		logger.debug(`Refreshing ${unresolvedContradictions.length} contradictory merge commit association${unresolvedContradictions.length === 1 ? "" : "s"} (attempt ${attempt}).`);
		let remainingMilliseconds = pollingDeadline - Date.now(), refresh;
		if (remainingMilliseconds <= 0) break;
		try {
			refresh = await refreshCommitAssociations({
				graphql,
				request,
				commits: unresolvedContradictions.map(({ commit }) => commit),
				commitsById,
				signal: AbortSignal.timeout(remainingMilliseconds)
			});
		} catch (error) {
			if (error instanceof Error && (error.name === "AbortError" || Date.now() >= pollingDeadline)) return logger.warning(`GitHub commit association polling exceeded the ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3}-second limit. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`), !1;
			throw error;
		}
		if (refresh.missingNodeIds.length > 0) return logger.warning(`GitHub omitted ${refresh.missingNodeIds.length} contradictory merge commit${refresh.missingNodeIds.length === 1 ? "" : "s"} from the association response. Release Drafter cannot continue polling safely.`), !1;
		if (logger.debug(`Association refresh found ${refresh.newlyAssociatedCount} newly associated commit${refresh.newlyAssociatedCount === 1 ? "" : "s"}.`), contradictoryAssociations.every(hasExpectedPullRequestAssociation)) {
			let unresolvedSiblingCandidates = [...commitsById.values()].filter((commit) => !hasPullRequestAssociation(commit));
			return logger.info(`GitHub's delayed merge commit association became available after ${attempt} refresh attempt${attempt === 1 ? "" : "s"}.`), unresolvedSiblingCandidates.length > 0 && !await performFinalAssociationRefresh({
				graphql,
				logger,
				request,
				commits: unresolvedSiblingCandidates,
				commitsById,
				reason: "The contradictory merge commit association is now available."
			}) ? !1 : (logger.info("GitHub commit association polling settled. Remaining empty associations will be classified as unassociated commits."), !0);
		}
		if (attempt < ASSOCIATION_POLL_ATTEMPTS) {
			let delayMilliseconds = Math.min(ASSOCIATION_POLL_INTERVAL_MS, Math.max(0, pollingDeadline - Date.now()));
			if (delayMilliseconds === 0) break;
			logger.debug(`Merge commit associations are still delayed; retrying in ${delayMilliseconds / 1e3} seconds.`), await sleep(delayMilliseconds);
		}
	}
	return logger.warning(`GitHub still returned contradictory pull request data after ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3} seconds. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`), !1;
}, backfillRecentPullRequestAssociations = (commitsByOid, pullRequests, initiallyEmptyCommitOids) => {
	for (let [mergeCommitOid, matchingPullRequests] of groupPullRequestsByMergeOid(pullRequests)) {
		let commit = commitsByOid.get(mergeCommitOid);
		if (!commit || hasPullRequestAssociation(commit) && !initiallyEmptyCommitOids.has(mergeCommitOid)) continue;
		let existingNodes = (commit.associatedPullRequests?.nodes ?? []).filter((node) => !!node), seenKeys = new Set(existingNodes.map(pullRequestKey)), added = [];
		for (let pullRequest of matchingPullRequests) {
			let key = pullRequestKey(pullRequest);
			seenKeys.has(key) || (seenKeys.add(key), added.push(pullRequest));
		}
		if (added.length === 0) continue;
		let mergedNodes = [...existingNodes, ...added];
		commit.associatedPullRequests = {
			totalCount: Math.max((commit.associatedPullRequests?.totalCount ?? existingNodes.length) + added.length, mergedNodes.length),
			nodes: mergedNodes
		};
	}
}, mergeStackPullRequestAssociations = (commitsByOid, pullRequests) => {
	if (pullRequests.length !== 0) for (let [mergeCommitOid, stackPullRequests] of groupPullRequestsByMergeOid(pullRequests)) {
		let commit = commitsByOid.get(mergeCommitOid);
		if (!commit) continue;
		let existingNodes = (commit.associatedPullRequests?.nodes ?? []).filter((node) => !!node), existingByKey = new Map(existingNodes.map((node) => [pullRequestKey(node), node])), stackByKey = new Map();
		for (let pullRequest of stackPullRequests) {
			let key = pullRequestKey(pullRequest);
			stackByKey.has(key) || stackByKey.set(key, pullRequest);
		}
		let orderedStackNodes = [...stackByKey.entries()].map(([key, stackPr]) => {
			let existing = existingByKey.get(key);
			return existing ? mergeGraphPullRequest(existing, stackPr, !0) : stackPr;
		}), addedCount = [...stackByKey.keys()].filter((key) => !existingByKey.has(key)).length, firstStackIndex = existingNodes.findIndex((node) => stackByKey.has(pullRequestKey(node))), unrelatedNodes = existingNodes.filter((node) => !stackByKey.has(pullRequestKey(node))), insertAt = firstStackIndex === -1 ? unrelatedNodes.length : firstStackIndex, mergedNodes = [
			...unrelatedNodes.slice(0, insertAt),
			...orderedStackNodes,
			...unrelatedNodes.slice(insertAt)
		];
		commit.associatedPullRequests = {
			totalCount: Math.max((commit.associatedPullRequests?.totalCount ?? existingNodes.length) + addedCount, mergedNodes.length),
			nodes: mergedNodes
		};
	}
}, CONTRIBUTOR_SEARCH_BATCH_SIZE = 20, searchPreviousContributions = async (params) => {
	let { graphql, repository, entries, concurrency } = params;
	return (await mapConcurrent(chunkItems(entries, CONTRIBUTOR_SEARCH_BATCH_SIZE), concurrency, async (chunk) => {
		let variables = Object.fromEntries(chunk.map(([login, cutoff], index) => [`query${index}`, `repo:${repository.owner}/${repository.name} is:pr is:merged author:${login} merged:<${cutoff}`])), data = await graphql(`query findPreviousContributions(${chunk.map((_, index) => `$query${index}: String!`).join(", ")}) {
          ${chunk.map((_, index) => `author${index}: search(query: $query${index}, type: ISSUE, first: 1) { issueCount }`).join("\n")}
        }`, variables);
		return chunk.map((_, index) => data[`author${index}`]?.issueCount === 0);
	})).flat();
}, findGitHubNewContributors = async (params) => {
	let { graphql, octokit, logger, concurrency, request, pullRequests, commits } = params, firstMergedAtByLogin = new Map();
	for (let pullRequest of pullRequests) {
		if (pullRequest.author?.__typename !== "User" || !pullRequest.mergedAt) continue;
		let previous = firstMergedAtByLogin.get(pullRequest.author.login);
		(!previous || pullRequest.mergedAt < previous) && firstMergedAtByLogin.set(pullRequest.author.login, pullRequest.mergedAt);
	}
	let earliestCommitByLogin = new Map();
	if (request.includeCommits) for (let commit of commits) {
		if (commit.associationStatus !== "unassociated" || !commit.author?.login || !commit.committedAt) continue;
		let previous = earliestCommitByLogin.get(commit.author.login);
		(!previous || commit.committedAt < previous) && earliestCommitByLogin.set(commit.author.login, commit.committedAt);
	}
	let searchEntries = [], prSearchIndex = new Map();
	for (let [login, mergedAt] of firstMergedAtByLogin) prSearchIndex.set(login, searchEntries.length), searchEntries.push([login, mergedAt]);
	let commitSearchIndex = new Map();
	for (let [login, committedAt] of earliestCommitByLogin) {
		let firstMergedAt = firstMergedAtByLogin.get(login);
		firstMergedAt && firstMergedAt < committedAt || (firstMergedAt === committedAt ? commitSearchIndex.set(login, prSearchIndex.get(login)) : (commitSearchIndex.set(login, searchEntries.length), searchEntries.push([login, committedAt])));
	}
	let hasZeroPrior = await searchPreviousContributions({
		graphql,
		repository: request.repository,
		entries: searchEntries,
		concurrency
	}), newContributorLogins = new Set([...prSearchIndex].flatMap(([login, index]) => hasZeroPrior[index] ? [login] : []));
	if (!request.includeCommits || commitSearchIndex.size === 0) return {
		newContributorLogins,
		newCommitContributors: []
	};
	let noPriorPullRequest = [...commitSearchIndex].flatMap(([login, index]) => hasZeroPrior[index] ? [login] : []), candidates = noPriorPullRequest.slice(0, request.historyLimit);
	return noPriorPullRequest.length > candidates.length && logger.warning(`Skipped new-contributor checks for ${noPriorPullRequest.length - candidates.length} direct commit authors beyond the history-limit of ${request.historyLimit}.`), {
		newContributorLogins,
		newCommitContributors: (await mapConcurrent(candidates, concurrency, async (login) => {
			try {
				return (await octokit.request("GET /repos/{owner}/{repo}/commits", {
					owner: request.repository.owner,
					repo: request.repository.name,
					sha: request.comparison.baseRef,
					author: login,
					per_page: 1
				})).data.length === 0 ? { login } : void 0;
			} catch (error) {
				logger.warning(`Could not determine whether ${login} is a new commit contributor. The contributor will not be labeled new. ${formatErrorMessage(error)}`);
			}
		})).filter((author) => author !== void 0)
	};
}, isSkippedLinkedIssueNodeError = (repository, path, matchesPullRequestSegment) => {
	if (path[0] !== "repository" || typeof path[1] != "string" || !matchesPullRequestSegment(path[1]) || path[2] !== "closingIssuesReferences" || path[3] !== "nodes" || typeof path[4] != "number" || !Number.isInteger(path[4]) || path[4] < 0) return !1;
	let nodes = repository?.[path[1]]?.closingIssuesReferences?.nodes;
	return Array.isArray(nodes) && path[4] < nodes.length && nodes[path[4]] == null;
}, recoverPartialLinkedIssuesData = (error, matchesPullRequestSegment) => recoverPartialGraphqlData(error, ({ type, path }, data) => !!data && (type === "FORBIDDEN" || type === "NOT_FOUND") && Array.isArray(path) && isSkippedLinkedIssueNodeError(data?.repository, path, matchesPullRequestSegment))?.data ?? void 0, extractNormalizedIssues = (nodes) => {
	let issues = [], skippedCount = 0;
	for (let node of nodes ?? []) {
		if (!node) {
			skippedCount += 1;
			continue;
		}
		let normalized = normalizeIssue(node);
		normalized ? issues.push(normalized) : skippedCount += 1;
	}
	return {
		issues,
		skippedCount
	};
}, findGitHubPullRequestLinkedIssues = async (graphql, params) => {
	let issues = [], cursor = params.initialCursor ?? null, shouldContinue = !0, totalSkipped = 0;
	for (; shouldContinue;) {
		let data;
		try {
			data = await graphql(FindPullRequestLinkedIssuesDocument.toString(), {
				name: params.repository.name,
				owner: params.repository.owner,
				number: params.number,
				cursor,
				withIssueBody: params.withIssueBody
			});
		} catch (error) {
			let recovered = recoverPartialLinkedIssuesData(error, (segment) => segment === "pullRequest");
			if (!recovered) throw error;
			data = recovered;
		}
		let closingIssues = data.repository?.pullRequest?.closingIssuesReferences;
		if (!closingIssues) throw Error("Query returned no pull request closing issues connection");
		let extracted = extractNormalizedIssues(closingIssues.nodes);
		if (issues.push(...extracted.issues), totalSkipped += extracted.skippedCount, closingIssues.pageInfo.hasNextPage && !closingIssues.pageInfo.endCursor) throw Error("Query returned no end cursor for the next pull request closing issues page");
		cursor = closingIssues.pageInfo.endCursor ?? null, shouldContinue = closingIssues.pageInfo.hasNextPage && !!cursor;
	}
	return totalSkipped > 0 && params.logger?.warning(`Skipped ${totalSkipped} inaccessible or incomplete linked issue${totalSkipped === 1 ? "" : "s"} for pull request #${params.number}.`), issues;
}, buildAssetUploadUrl = (uploadUrl, name) => {
	let baseUrl = uploadUrl.replace(/\{[^}]*\}$/, ""), url = new URL(baseUrl);
	return url.searchParams.set("name", name), url.toString();
}, getMatchingAssetKeys = (name) => new Set([name.toLowerCase(), sanitizeReleaseAssetName(name).toLowerCase()]), listReleaseAssets = async (params) => {
	let requestOption = params.signal ? { request: { signal: params.signal } } : {}, firstPage = await params.octokit.request("GET /repos/{owner}/{repo}/releases/{release_id}/assets", {
		owner: params.owner,
		repo: params.repo,
		release_id: params.releaseId,
		per_page: 100,
		...requestOption
	}), assets = [...firstPage.data], nextUrl = getNextLinkUrl(firstPage.headers.link);
	for (; nextUrl;) {
		if (params.signal?.aborted) return assets;
		let nextPage = await params.octokit.request({
			method: "GET",
			url: nextUrl,
			...requestOption
		});
		assets.push(...nextPage.data), nextUrl = getNextLinkUrl(nextPage.headers.link);
	}
	return assets;
}, uploadGitHubReleaseAssets = async (params) => {
	let { assets, octokit, release, repository } = params;
	if (!release.uploadUrl) throw Error(`Release ${release.id} has no upload URL.`);
	let owner = repository.owner, repo = repository.name, releaseId = Number(release.id), uploadUrlTemplate = release.uploadUrl;
	await uploadSinglePhaseReleaseAssets({
		assets,
		isNewRelease: params.isNewRelease,
		concurrency: params.concurrency,
		maxRetries: params.maxRetries,
		retryBaseDelayMs: params.retryBaseDelayMs,
		signal: params.signal,
		logger: params.logger ?? noopLogger,
		sanitizeName: sanitizeReleaseAssetName,
		getMatchingKeys: getMatchingAssetKeys,
		listAssets: ({ signal }) => listReleaseAssets({
			octokit,
			owner,
			repo,
			releaseId,
			signal
		}),
		deleteAssetIgnoring404: async (assetId, signal) => {
			try {
				await octokit.request("DELETE /repos/{owner}/{repo}/releases/assets/{asset_id}", {
					owner,
					repo,
					asset_id: assetId,
					request: { signal }
				});
			} catch (error) {
				if (getErrorStatus(error) !== 404) throw error;
			}
		},
		uploadAsset: async ({ name, file, size, signal }) => {
			let fileStream = createReadStream(file);
			try {
				return await octokit.request({
					method: "POST",
					url: buildAssetUploadUrl(uploadUrlTemplate, name),
					data: Readable.toWeb(fileStream),
					headers: {
						"content-type": "application/octet-stream",
						"content-length": size
					},
					request: {
						retries: 0,
						...signal ? { signal } : {}
					}
				});
			} finally {
				fileStream.destroyed || fileStream.destroy();
			}
		},
		getRetryInfo: (error) => ({
			status: getErrorStatus(error),
			headers: getErrorHeaders(error)
		})
	});
}, RELEASE_COUNT_LIMIT = 1e3, DEFAULT_CONCURRENCY = 5, COMMIT_HYDRATION_BATCH_SIZE = 50, CHANGED_FILES_BATCH_SIZE = 20, LINKED_ISSUES_PAGE_SIZE = 100, LINKED_ISSUE_LABELS_LIMIT = 100, LINKED_ISSUES_BATCH_SIZE = Math.min(20, Math.max(1, Math.floor(GRAPHQL_NODE_LIMIT_BUDGET / 10101))), findErroredPullRequestNumbers = (error, numbers) => {
	let payload = getGraphqlErrorPayload(error);
	if (!payload) return [];
	let failed = new Set();
	for (let entry of payload.errors) {
		let path = typeof entry == "object" && entry && "path" in entry ? entry.path : void 0;
		if (!Array.isArray(path) || path[0] !== "repository") continue;
		let match = typeof path[1] == "string" ? /^pr(\d+)$/.exec(path[1]) : null, number = match ? numbers[Number(match[1])] : void 0;
		number !== void 0 && failed.add(number);
	}
	return [...failed];
}, recoverPartialCommitNodes = (error) => {
	let recovered = recoverPartialGraphqlData(error, ({ type, path }) => type === "NOT_FOUND" && Array.isArray(path) && path[0] === "nodes");
	return recovered ? recovered.data?.nodes ?? [] : void 0;
}, wrapPullRequestResourceError = (resource, numbers, cause) => Error(numbers.length === 1 ? `Failed to list ${resource} for pull request #${numbers[0]}.` : `Failed to list ${resource} for pull requests ${numbers.map((number) => `#${number}`).join(", ")}.`, { cause }), GitHubAdapter = class {
	capabilities = {
		draftReleases: !0,
		releaseAssets: !0,
		releaseDiscussions: !0,
		linkedIssues: !0,
		issues: !0
	};
	serverUrl;
	apiUrl;
	graphqlUrl;
	octokit;
	graphql;
	logger;
	changedFilesConcurrency;
	contributorConcurrency;
	stackQuerySupported = void 0;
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
	async getReleaseByTag({ repository, tag }) {
		try {
			return normalizeRelease((await this.octokit.request("GET /repos/{owner}/{repo}/releases/tags/{tag}", {
				owner: repository.owner,
				repo: repository.name,
				tag
			})).data);
		} catch (error) {
			if (typeof error == "object" && error && "status" in error && error.status === 404) return;
			throw error;
		}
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
		let { repository, comparison } = params, comparisonCommits = [], baseCommitDate;
		for await (let response of this.octokit.paginate.iterator("GET /repos/{owner}/{repo}/compare/{basehead}", {
			owner: repository.owner,
			repo: repository.name,
			basehead: `${comparison.baseRef}...${comparison.headRef}`,
			per_page: 100
		})) {
			let data = response.data;
			baseCommitDate ??= data.base_commit?.commit?.committer?.date ?? data.base_commit?.commit?.author?.date ?? void 0;
			for (let commit of data.commits) {
				let nodeId = commit.node_id?.trim();
				comparisonCommits.push({
					sha: commit.sha,
					...nodeId ? { nodeId } : {}
				});
			}
		}
		let effectiveSince = params.since ?? baseCommitDate;
		if (comparisonCommits.length === 0) {
			let issues = params.includeIssues ? await findGitHubClosedIssues({
				graphql: this.graphql,
				logger: this.logger,
				request: params,
				since: effectiveSince
			}) : void 0;
			return createEmptyChangeSet({
				includeIssues: params.includeIssues,
				issues,
				includeEmptyNewCommitContributors: params.includeIssues
			});
		}
		let comparisonOids = comparisonCommits.map((commit) => commit.sha), graphCommits = await this.hydrateComparisonCommits(params, comparisonCommits), commitsByOid = new Map(graphCommits.map((commit) => [commit.oid, commit])), missingOids = comparisonOids.filter((oid) => !commitsByOid.has(oid));
		if (missingOids.length > 0) throw Error(`GitHub GraphQL did not return data for ${missingOids.length} comparison commits: ${missingOids.join(", ")}`);
		let orderedGraphCommits = comparisonOids.map((oid) => commitsByOid.get(oid)), comparisonOidSet = new Set(comparisonOids), repositoryName = `${repository.owner}/${repository.name}`, isBranchRef = comparison.headRef.startsWith("refs/heads/"), isPullRequestRef = comparison.headRef.startsWith("refs/pull/"), emptyAssociationsCanBeClassifiedAsUnassociated = !1, matchingRecentPullRequests = [], stackPullRequests = [], checkedStackPullRequestNumbers = new Set();
		if (isPullRequestRef) {
			this.logger.debug(`Skipping recent pull request recovery for ephemeral ref ${comparison.headRef}.`);
			let initialStackDiscovery = await this.discoverStackPullRequests({
				params,
				repositoryName,
				comparisonOidSet,
				pullRequests: this.collectRepositoryMergedPullRequests(orderedGraphCommits, repositoryName),
				checkedNumbers: checkedStackPullRequestNumbers
			});
			stackPullRequests.push(...initialStackDiscovery.pullRequests);
		} else {
			let baseRefName = isBranchRef ? stripBranchRefPrefix(comparison.headRef) : null;
			this.logger.debug(`Checking the 5 most recently updated merged pull requests${baseRefName ? ` targeting ${baseRefName}` : ""} for delayed commit associations.`), matchingRecentPullRequests = await findMatchingRecentMergedPullRequests({
				graphql: this.graphql,
				request: params,
				comparisonOids: comparisonOidSet,
				baseRefName
			});
			let initialStackDiscovery = await this.discoverStackPullRequests({
				params,
				repositoryName,
				comparisonOidSet,
				pullRequests: [...this.collectRepositoryMergedPullRequests(orderedGraphCommits, repositoryName), ...matchingRecentPullRequests],
				checkedNumbers: checkedStackPullRequestNumbers
			});
			stackPullRequests.push(...initialStackDiscovery.pullRequests);
			let contradictoryAssociations = findContradictoryCommitAssociations(matchingRecentPullRequests, commitsByOid, initialStackDiscovery.stackEquivalenceByCommitAndPr);
			this.logger.debug(`Recent pull request check matched ${matchingRecentPullRequests.length} pull request${matchingRecentPullRequests.length === 1 ? "" : "s"} in the comparison and found ${contradictoryAssociations.length} contradictory merge commit association${contradictoryAssociations.length === 1 ? "" : "s"}.`);
			let commitsWithEmptyAssociations = orderedGraphCommits.filter((commit) => !hasPullRequestAssociation(commit));
			if (contradictoryAssociations.length === 0) {
				if (params.includeCommits && matchingRecentPullRequests.length > 0 && commitsWithEmptyAssociations.length > 0) {
					let commitsById = new Map(orderedGraphCommits.flatMap((commit) => commit.id ? [[commit.id, commit]] : []));
					emptyAssociationsCanBeClassifiedAsUnassociated = await performFinalAssociationRefresh({
						graphql: this.graphql,
						logger: this.logger,
						request: params,
						commits: commitsWithEmptyAssociations,
						commitsById,
						reason: "Recent merged pull requests and empty commit associations were returned together."
					});
				} else emptyAssociationsCanBeClassifiedAsUnassociated = !0, this.logger.debug("The recent pull request check found no contradictory or unsettled commit associations; empty associations can be classified as unassociated.");
			} else params.includeCommits ? emptyAssociationsCanBeClassifiedAsUnassociated = await waitForCommitAssociations({
				graphql: this.graphql,
				logger: this.logger,
				request: params,
				commits: orderedGraphCommits,
				contradictoryAssociations
			}) : this.logger.debug("Skipping commit association polling because individual commits are disabled.");
			let postRefreshStackDiscovery = await this.discoverStackPullRequests({
				params,
				repositoryName,
				comparisonOidSet,
				pullRequests: this.collectRepositoryMergedPullRequests(orderedGraphCommits, repositoryName),
				checkedNumbers: checkedStackPullRequestNumbers
			});
			stackPullRequests.push(...postRefreshStackDiscovery.pullRequests);
		}
		let initiallyEmptyCommitOids = new Set(orderedGraphCommits.filter((commit) => !hasPullRequestAssociation(commit)).map((commit) => commit.oid));
		mergeStackPullRequestAssociations(commitsByOid, stackPullRequests), isPullRequestRef || backfillRecentPullRequestAssociations(commitsByOid, matchingRecentPullRequests, initiallyEmptyCommitOids);
		let pullRequestsByKey = new Map(), mergePullRequest = (pullRequest, { preferIncoming = !1 } = {}) => {
			let key = pullRequestKey(pullRequest), existing = pullRequestsByKey.get(key);
			pullRequestsByKey.set(key, existing ? mergeGraphPullRequest(existing, pullRequest, preferIncoming) : pullRequest);
		};
		for (let commit of orderedGraphCommits) for (let pullRequest of commit.associatedPullRequests?.nodes ?? []) pullRequest && mergePullRequest(pullRequest);
		for (let pullRequest of stackPullRequests) mergePullRequest(pullRequest, { preferIncoming: !0 });
		for (let pullRequest of matchingRecentPullRequests) mergePullRequest(pullRequest, { preferIncoming: !0 });
		let graphPullRequests = [...pullRequestsByKey.values()].filter((pullRequest) => pullRequest.baseRepository?.nameWithOwner === repositoryName && pullRequest.merged), commits = orderedGraphCommits.map(normalizeCommit);
		if (emptyAssociationsCanBeClassifiedAsUnassociated) {
			let directCommitCount = 0;
			for (let commit of commits) commit.associationStatus === "unresolved" && (commit.associationStatus = "unassociated", directCommitCount += 1);
			this.logger.debug(`Classified ${directCommitCount} commit${directCommitCount === 1 ? "" : "s"} with empty pull request associations as unassociated.`);
		}
		let [changedFiles, linkedIssues, { newContributorLogins, newCommitContributors }, issues] = await Promise.all([
			params.includeChangedFiles ? this.loadChangedFiles(repository, graphPullRequests) : Promise.resolve(new Map()),
			params.includeLinkedIssues ? this.loadLinkedIssues(repository, graphPullRequests, params.issueFields?.body ?? !0) : Promise.resolve(new Map()),
			params.includeNewContributors ? findGitHubNewContributors({
				graphql: this.graphql,
				octokit: this.octokit,
				logger: this.logger,
				concurrency: this.contributorConcurrency,
				request: params,
				pullRequests: graphPullRequests,
				commits
			}) : Promise.resolve({
				newContributorLogins: new Set(),
				newCommitContributors: []
			}),
			params.includeIssues ? findGitHubClosedIssues({
				graphql: this.graphql,
				logger: this.logger,
				request: params,
				since: effectiveSince
			}) : Promise.resolve(void 0)
		]);
		return {
			commits,
			pullRequests: graphPullRequests.map((pullRequest) => ({
				...normalizePullRequest(pullRequest),
				...params.includeChangedFiles ? { changedFiles: changedFiles.get(`${repositoryName}#${pullRequest.number}`) ?? [] } : {},
				...params.includeLinkedIssues ? { linkedIssues: linkedIssues.get(`${repositoryName}#${pullRequest.number}`) ?? [] } : {}
			})),
			...params.includeIssues ? { issues: issues ?? [] } : {},
			newContributorLogins,
			newCommitContributors
		};
	}
	async hydrateComparisonCommits(params, comparisonCommits) {
		let nodeIds = comparisonCommits.flatMap((commit) => commit.nodeId ? [commit.nodeId] : []), comparisonOids = comparisonCommits.map((commit) => commit.sha);
		if (nodeIds.length === comparisonCommits.length) {
			let commits = await this.hydrateComparisonCommitsByNodeIds(params, comparisonOids, nodeIds), commitsByOid = new Map(commits.map((commit) => [commit.oid, commit])), missingOids = comparisonOids.filter((oid) => !commitsByOid.has(oid));
			if (missingOids.length === 0) return commits;
			let fallbackCommits = await this.hydrateComparisonCommitsByHistory(params, missingOids);
			for (let commit of fallbackCommits) commitsByOid.set(commit.oid, commit);
			return [...commitsByOid.values()];
		}
		return this.hydrateComparisonCommitsByHistory(params, comparisonOids);
	}
	async hydrateComparisonCommitsByNodeIds(params, comparisonOids, nodeIds) {
		let needed = new Set(comparisonOids), found = new Map(), pullRequestLimit = clampPullRequestLimit(params.pullRequestLimit), pages = await mapConcurrent(chunkItems(nodeIds, Math.min(Math.max(1, params.historyLimit), COMMIT_HYDRATION_BATCH_SIZE, maxCommitBatchSizeByNodeLimit(pullRequestLimit))), DEFAULT_CONCURRENCY, async (ids) => {
			try {
				return (await this.graphql(HydrateComparisonCommitsByIdsDocument.toString(), {
					ids,
					pullRequestLimit,
					...toPullRequestFieldVariables(params.pullRequestFields)
				})).nodes ?? [];
			} catch (error) {
				let partialNodes = recoverPartialCommitNodes(error);
				if (partialNodes) return partialNodes;
				throw error;
			}
		});
		for (let nodes of pages) for (let node of nodes) node && (!node.__typename || node.__typename === "Commit") && node.oid && needed.has(node.oid) && found.set(node.oid, node);
		return [...found.values()];
	}
	async hydrateComparisonCommitsByHistory(params, comparisonOids) {
		let needed = new Set(comparisonOids), found = new Map(), cursor = null, shouldContinue = !0;
		for (; shouldContinue;) {
			let object = (await this.graphql(HydrateComparisonCommitsDocument.toString(), {
				name: params.repository.name,
				owner: params.repository.owner,
				headRef: `${params.comparison.headRef}^{commit}`,
				cursor,
				historyLimit: Math.min(Math.max(1, params.historyLimit), 100),
				pullRequestLimit: clampPullRequestLimit(params.pullRequestLimit),
				...toPullRequestFieldVariables(params.pullRequestFields)
			})).repository?.object;
			if (object?.__typename !== "Commit" || !object.history) throw Error(`GitHub GraphQL head ref ${params.comparison.headRef} did not resolve to a commit`);
			for (let commit of object.history.nodes ?? []) commit && needed.has(commit.oid) && found.set(commit.oid, commit);
			found.size === needed.size || !object.history.pageInfo.hasNextPage ? shouldContinue = !1 : (cursor = object.history.pageInfo.endCursor ?? null) || (shouldContinue = !1);
		}
		return [...found.values()];
	}
	collectRepositoryMergedPullRequests(commits, repositoryName) {
		let pullRequests = [];
		for (let commit of commits) for (let pullRequest of commit.associatedPullRequests?.nodes ?? []) pullRequest && pullRequest.baseRepository?.nameWithOwner === repositoryName && pullRequest.merged && pullRequests.push(pullRequest);
		return pullRequests;
	}
	async discoverStackPullRequests(params) {
		let result = await discoverGitHubPullRequestStacks({
			graphql: this.graphql,
			logger: this.logger,
			request: params.params,
			repositoryName: params.repositoryName,
			comparisonOidSet: params.comparisonOidSet,
			pullRequests: params.pullRequests,
			checkedNumbers: params.checkedNumbers,
			concurrency: DEFAULT_CONCURRENCY,
			stackQuerySupported: this.stackQuerySupported
		});
		return result.stackQuerySupported === !1 ? this.stackQuerySupported = !1 : this.stackQuerySupported === void 0 && result.stackQuerySupported === !0 && (this.stackQuerySupported = !0), result;
	}
	async loadPullRequestConnection(params) {
		let { repository, pullRequests, batchSize, concurrency, resource, fetchFirstPageBatch, fetchRemainingPages } = params;
		if (pullRequests.length === 0) return new Map();
		let keyFor = (number) => `${repository.owner}/${repository.name}#${number}`, firstPages = (await mapConcurrent(chunkItems(pullRequests.map((pullRequest) => pullRequest.number), batchSize), concurrency, fetchFirstPageBatch)).flat(), results = new Map(), paginated = [];
		for (let page of firstPages) page.nextCursor ? paginated.push({
			number: page.number,
			items: page.items,
			nextCursor: page.nextCursor
		}) : results.set(keyFor(page.number), page.items);
		if (paginated.length > 0) {
			let remaining = await mapConcurrent(paginated, concurrency, async ({ number, items, nextCursor }) => {
				try {
					let moreItems = await fetchRemainingPages(number, nextCursor);
					return [keyFor(number), [...items, ...moreItems]];
				} catch (error) {
					throw wrapPullRequestResourceError(resource, [number], error);
				}
			});
			for (let [key, items] of remaining) results.set(key, items);
		}
		return results;
	}
	async fetchChangedFilesBatch(repository, numbers) {
		let { query, variables } = buildBatchedPullRequestQuery({
			operationName: "findPullRequestsChangedFiles",
			repository,
			numbers,
			selection: "files(first: 100) { pageInfo { hasNextPage endCursor } nodes { path } }"
		}), data;
		try {
			data = await this.graphql(query, variables);
		} catch (error) {
			let failedNumbers = findErroredPullRequestNumbers(error, numbers);
			throw wrapPullRequestResourceError("changed files", failedNumbers.length > 0 ? failedNumbers : numbers, error);
		}
		return numbers.map((number, index) => {
			let files = data?.repository?.[`pr${index}`]?.files;
			if (!files) throw wrapPullRequestResourceError("changed files", [number], Error("Query returned no pull request file connection"));
			let items = (files.nodes ?? []).flatMap((file) => file?.path ? [file.path] : []);
			if (files.pageInfo.hasNextPage) {
				if (!files.pageInfo.endCursor) throw wrapPullRequestResourceError("changed files", [number], Error("Query returned no end cursor for the next pull request file page"));
				return {
					number,
					items,
					nextCursor: files.pageInfo.endCursor
				};
			}
			return {
				number,
				items
			};
		});
	}
	async loadChangedFiles(repository, pullRequests) {
		return this.loadPullRequestConnection({
			repository,
			pullRequests,
			batchSize: CHANGED_FILES_BATCH_SIZE,
			concurrency: this.changedFilesConcurrency,
			resource: "changed files",
			fetchFirstPageBatch: (chunk) => this.fetchChangedFilesBatch(repository, chunk),
			fetchRemainingPages: (number, nextCursor) => findGitHubPullRequestChangedFiles(this.graphql, {
				repository,
				number,
				initialCursor: nextCursor
			})
		});
	}
	async fetchLinkedIssuesBatch(repository, numbers, withIssueBody) {
		let { query, variables } = buildBatchedPullRequestQuery({
			operationName: "findPullRequestsLinkedIssues",
			repository,
			numbers,
			extraParams: ["$withIssueBody: Boolean!"],
			extraVariables: { withIssueBody },
			selection: `closingIssuesReferences(first: ${LINKED_ISSUES_PAGE_SIZE}) { pageInfo { hasNextPage endCursor } nodes { number title url body @include(if: $withIssueBody) createdAt closedAt repository { nameWithOwner } author { __typename login url } labels(first: ${LINKED_ISSUE_LABELS_LIMIT}) { nodes { name } } } }`
		}), data;
		try {
			data = await this.graphql(query, variables);
		} catch (error) {
			let recovered = recoverPartialLinkedIssuesData(error, (segment) => /^pr\d+$/.test(segment));
			if (recovered) data = recovered;
			else {
				let failedNumbers = findErroredPullRequestNumbers(error, numbers);
				throw wrapPullRequestResourceError("linked issues", failedNumbers.length > 0 ? failedNumbers : numbers, error);
			}
		}
		return numbers.map((number, index) => {
			let closingIssues = data?.repository?.[`pr${index}`]?.closingIssuesReferences;
			if (!closingIssues) throw wrapPullRequestResourceError("linked issues", [number], Error("Query returned no pull request closing issues connection"));
			let { issues: items, skippedCount } = extractNormalizedIssues(closingIssues.nodes);
			if (skippedCount > 0 && this.logger.warning(`Skipped ${skippedCount} inaccessible or incomplete linked issue${skippedCount === 1 ? "" : "s"} for pull request #${number}.`), closingIssues.pageInfo.hasNextPage) {
				if (!closingIssues.pageInfo.endCursor) throw wrapPullRequestResourceError("linked issues", [number], Error("Query returned no end cursor for the next pull request closing issues page"));
				return {
					number,
					items,
					nextCursor: closingIssues.pageInfo.endCursor
				};
			}
			return {
				number,
				items
			};
		});
	}
	async loadLinkedIssues(repository, pullRequests, withIssueBody) {
		return this.loadPullRequestConnection({
			repository,
			pullRequests,
			batchSize: LINKED_ISSUES_BATCH_SIZE,
			concurrency: DEFAULT_CONCURRENCY,
			resource: "linked issues",
			fetchFirstPageBatch: (chunk) => this.fetchLinkedIssuesBatch(repository, chunk, withIssueBody),
			fetchRemainingPages: (number, nextCursor) => findGitHubPullRequestLinkedIssues(this.graphql, {
				repository,
				number,
				withIssueBody,
				initialCursor: nextCursor,
				logger: this.logger
			})
		});
	}
	async findPullRequestChangedFiles(params) {
		return findGitHubPullRequestChangedFiles(this.graphql, params);
	}
	async getPullRequest({ repository, number }) {
		let response = await this.octokit.request("GET /repos/{owner}/{repo}/pulls/{pull_number}", {
			owner: repository.owner,
			repo: repository.name,
			pull_number: number
		});
		return validatePullRequestMetadata({
			label: `Pull request #${number}`,
			number,
			title: response.data.title,
			baseRefName: response.data.base?.ref,
			baseFieldLabel: "base branch",
			labels: response.data.labels
		});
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
		let discussionCategoryName = this.toDiscussionCategoryName(payload);
		return normalizeRelease((await this.octokit.request("POST /repos/{owner}/{repo}/releases", {
			owner: repository.owner,
			repo: repository.name,
			body: payload.body,
			draft: payload.draft,
			prerelease: payload.prerelease,
			make_latest: this.toMakeLatest(payload),
			...discussionCategoryName ? { discussion_category_name: discussionCategoryName } : {},
			name: payload.name,
			tag_name: payload.tag,
			target_commitish: payload.targetCommitish
		})).data);
	}
	async updateRelease({ repository, release, payload }) {
		let discussionCategoryName = this.toDiscussionCategoryName(payload);
		return normalizeRelease((await this.octokit.request("PATCH /repos/{owner}/{repo}/releases/{release_id}", {
			owner: repository.owner,
			repo: repository.name,
			release_id: Number(release.id),
			body: payload.body,
			draft: payload.draft,
			prerelease: payload.prerelease,
			make_latest: this.toMakeLatest(payload),
			...discussionCategoryName ? { discussion_category_name: discussionCategoryName } : {},
			...payload.name || release.name ? { name: payload.name || release.name || void 0 } : {},
			...payload.tag || release.tagName ? { tag_name: payload.tag || release.tagName } : {},
			...payload.targetCommitish ? { target_commitish: payload.targetCommitish } : {}
		})).data);
	}
	async uploadReleaseAssets(params) {
		await uploadGitHubReleaseAssets({
			...params,
			octokit: this.octokit,
			logger: this.logger
		});
	}
	toMakeLatest(payload) {
		return payload.prerelease ? "false" : payload.makeLatest === "legacy" ? "legacy" : payload.makeLatest ? "true" : "false";
	}
	toDiscussionCategoryName(payload) {
		let categoryName = payload.discussionCategoryName?.trim();
		if (categoryName && !payload.draft) return categoryName;
	}
	async getRepositoryConfig(request) {
		return fetchGitHubRepositoryConfig(this.octokit, request);
	}
}, createGitHubAdapter = (options) => new GitHubAdapter(options), unionnhaans1yoi4do$1 = [(data, ctx) => {
	switch (data) {
		case "error":
		case "ignore":
		case "warn": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"error\", \"ignore\" or \"warn\"");
}], unionnhaans1yoi4do = freeze({
	tApply: unionnhaans1yoi4do$1[0],
	allows: unionnhaans1yoi4do$1[0]
}), morph1h8oj3x0kxfkadR1 = type.errors, morph1h8oj3x0kxfkadR4 = unionnhaans1yoi4do, morph1h8oj3x0kxfkadAllows = (data) => domainahiy0c0rn7cmrAllows(data), morph1h8oj3x0kxfkadApply = (data, ctx) => domainahiy0c0rn7cmrAllows(data, ctx), morph1h8oj3x0kxfkadTransform = (data, ctx) => {
	let morphed1 = lowercaseString(data);
	if (morphed1 instanceof morph1h8oj3x0kxfkadR1) return addErrors(ctx, morphed1), data;
	let morphed2 = pipeApplied(ctx, morph1h8oj3x0kxfkadR4, morphed1);
	return ctx._errors !== void 0 && morphed2 === ctx._errors ? data : morphed2;
}, morph1h8oj3x0kxfkad = [
	morph1h8oj3x0kxfkadAllows,
	morph1h8oj3x0kxfkadApply,
	morph1h8oj3x0kxfkadTransform
], morph1h8oj3x0kxfkadNode = freeze({
	tfs: !0,
	tApply: morph1h8oj3x0kxfkad[1],
	tTransform: morph1h8oj3x0kxfkad[2],
	allows: morph1h8oj3x0kxfkad[0]
}), apply1h50d5w1il1ihl = (node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, create1qjpmal167q2ol = (make, parts, meta = unfrozenMeta) => {
	let rootApply = make(parts), validator = setPrototypeOf((data, pipedFromCtx, onFail) => rootApply(data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail), contextualValidatorPrototype);
	return validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault), validator.meta = meta, validator.allows = parts.allows, validator;
}, default1ndmbq80u6izbo = computeDefaultValueMorph("publish", create1qjpmal167q2ol(apply1h50d5w1il1ihl, union70lvwf156dqqyNode), !1, {
	alters: !0,
	ctxMorph: !0,
	tfs: !0
}), defaultm08bm20yowkl0 = computeDefaultValueMorph("if-no-files-found", create1qjpmal167q2ol((node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, morph1h8oj3x0kxfkadNode), "warn", {
	alters: !0,
	ctxMorph: !0,
	tfs: !0
}), intersection15e5taq178e88xR2 = { m: siteOf("required", "a string", "Unable to find a token. Please see input 'token'.") }, intersection15e5taq178e88xR7 = default1ndmbq80u6izbo, intersection15e5taq178e88xR9 = defaultm08bm20yowkl0, intersection15e5taq178e88xApply = (data, ctx) => data instanceof Object || Object(data) === data ? (!("config-name" in data) || typeof data["config-name"] == "string" || !!ctx?._e && !failsVal(ctx, data, "config-name", "domain", "a string")) && !failsIn(ctx, intersectionva77sf1b4nkweAllows, data, "token", ...missingTextOf(intersection15e5taq178e88xR2.m)) && optionall0rmd407ruvmzApply(data, ctx) && (!("discussion-category-name" in data) || typeof data["discussion-category-name"] == "string" || !!ctx?._e && !failsVal(ctx, data, "discussion-category-name", "domain", "a string")) && optionalj9fxvx0y3q7gkApply(data, ctx) && (!("prerelease-identifier" in data) || typeof data["prerelease-identifier"] == "string" || !!ctx?._e && !failsVal(ctx, data, "prerelease-identifier", "domain", "a string")) && optional1dey0ae06icf19Apply(data, ctx) && (!("commitish" in data) || typeof data.commitish == "string" || !!ctx?._e && !failsVal(ctx, data, "commitish", "domain", "a string")) && (!("header" in data) || typeof data.header == "string" || !!ctx?._e && !failsVal(ctx, data, "header", "domain", "a string")) && (!("footer" in data) || typeof data.footer == "string" || !!ctx?._e && !failsVal(ctx, data, "footer", "domain", "a string")) && (!("filter-by-range" in data) || typeof data["filter-by-range"] == "string" || !!ctx?._e && !failsVal(ctx, data, "filter-by-range", "domain", "a string")) && (!("from" in data) || typeof data.from == "string" || !!ctx?._e && !failsVal(ctx, data, "from", "domain", "a string")) && (!("name" in data) || typeof data.name == "string" || !!ctx?._e && !failsVal(ctx, data, "name", "domain", "a string")) && (!("tag" in data) || typeof data.tag == "string" || !!ctx?._e && !failsVal(ctx, data, "tag", "domain", "a string")) && (!("version" in data) || typeof data.version == "string" || !!ctx?._e && !failsVal(ctx, data, "version", "domain", "a string")) && optionalg6j5460at0usjApply(data, ctx) && (!("files" in data) || typeof data.files == "string" || !!ctx?._e && !failsVal(ctx, data, "files", "domain", "a string")) && optionalnaznd51xceb2jApply(data, ctx) && optional1fwzlle1rytr73Apply(data, ctx) : !failsWith(ctx, data, "domain", "an object"), optionall0rmd407ruvmzApply = (data, ctx) => {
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
}, optionalnaznd51xceb2jApply = (data, ctx) => {
	if ("if-no-files-found" in data) {
		if (ctx.path.push("if-no-files-found"), transformsValid(ctx) && morph1h8oj3x0kxfkadAllows(data["if-no-files-found"], ctx)) transformedInApply(ctx, morph1h8oj3x0kxfkadTransform(data["if-no-files-found"], ctx));
		else if (!morph1h8oj3x0kxfkadApply(data["if-no-files-found"], ctx)) return ctx.path.pop(), !1;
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
}, intersection15e5taq178e88x = [
	(data) => !(!(data instanceof Object || Object(data) === data) || "config-name" in data && typeof data["config-name"] != "string" || !intersectionva77sf1b4nkweAllows(data.token) || "latest" in data && !union1k1fv9g0ordwelAllows(data.latest) || "discussion-category-name" in data && typeof data["discussion-category-name"] != "string" || "prerelease" in data && !union70lvwf156dqqyAllows(data.prerelease) || "prerelease-identifier" in data && typeof data["prerelease-identifier"] != "string" || "include-pre-releases" in data && !union70lvwf156dqqyAllows(data["include-pre-releases"]) || "commitish" in data && typeof data.commitish != "string" || "header" in data && typeof data.header != "string" || "footer" in data && typeof data.footer != "string" || "filter-by-range" in data && typeof data["filter-by-range"] != "string" || "from" in data && typeof data.from != "string" || "name" in data && typeof data.name != "string" || "tag" in data && typeof data.tag != "string" || "version" in data && typeof data.version != "string" || "publish" in data && !union70lvwf156dqqyAllows(data.publish) || "files" in data && typeof data.files != "string" || "if-no-files-found" in data && !morph1h8oj3x0kxfkadAllows(data["if-no-files-found"]) || "dry-run" in data && !union70lvwf156dqqyAllows(data["dry-run"])),
	intersection15e5taq178e88xApply,
	(data, ctx) => {
		let errN = ctx.errN, out = data, value0 = data.latest, transformed0 = value0;
		"latest" in data && (ctx.path.push("latest"), transformed0 = union1k1fv9g0ordwelTransform(value0, ctx), ctx.path.pop()), Object.is(transformed0, value0) || (out = copyOf(data), setOwnValue(out, "latest", transformed0));
		let value1 = data.prerelease, transformed1 = value1;
		"prerelease" in data && (ctx.path.push("prerelease"), transformed1 = union70lvwf156dqqyTransform(value1, ctx), ctx.path.pop()), Object.is(transformed1, value1) || (out === data && (out = copyOf(data)), setOwnValue(out, "prerelease", transformed1));
		let value2 = data["include-pre-releases"], transformed2 = value2;
		"include-pre-releases" in data && (ctx.path.push("include-pre-releases"), transformed2 = union70lvwf156dqqyTransform(value2, ctx), ctx.path.pop()), Object.is(transformed2, value2) || (out === data && (out = copyOf(data)), setOwnValue(out, "include-pre-releases", transformed2));
		let value3 = data.publish, transformed3 = value3;
		"publish" in data && (ctx.path.push("publish"), transformed3 = union70lvwf156dqqyTransform(value3, ctx), ctx.path.pop()), Object.is(transformed3, value3) || (out === data && (out = copyOf(data)), setOwnValue(out, "publish", transformed3));
		let value4 = data["if-no-files-found"], transformed4 = value4;
		"if-no-files-found" in data && (ctx.path.push("if-no-files-found"), transformed4 = morph1h8oj3x0kxfkadTransform(value4, ctx), ctx.path.pop()), Object.is(transformed4, value4) || (out === data && (out = copyOf(data)), setOwnValue(out, "if-no-files-found", transformed4));
		let value5 = data["dry-run"], transformed5 = value5;
		if ("dry-run" in data && (ctx.path.push("dry-run"), transformed5 = union70lvwf156dqqyTransform(value5, ctx), ctx.path.pop()), Object.is(transformed5, value5) || (out === data && (out = copyOf(data)), setOwnValue(out, "dry-run", transformed5)), ctx.errN > errN) return data;
		if ("config-name" in data || (out === data && (out = copyOf(data)), out["config-name"] = "release-drafter.yml"), !("publish" in data)) {
			out === data && (out = copyOf(data));
			let defaulted = intersection15e5taq178e88xR7(out, ctx);
			defaulted !== out && addMorphErrs(ctx, defaulted);
		}
		if (!("if-no-files-found" in data)) {
			out === data && (out = copyOf(data));
			let defaulted = intersection15e5taq178e88xR9(out, ctx);
			defaulted !== out && addMorphErrs(ctx, defaulted);
		}
		return ctx.errN > errN ? data : (out !== data && keepOwn(out, data, "config-name", "token", "latest", "discussion-category-name", "prerelease", "prerelease-identifier", "include-pre-releases", "commitish", "header", "footer", "filter-by-range", "from", "name", "tag", "version", "publish", "files", "if-no-files-found", "dry-run"), out);
	}
], intersection15e5taq178e88xNode = freeze({
	tfs: !0,
	tApply: intersection15e5taq178e88x[1],
	tTransform: intersection15e5taq178e88x[2],
	allows: intersection15e5taq178e88x[0]
}), created1 = create1qlp00v14uo0jp((node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, intersection15e5taq178e88xNode), actionInputSchema = ((p0, p1, p2, p3) => (checkFacts(describeShape(p0), "an object with keys config-name, token"), checkInput(p0["config-name"], "string = 'release-drafter.yml'"), checkDigest(p1, "uj7l3sfgmv"), created1))(sharedActionInputDefinition, commonConfigDefinition, actionBooleanSchema, actionLatestSchema), actionInputNames = defineActionInputNames()([
	"config-name",
	"token",
	"name",
	"tag",
	"version",
	"from",
	"publish",
	"latest",
	"discussion-category-name",
	"prerelease",
	"prerelease-identifier",
	"include-pre-releases",
	"commitish",
	"header",
	"footer",
	"dry-run",
	"filter-by-range",
	"files",
	"if-no-files-found"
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
	"labels",
	"pull_requests"
], getConfig = async (configName, token) => getReleaseDrafterConfig(configName, context, token), defaultAdapter, getGitHubAdapter = (token, octokit, factory = createGitHubAdapter) => {
	if (octokit || factory !== createGitHubAdapter) return factory(getGitHubAdapterOptions(token, octokit));
	let sharedOctokit = getGitHubOctokit(token), options = getGitHubAdapterOptions(token, sharedOctokit), key = getGitHubClientCacheKey(options);
	return defaultAdapter?.key !== key && (defaultAdapter = {
		key,
		adapter: factory(options)
	}), defaultAdapter.adapter;
}, setActionOutput = ({ release, releasePayload, labels, pullRequests }) => {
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
		labels: JSON.stringify(labels),
		pull_requests: JSON.stringify(pullRequests)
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
		}), adapter = getGitHubAdapter(input.token), repository = getRepository(), releaseInput = toReleaseInput(input), assets = await resolveReleaseAssets(parseFilePatterns(input.files), input["if-no-files-found"], { logger: actionLogger });
		setActionOutput(await draftRelease({
			adapter,
			config,
			input: releaseInput,
			logger: actionLogger,
			repository,
			...assets.size > 0 ? { assets } : {}
		}));
	} catch (error) {
		setFailed(formatErrorMessage(error));
	}
}();
export {};
