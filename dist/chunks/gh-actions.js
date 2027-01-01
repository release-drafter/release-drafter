import { B as unreadErrors, Ct as warning, D as deepFreeze, F as freeze, G as addErrors, I as own, P as failsWith, R as type, St as setOutput, U as TransformErrors, W as Traversal, X as callMorph, _ as lowercaseString, _t as debug, bt as info, ft as throwOnDefault, it as pipeApplied, ot as pipeTransformed, st as runtimeConfig, v as parseBoolean, vt as error, x as applyNodeErrors, y as parseInteger, yt as getInput } from "./vendor.js";
import { I as unionmzsp1a11bklzeAllows, O as intersectionjwoce80uu70f1Node, T as create1qlp00v14uo0jp, _ as validateDrafterConfig, g as loadConfigChain, v as ConfigLoadError, x as createNodeLocalConfigFileReader } from "./core.js";
import { i as fetchGitHubRepositoryConfig, n as createGitHubOctokit, r as deriveEndpoints, t as createGitHubGraphql } from "./github-adapter.js";
import http from "node:http";
import path from "node:path";
import process from "node:process";
import { existsSync, readFileSync } from "node:fs";
// \0~arktype/union1qaerco1phixtq
var union1qaerco1phixtqAllows = (data, ctx) => {
	switch (data) {
		case "false":
		case "true": return !0;
	}
	return !failsWith(ctx, data, "discriminant", "\"false\" or \"true\"");
}, morph1e3seui1b6gdlkR1 = type.errors, morph1e3seui1b6gdlkAllows = (data) => union1qaerco1phixtqAllows(data), morph1e3seui1b6gdlkApply = (data, ctx) => union1qaerco1phixtqAllows(data, ctx), morph1e3seui1b6gdlkTransform = (data) => {
	let morphed1 = parseBoolean(data);
	return morphed1 instanceof morph1e3seui1b6gdlkR1 ? new TransformErrors(morphed1, data) : morphed1;
}, morph1e3seui1b6gdlk$1 = [
	morph1e3seui1b6gdlkAllows,
	morph1e3seui1b6gdlkApply,
	morph1e3seui1b6gdlkTransform
], morph1e3seui1b6gdlk = freeze({
	tfs: !0,
	tApply: morph1e3seui1b6gdlk$1[1],
	tTransform: morph1e3seui1b6gdlk$1[2],
	allows: morph1e3seui1b6gdlk$1[0]
}), morphzv3w7k1453mvlR1 = type.errors, morphzv3w7k1453mvlR4 = morph1e3seui1b6gdlk, morphzv3w7k1453mvlAllows = (data) => !0, morphzv3w7k1453mvlApply = (data) => !0, morphzv3w7k1453mvlTransform = (data, ctx) => {
	let morphed0 = lowercaseString(data);
	if (morphed0 instanceof morphzv3w7k1453mvlR1) return addErrors(ctx, morphed0), data;
	let morphed1 = pipeTransformed(ctx, morphzv3w7k1453mvlR4, morphed0);
	return ctx._errors !== void 0 && morphed1 === ctx._errors ? data : morphed1;
}, union70lvwf156dqqyAllows = (data) => typeof data == "string" ? morphzv3w7k1453mvlAllows(data) : typeof data == "boolean" && unionmzsp1a11bklzeAllows(data), union70lvwf156dqqyApply = (data, ctx) => typeof data == "string" ? morphzv3w7k1453mvlApply(data, ctx) : typeof data == "boolean" ? unionmzsp1a11bklzeAllows(data, ctx) : !failsWith(ctx, data, "discriminant", "a string or boolean"), union70lvwf156dqqyTransform = (data, ctx) => typeof data == "string" ? morphzv3w7k1453mvlTransform(data, ctx) : data, union70lvwf156dqqy = [
	union70lvwf156dqqyAllows,
	union70lvwf156dqqyApply,
	union70lvwf156dqqyTransform
], union70lvwf156dqqyNode = freeze({
	tfs: !0,
	tApply: union70lvwf156dqqy[1],
	tTransform: union70lvwf156dqqy[2],
	allows: union70lvwf156dqqy[0]
}), apply1tv5vp70qflprr = (node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, union2w3k1q0errr94$1 = [
	(data) => {
		switch (data) {
			case "false":
			case "true": return morph1e3seui1b6gdlkAllows(data);
			case "legacy": return !0;
		}
		return !1;
	},
	(data, ctx) => {
		switch (data) {
			case "false":
			case "true": return morph1e3seui1b6gdlkApply(data, ctx);
			case "legacy": return !0;
		}
		return !failsWith(ctx, data, "discriminant", "\"false\", \"true\" or \"legacy\"");
	},
	(data) => {
		switch (data) {
			case "false":
			case "true": return morph1e3seui1b6gdlkTransform(data);
		}
		return data;
	}
], union2w3k1q0errr94 = freeze({
	tfs: !0,
	tApply: union2w3k1q0errr94$1[1],
	tTransform: union2w3k1q0errr94$1[2],
	allows: union2w3k1q0errr94$1[0]
}), morph6n0gt0w10sdcR1 = type.errors, morph6n0gt0w10sdcR4 = union2w3k1q0errr94, morph6n0gt0w10sdcAllows = (data) => !0, morph6n0gt0w10sdcApply = (data) => !0, morph6n0gt0w10sdcTransform = (data, ctx) => {
	let morphed0 = lowercaseString(data);
	if (morphed0 instanceof morph6n0gt0w10sdcR1) return addErrors(ctx, morphed0), data;
	let morphed1 = pipeTransformed(ctx, morph6n0gt0w10sdcR4, morphed0);
	return ctx._errors !== void 0 && morphed1 === ctx._errors ? data : morphed1;
}, union1k1fv9g0ordwelAllows = (data) => typeof data == "string" ? morph6n0gt0w10sdcAllows(data) : typeof data == "boolean" && unionmzsp1a11bklzeAllows(data), union1k1fv9g0ordwelApply = (data, ctx) => typeof data == "string" ? morph6n0gt0w10sdcApply(data, ctx) : typeof data == "boolean" ? unionmzsp1a11bklzeAllows(data, ctx) : !failsWith(ctx, data, "discriminant", "a string or boolean"), union1k1fv9g0ordwelTransform = (data, ctx) => typeof data == "string" ? morph6n0gt0w10sdcTransform(data, ctx) : data, union1k1fv9g0ordwel = [
	union1k1fv9g0ordwelAllows,
	union1k1fv9g0ordwelApply,
	union1k1fv9g0ordwelTransform
], union1k1fv9g0ordwelNode = freeze({
	tfs: !0,
	tApply: union1k1fv9g0ordwel[1],
	tTransform: union1k1fv9g0ordwel[2],
	allows: union1k1fv9g0ordwel[0]
}), apply1qz7ve0zds40j = (node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, intersection1ax7g1u0j1i7fpAllows = (data, ctx) => Number.isFinite(data) ? !(data % 1 != 0 && failsWith(ctx, data, "divisor", "an integer") || !(data <= 0x1fffffffffffff) && failsWith(ctx, data, "max", "at most 9007199254740991") || !(data > 0) && failsWith(ctx, data, "min", "positive")) : !failsWith(ctx, data, "domain", "a number"), intersection12arwmj1ffvzaxR0 = /^(?:0|-?[1-9]\d*)$/, intersection12arwmj1ffvzaxAllows = (data, ctx) => typeof data == "string" ? intersection12arwmj1ffvzaxR0.test(data) || !failsWith(ctx, data, "pattern", "a well-formed integer string") : !failsWith(ctx, data, "domain", "a string");
type.errors;
var morphc30ocf0lafmtqAllows = (data) => intersection12arwmj1ffvzaxAllows(data), intersection2v5l7q18dmvxjR0 = /^(?:0|-?[1-9]\d*)$/, intersection2v5l7q18dmvxjAllows = (data, ctx) => intersection2v5l7q18dmvxjR0.test(data) || !failsWith(ctx, data, "pattern", "a well-formed integer string"), intersectionjwoce80uu70f1 = intersectionjwoce80uu70f1Node, morph1as1qp308gxtbbR2 = type.errors, morph1as1qp308gxtbbR5 = intersectionjwoce80uu70f1, morph1as1qp308gxtbbApply = (data, ctx) => intersection2v5l7q18dmvxjAllows(data, ctx), morph1as1qp308gxtbbTransform = (data, ctx) => {
	let morphed1 = callMorph(ctx, parseInteger, data);
	if (morphed1 instanceof morph1as1qp308gxtbbR2) return addErrors(ctx, morphed1), data;
	let morphed2 = pipeApplied(ctx, morph1as1qp308gxtbbR5, morphed1);
	return ctx._errors !== void 0 && morphed2 === ctx._errors ? data : morphed2;
}, union1m1vc7z0yvd7npAllows = (data) => !!(intersection1ax7g1u0j1i7fpAllows(data) || morphc30ocf0lafmtqAllows(data)), union1m1vc7z0yvd7npApply = (data, ctx) => typeof data == "number" ? intersection1ax7g1u0j1i7fpAllows(data, ctx) : typeof data == "string" ? morph1as1qp308gxtbbApply(data, ctx) : !failsWith(ctx, data, "discriminant", "a number or a string"), union1m1vc7z0yvd7npTransform = (data, ctx) => typeof data == "string" ? morph1as1qp308gxtbbTransform(data, ctx) : data, union1m1vc7z0yvd7np = [
	union1m1vc7z0yvd7npAllows,
	union1m1vc7z0yvd7npApply,
	union1m1vc7z0yvd7npTransform
], union1m1vc7z0yvd7npNode = freeze({
	tfs: !0,
	tApply: union1m1vc7z0yvd7np[1],
	tTransform: union1m1vc7z0yvd7np[2],
	allows: union1m1vc7z0yvd7np[0]
}), apply1nns1t06akv40 = (node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, intersectionva77sf1b4nkweAllows = (data, ctx) => typeof data == "string" ? data.length >= 1 || !failsWith(ctx, data, "minLength", "non-empty", "Unable to find a token. Please see input 'token'.") : !failsWith(ctx, data, "domain", "a string", "Unable to find a token. Please see input 'token'."), expression1gjisfn1fy0h5o = () => "string >= 1", jsonl5dixm0iqn8g0 = deepFreeze({ message: "Unable to find a token. Please see input 'token'." }), json1gpdfuj02z1crc = deepFreeze({
	domain: {
		domain: "string",
		meta: jsonl5dixm0iqn8g0
	},
	minLength: {
		rule: 1,
		meta: jsonl5dixm0iqn8g0
	},
	meta: jsonl5dixm0iqn8g0
}), created3 = ((allows, attributes) => {
	let validator = (data, pipedFromCtx, onFail) => allows(data) ? data : unreadErrors(allows, data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail);
	return validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault), own(validator, attributes), validator.allows = allows, validator;
})(intersectionva77sf1b4nkweAllows, {
	expression: expression1gjisfn1fy0h5o(),
	description: "a string and non-empty",
	json: json1gpdfuj02z1crc,
	toJSON: () => json1gpdfuj02z1crc
}), resolveActionToken = (inputs) => {
	let token = inputs.token || process.env.GITHUB_TOKEN || "";
	return {
		...inputs,
		token
	};
}, actionBooleanSchema = create1qlp00v14uo0jp(apply1tv5vp70qflprr, union70lvwf156dqqyNode), actionLatestSchema = create1qlp00v14uo0jp(apply1qz7ve0zds40j, union1k1fv9g0ordwelNode), actionPositiveIntegerSchema = create1qlp00v14uo0jp(apply1nns1t06akv40, union1m1vc7z0yvd7npNode), sharedActionInputDefinition = {
	"config-name": "string = 'release-drafter.yml'",
	token: created3
}, defineActionInputNames = () => (names, ..._missing) => names, readActionInputs = (names) => {
	let inputs = {};
	for (let name of names) {
		let value = getInput(name);
		value && (inputs[name] = value);
	}
	return inputs;
}, parseActionInputs = (names, schema, ..._missing) => schema.assert(resolveActionToken(readActionInputs(names))), writeActionOutputs = (names, values) => {
	for (let name of names) {
		let value = values[name];
		value !== void 0 && setOutput(name, value);
	}
}, readEventPayload = (env) => {
	let eventPath = env.GITHUB_EVENT_PATH;
	return eventPath ? existsSync(eventPath) ? JSON.parse(readFileSync(eventPath, "utf8")) : (warning(`GITHUB_EVENT_PATH ${eventPath} does not exist`), {}) : {};
}, context = new class {
	payload = {};
	eventName;
	ref;
	env = process.env;
	constructor(env = process.env) {
		this.hydrate(env);
	}
	hydrate(env = process.env) {
		this.env = env, this.payload = readEventPayload(env), this.eventName = env.GITHUB_EVENT_NAME, this.ref = env.GITHUB_REF;
	}
	get repo() {
		let repository = this.env.GITHUB_REPOSITORY;
		if (repository) {
			let [owner, repo, ...rest] = repository.split("/");
			if (!owner || !repo || rest.length > 0) throw Error("context.repo requires a GITHUB_REPOSITORY environment variable like 'owner/repo'");
			return {
				owner,
				repo
			};
		}
		if (this.payload.repository?.owner?.login && this.payload.repository.name) return {
			owner: this.payload.repository.owner.login,
			repo: this.payload.repository.name
		};
		throw Error("context.repo requires a GITHUB_REPOSITORY environment variable like 'owner/repo'");
	}
}(), PROXY_ENV_VARS = [
	"HTTP_PROXY",
	"http_proxy",
	"HTTPS_PROXY",
	"https_proxy"
], hasProxyEnvVar = (env) => PROXY_ENV_VARS.some((name) => !!env[name]?.trim()), hasNodeEnvProxyEnabled = (env, execArgv) => env.NODE_USE_ENV_PROXY === "1" || execArgv.includes("--use-env-proxy") || /(?:^|\s)--use-env-proxy(?:\s|$)/.test(env.NODE_OPTIONS ?? ""), hasNodeEnvProxyDisabled = (env, execArgv) => env.NODE_USE_ENV_PROXY === "0" || execArgv.includes("--no-use-env-proxy") || /(?:^|\s)--no-use-env-proxy(?:\s|$)/.test(env.NODE_OPTIONS ?? ""), hasConfiguredOrWarnedAboutProxy = !1, configureEnvProxy = (env = process.env, execArgv = process.execArgv, setGlobalProxyFromEnv = http.setGlobalProxyFromEnv) => {
	if (!hasConfiguredOrWarnedAboutProxy && !(!hasProxyEnvVar(env) || hasNodeEnvProxyEnabled(env, execArgv) || hasNodeEnvProxyDisabled(env, execArgv))) {
		if (hasConfiguredOrWarnedAboutProxy = !0, typeof setGlobalProxyFromEnv != "function") warning("Proxy environment variables (HTTP_PROXY/HTTPS_PROXY) are set, but this runner Node.js version does not support automatic proxy configuration. Set NODE_USE_ENV_PROXY=1 in your workflow env or self-hosted runner .env file (or upgrade actions/runner to v2.333.0+).");
		else try {
			setGlobalProxyFromEnv(env);
		} catch (error) {
			let code = typeof error == "object" && error && "code" in error && typeof error.code == "string" ? ` (${error.code})` : "";
			warning(`Failed to configure HTTP proxy from environment variables${code}. Check HTTP_PROXY/HTTPS_PROXY configuration.`);
		}
	}
}, actionLogger = {
	debug,
	info,
	warning,
	error
}, getRepository = () => ({
	owner: context.repo.owner,
	name: context.repo.repo,
	serverUrl: process.env.GITHUB_SERVER_URL ?? "https://github.com"
}), getGitHubAdapterOptions = (token, octokit, graphql) => (octokit || configureEnvProxy(process.env), {
	token,
	serverUrl: process.env.GITHUB_SERVER_URL,
	apiUrl: process.env.GITHUB_API_URL,
	graphqlUrl: process.env.GITHUB_GRAPHQL_URL,
	logger: actionLogger,
	octokit,
	...graphql ? { graphql } : {}
}), getGitHubClientCacheKey = (options) => {
	let { serverUrl, apiUrl, graphqlUrl } = deriveEndpoints(options);
	return `${options.token} ${serverUrl} ${apiUrl} ${graphqlUrl}`;
}, defaultClient, getDefaultGitHubClient = (token) => {
	let options = getGitHubAdapterOptions(token), key = getGitHubClientCacheKey(options);
	if (defaultClient?.key !== key) {
		let octokit = createGitHubOctokit(options), { graphqlUrl } = deriveEndpoints(options);
		defaultClient = {
			key,
			octokit,
			graphql: createGitHubGraphql(octokit, graphqlUrl)
		};
	}
	return defaultClient;
}, getCachedGitHubAdapter = (token, create) => {
	let client = getDefaultGitHubClient(token);
	return client.adapter ??= create(getGitHubAdapterOptions(token, client.octokit, client.graphql)), client.adapter;
}, getGitHubOctokit = (token, factory = createGitHubOctokit) => factory === createGitHubOctokit ? getDefaultGitHubClient(token).octokit : factory(getGitHubAdapterOptions(token)), getGitHubGraphql = (token) => getDefaultGitHubClient(token).graphql, describeConfigTarget = (target) => `${target.scheme}:${target.filepath}${target.repo ? ` (${target.repo.owner}/${target.repo.repo}${target.ref ? `@${target.ref}` : ""})` : ""}`, ConfigError = class extends Error {
	targets;
	position;
	constructor(message, targets, position, options) {
		super(message, options), this.targets = targets, this.position = position, this.name = "ConfigError";
	}
	annotation(repo, headRef) {
		let target = this.targets.length === 1 ? this.targets[0] : void 0, isLocal = target && (target.scheme === "file" || target.repo.owner === repo.owner && target.repo.repo === repo.repo && target.ref === headRef);
		return {
			title: "Invalid Release Drafter configuration",
			...isLocal ? { file: target.filepath } : {},
			...isLocal && this.position ? {
				startLine: this.position.line,
				startColumn: this.position.col
			} : {}
		};
	}
}, getConfigFileFromRepo = async (configTarget, token = process.env.GITHUB_TOKEN ?? "") => fetchGitHubRepositoryConfig(getGitHubOctokit(token), {
	repository: {
		owner: configTarget.repo.owner,
		name: configTarget.repo.repo,
		serverUrl: process.env.GITHUB_SERVER_URL ?? "https://github.com"
	},
	path: configTarget.filepath,
	ref: configTarget.ref
}), toActionConfigTarget = (target) => ({
	scheme: target.scheme,
	filepath: target.path,
	ref: target.ref,
	repo: {
		owner: target.repository.owner,
		repo: target.repository.name
	}
}), nodeLocalConfigReader = createNodeLocalConfigFileReader(), readWorkspaceConfigFile = async (configPath, workspaceRoot) => {
	if (!workspaceRoot) throw Error("env GITHUB_WORKSPACE is not set. Cannot resolve local repo path.");
	info(`Looking for config locally at ${configPath}...`);
	try {
		let file = await nodeLocalConfigReader(configPath, workspaceRoot);
		return info(`Loading from file: ${configPath}`), file;
	} catch (error) {
		if (error?.code === "ENOENT") {
			let failedPath = error.path;
			throw failedPath && path.resolve(failedPath) === path.resolve(workspaceRoot) ? Error(`Root repo path does not exist: ${workspaceRoot}`, { cause: error }) : Error(`Config file not found: ${configPath}. Did you clone your sources ? (ex: using @actions/checkout)`, { cause: error });
		}
		throw error;
	}
};
async function composeConfigGet(configFilename, currentContext, token) {
	debug(`composeConfigGet: Starting config composition with filename: ${configFilename}`), debug(`composeConfigGet: Current context - repo: ${currentContext.repo.owner}/${currentContext.repo.repo}, ref: ${currentContext.ref}`);
	let serverUrl = process.env.GITHUB_SERVER_URL ?? "https://github.com";
	try {
		let { config, files } = await loadConfigChain({
			target: configFilename,
			repository: {
				owner: currentContext.repo.owner,
				name: currentContext.repo.repo,
				serverUrl
			},
			ref: currentContext.ref,
			cwd: process.env.GITHUB_WORKSPACE ?? "",
			localPathMode: "repository",
			logger: actionLogger,
			readLocalFile: readWorkspaceConfigFile,
			reader: { getRepositoryConfig: ({ repository, path: filepath, ref }) => getConfigFileFromRepo({
				scheme: "github",
				filepath,
				ref,
				repo: {
					owner: repository.owner,
					repo: repository.name
				}
			}, token) }
		}), contexts = files.map((file) => toActionConfigTarget(file.target));
		return debug(`composeConfigGet: Resolved ${contexts.length} context(s)`), contexts.forEach((ctx, idx) => {
			debug(`composeConfigGet: Context[${idx}] - scheme: ${ctx.scheme}, filepath: ${ctx.filepath}${ctx.repo ? `, repo: ${ctx.repo.owner}/${ctx.repo.repo}` : ""}`);
		}), debug(`composeConfigGet: Config composition complete with ${Object.keys(config).length} keys`), {
			contexts,
			config
		};
	} catch (error) {
		if (error instanceof ConfigLoadError) {
			let targets = error.targets.map(toActionConfigTarget), detail = error.detail ?? error.message;
			if (error.kind === "read-local") throw Error(`Local load failed. ${detail}`, { cause: error.cause });
			if (error.kind === "read-repo") throw Error(`Repo load failed. ${detail}`, { cause: error.cause });
			if (error.kind === "syntax" || error.kind === "envelope" || error.kind === "unsafe-key") throw new ConfigError(`Invalid config in ${targets.length > 0 ? targets.map(describeConfigTarget).join(", ") : configFilename}:
${detail}`, targets, error.position, { cause: error.cause ?? error });
		}
		throw error;
	}
}
// packages/gh-actions/src/common/config/get-release-drafter-config.ts
var logFetchedConfigs = (contexts) => {
	for (let { filepath, ref, repo, scheme } of contexts) {
		let remotePath = `${repo.owner}/${repo.repo}/${filepath}${ref ? `@${ref}` : ""}`, location = scheme === "file" ? `locally from "${filepath}"` : `from "${remotePath}"${ref ? "" : " on the default branch"}`;
		info(`Config fetched ${location}.`);
	}
}, getReleaseDrafterConfig = async (configName, currentContext, token) => {
	let { config, contexts } = await composeConfigGet(configName, currentContext, token);
	logFetchedConfigs(contexts);
	try {
		return validateDrafterConfig(config);
	} catch (error) {
		throw error instanceof ConfigLoadError && error.kind === "schema" ? new ConfigError(`Invalid Release Drafter config composed from ${contexts.map(describeConfigTarget).join(", ")}:
${error.detail ?? error.message}`, contexts, void 0, error.cause === void 0 ? void 0 : { cause: error.cause }) : error;
	}
};
export { union1k1fv9g0ordwelAllows as C, union70lvwf156dqqyApply as D, union70lvwf156dqqyAllows as E, union70lvwf156dqqyNode as O, union1m1vc7z0yvd7npTransform as S, union1k1fv9g0ordwelTransform as T, actionPositiveIntegerSchema as _, actionLogger as a, union1m1vc7z0yvd7npAllows as b, getGitHubGraphql as c, context as d, defineActionInputNames as f, actionLatestSchema as g, actionBooleanSchema as h, ConfigError as i, union70lvwf156dqqyTransform as k, getGitHubOctokit as l, writeActionOutputs as m, logFetchedConfigs as n, getCachedGitHubAdapter as o, parseActionInputs as p, composeConfigGet as r, getGitHubAdapterOptions as s, getReleaseDrafterConfig as t, getRepository as u, sharedActionInputDefinition as v, union1k1fv9g0ordwelApply as w, union1m1vc7z0yvd7npApply as x, intersectionva77sf1b4nkweAllows as y };
