import { C as checkFacts, F as freeze, G as addErrors, K as addMorphErrs, L as siteOf, O as describeShape, P as failsWith, Q as copyOf, R as type, S as checkDigest, T as checkInput, W as Traversal, Z as computeDefaultValueMorph, _ as lowercaseString, a as normalizeRange, bt as info, c as COERCE_FULL, d as compareIdentifiers, et as failsVal, f as formatComparableVersion, g as tryParse$1, h as safeRegex, it as pipeApplied, j as failsIn, l as PRERELEASE, lt as setOwnValue, m as parse, mt as transformsValid, o as satisfies, p as formatFullVersion, pt as transformedInApply, rt as missingTextOf, s as COERCE, st as runtimeConfig, tt as keepOwn, u as PRERELEASE_LOOSE, x as applyNodeErrors, xt as setFailed } from "../../chunks/vendor.js";
import { A as create1qlp00v14uo0jp, D as stripBranchRefPrefix, G as filterChangesByPreCategories, J as highestSemverIncrement, K as getChangelogCategories, L as commonConfigDefinition, O as stripTagRefPrefix, Q as semverIncrementPriority, U as evaluateCategories, W as evaluateChanges, Y as isIncludedByPreCategories, Z as needsPullRequestChangedFiles, at as changeTitle, b as noopLogger, ct as commitAuthors, dt as pullRequestKey, ft as pullRequestsForChange, ht as parseTimestampMs, it as changeReference, j as domainahiy0c0rn7cmrAllows, k as trimTrailingSlashes, lt as comparePullRequestsByMergeOrder, mt as compareOptionalTimestamps, nt as changeDate, ot as changeUrl, pt as splitCommitMessage, q as getVersionResolverCategories, rt as changeForCategory, st as commitAuthorKey, tt as formatErrorMessage, ut as issueKey, v as registerUniqueAssetName, w as mergeInputAndConfig, y as sanitizeReleaseAssetName } from "../../chunks/core.js";
import { glob, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { C as union70lvwf156dqqyAllows, E as union70lvwf156dqqyTransform, S as union1k1fv9g0ordwelTransform, T as union70lvwf156dqqyNode, a as createActionGitHubAdapter, b as union1k1fv9g0ordwelAllows, c as context, d as writeActionOutputs, f as actionBooleanSchema, g as intersectionva77sf1b4nkweAllows, h as sharedActionInputDefinition, i as actionLogger, p as actionLatestSchema, s as getRepository, t as getReleaseDrafterConfig, u as parseActionInputs, w as union70lvwf156dqqyApply, x as union1k1fv9g0ordwelApply } from "../../chunks/gh-actions.js";
import { n as create1qjpmal167q2ol, r as apply1h50d5w1il1ihl } from "../../chunks/shared.js";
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
// packages/core/src/release-assets.ts
var getErrorCode = (error) => {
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
			let name = path.basename(file), canonical = await realpath(file);
			registerUniqueAssetName(seenByNormalizedName, {
				name,
				file,
				sanitizeName,
				canonical
			}) && assets.set(name, file);
		}
	}
	return assets;
}, categorizeChanges = (params) => {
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
}, substitute = (matchIndex, matches) => {
	if (matchIndex === 0) return matches[0] ?? "";
	let remainder = "", index = matchIndex;
	for (; index > 0;) {
		if (index < matches.length) return (matches[index] || "") + remainder;
		remainder = String(index % 10) + remainder, index = Math.floor(index / 10);
	}
	return `$${remainder}`;
}, applyCaseOps = (value, caseOps) => {
	if (caseOps.length === 0) return value;
	let out = [], opIndex = 0;
	for (let i = 0; i < value.length; i += 1) {
		if (opIndex >= caseOps.length) {
			out.push(value.slice(i));
			break;
		}
		switch (caseOps[opIndex]) {
			case "U":
				out.push(value[i].toUpperCase());
				break;
			case "u":
				out.push(value[i].toUpperCase()), opIndex += 1;
				break;
			case "L":
				out.push(value[i].toLowerCase());
				break;
			case "l":
				out.push(value[i].toLowerCase()), opIndex += 1;
				break;
			case "E": return out.push(value.slice(i)), out.join("");
		}
	}
	return out.join("");
}, parseReplaceString = (replaceString) => {
	if (!replaceString) return () => "";
	let pieces = [], caseOps = [], lastIndex = 0, staticText = "", flushStatic = () => {
		staticText &&= (pieces.push(staticText), "");
	};
	for (let i = 0; i < replaceString.length; i += 1) {
		let ch = replaceString[i];
		if (ch === "\\") {
			if ((i += 1) >= replaceString.length) break;
			let next = replaceString[i];
			next === "\\" || next === "n" || next === "t" ? (staticText += replaceString.slice(lastIndex, i - 1) + (next === "n" ? "\n" : next === "t" ? "	" : "\\"), lastIndex = i + 1) : (next === "u" || next === "U" || next === "l" || next === "L" || next === "E") && (staticText += replaceString.slice(lastIndex, i - 1), lastIndex = i + 1, caseOps.push(next));
		} else if (ch === "$") {
			if ((i += 1) >= replaceString.length) break;
			let next = replaceString[i];
			if (next === "$") staticText += `${replaceString.slice(lastIndex, i - 1)}$`, lastIndex = i + 1;
			else if (next === "0" || next === "&") staticText += replaceString.slice(lastIndex, i - 1), flushStatic(), pieces.push({
				index: 0,
				caseOps: caseOps.splice(0)
			}), lastIndex = i + 1;
			else if (next >= "1" && next <= "9") {
				let start = i - 1, index = Number(next), following = replaceString[i + 1];
				following !== void 0 && following >= "0" && following <= "9" && (i += 1, index = index * 10 + Number(following)), staticText += replaceString.slice(lastIndex, start), flushStatic(), pieces.push({
					index,
					caseOps: caseOps.splice(0)
				}), lastIndex = i + 1;
			}
		}
	}
	if (staticText += replaceString.slice(lastIndex), flushStatic(), pieces.length === 1 && typeof pieces[0] == "string") {
		let literal = pieces[0];
		return () => literal;
	}
	return (matches) => {
		let result = "";
		for (let piece of pieces) result += typeof piece == "string" ? piece : applyCaseOps(substitute(piece.index, matches), piece.caseOps);
		return result;
	};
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
		let buildReplace = parseReplaceString(replacer.replace), search = new RegExp(replacer.search), matched = !1;
		input = input.replace(search, (...args) => {
			matched = !0;
			let matches = getReplaceMatches(args);
			return buildReplace(matches);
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
		pullRequests: [...new Map(includedChanges.flatMap((change) => pullRequestsForChange(change).map((pullRequest) => [pullRequestKey(pullRequest), pullRequest]))).values()],
		directCommits: includedChanges.flatMap((change) => change.type === "commit" ? [change.commit] : []),
		issues: includedChanges.flatMap((change) => change.type === "issue" && change.pullRequests.length === 0 ? [change.issue] : []),
		serverUrl,
		excludeContributors: config["exclude-contributors"],
		noAuthorsTemplate: config["no-contributors-template"]
	});
}, collectAndSortAuthors = (params) => {
	let { commits, pullRequests, directCommits = [], issues = [] } = params, includedPullRequestKeys = params.commitsPreFiltered ? void 0 : new Set(pullRequests.map(pullRequestKey)), includedMergeCommitOids = params.commitsPreFiltered ? void 0 : new Set(pullRequests.flatMap((pullRequest) => pullRequest.mergeCommitOid ? [pullRequest.mergeCommitOid] : [])), contributors = new Map(), pullRequestAuthorLogins = new Set(), addAuthor = (author) => {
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
	for (let commit of commits) if ((params.commitsPreFiltered || includedMergeCommitOids.has(commit.oid) || commit.associatedPullRequests?.some((pullRequest) => pullRequest && includedPullRequestKeys.has(pullRequestKey(pullRequest)))) && !(params.excludeMergeCommits && (commit.parentCount ?? 0) > 1)) for (let author of commit.authors ?? (commit.author ? [commit.author] : [])) addAuthor(author);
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
		for (let pr of commit.associatedPullRequests ?? []) pr && pushToMap(byPullRequest, pullRequestKey(pr), index);
	}
	return (pullRequests) => {
		let matchedIndices = new Set();
		for (let pullRequest of pullRequests) {
			if (pullRequest.mergeCommitOid) for (let index of byOid.get(pullRequest.mergeCommitOid) ?? []) matchedIndices.add(index);
			for (let index of byPullRequest.get(pullRequestKey(pullRequest)) ?? []) matchedIndices.add(index);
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
		let key = pullRequestKey(pullRequest);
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
		let prKey = pullRequestKey(pullRequest);
		for (let issue of linkedIssues) {
			let key = issueKey(issue, pullRequest.baseRepository ?? defaultRepository), existing = issueChanges.get(key);
			if (existing) {
				existing.issue = mergeIssueMetadata(existing.issue, issue), existing.pullRequests.some((existingPr) => pullRequestKey(existingPr) === prKey) || (existing.pullRequests.push(pullRequest), existing.pullRequests.sort(comparePullRequestsByMergeOrder));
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
		targetCommitish: params.targetCommitish ?? await adapter.resolveCommitish({
			repository,
			commitish: config.commitish
		}),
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
	let expectedRepository = `${repository.owner}/${repository.name}`.toLowerCase(), matchedLabels = new Set(), includedPullRequestNumbers = new Set(), includedIssueNumbers = new Set();
	for (let change of changes) {
		if (change.type === "commit") continue;
		let evaluation = evaluations.get(change);
		if (evaluation?.included) {
			for (let label of evaluation.matchedLabels) matchedLabels.add(label);
			for (let pullRequest of pullRequestsForChange(change)) includedPullRequestNumbers.add(pullRequest.number);
			change.type !== "issue" || change.issue.repository && change.issue.repository.toLowerCase() !== expectedRepository || includedIssueNumbers.add(change.issue.number);
		}
	}
	return {
		releasePayload,
		labels: [...matchedLabels].sort(),
		pullRequests: [...includedPullRequestNumbers].sort((first, second) => first - second),
		issues: [...includedIssueNumbers].sort((first, second) => first - second)
	};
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
}, isPullRequestMergeRef = (commitish) => /^refs\/(?:pull|merge-requests)\/\d+\/merge$/.test(commitish), protectReleaseInput = (params) => {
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
}, RELEASE_LIST_LOOKUP_THRESHOLD = 1e3, isNonTagRef = (ref) => ref.startsWith("refs/heads/") || ref.startsWith("refs/pull/") || ref.startsWith("refs/merge-requests/"), findPublishedReleaseByRef = (releases, ref) => {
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
	let resolveTargetRelease = (tag) => adapter.capabilities.draftReleases ? draftRelease : releases.find((release) => !release.draft && release.tagName === tag), { commits, issues = [], newContributorLogins, newCommitContributors = [], pullRequests } = changeSet, { releasePayload, labels, pullRequests: includedPullRequests, issues: includedIssues } = await buildReleasePayloadWithMetadata({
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
		pullRequests: includedPullRequests,
		issues: includedIssues
	};
}, unionnhaans1yoi4do$1 = [(data, ctx) => {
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
}), default1ndmbq80u6izbo = computeDefaultValueMorph("publish", create1qjpmal167q2ol(apply1h50d5w1il1ihl, union70lvwf156dqqyNode), !1, {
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
}, intersection15e5taq178e88xNode), actionInputSchema = ((p0, p1, p2, p3) => (checkFacts(describeShape(p0), "an object with keys config-name, token"), checkInput(p0["config-name"], "string = 'release-drafter.yml'"), checkDigest(p1, "uj7l3sfgmv"), created1))(sharedActionInputDefinition, commonConfigDefinition, actionBooleanSchema, actionLatestSchema), actionInputNames = [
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
], actionOutputNames = [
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
	"pull_requests",
	"issues"
], setActionOutput = ({ release, releasePayload, labels, pullRequests, issues }) => {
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
		pull_requests: JSON.stringify(pullRequests),
		issues: JSON.stringify(issues)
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
		let input = parseActionInputs(actionInputNames, actionInputSchema), adapter = createActionGitHubAdapter(input.token), config = mergeInputAndConfig({
			config: await getReleaseDrafterConfig(input["config-name"], context, input.token, adapter.octokit),
			input,
			defaultCommitish: context.ref || context.payload.ref,
			logger: actionLogger
		}), repository = getRepository(), releaseInput = toReleaseInput(input), assets = await resolveReleaseAssets(parseFilePatterns(input.files), input["if-no-files-found"], { logger: actionLogger });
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
