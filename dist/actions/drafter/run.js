import { A as union1k1fv9g0ordwelTransform, Dt as info, F as union70lvwf156dqqyTransform, G as describeShape, J as failsIn, M as union70lvwf156dqqyAllows, N as union70lvwf156dqqyApply, O as union1k1fv9g0ordwelAllows, Ot as setFailed, P as union70lvwf156dqqyNode, Q as freeze, R as applyNodeErrors, S as commonConfigDefinition, St as transformsValid, T as create1qlp00v14uo0jp, U as checkInput, V as checkFacts, Z as failsWith, _t as setOwnValue, a as sharedActionInputDefinition, c as readActionInputs, ct as addMorphErrs, d as getGitHubAdapter, et as siteOf, f as getRepository, ft as failsVal, gt as runtimeConfig, ht as missingTextOf, i as resolveActionToken, k as union1k1fv9g0ordwelApply, l as writeActionOutputs, lt as computeDefaultValueMorph, m as escapeStringRegexp, o as intersectionva77sf1b4nkweAllows, p as noopLogger, pt as keepOwn, s as defineActionInputNames, st as Traversal, u as actionLogger, ut as copyOf, wt as context, x as booleanOrStringBoolSchema, xt as transformedInApply } from "../../chunks/config.js";
import { C as changeDate, D as commitAuthors, E as commitAuthorKey, O as splitCommitMessage, S as needsPullRequestChangedFiles, T as changeTitle, _ as evaluateCategories, a as COERCE, b as getVersionResolverCategories, c as PRERELEASE_LOOSE, d as formatFullVersion, f as parse, g as create1qjpmal167q2ol, i as satisfies, l as compareIdentifiers, m as tryParse$1, n as mergeInputAndConfig, o as COERCE_FULL, p as safeRegex, r as normalizeRange, s as PRERELEASE, t as getReleaseDrafterConfig, u as formatComparableVersion, v as filterChangesByPreCategories, w as changeForCategory, y as getChangelogCategories } from "../../chunks/get-release-drafter-config.js";
// node_modules/verkit/dist/version-Co1j9Tpq.js
var COERCE_EXACT = safeRegex(COERCE);
var COERCE_FULL_EXACT = safeRegex(COERCE_FULL);
var PRERELEASE_EXACT = safeRegex(`^${PRERELEASE}$`);
var PRERELEASE_LOOSE_EXACT = safeRegex(`^${PRERELEASE_LOOSE}$`);
function normalize(version, options = {}) {
	const parsed = tryParse$1(version, options);
	return parsed ? formatComparableVersion(parsed) : null;
}
function coerce(value, options = {}) {
	if (typeof value === "object") return value;
	const input = typeof value === "number" ? String(value) : value;
	let match = null;
	if (options.rtl) {
		const source = options.includePrerelease ? COERCE_FULL : COERCE;
		const expression = safeRegex(source, "g");
		let next;
		while ((next = expression.exec(input)) && (!match || match.index + match[0].length !== input.length)) {
			if (!match || next.index + next[0].length !== match.index + match[0].length) match = next;
			expression.lastIndex = next.index + next[1].length + next[2].length;
		}
	} else match = (options.includePrerelease ? COERCE_FULL_EXACT : COERCE_EXACT).exec(input);
	if (!match) return null;
	const major = match[2];
	const minor = match[3] || "0";
	const patch = match[4] || "0";
	const prerelease = options.includePrerelease && match[5] ? `-${match[5]}` : "";
	const build = options.includePrerelease && match[6] ? `+${match[6]}` : "";
	return tryParse$1(`${major}.${minor}.${patch}${prerelease}${build}`, options);
}
function isPrereleasePrefix(prerelease, identifier) {
	const identifiers = identifier.split(".");
	return identifiers.length <= prerelease.length && identifiers.every((part, index) => compareIdentifiers(prerelease[index], part) === 0);
}
function incrementPrerelease(version, identifier, identifierBase) {
	const base = Number(identifierBase) ? 1 : 0;
	let prerelease = version.prerelease;
	if (prerelease?.length) {
		let foundNumeric = false;
		for (let index = prerelease.length - 1; index >= 0; index--) if (typeof prerelease[index] === "number") {
			prerelease[index] = Number(prerelease[index]) + 1;
			foundNumeric = true;
			break;
		}
		if (!foundNumeric) {
			if (identifier === prerelease.join(".") && identifierBase === false) throw new Error("invalid increment argument: identifier already exists");
			prerelease.push(base);
		}
	} else {
		prerelease = [base];
		version.prerelease = prerelease;
	}
	if (!identifier) return;
	const reset = identifierBase === false ? [identifier] : [identifier, base];
	if (isPrereleasePrefix(prerelease, identifier)) {
		const next = prerelease[identifier.split(".").length];
		if (Number.isNaN(Number(next))) version.prerelease = reset;
	} else version.prerelease = reset;
}
function incrementMutable(version, release, identifier, identifierBase) {
	switch (release) {
		case "premajor":
			version.prerelease = void 0;
			version.patch = 0;
			version.minor = 0;
			version.major++;
			incrementPrerelease(version, identifier, identifierBase);
			break;
		case "preminor":
			version.prerelease = void 0;
			version.patch = 0;
			version.minor++;
			incrementPrerelease(version, identifier, identifierBase);
			break;
		case "prepatch":
			version.prerelease = void 0;
			incrementMutable(version, "patch", identifier, identifierBase);
			incrementPrerelease(version, identifier, identifierBase);
			break;
		case "prerelease":
			if (!version.prerelease?.length) incrementMutable(version, "patch", identifier, identifierBase);
			incrementPrerelease(version, identifier, identifierBase);
			break;
		case "release":
			if (!version.prerelease?.length) throw new Error(`version ${formatFullVersion(version)} is not a prerelease`);
			version.prerelease = void 0;
			break;
		case "major":
			if (version.minor !== 0 || version.patch !== 0 || !version.prerelease?.length) version.major++;
			version.minor = 0;
			version.patch = 0;
			version.prerelease = void 0;
			break;
		case "minor":
			if (version.patch !== 0 || !version.prerelease?.length) version.minor++;
			version.patch = 0;
			version.prerelease = void 0;
			break;
		case "patch":
			if (!version.prerelease?.length) version.patch++;
			version.prerelease = void 0;
			break;
		/* v8 ignore next */
		case "pre":
			incrementPrerelease(version, identifier, identifierBase);
			break;
		default: throw new Error(`invalid increment argument: ${release}`);
	}
}
function incrementParsedVersion(parsed, release, identifier, identifierBase, loose = false) {
	if (release.startsWith("pre")) {
		if (!identifier && identifierBase === false) throw new Error("invalid increment argument: identifier is empty");
		if (identifier) {
			const expression = loose ? PRERELEASE_LOOSE_EXACT : PRERELEASE_EXACT;
			const match = `-${identifier}`.match(expression);
			if (!match || match[1] !== identifier) throw new Error(`invalid identifier: ${identifier}`);
		}
	}
	const mutable = {
		build: parsed.build ? [...parsed.build] : void 0,
		major: parsed.major,
		minor: parsed.minor,
		patch: parsed.patch,
		prerelease: parsed.prerelease ? [...parsed.prerelease] : void 0
	};
	incrementMutable(mutable, release, identifier, identifierBase);
	return formatComparableVersion(mutable);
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
	const parsed = tryParse$1(version, options);
	return parsed ? [...parsed.prerelease || []] : null;
}
// packages/core/src/release/categorize-changes.ts
var categorizeChanges = (params) => {
	const { changes, config } = params;
	const changelogCategories = getChangelogCategories(config.categories);
	const categorizedChanges = changelogCategories.map((category) => ({
		...category,
		changes: []
	}));
	const uncategorizedChanges = [];
	for (const change of changes) {
		const evaluation = evaluateCategories(changeForCategory(change), config.categories);
		if (!evaluation.included) continue;
		if (evaluation.changelogCategories.length === 0) {
			uncategorizedChanges.push(change);
			continue;
		}
		for (const matchedCategory of evaluation.changelogCategories) {
			const index = changelogCategories.indexOf(matchedCategory);
			if (index !== -1) categorizedChanges[index].changes.push(change);
		}
	}
	return [uncategorizedChanges, categorizedChanges];
};
// packages/core/src/release/render-template/select-section.ts
var parseHeading = (line) => {
	const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|[ \t]*)$/.exec(line);
	if (!match) return void 0;
	return {
		depth: match[1].length,
		text: (match[2] ?? "").replace(/(?:^|[ \t]+)#+[ \t]*$/, "").trim()
	};
};
/** Selects the first matching hash-style section, preserving its raw contents and line endings. */
var selectSection = (input, selector) => {
	const selected = parseHeading(selector);
	if (!selected?.text) throw new Error("Section selectors must be nonempty hash-style headings, such as ## Release information");
	let start;
	let fence;
	let inComment = false;
	for (const match of input.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)) {
		const line = match[0].replace(/(?:\r\n|\r|\n)$/, "");
		const fenceMatch = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
		if (fence) {
			if (fenceMatch && fenceMatch[1][0] === fence.character && fenceMatch[1].length >= fence.length && /^[ \t]*$/.test(fenceMatch[2])) fence = void 0;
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
			while (offset < line.length) {
				const marker = inComment ? "-->" : "<!--";
				const index = line.indexOf(marker, offset);
				if (index === -1) break;
				inComment = !inComment;
				offset = index + marker.length;
			}
			continue;
		}
		const heading = parseHeading(line);
		if (!heading) continue;
		if (start !== void 0 && heading.depth <= selected.depth) return input.slice(start, match.index);
		if (start === void 0 && heading.depth === selected.depth && heading.text === selected.text) start = match.index + match[0].length;
	}
	return start === void 0 ? void 0 : input.slice(start);
};
// packages/core/src/release/render-template/util/charCode.ts
var CharCode = /* @__PURE__ */ function(CharCode) {
	CharCode[CharCode["Backslash"] = 92] = "Backslash";
	CharCode[CharCode["Tab"] = 9] = "Tab";
	CharCode[CharCode["LineFeed"] = 10] = "LineFeed";
	CharCode[CharCode["CarriageReturn"] = 13] = "CarriageReturn";
	CharCode[CharCode["Space"] = 32] = "Space";
	CharCode[CharCode["Ampersand"] = 38] = "Ampersand";
	CharCode[CharCode["DollarSign"] = 36] = "DollarSign";
	CharCode[CharCode["Digit0"] = 48] = "Digit0";
	CharCode[CharCode["Digit1"] = 49] = "Digit1";
	CharCode[CharCode["Digit2"] = 50] = "Digit2";
	CharCode[CharCode["Digit3"] = 51] = "Digit3";
	CharCode[CharCode["Digit4"] = 52] = "Digit4";
	CharCode[CharCode["Digit5"] = 53] = "Digit5";
	CharCode[CharCode["Digit6"] = 54] = "Digit6";
	CharCode[CharCode["Digit7"] = 55] = "Digit7";
	CharCode[CharCode["Digit8"] = 56] = "Digit8";
	CharCode[CharCode["Digit9"] = 57] = "Digit9";
	CharCode[CharCode["A"] = 65] = "A";
	CharCode[CharCode["E"] = 69] = "E";
	CharCode[CharCode["L"] = 76] = "L";
	CharCode[CharCode["U"] = 85] = "U";
	CharCode[CharCode["a"] = 97] = "a";
	CharCode[CharCode["l"] = 108] = "l";
	CharCode[CharCode["n"] = 110] = "n";
	CharCode[CharCode["t"] = 116] = "t";
	CharCode[CharCode["u"] = 117] = "u";
	return CharCode;
}({});
// packages/core/src/release/render-template/util/search.ts
function containsUppercaseCharacter(target) {
	if (!target) return false;
	return target.toLowerCase() !== target;
}
function buildReplaceStringWithCasePreserved(matches, pattern) {
	if (matches && matches[0] !== "") {
		const containsHyphens = validateSpecificSpecialCharacter(matches, pattern, "-");
		const containsUnderscores = validateSpecificSpecialCharacter(matches, pattern, "_");
		if (containsHyphens && !containsUnderscores) return buildReplaceStringForSpecificSpecialCharacter(matches, pattern, "-");
		else if (!containsHyphens && containsUnderscores) return buildReplaceStringForSpecificSpecialCharacter(matches, pattern, "_");
		if (matches[0].toUpperCase() === matches[0]) return pattern.toUpperCase();
		else if (matches[0].toLowerCase() === matches[0]) return pattern.toLowerCase();
		else if (containsUppercaseCharacter(matches[0][0]) && pattern.length > 0) return pattern[0].toUpperCase() + pattern.substring(1);
		else if (matches[0][0].toUpperCase() !== matches[0][0] && pattern.length > 0) return pattern[0].toLowerCase() + pattern.substring(1);
		else return pattern;
	} else return pattern;
}
function validateSpecificSpecialCharacter(matches, pattern, specialCharacter) {
	return matches[0].indexOf(specialCharacter) !== -1 && pattern.indexOf(specialCharacter) !== -1 && matches[0].split(specialCharacter).length === pattern.split(specialCharacter).length;
}
function buildReplaceStringForSpecificSpecialCharacter(matches, pattern, specialCharacter) {
	const splitPatternAtSpecialCharacter = pattern.split(specialCharacter);
	const splitMatchAtSpecialCharacter = matches[0].split(specialCharacter);
	let replaceString = "";
	splitPatternAtSpecialCharacter.forEach((splitValue, index) => {
		replaceString += buildReplaceStringWithCasePreserved([splitMatchAtSpecialCharacter[index]], splitValue) + specialCharacter;
	});
	return replaceString.slice(0, -1);
}
// packages/core/src/release/render-template/util/replacePattern.ts
/**
* Assigned when the replace pattern is entirely static.
*/
var StaticValueReplacePattern = class {
	staticValue;
	kind = 0;
	constructor(staticValue) {
		this.staticValue = staticValue;
	}
};
/**
* Assigned when the replace pattern has replacement patterns.
*/
var DynamicPiecesReplacePattern = class {
	pieces;
	kind = 1;
	constructor(pieces) {
		this.pieces = pieces;
	}
};
var ReplacePattern = class ReplacePattern {
	static fromStaticValue(value) {
		return new ReplacePattern([ReplacePiece.staticValue(value)]);
	}
	_state;
	get hasReplacementPatterns() {
		return this._state.kind === 1;
	}
	constructor(pieces) {
		if (!pieces || pieces.length === 0) this._state = new StaticValueReplacePattern("");
		else if (pieces.length === 1 && pieces[0].staticValue !== null) this._state = new StaticValueReplacePattern(pieces[0].staticValue);
		else this._state = new DynamicPiecesReplacePattern(pieces);
	}
	buildReplaceString(matches, preserveCase) {
		if (this._state.kind === 0) {
			if (preserveCase) return buildReplaceStringWithCasePreserved(matches, this._state.staticValue);
			else return this._state.staticValue;
		}
		let result = "";
		for (let i = 0, len = this._state.pieces.length; i < len; i++) {
			const piece = this._state.pieces[i];
			if (piece.staticValue !== null) {
				result += piece.staticValue;
				continue;
			}
			let match = ReplacePattern._substitute(piece.matchIndex, matches);
			if (piece.caseOps !== null && piece.caseOps.length > 0) {
				const repl = [];
				const lenOps = piece.caseOps.length;
				let opIdx = 0;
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
							repl.push(match[idx].toUpperCase());
							opIdx++;
							break;
						case "L":
							repl.push(match[idx].toLowerCase());
							break;
						case "l":
							repl.push(match[idx].toLowerCase());
							opIdx++;
							break;
						case "E":
							repl.push(match.slice(idx));
							idx = len;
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
		while (matchIndex > 0) {
			if (matchIndex < matches.length) return (matches[matchIndex] || "") + remainder;
			remainder = String(matchIndex % 10) + remainder;
			matchIndex = Math.floor(matchIndex / 10);
		}
		return `$${remainder}`;
	}
};
/**
* A replace piece can either be a static string or an index to a specific match.
*/
var ReplacePiece = class ReplacePiece {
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
		this.staticValue = staticValue;
		this.matchIndex = matchIndex;
		if (!caseOps || caseOps.length === 0) this.caseOps = null;
		else this.caseOps = caseOps.slice(0);
	}
};
var ReplacePieceBuilder = class {
	_source;
	_lastCharIndex;
	_result;
	_resultLen;
	_currentStaticPiece;
	constructor(source) {
		this._source = source;
		this._lastCharIndex = 0;
		this._result = [];
		this._resultLen = 0;
		this._currentStaticPiece = "";
	}
	emitUnchanged(toCharIndex) {
		this._emitStatic(this._source.substring(this._lastCharIndex, toCharIndex));
		this._lastCharIndex = toCharIndex;
	}
	emitStatic(value, toCharIndex) {
		this._emitStatic(value);
		this._lastCharIndex = toCharIndex;
	}
	_emitStatic(value) {
		if (value.length === 0) return;
		this._currentStaticPiece += value;
	}
	emitMatchIndex(index, toCharIndex, caseOps) {
		if (this._currentStaticPiece.length !== 0) {
			this._result[this._resultLen++] = ReplacePiece.staticValue(this._currentStaticPiece);
			this._currentStaticPiece = "";
		}
		this._result[this._resultLen++] = ReplacePiece.caseOps(index, caseOps);
		this._lastCharIndex = toCharIndex;
	}
	finalize() {
		this.emitUnchanged(this._source.length);
		if (this._currentStaticPiece.length !== 0) {
			this._result[this._resultLen++] = ReplacePiece.staticValue(this._currentStaticPiece);
			this._currentStaticPiece = "";
		}
		return new ReplacePattern(this._result);
	}
};
/**
* \n			=> inserts a LF
* \t		  => inserts a TAB
* \\			=> inserts a "\\".
* \u			=> upper-cases one character in a match.
* \U			=> upper-cases ALL remaining characters in a match.
* \l			=> lower-cases one character in a match.
* \L			=> lower-cases ALL remaining characters in a match.
* \E			=> ends a \U or \L case-change sequence.
* $$			=> inserts a "$".
* $& and $0	=> inserts the matched substring.
* $n			=> Where n is a non-negative integer lesser than 100, inserts the nth parenthesized submatch string
* everything else stays untouched
*
* Also see https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/replace#Specifying_a_string_as_a_parameter
*/
function parseReplaceString(replaceString) {
	if (!replaceString || replaceString.length === 0) return new ReplacePattern(null);
	const caseOps = [];
	const result = new ReplacePieceBuilder(replaceString);
	for (let i = 0, len = replaceString.length; i < len; i++) {
		const chCode = replaceString.charCodeAt(i);
		if (chCode === CharCode.Backslash) {
			i++;
			if (i >= len) break;
			const nextChCode = replaceString.charCodeAt(i);
			switch (nextChCode) {
				case CharCode.Backslash:
					result.emitUnchanged(i - 1);
					result.emitStatic("\\", i + 1);
					break;
				case CharCode.n:
					result.emitUnchanged(i - 1);
					result.emitStatic("\n", i + 1);
					break;
				case CharCode.t:
					result.emitUnchanged(i - 1);
					result.emitStatic("	", i + 1);
					break;
				case CharCode.u:
				case CharCode.U:
				case CharCode.l:
				case CharCode.L:
				case CharCode.E:
					result.emitUnchanged(i - 1);
					result.emitStatic("", i + 1);
					caseOps.push(String.fromCharCode(nextChCode));
			}
			continue;
		}
		if (chCode === CharCode.DollarSign) {
			i++;
			if (i >= len) break;
			const nextChCode = replaceString.charCodeAt(i);
			if (nextChCode === CharCode.DollarSign) {
				result.emitUnchanged(i - 1);
				result.emitStatic("$", i + 1);
				continue;
			}
			if (nextChCode === CharCode.Digit0 || nextChCode === CharCode.Ampersand) {
				result.emitUnchanged(i - 1);
				result.emitMatchIndex(0, i + 1, caseOps);
				caseOps.length = 0;
				continue;
			}
			if (CharCode.Digit1 <= nextChCode && nextChCode <= CharCode.Digit9) {
				let matchIndex = nextChCode - CharCode.Digit0;
				if (i + 1 < len) {
					const nextNextChCode = replaceString.charCodeAt(i + 1);
					if (CharCode.Digit0 <= nextNextChCode && nextNextChCode <= CharCode.Digit9) {
						i++;
						matchIndex = matchIndex * 10 + (nextNextChCode - CharCode.Digit0);
						result.emitUnchanged(i - 2);
						result.emitMatchIndex(matchIndex, i + 1, caseOps);
						caseOps.length = 0;
						continue;
					}
				}
				result.emitUnchanged(i - 1);
				result.emitMatchIndex(matchIndex, i + 1, caseOps);
				caseOps.length = 0;
			}
		}
	}
	return result.finalize();
}
// packages/core/src/release/render-template/apply-replacers.ts
var searchCache = /* @__PURE__ */ new WeakMap();
var getSearch = (search) => {
	const cached = searchCache.get(search);
	if (cached?.source === search.source && cached.flags === search.flags) return cached;
	const compiled = new RegExp(search);
	searchCache.set(search, compiled);
	return compiled;
};
var getReplaceMatches = (args) => {
	const lastArg = args[args.length - 1];
	const hasGroups = typeof lastArg === "object" && lastArg !== null;
	const matchCount = args.length - (hasGroups ? 3 : 2);
	return args.slice(0, matchCount);
};
/** Applies the selected target's replacers in configuration order using the shared replacement syntax. */
var applyReplacers = (input, replacers = [], target = "global") => {
	for (const replacer of replacers) {
		if ((replacer.target ?? "global") !== target) continue;
		if (replacer.section !== void 0) {
			input = selectSection(input, replacer.section) ?? (replacer["not-found"] === "empty" ? "" : input);
			continue;
		}
		const replacePattern = parseReplaceString(replacer.replace);
		const search = getSearch(replacer.search);
		search.lastIndex = 0;
		let matched = false;
		input = input.replace(search, (...args) => {
			matched = true;
			const matches = getReplaceMatches(args);
			return replacePattern.buildReplaceString(matches);
		});
		if (!matched && replacer["not-found"] === "empty") input = "";
	}
	return input;
};
// packages/core/src/release/render-template/render-template.ts
/**
* replaces all uppercase dollar templates with their string representation from object
* if replacement is undefined in object the dollar template string is left untouched
*/
var renderTemplate = (params) => {
	const { template, object, replacers } = params;
	const input = template.replace(/(\$[A-Z_]+)/g, (_, k) => {
		let result;
		const isValidKey = (key) => key in object && object[key] !== void 0 && object[key] !== null;
		if (!isValidKey(k)) result = k;
		else if (typeof object[k] === "object") {
			const nested = object[k];
			result = renderTemplate({
				template: nested.template,
				object: nested
			});
		} else result = `${object[k]}`;
		return result;
	});
	return applyReplacers(input, replacers);
};
// packages/core/src/release/generate-contributors-sentence.ts
var botSuffix = "[bot]";
var pullRequestKey = (pullRequest) => `${pullRequest.baseRepository}#${pullRequest.number}`;
var normalizeLogin = (login, isBot = false) => isBot && !login.endsWith(botSuffix) ? `${login}${botSuffix}` : login;
var renderAuthorMention = (contributor, serverUrl) => {
	if ("name" in contributor) return contributor.name;
	const botUrl = contributor.login.endsWith(botSuffix) ? contributor.url ?? `${serverUrl.replace(/\/$/, "")}/apps/${contributor.login.slice(0, -5)}` : void 0;
	if (botUrl) return `[@${contributor.login}](${botUrl})`;
	return `@${contributor.login}`;
};
var generateContributorsSentence = (params) => {
	const { commits, changes, config, serverUrl } = params;
	const includedChanges = filterChangesByPreCategories(changes, config.categories);
	return generateAuthorsSentence({
		commits,
		pullRequests: includedChanges.flatMap((change) => change.type === "pull-request" ? [change.pullRequest] : []),
		directCommits: includedChanges.flatMap((change) => change.type === "commit" ? [change.commit] : []),
		serverUrl,
		excludeContributors: config["exclude-contributors"],
		noAuthorsTemplate: config["no-contributors-template"]
	});
};
var generateAuthorsSentence = (params) => {
	const { commits, pullRequests, directCommits = [] } = params;
	const includedPullRequestKeys = new Set(pullRequests.map(pullRequestKey));
	const includedMergeCommitOids = new Set(pullRequests.flatMap((pullRequest) => pullRequest.mergeCommitOid ? [pullRequest.mergeCommitOid] : []));
	const contributors = /* @__PURE__ */ new Map();
	const pullRequestAuthorLogins = /* @__PURE__ */ new Set();
	const addAuthor = (author) => {
		if (params.excludeBots && (author?.type === "Bot" || author?.login?.endsWith(botSuffix))) return;
		if (author?.login) {
			const isBot = author.type === "Bot";
			const login = normalizeLogin(author.login, isBot);
			contributors.set(`login:${login}`, {
				login,
				url: author.url,
				isBot
			});
		} else if (author?.name) contributors.set(author.email ? `email:${author.email.toLowerCase()}` : `name:${author.name}`, {
			name: author.name,
			url: author.url
		});
	};
	for (const commit of commits) {
		if (!includedMergeCommitOids.has(commit.oid) && !commit.associatedPullRequests?.some((pullRequest) => pullRequest && includedPullRequestKeys.has(pullRequestKey(pullRequest)))) continue;
		for (const author of commit.authors ?? (commit.author ? [commit.author] : [])) addAuthor(author);
	}
	for (const commit of directCommits) for (const author of commitAuthors(commit)) addAuthor(author);
	for (const pullRequest of pullRequests) if (pullRequest.author) {
		const isBot = pullRequest.author.type === "Bot";
		const login = normalizeLogin(pullRequest.author.login, isBot);
		pullRequestAuthorLogins.add(login);
		contributors.set(`login:${login}`, {
			login,
			url: pullRequest.author.url,
			isBot
		});
	}
	const sortedContributors = [...contributors.values()].filter((contributor) => !(params.excludeContributors ?? []).some((excluded) => "name" in contributor ? excluded === contributor.name : excluded === contributor.login || `${excluded}${botSuffix}` === contributor.login)).sort((a, b) => {
		const aIsPullRequestAuthor = "login" in a && pullRequestAuthorLogins.has(a.login);
		if (aIsPullRequestAuthor !== ("login" in b && pullRequestAuthorLogins.has(b.login))) return aIsPullRequestAuthor ? -1 : 1;
		const aIsBot = "login" in a && (a.isBot || a.login.endsWith(botSuffix));
		if (aIsBot !== ("login" in b && (b.isBot || b.login.endsWith(botSuffix)))) return aIsBot ? 1 : -1;
		const aName = "name" in a ? a.name : a.login;
		const bName = "name" in b ? b.name : b.login;
		return aName.localeCompare(bName);
	});
	if (sortedContributors.length === 0) return params.noAuthorsTemplate ?? "";
	if (params.authorTemplate !== void 0) {
		const authorTemplate = params.authorTemplate;
		const authors = sortedContributors.map((contributor) => {
			const author = "name" in contributor ? contributor.name : contributor.login;
			return renderTemplate({
				template: authorTemplate,
				object: {
					$AUTHOR: author,
					$AUTHOR_MENTION: renderAuthorMention(contributor, params.serverUrl),
					$AUTHOR_URL: contributor.url ?? ""
				}
			});
		});
		const separator = params.authorsSeparator ?? ", ";
		if (params.authorsFinalSeparator !== void 0 && authors.length > 1) return `${authors.slice(0, -1).join(separator)}${params.authorsFinalSeparator}${authors.at(-1)}`;
		return authors.join(separator);
	}
	const mentions = sortedContributors.map((contributor) => renderAuthorMention(contributor, params.serverUrl));
	if (mentions.length > 1) return `${mentions.slice(0, -1).join(", ")} and ${mentions.slice(-1).join("")}`;
	return mentions[0];
};
var generateNewContributorsList = (params) => {
	const { changes, newContributorLogins, newCommitContributors = [], config } = params;
	const includedChanges = filterChangesByPreCategories(changes, config.categories);
	const firstChangeByContributor = /* @__PURE__ */ new Map();
	const newCommitContributorKeys = new Set(newCommitContributors.flatMap((author) => {
		const key = commitAuthorKey(author);
		return key ? [key] : [];
	}));
	for (const change of includedChanges) {
		const author = change.type === "pull-request" ? change.pullRequest.author : change.commit.author;
		if (!author) continue;
		const key = commitAuthorKey(author);
		if (!key) continue;
		if (!(change.type === "pull-request" ? Boolean(author.login && newContributorLogins.has(author.login)) : newCommitContributorKeys.has(key))) continue;
		const identity = author.login ?? ("name" in author ? author.name : void 0);
		if (identity && config["exclude-contributors"].includes(identity)) continue;
		const previous = firstChangeByContributor.get(key);
		if (!previous || (changeDate(change) ?? "") < (changeDate(previous.change) ?? "")) firstChangeByContributor.set(key, {
			change,
			author
		});
	}
	const entries = [...firstChangeByContributor.values()].sort((a, b) => (changeDate(a.change) ?? "").localeCompare(changeDate(b.change) ?? "") || (a.change.type === "pull-request" && b.change.type === "pull-request" ? a.change.pullRequest.number - b.change.pullRequest.number : 0));
	if (entries.length === 0) return config["no-new-contributor-template"];
	return entries.map(({ change, author }) => {
		const login = author.login;
		const title = change.type === "pull-request" ? change.pullRequest.title : change.commit.message?.split(/\r?\n/, 1)[0] ?? change.commit.oid;
		const url = change.type === "pull-request" ? change.pullRequest.url ?? "" : change.commit.url ?? "";
		const reference = change.type === "pull-request" ? `#${change.pullRequest.number}` : change.commit.url ? `[\`${change.commit.oid.slice(0, 7)}\`](${change.commit.url})` : `\`${change.commit.oid.slice(0, 7)}\``;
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
};
// packages/core/src/release/change-to-string.ts
/** Escapes selected characters, skipping backtick-delimited text unless backticks are selected. */
var escapeChangeText = (params) => {
	if (params.text == null || !params.escapes) return params.text;
	return params.text.replace(new RegExp(`[${escapeStringRegexp(params.escapes)}]|\`.*?\``, params.multiline ? "gs" : "g"), (match, offset, text) => {
		if (match.length > 1) return match;
		if (match === "@" || match === "#") return `${match}<!---->`;
		if (params.multiline && !params.escapes?.includes("\\")) {
			let start = offset;
			while (start > 0 && text[start - 1] === "\\") start--;
			if ((offset - start) % 2 === 1) return match;
		}
		return `\\${match}`;
	});
};
var commitAuthorName = (author) => {
	if (!author) return "ghost";
	return author.login ?? author.name ?? "ghost";
};
var changeToString = (params) => params.changes.map((change) => {
	const authorTemplate = params.config["change-author-template"];
	const authors = generateAuthorsSentence({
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
	});
	const renderText = (text, target) => escapeChangeText({
		text: applyReplacers(text, params.config.replacers, target),
		escapes: params.config[target === "change-title" ? "change-title-escapes" : "change-body-escapes"],
		multiline: target === "change-body"
	});
	if (change.type === "pull-request") {
		const { pullRequest } = change;
		const author = pullRequest.author ? pullRequest.author.type === "Bot" ? `[${pullRequest.author.login}[bot]](${pullRequest.author.url})` : pullRequest.author.login : "ghost";
		const authorUrl = pullRequest.author?.url ?? "";
		const title = renderText(change.group?.title ?? pullRequest.title, "change-title");
		const hasSectionRule = params.config.replacers.some((rule) => rule.target === "change-body" && rule.section !== void 0);
		const body = pullRequest.body == null && !hasSectionRule ? "" : renderText(pullRequest.body ?? "", "change-body");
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
	const { commit } = change;
	const message = splitCommitMessage(commit.message);
	const author = commitAuthorName(commit.author);
	const authorUrl = commit.author?.url ?? "";
	const title = renderText(message.title || commit.oid, "change-title");
	const body = renderText(message.body, "change-body");
	const shortSha = commit.oid.slice(0, 7);
	const reference = commit.url ? `[\`${shortSha}\`](${commit.url})` : `\`${shortSha}\``;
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
			$COMMIT_SHA_SHORT: shortSha,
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
// packages/core/src/release/group-changes.ts
/**
* Groups pull requests whose titles match the same `group` of a `group-changes`
* rule into a single changelog entry. Pull requests are neither mutated nor
* reordered: a grouped entry takes the place of its newest member.
*/
var groupChanges = (params) => {
	const { pullRequests, rules = [], logger } = params;
	if (rules.length === 0) return pullRequests.map((pullRequest) => ({
		pullRequests: [pullRequest],
		representative: pullRequest,
		title: pullRequest.title
	}));
	const members = /* @__PURE__ */ new Map();
	const ruleOf = /* @__PURE__ */ new Map();
	const keys = [];
	for (const [index, pullRequest] of pullRequests.entries()) {
		const match = matchRule(pullRequest, rules);
		if (!match) {
			const key = `ungrouped ${index}`;
			keys.push(key);
			members.set(key, [pullRequest]);
			continue;
		}
		const key = `rule ${match.index} ${JSON.stringify(match.values)}`;
		const existing = members.get(key);
		if (existing) {
			existing.push(pullRequest);
			continue;
		}
		keys.push(key);
		members.set(key, [pullRequest]);
		ruleOf.set(key, match.rule);
	}
	const positions = new Map(pullRequests.map((pullRequest, index) => [pullRequest, index]));
	return keys.map((key) => {
		const grouped = [...members.get(key) ?? []].sort(byMergeOrder);
		const representative = grouped[grouped.length - 1];
		const rule = ruleOf.get(key);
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
};
/**
* Finds the first rule that matches and reads its grouping values. Changes are
* grouped only when every grouping capture holds the same value, so a bump of
* the same dependency in another submodule stays a change of its own.
*/
var matchRule = (pullRequest, rules) => {
	for (const [index, rule] of rules.entries()) {
		const groups = rule.pattern.exec(pullRequest.title)?.groups;
		if (!groups) continue;
		const values = rule.groupNames.map((name) => groups[name] ?? "");
		if (values.some((value) => value.trim())) return {
			values,
			index,
			rule
		};
	}
};
/** Orders members the way they were merged, oldest first. */
var byMergeOrder = (a, b) => {
	if (a.mergedAt && b.mergedAt && a.mergedAt !== b.mergedAt) return a.mergedAt < b.mergedAt ? -1 : 1;
	return a.number - b.number;
};
var groupTitle = (params) => {
	const { pullRequests, rule, logger } = params;
	const oldest = rule.pattern.exec(pullRequests[0].title)?.groups ?? {};
	const newest = rule.pattern.exec(pullRequests[pullRequests.length - 1].title)?.groups ?? {};
	const object = {};
	for (const name of rule.groupNames) object[`$${name.toUpperCase()}`] = newest[name] ?? "";
	for (const name of rule.captureNames) {
		object[`$FIRST_${name.toUpperCase()}`] = oldest[name] ?? "";
		object[`$LAST_${name.toUpperCase()}`] = newest[name] ?? "";
	}
	const title = renderTemplate({
		template: rule["title-template"],
		object
	});
	logger?.debug(`Grouped ${pullRequests.map(({ number }) => `#${number}`).join(", ")} into '${title}'`);
	return title;
};
// packages/core/src/release/generate-changelog.ts
var generateChangeLog = (params) => {
	const { commits = [], logger = noopLogger, changes, serverUrl, config } = params;
	const [uncategorizedChanges, categorizedChanges] = categorizeChanges({
		changes,
		config
	});
	if (uncategorizedChanges.length + categorizedChanges.reduce((sum, category) => sum + category.changes.length, 0) === 0) return config["no-changes-template"];
	const changeLog = [];
	const toGroupedChanges = (changes) => {
		const groups = groupChanges({
			pullRequests: changes.flatMap((change) => change.type === "pull-request" ? [change.pullRequest] : []),
			rules: config["group-changes"],
			logger
		});
		const byRepresentative = new Map(groups.map((group) => [group.representative, group]));
		return changes.flatMap((change) => {
			if (change.type === "commit") return [change];
			const group = byRepresentative.get(change.pullRequest);
			return group ? [{
				...change,
				group
			}] : [];
		});
	};
	if (uncategorizedChanges.length > 0) changeLog.push(changeToString({
		commits,
		changes: toGroupedChanges(uncategorizedChanges),
		serverUrl,
		config
	}), "\n\n");
	const nonEmptyCategories = categorizedChanges.filter((category) => category.changes.length > 0);
	for (const [index, category] of nonEmptyCategories.entries()) {
		const categoryTitle = renderTemplate({
			template: config["category-template"],
			object: { $TITLE: category.title }
		});
		if (categoryTitle) changeLog.push(categoryTitle, "\n\n");
		const groupedChanges = toGroupedChanges(category.changes);
		const changeString = changeToString({
			categoryTitle: category.title,
			changes: groupedChanges,
			commits,
			serverUrl,
			config
		});
		if (category["collapse-after"] !== -1 && groupedChanges.length > category["collapse-after"]) changeLog.push("<details>", "\n", `<summary>${groupedChanges.length} change${groupedChanges.length > 1 ? "s" : ""}</summary>`, "\n\n", changeString, "\n", "</details>");
		else changeLog.push(changeString);
		if (index + 1 !== nonEmptyCategories.length) changeLog.push("\n\n");
	}
	return changeLog.join("").trim();
};
// packages/core/src/release/version-descriptor.ts
var VersionDescriptor = class VersionDescriptor {
	version = null;
	major = null;
	minor = null;
	patch = null;
	prerelease = null;
	preReleaseIdentifier;
	tagPrefix;
	logger;
	constructor(from, opt) {
		this.logger = opt.logger;
		this.preReleaseIdentifier = opt.preReleaseIdentifier;
		this.tagPrefix = opt.tagPrefix;
		this.version = this.coerce(from);
		this.major = this.version ? getMajor(this.version).toString() : null;
		this.minor = this.version ? getMinor(this.version).toString() : null;
		this.patch = this.version ? getPatch(this.version).toString() : null;
		const prerelease = this.version ? getPrerelease(this.version) : null;
		this.prerelease = this.version ? prerelease?.length ? `-${prerelease.join(".")}` : "" : null;
	}
	coerce(from) {
		if (!from) {
			this.logger.debug("Building version descriptor without version input. Defaulting coerced version to null.");
			return null;
		}
		const version = typeof from === "object" ? this.isRelease(from) ? this.toSemver(this.stripTag(from.tagName)) || this.toSemver(this.stripTag(from.name)) : this.toSemver(from) : this.toSemver(this.stripTag(from));
		if (version) return version;
		this.logger.warning(`Failed to parse version from input ${typeof from === "string" ? from : JSON.stringify(from)}. Defaulting coerced version to null.`);
		return null;
	}
	isRelease(input) {
		return typeof input === "object" && input !== null && (typeof input.tagName === "string" || typeof input.name === "string");
	}
	stripTag(input) {
		return this.tagPrefix && input?.startsWith(this.tagPrefix) ? input.slice(this.tagPrefix.length) : input;
	}
	toSemver(version) {
		if (!version) return null;
		return tryParse$1(version) ?? coerce(version);
	}
	incremented(incrementType) {
		if (!this.version || incrementType === "no_increment") return this;
		const incrementedVersion = increment(this.version, incrementType, {
			loose: true,
			identifier: this.preReleaseIdentifier
		});
		if (!incrementedVersion) throw new Error(`Failed to increment version ${normalize(this.version)} with increment ${incrementType}`);
		const incrementedSemver = this.toSemver(incrementedVersion);
		if (!incrementedSemver) throw new Error(`Failed to parse version ${incrementedVersion} after incrementing ${normalize(this.version)} with increment ${incrementType}`);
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
};
// packages/core/src/release/get-version-info.ts
var getVersionInfo = (params) => {
	const { lastRelease, config, input, logger, versionKeyIncrement: _versionKeyIncrement } = params;
	logger.info(`Resolving version info based on:`);
	logger.info(`   - last release: ${lastRelease?.tagName || "none"}`);
	logger.info(`   - version input: ${input.version || input.tag || input.name || "none"}`);
	logger.info(`   - version key increment: ${_versionKeyIncrement}`);
	let _localIncrement = structuredClone(_versionKeyIncrement);
	logger.info(`Coerce and parse versions from last release...`);
	const versionFromLastRelease = new VersionDescriptor(lastRelease, {
		logger,
		tagPrefix: config["tag-prefix"],
		preReleaseIdentifier: config["prerelease-identifier"]
	});
	logger.info(`Parsed version from last release: ${normalize(versionFromLastRelease.version ?? "") || "none"}.`);
	logger.info(`Coerce and parse versions from input...`);
	const versionFromInput = new VersionDescriptor(input.version || input.tag || input.name, {
		logger,
		tagPrefix: config["tag-prefix"],
		preReleaseIdentifier: config["prerelease-identifier"]
	});
	logger.info(`Parsed version from input: ${normalize(versionFromInput.version ?? "") || "none"}.`);
	let referenceVersion;
	if (versionFromInput.version) {
		_localIncrement = "no_increment";
		referenceVersion = versionFromInput;
	} else if (versionFromLastRelease.version) {
		referenceVersion = versionFromLastRelease;
		const incrementsToPrerelease = _localIncrement?.startsWith("pre");
		const lastReleaseIsPrerelease = referenceVersion?.prerelease?.length;
		if (incrementsToPrerelease) {
			if (lastReleaseIsPrerelease) {
				if (_localIncrement !== "prerelease") {
					logger.info(`versionKeyIncrement is set to "${_localIncrement}", but the last release is already a prerelease (${normalize(referenceVersion.version ?? "") || "none"}). The version will be incremented as a prerelease instead.`);
					_localIncrement = "prerelease";
				}
			}
		}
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
};
// packages/core/src/release/last-release-not-found.ts
var lastReleaseNotFoundTemplate = `> [!WARNING]
> Release Drafter could not find a previous **published release** for \`$OWNER/$REPOSITORY\`. This draft was created **without a comparison baseline**.

> [!IMPORTANT]
> Treat this draft as a manual starting point.
> Review the proposed version, tag, and notes before publishing.

If you did not expect this to happen, [open an issue](https://github.com/release-drafter/release-drafter/issues/new?template=previous-published-release-not-found.yml).
`;
// packages/core/src/release/render-release-name.ts
/**
* Renders the release name,
* based on the input and config.
*/
var renderReleaseName = (params) => {
	let name = structuredClone(params.inputName);
	const { config, versionInfo, logger } = params;
	if (name === void 0) name = versionInfo ? renderTemplate({
		template: config["name-template"] || "",
		object: versionInfo
	}) : "";
	else if (versionInfo) name = renderTemplate({
		template: name,
		object: versionInfo
	});
	logger.debug(`name: ${name}`);
	return name;
};
// packages/core/src/release/render-tag-name.ts
/**
* Renders the tag name for the release,
* based on the input and config.
*/
var renderTagName = (params) => {
	let tagName = structuredClone(params.inputTagName);
	const { config, versionInfo, logger } = params;
	if (tagName === void 0) tagName = versionInfo ? renderTemplate({
		template: config["tag-template"] || "",
		object: versionInfo
	}) : "";
	else if (versionInfo) tagName = renderTemplate({
		template: tagName,
		object: versionInfo
	});
	logger.debug(`tag: ${tagName}`);
	return tagName;
};
// packages/core/src/release/resolve-version-increment.ts
var priority = {
	patch: 1,
	minor: 2,
	major: 3
};
var highestIncrement = (increments, fallback = "patch") => increments.reduce((current, increment) => priority[increment] > priority[current] ? increment : current, fallback);
var resolveVersionKeyIncrement = (params) => {
	const { changes, config, logger } = params;
	const changelogIncrements = [];
	const explicitResolverIncrements = [];
	for (const change of changes) {
		const evaluation = evaluateCategories(changeForCategory(change), config.categories);
		if (!evaluation.included) continue;
		for (const category of evaluation.changelogCategories) if (category["semver-increment"] in priority) changelogIncrements.push(category["semver-increment"]);
		if (!evaluation.usedVersionFallback) {
			for (const category of evaluation.versionResolverCategories) if (category["semver-increment"] in priority) explicitResolverIncrements.push(category["semver-increment"]);
		}
	}
	const resolverFallback = getVersionResolverCategories(config.categories).find((category) => category.when.length === 0)?.["semver-increment"];
	const resolverIncrement = highestIncrement(explicitResolverIncrements.length > 0 ? explicitResolverIncrements : resolverFallback && resolverFallback in priority ? [resolverFallback] : ["patch"]);
	const resolved = highestIncrement([...changelogIncrements, resolverIncrement]);
	logger.debug(`versionKey: ${resolved}`);
	let versionKeyIncrement = resolved;
	if (config.prerelease && config["prerelease-identifier"]) versionKeyIncrement = `pre${versionKeyIncrement}`;
	logger.info(`Resolved version increment: ${versionKeyIncrement}`);
	return versionKeyIncrement;
};
// packages/core/src/release/select-changes.ts
var hasLocalPrAssociation = (commit, mergeCommitOids) => mergeCommitOids.has(commit.oid) || Boolean(commit.associatedPullRequests?.some(Boolean));
var hasExplicitForgePrAssociation = (commit) => commit.associationStatus === "associated";
var hasUnresolvedForgePrAssociation = (commit) => commit.associationStatus === "unresolved";
var associationRank = {
	unresolved: 0,
	unassociated: 1,
	associated: 2
};
/** Selects the deduplicated release entries, omitting commits represented by PRs. */
var selectChanges = (params) => {
	const pullRequests = /* @__PURE__ */ new Map();
	for (const pullRequest of params.pullRequests) {
		const key = `${pullRequest.baseRepository ?? ""}#${pullRequest.number}`;
		if (!pullRequests.has(key)) pullRequests.set(key, pullRequest);
	}
	const changes = [...pullRequests.values()].map((pullRequest) => ({
		type: "pull-request",
		pullRequest
	}));
	if (!params.config["include-commits"]) return changes;
	const mergeCommitOids = new Set([...pullRequests.values()].flatMap((pullRequest) => pullRequest.mergeCommitOid ? [pullRequest.mergeCommitOid] : []));
	const commits = /* @__PURE__ */ new Map();
	for (const commit of params.commits) {
		const existing = commits.get(commit.oid);
		if (!existing || associationRank[commit.associationStatus] > associationRank[existing.associationStatus] || !existing.associatedPullRequests?.some(Boolean) && commit.associatedPullRequests?.some(Boolean)) commits.set(commit.oid, commit);
	}
	let unresolvedCount = 0;
	for (const commit of commits.values()) {
		if (hasUnresolvedForgePrAssociation(commit)) {
			unresolvedCount += 1;
			continue;
		}
		if (hasLocalPrAssociation(commit, mergeCommitOids) || hasExplicitForgePrAssociation(commit)) continue;
		changes.push({
			type: "commit",
			commit
		});
	}
	if (unresolvedCount > 0) params.logger?.warning(unresolvedCount === 1 ? "Skipped 1 commit because the forge could not determine its pull request association. It was omitted to prevent a potential duplicate release entry." : `Skipped ${unresolvedCount} commits because the forge could not determine their pull request associations. They were omitted to prevent potential duplicate release entries.`);
	return changes;
};
// packages/core/src/release/sort-changes.ts
var sortChanges = (params) => {
	const { changes, logger, config: { "sort-by": sortBy, "sort-direction": sortDirection } } = params;
	const getSortField = sortBy === "title" ? changeTitle : changeDate;
	const sort = sortDirection === "ascending" ? sortAscending : sortDescending;
	return structuredClone(changes).sort((a, b) => {
		try {
			const left = getSortField(a);
			const right = getSortField(b);
			return sort(sortBy === "date" ? parseDate(left, logger) : left, sortBy === "date" ? parseDate(right, logger) : right);
		} catch (error) {
			logger.warning(`Failed to sort changes by ${sortBy} in ${sortDirection} order. Returning unsorted.`);
			logger.error(error);
			return 0;
		}
	});
};
var parseDate = (value, logger) => {
	if (value == null) return value;
	const timestamp = Date.parse(value);
	if (Number.isNaN(timestamp)) {
		logger.warning(`Failed to parse change date "${value}". Sorting it last.`);
		return;
	}
	return timestamp;
};
var sortAscending = (a, b) => {
	if (a == null && b == null) return 0;
	if (a == null) return 1;
	if (b == null) return -1;
	if (a > b) return 1;
	if (a < b) return -1;
	return 0;
};
var sortDescending = (a, b) => {
	if (a == null && b == null) return 0;
	if (a == null) return 1;
	if (b == null) return -1;
	return sortAscending(a, b) * -1;
};
// packages/core/src/release/build-release-payload.ts
var buildReleasePayload = async (params) => {
	const { adapter, commits, config, input, lastRelease, logger, newContributorLogins = /* @__PURE__ */ new Set(), newCommitContributors = [], pullRequests, repository } = params;
	logger.info("Building release payload and body...");
	const changes = sortChanges({
		changes: selectChanges({
			commits,
			pullRequests,
			config,
			logger
		}),
		config,
		logger
	});
	let body = (config.header || "") + config.template + (!lastRelease && !input.from ? `\n---\n${renderTemplate({
		template: lastReleaseNotFoundTemplate,
		object: {
			$OWNER: repository.owner,
			$REPOSITORY: repository.name
		}
	})}\n---\n` : "") + (config.footer || "");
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
	const versionKeyIncrement = resolveVersionKeyIncrement({
		changes,
		config,
		logger
	});
	const versionInfo = getVersionInfo({
		lastRelease,
		config,
		input,
		versionKeyIncrement,
		logger
	});
	logger.debug(`versionInfo: ${JSON.stringify(versionInfo, null, 2)}`);
	const tag = renderTagName({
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
	const releasePayload = {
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
	logger.info("Release payload built successfully");
	logger.info(`  name:                        ${releasePayload.name}`);
	logger.info(`  tag:                         ${releasePayload.tag}`);
	logger.info(`  body:                        ${releasePayload.body.length} characters long`);
	logger.info(`  targetCommitish:             ${releasePayload.targetCommitish}`);
	logger.info(`  prerelease:                  ${releasePayload.prerelease}`);
	logger.info(`  make_latest:                 ${releasePayload.makeLatest}`);
	logger.info(`  draft:                       ${releasePayload.draft}${!releasePayload.draft ? " (will be published !)" : ""}`);
	logger.info(`  RESOLVED_VERSION:            ${releasePayload.resolvedVersion}`);
	logger.info(`  RESOLVED_VERSION_MAJOR:      ${releasePayload.majorVersion}`);
	logger.info(`  RESOLVED_VERSION_MINOR:      ${releasePayload.minorVersion}`);
	logger.info(`  RESOLVED_VERSION_PATCH:      ${releasePayload.patchVersion}`);
	logger.info(`  RESOLVED_VERSION_PRERELEASE: ${releasePayload.prereleaseVersion}`);
	return releasePayload;
};
// node_modules/compare-versions/lib/esm/utils.js
var semver = /^[v^~<>=]*?(\d+)(?:\.([x*]|\d+)(?:\.([x*]|\d+)(?:\.([x*]|\d+))?(?:-([\da-z\-]+(?:\.[\da-z\-]+)*))?(?:\+[\da-z\-]+(?:\.[\da-z\-]+)*)?)?)?$/i;
var validateAndParse = (version) => {
	if (typeof version !== "string") throw new TypeError("Invalid argument expected string");
	const match = version.match(semver);
	if (!match) throw new Error(`Invalid argument not valid semver ('${version}' received)`);
	match.shift();
	return match;
};
var isWildcard = (s) => s === "*" || s === "x" || s === "X";
var tryParse = (v) => {
	const n = parseInt(v, 10);
	return isNaN(n) ? v : n;
};
var forceType = (a, b) => typeof a !== typeof b ? [String(a), String(b)] : [a, b];
var compareStrings = (a, b) => {
	if (isWildcard(a) || isWildcard(b)) return 0;
	const [ap, bp] = forceType(tryParse(a), tryParse(b));
	if (ap > bp) return 1;
	if (ap < bp) return -1;
	return 0;
};
var compareSegments = (a, b) => {
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		const r = compareStrings(a[i] || "0", b[i] || "0");
		if (r !== 0) return r;
	}
	return 0;
};
// node_modules/compare-versions/lib/esm/compareVersions.js
/**
* Compare [semver](https://semver.org/) version strings to find greater, equal or lesser.
* This library supports the full semver specification, including comparing versions with different number of digits like `1.0.0`, `1.0`, `1`, and pre-release versions like `1.0.0-alpha`.
* @param v1 - First version to compare
* @param v2 - Second version to compare
* @returns Numeric value compatible with the [Array.sort(fn) interface](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/sort#Parameters).
*/
var compareVersions = (v1, v2) => {
	const n1 = validateAndParse(v1);
	const n2 = validateAndParse(v2);
	const p1 = n1.pop();
	const p2 = n2.pop();
	const r = compareSegments(n1, n2);
	if (r !== 0) return r;
	if (p1 && p2) return compareSegments(p1.split("."), p2.split("."));
	else if (p1 || p2) return p1 ? -1 : 1;
	return 0;
};
// packages/core/src/release-orchestration.ts
var stripHeadRef = (commitish) => commitish.replace(/^refs\/heads\//, "");
var sortReleases = (params) => {
	const stripTagPrefix = (tagName) => params.tagPrefix && tagName.startsWith(params.tagPrefix) ? tagName.slice(params.tagPrefix.length) : tagName;
	return [...params.releases].sort((first, second) => {
		try {
			const semverOrder = compareVersions(stripTagPrefix(first.tagName), stripTagPrefix(second.tagName));
			if (semverOrder !== 0) return semverOrder;
		} catch {
			const firstCreatedAt = new Date(first.createdAt ?? "").getTime();
			const secondCreatedAt = new Date(second.createdAt ?? "").getTime();
			if (Number.isFinite(firstCreatedAt) && Number.isFinite(secondCreatedAt) && firstCreatedAt !== secondCreatedAt) return firstCreatedAt - secondCreatedAt;
		}
		return first.tagName.localeCompare(second.tagName) || String(first.id).localeCompare(String(second.id));
	});
};
var selectPreviousReleases = (params) => {
	const { config, logger } = params;
	const targetCommitish = stripHeadRef(config.commitish ?? "");
	const filterByRange = config["filter-by-range"];
	const shouldFilterByRange = Boolean(filterByRange) && filterByRange !== "*";
	const parsedRange = shouldFilterByRange && filterByRange ? normalizeRange(filterByRange) : null;
	const releases = params.releases.filter((release) => {
		if (config["filter-by-commitish"] && targetCommitish !== stripHeadRef(release.targetCommitish ?? "")) return false;
		if (config["tag-prefix"] && !release.tagName.startsWith(config["tag-prefix"])) return false;
		if (shouldFilterByRange) {
			if (!parsedRange) return false;
			const coercedVersion = coerce(release.tagName, { loose: true });
			if (!coercedVersion) {
				logger.warning(`Failed to coerce semver version for "${release.tagName}" : will be excluded from releases considered for drafting.`);
				return false;
			}
			return satisfies(coercedVersion, parsedRange, { loose: true });
		}
		return true;
	});
	const draftReleases = releases.filter((release) => config.prerelease ? release.prerelease : !release.prerelease);
	const publishedReleases = releases.filter((release) => !release.draft && (config.prerelease || config["include-pre-releases"] || !release.prerelease));
	return {
		draftRelease: draftReleases.find((release) => release.draft),
		lastRelease: sortReleases({
			releases: publishedReleases,
			tagPrefix: config["tag-prefix"]
		}).at(-1)
	};
};
var protectReleaseInput = (params) => {
	const { commitish, input, logger } = params;
	if (!/^refs\/pull\/\d+\/merge$/.test(commitish)) return input;
	if (!input.dryRun) logger.warning(`${commitish} points to an ephemeral pull request merge commit; forcing dry-run mode and disabling publish. Set dry-run: true explicitly to suppress this warning.`);
	return {
		...input,
		dryRun: true,
		publish: false
	};
};
var executeReleasePlan = async (params) => {
	const { adapter, logger, plan, repository } = params;
	if (plan.action === "dry-run") {
		logger.info(plan.draftRelease ? `[dry-run] Would update existing release (id: ${plan.draftRelease.id}) with payload: ${JSON.stringify(plan.releasePayload, null, 2)}` : `[dry-run] Would create a new release with payload: ${JSON.stringify(plan.releasePayload, null, 2)}`);
		return;
	}
	if (plan.action === "update") {
		logger.info("Updating existing release...");
		const release = await adapter.updateRelease({
			repository,
			release: plan.draftRelease,
			payload: plan.releasePayload
		});
		logger.info("Release updated!");
		return release;
	}
	logger.info("Creating new release...");
	const release = await adapter.createRelease({
		repository,
		payload: plan.releasePayload
	});
	logger.info("Release created!");
	return release;
};
var buildReleasePlan = (params) => {
	const { draftRelease, input, releasePayload } = params;
	if (input.dryRun) return {
		action: "dry-run",
		draftRelease,
		releasePayload
	};
	return draftRelease ? {
		action: "update",
		draftRelease,
		releasePayload
	} : {
		action: "create",
		releasePayload
	};
};
var draftRelease = async (params) => {
	const { adapter, config, logger, repository } = params;
	let input = protectReleaseInput({
		commitish: config.commitish,
		input: params.input,
		logger
	});
	if (!adapter.capabilities.draftReleases && !input.publish) {
		if (!input.dryRun) logger.info("This forge does not support draft releases. Because publish is false, Release Drafter will calculate the release but will not write it.");
		input = {
			...input,
			dryRun: true
		};
	}
	const releases = await adapter.listReleases({ repository });
	const { draftRelease, lastRelease } = selectPreviousReleases({
		config,
		logger,
		releases
	});
	const comparisonBase = input.from ?? (lastRelease ? `refs/tags/${lastRelease.tagName}` : void 0);
	const pullRequestTemplate = config["pr-template"] ?? config["change-template"];
	const { commits, newContributorLogins, newCommitContributors = [], pullRequests } = comparisonBase ? await adapter.findChanges({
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
	}) : (() => {
		logger.warning("A previous (published) release is required to find changes");
		return {
			commits: [],
			newContributorLogins: /* @__PURE__ */ new Set(),
			newCommitContributors: [],
			pullRequests: []
		};
	})();
	if (pullRequests.length > 0) logger.info(`Found ${pullRequests.length} merged pull requests targeting ${repository.owner}/${repository.name}: ${pullRequests.map(({ number }) => `#${number}`).join(", ")}`);
	if (config["include-commits"]) {
		const directCommitCount = commits.filter((commit) => commit.associationStatus === "unassociated").length;
		if (directCommitCount > 0) logger.info(`Found ${directCommitCount} commit${directCommitCount === 1 ? "" : "s"} without pull request associations.`);
	}
	const releasePayload = await buildReleasePayload({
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
	});
	const plan = buildReleasePlan({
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
			const evaluation = evaluateCategories(pullRequest, config.categories);
			return evaluation.included ? evaluation.matchedLabels : [];
		}))].sort()
	};
};
// \0~arktype/apply1h50d5w1il1ihl
var apply1h50d5w1il1ihl = (node, allows = node.allows, tTransform = node.tTransform) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const ctx = new Traversal(data, runtimeConfig);
		const result = tTransform(data, ctx);
		return ctx.hasError() ? ctx.fin(onFail) : result;
	};
};
// \0~arktype/default1ndmbq80u6izbo
var default1ndmbq80u6izbo = /* @__PURE__ */ (() => (() => {
	const union70lvwf156dqqy = union70lvwf156dqqyNode;
	return computeDefaultValueMorph("publish", create1qjpmal167q2ol(apply1h50d5w1il1ihl, union70lvwf156dqqy), false, {
		alters: true,
		ctxMorph: true,
		tfs: true
	});
})())();
// \0~arktype/intersection1fge4b50l93jq8-1vbc5c215x2w9e
var intersection1fge4b50l93jq8R2 = { m: siteOf("required", "a string", "Unable to find a token. Please see input 'token'.") };
var intersection1fge4b50l93jq8R7 = default1ndmbq80u6izbo;
var intersection1fge4b50l93jq8Apply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return (!("config-name" in data) || !(!(typeof data["config-name"] === "string") && (!ctx?._e || failsVal(ctx, data, "config-name", "domain", "a string")))) && !failsIn(ctx, intersectionva77sf1b4nkweAllows, data, "token", ...missingTextOf(intersection1fge4b50l93jq8R2.m)) && (!("from" in data) || !(!(typeof data.from === "string") && (!ctx?._e || failsVal(ctx, data, "from", "domain", "a string")))) && (!("name" in data) || !(!(typeof data.name === "string") && (!ctx?._e || failsVal(ctx, data, "name", "domain", "a string")))) && (!("tag" in data) || !(!(typeof data.tag === "string") && (!ctx?._e || failsVal(ctx, data, "tag", "domain", "a string")))) && (!("version" in data) || !(!(typeof data.version === "string") && (!ctx?._e || failsVal(ctx, data, "version", "domain", "a string")))) && optionalg6j5460at0usjApply(data, ctx) && optional1fwzlle1rytr73Apply(data, ctx) && optionall0rmd407ruvmzApply(data, ctx) && optionalj9fxvx0y3q7gkApply(data, ctx) && (!("prerelease-identifier" in data) || !(!(typeof data["prerelease-identifier"] === "string") && (!ctx?._e || failsVal(ctx, data, "prerelease-identifier", "domain", "a string")))) && optional1dey0ae06icf19Apply(data, ctx) && (!("commitish" in data) || !(!(typeof data.commitish === "string") && (!ctx?._e || failsVal(ctx, data, "commitish", "domain", "a string")))) && (!("header" in data) || !(!(typeof data.header === "string") && (!ctx?._e || failsVal(ctx, data, "header", "domain", "a string")))) && (!("footer" in data) || !(!(typeof data.footer === "string") && (!ctx?._e || failsVal(ctx, data, "footer", "domain", "a string")))) && (!("filter-by-range" in data) || !(!(typeof data["filter-by-range"] === "string") && (!ctx?._e || failsVal(ctx, data, "filter-by-range", "domain", "a string"))));
};
var optionalg6j5460at0usjApply = (data, ctx) => {
	if ("publish" in data) {
		ctx.path.push("publish");
		if (transformsValid(ctx) && union70lvwf156dqqyAllows(data.publish, ctx)) transformedInApply(ctx, union70lvwf156dqqyTransform(data.publish, ctx));
		else if (!union70lvwf156dqqyApply(data.publish, ctx)) {
			ctx.path.pop();
			return false;
		}
		ctx.path.pop();
	}
	return true;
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
var optionall0rmd407ruvmzApply = (data, ctx) => {
	if ("latest" in data) {
		ctx.path.push("latest");
		if (transformsValid(ctx) && union1k1fv9g0ordwelAllows(data.latest, ctx)) transformedInApply(ctx, union1k1fv9g0ordwelTransform(data.latest, ctx));
		else if (!union1k1fv9g0ordwelApply(data.latest, ctx)) {
			ctx.path.pop();
			return false;
		}
		ctx.path.pop();
	}
	return true;
};
var optionalj9fxvx0y3q7gkApply = (data, ctx) => {
	if ("prerelease" in data) {
		ctx.path.push("prerelease");
		if (transformsValid(ctx) && union70lvwf156dqqyAllows(data.prerelease, ctx)) transformedInApply(ctx, union70lvwf156dqqyTransform(data.prerelease, ctx));
		else if (!union70lvwf156dqqyApply(data.prerelease, ctx)) {
			ctx.path.pop();
			return false;
		}
		ctx.path.pop();
	}
	return true;
};
var optional1dey0ae06icf19Apply = (data, ctx) => {
	if ("include-pre-releases" in data) {
		ctx.path.push("include-pre-releases");
		if (transformsValid(ctx) && union70lvwf156dqqyAllows(data["include-pre-releases"], ctx)) transformedInApply(ctx, union70lvwf156dqqyTransform(data["include-pre-releases"], ctx));
		else if (!union70lvwf156dqqyApply(data["include-pre-releases"], ctx)) {
			ctx.path.pop();
			return false;
		}
		ctx.path.pop();
	}
	return true;
};
var structure18dr8jd05492tfTransform = (data, ctx) => {
	"use strict";
	const errN = ctx.errN;
	let out = data;
	const value0 = data.publish;
	let transformed0 = value0;
	if ("publish" in data) {
		ctx.path.push("publish");
		transformed0 = union70lvwf156dqqyTransform(value0, ctx);
		ctx.path.pop();
	}
	if (!Object.is(transformed0, value0)) {
		out = copyOf(data);
		setOwnValue(out, "publish", transformed0);
	}
	const value1 = data["dry-run"];
	let transformed1 = value1;
	if ("dry-run" in data) {
		ctx.path.push("dry-run");
		transformed1 = union70lvwf156dqqyTransform(value1, ctx);
		ctx.path.pop();
	}
	if (!Object.is(transformed1, value1)) {
		if (out === data) out = copyOf(data);
		setOwnValue(out, "dry-run", transformed1);
	}
	const value2 = data.latest;
	let transformed2 = value2;
	if ("latest" in data) {
		ctx.path.push("latest");
		transformed2 = union1k1fv9g0ordwelTransform(value2, ctx);
		ctx.path.pop();
	}
	if (!Object.is(transformed2, value2)) {
		if (out === data) out = copyOf(data);
		setOwnValue(out, "latest", transformed2);
	}
	const value3 = data.prerelease;
	let transformed3 = value3;
	if ("prerelease" in data) {
		ctx.path.push("prerelease");
		transformed3 = union70lvwf156dqqyTransform(value3, ctx);
		ctx.path.pop();
	}
	if (!Object.is(transformed3, value3)) {
		if (out === data) out = copyOf(data);
		setOwnValue(out, "prerelease", transformed3);
	}
	const value4 = data["include-pre-releases"];
	let transformed4 = value4;
	if ("include-pre-releases" in data) {
		ctx.path.push("include-pre-releases");
		transformed4 = union70lvwf156dqqyTransform(value4, ctx);
		ctx.path.pop();
	}
	if (!Object.is(transformed4, value4)) {
		if (out === data) out = copyOf(data);
		setOwnValue(out, "include-pre-releases", transformed4);
	}
	if (ctx.errN > errN) return data;
	if (!("config-name" in data)) {
		if (out === data) out = copyOf(data);
		out["config-name"] = "release-drafter.yml";
	}
	if (!("publish" in data)) {
		if (out === data) out = copyOf(data);
		const defaulted = intersection1fge4b50l93jq8R7(out, ctx);
		if (defaulted !== out) addMorphErrs(ctx, defaulted);
	}
	if (ctx.errN > errN) return data;
	if (out !== data) keepOwn(out, data, "config-name", "token", "from", "name", "tag", "version", "publish", "dry-run", "latest", "prerelease", "prerelease-identifier", "include-pre-releases", "commitish", "header", "footer", "filter-by-range");
	return out;
};
var intersection1fge4b50l93jq8Transform = structure18dr8jd05492tfTransform;
var intersection1fge4b50l93jq8 = [
	(data) => {
		if (!(data instanceof Object || Object(data) === data)) return false;
		if (!((!("config-name" in data) || !!(typeof data["config-name"] === "string")) && intersectionva77sf1b4nkweAllows(data.token) && (!("from" in data) || !!(typeof data.from === "string")) && (!("name" in data) || !!(typeof data.name === "string")) && (!("tag" in data) || !!(typeof data.tag === "string")) && (!("version" in data) || !!(typeof data.version === "string")) && (!("publish" in data) || !!union70lvwf156dqqyAllows(data.publish)) && (!("dry-run" in data) || !!union70lvwf156dqqyAllows(data["dry-run"])) && (!("latest" in data) || !!union1k1fv9g0ordwelAllows(data.latest)) && (!("prerelease" in data) || !!union70lvwf156dqqyAllows(data.prerelease)) && (!("prerelease-identifier" in data) || !!(typeof data["prerelease-identifier"] === "string")) && (!("include-pre-releases" in data) || !!union70lvwf156dqqyAllows(data["include-pre-releases"])) && (!("commitish" in data) || !!(typeof data.commitish === "string")) && (!("header" in data) || !!(typeof data.header === "string")) && (!("footer" in data) || !!(typeof data.footer === "string")) && (!("filter-by-range" in data) || !!(typeof data["filter-by-range"] === "string")))) return false;
		return true;
	},
	intersection1fge4b50l93jq8Apply,
	intersection1fge4b50l93jq8Transform
];
var intersection1fge4b50l93jq8Node = /* @__PURE__ */ (() => freeze({
	tfs: true,
	tApply: intersection1fge4b50l93jq8[1],
	tTransform: intersection1fge4b50l93jq8[2],
	allows: intersection1fge4b50l93jq8[0]
}))();
// \0~arktype/applyvul0hz0rb21si
var applyvul0hz0rb21si = (node, allows = node.allows, tTransform = node.tTransform) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const ctx = new Traversal(data, runtimeConfig);
		const result = tTransform(data, ctx);
		return ctx.hasError() ? ctx.fin(onFail) : result;
	};
};
// \0~arktype/iwxu061yxjirf-j7iwrv1dyfs7x
var created0 = /* @__PURE__ */ (() => {
	return create1qlp00v14uo0jp(applyvul0hz0rb21si, intersection1fge4b50l93jq8Node);
})();
var factory0 = (p0, p1, p2) => {
	checkFacts(describeShape(p0), "an object with keys config-name, token");
	checkInput(p0["config-name"], "string = 'release-drafter.yml'");
	checkFacts(describeShape(p2), "an object with keys latest?, prerelease?, prerelease-identifier?, include-pre-releases?, commitish?, header?, footer?, filter-by-range?");
	checkInput(p2["prerelease-identifier?"], "string");
	checkInput(p2["commitish?"], "string");
	checkInput(p2["header?"], "string");
	checkInput(p2["footer?"], "string");
	checkInput(p2["filter-by-range?"], "string");
	return created0;
};
// packages/gh-actions/src/drafter/action-input.schema.ts
var actionInputSchema = /* @__PURE__ */ factory0(sharedActionInputDefinition, booleanOrStringBoolSchema, commonConfigDefinition);
// packages/gh-actions/src/drafter/action-metadata.ts
var actionInputNames = defineActionInputNames()([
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
	"filter-by-range"
]);
var actionOutputNames = [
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
];
// packages/gh-actions/src/drafter/get-action-inputs.ts
var getActionInput = () => actionInputSchema.assert(resolveActionToken(readActionInputs(actionInputNames)));
// packages/gh-actions/src/drafter/get-config.ts
var getConfig = async (configName, token) => {
	return getReleaseDrafterConfig(configName, context, token);
};
// packages/gh-actions/src/drafter/set-action-output.ts
/** Set every declared Drafter action output from the release result. */
var setActionOutput = ({ release, releasePayload, labels }) => {
	info("Set action outputs...");
	const outputName = release?.name ?? releasePayload.name;
	const outputTagName = release?.tagName ?? releasePayload.tag;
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
	});
	info("Outputs set!");
};
// packages/gh-actions/src/drafter/runner.ts
var toReleaseInput = (input) => ({
	...input.from !== void 0 ? { from: input.from } : {},
	...input.name !== void 0 ? { name: input.name } : {},
	...input.tag !== void 0 ? { tag: input.tag } : {},
	...input.version !== void 0 ? { version: input.version } : {},
	publish: input.publish,
	...input["dry-run"] !== void 0 ? { dryRun: input["dry-run"] } : {}
});
/** Run the Drafter action using core orchestration and the GitHub adapter. */
async function run() {
	try {
		info("Parsing inputs and configuration...");
		const input = getActionInput();
		const config = mergeInputAndConfig({
			config: await getConfig(input["config-name"], input.token),
			input,
			defaultCommitish: context.ref || context.payload.ref,
			logger: actionLogger
		});
		const result = await draftRelease({
			adapter: getGitHubAdapter(input.token),
			config,
			input: toReleaseInput(input),
			logger: actionLogger,
			repository: getRepository()
		});
		setActionOutput(result);
	} catch (error) {
		if (error instanceof Error) setFailed(error.message);
	}
}
// packages/gh-actions/src/drafter/run.ts
/*! release-drafter-action-entry:drafter */
/* node:coverage ignore file -- @preserve */
await run();
export {};
