import * as os from "node:os";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import path, { dirname, isAbsolute, posix, relative, resolve, sep as sep$1 } from "node:path";
import { constants, existsSync, readFileSync } from "node:fs";
import process$1 from "node:process";
import { setTimeout as setTimeout$1 } from "node:timers/promises";
// node_modules/@actions/core/lib/utils.js
/**
* Sanitizes an input into a string so it can be passed into issueCommand safely
* @param input input to sanitize into a string
*/
function toCommandValue(input) {
	if (input === null || input === void 0) return "";
	else if (typeof input === "string" || input instanceof String) return input;
	return JSON.stringify(input);
}
/**
*
* @param annotationProperties
* @returns The command properties to send with the actual annotation command
* See IssueCommandProperties: https://github.com/actions/runner/blob/main/src/Runner.Worker/ActionCommandManager.cs#L646
*/
function toCommandProperties(annotationProperties) {
	if (!Object.keys(annotationProperties).length) return {};
	return {
		title: annotationProperties.title,
		file: annotationProperties.file,
		line: annotationProperties.startLine,
		endLine: annotationProperties.endLine,
		col: annotationProperties.startColumn,
		endColumn: annotationProperties.endColumn
	};
}
// node_modules/@actions/core/lib/command.js
/**
* Issues a command to the GitHub Actions runner
*
* @param command - The command name to issue
* @param properties - Additional properties for the command (key-value pairs)
* @param message - The message to include with the command
* @remarks
* This function outputs a specially formatted string to stdout that the Actions
* runner interprets as a command. These commands can control workflow behavior,
* set outputs, create annotations, mask values, and more.
*
* Command Format:
*   ::name key=value,key=value::message
*
* @example
* ```typescript
* // Issue a warning annotation
* issueCommand('warning', {}, 'This is a warning message');
* // Output: ::warning::This is a warning message
*
* // Set an environment variable
* issueCommand('set-env', { name: 'MY_VAR' }, 'some value');
* // Output: ::set-env name=MY_VAR::some value
*
* // Add a secret mask
* issueCommand('add-mask', {}, 'secretValue123');
* // Output: ::add-mask::secretValue123
* ```
*
* @internal
* This is an internal utility function that powers the public API functions
* such as setSecret, warning, error, and exportVariable.
*/
function issueCommand(command, properties, message) {
	const cmd = new Command(command, properties, message);
	process.stdout.write(cmd.toString() + os.EOL);
}
var CMD_STRING = "::";
var Command = class {
	constructor(command, properties, message) {
		if (!command) command = "missing.command";
		this.command = command;
		this.properties = properties;
		this.message = message;
	}
	toString() {
		let cmdStr = CMD_STRING + this.command;
		if (this.properties && Object.keys(this.properties).length > 0) {
			cmdStr += " ";
			let first = true;
			for (const key in this.properties) if (this.properties.hasOwnProperty(key)) {
				const val = this.properties[key];
				if (val) {
					if (first) first = false;
					else cmdStr += ",";
					cmdStr += `${key}=${escapeProperty(val)}`;
				}
			}
		}
		cmdStr += `${CMD_STRING}${escapeData(this.message)}`;
		return cmdStr;
	}
};
function escapeData(s) {
	return toCommandValue(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}
function escapeProperty(s) {
	return toCommandValue(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A").replace(/:/g, "%3A").replace(/,/g, "%2C");
}
// node_modules/@actions/core/lib/file-command.js
function issueFileCommand(command, message) {
	const filePath = process.env[`GITHUB_${command}`];
	if (!filePath) throw new Error(`Unable to find environment variable for file command ${command}`);
	if (!fs.existsSync(filePath)) throw new Error(`Missing file at path: ${filePath}`);
	fs.appendFileSync(filePath, `${toCommandValue(message)}${os.EOL}`, { encoding: "utf8" });
}
function prepareKeyValueMessage(key, value) {
	const delimiter = `ghadelimiter_${crypto.randomUUID()}`;
	const convertedValue = toCommandValue(value);
	if (key.includes(delimiter)) throw new Error(`Unexpected input: name should not contain the delimiter "${delimiter}"`);
	if (convertedValue.includes(delimiter)) throw new Error(`Unexpected input: value should not contain the delimiter "${delimiter}"`);
	return `${key}<<${delimiter}${os.EOL}${convertedValue}${os.EOL}${delimiter}`;
}
// node_modules/@actions/core/lib/core.js
var __awaiter = void 0 && (void 0).__awaiter || function(thisArg, _arguments, P, generator) {
	function adopt(value) {
		return value instanceof P ? value : new P(function(resolve) {
			resolve(value);
		});
	}
	return new (P || (P = Promise))(function(resolve, reject) {
		function fulfilled(value) {
			try {
				step(generator.next(value));
			} catch (e) {
				reject(e);
			}
		}
		function rejected(value) {
			try {
				step(generator["throw"](value));
			} catch (e) {
				reject(e);
			}
		}
		function step(result) {
			result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected);
		}
		step((generator = generator.apply(thisArg, _arguments || [])).next());
	});
};
/**
* The code to exit an action
*/
var ExitCode;
(function(ExitCode) {
	/**
	* A code indicating that the action was successful
	*/
	ExitCode[ExitCode["Success"] = 0] = "Success";
	/**
	* A code indicating that the action was a failure
	*/
	ExitCode[ExitCode["Failure"] = 1] = "Failure";
})(ExitCode || (ExitCode = {}));
/**
* Gets the value of an input.
* Unless trimWhitespace is set to false in InputOptions, the value is also trimmed.
* Returns an empty string if the value is not defined.
*
* @param     name     name of the input to get
* @param     options  optional. See InputOptions.
* @returns   string
*/
function getInput(name, options) {
	const val = process.env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] || "";
	if (options && options.required && !val) throw new Error(`Input required and not supplied: ${name}`);
	if (options && options.trimWhitespace === false) return val;
	return val.trim();
}
/**
* Sets the value of an output.
*
* @param     name     name of the output to set
* @param     value    value to store. Non-string values will be converted to a string via JSON.stringify
*/
function setOutput(name, value) {
	if (process.env["GITHUB_OUTPUT"] || "") return issueFileCommand("OUTPUT", prepareKeyValueMessage(name, value));
	process.stdout.write(os.EOL);
	issueCommand("set-output", { name }, toCommandValue(value));
}
/**
* Sets the action status to failed.
* When the action exits it will be with an exit code of 1
* @param message add error issue message
*/
function setFailed(message) {
	process.exitCode = ExitCode.Failure;
	error(message);
}
/**
* Writes debug message to user log
* @param message debug message
*/
function debug(message) {
	issueCommand("debug", {}, message);
}
/**
* Adds an error issue
* @param message error issue message. Errors will be converted to string via toString()
* @param properties optional properties to add to the annotation.
*/
function error(message, properties = {}) {
	issueCommand("error", toCommandProperties(properties), message instanceof Error ? message.toString() : message);
}
/**
* Adds a warning issue
* @param message warning issue message. Errors will be converted to string via toString()
* @param properties optional properties to add to the annotation.
*/
function warning(message, properties = {}) {
	issueCommand("warning", toCommandProperties(properties), message instanceof Error ? message.toString() : message);
}
/**
* Writes info to log with console.log.
* @param message info message
*/
function info(message) {
	process.stdout.write(message + os.EOL);
}
// packages/gh-actions/src/common/context.ts
var readEventPayload = (env) => {
	const eventPath = env.GITHUB_EVENT_PATH;
	if (!eventPath) return {};
	if (existsSync(eventPath)) return JSON.parse(readFileSync(eventPath, "utf8"));
	warning(`GITHUB_EVENT_PATH ${eventPath} does not exist`);
	return {};
};
/** GitHub Actions runtime context hydrated from `GITHUB_*` environment variables. */
var ActionContext = class {
	payload = {};
	eventName;
	ref;
	env = process$1.env;
	constructor(env = process$1.env) {
		this.hydrate(env);
	}
	/** Re-read context fields from the provided environment. */
	hydrate(env = process$1.env) {
		this.env = env;
		this.payload = readEventPayload(env);
		this.eventName = env.GITHUB_EVENT_NAME;
		this.ref = env.GITHUB_REF;
	}
	get repo() {
		const repository = this.env.GITHUB_REPOSITORY;
		if (repository) {
			const [owner, repo, ...rest] = repository.split("/");
			if (!owner || !repo || rest.length > 0) throw new Error("context.repo requires a GITHUB_REPOSITORY environment variable like 'owner/repo'");
			return {
				owner,
				repo
			};
		}
		if (this.payload.repository?.owner?.login && this.payload.repository.name) return {
			owner: this.payload.repository.owner.login,
			repo: this.payload.repository.name
		};
		throw new Error("context.repo requires a GITHUB_REPOSITORY environment variable like 'owner/repo'");
	}
};
var context = new ActionContext();
// node_modules/minimatch/dist/esm/index.min.js
var e = (e, r, i) => {
	let a = e instanceof RegExp ? t(e, i) : e, o = r instanceof RegExp ? t(r, i) : r, s = a !== null && o != null && n(a, o, i);
	return s && {
		start: s[0],
		end: s[1],
		pre: i.slice(0, s[0]),
		body: i.slice(s[0] + a.length, s[1]),
		post: i.slice(s[1] + o.length)
	};
};
var t = (e, t) => {
	let n = t.match(e);
	return n ? n[0] : null;
};
var n = (e, t, n) => {
	let r, i, a, o, s, c = n.indexOf(e), l = n.indexOf(t, c + 1), u = c;
	if (c >= 0 && l > 0) {
		if (e === t) return [c, l];
		for (r = [], a = n.length; u >= 0 && !s;) {
			if (u === c) r.push(u), c = n.indexOf(e, u + 1);
			else if (r.length === 1) {
				let e = r.pop();
				e !== void 0 && (s = [e, l]);
			} else (i = r.pop()) !== void 0 && i < a && (a = i, o = l), l = n.indexOf(t, u + 1);
			u = c < l && c >= 0 ? c : l;
		}
		r.length && o !== void 0 && (s = [a, o]);
	}
	return s;
};
var r = `\0SLASH` + Math.random() + `\0`;
var i = `\0OPEN` + Math.random() + `\0`;
var a = `\0CLOSE` + Math.random() + `\0`;
var o = `\0COMMA` + Math.random() + `\0`;
var s = `\0PERIOD` + Math.random() + `\0`;
var c = new RegExp(r, `g`);
var l = new RegExp(i, `g`);
var u = new RegExp(a, `g`);
var d = new RegExp(o, `g`);
var f = new RegExp(s, `g`);
var p = /\\\\/g;
var m = /\\{/g;
var h = /\\}/g;
var g = /\\,/g;
var _ = /\\\./g;
function v(e) {
	return isNaN(e) ? e.charCodeAt(0) : parseInt(e, 10);
}
function y(e) {
	return e.replace(c, `\\`).replace(l, `{`).replace(u, `}`).replace(d, `,`).replace(f, `.`);
}
function ee(e, t) {
	for (let n = 0; n < t.length; n++) e.push(t[n]);
}
function te(t) {
	let n = [], r = ``;
	for (;;) {
		let i = e(`{`, `}`, t);
		if (!i) {
			let e = t.split(`,`);
			return e[0] = r + e[0], ee(n, e), n;
		}
		let { pre: a, body: o, post: s } = i, c = a.split(`,`);
		if (c[0] = r + c[0], c[c.length - 1] += `{` + o + `}`, !s.length) return ee(n, c), n;
		r = c.pop(), ee(n, c), t = s;
	}
}
function ne(e, t = {}) {
	if (!e) return [];
	let { max: n = 1e5, maxLength: c = 4e6, maxDepth: l = 1e3, maxRewrites: u = 1e3 } = t;
	return e.slice(0, 2) === `{}` && (e = `\\{\\}` + e.slice(2)), x(e.replace(p, r).replace(m, i).replace(h, a).replace(g, o).replace(_, s), n, c, l, 0, u, !0).map(y);
}
function re(e) {
	return `{` + e + `}`;
}
function ie(e) {
	return /^-?0\d/.test(e);
}
function ae(e, t) {
	return e <= t;
}
function oe(e, t) {
	return e >= t;
}
function b(e, t, n, r, i, a) {
	let o = [], s = 0;
	for (let c = 0; c < e.length; c++) for (let l = 0; l < n.length; l++) {
		if (o.length >= r) return o;
		let u = e[c] + t + n[l];
		if (!a || u) {
			if (s + u.length > i) return o;
			o.push(u), s += u.length;
		}
	}
	return o;
}
function se(e, t, n, r) {
	let i = e.split(/\.\./), a = [];
	/* c8 ignore start */
	if (i[0] === void 0 || i[1] === void 0) return a;
	/* c8 ignore stop */
	let o = v(i[0]), s = v(i[1]), c = Math.max(i[0].length, i[1].length), l = i.length === 3 && i[2] !== void 0 ? Math.max(Math.abs(v(i[2])), 1) : 1, u = ae;
	s < o && (l *= -1, u = oe);
	let d = i.some(ie), f = 0;
	for (let e = o; u(e, s) && a.length < n; e += l) {
		let n;
		if (t) (n = String.fromCharCode(e)) === `\\` && (n = ``);
		else if (n = String(e), d) {
			let t = c - n.length;
			if (t > 0) {
				let r = Array(t + 1).join(`0`);
				n = e < 0 ? `-` + r + n.slice(1) : r + n;
			}
		}
		if (f + n.length > r) break;
		a.push(n), f += n.length;
	}
	return a;
}
function x(t, n, r, i, o, s, c) {
	if (o > i) return [t];
	let l = [``], u = 0, d = !1, f = !0;
	for (;;) {
		let p = e(`{`, `}`, t);
		if (!p) return b(l, t, [``], n, r, d);
		let m = p.pre;
		if (/\$$/.test(m)) {
			if (l = b(l, m + `{` + p.body + `}`, [``], n, r, d && !p.post.length), f = !1, !p.post.length) break;
			t = p.post;
			continue;
		}
		let h = /^-?\d+\.\.-?\d+(?:\.\.-?\d+)?$/.test(p.body), g = /^[a-zA-Z]\.\.[a-zA-Z](?:\.\.-?\d+)?$/.test(p.body), _ = h || g, v = p.body.indexOf(`,`) >= 0, y;
		if (!_ && !v) {
			if (u < s && p.post.match(/,(?!,).*\}/)) {
				u++, t = p.pre + `{` + p.body + a + p.post, c = !0;
				continue;
			}
			return b(l, m + `{` + p.body + `}` + p.post, [``], n, r, d);
		}
		if (f &&= (d = c && !_, !1), _) y = se(p.body, g, n, r);
		else {
			let e = te(p.body);
			if (e.length === 1 && e[0] !== void 0 && (e = x(e[0], n, r, i, o + 1, s, !1).map(re), e.length === 1)) {
				if (l = b(l, m + e[0], [``], n, r, d && !p.post.length), !p.post.length) break;
				t = p.post;
				continue;
			}
			let a = d && !p.post.length && !m;
			for (let e = 0; a && e < l.length; e++) l[e] && (a = !1);
			y = [];
			let c = 0;
			e: for (let t = 0; t < e.length; t++) {
				let l = x(e[t], n, r, i, o + 1, s, !1);
				for (let e = 0; e < l.length; e++) {
					let t = l[e];
					if (!a || t) {
						if (y.length >= n || c + t.length > r) break e;
						y.push(t), c += t.length;
					}
				}
			}
		}
		if (l = b(l, m, y, n, r, d && !p.post.length), !p.post.length) break;
		t = p.post;
	}
	return l;
}
var S = (e, t) => e === t ? {
	t: `lit`,
	ch: String(e)
} : {
	t: `class`,
	re: RegExp(`^[${e}-${t}]$`)
};
var ce = (e, t) => t.map((t) => [S(e, e), ...t]);
var C = (e, t) => {
	let n = 0;
	for (; n < e.length && e[n] === t[n];) n++;
	if (n) {
		let r = Array.from(e.slice(0, n), (e) => S(+e, +e));
		return C(e.slice(n), t.slice(n)).map((e) => [...r, ...e]);
	}
	if (!e) return [[]];
	let r = +e[0], i = +t[0], a = e.slice(1), o = t.slice(1), s = `0`.repeat(a.length), c = `9`.repeat(a.length), l = [];
	a !== s && l.push(...ce(r++, C(a, c)));
	let u = o === c ? [] : ce(i--, C(s, o));
	return r <= i && l.push([S(r, i), ...Array.from(a, () => S(0, 9))]), l.push(...u), l;
};
var le = (e, t, n) => {
	if (n) return C(String(e).padStart(n, `0`), String(t).padStart(n, `0`));
	let r = [];
	for (let n = String(e).length; n <= String(t).length; n++) {
		let i = Math.max(e, n === 1 ? 0 : 10 ** (n - 1)), a = Math.min(t, 10 ** n - 1);
		r.push(...C(String(i), String(a)));
	}
	return r;
};
var ue = (e, t) => {
	let n = Number(e), r = Number(t);
	if (!Number.isSafeInteger(n) || !Number.isSafeInteger(r)) return;
	n > r && ([n, r] = [r, n]);
	let i = /^-?0\d/.test(e) || /^-?0\d/.test(t) ? Math.max(e.length, t.length) : 0, a = [];
	if (n < 0) {
		let e = le(Math.max(-r, 1), -n, i && i - 1);
		a.push(...e.map((e) => [{
			t: `lit`,
			ch: `-`
		}, ...e]));
	}
	return r >= 0 && a.push(...le(Math.max(n, 0), r, i)), a;
};
var de = {
	"[:alnum:]": [`\\p{L}\\p{Nl}\\p{Nd}`],
	"[:alpha:]": [`\\p{L}\\p{Nl}`],
	"[:ascii:]": [`\\x00-\\x7f`],
	"[:blank:]": [`\\p{Zs}\\t`],
	"[:cntrl:]": [`\\p{Cc}`],
	"[:digit:]": [`\\p{Nd}`],
	"[:graph:]": [`\\p{Z}\\p{C}`, !0],
	"[:lower:]": [`\\p{Ll}`],
	"[:print:]": [`\\p{C}`, !0],
	"[:punct:]": [`\\p{P}\\p{S}`],
	"[:space:]": [`\\p{Z}\\t\\r\\n\\v\\f`],
	"[:upper:]": [`\\p{Lu}`],
	"[:word:]": [`\\p{L}\\p{Nl}\\p{Nd}\\p{Pc}`],
	"[:xdigit:]": [`A-Fa-f0-9`]
};
var w = (e) => e.replace(/[[\]\\^-]/g, `\\$&`);
var T = /$./;
var et = (e, t, n = !1, r) => {
	let i = (e) => {
		let t = r ? e.normalize(r) : e;
		return [...t].length === 1 ? t : e;
	}, a = t;
	if (e.charAt(a) !== `[`) throw Error(`not in a brace expression`);
	let o = [], s = [], c = a + 1, l = !1, u = !1, d = !1, f = a, p = ``;
	e: for (; c < e.length;) {
		let t = String.fromCodePoint(e.codePointAt(c));
		if ((t === `!` || t === `^`) && c === a + 1) {
			d = !0, c++;
			continue;
		}
		if (t === `]` && l && !u) {
			f = c + 1;
			break;
		}
		if (l = !0, t === `\\` && !u) {
			u = !0, c++;
			continue;
		}
		if (t === `[` && !u) {
			for (let [t, [n, r]] of Object.entries(de)) if (e.startsWith(t, c)) {
				if (p) return [T, e.length - a];
				c += t.length, r ? s.push(n) : o.push(n);
				continue e;
			}
		}
		u = !1;
		let n = i(t);
		p ? (n.codePointAt(0) > p.codePointAt(0) ? o.push(w(p) + `-` + w(n)) : n === p && o.push(w(n)), p = ``, c += t.length) : e.startsWith(`-]`, c + t.length) ? (o.push(w(n + `-`)), c += t.length + 1) : e.startsWith(`-`, c + t.length) ? (p = n, c += t.length + 1) : (o.push(w(n)), c += t.length);
	}
	if (f < c) return [T, 0];
	if (!o.length && !s.length) return [T, e.length - a];
	let m = `[` + (d ? `^` : ``) + o.join(``) + `]`, h = `[` + (d ? `` : `^`) + s.join(``) + `]`, g = `^` + (o.length && s.length ? `(` + m + `|` + h + `)` : o.length ? m : h);
	return [new RegExp(g, n ? `iu` : `u`), f - a];
};
var E = {
	t: `match`,
	id: 0
};
var D = (e) => ({
	t: `lit`,
	ch: e
});
var tt = (e) => e.replace(/[\\^$.*+?()[\]{}|/]/g, `\\$&`);
var nt = (e) => RegExp(`^${tt(e)}$`, `iu`);
var O = /* @__PURE__ */ new Map();
var rt = (e) => {
	let t = O.get(e);
	return t || (t = nt(e), O.size >= 1e3 && O.clear(), O.set(e, t)), t;
};
var k = (e, t) => {
	if (t === e.ch) return !0;
	if (!e.re) return !1;
	let n = t.charCodeAt(0);
	if (n >= 128) return e.re.test(t);
	let r = e.ascii ??= /* @__PURE__ */ new Uint8Array(128);
	return r[n] ||= e.re.test(t) ? 1 : 2, r[n] === 1;
};
var it = (e, t, n, r, i) => {
	let a = [];
	for (let o = 0; o < e.length;) {
		let s = String.fromCodePoint(e.codePointAt(o));
		if (i) {
			let t = s === `\\` && e.startsWith(i, o + 1) ? 1 : 0;
			if (t || s === i) {
				let n = o + t + i.length, r = e.indexOf(i, n), s = /^(-?\d+)\.\.(-?\d+)$/.exec(e.slice(n, r)), c = r !== -1 && s && ue(s[1], s[2]);
				if (c) {
					a.push({
						t: `ext`,
						type: `@`,
						alts: c
					}), o = r + i.length;
					continue;
				}
			}
		}
		if (s === `\\`) {
			let t = e.codePointAt(o + 1), n = t === void 0 ? s : String.fromCodePoint(t);
			a.push(D(n)), o += 1 + n.length;
		} else {
			if (s === `[`) {
				let [n, i] = et(e, o, t, r);
				if (i) {
					a.push({
						t: `class`,
						re: n
					}), o += i;
					continue;
				}
			}
			!n && `!?+*@`.includes(s) && e[o + 1] === `(` ? (a.push({
				t: `open`,
				type: s
			}), o += 2) : (a.push(!n && s === `|` ? { t: `bar` } : !n && s === `)` ? { t: `close` } : s === `*` ? { t: `star` } : s === `?` ? { t: `any` } : D(s)), o += s.length);
		}
	}
	return a;
};
var at = (e) => {
	let t = /* @__PURE__ */ new Map(), n = [];
	return e.forEach((e, r) => {
		e.t === `open` ? n.push(r) : e.t === `close` && n.length && t.set(n.pop(), r);
	}), t;
};
var ot = (e, t, n, r, i) => {
	let a = [], o = [a];
	for (let s = n; s < r; s++) {
		let n = e[s], r = t.get(s);
		if (n.t === `open` && r !== void 0) {
			let i = ot(e, t, s + 1, r, !1);
			a.push({
				t: `ext`,
				type: n.type,
				alts: i
			}), s = r;
		} else n.t === `bar` && !i ? o.push(a = []) : n.t === `open` ? a.push(D(n.type), D(`(`)) : n.t === `bar` ? a.push(D(`|`)) : n.t === `close` ? a.push(D(`)`)) : a.push(n);
	}
	return o;
};
var st = (e, t) => {
	let n = [], r = ``, i = () => {
		for (let e of r.normalize(t)) n.push(D(e));
		r = ``;
	};
	for (let a of e) a.t === `lit` ? r += a.ch : (i(), n.push(a.t === `ext` ? {
		...a,
		alts: a.alts.map((e) => st(e, t))
	} : a));
	return i(), n;
};
var ct = (e, t) => {
	let n = 1, r = (e) => ({
		t: `split`,
		id: n++,
		out: e
	}), i = (e, t) => e.reduceRight((e, t) => a(t, e), t), a = (e, a) => {
		switch (e.t) {
			case `lit`:
				let r = t ? rt(e.ch) : void 0;
				return {
					t: `lit`,
					id: n++,
					ch: e.ch,
					re: r,
					next: a
				};
			case `any`:
			case `star`: return {
				t: e.t,
				id: n++,
				next: a
			};
			case `class`: return {
				t: `class`,
				id: n++,
				re: e.re,
				next: a
			};
		}
		let o = (t) => e.alts.map((e) => i(e, t));
		switch (e.type) {
			case `@`: return r(o(a));
			case `?`: return r([a, ...o(a)]);
			case `!`: return {
				t: `neg`,
				id: n++,
				sub: r(o(E)),
				next: a
			};
		}
		let s = r([]), c = r(o(s));
		return s.out.push(a, c), e.type === `*` ? s : c;
	};
	return [i(e, E), n];
};
var lt = (e) => {
	let t = [], n = /* @__PURE__ */ new Set(), r = (e) => e.t === `match` ? `match` : String(e.id), i = (e, a) => {
		if (e.t === `match` || n.has(e)) return;
		n.add(e);
		let o = (n) => t.push(`${a}${e.id}: ${n}`);
		switch (e.t) {
			case `split`:
				o(`split -> ${e.out.map(r).join(`, `)}`);
				for (let t of e.out) i(t, a);
				return;
			case `neg`: return o(`!(${r(e.sub)}) -> ${r(e.next)}`), i(e.sub, a + `  `), i(e.next, a);
			case `lit`:
				o(`${JSON.stringify(e.ch)} -> ${r(e.next)}`);
				break;
			case `class`:
				o(`${e.re} -> ${r(e.next)}`);
				break;
			default: o(`${e.t === `any` ? `?` : `*`} -> ${r(e.next)}`);
		}
		i(e.next, a);
	};
	return i(e, ``), [`start -> ${r(e)}`, ...t].join(`
`);
};
var ut = class {
	gen;
	threads = [];
	match = !1;
	runs = [];
	ids = [];
	constructor(e) {
		this.gen = e;
	}
	get dead() {
		return !this.threads.length && !this.match && !this.runs.length;
	}
};
var dt = 0;
var en = 0;
var A = (e = 1) => {
	if ((dt += e) > en) throw RangeError(`pattern is too complex to match`);
};
var tn = (e, t) => (A(), e.ids.length !== t.ids.length || e.runs.length !== t.runs.length || e.ids.some((e, n) => e !== t.ids[n]) ? !1 : e.runs.every((e) => t.runs.some((t) => t.neg === e.neg && tn(t.state, e.state))));
var nn = (e) => ({
	has: new Float64Array(e),
	seen: new Float64Array(e),
	gen: 0
});
var j = class {
	dots;
	dotStart;
	#e;
	constructor(e, t, n) {
		this.dots = e, this.dotStart = t, this.#e = n;
	}
	state() {
		return new ut(++this.#e.gen);
	}
	done(e) {
		return A(e.threads.length + 1), e.ids = e.threads.map((e) => e.id).sort((e, t) => e - t), e.match && e.ids.unshift(E.id), e;
	}
	#t(e, t) {
		let { seen: n } = this.#e;
		return n[t.id] !== e.gen && (n[t.id] = e.gen, !0);
	}
	#n(e, t) {
		let { has: n } = this.#e;
		return n[t.id] !== e.gen && (n[t.id] = e.gen, e.threads.push(t), !0);
	}
	restricted(e, t) {
		return t && (this.dots || this.dotStart && e === 0);
	}
	add(e, t, n, r) {
		switch (A(), t.t) {
			case `split`:
				if (!this.#t(e, t)) return;
				for (let i of t.out) this.add(e, i, n, r);
				return;
			case `neg`:
				if (!this.#t(e, t)) return;
				let i = this.state();
				return this.add(i, t.sub, n, !1), this.done(i), this.addRun(e, {
					t: `run`,
					neg: t,
					state: i
				}, n, r);
			case `star`:
				if (this.restricted(n, r)) return;
				this.#n(e, t) && this.add(e, t.next, n, r);
				return;
			case `match`:
				e.match = !0;
				return;
			default: this.#n(e, t);
		}
	}
	addRun(e, t, n, r) {
		for (let n of e.runs) if (n.neg === t.neg && tn(n.state, t.state)) return;
		e.runs.push(t), t.state.match || this.add(e, t.neg.next, n, r);
	}
	step(e, t, n, r) {
		let i = this.state();
		for (let a of e.threads) switch (a.t) {
			case `lit`:
				k(a, t) && this.add(i, a.next, n + 1, r);
				break;
			case `any`:
				this.restricted(n, r) || this.add(i, a.next, n + 1, r);
				break;
			case `class`:
				!this.restricted(n, r) && a.re.test(t) && this.add(i, a.next, n + 1, r);
				break;
			case `star`: this.restricted(n, r) || this.add(i, a, n + 1, r);
		}
		if (!this.restricted(n, r)) for (let a of e.runs) {
			if (a.state.dead) {
				this.addRun(i, a, n + 1, r);
				continue;
			}
			let e = this.step(a.state, t, n, !1);
			this.addRun(i, {
				t: `run`,
				neg: a.neg,
				state: e
			}, n + 1, r);
		}
		return this.done(i);
	}
};
var rn = (e) => {
	A(e.ids.length + 1);
	let t = e.ids.join();
	return e.runs.length ? `${t}|${e.runs.map((e) => `${e.neg.id}(${rn(e.state)})`).sort().join(`|`)}` : t;
};
var an = class {
	#e;
	#t = /* @__PURE__ */ new Map();
	#n = 0;
	#r;
	#i;
	#a;
	#o;
	constructor(e, t) {
		this.#e = e, this.#a = new j(!1, !1, t), this.#o = new j(!1, !0, t);
	}
	#s(e) {
		return {
			state: e,
			match: e.match,
			dead: e.dead,
			next: /* @__PURE__ */ new Map()
		};
	}
	#c(e) {
		let t = rn(e), n = this.#t.get(t);
		if (n) return n;
		this.#n > 262144 && this.#l();
		let r = this.#s(e);
		return this.#t.set(t, r), this.#n += t.length + 1, r;
	}
	#l() {
		this.#t.clear(), this.#n = 0, this.#r = void 0, this.#i = void 0;
	}
	start(e) {
		if (e) {
			if (this.#i) return this.#i;
			let e = this.#o.state();
			return this.#o.add(e, this.#e, 0, !0), this.#i = this.#s(this.#o.done(e));
		}
		if (this.#r) return this.#r;
		let t = this.#a.state();
		return this.#a.add(t, this.#e, 0, !0), this.#r = this.#c(this.#a.done(t));
	}
	next(e, t) {
		let n = t.charCodeAt(0), r = n < 128 ? void 0 : e.next.get(t);
		if (r) return r;
		let i = e === this.#i ? this.#c(this.#o.step(e.state, t, 0, !0)) : this.#c(this.#a.step(e.state, t, 1, !0));
		return n < 128 ? (e.ascii || (e.ascii = Array(128), this.#n += 128), e.ascii[n] = i) : e.next.set(t, i), this.#n++, i;
	}
};
var on = (e) => {
	let t = [];
	for (let n = e; n.t !== `match`; n = n.next) {
		if (n.t === `split` || n.t === `neg`) return;
		t.push(n);
	}
	return t;
};
var sn = (e, t, n, r) => {
	let i = e.length - 1;
	for (; i >= 0 && e[i].t !== `star`;) i--;
	let a = 0, o = n, s = -1, c = 0;
	for (; o < r;) {
		let n = e[a];
		if (n?.t === `star`) {
			if (a === i) {
				let t = r - (e.length - ++a);
				if (t < o) return !1;
				o = t, s = -1;
				continue;
			}
			s = a++, c = o;
			continue;
		}
		let l = t[o];
		if (n && (n.t === `any` || n.t === `lit` && k(n, l) || n.t === `class` && n.re.test(l))) a++, o++;
		else {
			if (s === -1) return !1;
			a = s + 1, o = ++c;
		}
	}
	for (; e[a]?.t === `star`;) a++;
	return a === e.length;
};
var cn = (e) => {
	let t = 0, n = 0;
	for (let r of e) {
		let [e, i] = ln(r);
		t += e, n += i;
	}
	return [t, n];
};
var ln = (e) => {
	if (e.t === `star`) return [0, 1 / 0];
	if (e.t !== `ext`) return [1, 1];
	if (e.type === `!`) return [0, 1 / 0];
	let t = e.alts.map(cn), n = Math.min(...t.map((e) => e[0])), r = Math.max(...t.map((e) => e[1])), i = r === 0 ? 0 : 1 / 0;
	return e.type === `@` ? [n, r] : e.type === `?` ? [0, r] : e.type === `*` ? [0, i] : [n, i];
};
var un = (e, t, n) => {
	for (let r = 0; r < e.length; r++) if (!k(e[r], t[n + r])) return !1;
	return !0;
};
var dn = /[/\ud800-\udfff]/;
var er = /[\ud800-\udfff]/;
var M = (e) => er.test(e) ? [...e] : e;
var tr = (e) => {
	if (e.includes(`/`)) throw Error(`can only match a single path portion, got: ` + e);
};
var nr = class {
	pattern;
	options;
	#e;
	#t;
	#n;
	#r;
	#i;
	#a = !1;
	#o;
	#s;
	#c = !1;
	#l = 0;
	#u = 1 / 0;
	#d = [];
	#f = [];
	#p;
	#m;
	#h = !1;
	#g;
	#_;
	constructor(e, t = {}) {
		if (e.includes(`/`)) throw Error(`can only match a single path portion, got pattern: ` + e);
		this.pattern = e, this.options = t;
		let { nocase: n = !1, noext: r = !1, normalize: i } = t;
		this.#_ = i === !0 ? `NFC` : i || void 0;
		let a = /^[?*+@]\(\)$/.test(e), o = it(e, n, r || a, this.#_, t.rangeMark), [s] = ot(o, at(o), 0, o.length, !0);
		this.#_ && (s = st(s, this.#_));
		let [c, l] = ct(s, n);
		if (this.#e = c, this.#t = l, s.every((e) => e.t === `lit`)) this.#i = s.map((e) => e.ch).join(``), this.#a = n;
		else {
			let e = (e) => e.t === `lit` ? n ? {
				ch: e.ch,
				re: rt(e.ch)
			} : { ch: e.ch } : void 0;
			for (let t of s) {
				let n = e(t);
				if (!n) break;
				this.#d.push(n);
			}
			for (let t = s.length - 1; t >= 0; t--) {
				let n = e(s[t]);
				if (!n) break;
				this.#f.unshift(n);
			}
			this.#h = !!(this.#d.length || this.#f.length), n || (this.#p = this.#d.map((e) => e.ch).join(``), this.#m = this.#f.map((e) => e.ch).join(``)), this.#s = on(this.#e)?.slice(this.#d.length, -this.#f.length || void 0), this.#c = !!this.#s?.every((e) => e.t === `star` || e.t === `any`);
			let [t, r] = cn(s);
			this.#l = t, this.#u = r;
		}
	}
	test(e) {
		return this.#_ ? (tr(e), this.#v(e.normalize(this.#_))) : dn.test(e) ? (tr(e), this.#v(e, [...e])) : this.#v(e, e);
	}
	testUnchecked(e) {
		return this.#v(this.#_ ? e.normalize(this.#_) : e);
	}
	#v(e, t) {
		if (this.#i !== void 0) return this.#a ? (this.#o ??= nt(this.#i)).test(e) : e === this.#i;
		let n = this.#l, r = this.#u;
		if (t === void 0) {
			let i = e.length, a = i + 1 >> 1;
			if (i < n || a > r) return !1;
			(a < n || i > r) && (t = M(e));
		}
		if (t !== void 0 && (t.length < n || t.length > r)) return !1;
		let i = this.#d.length;
		if (this.#h) {
			if (this.#p !== void 0 && this.#m !== void 0) {
				if (!e.startsWith(this.#p) || !e.endsWith(this.#m)) return !1;
			} else {
				t ??= M(e);
				let n = t.length - this.#f.length;
				if (!un(this.#d, t, 0) || !un(this.#f, t, n)) return !1;
			}
		}
		let a = !this.options.dot && e.startsWith(`.`);
		if (this.#s) {
			if (e === `.` || e === `..` || a && !i) return !1;
			if (this.#c) return !0;
			t ??= M(e);
			let n = t.length - this.#f.length;
			return sn(this.#s, t, i, n);
		}
		if (t ??= M(e), dt = 0, en = Math.min(16 * (t.length + 1) * this.#t, 4194304), e === `.` || e === `..`) {
			this.#n ??= nn(this.#t);
			let e = this.#r ??= new j(!0, !1, this.#n), n = e.state();
			e.add(n, this.#e, 0, !0);
			let r = e.done(n);
			for (let n = 0; n < t.length; n++) r = e.step(r, t[n], n, !0);
			return r.match;
		}
		this.#n ??= nn(this.#t);
		let o = this.#g ??= new an(this.#e, this.#n), s = o.start(a), c = t === e;
		for (let n = 0; n < t.length; n++) {
			if (s.dead) return !1;
			let r = c ? e.charCodeAt(n) : t[n].charCodeAt(0);
			s = s.ascii?.[r] ?? o.next(s, t[n]);
		}
		return s.match;
	}
	toString() {
		return lt(this.#e);
	}
};
var N = (e) => {
	if (typeof e != `string`) throw TypeError(`invalid pattern`);
	if (e.length > 65536) throw TypeError(`pattern is too long`);
};
var rr = (e, { windowsPathsNoEscape: t = !1, allowWindowsEscape: n, magicalBraces: r = !1 } = {}) => {
	let i = t || n === !1, a = r ? i ? e.replace(/[?*()[\]{}]/g, `[$&]`) : e.replace(/[?*()[\]\\{}]/g, `\\$&`) : i ? e.replace(/[?*()[\]]/g, `[$&]`) : e.replace(/[?*()[\]\\]/g, `\\$&`), o = a.charAt(0);
	return o === `#` ? (i ? `[#]` : `\\#`) + a.slice(1) : o === `!` ? (i ? `@(!)` : `\\!`) + a.slice(1) : a;
};
var P = (e, { windowsPathsNoEscape: t = !1, allowWindowsEscape: n, magicalBraces: r = !0 } = {}) => {
	let i = t || n === !1;
	return i && e.startsWith(`@(!)`) ? `!` + P(e.slice(4), {
		windowsPathsNoEscape: i,
		magicalBraces: r
	}) : r ? i ? e.replace(/\[([^/\\])\]/g, `$1`) : e.replace(/\\.|\[([^/\\])\]/g, (e, t) => t ?? e).replace(/\\([^/])/g, `$1`) : i ? e.replace(/\[([^/\\{}])\]/g, `$1`) : e.replace(/\\.|\[([^/\\{}])\]/g, (e, t) => t ?? e).replace(/\\([^/{}])/g, `$1`);
};
var F = 1e5;
var I = (e) => Number.isFinite(e) ? e : void 0;
var L = `allowWindowsEscape`;
var R = (e, t, n) => (N(t), !n?.nocomment && t.charAt(0) === `#` ? !1 : dr(t, n).match(e));
var z = /* @__PURE__ */ new Map();
var ir = /* @__PURE__ */ new Map();
var B = 0;
var V = 0;
var H = 4096;
var ar = (e) => {
	let t = 0;
	for (let n of e.globSet) if ((t += n.length + 1) > H) return t;
	let n = 0;
	for (let t of e.globParts) {
		for (let e of t) n += e.length + 1;
		if (n > H) return n;
	}
	return e.pattern.length + Math.max(t, n);
};
var or = (e) => e === void 0 ? 0 : e ? 2 : 1;
var sr = new Map(Object.keys({
	nobrace: 0,
	nocomment: 0,
	nonegate: 0,
	noglobstar: 0,
	noext: 0,
	nonull: 0,
	partial: 0,
	dot: 0,
	nocase: 0,
	nocaseMagicOnly: 0,
	magicalBraces: 0,
	matchBase: 0,
	flipNegate: 0,
	preserveMultipleSlashes: 0,
	windowsNoMagicRoot: 0
}).map((e, t) => [e, 24 * 3 ** t]));
var U = (e) => JSON.stringify(lr(e), (e, t) => typeof t == `string` ? `s` + t : typeof t == `number` && !Number.isFinite(t) ? `n` + t : t);
var cr = (e) => {
	let t = 0, n = !1;
	for (let r in e) {
		let i = e[r];
		switch (r) {
			case `windowsPathsNoEscape`:
				i && (n = !0);
				break;
			case L:
				i === !1 && (n = !0);
				break;
			case `platform`: {
				let n = i || W;
				if (n === W) break;
				if (n === `darwin`) t += 3;
				else if (n === `win32`) t += 6;
				else if (n === `linux`) t += 9;
				else return U(e);
				break;
			}
			case `optimizationLevel`:
				if (i === void 0) break;
				t += i >= 2 ? 1 : i >= 1 ? 0 : 2;
				break;
			case `braceExpandMax`:
				if ((I(i) ?? F) !== F) return U(e);
				break;
			case `maxGlobstarRecursion`:
				if ((I(i) ?? 200) !== 200) return U(e);
				break;
			case `normalize`:
				if (i !== void 0) return U(e);
				break;
			default: t += (sr.get(r) ?? 0) * or(i);
		}
	}
	return n ? t + 12 : t;
};
var lr = (e) => {
	let t = Object.create(null);
	for (let n in e) t[n] = e[n];
	return t;
};
var ur = {};
var dr = (e, t) => {
	t ||= ur;
	let n = cr(t), r = z.get(n)?.get(e);
	if (r) return r;
	r = ir.get(n)?.get(e) ?? new $(e, lr(t));
	let i = ar(r);
	if (i > H) return r;
	(B >= 256 || V + i > 32768) && (ir = z, z = /* @__PURE__ */ new Map(), B = 0, V = 0);
	let a = z.get(n);
	return a || z.set(n, a = /* @__PURE__ */ new Map()), a.set(e, r), B++, V += i, r;
};
var W = typeof process == `object` && process ? process.env?.__MINIMATCH_TESTING_PLATFORM__ || process.platform : `posix`;
var ei = {
	win32: { sep: `\\` },
	posix: { sep: `/` }
};
var ti = W === `win32` ? ei.win32.sep : ei.posix.sep;
R.sep = ti;
var G = Symbol(`globstar **`);
R.GLOBSTAR = G;
var ni = (e, t) => {
	let n;
	return (r) => (n ??= dr(e, t)).match(r);
};
R.filter = ni;
var K = (e, t = {}) => Object.assign({}, e, t);
var ri = (e) => {
	if (!e || typeof e != `object` || !Object.keys(e).length) return R;
	let t = R;
	return Object.assign((n, r, i = {}) => t(n, r, K(e, i)), {
		Minimatch: class extends t.Minimatch {
			constructor(t, n = {}) {
				super(t, K(e, n));
			}
			static defaults(n) {
				return t.defaults(K(e, n)).Minimatch;
			}
		},
		unescape: (n, r = {}) => t.unescape(n, K(e, r)),
		escape: (n, r = {}) => t.escape(n, K(e, r)),
		filter: (n, r = {}) => t.filter(n, K(e, r)),
		defaults: (n) => t.defaults(K(e, n)),
		braceExpand: (n, r = {}) => t.braceExpand(n, K(e, r)),
		match: (n, r, i = {}) => t.match(n, r, K(e, i)),
		sep: t.sep,
		GLOBSTAR: G
	});
};
R.defaults = ri;
var q = (e, t = {}) => {
	if (N(e), t.nobrace || !/\{(?:(?!\{).)*\}/.test(e)) return [e];
	let n = e.replace(/\\\\/g, `\\\\\\\\`);
	return (t.windowsPathsNoEscape || t[L] === !1) && (n = n.replace(/\[([{}])\]/g, `[\\$1]`)), ne(n, { max: I(t.braceExpandMax) });
};
R.braceExpand = q;
var ii = /(?<![\\$])\{(-?\d+)\.\.(-?\d+)\}/g;
var ai = (e, t) => {
	let n = [];
	for (let r = 0; r < e.length; r++) {
		let i = e.charAt(r);
		if (i === `\\`) r++;
		else if (i === t) {
			if (n.some((e) => e !== `@` && e !== `?`)) return !0;
		} else e.charAt(r + 1) === `(` && `!?+*@`.includes(i) ? (n.push(i), r++) : i === `)` && n.pop();
	}
	return !1;
};
var oi = (e, t, n = {}) => {
	let r = new $(t, n);
	return e = e.filter((e) => r.match(e)), r.options.nonull && !e.length && e.push(t), e;
};
R.match = oi;
var si = /[?*]|[+@!]\(.*?\)|\[|\]/;
var ci = (e, t) => {
	let n = t + 1;
	(e.charAt(n) === `!` || e.charAt(n) === `^`) && n++;
	let r = !1;
	for (; n < e.length; n++) {
		let t = e.charAt(n);
		if (t === `]` && r) return n;
		r = !0, t === `\\` && n++;
	}
	return -1;
};
var li = (e, t) => {
	if (!t && /^[?*+@]\(\)$/.test(e)) return e;
	let n = ``;
	for (let r = 0; r < e.length; r++) {
		let i = e.charAt(r);
		if (i === `\\`) n += e.charAt(++r) || i;
		else if (i === `*` || i === `?`) return;
		else if (i === `[`) {
			let t = ci(e, r);
			if (t === -1) {
				n += i;
				continue;
			}
			let a = e.slice(r + 1, t);
			if (a.startsWith(`\\`) && (a = a.slice(1)), [...a].length !== 1 || `!^`.includes(e.charAt(r + 1))) return;
			n += a, r = t;
		} else if (!t && `+@!`.includes(i) && e.charAt(r + 1) === `(` && e.includes(`)`, r + 2)) return;
		else n += i;
	}
	return n;
};
var ui = (e) => {
	let t = 0;
	for (let n = 0; n < e.length - 1; n++) {
		let r = e.charAt(n);
		r === `\\` ? n++ : `+@!?*`.includes(r) && e.charAt(n + 1) === `(` && (t++, n++);
	}
	return t;
};
var di = (e) => {
	if (ui(e) > 256) throw TypeError(`pattern has too many extglobs`);
};
var ea = (e) => {
	if (/^[?*+@]\(\)$/.test(e) || e.includes(`[:`)) return !1;
	let t = 0;
	for (let n = 0; n < e.length; n++) {
		let r = e.charAt(n);
		if (r === `\\`) {
			if (++n === e.length) return !1;
		} else if (r === `[`) {
			let t = ci(e, n);
			if (t === -1) return !1;
			n = t;
		} else if (`+@!?*`.includes(r) && e.charAt(n + 1) === `(`) t++, n++;
		else if (r === `)`) {
			if (!t--) return !1;
		} else if (r === `|` && !t) return !1;
	}
	return !t;
};
var ta;
var na;
var J = (e, t) => typeof e == `string` ? t === e : t !== `` && e.testUnchecked(t);
var ra = (e, t, n, r, i) => J(e, t) ? n : r !== void 0 && J(e, r) ? i : -1;
var ia = (e) => e === `.` || e === `..`;
var aa = (e) => typeof e == `string` && /^[a-z]:$/i.test(e);
var Y = (e) => typeof e == `string` && /^unc$/i.test(e);
var oa = (e) => {
	if (e[0] !== `` || e[1] !== ``) return -1;
	let t = e[2] === `?` ? Y(e[3]) ? 4 : -1 : 2, n = e[t], r = e[t + 1];
	return t !== -1 && n !== void 0 && n !== `` && n !== G && r !== void 0 && r !== `` && r !== G ? t : -1;
};
var X = (e, t) => !ia(e) && (t || !e.startsWith(`.`));
var Z = (e, t, n, r, i) => {
	for (let a = t; a < n;) {
		if (e.charCodeAt(a) === 46) {
			if (!r) return !0;
			let t = e.charCodeAt(a + 1) === 46 ? a + 2 : a + 1;
			if (t >= n || Q(e.charCodeAt(t), i)) return !0;
		}
		let t = sa(e, a, i);
		if (t === -1) return !1;
		for (a = t + 1; a < n && Q(e.charCodeAt(a), i);) a++;
	}
	return !1;
};
var Q = (e, t) => t === `/` ? e === 47 : t === `\\` ? e === 92 : e === 47 || e === 92;
var sa = (e, t, n) => {
	if (n !== `both`) return e.indexOf(n, t);
	let r = e.indexOf(`/`, t), i = e.indexOf(`\\`, t);
	return r === -1 ? i : i === -1 ? r : Math.min(r, i);
};
var ca = (e, t, n) => n === `both` ? Math.max(e.lastIndexOf(`/`, t), e.lastIndexOf(`\\`, t)) : e.lastIndexOf(n, t);
var la = {};
var $ = class {
	options;
	set;
	pattern;
	windowsPathsNoEscape;
	nonegate;
	negate;
	comment;
	empty;
	preserveMultipleSlashes;
	partial;
	globSet;
	globParts;
	nocase;
	isWindows;
	platform;
	windowsNoMagicRoot;
	maxGlobstarRecursion;
	#e;
	#t;
	#n;
	#r;
	#i = [];
	#a = [];
	#o = [];
	#s = /* @__PURE__ */ new Map();
	#c = !1;
	#l;
	#u = /* @__PURE__ */ new WeakMap();
	constructor(e, t = {}) {
		N(e), t ||= {}, this.options = t, this.maxGlobstarRecursion = I(t.maxGlobstarRecursion) ?? 200, this.pattern = e, this.platform = t.platform || W, this.isWindows = this.platform === `win32`, this.windowsPathsNoEscape = !!t.windowsPathsNoEscape || t[L] === !1, this.windowsPathsNoEscape && (this.pattern = this.pattern.replace(/\\/g, `/`)), this.preserveMultipleSlashes = !!t.preserveMultipleSlashes, this.negate = !1, this.nonegate = !!t.nonegate, this.comment = !1, this.empty = !1, this.partial = !!t.partial, this.nocase = !!this.options.nocase, this.windowsNoMagicRoot = t.windowsNoMagicRoot === void 0 ? !!(this.isWindows && this.nocase) : t.windowsNoMagicRoot, this.globSet = [], this.globParts = [], this.set = [], this.#e = !this.preserveMultipleSlashes, this.#n = (t.optimizationLevel ?? 1) >= 2;
		let n = t.normalize;
		this.#r = n === !0 ? `NFC` : n || void 0, this.make();
		let r = this.set.map((e) => this.#f(e));
		this.#o = this.set.map((e, t) => this.#e && e.length - 1 > r[t]), this.#i = this.set.map((e, t) => {
			let n = this.#o[t] ? e.length - 1 : e.length, i = e.slice(r[t] + 1, n).filter((e) => typeof e == `string` && !!e);
			return [...new Set(i)];
		}), this.#t = this.#i.some((e) => e.length), this.#a = this.set.map((e, n) => {
			let [i, a, o] = e;
			if (this.#o[n] && e.length === 2 && i === G && a !== G) return `tail`;
			if (this.#o[n] && t.matchBase && e.length === 1 && i !== G && i !== ``) return `base`;
			if (this.#e && r[n] === -1) {
				if (e.length === 3 && i === G && o === G && a !== G && a !== `` && this.maxGlobstarRecursion > 0) return `mid`;
				if (e.length === 2 && a === G && i !== G && i !== ``) return `head`;
			}
		});
	}
	#d(e) {
		return this.#r ? e.normalize(this.#r) : e;
	}
	#f(e) {
		if (!this.isWindows) return -1;
		if (aa(e[0])) return 0;
		if (e[0] === `` && e[1] === `` && e[2] === `?` && aa(e[3])) return 3;
		let t = oa(e);
		return t === -1 ? -1 : t + 1;
	}
	hasMagic() {
		if (this.options.magicalBraces && this.set.length > 1) return !0;
		for (let e of this.set) for (let t of e) if (typeof t != `string`) return !0;
		return !1;
	}
	make() {
		let e = this.pattern, t = this.options;
		if (!t.nocomment && e.charAt(0) === `#`) {
			this.comment = !0;
			return;
		}
		if (!e) {
			this.empty = !0;
			return;
		}
		this.parseNegate(), this.globSet = [...new Set(this.#E())];
		let n = this.globSet.map((e) => this.#D(e));
		this.globParts = this.preprocess(n), this.#c = !0;
		let r = this.globParts.map((e, t, n) => {
			if (this.isWindows && this.windowsNoMagicRoot) {
				let t = e[2] === `?` && Y(e[3]) ? 6 : 4, n = e[0] === `` && e[1] === `` && (e[2] === `?` || !si.test(e[2])) && e.slice(3, t).every((e) => !si.test(e)), r = /^[a-z]:/i.test(e[0]);
				if (n) return [...e.slice(0, t).map((e) => this.#d(e)), ...e.slice(t).map((e) => this.parse(e))];
				if (r) return [this.#d(e[0]), ...e.slice(1).map((e) => this.parse(e))];
			}
			return e.map((e) => this.parse(e));
		});
		if (this.set = r.filter((e) => e.indexOf(!1) === -1), this.isWindows) for (let e = 0; e < this.set.length; e++) {
			let t = this.set[e];
			t[0] === `` && t[1] === `` && this.globParts[e][2] === `?` && (aa(t[3]) || Y(this.globParts[e][3])) && (Y(this.globParts[e][3]) && (t[3] = `UNC`), t[2] = `?`);
		}
		t.noext || this.mergeRows(), this.#c = !1, this.set.forEach((e, t) => {
			for (let n = 0; n < e.length; n++) e[n] === la && (e[n] = this.parse(this.globParts[t][n]));
		});
	}
	mergeRows() {
		let e = !0;
		for (; e;) {
			if (e = !1, this.set.length < 2) return;
			let t = this.#p(), n = Math.max(0, ...this.set.map((e) => e.length));
			for (let r = 0; r < n; r++) {
				let n = /* @__PURE__ */ new Map(), i = this.set.length + 1;
				this.set.forEach((e, a) => {
					if (!(e[r] instanceof nr || e[r] === la) || !ea(this.globParts[a][r])) return;
					let { pre: o, suf: s } = t[a], c = o[r] * i + s[r + 1], l = n.get(c);
					l ? l.push(a) : n.set(c, [a]);
				});
				let a = /* @__PURE__ */ new Set();
				for (let e of n.values()) {
					if (e.length < 2) continue;
					let [t, ...n] = e, i = `@(${e.map((e) => this.globParts[e][r]).join(`|`)})`;
					if (!(i.length > 65536 || ui(i) > 256)) {
						this.globParts[t][r] = i, this.set[t][r] = this.parse(i);
						for (let e of n) a.add(e);
					}
				}
				if (a.size) {
					if (e = !0, this.set = this.set.filter((e, t) => !a.has(t)), this.globParts = this.globParts.filter((e, t) => !a.has(t)), this.set.length < 2) return;
					t = this.#p();
				}
			}
		}
	}
	#p() {
		let e = /* @__PURE__ */ new Map(), t = this.globParts.map((t) => t.map((t) => {
			let n = e.get(t);
			return n === void 0 && e.set(t, n = e.size), n;
		})), n = e.size, r = Math.max(0, ...t.map((e) => e.length)), i = t.map((e) => ({
			pre: [0],
			suf: Array(e.length + 1).fill(0)
		}));
		for (let e = 0; e < r; e++) {
			let r = /* @__PURE__ */ new Map();
			t.forEach((t, a) => {
				if (e >= t.length) return;
				let { pre: o } = i[a], s = o[e] * n + t[e], c = r.get(s);
				c === void 0 && r.set(s, c = r.size + 1), o.push(c);
			});
		}
		for (let e = r - 1; e >= 0; e--) {
			let r = /* @__PURE__ */ new Map();
			t.forEach((t, a) => {
				if (e >= t.length) return;
				let { suf: o } = i[a], s = o[e + 1] * n + t[e], c = r.get(s);
				c === void 0 && r.set(s, c = r.size + 1), o[e] = c;
			});
		}
		return i;
	}
	preprocess(e) {
		if (this.options.noglobstar) for (let t of e) for (let e = 0; e < t.length; e++) t[e] === `**` && (t[e] = `*`);
		let { optimizationLevel: t = 1 } = this.options;
		return t >= 2 ? (e = this.firstPhasePreProcess(e), e = this.secondPhasePreProcess(e)) : e = t >= 1 ? this.levelOneOptimize(e) : this.adjascentGlobstarOptimize(e), e;
	}
	adjascentGlobstarOptimize(e) {
		return e.map((e) => {
			let t = -1;
			for (; (t = e.indexOf(`**`, t + 1)) !== -1;) {
				let n = t;
				for (; e[n + 1] === `**`;) n++;
				n !== t && e.splice(t, n - t);
			}
			return e;
		});
	}
	levelOneOptimize(e) {
		return e.map((e) => {
			let t = this.#f(e) + 1;
			return (e = e.reduce((e, n) => {
				let r = e[e.length - 1];
				return n === `**` && r === `**` ? e : n === `..` && e.length > t && r && r !== `..` && r !== `.` && r !== `**` ? (e.pop(), e) : (e.push(n), e);
			}, [])).length === 0 ? [``] : e;
		});
	}
	#m(e) {
		let t = !this.isWindows || !e.includes(`\\`) ? `/` : e.includes(`/`) ? `both` : `\\`, n = this.#e ? 0 : -1, r = ``, i = 0, a, o = 0, s = !!this.options.dot;
		e: for (let c = 0; c < this.set.length; c++) {
			let l = this.set[c], u = l[l.length - 1], d = n !== -1 && this.#o[c] && u !== G;
			if (d && n === 0) {
				let s = ca(e, e.length, t);
				if (i = s + 1, (r = e.slice(i)) === `` && s >= 0) {
					let n = s;
					for (; n > 0 && Q(e.charCodeAt(n - 1), t);) n--;
					o = n === 0 ? 0 : ca(e, n - 1, t) + 1, a = e.slice(o, n);
				}
				let c = this.#n && (ia(r) || r === `` && a !== void 0 && ia(a));
				n = c ? -1 : 1, d = !c;
			}
			let f = -1;
			if (d && typeof u == `string` && (f = ra(u, r, i, a, o)) === -1) continue;
			if (this.#t) {
				for (let t of this.#i[c]) if (!e.includes(t)) continue e;
			}
			if (d && typeof u == `object` && (f = ra(u, r, i, a, o)) === -1) continue;
			let p = this.#a[c];
			if (p === `base` && d) return `yes`;
			if (p === `tail` && d) {
				if (this.#n && Z(e, 0, f, !0, t)) return `maybe`;
				if (!Z(e, 0, f, s, t)) return `yes`;
			} else if (p === `mid` || p === `head`) {
				let n = this.#g(e, l, p === `head`, s, t);
				if (n !== `no`) return n;
			} else return `maybe`;
		}
		return `no`;
	}
	#h(e, t, n) {
		let r = !!this.options.dot, i = e.length;
		if (n === `head`) {
			if (i < 2 || !J(t[0], e[0])) return !1;
			for (let t = 1; t < i; t++) if (!X(e[t], r)) return !1;
			return !0;
		}
		let a = t[1];
		if (n === `tail`) {
			let t = i - 1;
			if (!J(a, e[t]) && (e[t] !== `` || i === 1 || !J(a, e[--t]))) return !1;
			for (let n = 0; n < t; n++) if (!X(e[n], r)) return !1;
			return !0;
		}
		for (let t = 0; t < i; t++) {
			if (J(a, e[t]) && t + 1 < i) {
				let n = t + 1;
				for (; n < i && X(e[n], r);) n++;
				if (n === i) return !0;
			}
			if (!X(e[t], r)) return !1;
		}
		return !1;
	}
	#g(e, t, n, r, i) {
		if (this.#n && Z(e, 0, e.length, !0, i)) return `maybe`;
		let a = t[+!n], o = 0;
		for (let t = sa(e, o, i); t !== -1; t = sa(e, o, i)) {
			let s = t + 1;
			for (; s < e.length && Q(e.charCodeAt(s), i);) s++;
			if ((typeof a == `string` ? t - o === a.length && e.startsWith(a, o) : t > o && a.testUnchecked(e.slice(o, t))) && !Z(e, s, e.length, r, i)) return `yes`;
			if (n || Z(e, o, s, r, i)) return `no`;
			o = s;
		}
		return `no`;
	}
	#_(e) {
		let t = ta;
		return t?.f === e && t.isWindows === this.isWindows && t.preserveMultipleSlashes === this.preserveMultipleSlashes && t.normalize === this.#r ? t : void 0;
	}
	#v(e) {
		let { isWindows: t, preserveMultipleSlashes: n } = this, r = this.#D(t ? e.split(`\\`).join(`/`) : e), i = this.#r;
		return i && (r = r.map((e) => e.normalize(i))), ta = {
			f: e,
			isWindows: t,
			preserveMultipleSlashes: n,
			normalize: i,
			parts: r
		};
	}
	#y(e, t) {
		return this.isWindows && t === 2 && e[t] === `.` && e[0] === `` && e[1] === ``;
	}
	#b(e) {
		let t = [...e], n = !1;
		do {
			if (n = !1, !this.preserveMultipleSlashes) {
				for (let e = 1; e < t.length - 1; e++) {
					let r = t[e];
					e === 1 && r === `` && t[0] === `` || this.#y(t, e) || (r === `.` || r === ``) && (n = !0, t.splice(e, 1), e--);
				}
				t[0] === `.` && t.length === 2 && (t[1] === `.` || t[1] === ``) && (n = !0, t.pop());
			}
			let e = this.#f(t) + 1, r = e;
			for (; (r = t.indexOf(`..`, r + 1)) !== -1;) {
				let i = t[r - 1];
				i && i !== `.` && i !== `..` && (n = !0, t.splice(r - 1, 2), r = Math.max(r - 2, e));
			}
		} while (n);
		return t.length === 0 ? [``] : t;
	}
	firstPhasePreProcess(e) {
		let t = I(this.options.braceExpandMax) ?? F, n = 0, r = !1;
		do {
			r = !1;
			for (let i of e) {
				let a = -1;
				for (; (a = i.indexOf(`**`, a + 1)) !== -1;) {
					let o = a;
					for (; i[o + 1] === `**`;) o++;
					o > a && i.splice(a + 1, o - a);
					let s = i[a + 1], c = i[a + 2], l = i[a + 3];
					if (s !== `..` || !c || c === `.` || c === `..` || !l || l === `.` || l === `..`) continue;
					let u = i.length - 1;
					if (e.length >= t || n + u > 1e6) throw RangeError(`optimizationLevel 2: too many patterns from '**/..'`);
					r = !0, i.splice(a, 1);
					let d = i.slice(0);
					d[a] = `**`, n += u, e.push(d), a--;
				}
				if (!this.preserveMultipleSlashes) {
					for (let e = 1; e < i.length - 1; e++) {
						let t = i[e];
						e === 1 && t === `` && i[0] === `` || this.#y(i, e) || (t === `.` || t === ``) && (r = !0, i.splice(e, 1), e--);
					}
					i[0] === `.` && i.length === 2 && (i[1] === `.` || i[1] === ``) && (r = !0, i.pop());
				}
				let o = this.#f(i) + 1, s = o;
				for (; (s = i.indexOf(`..`, s + 1)) !== -1;) {
					let e = i[s - 1];
					if (e && e !== `.` && e !== `..` && e !== `**`) {
						r = !0;
						let e = s === 1 && i[s + 1] === `**` ? [`.`] : [];
						i.splice(s - 1, 2, ...e), i.length === 0 && i.push(``), s = Math.max(s - 2, o);
					}
				}
			}
		} while (r);
		return e;
	}
	secondPhasePreProcess(e) {
		let t = /* @__PURE__ */ new Set(), n = e.filter((e) => {
			let n = e.join(`/`);
			return !t.has(n) && (t.add(n), !0);
		}), r = /* @__PURE__ */ new Map();
		for (let e of n) {
			let t = [];
			for (let n = 0; n < e.length; n++) e[n] === `*` && t.push(n);
			t.length && r.set(t.join(`,`), t);
		}
		if (!r.size || n.length * r.size > 1e5) return n;
		let { dot: i } = this.options;
		return n.filter((e) => {
			for (let n of r.values()) {
				if (n[n.length - 1] >= e.length) continue;
				let r = [...e], a = !0, o = !1;
				for (let t of n) {
					let n = e[t];
					if (n !== `*`) {
						if (!n || n === `**` || n === `.` || n === `..` || !i && n.startsWith(`.`)) {
							a = !1;
							break;
						}
						r[t] = `*`, o = !0;
					}
				}
				if (a && o && t.has(r.join(`/`))) return !1;
			}
			return !0;
		});
	}
	parseNegate() {
		if (this.nonegate) return;
		let e = this.pattern, t = !1, n = 0;
		for (let r = 0; r < e.length && e.charAt(r) === `!`; r++) t = !t, n++;
		n && (this.pattern = e.slice(n)), this.negate = t;
	}
	#x(e, t, n, r) {
		let i = 0, a = 0, o = this.isWindows ? oa(t) : -1, s = o === -1 ? -1 : oa(n);
		if (s !== -1) {
			let e = n[s], r = n[s + 1];
			typeof e != `string` || typeof r != `string` ? (i = o, a = s) : t[o].toLowerCase() === e.toLowerCase() && t[o + 1].toLowerCase() === r.toLowerCase() && (i = o + 2, a = s + 2);
		} else if (this.isWindows) {
			let t = typeof e[0] == `string` && /^[a-z]:$/i.test(e[0]), r = !t && e[0] === `` && e[1] === `` && e[2] === `?` && /^[a-z]:$/i.test(e[3]), o = typeof n[0] == `string` && /^[a-z]:$/i.test(n[0]), s = !o && n[0] === `` && n[1] === `` && n[2] === `?` && typeof n[3] == `string` && /^[a-z]:$/i.test(n[3]), c = r ? 3 : t ? 0 : void 0, l = s ? 3 : o ? 0 : void 0;
			if (typeof c == `number` && typeof l == `number`) {
				let [t, r] = [e[c], n[l]];
				t.toLowerCase() === r.toLowerCase() && (a = l + 1, i = c + 1);
			}
		}
		return e = t, n.includes(G) ? this.#S(e, n, r, i, a) : this.#T(e, n, r, i, a);
	}
	#S(e, t, n, r, i) {
		let { head: a, body: o, tail: s, segments: c } = this.#C(t, n, i);
		if (a.length) {
			let t = r + a.length;
			if (!this.#T(e, a, n, r, 0, t)) return !1;
			r += a.length, i += a.length;
		}
		let l = 0;
		if (s.length) {
			if (s.length + r > e.length) return !1;
			let t = e.length - s.length;
			if (this.#T(e, s, n, t, 0)) l = s.length;
			else {
				if (e[e.length - 1] !== `` || r + s.length === e.length || (t--, !this.#T(e, s, n, t, 0))) return !1;
				l = s.length + 1;
			}
		}
		if (!o.length) {
			let t = !!l;
			for (let n = r; n < e.length - l; n++) {
				let r = String(e[n]);
				if (t = !0, r === `.` || r === `..` || !this.options.dot && r.startsWith(`.`)) return !1;
			}
			return n || t;
		}
		return !!this.#w(e, c, e.length - l, r, 0, n, 0, !!l, Array(c.length).fill(-1));
	}
	#C(e, t, n) {
		let r = this.#u.get(e);
		r || (r = [], this.#u.set(e, r));
		let i = n * 2 + +!!t, a = r[i];
		if (a) return a;
		let o = e.indexOf(G, n), s = e.lastIndexOf(G), c = e.slice(n, o), l = e.slice(o + 1, t ? void 0 : s), u = t ? [] : e.slice(s + 1), d = [[[], 0]], f = d[0], p = 0, m = [0];
		for (let e of l) e === G ? (m.push(p), f = [[], 0], d.push(f)) : (f[0].push(e), p++);
		d.forEach((e, t) => {
			e[1] = p - m[t];
		});
		let h = {
			head: c,
			body: l,
			tail: u,
			segments: d
		};
		return r[i] = h, h;
	}
	#w(e, t, n, r, i, a, o, s, c) {
		let l = t[i];
		if (!l) {
			if (a) return r >= n || r === n - 1 && e[r] === ``;
			for (let t = r; t < n; t++) {
				s = !0;
				let n = e[t];
				if (n === `.` || n === `..` || !this.options.dot && n.startsWith(`.`)) return !1;
			}
			return s;
		}
		let [u, d] = l, f = a ? n : n - d;
		for (; r <= f;) {
			if (r <= c[i]) return !1;
			if (c[i] = r, this.#T(e, u, a, r, 0, r + u.length) && o < this.maxGlobstarRecursion) {
				let l = this.#w(e, t, n, r + u.length, i + 1, a, o + 1, s, c);
				if (l !== !1) return l;
			}
			if (r === f) break;
			let l = e[r];
			if (l === `.` || l === `..` || !this.options.dot && l.startsWith(`.`)) return !1;
			r++;
		}
		return a || null;
	}
	#T(e, t, n, r, i, a = e.length) {
		let o, s, c, l;
		for (o = r, s = i, l = Math.min(a, e.length), c = t.length; o < l && s < c; o++, s++) {
			let n = t[s], r = e[o];
			if (n === !1 || n === G || !J(n, r)) return !1;
		}
		if (o === l && s === c) return !0;
		if (o === l) return n;
		if (s === c) return o === l - 1 && e[o] === ``;
		throw Error(`wtf?`);
	}
	braceExpand() {
		return q(this.pattern, this.options);
	}
	#E() {
		let { pattern: e } = this;
		if (this.options.nobrace) return this.braceExpand();
		let t = 57344;
		for (; e.includes(String.fromCharCode(t));) if (++t > 63743) return this.braceExpand();
		let n = String.fromCharCode(t), r = !1, i = e.replace(ii, (e, t, i) => {
			let a = Number(t), o = Number(i);
			return !Number.isSafeInteger(a) || !Number.isSafeInteger(o) || Math.abs(a - o) + 1 < 100 ? e : (r = !0, `${n}${t}..${i}${n}`);
		});
		if (!r) return this.braceExpand();
		let a = q(i, this.options);
		for (let e of a) for (let t of e.split(`/`)) {
			let e = t.indexOf(`[`);
			if (e !== -1 && e < t.lastIndexOf(n) || !this.options.noext && ai(t, n)) return this.braceExpand();
		}
		return this.#l = n, a;
	}
	parse(e) {
		N(e);
		let t = this.options;
		if (e === `**`) return G;
		if (e === ``) return ``;
		let { nocase: n, nocaseMagicOnly: r, noext: i = !1, dot: a, normalize: o } = t, s = this.#l, c = s && e.includes(s) ? void 0 : li(e, i);
		if (c !== void 0 && (!n || r || e.toUpperCase() === e.toLowerCase())) return this.#d(c);
		if (this.#c) return la;
		let l = this.#s.get(e);
		return l || (i || di(e), l = new nr(e, {
			nocase: n,
			noext: i,
			dot: a,
			normalize: o,
			...s && { rangeMark: s }
		}), this.#s.set(e, l)), l;
	}
	#D(e) {
		return this.preserveMultipleSlashes ? e.split(`/`) : this.isWindows && /^\/\/[^/]+/.test(e) ? [``, ...e.split(/\/+/)] : e.split(/\/+/);
	}
	match(e, t = this.partial) {
		if (this.comment) return !1;
		if (this.empty) return e === ``;
		if (e === `/` && t) return !0;
		let n = this.options, r = this.#_(e);
		if (!r) {
			if (!t && !this.#r && (this.#e || this.#t) && na !== e) {
				na = e;
				let t = this.#m(e);
				if (t === `no`) return !n.flipNegate && this.negate;
				if (t === `yes`) return n.flipNegate ? !0 : !this.negate;
			}
			r = this.#v(e);
		}
		let i = r.parts, a = this.#n ? r.resolved ??= this.#b(i) : i, o = this.set, s = i[i.length - 1];
		if (!s) for (let e = i.length - 2; !s && e >= 0; e--) s = i[e];
		for (let e = 0; e < o.length; e++) {
			let r = o[e], c = t ? void 0 : this.#a[e];
			if (c === `base` ? J(r[0], s) : c ? this.#h(a, r, c) : n.matchBase && r.length === 1 ? this.#x([s], [s], r, t) : this.#x(i, a, r, t)) return n.flipNegate ? !0 : !this.negate;
		}
		return !n.flipNegate && this.negate;
	}
	static defaults(e) {
		return R.defaults(e).Minimatch;
	}
};
R.Minimatch = $, R.escape = rr, R.unescape = P;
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
// node_modules/arktype/out/chunk-XMSEXUB7.js
var hasDomain = (data, kind) => domainOf$1(data) === kind;
var domainOf$1 = (data) => {
	const builtinType = typeof data;
	return builtinType === "object" ? data === null ? "null" : "object" : builtinType === "function" ? "object" : builtinType;
};
var throwError$3 = (message, ctor = Error) => {
	throw new ctor(message);
};
var prototypeOf$1 = (o) => Object.getPrototypeOf(o);
var dateGetTime$1 = /* @__PURE__ */ (() => Date.prototype.getTime)();
// node_modules/arktype/out/schemaRuntimeLean.js
var domainOf = (data) => {
	const builtinType = typeof data;
	return builtinType === "object" ? data === null ? "null" : "object" : builtinType === "function" ? "object" : builtinType;
};
var InternalArktypeError = class extends Error {};
var throwInternalError = (message) => throwError$2(message, InternalArktypeError);
var throwError$2 = (message, ctor = Error) => {
	throw new ctor(message);
};
var isDate = (value) => value instanceof Date;
var prototypeOf = (o) => Object.getPrototypeOf(o);
var arityOf = (fn) => {
	const proto = Object.getPrototypeOf(fn);
	return proto && Object.prototype.hasOwnProperty.call(proto, "traverse") ? 2 : fn.length;
};
var functionNameOf = (fn) => fn.name;
var constructorNameOf = (o, opts) => {
	if (opts?.onAccessor) {
		if (typeof o === "function") return o.constructor?.name;
		const proto = Object.getPrototypeOf(o);
		if (proto === Object.prototype) return "Object";
		if (proto === Array.prototype) return "Array";
		if (proto === null) return void 0;
		const ownDesc = Object.getOwnPropertyDescriptor(o, "constructor");
		if (ownDesc && !("value" in ownDesc)) return proto.constructor?.name;
	}
	return o.constructor?.name;
};
var expressionOf = (o) => "expression" in o && typeof o.expression === "string" ? o.expression : void 0;
var toJsonMethodOf = (o) => {
	const toJson = o.toJSON;
	return typeof toJson === "function" ? toJson : void 0;
};
var ownEntriesOf = (o, opts) => {
	const result = [];
	for (const k of Reflect.ownKeys(o)) {
		const descriptor = Object.getOwnPropertyDescriptor(o, k);
		if (!descriptor.enumerable) continue;
		result.push([k, "value" in descriptor ? descriptor.value : opts.onAccessor ? opts.onAccessor(descriptor) : o[k]]);
	}
	return result;
};
var hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
var defineProperties = ((base, merged) => Object.defineProperties(base, Object.getOwnPropertyDescriptors(merged)));
var defineProperty = /* @__PURE__ */ (() => Object.defineProperty)();
var setPrototypeOf = /* @__PURE__ */ (() => Object.setPrototypeOf)();
var defineValue = (o, k, value) => (defineProperty(o, k, {
	value,
	writable: true,
	enumerable: true,
	configurable: true
}), value);
var ecmascriptConstructorsOf = () => ({
	Array,
	Boolean,
	Date,
	Error,
	Function,
	Map,
	Number,
	Promise,
	RegExp,
	Set,
	String,
	WeakMap,
	WeakSet
});
var platformConstructorsOf = () => ({
	ArrayBuffer,
	Blob: globalThis.Blob,
	get File() {
		return globalThis.File ?? globalThis.Blob;
	},
	get FormData() {
		return globalThis.FormData;
	},
	get Headers() {
		return globalThis.Headers;
	},
	get Request() {
		return globalThis.Request;
	},
	get Response() {
		return globalThis.Response;
	},
	URL: globalThis.URL
});
var typedArrayConstructorsOf = () => ({
	Int8Array,
	Uint8Array,
	Uint8ClampedArray,
	Int16Array,
	Uint16Array,
	Int32Array,
	Uint32Array,
	Float32Array,
	Float64Array,
	BigInt64Array,
	BigUint64Array
});
var builtins;
var builtinsOf = () => builtins ??= defineProperties(defineProperties(Object.assign({}, ecmascriptConstructorsOf()), platformConstructorsOf()), typedArrayConstructorsOf());
var objectKindOf = (data) => {
	if (Array.isArray(data)) return "Array";
	let prototype = prototypeOf(data);
	if (prototype === Object.prototype) return void 0;
	const constructors = builtinsOf();
	while (prototype?.constructor && (!hasOwn(constructors, prototype.constructor.name) || constructors[prototype.constructor.name]?.prototype !== prototype)) prototype = Object.getPrototypeOf(prototype);
	const name = prototype?.constructor?.name;
	if (name === void 0 || name === "Object") return void 0;
	return name;
};
var isArray = /* @__PURE__ */ (() => Array.isArray)();
var dateGetTime = /* @__PURE__ */ (() => Date.prototype.getTime)();
var getTimeOk = (date) => {
	try {
		const t = date.getTime();
		return t === t;
	} catch {
		return false;
	}
};
var isValidDateFallback = (date) => {
	try {
		const t = dateGetTime.call(date);
		return t === t;
	} catch {
		return false;
	}
};
var isValidDate = (date) => date.getTime === dateGetTime ? getTimeOk(date) : isValidDateFallback(date);
var isThunk = (value) => typeof value === "function" && arityOf(value) === 0;
var lastString;
var lastSerialized;
var serializePrimitive = (value) => typeof value === "string" ? value === lastString ? lastSerialized : lastSerialized = JSON.stringify(lastString = value) : typeof value === "bigint" ? `${value}n` : `${value}`;
var printable = (data, opts) => {
	switch (domainOf(data)) {
		case "object":
			const o = data;
			const serializationOpts = opts?.ownDataOnly ? ownDataPrintableOpts : printableOpts;
			const ctorName = constructorNameOf(o, serializationOpts) ?? "Object";
			return ctorName === "Object" || ctorName === "Array" ? opts?.quoteKeys === false ? stringifyUnquoted(o, opts?.indent ?? 0, "", serializationOpts, []) : JSON.stringify(_serialize(o, serializationOpts, []), null, opts?.indent).replace(quotedMarkedValue, "$1") : stringifyUnquoted(o, opts?.indent ?? 0, "", serializationOpts, []);
		case "symbol": return printableOpts.onSymbol(data);
		default: return serializePrimitive(data);
	}
};
var stringifyUnquoted = (value, indent, currentIndent, opts, seen) => {
	if (typeof value === "function") return printableOpts.onFunction(value);
	if (typeof value === "symbol") return printableOpts.onSymbol(value);
	if (typeof value !== "object" || value === null) return serializePrimitive(value);
	if (seen.includes(value)) return (opts.onCycle ?? printableOpts.onCycle)(value);
	const nextIndent = currentIndent + " ".repeat(indent);
	const nextSeen = [...seen, value];
	if (isArray(value)) {
		if (value.length === 0) return "[]";
		const items = value.map((item) => stringifyUnquoted(item, indent, nextIndent, opts, nextSeen)).join(indent ? ",\n" + nextIndent : ", ");
		return indent ? `[
${nextIndent}${items}
${currentIndent}]` : `[${items}]`;
	}
	const ctorName = constructorNameOf(value, opts) ?? "Object";
	if (ctorName === "Object") {
		const keyValues = ownEntriesOf(value, opts).map(([key, val]) => {
			const stringifiedKey = typeof key === "symbol" ? printableOpts.onSymbol(key) : isDotAccessible(key) ? key : JSON.stringify(key);
			const stringifiedValue = stringifyUnquoted(val, indent, nextIndent, opts, nextSeen);
			return `${nextIndent}${stringifiedKey}: ${stringifiedValue}`;
		});
		if (keyValues.length === 0) return "{}";
		return indent ? `{
${keyValues.join(",\n")}
${currentIndent}}` : `{${keyValues.join(", ")}}`;
	}
	if (isDate(value)) return describeCollapsibleDate(value);
	return expressionOf(value) ?? ctorName;
};
var printSymbol = (symbol) => `Symbol(${baseNameOfSymbol(symbol)})`;
var printableOpts = {
	onCycle: () => "(cycle)",
	onSymbol: printSymbol,
	onFunction: (v) => `Function(${baseNameOf(v)})`,
	onBigInt: (n) => `\uE000${n}n`,
	onUndefined: "\uE000undefined"
};
var ownDataPrintableOpts = /* @__PURE__ */ Object.assign({}, printableOpts, { onAccessor: (descriptor) => descriptor.get ? "(getter)" : "(setter)" });
var quotedMarkedValue = /"\uE000(-?\d+n|undefined)"/g;
var _serialize = (data, opts, seen) => {
	switch (domainOf(data)) {
		case "object": {
			const o = data;
			const toJson = !opts.onAccessor || isDate(o) ? toJsonMethodOf(o) : void 0;
			if (toJson) return Reflect.apply(toJson, o, []);
			if (typeof o === "function") return opts.onFunction?.(o) ?? printableOpts.onFunction(o);
			if (seen.includes(o)) return opts.onCycle?.(o) ?? "(cycle)";
			const nextSeen = [...seen, o];
			if (isArray(o)) return o.map((item) => _serialize(item, opts, nextSeen));
			if (isDate(o)) return o.toDateString();
			const result = {};
			for (const [k, v] of ownEntriesOf(o, opts)) defineValue(result, typeof k === "symbol" ? opts.onSymbol?.(k) ?? k.toString() : k, _serialize(v, opts, nextSeen));
			return result;
		}
		case "symbol": return opts.onSymbol?.(data) ?? printableOpts.onSymbol(data);
		case "bigint": return opts.onBigInt?.(data) ?? `${data}n`;
		case "undefined": return opts.onUndefined ?? "undefined";
		case "string": return data.replace(/\\/g, "\\\\");
		default: return data;
	}
};
var describeCollapsibleDate = (date) => {
	if (!isValidDate(date)) return "Invalid Date";
	const year = date.getUTCFullYear();
	const month = date.getUTCMonth();
	const dayOfMonth = date.getUTCDate();
	const hours = date.getUTCHours();
	const minutes = date.getUTCMinutes();
	const seconds = date.getUTCSeconds();
	const milliseconds = date.getUTCMilliseconds();
	if (hours === 0 && minutes === 0 && seconds === 0 && milliseconds === 0) return `${months[month]} ${dayOfMonth}, ${year}`;
	const h = hours % 12 || 12;
	const suffix = hours < 12 ? " AM" : " PM";
	let timePortion = seconds || milliseconds ? `${h}:${pad(minutes, 2)}:${pad(seconds, 2)}` : `${h}:${pad(minutes, 2)}`;
	if (milliseconds) timePortion += `.${pad(milliseconds, 3)}`;
	return `${months[month]} ${dayOfMonth}, ${year}, ${timePortion + suffix} UTC`;
};
var months = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December"
];
var pad = (value, length) => String(value).padStart(length, "0");
var dotAccessibleKeys = /* @__PURE__ */ new Map();
var isDotAccessible = (keyName) => {
	let accessible = dotAccessibleKeys.get(keyName);
	if (accessible === void 0) {
		accessible = /^[$A-Z_a-z][\w$]*$/.test(keyName);
		if (keyName.length <= 64) {
			if (dotAccessibleKeys.size === 1024) dotAccessibleKeys.clear();
			dotAccessibleKeys.set(keyName, accessible);
		}
	}
	return accessible;
};
var baseNameOf = (value) => {
	switch (typeof value) {
		case "object": {
			if (value === null) break;
			const prefix = objectKindOf(value) ?? "object";
			return prefix[0].toLowerCase() + prefix.slice(1);
		}
		case "function":
			const name = functionNameOf(value);
			return isDotAccessible(name) ? name : "fn";
		case "symbol": return baseNameOfSymbol(value);
	}
	return throwInternalError(`Unexpected attempt to register serializable value of type ${domainOf(value)}`);
};
var baseNameOfSymbol = (symbol) => symbol.description && isDotAccessible(symbol.description) ? symbol.description : "symbol";
var summaryOf = (0, (issues) => {
	let out = "";
	for (let i = 0; i < issues.length; i++) {
		const issue = issues[i];
		const { path, expected, code, message } = issue;
		const w = written[i];
		const before = out;
		let keys;
		let j = path.length;
		let hit = !(issue._l !== void 0 || false) && w?.[4] === out && w[2] === code && w[1] === expected && w[3] === message && (keys = w[0]).length === j;
		for (let key; hit && j--;) hit = typeof (key = path[j]) === "number" ? key === keys[j] : keys[j] === key;
		if (hit) out = w[5];
		else {
			out += (i ? "\n" : "") + issueLineOf(issue);
			if (i < 64 && !(issue._l !== void 0 || false)) written[i] = [
				path.slice(),
				expected,
				code,
				message,
				before,
				out
			];
		}
	}
	return out;
});
var jsonIssueOf = (0, (issue) => ({
	code: issue.code,
	path: issue.path.map((k) => typeof k === "symbol" ? String(k) : k),
	...issue.expected !== void 0 && { expected: issue.expected },
	message: issue.message ?? messageOf(issue),
	...issue.errors?.length && { errors: issue.errors.map(jsonIssueOf) }
}));
var issuesToJson = {
	value() {
		return this.map(jsonIssueOf);
	},
	writable: true,
	configurable: true
};
var serializableIssues = (issues) => {
	for (const issue of issues) issue.message ??= messageOf(issue);
	return issues.toJSON ? issues : defineProperty(issues, "toJSON", issuesToJson);
};
var definedIssues;
var definedThrown;
var thrownErrorClass = () => definedThrown ??= class TraversalError extends Error {
	constructor(errors) {
		super(errors.summary);
		this.name = "TraversalError";
		defineProperty(this, "arkErrors", { value: errors });
	}
};
var issueLineOf = (0, (issue) => {
	if (issue._l !== void 0) return issue._l;
	const path = pathOf(issue);
	const msg = issue.message;
	if (msg !== void 0) {
		const defaultMessage = messageOf(issue);
		if (path && !(msg === "is invalid" && issue.expected === "valid") && !msg.startsWith(defaultMessage)) return path + ": " + msg;
	}
	return (path && path + " ") + (msg ?? messageOf(issue));
});
var messageOf = ({ code, expected }) => expected !== void 0 ? "must be " + expected + (code === "required" ? " (was missing)" : "") : code === "required" ? "is missing" : "is invalid";
var pathOf = (issue) => issue.path.reduce((out, k) => typeof k === "number" ? out + "[" + k + "]" : !isIdent(String(k)) ? out + `[${JSON.stringify(k) ?? String(k)}]` : (out && out + ".") + String(k), "");
var written = [];
var isIdent = (k) => {
	let i = k.length;
	while (i--) {
		const c = k.charCodeAt(i);
		const l = c | 32;
		if (!(l > 96 && l < 123 || c === 36 || c === 95 || i && c > 47 && c < 58)) return false;
	}
	return k > "";
};
var definedFirst;
function issuesClass() {
	if (definedIssues) return definedIssues;
	return definedIssues = class UnreadArkErrors {
		_p = [];
		constructor(data, at, apply) {
			this._d = data;
			this._j = at;
			this._a = apply;
		}
		get _() {
			let list = this._f;
			if (!list) {
				this._f = list = [];
				if (this._a && (this._a(this._d, this), !list.length)) this._e(this._d, "predicate", "valid", "is invalid");
			}
			return list;
		}
		get count() {
			return this._.length;
		}
		get issues() {
			return serializableIssues(this._);
		}
		_e(data, code, expected, message, text) {
			this._.push({
				code,
				path: this._p.slice(),
				data,
				expected,
				message
			});
			return this.failFast;
		}
		_k(apply, data, key, ...missing) {
			this._p.push(key);
			var stops = (stops = data[key]) === void 0 && missing.length && !(key in data) ? this._e(data, "required", ...missing) : !apply(stops, this);
			this._p.pop();
			return stops;
		}
		get summary() {
			return summaryOf(this._);
		}
		summaryIn(locale) {
			if (locale !== void 0) throw Error(typeof locale !== "object" || !locale || Array.isArray(locale) ? "Expected a Locale object" : "import \"arktype/i18n\" to write errors in locales other than en");
			return summaryOf(this._);
		}
		throw() {
			throw new (thrownErrorClass())(this);
		}
		toJSON() {
			return serializableIssues(this._).map(jsonIssueOf);
		}
		toString() {
			return summaryOf(this._);
		}
		[Symbol.iterator]() {
			return serializableIssues(this._).values();
		}
	};
}
var firstIssuesClass = () => definedFirst ??= class FirstIssues extends issuesClass() {
	failFast = true;
};
var failsVal = (ctx, data, key, code, expected, message, text) => ctx._k((value, ctx2) => !ctx2._e(value, code, expected, message, text), data, key);
var failsSite = (ctx, context, data) => ctx._e(data, context.code, context.description, context.x, context.text);
var missingTextOf = (missing) => missing ? [
	missing.description,
	missing.x,
	missing.text
] : [];
var Issues = /* @__PURE__ */ issuesClass();
var issueAt = (path, site, data, key) => {
	let context = site.v ?? site;
	if (key !== void 0) {
		path.push(key);
		if (site.m && !(key in data)) context = site.m;
		else data = data[key];
	}
	const issue = {
		code: context.code,
		path: path.slice(),
		data,
		expected: context.description,
		message: context.x
	};
	if (key !== void 0) path.pop();
	return issue;
};
var throwOnDefault = (errors) => errors.throw();
var mergeIssues = (errors, merged, prefix) => {
	for (const issue of merged.issues) errors._.push(issue._m ? issue._m(prefix) : movedIssue(issue, [...prefix, ...issue.path]));
};
var isCustomIssue = (issue) => issue._l !== void 0 || false ? false : issue.message !== void 0 && !issue.message.startsWith(messageOf(issue));
var codedIssue = (issue) => defineProperty(issue, "_c", { value: 2 });
var notedAs = (issue, copy) => issue._c ? codedIssue(copy) : copy;
var movedIssue = (issue, path) => notedAs(issue, {
	code: issue.code,
	path,
	data: issue.data,
	expected: issue.expected,
	message: issue.message
});
var ThrownIssues = /* @__PURE__ */ (() => definedThrown ??= class TraversalError extends Error {
	constructor(errors) {
		super(errors.summary);
		this.name = "TraversalError";
		defineProperty(this, "arkErrors", { value: errors });
	}
})();
var writeBranches = (alternatives) => {
	const unique = [...new Set(alternatives)];
	if ([...unique].sort().join() === "false,true") return "boolean";
	const last = unique.pop();
	return unique.length ? `${unique.join(", ")} or ${last}` : last;
};
var alternativesOf = (issues) => issues.flatMap(({ code, expected = "valid" }) => issues.length > 1 && /^(req|disc|union)/.test(code) ? expected.split(/(?:, | or )(?=(?:[^"]*"[^"]*")*[^"]*$)/) : [expected]);
var writeListed = (errors) => {
	const atSubject = {};
	for (const error of errors) {
		error.message ??= messageOf(error);
		const subject = pathOf(error);
		(atSubject[(subject && subject + " ") + "must be "] ??= []).push(error);
	}
	return writeBranches(Object.entries(atSubject).map(([subject, same]) => subject + writeBranches(alternativesOf(same))));
};
var sharedMessageOf = (errors) => {
	let shared;
	for (const error of errors) {
		if (!isCustomIssue(error) || error._c || shared !== void 0 && error.message !== shared) return;
		shared = error.message;
	}
	return shared;
};
var listedOf = (path, data, errors, line, expected, message = expected, write) => {
	const issue = {
		code: "union",
		path,
		data,
		errors,
		expected,
		message
	};
	if (line !== void 0) defineProperty(issue, "_l", { value: line });
	if (write) defineProperty(issue, "_m", { value(prefix) {
		const moved = movedBy(this.errors, (error) => [...prefix, ...error.path]);
		return listedOf([...prefix, ...this.path], this.data, moved, this._l === void 0 ? void 0 : write(moved), this.expected, this.message, write);
	} });
	return issue;
};
var movedBy = (errors, path) => errors.map((error) => {
	return {
		...error,
		path: path(error)
	};
});
var writeFromPath = (path, errors, write) => write(path.length ? movedBy(errors, (error) => error.path.slice(path.length)) : errors);
var basesIssueOf = (path, data, errors, describe) => {
	for (const { code, path: at } of errors) if (code !== "domain" && code !== "proto" && code !== "unit" || at.length !== path.length || at.some((k, i) => k !== path[i])) return;
	const expected = describe(errors.map((error) => error.expected));
	return listedOf(path.slice(), data, [], void 0, expected, messageOf({ expected }));
};
var listed = (path, data, errors, write) => {
	const line = write(errors);
	const expected = writeFromPath(path, errors, write);
	const shared = sharedMessageOf(errors);
	return listedOf(path.slice(), data, errors, shared === void 0 ? line : void 0, expected, shared, write);
};
var issueWriterOf = (write, describeBases) => (path, data, errors) => basesIssueOf(path, data, errors, describeBases) ?? listed(path, data, errors, write);
var listedIssue = /* @__PURE__ */ issueWriterOf(writeListed, writeBranches);
var ToJsonSchemaError = class extends Error {
	name = "ToJsonSchemaError";
	code;
	context;
	constructor(code, context, path = "", message = `Can't convert "${code}"${path && ` at ${path}`} to JSON Schema. Configure fallback.${code} to write it:
${printable(context, {
		quoteKeys: false,
		indent: 4
	})}`) {
		super(message);
		this.code = code;
		this.context = context;
	}
	hasCode(code) {
		return this.code === code;
	}
};
var supportedJsonSchemaTargets = [
	"draft-2020-12",
	"draft-07",
	"openapi-3.0"
];
var TransformErrors = class TransformErrors {
	constructor(result, data) {
		const errors = setPrototypeOf(() => {}, TransformErrors.prototype);
		errors.entries = [{
			reversedPath: [],
			result,
			data
		}];
		return errors;
	}
	addTo(gathered, key) {
		if (key !== void 0) for (const entry of this.entries) entry.reversedPath.push(key);
		if (!gathered) return this;
		gathered.entries.push(...this.entries);
		return gathered;
	}
};
var copyOf = (data) => {
	if (isArray(data)) {
		const copy = Array.prototype.slice.call(data);
		const keys = Object.keys(data);
		return keys.length !== copy.length || keys[copy.length - 1] !== `${copy.length - 1}` || Object.getOwnPropertySymbols(data).length ? Object.defineProperties(copy, Object.getOwnPropertyDescriptors({ ...data })) : copy;
	}
	const prototype = Object.getPrototypeOf(data);
	if (prototype === Object.prototype) return { ...data };
	if (Object.prototype.toString.call(data) === "[object Object]") return setPrototypeOf({ ...data }, prototype);
	return data;
};
var setOwnValue = (out, k, value) => {
	"use strict";
	if (k in out && !hasOwn(out, k)) defineValue(out, k, value);
	else out[k] = value;
};
function keepOwn(out, data) {
	for (let i = 2; i < arguments.length; i++) {
		const k = arguments[i];
		if (!hasOwn(out, k) && hasOwn(data, k)) setOwnValue(out, k, data[k]);
	}
}
var inProgress = {
	definitions: 0,
	resolutions: 0,
	ioReads: 0,
	compositions: 0,
	cyclic: 0
};
var removedProblemMessage = "problem was removed in 3.0; write message";
var noBranches = [];
var InternalTraversal = class {
	constructor(root, config) {
		this.context = callContext;
		if (onContextRead) Object.defineProperty(this, "context", { get: onContextRead });
		this.path = [];
		this._errors = void 0;
		this.root = root;
		this.config = config;
		this.branches = noBranches;
		this.res = void 0;
		this.allowRes = void 0;
		this.isTree = true;
		this.tfdById = void 0;
		this.recv = root;
		this.recvAt = 0;
		this.chkOnly = false;
		this.retFrom = void 0;
	}
	/**
	* #### whether {@link currentBranch} (or the traversal root, outside a union) has one or more errors
	*/
	hasError() {
		return this.errN !== 0;
	}
	get currentBranch() {
		return this.branches.length === 0 ? void 0 : this.branches[this.branches.length - 1];
	}
	/** its result: the data, or its errors passed to `onFail` if it has any */
	fin(onFail) {
		if (this.hasError()) return onFail ? onFail(this._errors) : this._errors;
		return this.root;
	}
	/** how many errors the current union branch has, or the traversal has outside a union */
	get errN() {
		const branches = this.branches;
		return branches.length === 0 ? this._errors?.count ?? 0 : branches[branches.length - 1].errN;
	}
	get failFast() {
		return this.branches.length !== 0;
	}
	/** starts counting a union branch's errors */
	pushBr() {
		const branch = {
			error: void 0,
			errN: 0
		};
		if (this.branches === noBranches) this.branches = [branch];
		else this.branches.push(branch);
	}
	/** stops counting the innermost union branch's errors, returning it */
	popBr() {
		return this.branches.pop();
	}
	/**
	* @internal
	* Convenience for casting from InternalTraversal to Traversal
	* for cases where the extra methods on the external type are expected, e.g.
	* a morph or predicate.
	*/
	get external() {
		return this;
	}
	nodeError(input, data) {
		return this.addError({
			code: input.code,
			path: this.path.slice(),
			data,
			expected: input.description
		});
	}
	/** @internal a validator's failure, as its errors take one */
	_e(data, code, expected, message, text) {
		const issue = {
			code,
			path: this.path.slice(),
			data,
			expected,
			message
		};
		this.addError(issue);
		return this.failFast;
	}
	/** @internal a validator's key, as its errors enter one */
	_k(apply, data, key, expected, message, text) {
		this.path.push(key);
		const value = data[key];
		const stops = value === void 0 && arguments.length > 3 && !(key in data) ? this._e(data, "required", expected, message, text) : !apply(value, this);
		this.path.pop();
		return stops;
	}
	/** @internal */
	failsUnion(branches, site, data) {
		this.addError(issueAt(this.path, site, data, void 0));
		return this.failFast;
	}
	/** @internal */
	addError(error) {
		if (this.currentBranch) this.failBranch(error);
		else errorsOf(this)._.push(error);
		return error;
	}
	/**
	* @internal adds the errors of a validator called with this traversal,
	* returning its own
	*/
	piped(errors) {
		const target = errorsOf(this);
		if (target._merge) target._merge(errors, this.path);
		else for (const issue of errors._) target._.push(issue._m ? issue._m(this.path) : notedAs(issue, {
			...issue,
			path: [...this.path, ...issue.path]
		}));
		return target;
	}
	/** @internal */
	createErrors() {
		return new Issues();
	}
	failBranch(error) {
		const branch = this.currentBranch;
		branch.error = error;
		branch.errN++;
	}
};
var Traversal = class extends InternalTraversal {
	/**
	* #### {@link ArkErrors} that will be part of this traversal's finalized result
	*
	* ✅ will always be empty for a valid traversal
	*/
	get errors() {
		return errorsOf(this);
	}
	/**
	* #### the data being validated or morphed
	*
	* ✅ the value at {@link path}, as transformed by any morphs that have already run
	*/
	get data() {
		let result = this.recv;
		for (let i = this.recvAt; i < this.path.length; i++) result = result?.[this.path[i]];
		return result;
	}
	/**
	* #### a string representing {@link path}
	*
	* @propString
	*/
	get propString() {
		return pathOf(this);
	}
	/**
	* #### add an {@link ArkError} and return `false`
	*
	* ✅ useful for predicates like `.narrow`
	* ✅ `{ message: "Enter a valid email" }` is the whole sentence an issue says
	* 🔗 to say what the value must be, as `must be even`, pass `"even"` to {@link mustBe}
	*/
	reject(input) {
		this.raise(input);
		return false;
	}
	/**
	* #### add an {@link ArkError} from a description and return `false`
	*
	* ✅ useful for predicates like `.narrow`
	* 🔗 equivalent to {@link reject}({ expected })
	*/
	mustBe(expected) {
		this.raise(expected);
		return false;
	}
	error(input) {
		this.retFrom ??= errorsOf(this).count;
		return this.raise(input);
	}
	raise(input) {
		throwOnProblem(input);
		const supplied = typeof input === "object" ? input : { expected: input };
		const code = supplied.code ?? "predicate";
		const issue = {
			code,
			path: [
				...supplied.prefixPath ?? [],
				...supplied.path ?? this.path,
				...supplied.relativePath ?? []
			],
			data: "data" in supplied ? supplied.data : this.data,
			expected: supplied.expected ?? supplied.description ?? (code === "predicate" || supplied.morph ? describePredicate(supplied) : "valid")
		};
		if (supplied.message !== void 0) issue.message = supplied.message;
		else if (supplied.cause !== void 0 && supplied.morph) try {
			issue.message = `must be ${issue.expected} (${String(supplied.cause)})`;
		} catch {}
		else if (supplied.actual) issue.message = `must be ${issue.expected} (was ${supplied.actual})`;
		return this.addError(issue);
	}
};
var throwOnProblem = (input) => {
	if (typeof input === "object" && "problem" in input) throwError$2(removedProblemMessage);
};
var errorsOf = (ctx) => ctx._errors ??= ctx.createErrors();
var receive = (ctx, data) => {
	ctx.recv = data;
	ctx.recvAt = ctx.path.length;
};
var describePredicate = (ctx) => {
	const fn = ctx.predicate ?? ctx.morph;
	return `valid according to ${fn && functionNameOf(fn) || "an anonymous predicate"}`;
};
var transformAcyclic = (ctx, node, data) => transformed(ctx, node.tTransform(data, ctx), data);
var transformed = (ctx, result, data) => {
	if (!(result instanceof TransformErrors)) return result;
	addMorphErrs(ctx, result);
	return data;
};
var pipeChecked = (ctx, node, data) => allowsPiped(ctx, node, data) ? data : errorsOf(ctx);
var pipeTransformed = (ctx, node, data) => allowsPiped(ctx, node, data) ? transformPiped(ctx, node, data, transformAcyclic) : errorsOf(ctx);
var allowsPiped = (ctx, node, data) => {
	if (node.allowsCtx || node.reportsPred) return applyPiped(ctx, node, data);
	if (node.allows(data)) return true;
	applyPiped(ctx, node, data);
	return false;
};
var transformPiped = (ctx, node, data, transformNode) => {
	const { recv, recvAt } = ctx;
	const errN = ctx.errN;
	const result = transformNode(ctx, node, data);
	ctx.recv = recv;
	ctx.recvAt = recvAt;
	return ctx.errN > errN ? errorsOf(ctx) : result;
};
var applyPiped = (ctx, node, data) => {
	const errN = ctx.errN;
	const { recv, recvAt, chkOnly } = ctx;
	receive(ctx, data);
	ctx.chkOnly = true;
	node.tApply(data, ctx);
	ctx.chkOnly = chkOnly;
	ctx.recv = recv;
	ctx.recvAt = recvAt;
	return ctx.errN === errN;
};
var transformsValid = (ctx) => ctx.branches.length === 0 && !ctx.chkOnly;
var transformedInApply = (ctx, result) => {
	if (result instanceof TransformErrors) addMorphErrs(ctx, result);
};
var silentCtx = {
	mustBe: () => false,
	reject: () => false,
	get context() {
		return onContextRead ? onContextRead() : callContext;
	}
};
var callContext;
var inContext = (context, run) => {
	const outer = callContext;
	callContext = context;
	try {
		return run();
	} finally {
		callContext = outer;
	}
};
var onContextRead;
var withContextOf$1 = (t, context) => {
	const standard = t["~standard"];
	const bound = Object.assign((data) => inContext(context, () => t(data)), {
		assert: (data) => inContext(context, () => t.assert(data)),
		allows: (data) => inContext(context, () => t.allows(data))
	});
	if (standard) Object.defineProperty(bound, "~standard", {
		value: Object.defineProperties({}, {
			...Object.getOwnPropertyDescriptors(standard),
			validate: {
				value: (value, options) => inContext(context, () => standard.validate(value, options)),
				enumerable: true
			}
		}),
		enumerable: true
	});
	return bound;
};
var allowsInBranchBy = (ctx, allows, data, node) => {
	const pathLength = ctx.path.length;
	const outerAllowRes = ctx.allowRes;
	ctx.pushBr();
	try {
		const allowed = allows.call(node, data, ctx);
		return ctx.currentBranch.errN === 0 && allowed;
	} finally {
		ctx.popBr();
		if (ctx.path.length !== pathLength) ctx.path.length = pathLength;
		if (!outerAllowRes) ctx.allowRes = void 0;
	}
};
var addErrors = (ctx, errors) => {
	if (errors === ctx._errors) return;
	const target = errorsOf(ctx);
	if (target._merge) target._merge(errors, ctx.path);
	else mergeIssues(target, errors, ctx.path);
};
var addMorphErrs = (ctx, errors, key) => {
	const { path, recv, recvAt } = ctx;
	for (const { reversedPath, result, data } of errors.entries) {
		ctx.path = [...path];
		if (key !== void 0) ctx.path.push(key);
		for (let i = reversedPath.length - 1; i >= 0; i--) ctx.path.push(reversedPath[i]);
		receive(ctx, data);
		addErrors(ctx, result);
	}
	ctx.path = path;
	ctx.recv = recv;
	ctx.recvAt = recvAt;
};
var maxAliasDepth = 64;
var maxAliasVisits = 1e3;
var continuation;
var continuationConfig;
var aliasVisits = {
	count: 0,
	tracked: false,
	cfg: void 0,
	clear: () => {
		aliasVisits.tracked = false;
		continuation = void 0;
	},
	exceed: (data) => {
		aliasVisits.count += 64;
		if (aliasVisits.count > 1e3) {
			aliasVisits.count = Number.POSITIVE_INFINITY;
			return false;
		}
		aliasVisits.tracked = true;
		return continuation ??= new InternalTraversal(data, continuationConfig ?? aliasVisits.cfg);
	}
};
var allowsUntracked = (node, data) => {
	if (inProgress.definitions || inProgress.resolutions || node.checksCtx) return;
	const outerVisits = aliasVisits.count;
	const outerContinuation = continuation;
	const outerConfig = continuationConfig;
	aliasVisits.count = 0;
	continuation = void 0;
	continuationConfig = node.$.cfg;
	inProgress.cyclic++;
	try {
		const allowed = node.tAllows(data, 0);
		return aliasVisits.count > 1e3 ? void 0 : allowed;
	} finally {
		inProgress.cyclic--;
		aliasVisits.count = outerVisits;
		continuation = outerContinuation;
		continuationConfig = outerConfig;
	}
};
var allowsInContext = (node, data, config, ctor = Traversal) => allowsInTraversal(node, data, new ctor(data, config));
var allowsInTraversal = (node, data, ctx) => node.tAllows(data, ctx) && !ctx.hasError();
var travKey = (key, fn, ctx) => {
	if (!ctx || typeof ctx === "number") return fn();
	ctx.path.push(key);
	const result = fn();
	ctx.path.pop();
	return result;
};
var computeDefaultValueMorph = (key, value, defaultInput, node = value, isThunkInput = isThunk(defaultInput)) => {
	const thunk = isThunkInput ? defaultInput : void 0;
	const write = (data, v) => {
		setOwnValue(data, key, v);
		return data;
	};
	if (!thunk && !node.alters && !node.hasAlias) return (data) => write(data, defaultInput);
	if (!node.allowsCtx && !node.ctxMorph) return (data) => {
		const input = thunk ? thunk() : defaultInput;
		const output = value.traverse(input);
		if (output instanceof Issues) return new TransformErrors(output, input).addTo(void 0, key);
		return write(data, output);
	};
	let transformingDefault = false;
	return (data, ctx) => {
		if (transformingDefault) return data;
		if (!thunk && !node.tfs) return write(data, defaultInput);
		transformingDefault = true;
		try {
			write(data, travKey(key, () => value(thunk ? thunk() : defaultInput, ctx), ctx));
		} finally {
			transformingDefault = false;
		}
		return data;
	};
};
var arrayPathKeyOf = (k) => typeof k === "string" && `${k >>> 0}` === k && +k < 0xffffffff ? +k : k;
var runtimeConfig = {
	jitless: true,
	onFail: null
};
var runtimeScope = /* @__PURE__ */ Object.freeze({ cfg: runtimeConfig });
// node_modules/arktype/out/chunk-GFLJ6N4N.js
var assign = /* @__PURE__ */ (() => Object.assign)();
var is = /* @__PURE__ */ (() => Object.is)();
var freeze = /* @__PURE__ */ (() => Object.freeze)();
var isPrototypeOf = /* @__PURE__ */ (() => Object.prototype.isPrototypeOf)();
var validatorMethods = {
	traverse(data, pipedFromCtx) {
		return this(data, pipedFromCtx, null);
	},
	from(input) {
		return this.assert(input);
	},
	toString() {
		return this.expression !== void 0 ? `Type<${this.expression}>` : "Type";
	}
};
var failsWith = ((ctx, data, code, expected, message, text) => !ctx?._e || ctx._e(data, code, expected, message, text));
var unreadErrors = (apply, data, onFail, Ctx = issuesClass()) => {
	data = new Ctx(data, 0, apply);
	return onFail ? onFail(data) : data;
};
var unfrozenMeta = {};
var failsKeyWith = (ctx, data, key, code, expected, missing) => !ctx?._e || ctx._k((value, ctx2) => !ctx2._e(value, code, expected), data, key, missing ?? expected);
var validatorPrototype = {
	traverse(data, pipedFromCtx) {
		return this(data, pipedFromCtx, null);
	},
	from(input) {
		return this.assert(input);
	},
	toString() {
		return this.expression !== void 0 ? `Type<${this.expression}>` : "Type";
	},
	get "~standard"() {
		return defineValue(this, "~standard", {
			vendor: "arktype",
			version: 1,
			validate: (0, (input, options) => {
				const context = options?.libraryOptions?.context;
				const out = context !== void 0 ? inContext(context, () => this(input, void 0, null)) : this(input, void 0, null);
				return definedIssues && out instanceof definedIssues ? {
					issues: out.issues,
					get message() {
						return out.summary;
					}
				} : { value: out };
			})
		});
	},
	withContext() {
		return this;
	}
};
var contextualValidatorPrototype = /* @__PURE__ */ (() => setPrototypeOf({ withContext(context) {
	return withContextOf(this, context);
} }, validatorPrototype))();
var getOwnPropertyDescriptors = /* @__PURE__ */ (() => Object.getOwnPropertyDescriptors)();
var own = (validator, attributes) => Object.defineProperties(validator, getOwnPropertyDescriptors(attributes));
var withContextOf = (validator, context) => withContextOf$1(validator, context);
var siteOf = (code, description, message) => ({
	code,
	description,
	x: message
});
var bakedTargetOf = (opts, allowsFallback) => {
	let target;
	let hasUndefinedDialect = false;
	for (const k in opts) {
		const value = opts[k];
		if (k === "target") {
			if (value !== void 0) target = supportedJsonSchemaTargets.indexOf(value);
		} else if (k === "dialect") {
			if (value === void 0) hasUndefinedDialect = true;
			else throwError$3(bakedJsonSchemaOptionsMessage);
		} else if (k === "fallback") {
			if (!allowsFallback && value !== void 0 && value !== null) throwError$3(bakedJsonSchemaOptionsMessage);
		} else throwError$3(bakedJsonSchemaOptionsMessage);
	}
	if (hasUndefinedDialect && target === void 0) throwError$3(bakedJsonSchemaOptionsMessage);
	return target;
};
var bakedJsonSchema = (write, byTarget, ignoresFallback) => freeze((opts) => {
	const target = bakedTargetOf(opts, !!ignoresFallback);
	const written = target === void 0 ? write : byTarget[target];
	return written ? written() : throwError$3(bakedJsonSchemaOptionsMessage);
});
var throwJsonSchemaError = (code, message, context) => {
	throw new ToJsonSchemaError(code, context, "", message);
};
var type = /* @__PURE__ */ freeze({ errors: Issues });
var failsAt = (ctx, site, data) => !ctx?._e || failsSite(ctx, site, data);
var failsIn = ((ctx, apply, data, key, ...missing) => ctx?._e ? ctx._k(apply, data, key, ...missing) : !apply(data[key]));
var failsListed = (ctx, firsts, data, issueOf) => {
	const issue = issueOf(ctx._p ?? ctx.path, data, [...new Set(firsts.flatMap((first) => first.errors?.length ? first.errors : first))]);
	if (!ctx._p) ctx.addError(issue);
	else ctx._.push(issue);
	return ctx.failFast;
};
var stops = () => true;
var failsBranches = (ctx, branches, data, issueOf) => {
	if (!ctx?._e) return true;
	if (ctx._e === stops) return !branches.some((branch) => allowsInBranchBy(ctx, branch, data));
	const firsts = [];
	for (const branch of branches) {
		let first;
		if (!ctx._p) {
			ctx.pushBr();
			branch(data, ctx);
			first = ctx.popBr().error;
		} else {
			const issues = new (firstIssuesClass())();
			issues._p = ctx._p.slice();
			branch(data, issues);
			first = issues._[0];
		}
		if (!first) return;
		firsts.push(first);
	}
	return failsListed(ctx, firsts, data, issueOf);
};
var applyErrors = (apply, data, config, onFail, Ctx) => {
	const ctx = new Ctx(data, config);
	apply(data, ctx);
	const errors = definedIssues && ctx instanceof definedIssues ? ctx : ctx._errors;
	return !errors?.count ? data : onFail ? onFail(errors) : errors;
};
var applyNodeErrors = (node, data, config, onFail, Ctx) => applyErrors(node.tApply, data, config, onFail, Ctx);
var describeShape = (value) => {
	if (!hasDomain(value, "object")) return describeValue(value);
	if (value instanceof Date) return `a Date at ${dateGetTime$1.call(value)}`;
	if (value instanceof RegExp) return `the RegExp ${value}`;
	if (Array.isArray(value)) return `an array of length ${value.length}`;
	const prototype = prototypeOf$1(value);
	if (prototype !== Object.prototype && prototype !== null) return describeValue(value);
	const kind = prototype ? "object" : "null-prototype object";
	const keys = Reflect.ownKeys(value);
	return keys.length ? `${prototype ? "an" : "a"} ${kind} with keys ${keys.map(String).join(", ")}` : `an empty ${kind}`;
};
var digestOf = (value) => {
	let low = 0xdeadbeef;
	let high = 0x41c6ce57;
	const add = (part) => {
		for (let i = 0; i <= part.length; i++) {
			const code = i < part.length ? part.charCodeAt(i) : 1114111;
			low = Math.imul(low ^ code, 0x9e3779b1);
			high = Math.imul(high ^ code, 0x5f356495);
		}
	};
	const prototype = prototypeOf$1(value);
	add(Array.isArray(value) ? "array" : prototype === Object.prototype ? "object" : prototype === null ? "null" : "instance");
	for (const k of Reflect.ownKeys(value)) {
		if (k === "length" && Array.isArray(value)) continue;
		const v = Reflect.get(value, k);
		add(String(k));
		add(typeof v);
		add(Object.is(v, -0) ? "-0" : String(v));
	}
	low = Math.imul(low ^ low >>> 16, 0x85ebca6b) ^ Math.imul(high ^ high >>> 13, 0xc2b2ae35);
	high = Math.imul(high ^ high >>> 16, 0x85ebca6b) ^ Math.imul(low ^ low >>> 13, 0xc2b2ae35);
	return (4294967296 * (2097151 & high) + (low >>> 0)).toString(36);
};
var writeDigestMismatchMessage = (label) => `${label} holds other keys or values than it was precompiled with`;
var unnamed2 = "A value a validator reads";
var checkDigest = (value, expected, label = unnamed2) => {
	if (!hasDomain(value, "object") || digestOf(value) !== expected) throwError$3(writeDigestMismatchMessage(label));
};
var checkFacts = (actual, expected, label = unnamed2) => {
	if (actual !== expected) throwError$3(writeCreationMismatchMessage(label, describeFact(actual), describeFact(expected)));
};
var describeFact = (fact) => typeof fact === "string" ? fact : `a function of ${fact === 0 ? "no parameters" : fact === 1 ? "1 parameter" : "2 or more parameters"}`;
var checkedDefaultOf = ([id, holes]) => {
	let table = checkedDefaults.next(id);
	for (const hole of holes) table = table.next(hole);
	return table;
};
var checkInput = (value, expected, label = unnamed2) => {
	if (!is(value, expected)) throwError$3(writeCreationMismatchMessage(label, describeValue(value), describeValue(expected)));
};
var checkHeld = (value, label = unnamed2, kind = "Type") => {
	if (value === void 0) throwError$3(writeCreationMismatchMessage(label, describeValue(value), `the ${kind} it was at build`));
};
var InternTable = class InternTable {
	value = void 0;
	tablesByObject = /* @__PURE__ */ new WeakMap();
	tablesByValue = /* @__PURE__ */ new Map();
	next(hole) {
		const tables = hasDomain(hole, "object") ? this.tablesByObject : this.tablesByValue;
		let next = tables.get(hole);
		if (!next) tables.set(hole, next = new InternTable());
		return next;
	}
};
var checkedDefaults = /* @__PURE__ */ new InternTable();
var intern = (table, holes, create, defaults = []) => {
	for (const hole of holes) table = table.next(hole);
	if (table.value !== void 0 && defaults.some((key) => !checkedDefaultOf(key).value)) create();
	return table.value ??= create();
};
var tablesByHolder = /* @__PURE__ */ new InternTable();
var internIn = (holder, holes, create, defaults) => intern(tablesByHolder.next(holder), holes, create, defaults);
var isValidator = (value) => isPrototypeOf.call(validatorMethods, value) || isPrototypeOf.call(validatorPrototype, value);
var describeValue = (value) => isValidator(value) ? Reflect.getOwnPropertyDescriptor(value, "expression") ? String(value) : "a Type" : typeof value === "string" ? JSON.stringify(value) : typeof value === "function" ? "a function" : value !== null && typeof value === "object" ? "an object" : String(value);
var writeCreationMismatchMessage = (label, actual, expected) => `${label} is ${actual}, but was precompiled as ${expected}`;
var bakedJsonSchemaOptionsMessage = `A standalone validator's JSON Schema takes only a target it was built with, and a fallback only where it was built to apply one; set members["toJsonSchema"] true, or build with runtime: "arktype"`;
var deepFreeze = (value) => {
	if (value && typeof value === "object" && !Object.isFrozen(value)) for (const k in freeze(value)) deepFreeze(value[k]);
	return value;
};
// node_modules/arktype/out/chunk-U7QTT2PT.js
var parseBoolean = (s) => s === "true";
var lowercaseString = (s) => s.toLowerCase();
var emptyCollectionDefaults = {
	"[]": () => [],
	"{}": () => ({})
};
// \0~arktype/union1qaerco1phixtq
var union1qaerco1phixtqAllows = (data, ctx) => {
	switch (data) {
		case "false":
		case "true": return true;
	}
	return !failsWith(ctx, data, "discriminant", "\"false\" or \"true\"");
};
// \0~arktype/morph1e3seui1b6gdlk
var morph1e3seui1b6gdlkR1 = type.errors;
var morph1e3seui1b6gdlkAllows = (data) => {
	return union1qaerco1phixtqAllows(data);
};
var morph1e3seui1b6gdlkApply = (data, ctx) => {
	return union1qaerco1phixtqAllows(data, ctx);
};
var morph1e3seui1b6gdlkTransform = (data) => {
	"use strict";
	const morphed1 = parseBoolean(data);
	if (morphed1 instanceof morph1e3seui1b6gdlkR1) return new TransformErrors(morphed1, data);
	return morphed1;
};
var morph1e3seui1b6gdlk$1 = [
	morph1e3seui1b6gdlkAllows,
	morph1e3seui1b6gdlkApply,
	morph1e3seui1b6gdlkTransform
];
var morph1e3seui1b6gdlkNode = /* @__PURE__ */ (() => freeze({
	tfs: true,
	tApply: morph1e3seui1b6gdlk$1[1],
	tTransform: morph1e3seui1b6gdlk$1[2],
	allows: morph1e3seui1b6gdlk$1[0]
}))();
// \0~arktype/morphzv3w7k1453mvl
var morph1e3seui1b6gdlk = morph1e3seui1b6gdlkNode;
var morphzv3w7k1453mvlR1 = type.errors;
var morphzv3w7k1453mvlR4 = morph1e3seui1b6gdlk;
var morphzv3w7k1453mvlAllows = (data) => {
	return true;
};
var morphzv3w7k1453mvlApply = (data) => {
	return true;
};
var morphzv3w7k1453mvlTransform = (data, ctx) => {
	"use strict";
	const morphed0 = lowercaseString(data);
	if (morphed0 instanceof morphzv3w7k1453mvlR1) {
		addErrors(ctx, morphed0);
		return data;
	}
	const morphed1 = pipeTransformed(ctx, morphzv3w7k1453mvlR4, morphed0);
	if (ctx._errors !== void 0 && morphed1 === ctx._errors) return data;
	return morphed1;
};
// \0~arktype/unionmzsp1a11bklze
var unionmzsp1a11bklzeAllows = (data, ctx) => {
	switch (data) {
		case false:
		case true: return true;
	}
	return !failsWith(ctx, data, "discriminant", "boolean");
};
var unionmzsp1a11bklze = [unionmzsp1a11bklzeAllows];
// \0~arktype/union70lvwf156dqqy
var union70lvwf156dqqyAllows = (data) => {
	return typeof data === "string" ? morphzv3w7k1453mvlAllows(data) : typeof data === "boolean" ? unionmzsp1a11bklzeAllows(data) : false;
};
var union70lvwf156dqqyApply = (data, ctx) => {
	return typeof data === "string" ? morphzv3w7k1453mvlApply(data, ctx) : typeof data === "boolean" ? unionmzsp1a11bklzeAllows(data, ctx) : !failsWith(ctx, data, "discriminant", "a string or boolean");
};
var union70lvwf156dqqyTransform = (data, ctx) => {
	"use strict";
	return typeof data === "string" ? morphzv3w7k1453mvlTransform(data, ctx) : data;
};
var union70lvwf156dqqy = [
	union70lvwf156dqqyAllows,
	union70lvwf156dqqyApply,
	union70lvwf156dqqyTransform
];
var union70lvwf156dqqyNode = /* @__PURE__ */ (() => freeze({
	tfs: true,
	tApply: union70lvwf156dqqy[1],
	tTransform: union70lvwf156dqqy[2],
	allows: union70lvwf156dqqy[0]
}))();
// \0~arktype/expressionijolx61i3zn5y
var expressionijolx61i3zn5y = () => {
	return "(In: string) => To<boolean> | false | true";
};
// \0~arktype/jsonr50d9z0gay251
var jsonr50d9z0gay251 = /* @__PURE__ */ (() => deepFreeze([
	{ "morphs": [
		"string",
		"$ark.lowercaseString",
		{
			"declaredOut": [{ "unit": false }, { "unit": true }],
			"morphs": [[{ "unit": "false" }, { "unit": "true" }], "$ark.parseBoolean"]
		}
	] },
	{ "unit": false },
	{ "unit": true }
]))();
// \0~arktype/apply1tv5vp70qflprr
var apply1tv5vp70qflprr = (node, allows = node.allows, tTransform = node.tTransform) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const ctx = new Traversal(data, runtimeConfig);
		const result = tTransform(data, ctx);
		return ctx.hasError() ? ctx.fin(onFail) : result;
	};
};
// \0~arktype/create15u0c561olv4w9
var create15u0c561olv4w9 = (make, parts, attributes) => {
	const rootApply = make(parts);
	const validator = (data, pipedFromCtx, onFail) => rootApply(data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail);
	validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault);
	own(validator, attributes);
	validator.allows = parts.allows;
	return validator;
};
// \0~arktype/union2w3k1q0errr94-xmxjmw0tf8c3o
var union2w3k1q0errr94Apply = (data, ctx) => {
	switch (data) {
		case "false":
		case "true": return morph1e3seui1b6gdlkApply(data, ctx);
		case "legacy": return true;
	}
	return !failsWith(ctx, data, "discriminant", "\"false\", \"true\" or \"legacy\"");
};
var union2w3k1q0errr94Transform = (data) => {
	"use strict";
	switch (data) {
		case "false":
		case "true": return morph1e3seui1b6gdlkTransform(data);
	}
	return data;
};
var union2w3k1q0errr94$1 = [
	(data) => {
		switch (data) {
			case "false":
			case "true": return morph1e3seui1b6gdlkAllows(data);
			case "legacy": return true;
		}
		return false;
	},
	union2w3k1q0errr94Apply,
	union2w3k1q0errr94Transform
];
var union2w3k1q0errr94Node = /* @__PURE__ */ (() => freeze({
	tfs: true,
	tApply: union2w3k1q0errr94$1[1],
	tTransform: union2w3k1q0errr94$1[2],
	allows: union2w3k1q0errr94$1[0]
}))();
// \0~arktype/morph6n0gt0w10sdc-wj7z7e16ykc6v
var union2w3k1q0errr94 = union2w3k1q0errr94Node;
var morph6n0gt0w10sdcR1 = type.errors;
var morph6n0gt0w10sdcR4 = union2w3k1q0errr94;
var morph6n0gt0w10sdcAllows = (data) => {
	return true;
};
var morph6n0gt0w10sdcApply = (data) => {
	return true;
};
var morph6n0gt0w10sdcTransform = (data, ctx) => {
	"use strict";
	const morphed0 = lowercaseString(data);
	if (morphed0 instanceof morph6n0gt0w10sdcR1) {
		addErrors(ctx, morphed0);
		return data;
	}
	const morphed1 = pipeTransformed(ctx, morph6n0gt0w10sdcR4, morphed0);
	if (ctx._errors !== void 0 && morphed1 === ctx._errors) return data;
	return morphed1;
};
// \0~arktype/union1k1fv9g0ordwel-17fydxt0xhxye0
var union1k1fv9g0ordwelAllows = (data) => {
	return typeof data === "string" ? morph6n0gt0w10sdcAllows(data) : typeof data === "boolean" ? unionmzsp1a11bklzeAllows(data) : false;
};
var union1k1fv9g0ordwelApply = (data, ctx) => {
	return typeof data === "string" ? morph6n0gt0w10sdcApply(data, ctx) : typeof data === "boolean" ? unionmzsp1a11bklzeAllows(data, ctx) : !failsWith(ctx, data, "discriminant", "a string or boolean");
};
var union1k1fv9g0ordwelTransform = (data, ctx) => {
	"use strict";
	return typeof data === "string" ? morph6n0gt0w10sdcTransform(data, ctx) : data;
};
var union1k1fv9g0ordwel = [
	union1k1fv9g0ordwelAllows,
	union1k1fv9g0ordwelApply,
	union1k1fv9g0ordwelTransform
];
var union1k1fv9g0ordwelNode = /* @__PURE__ */ (() => freeze({
	tfs: true,
	tApply: union1k1fv9g0ordwel[1],
	tTransform: union1k1fv9g0ordwel[2],
	allows: union1k1fv9g0ordwel[0]
}))();
// \0~arktype/expression1hytyy81cfpmeo
var expression1hytyy81cfpmeo = () => {
	return "(In: string) => To<\"legacy\" | false | true> | false | true";
};
// \0~arktype/json1tnvgxw1pbh0j0
var json1tnvgxw1pbh0j0 = /* @__PURE__ */ (() => deepFreeze([
	{ "morphs": [
		"string",
		"$ark.lowercaseString",
		[{
			"declaredOut": [{ "unit": false }, { "unit": true }],
			"morphs": [[{ "unit": "false" }, { "unit": "true" }], "$ark.parseBoolean"]
		}, { "unit": "legacy" }]
	] },
	{ "unit": false },
	{ "unit": true }
]))();
// \0~arktype/apply1qz7ve0zds40j
var apply1qz7ve0zds40j = (node, allows = node.allows, tTransform = node.tTransform) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const ctx = new Traversal(data, runtimeConfig);
		const result = tTransform(data, ctx);
		return ctx.hasError() ? ctx.fin(onFail) : result;
	};
};
// \0~arktype/cell/hole1rmk9hu1qbyv9h
var hole1rmk9hu1qbyv9h;
function sethole1rmk9hu1qbyv9h() {
	hole1rmk9hu1qbyv9h = arguments[0];
	return true;
}
// \0~arktype/create1qlp00v14uo0jp
var create1qlp00v14uo0jp = (make, parts) => {
	const rootApply = make(parts);
	const validator = (data, pipedFromCtx, onFail) => rootApply(data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail);
	validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault);
	validator.allows = parts.allows;
	return validator;
};
// \0~arktype/1xwc0aa1v4ybs2-1g8a1s80gm7wf9
var created0$1 = /* @__PURE__ */ (() => {
	const jsonSchema0 = () => throwJsonSchemaError("morph", "Can't convert \"morph\" to JSON Schema. Configure fallback.morph to write it:\n{\n    code: \"morph\",\n    base: {\n        type: \"string\"\n    },\n    out: {\n        type: \"boolean\"\n    }\n}", {
		"code": "morph",
		"base": { "type": "string" },
		"out": { "type": "boolean" }
	});
	return create15u0c561olv4w9(apply1tv5vp70qflprr, union70lvwf156dqqyNode, {
		expression: expressionijolx61i3zn5y(),
		description: "a morph from a string to boolean, false or true",
		json: jsonr50d9z0gay251,
		toJSON: () => jsonr50d9z0gay251,
		toJsonSchema: bakedJsonSchema(jsonSchema0, [
			jsonSchema0,
			jsonSchema0,
			jsonSchema0
		])
	});
})();
var created1 = /* @__PURE__ */ (() => {
	const jsonSchema0 = () => throwJsonSchemaError("morph", "Can't convert \"morph\" to JSON Schema. Configure fallback.morph to write it:\n{\n    code: \"morph\",\n    base: {\n        type: \"string\"\n    },\n    out: {\n        anyOf: [\n            {\n                type: \"string\",\n                const: \"legacy\"\n            },\n            {\n                type: \"boolean\"\n            }\n        ]\n    }\n}", {
		"code": "morph",
		"base": { "type": "string" },
		"out": { "anyOf": [{
			"type": "string",
			"const": "legacy"
		}, { "type": "boolean" }] }
	});
	return create15u0c561olv4w9(apply1qz7ve0zds40j, union1k1fv9g0ordwelNode, {
		expression: expression1hytyy81cfpmeo(),
		description: "a morph from a string to \"legacy\", false or true, false or true",
		json: json1tnvgxw1pbh0j0,
		toJSON: () => json1tnvgxw1pbh0j0,
		toJsonSchema: bakedJsonSchema(jsonSchema0, [
			jsonSchema0,
			jsonSchema0,
			0
		])
	});
})();
// \0~arktype/intersection1rfsk611exfzqa
var intersection1rfsk611exfzqaApply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return predicate1vhgqp21v2yfm0Apply$1(data, ctx);
};
var predicate1vhgqp21v2yfm0Apply$1 = (data, ctx) => {
	const errN = ctx.errN;
	if (!hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN) return !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data);
	return !ctx.failFast || ctx.errN === errN;
};
// \0~arktype/create1vh395w0jelxgl
var create1vh395w0jelxgl = (allows, apply) => {
	const validator = (data, pipedFromCtx, onFail) => allows(data) ? data : applyErrors(apply, data, runtimeConfig, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail, Traversal);
	validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault);
	validator.allows = allows;
	return validator;
};
// \0~arktype/held
var held = (validator, ...inputs) => {
	if (inputs.includes(void 0)) throw new Error("A precompiled validator reads a value that isn't set");
	return validator;
};
// packages/core/src/config/plain-object.ts
var nonArrayObject = (value, ctx) => typeof value === "object" && !Array.isArray(value) || ctx.mustBe("an object");
var plainObject = /* @__PURE__ */ held(/* @__PURE__ */ create1vh395w0jelxgl((data) => {
	if (!(data instanceof Object || Object(data) === data)) return false;
	if (!hole1rmk9hu1qbyv9h(data, silentCtx)) return false;
	return true;
}, intersection1rfsk611exfzqaApply), /* @__PURE__ */ sethole1rmk9hu1qbyv9h(nonArrayObject));
// packages/core/src/config/common-config.schema.ts
var booleanOrStringBoolSchema = created0$1;
var latestSchema = created1;
var commonConfigDefinition = {
	/**
	* Whether the release should be marked as latest, or `legacy` to let GitHub choose.
	*/
	"latest?": latestSchema,
	/**
	* Whether to draft a prerelease, with changes since another prerelease (if applicable). Default `false`.
	*/
	"prerelease?": booleanOrStringBoolSchema,
	/**
	* A string indicating an identifier (alpha, beta, rc, etc), to increment the prerelease version. This automatically enables `prerelease` when both values come from the same config location; explicit action inputs still take precedence. Default `''`.
	*/
	"prerelease-identifier?": "string",
	/**
	* When looking for the last published release to scan changes up-to, include pre-releases. Has no effect if using `prerelease: true` (already enabled). Default `false`.
	*/
	"include-pre-releases?": booleanOrStringBoolSchema,
	/**
	* The release target, i.e. branch, commit SHA, or fully qualified tag or pull request ref it should point to. Tag and pull request refs are resolved to commit SHAs. Defaults to the branch that release-drafter runs for, e.g. `main` when configured to run on pushes to `main`.
	*/
	"commitish?": "string",
	/**
	* A string that would be added before the template body.
	*/
	"header?": "string",
	/**
	* A string that would be added after the template body.
	*/
	"footer?": "string",
	/**
	* Filter releases whose tag names satisfy this SemVer range.
	*/
	"filter-by-range?": "string"
};
// \0~arktype/intersection5et56k08qt8is
var intersection5et56k08qt8isAllows = (data, ctx) => {
	if (!(typeof data === "string")) return !failsWith(ctx, data, "domain", "a string");
	return data.length >= 1 || !failsWith(ctx, data, "minLength", "non-empty");
};
var intersection5et56k08qt8is = [intersection5et56k08qt8isAllows];
// \0~arktype/intersectionovbqhc0t5nbks
var intersectionovbqhc0t5nbksAllows = (data, ctx) => {
	if (!Array.isArray(data)) return !failsWith(ctx, data, "proto", "an array");
	for (let i = 0; i < data.length; i++) if (!intersection5et56k08qt8isAllows(data[i]) && (typeof data[i] === "string" ? !ctx?._e || failsVal(ctx, data, i, "minLength", "non-empty") : !ctx?._e || failsVal(ctx, data, i, "domain", "a string"))) return false;
	return true;
};
var intersectionovbqhc0t5nbks = [intersectionovbqhc0t5nbksAllows];
// \0~arktype/apply1v5ctub0djtycx
var apply1v5ctub0djtycx = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$2 = TransformErrors) => {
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
// \0~arktype/createg8kf581qpoa61
var createg8kf581qpoa61 = (allows, meta = unfrozenMeta) => {
	const validator = setPrototypeOf((data, pipedFromCtx, onFail) => allows(data) ? data : unreadErrors(allows, data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail), contextualValidatorPrototype);
	validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault);
	validator.meta = meta;
	validator.allows = allows;
	return validator;
};
// \0~arktype/domainahiy0c0rn7cmr
var domainahiy0c0rn7cmrAllows = (data, ctx) => {
	return typeof data === "string" || !failsWith(ctx, data, "domain", "a string");
};
// \0~arktype/union96hiyp16pyfsp
var union96hiyp16pyfspAllows = (data, ctx) => {
	switch (data) {
		case "append":
		case "override":
		case "prepend": return true;
	}
	return !failsWith(ctx, data, "discriminant", "\"append\", \"override\" or \"prepend\"");
};
// \0~arktype/intersection1lv8za61j2lvbf
var intersection1lv8za61j2lvbfAllows = (data) => {
	if (!(data instanceof Object || Object(data) === data)) return false;
	if (!structurenb92km0tnogqzAllows(data)) return false;
	if (!hole1rmk9hu1qbyv9h(data, silentCtx)) return false;
	return true;
};
var intersection1lv8za61j2lvbfApply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	const errN = ctx.errN;
	if (!structurenb92km0tnogqzAllows(data, ctx)) return false;
	if (ctx.errN > errN) return true;
	return predicate1vhgqp21v2yfm0Apply(data, ctx);
};
var structurenb92km0tnogqzAllows = (data, ctx) => {
	const keys = Object.keys(data);
	const isArray = Array.isArray(data);
	for (let i = 0; i < keys.length; i++) {
		const k = keys[i];
		if (domainahiy0c0rn7cmrAllows(k)) {
			if (!(data[k] === "append" || data[k] === "override" || data[k] === "prepend") && (!ctx?._e || ctx._k(union96hiyp16pyfspAllows, data, isArray ? arrayPathKeyOf(k) : k))) return false;
		}
	}
	return true;
};
var predicate1vhgqp21v2yfm0Apply = (data, ctx) => {
	const errN = ctx.errN;
	if (!hole1rmk9hu1qbyv9h(data, ctx) && ctx.errN === errN) return !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole1rmk9hu1qbyv9h })), data);
	return !ctx.failFast || ctx.errN === errN;
};
// \0~arktype/intersectionc2qtjr1srbxqa
var intersectionc2qtjr1srbxqaR0 = /\S/;
var intersectionc2qtjr1srbxqaAllows = (data, ctx) => {
	if (!(typeof data === "string")) return !failsWith(ctx, data, "domain", "a string");
	return intersectionc2qtjr1srbxqaR0.test(data) || !failsWith(ctx, data, "pattern", "matched by \\S", "'from' must not be blank");
};
// \0~arktype/unionebnawb0xnsquc
var unionebnawb0xnsqucAllows = (data) => {
	if (data === null) return true;
	if (intersection1lv8za61j2lvbfAllows(data)) return true;
	return false;
};
var unionebnawb0xnsqucApply = (data, ctx) => {
	return (typeof data === "object" ? data !== null : typeof data === "function") ? intersection1lv8za61j2lvbfApply(data, ctx) : data === null ? true : !failsWith(ctx, data, "discriminant", "an object or null");
};
// \0~arktype/intersectionyp21k212u2ri5-1en5euy0e7qb1q
var intersectionyp21k212u2ri5Apply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return structure145yrsm0z9u9coApply$1(data, ctx);
};
var structure145yrsm0z9u9coAllows$1 = (data) => {
	if (!intersectionc2qtjr1srbxqaAllows(data.from)) return false;
	if (!(!("strategy" in data) || !!unionebnawb0xnsqucAllows(data.strategy))) return false;
	for (const k in data) {
		if (!Object.prototype.hasOwnProperty.call(data, k)) continue;
		switch (k) {
			case "from":
			case "strategy": continue;
		}
		return false;
	}
	return true;
};
var structure145yrsm0z9u9coApply$1 = (data, ctx) => {
	if (!!failsIn(ctx, intersectionc2qtjr1srbxqaAllows, data, "from", "a string")) return false;
	if (!(!("strategy" in data) || !(ctx?._e ? ctx._k(unionebnawb0xnsqucApply, data, "strategy") : !unionebnawb0xnsqucAllows(data.strategy, ctx)))) return false;
	for (const k in data) {
		switch (k) {
			case "from":
			case "strategy": continue;
		}
		if (!Object.prototype.hasOwnProperty.call(data, k)) continue;
		if (!ctx?._e || failsVal(ctx, data, k, "undeclared", "removed")) return false;
	}
	return true;
};
// \0~arktype/intersectionl5psuz11lt5sf
var intersectionl5psuz11lt5sfAllows = (data) => {
	if (!structure145yrsm0z9u9coAllows(data)) return false;
	return true;
};
var structure145yrsm0z9u9coAllows = (data) => {
	if (!intersectionc2qtjr1srbxqaAllows(data.from)) return false;
	if (!(!("strategy" in data) || !!unionebnawb0xnsqucAllows(data.strategy))) return false;
	for (const k in data) {
		if (!Object.prototype.hasOwnProperty.call(data, k)) continue;
		switch (k) {
			case "from":
			case "strategy": continue;
		}
		return false;
	}
	return true;
};
var structure145yrsm0z9u9coApply = (data, ctx) => {
	if (!!failsIn(ctx, intersectionc2qtjr1srbxqaAllows, data, "from", "a string")) return false;
	if (!(!("strategy" in data) || !(ctx?._e ? ctx._k(unionebnawb0xnsqucApply, data, "strategy") : !unionebnawb0xnsqucAllows(data.strategy, ctx)))) return false;
	for (const k in data) {
		switch (k) {
			case "from":
			case "strategy": continue;
		}
		if (!Object.prototype.hasOwnProperty.call(data, k)) continue;
		if (!ctx?._e || failsVal(ctx, data, k, "undeclared", "removed")) return false;
	}
	return true;
};
var intersectionl5psuz11lt5sfApply = structure145yrsm0z9u9coApply;
// \0~arktype/unionz76tvp15zuzih
var unionz76tvp15zuzihApply = (data, ctx) => {
	return typeof data === "string" ? true : (typeof data === "object" ? data !== null : typeof data === "function") ? intersectionl5psuz11lt5sfApply(data, ctx) : data === null ? true : !failsWith(ctx, data, "discriminant", "a string, an object or null");
};
// \0~arktype/cell/hole16i9eia1nrwmq0
var hole16i9eia1nrwmq0;
function sethole16i9eia1nrwmq0() {
	hole16i9eia1nrwmq0 = arguments[0];
	return true;
}
// \0~arktype/union1otzqup13e61xp
var union1otzqup13e61xpAllows = (data) => {
	return typeof data === "string" ? true : (typeof data === "object" ? data !== null : typeof data === "function") ? intersectionl5psuz11lt5sfAllows(data) : typeof data === "undefined" || data === null ? true : false;
};
var union1otzqup13e61xpApply = (data, ctx) => {
	return typeof data === "string" ? true : (typeof data === "object" ? data !== null : typeof data === "function") ? intersectionl5psuz11lt5sfApply(data, ctx) : typeof data === "undefined" || data === null ? true : !failsWith(ctx, data, "discriminant", "a string, an object, undefined or null");
};
// \0~arktype/morphyvnhtr03o5nnq
var morphyvnhtr03o5nnqR1 = type.errors;
var morphyvnhtr03o5nnqAllows = (data) => {
	return union1otzqup13e61xpAllows(data);
};
var morphyvnhtr03o5nnqApply = (data, ctx) => {
	return union1otzqup13e61xpApply(data, ctx);
};
var morphyvnhtr03o5nnqTransform = (data) => {
	"use strict";
	const morphed1 = hole16i9eia1nrwmq0(data);
	if (morphed1 instanceof morphyvnhtr03o5nnqR1) return new TransformErrors(morphed1, data);
	return morphed1;
};
var morphyvnhtr03o5nnq = [
	morphyvnhtr03o5nnqAllows,
	morphyvnhtr03o5nnqApply,
	morphyvnhtr03o5nnqTransform
];
var morphyvnhtr03o5nnqNode = /* @__PURE__ */ (() => freeze({
	tfs: true,
	reportsPred: true,
	tApply: morphyvnhtr03o5nnq[1],
	tTransform: morphyvnhtr03o5nnq[2],
	allows: morphyvnhtr03o5nnq[0]
}))();
// \0~arktype/apply1ix18tg1da6ssk
var apply1ix18tg1da6ssk = (node, allows = node.allows, tTransform = node.tTransform, TransformErrors$1 = TransformErrors) => {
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
// \0~arktype/cell/hole7c4hlz094a3hv
var hole7c4hlz094a3hv;
function sethole7c4hlz094a3hv() {
	hole7c4hlz094a3hv = arguments[0];
	return true;
}
// \0~arktype/intersectionhmwjq90qdh5o6-1n3ldmb0n5vnlu
var predicate1mg9z540rlqegvAllows = (data, ctx) => {
	return hole7c4hlz094a3hv(data, ctx);
};
var predicate1mg9z540rlqegvApply = (data, ctx) => {
	const errN = ctx.errN;
	if (!hole7c4hlz094a3hv(data, ctx) && ctx.errN === errN) return !failsAt(ctx, siteOf("predicate", describePredicate({ predicate: hole7c4hlz094a3hv })), data);
	return !ctx.failFast || ctx.errN === errN;
};
var intersectionhmwjq90qdh5o6Apply = predicate1mg9z540rlqegvApply;
var intersectionhmwjq90qdh5o6 = [(data, ctx) => {
	if (!predicate1mg9z540rlqegvAllows(data, ctx)) return false;
	return true;
}, intersectionhmwjq90qdh5o6Apply];
var intersectionhmwjq90qdh5o6Node = /* @__PURE__ */ (() => freeze({
	allowsCtx: true,
	checksCtx: true,
	tAllows: intersectionhmwjq90qdh5o6[0],
	tApply: intersectionhmwjq90qdh5o6[1],
	allows: (data) => allowsUntracked(intersectionhmwjq90qdh5o6Node, data) ?? allowsInContext(intersectionhmwjq90qdh5o6Node, data, runtimeConfig),
	$: runtimeScope
}))();
// \0~arktype/intersection1ouglfh1yst1cl
var intersection1ouglfh1yst1clAllows = (data) => {
	if (!(data instanceof Object || Object(data) === data)) return false;
	if (!(!("_extends" in data) || !!morphyvnhtr03o5nnqAllows(data._extends))) return false;
	return true;
};
var intersection1ouglfh1yst1clApply = (data, ctx) => {
	if (!(data instanceof Object || Object(data) === data)) return !failsWith(ctx, data, "domain", "an object");
	return optionalsk4zk715m6e07Apply(data, ctx);
};
var optionalsk4zk715m6e07Apply = (data, ctx) => {
	if ("_extends" in data) {
		ctx.path.push("_extends");
		if (transformsValid(ctx) && morphyvnhtr03o5nnqAllows(data._extends, ctx)) transformedInApply(ctx, morphyvnhtr03o5nnqTransform(data._extends, ctx));
		else if (!morphyvnhtr03o5nnqApply(data._extends, ctx)) {
			ctx.path.pop();
			return false;
		}
		ctx.path.pop();
	}
	return true;
};
var structurekht5or1bouhg8Transform = (data) => {
	"use strict";
	let failed;
	let out = data;
	const value0 = data._extends;
	let transformed0 = value0;
	if ("_extends" in data) transformed0 = morphyvnhtr03o5nnqTransform(value0);
	if (!Object.is(transformed0, value0)) {
		if (typeof transformed0 === "function" && transformed0 instanceof TransformErrors) failed = transformed0.addTo(failed, "_extends");
		else {
			out = copyOf(data);
			setOwnValue(out, "_extends", transformed0);
		}
	}
	if (failed) return failed;
	return out;
};
var intersection1ouglfh1yst1clTransform = structurekht5or1bouhg8Transform;
// \0~arktype/morph15xtw5x0qsq92e-1ll788q1lia8cy
var morph15xtw5x0qsq92eR3 = intersectionhmwjq90qdh5o6Node;
var morph15xtw5x0qsq92eApply = (data, ctx) => {
	return intersection1ouglfh1yst1clApply(data, ctx);
};
var morph15xtw5x0qsq92eTransform = (data, ctx) => {
	"use strict";
	const errN = ctx.errN;
	const transformedIn = intersection1ouglfh1yst1clTransform(data);
	if (transformedIn !== data) {
		if (typeof transformedIn === "function" && transformedIn instanceof TransformErrors) addMorphErrs(ctx, transformedIn);
	}
	if (ctx.errN > errN) return data;
	const morphed1 = pipeChecked(ctx, morph15xtw5x0qsq92eR3, transformedIn);
	if (ctx._errors !== void 0 && morphed1 === ctx._errors) return data;
	return morphed1;
};
var morph15xtw5x0qsq92e = [
	(data) => {
		return intersection1ouglfh1yst1clAllows(data);
	},
	morph15xtw5x0qsq92eApply,
	morph15xtw5x0qsq92eTransform
];
var morph15xtw5x0qsq92eNode = /* @__PURE__ */ (() => freeze({
	tfs: true,
	reportsPred: true,
	tApply: morph15xtw5x0qsq92e[1],
	tTransform: morph15xtw5x0qsq92e[2],
	allows: morph15xtw5x0qsq92e[0]
}))();
// \0~arktype/apply15u7he602tqor9
var apply15u7he602tqor9 = (node, allows = node.allows, tTransform = node.tTransform) => {
	return function RootApply(data, onFail) {
		if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
		const ctx = new Traversal(data, runtimeConfig);
		const result = tTransform(data, ctx);
		return ctx.hasError() ? ctx.fin(onFail) : result;
	};
};
// packages/core/src/config/extends.schema.ts
var mergeStrategiesSchema = /* @__PURE__ */ held(/* @__PURE__ */ create1vh395w0jelxgl(intersection1lv8za61j2lvbfAllows, intersection1lv8za61j2lvbfApply), plainObject);
var extendsObjectSchema = /* @__PURE__ */ held(/* @__PURE__ */ create1vh395w0jelxgl((data) => {
	if (!(data instanceof Object || Object(data) === data)) return false;
	if (!structure145yrsm0z9u9coAllows$1(data)) return false;
	return true;
}, intersectionyp21k212u2ri5Apply), mergeStrategiesSchema, plainObject);
var extendsDeclarationInputSchema = /* @__PURE__ */ held(/* @__PURE__ */ create1vh395w0jelxgl((data) => {
	return typeof data === "string" ? true : (typeof data === "object" ? data !== null : typeof data === "function") ? intersectionl5psuz11lt5sfAllows(data) : data === null ? true : false;
}, unionz76tvp15zuzihApply), extendsObjectSchema, plainObject, mergeStrategiesSchema);
/**
* Schema for the `_extends` key: either a plain target string, or a mapping
* with `from` (same target syntax) and an optional per-key merge `strategy`.
* The mapping is strict because composition errors on unknown keys; this way
* editors flag the same typos the action would reject at runtime.
*
* Empty string and null values remain valid no-ops for compatibility with the
* historical string form. ArkType normalizes every active declaration to the
* mapping shape consumed by config loading and composition.
*/
var extendsDeclarationSchema = /* @__PURE__ */ held(/* @__PURE__ */ create1qlp00v14uo0jp(apply1ix18tg1da6ssk, morphyvnhtr03o5nnqNode), extendsDeclarationInputSchema, /* @__PURE__ */ sethole16i9eia1nrwmq0((value) => {
	if (value == null || typeof value === "string" && value.trim() === "") return;
	if (typeof value === "string") return {
		from: value.trim(),
		strategy: {}
	};
	return {
		from: value.from.trim(),
		strategy: value.strategy ?? {}
	};
}), plainObject, mergeStrategiesSchema, extendsObjectSchema);
/**
* Parses the common envelope of a raw config file while retaining all
* action-specific keys for composition and later validation.
*/
var configFileSchema = /* @__PURE__ */ held(/* @__PURE__ */ create1qlp00v14uo0jp(apply15u7he602tqor9, morph15xtw5x0qsq92eNode), extendsDeclarationSchema, /* @__PURE__ */ sethole7c4hlz094a3hv((value, ctx) => nonArrayObject(value, ctx)), plainObject, mergeStrategiesSchema, extendsObjectSchema, extendsDeclarationInputSchema);
// node_modules/js-yaml/dist/js-yaml.mjs
/*! js-yaml 5.6.1 https://github.com/nodeca/js-yaml @license MIT */
/**
* Returned by a scalar resolver when the source does not match its tag.
*
* @category Tags
*/
var NOT_RESOLVED = Symbol("NOT_RESOLVED");
/**
* Create a normalized scalar tag definition.
*
* @category Tags
*/
function defineScalarTag(tagName, options) {
	return {
		tagName,
		nodeKind: "scalar",
		implicit: options.implicit ?? false,
		matchByTagPrefix: options.matchByTagPrefix ?? false,
		implicitFirstChars: options.implicitFirstChars ?? null,
		resolve: options.resolve,
		checkPattern: options.checkPattern ?? ((source) => options.resolve(source, false, tagName) !== NOT_RESOLVED),
		identify: options.identify,
		represent: options.represent ?? ((data) => String(data)),
		representTagName: options.representTagName ?? (() => tagName)
	};
}
/**
* Create a normalized sequence tag definition.
*
* @category Tags
*/
function defineSequenceTag(tagName, options) {
	const carrierIsResult = options.finalize === void 0;
	return {
		tagName,
		nodeKind: "sequence",
		implicit: false,
		matchByTagPrefix: options.matchByTagPrefix ?? false,
		create: options.create,
		addItem: options.addItem,
		finalize: options.finalize ?? ((carrier) => carrier),
		carrierIsResult,
		identify: options.identify,
		represent: options.represent ?? ((data) => data),
		representTagName: options.representTagName ?? (() => tagName)
	};
}
/**
* Create a normalized mapping tag definition.
*
* @category Tags
*/
function defineMappingTag(tagName, options) {
	const carrierIsResult = options.finalize === void 0;
	return {
		tagName,
		nodeKind: "mapping",
		implicit: false,
		matchByTagPrefix: options.matchByTagPrefix ?? false,
		create: options.create,
		addPair: options.addPair,
		has: options.has,
		keys: options.keys,
		get: options.get,
		finalize: options.finalize ?? ((carrier) => carrier),
		carrierIsResult,
		identify: options.identify,
		represent: options.represent ?? ((data) => data),
		representTagName: options.representTagName ?? (() => tagName)
	};
}
/** @category Tags */
var strTag = defineScalarTag("tag:yaml.org,2002:str", {
	resolve: (source) => source,
	identify: (data) => typeof data === "string"
});
var NULL_VALUES$1 = [
	"",
	"~",
	"null",
	"Null",
	"NULL"
];
/** @category Tags */
var nullCoreTag = defineScalarTag("tag:yaml.org,2002:null", {
	implicit: true,
	implicitFirstChars: [
		"",
		"~",
		"n",
		"N"
	],
	resolve: (source) => {
		if (NULL_VALUES$1.indexOf(source) !== -1) return null;
		return NOT_RESOLVED;
	},
	identify: (object) => object === null,
	represent: () => "null"
});
/** @category Tags */
var nullJsonTag = defineScalarTag("tag:yaml.org,2002:null", {
	implicit: true,
	implicitFirstChars: ["n"],
	resolve: (source, isExplicit) => {
		if (source === "null" || isExplicit && source === "") return null;
		return NOT_RESOLVED;
	},
	identify: (object) => object === null,
	represent: () => "null"
});
var NULL_VALUES = [
	"",
	"~",
	"null",
	"Null",
	"NULL"
];
/** @category Tags */
var nullYaml11Tag = defineScalarTag("tag:yaml.org,2002:null", {
	implicit: true,
	implicitFirstChars: [
		"",
		"~",
		"n",
		"N"
	],
	resolve: (source) => {
		if (NULL_VALUES.indexOf(source) !== -1) return null;
		return NOT_RESOLVED;
	},
	identify: (object) => object === null,
	represent: () => "null"
});
var TRUE_VALUES$2 = [
	"true",
	"True",
	"TRUE"
];
var FALSE_VALUES$2 = [
	"false",
	"False",
	"FALSE"
];
/** @category Tags */
var boolCoreTag = defineScalarTag("tag:yaml.org,2002:bool", {
	implicit: true,
	implicitFirstChars: [
		"t",
		"T",
		"f",
		"F"
	],
	resolve: (source) => {
		if (TRUE_VALUES$2.indexOf(source) !== -1) return true;
		if (FALSE_VALUES$2.indexOf(source) !== -1) return false;
		return NOT_RESOLVED;
	},
	identify: (object) => Object.prototype.toString.call(object) === "[object Boolean]",
	represent: (object) => object ? "true" : "false"
});
var TRUE_VALUES$1 = ["true"];
var FALSE_VALUES$1 = ["false"];
/** @category Tags */
var boolJsonTag = defineScalarTag("tag:yaml.org,2002:bool", {
	implicit: true,
	implicitFirstChars: ["t", "f"],
	resolve: (source) => {
		if (TRUE_VALUES$1.indexOf(source) !== -1) return true;
		if (FALSE_VALUES$1.indexOf(source) !== -1) return false;
		return NOT_RESOLVED;
	},
	identify: (object) => Object.prototype.toString.call(object) === "[object Boolean]",
	represent: (object) => object ? "true" : "false"
});
var TRUE_VALUES = [
	"true",
	"True",
	"TRUE",
	"y",
	"Y",
	"yes",
	"Yes",
	"YES",
	"on",
	"On",
	"ON"
];
var FALSE_VALUES = [
	"false",
	"False",
	"FALSE",
	"n",
	"N",
	"no",
	"No",
	"NO",
	"off",
	"Off",
	"OFF"
];
/** @category Tags */
var boolYaml11Tag = defineScalarTag("tag:yaml.org,2002:bool", {
	implicit: true,
	implicitFirstChars: [
		"y",
		"Y",
		"n",
		"N",
		"t",
		"T",
		"f",
		"F",
		"o",
		"O"
	],
	resolve: (source) => {
		if (TRUE_VALUES.indexOf(source) !== -1) return true;
		if (FALSE_VALUES.indexOf(source) !== -1) return false;
		return NOT_RESOLVED;
	},
	identify: (object) => Object.prototype.toString.call(object) === "[object Boolean]",
	represent: (object) => object ? "true" : "false"
});
var YAML_INTEGER_IMPLICIT_PATTERN$1 = /* @__PURE__ */ new RegExp("^(?:0o[0-7]+|0x[0-9a-fA-F]+|[-+]?[0-9]+)$");
var YAML_INTEGER_EXPLICIT_PATTERN$1 = /* @__PURE__ */ new RegExp("^(?:[-+]?0b[0-1]+|[-+]?0o[0-7]+|[-+]?0x[0-9a-fA-F]+|[-+]?[0-9]+)$");
function parseYamlInteger$2(source) {
	let value = source;
	let sign = 1;
	if (value[0] === "-" || value[0] === "+") {
		if (value[0] === "-") sign = -1;
		value = value.slice(1);
	}
	if (value.startsWith("0b")) return sign * parseInt(value.slice(2), 2);
	if (value.startsWith("0o")) return sign * parseInt(value.slice(2), 8);
	if (value.startsWith("0x")) return sign * parseInt(value.slice(2), 16);
	return sign * parseInt(value, 10);
}
function checkYamlInteger$2(source) {
	return YAML_INTEGER_IMPLICIT_PATTERN$1.test(source);
}
function resolveYamlInteger$2(source, isExplicit) {
	if (isExplicit) {
		if (!YAML_INTEGER_EXPLICIT_PATTERN$1.test(source)) return NOT_RESOLVED;
	} else if (!checkYamlInteger$2(source)) return NOT_RESOLVED;
	const result = parseYamlInteger$2(source);
	return Number.isFinite(result) ? result : NOT_RESOLVED;
}
/** @category Tags */
var intCoreTag = defineScalarTag("tag:yaml.org,2002:int", {
	implicit: true,
	implicitFirstChars: [
		"-",
		"+",
		..."0123456789"
	],
	resolve: resolveYamlInteger$2,
	checkPattern: checkYamlInteger$2,
	identify: (object) => Number.isInteger(object) && !Object.is(object, -0) && object.toString(10).indexOf("e") < 0,
	represent: (object) => object.toString(10)
});
var YAML_INTEGER_IMPLICIT_PATTERN = /* @__PURE__ */ new RegExp("^-?(?:0|[1-9][0-9]*)$");
var YAML_INTEGER_EXPLICIT_PATTERN = /* @__PURE__ */ new RegExp("^(?:[-+]?0b[0-1]+|[-+]?0o[0-7]+|[-+]?0x[0-9a-fA-F]+|[-+]?[0-9]+)$");
function parseYamlInteger$1(source) {
	let value = source;
	let sign = 1;
	if (value[0] === "-" || value[0] === "+") {
		if (value[0] === "-") sign = -1;
		value = value.slice(1);
	}
	if (value.startsWith("0b")) return sign * parseInt(value.slice(2), 2);
	if (value.startsWith("0o")) return sign * parseInt(value.slice(2), 8);
	if (value.startsWith("0x")) return sign * parseInt(value.slice(2), 16);
	return sign * parseInt(value, 10);
}
function checkYamlInteger$1(source) {
	return YAML_INTEGER_IMPLICIT_PATTERN.test(source);
}
function resolveYamlInteger$1(source, isExplicit) {
	if (isExplicit) {
		if (!YAML_INTEGER_EXPLICIT_PATTERN.test(source)) return NOT_RESOLVED;
	} else if (!checkYamlInteger$1(source)) return NOT_RESOLVED;
	const result = parseYamlInteger$1(source);
	return Number.isFinite(result) ? result : NOT_RESOLVED;
}
/** @category Tags */
var intJsonTag = defineScalarTag("tag:yaml.org,2002:int", {
	implicit: true,
	implicitFirstChars: ["-", ..."0123456789"],
	resolve: resolveYamlInteger$1,
	checkPattern: checkYamlInteger$1,
	identify: (object) => Number.isInteger(object) && !Object.is(object, -0) && object.toString(10).indexOf("e") < 0,
	represent: (object) => object.toString(10)
});
var YAML_INTEGER_PATTERN = /* @__PURE__ */ new RegExp("^(?:[-+]?0b[0-1_]+|[-+]?0[0-7_]+|[-+]?0x[0-9a-fA-F_]+|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+|[-+]?(?:0|[1-9][0-9_]*))$");
function parseYamlInteger(source) {
	let value = source.replace(/_/g, "");
	let sign = 1;
	if (value[0] === "-" || value[0] === "+") {
		if (value[0] === "-") sign = -1;
		value = value.slice(1);
	}
	if (value.startsWith("0b")) return sign * parseInt(value.slice(2), 2);
	if (value.startsWith("0x")) return sign * parseInt(value.slice(2), 16);
	if (value.includes(":")) {
		let result = 0;
		for (const part of value.split(":")) result = result * 60 + Number(part);
		return sign * result;
	}
	if (value !== "0" && value[0] === "0") return sign * parseInt(value, 8);
	return sign * parseInt(value, 10);
}
function checkYamlInteger(source) {
	return YAML_INTEGER_PATTERN.test(source);
}
function resolveYamlInteger(source) {
	if (!checkYamlInteger(source)) return NOT_RESOLVED;
	const result = parseYamlInteger(source);
	return Number.isFinite(result) ? result : NOT_RESOLVED;
}
/** @category Tags */
var intYaml11Tag = defineScalarTag("tag:yaml.org,2002:int", {
	implicit: true,
	implicitFirstChars: [
		"-",
		"+",
		..."0123456789"
	],
	resolve: resolveYamlInteger,
	checkPattern: checkYamlInteger,
	identify: (object) => Number.isInteger(object) && !Object.is(object, -0) && object.toString(10).indexOf("e") < 0,
	represent: (object) => object.toString(10)
});
var YAML_FLOAT_PATTERN$1 = /* @__PURE__ */ new RegExp("^(?:[-+]?[0-9]+(?:\\.[0-9]*)?(?:[eE][-+]?[0-9]+)?|[-+]?\\.[0-9]+(?:[eE][-+]?[0-9]+)?|[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
var YAML_FLOAT_SPECIAL_PATTERN$1 = /* @__PURE__ */ new RegExp("^(?:[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
function checkYamlFloat$2(source) {
	return YAML_FLOAT_PATTERN$1.test(source);
}
function resolveYamlFloat$2(source) {
	if (!checkYamlFloat$2(source)) return NOT_RESOLVED;
	let value = source.toLowerCase();
	const sign = value[0] === "-" ? -1 : 1;
	if ("+-".includes(value[0])) value = value.slice(1);
	if (value === ".inf") return sign === 1 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
	if (value === ".nan") return NaN;
	const result = sign * parseFloat(value);
	if (Number.isFinite(result) || YAML_FLOAT_SPECIAL_PATTERN$1.test(source)) return result;
	return NOT_RESOLVED;
}
function representYamlFloat$2(object) {
	if (isNaN(object)) return ".nan";
	if (object === Number.POSITIVE_INFINITY) return ".inf";
	if (object === Number.NEGATIVE_INFINITY) return "-.inf";
	if (Object.is(object, -0)) return "-0.0";
	const result = object.toString(10);
	return /^[-+]?[0-9]+e/.test(result) ? result.replace("e", ".e") : result;
}
/** @category Tags */
var floatCoreTag = defineScalarTag("tag:yaml.org,2002:float", {
	implicit: true,
	implicitFirstChars: [
		"-",
		"+",
		".",
		..."0123456789"
	],
	resolve: resolveYamlFloat$2,
	checkPattern: checkYamlFloat$2,
	identify: (object) => typeof object === "number" && (!Number.isInteger(object) || Object.is(object, -0) || object.toString(10).indexOf("e") >= 0),
	represent: representYamlFloat$2
});
var YAML_FLOAT_IMPLICIT_PATTERN = /* @__PURE__ */ new RegExp("^-?(?:0|[1-9][0-9]*)(?:\\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$");
var YAML_FLOAT_EXPLICIT_PATTERN = /* @__PURE__ */ new RegExp("^(?:[-+]?[0-9]+(?:\\.[0-9]*)?(?:[eE][-+]?[0-9]+)?|[-+]?\\.[0-9]+(?:[eE][-+]?[0-9]+)?|[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
function checkYamlFloat$1(source) {
	return YAML_FLOAT_IMPLICIT_PATTERN.test(source);
}
function resolveYamlFloat$1(source, isExplicit) {
	if (isExplicit) {
		if (!YAML_FLOAT_EXPLICIT_PATTERN.test(source)) return NOT_RESOLVED;
		let value = source.toLowerCase();
		const sign = value[0] === "-" ? -1 : 1;
		if ("+-".includes(value[0])) value = value.slice(1);
		if (value === ".inf") return sign === 1 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
		if (value === ".nan") return NaN;
		const result = sign * parseFloat(value);
		return Number.isFinite(result) ? result : NOT_RESOLVED;
	}
	if (!checkYamlFloat$1(source)) return NOT_RESOLVED;
	const result = Number(source);
	if (Number.isFinite(result)) return result;
	return NOT_RESOLVED;
}
function representYamlFloat$1(object) {
	if (isNaN(object)) return ".nan";
	if (object === Number.POSITIVE_INFINITY) return ".inf";
	if (object === Number.NEGATIVE_INFINITY) return "-.inf";
	if (Object.is(object, -0)) return "-0.0";
	const result = object.toString(10);
	return /^[-+]?[0-9]+e/.test(result) ? result.replace("e", ".e") : result;
}
/** @category Tags */
var floatJsonTag = defineScalarTag("tag:yaml.org,2002:float", {
	implicit: true,
	implicitFirstChars: ["-", ..."0123456789"],
	resolve: resolveYamlFloat$1,
	checkPattern: checkYamlFloat$1,
	identify: (object) => typeof object === "number" && (!Number.isInteger(object) || Object.is(object, -0) || object.toString(10).indexOf("e") >= 0),
	represent: representYamlFloat$1
});
var YAML_FLOAT_PATTERN = /* @__PURE__ */ new RegExp("^(?:[-+]?(?:(?:[0-9][0-9_]*)?\\.[0-9_]*)(?:[eE][-+][0-9]+)?|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\\.[0-9_]*|[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
var YAML_FLOAT_SPECIAL_PATTERN = /* @__PURE__ */ new RegExp("^(?:[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
function checkYamlFloat(source) {
	return YAML_FLOAT_PATTERN.test(source);
}
function resolveYamlFloat(source) {
	if (!checkYamlFloat(source)) return NOT_RESOLVED;
	let value = source.toLowerCase().replace(/_/g, "");
	const sign = value[0] === "-" ? -1 : 1;
	if ("+-".includes(value[0])) value = value.slice(1);
	if (value === ".inf") return sign === 1 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
	if (value === ".nan") return NaN;
	let result = 0;
	if (value.includes(":")) {
		for (const part of value.split(":")) result = result * 60 + Number(part);
		result *= sign;
	} else result = sign * parseFloat(value);
	if (Number.isFinite(result) || YAML_FLOAT_SPECIAL_PATTERN.test(source)) return result;
	return NOT_RESOLVED;
}
function representYamlFloat(object) {
	if (isNaN(object)) return ".nan";
	if (object === Number.POSITIVE_INFINITY) return ".inf";
	if (object === Number.NEGATIVE_INFINITY) return "-.inf";
	if (Object.is(object, -0)) return "-0.0";
	const result = object.toString(10);
	return /^[-+]?[0-9]+e/.test(result) ? result.replace("e", ".e") : result;
}
/** @category Tags */
var floatYaml11Tag = defineScalarTag("tag:yaml.org,2002:float", {
	implicit: true,
	implicitFirstChars: [
		"-",
		"+",
		".",
		..."0123456789"
	],
	resolve: resolveYamlFloat,
	checkPattern: checkYamlFloat,
	identify: (object) => typeof object === "number" && (!Number.isInteger(object) || Object.is(object, -0) || object.toString(10).indexOf("e") >= 0),
	represent: representYamlFloat
});
/**
* Enables merge keys in {@link CORE_SCHEMA} when added with
* {@link Schema.withTags}.
*
* @category Tags
*/
var mergeTag = defineScalarTag("tag:yaml.org,2002:merge", {
	implicit: true,
	implicitFirstChars: ["<"],
	resolve: (source, isExplicit) => {
		if (source === "<<" || isExplicit && source === "") return "<<";
		return NOT_RESOLVED;
	},
	identify: () => false
});
var BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;
function resolveYamlBinary(source) {
	const input = source.replace(/\s/g, "");
	if (input.length % 4 !== 0 || !BASE64_PATTERN.test(input)) return NOT_RESOLVED;
	const binary = atob(input);
	const result = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index++) result[index] = binary.charCodeAt(index);
	return result;
}
function representYamlBinary(object) {
	let binary = "";
	for (let index = 0; index < object.length; index++) binary += String.fromCharCode(object[index]);
	return btoa(binary);
}
/**
* The `!!binary` tag, represented as a `Uint8Array`.
*
* @category Tags
*/
var binaryTag = defineScalarTag("tag:yaml.org,2002:binary", {
	resolve: resolveYamlBinary,
	identify: (object) => Object.prototype.toString.call(object) === "[object Uint8Array]",
	represent: representYamlBinary
});
var YAML_DATE_REGEXP = /* @__PURE__ */ new RegExp("^([0-9][0-9][0-9][0-9])-([0-9][0-9])-([0-9][0-9])$");
var YAML_TIMESTAMP_REGEXP = /* @__PURE__ */ new RegExp("^([0-9][0-9][0-9][0-9])-([0-9][0-9]?)-([0-9][0-9]?)(?:[Tt]|[ \\t]+)([0-9][0-9]?):([0-9][0-9]):([0-9][0-9])(?:\\.([0-9]*))?(?:[ \\t]*(Z|([-+])([0-9][0-9]?)(?::([0-9][0-9]))?))?$");
function makeUtcDate(year, month, day, hour = 0, minute = 0, second = 0, fraction = 0) {
	const date = new Date(Date.UTC(year, month, day, hour, minute, second, fraction));
	date.setUTCFullYear(year, month, day);
	return date;
}
function checkYamlTimestamp(source) {
	return YAML_DATE_REGEXP.test(source) || YAML_TIMESTAMP_REGEXP.test(source);
}
function resolveYamlTimestamp(source) {
	let match = YAML_DATE_REGEXP.exec(source);
	if (match === null) match = YAML_TIMESTAMP_REGEXP.exec(source);
	if (match === null) return NOT_RESOLVED;
	const year = +match[1];
	const month = +match[2] - 1;
	const day = +match[3];
	if (!match[4]) {
		const date = makeUtcDate(year, month, day);
		if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return NOT_RESOLVED;
		return date;
	}
	const hour = +match[4];
	const minute = +match[5];
	const second = +match[6];
	let fraction = 0;
	if (hour > 23 || minute > 59 || second > 59) return NOT_RESOLVED;
	if (match[7]) {
		let value = match[7].slice(0, 3);
		while (value.length < 3) value += "0";
		fraction = +value;
	}
	const date = makeUtcDate(year, month, day, hour, minute, second, fraction);
	if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return NOT_RESOLVED;
	if (match[9]) {
		const offsetHour = +match[10];
		const offsetMinute = +(match[11] || 0);
		if (offsetHour > 23 || offsetMinute > 59) return NOT_RESOLVED;
		const offset = (offsetHour * 60 + offsetMinute) * 6e4;
		date.setTime(date.getTime() - (match[9] === "-" ? -offset : offset));
	}
	return date;
}
/**
* The YAML 1.1 `!!timestamp` tag, represented as a JavaScript `Date`.
*
* @category Tags
*/
var timestampTag = defineScalarTag("tag:yaml.org,2002:timestamp", {
	implicit: true,
	implicitFirstChars: [..."0123456789"],
	resolve: resolveYamlTimestamp,
	checkPattern: checkYamlTimestamp,
	identify: (object) => {
		if (!(object instanceof Date)) return false;
		const year = object.getUTCFullYear();
		return year >= 0 && year <= 9999;
	},
	represent: (object) => object.toISOString()
});
/** @category Tags */
var seqTag = defineSequenceTag("tag:yaml.org,2002:seq", {
	create: () => [],
	addItem: (container, item) => {
		container.push(item);
	},
	identify: Array.isArray
});
function isPlainObject$2(data) {
	if (data === null || typeof data !== "object" || Array.isArray(data)) return false;
	const prototype = Object.getPrototypeOf(data);
	return prototype === null || prototype === Object.prototype;
}
function pick(object, keys) {
	const result = {};
	for (const key of keys) if (object[key] !== void 0) result[key] = object[key];
	return result;
}
/**
* Provided only for YAML 1.1 compatibility and supported by the loader only.
* JavaScript has no dedicated class to represent this type, so it cannot be
* identified and dumped.
*
* ```yaml
* !!omap
*   - one: 1
*   - two: 2
* ```
*
* is loaded as
*
* ```javascript
* [
*   { one: 1 },
*   { two: 2 }
* ]
* ```
*
* @category Tags
*/
var omapTag = defineSequenceTag("tag:yaml.org,2002:omap", {
	create: () => ({
		list: [],
		seen: /* @__PURE__ */ new Set()
	}),
	addItem: (carrier, item) => {
		let key;
		if (item instanceof Map) {
			if (item.size !== 1) return "cannot resolve an ordered map item";
			key = item.keys().next().value;
		} else if (isPlainObject$2(item)) {
			const itemKeys = Object.keys(item);
			if (itemKeys.length !== 1) return "cannot resolve an ordered map item";
			key = itemKeys[0];
		} else return "cannot resolve an ordered map item";
		if (carrier.seen.has(key)) return "duplicate key in ordered map";
		carrier.seen.add(key);
		carrier.list.push(item);
		return "";
	},
	finalize: (carrier) => carrier.list,
	identify: () => false
});
/**
* Provided only for YAML 1.1 compatibility and supported by the loader only.
* JavaScript has no dedicated class to represent this type, so it cannot be
* identified and dumped.
*
* ```yaml
* !!pairs
*   - one: 1
*   - two: 2
* ```
*
* is loaded as
*
* ```javascript
* [
*   ['one', 1],
*   ['two', 2]
* ]
* ```
*
* @category Tags
*/
var pairsTag = defineSequenceTag("tag:yaml.org,2002:pairs", {
	create: () => [],
	addItem: (container, item) => {
		if (item instanceof Map) {
			if (item.size !== 1) return "cannot resolve a pairs item";
			container.push(item.entries().next().value);
			return "";
		}
		if (Object.prototype.toString.call(item) !== "[object Object]") return "cannot resolve a pairs item";
		const object = item;
		const keys = Object.keys(object);
		if (keys.length !== 1) return "cannot resolve a pairs item";
		container.push([keys[0], object[keys[0]]]);
		return "";
	},
	identify: () => false
});
/**
* This is the default mapping implementation. It uses `{}` objects and has only
* partial functionality due to language limitations. This choice was made
* because users expect to get JavaScript objects, and it was left unchanged to
* avoid too many breaking changes in the v5 release.
*
* Side effects:
*
* - `Object.hasOwn()` checks or `for...of` loops are required for safe use (to
*   avoid falling through to prototypes).
* - Only scalar string keys are supported properly.
* - Other scalar keys, such as `null` and numbers, are converted to strings.
*   This is historical behaviour, and it can cause side effects such as
*   problems with `!!merge`.
*
* Note that non-string scalar keys may be deprecated in future versions.
*
* Ideally, use {@link realMapTag} instead.
*
* @category Tags
*/
var mapTag = defineMappingTag("tag:yaml.org,2002:map", {
	create: () => ({}),
	identify: isPlainObject$2,
	represent: (o) => {
		const map = /* @__PURE__ */ new Map();
		for (const key of Object.keys(o)) map.set(key, o[key]);
		return map;
	},
	addPair: (container, key, value) => {
		if (key !== null && typeof key === "object") return "object-based map does not support complex keys";
		const normalizedKey = String(key);
		if (normalizedKey === "__proto__") Object.defineProperty(container, normalizedKey, {
			value,
			enumerable: true,
			configurable: true,
			writable: true
		});
		else container[normalizedKey] = value;
		return "";
	},
	has: (container, key) => {
		if (key !== null && typeof key === "object") return false;
		return Object.prototype.hasOwnProperty.call(container, String(key));
	},
	keys: (container) => Object.keys(container),
	get: (container, key) => {
		const normalizedKey = String(key);
		if (!Object.prototype.hasOwnProperty.call(container, normalizedKey)) return null;
		return container[normalizedKey];
	}
});
/**
* The YAML 1.1 `!!set` tag, represented as a JavaScript `Set`.
*
* @category Tags
*/
var setTag = defineMappingTag("tag:yaml.org,2002:set", {
	create: () => /* @__PURE__ */ new Set(),
	identify: (data) => data instanceof Set,
	represent: (data) => {
		const map = /* @__PURE__ */ new Map();
		for (const key of data) map.set(key, null);
		return map;
	},
	addPair: (container, key, value) => {
		if (value !== null) return "cannot resolve a set item";
		container.add(key);
		return "";
	},
	has: (container, key) => container.has(key),
	keys: (container) => container.keys(),
	get: () => null
});
function createTagDefinitionMap() {
	return {
		scalar: Object.create(null),
		sequence: Object.create(null),
		mapping: Object.create(null)
	};
}
function createTagDefinitionListMap() {
	return {
		scalar: [],
		sequence: [],
		mapping: []
	};
}
function compileTags(tags) {
	const result = [];
	for (const tag of tags) {
		let index = result.length;
		for (let previousIndex = 0; previousIndex < result.length; previousIndex++) {
			const previous = result[previousIndex];
			if (previous.nodeKind === tag.nodeKind && previous.tagName === tag.tagName && previous.matchByTagPrefix === tag.matchByTagPrefix) {
				index = previousIndex;
				break;
			}
		}
		result[index] = tag;
	}
	return result;
}
/**
* Controls tag resolution when loading and type selection when dumping.
*
* @category Schemas
*/
var Schema = class Schema {
	tags;
	/** @internal */
	implicitScalarTags;
	/**
	* Dispatch implicit scalar resolvers by `source.charAt(0)`. Each bucket holds
	* the resolvers that may match that key, in schema order; a key absent from
	* the map uses
	* {@link Schema.implicitScalarAnyFirstChar}
	* (resolvers that declared no first-char constraint, so they apply to any
	* first character).
	*/
	implicitScalarByFirstChar;
	implicitScalarAnyFirstChar;
	/**
	* The default scalar tag (`!!str`), resolved once so the composer's fallback
	* for unresolved plain scalars avoids a keyed lookup per scalar.
	*
	* @internal
	*/
	defaultScalarTag;
	/**
	* The default container tags (`!!seq` / `!!map`), used by the dumper: when a
	* value is identified by its default tag, the tag is implicit and not
	* printed. Undefined if the schema does not define them (then such values
	* can't be dumped).
	*
	* @internal
	*/
	defaultSequenceTag;
	/** @internal */
	defaultMappingTag;
	exact;
	prefix;
	constructor(tags) {
		const compiledTags = compileTags(tags);
		const implicitScalarTags = [];
		const exact = createTagDefinitionMap();
		const prefix = createTagDefinitionListMap();
		for (const tag of compiledTags) {
			if (tag.nodeKind === "scalar" && tag.implicit) {
				if (tag.matchByTagPrefix) throw new Error("Implicit scalar tags cannot match by tag prefix");
				implicitScalarTags.push(tag);
			}
			switch (tag.nodeKind) {
				case "scalar":
					if (tag.matchByTagPrefix) prefix.scalar.push(tag);
					else exact.scalar[tag.tagName] = tag;
					break;
				case "sequence":
					if (tag.matchByTagPrefix) prefix.sequence.push(tag);
					else exact.sequence[tag.tagName] = tag;
					break;
				case "mapping": if (tag.matchByTagPrefix) prefix.mapping.push(tag);
				else exact.mapping[tag.tagName] = tag;
			}
		}
		const implicitScalarAnyFirstChar = implicitScalarTags.filter((tag) => tag.implicitFirstChars === null);
		const keys = /* @__PURE__ */ new Set();
		for (const tag of implicitScalarTags) if (tag.implicitFirstChars !== null) for (const key of tag.implicitFirstChars) keys.add(key);
		const implicitScalarByFirstChar = /* @__PURE__ */ new Map();
		for (const key of keys) implicitScalarByFirstChar.set(key, implicitScalarTags.filter((tag) => tag.implicitFirstChars === null || tag.implicitFirstChars.indexOf(key) !== -1));
		const defaultScalarTag = exact.scalar["tag:yaml.org,2002:str"];
		if (!defaultScalarTag) throw new Error("schema does not define the default scalar tag (tag:yaml.org,2002:str)");
		this.tags = compiledTags;
		this.implicitScalarTags = implicitScalarTags;
		this.implicitScalarByFirstChar = implicitScalarByFirstChar;
		this.implicitScalarAnyFirstChar = implicitScalarAnyFirstChar;
		this.defaultScalarTag = defaultScalarTag;
		this.defaultSequenceTag = exact.sequence["tag:yaml.org,2002:seq"];
		this.defaultMappingTag = exact.mapping["tag:yaml.org,2002:map"];
		this.exact = exact;
		this.prefix = prefix;
	}
	/** @internal */
	lookupScalarTag(tagName) {
		const exactTag = this.exact.scalar[tagName];
		if (exactTag) return exactTag;
		for (const tag of this.prefix.scalar) if (tagName.startsWith(tag.tagName)) return tag;
	}
	/** @internal */
	lookupSequenceTag(tagName) {
		const exactTag = this.exact.sequence[tagName];
		if (exactTag) return exactTag;
		for (const tag of this.prefix.sequence) if (tagName.startsWith(tag.tagName)) return tag;
	}
	/** @internal */
	lookupMappingTag(tagName) {
		const exactTag = this.exact.mapping[tagName];
		if (exactTag) return exactTag;
		for (const tag of this.prefix.mapping) if (tagName.startsWith(tag.tagName)) return tag;
	}
	/** @internal */
	resolveImplicitScalarTag(source) {
		const candidates = this.implicitScalarByFirstChar.get(source.charAt(0)) ?? this.implicitScalarAnyFirstChar;
		for (const tag of candidates) {
			const value = tag.resolve(source, false, tag.tagName);
			if (value !== NOT_RESOLVED) return {
				value,
				tag
			};
		}
		const tag = this.defaultScalarTag;
		return {
			value: tag.resolve(source, false, tag.tagName),
			tag
		};
	}
	/** @internal */
	checkImplicitScalarTag(source) {
		const candidates = this.implicitScalarByFirstChar.get(source.charAt(0)) ?? this.implicitScalarAnyFirstChar;
		for (const tag of candidates) if (tag.checkPattern(source)) return tag;
		return this.defaultScalarTag;
	}
	/**
	* Creates a new schema with the specified tags added. If a tag already
	* exists, it is replaced by the specified tag.
	*
	* @example
	*
	* ```javascript
	* import { CORE_SCHEMA, mergeTag, realMapTag } from 'js-yaml'
	*
	* const schema = CORE_SCHEMA.withTags(mergeTag, realMapTag)
	* ```
	*/
	withTags(...tags) {
		let flatTags = [];
		for (const tag of tags) flatTags = flatTags.concat(tag);
		return new Schema([...this.tags, ...flatTags]);
	}
};
/**
* The YAML 1.2 Failsafe Schema: strings, sequences, and mappings.
*
* @category Schemas
*/
var FAILSAFE_SCHEMA = new Schema([
	strTag,
	seqTag,
	mapTag
]);
/**
* The YAML 1.2 JSON Schema. It uses JSON scalar forms while retaining YAML
* collection syntax.
*
* @category Schemas
*/
var JSON_SCHEMA = new Schema([
	...FAILSAFE_SCHEMA.tags,
	nullJsonTag,
	boolJsonTag,
	intJsonTag,
	floatJsonTag
]);
/**
* The default schema for the loaders. Note, {@link CORE_SCHEMA} comes
* without the `!!merge` tag. You can easily enable it if needed.
*
* @example
* Enable {@link mergeTag}:
*
* ```javascript
* import { load, CORE_SCHEMA, mergeTag } from 'js-yaml'
*
* try {
*   load(data, { schema: CORE_SCHEMA.withTags(mergeTag) })
* } catch (e) {
*   console.error(e)
* }
* ```
*
* @category Schemas
*/
var CORE_SCHEMA = new Schema([
	...FAILSAFE_SCHEMA.tags,
	nullCoreTag,
	boolCoreTag,
	intCoreTag,
	floatCoreTag
]);
/**
* YAML 1.1-compatible schema.
*
* @category Schemas
*/
var YAML11_SCHEMA = new Schema([
	...FAILSAFE_SCHEMA.tags,
	nullYaml11Tag,
	boolYaml11Tag,
	intYaml11Tag,
	floatYaml11Tag,
	timestampTag,
	mergeTag,
	binaryTag,
	omapTag,
	pairsTag,
	setTag
]);
/**
* The dumper schema for maximum compatibility. It combines all supported type
* variants from YAML 1.1 and YAML 1.2 so strings matching any of them are
* quoted. This makes the generated YAML more compatible with other parsers.
*
* The schema is based on YAML 1.1, but extends `!!int` and `!!float` patterns
* with Core Schema forms, since Core Schema supports some forms that YAML 1.1
* does not.
*
* @category Schemas
*/
var DUMP_SCHEMA = YAML11_SCHEMA.withTags({
	...intYaml11Tag,
	checkPattern: (source) => intYaml11Tag.checkPattern(source) || intCoreTag.checkPattern(source)
}, {
	...floatYaml11Tag,
	checkPattern: (source) => floatYaml11Tag.checkPattern(source) || floatCoreTag.checkPattern(source)
});
/**
* Recommended when non-string keys are actually needed. It uses native
* JavaScript `Map` objects, so keys keep their constructed types instead of
* being converted to strings.
*
* It is not the default to avoid widespread breaking changes in existing
* projects. `Map` has a different access API and does not pass deep equality
* checks against `{}`-based fixtures. Alongside the other changes in v5,
* making it the default was considered too disruptive.
*
* If these differences are acceptable for your project, we recommend using
* {@link realMapTag} to guarantee the absence of problems and side effects.
*
* @example
* Enable {@link realMapTag}:
*
* ```javascript
* import { load, CORE_SCHEMA, realMapTag } from 'js-yaml'
*
* try {
*   load(data, { schema: CORE_SCHEMA.withTags(realMapTag) })
* } catch (e) {
*   console.error(e)
* }
* ```
*
* @category Tags
*/
var realMapTag = defineMappingTag("tag:yaml.org,2002:map", {
	create: () => /* @__PURE__ */ new Map(),
	addPair: (container, key, value) => {
		container.set(key, value);
		return "";
	},
	has: (container, key) => container.has(key),
	keys: (container) => container.keys(),
	get: (container, key) => container.get(key),
	identify: (data) => data instanceof Map || isPlainObject$2(data),
	represent: (data) => {
		if (data instanceof Map) return data;
		const map = /* @__PURE__ */ new Map();
		const obj = data;
		for (const key of Object.keys(obj)) map.set(key, obj[key]);
		return map;
	}
});
var MAX_SEQ_KEY_ITEMS = 20;
var MAX_SEQ_KEY_LENGTH = 256;
function normalizeKey(key) {
	if (Array.isArray(key)) {
		let result = "";
		for (let index = 0; index < key.length; index++) {
			if (index === MAX_SEQ_KEY_ITEMS || result.length === MAX_SEQ_KEY_LENGTH) return result + "...";
			let item = key[index];
			if (Array.isArray(item)) return null;
			if (index > 0) result += ",";
			const remaining = MAX_SEQ_KEY_LENGTH - result.length;
			if (item === null || item === void 0) item = "";
			else if (typeof item === "object") {
				const cls = Object.prototype.toString.call(item);
				if (cls === "[object Object]") item = "[object Object]";
				else if (cls === "[object Uint8Array]") item = "[Binary]";
			}
			const part = String(item);
			if (part.length > remaining) return result + part.slice(0, remaining) + "...";
			result += part;
		}
		return result;
	}
	if (typeof key === "object" && key !== null) {
		const cls = Object.prototype.toString.call(key);
		if (cls === "[object Object]") return "[object Object]";
		if (cls === "[object Uint8Array]") return null;
	}
	return String(key);
}
/**
* This implementation preserves v4-style key coercion, but truncates sequence
* keys after 20 elements or 256 characters, appending `...` when truncated.
* Binary keys are rejected; binary elements of sequence keys become `[Binary]`.
* Its use is strongly discouraged. If complex or non-string keys are needed,
* use {@link realMapTag} instead.
*
* @category Tags
*/
var legacyMapTag = defineMappingTag("tag:yaml.org,2002:map", {
	create: () => ({}),
	identify: isPlainObject$2,
	represent: (o) => {
		const map = /* @__PURE__ */ new Map();
		for (const key of Object.keys(o)) map.set(key, o[key]);
		return map;
	},
	addPair: (container, key, value) => {
		const normalizedKey = normalizeKey(key);
		if (normalizedKey === null) return Array.isArray(key) ? "nested arrays are not supported inside keys" : "binary keys are not supported";
		if (normalizedKey === "__proto__") Object.defineProperty(container, normalizedKey, {
			value,
			enumerable: true,
			configurable: true,
			writable: true
		});
		else container[normalizedKey] = value;
		return "";
	},
	has: (container, key) => {
		const normalizedKey = normalizeKey(key);
		return normalizedKey !== null && Object.prototype.hasOwnProperty.call(container, normalizedKey);
	},
	keys: (container) => Object.keys(container),
	get: (container, key) => {
		const normalizedKey = String(key);
		if (!Object.prototype.hasOwnProperty.call(container, normalizedKey)) return null;
		return container[normalizedKey];
	}
});
var DEFAULT_SNIPPET_OPTIONS = {
	maxLength: 79,
	indent: 1,
	linesBefore: 3,
	linesAfter: 2
};
function getLine(buffer, lineStart, lineEnd, position, maxLineLength) {
	let head = "";
	let tail = "";
	const maxHalfLength = Math.floor(maxLineLength / 2) - 1;
	if (position - lineStart > maxHalfLength) {
		head = " ... ";
		lineStart = position - maxHalfLength + head.length;
	}
	if (lineEnd - position > maxHalfLength) {
		tail = " ...";
		lineEnd = position + maxHalfLength - tail.length;
	}
	return {
		str: head + buffer.slice(lineStart, lineEnd).replace(/\t/g, "\u2192") + tail,
		pos: position - lineStart + head.length
	};
}
function padStart(string, max) {
	return " ".repeat(Math.max(max - string.length, 0)) + string;
}
function makeSnippet(mark, options) {
	if (!mark.buffer) return null;
	const opts = {
		...DEFAULT_SNIPPET_OPTIONS,
		...options
	};
	const re = /\r?\n|\r|\0/g;
	const lineStarts = [0];
	const lineEnds = [];
	let match;
	let foundLineNo = -1;
	while (match = re.exec(mark.buffer)) {
		lineEnds.push(match.index);
		lineStarts.push(match.index + match[0].length);
		if (mark.position <= match.index && foundLineNo < 0) foundLineNo = lineStarts.length - 2;
	}
	if (foundLineNo < 0) foundLineNo = lineStarts.length - 1;
	let result = "";
	const lineNoLength = Math.min(mark.line + opts.linesAfter, lineEnds.length).toString().length;
	const maxLineLength = opts.maxLength - (opts.indent + lineNoLength + 3);
	for (let i = 1; i <= opts.linesBefore; i++) {
		if (foundLineNo - i < 0) break;
		const line = getLine(mark.buffer, lineStarts[foundLineNo - i], lineEnds[foundLineNo - i], mark.position - (lineStarts[foundLineNo] - lineStarts[foundLineNo - i]), maxLineLength);
		result = `${" ".repeat(opts.indent)}${padStart((mark.line - i + 1).toString(), lineNoLength)} | ${line.str}\n${result}`;
	}
	const line = getLine(mark.buffer, lineStarts[foundLineNo], lineEnds[foundLineNo], mark.position, maxLineLength);
	result += `${" ".repeat(opts.indent)}${padStart((mark.line + 1).toString(), lineNoLength)} | ${line.str}\n`;
	result += `${"-".repeat(opts.indent + lineNoLength + 3 + line.pos)}^\n`;
	for (let i = 1; i <= opts.linesAfter; i++) {
		if (foundLineNo + i >= lineEnds.length) break;
		const line = getLine(mark.buffer, lineStarts[foundLineNo + i], lineEnds[foundLineNo + i], mark.position - (lineStarts[foundLineNo] - lineStarts[foundLineNo + i]), maxLineLength);
		result += `${" ".repeat(opts.indent)}${padStart((mark.line + i + 1).toString(), lineNoLength)} | ${line.str}\n`;
	}
	return result.replace(/\n$/, "");
}
function formatError(exception, compact) {
	let where = "";
	if (!exception.mark) return exception.reason;
	if (exception.mark.name) where += `in "${exception.mark.name}" `;
	where += `(${exception.mark.line + 1}:${exception.mark.column + 1})`;
	if (!compact && exception.mark.snippet) where += `\n\n${exception.mark.snippet}`;
	return `${exception.reason} ${where}`;
}
/**
* A YAML error. Unlike an ordinary `Error`, it adds a source snippet showing
* the location of the problem to the error message, when available.
*
* @category Main
*/
var YAMLException = class YAMLException extends Error {
	reason;
	mark;
	/**
	* Optional `mark` contains source snippet data. Usually, use
	* {@link YAMLException.throwAt} instead of passing it directly.
	*/
	constructor(reason, mark) {
		super();
		this.name = "YAMLException";
		this.reason = reason;
		this.mark = mark;
		this.message = formatError(this, false);
		if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
	}
	/**
	* Returns the formatted error, omitting the source snippet in compact mode.
	*/
	toString(compact) {
		return `${this.name}: ${formatError(this, compact)}`;
	}
	/**
	* Builds a YAMLException with a source snippet and throws it. `source` is
	* the raw input text; `position` is an offset into it.
	*/
	static throwAt(source, position, message, filename = "") {
		let line = 0;
		let lineStart = 0;
		for (let index = 0; index < position; index++) {
			const ch = source.charCodeAt(index);
			if (ch === 10) {
				line++;
				lineStart = index + 1;
			} else if (ch === 13) {
				line++;
				if (source.charCodeAt(index + 1) === 10) index++;
				lineStart = index + 1;
			}
		}
		const mark = {
			name: filename,
			buffer: source,
			position,
			line,
			column: position - lineStart
		};
		mark.snippet = makeSnippet(mark);
		throw new YAMLException(message, mark);
	}
};
/** @category Events */
var EVENT_ID = {
	DOCUMENT: 1,
	SEQUENCE: 2,
	MAPPING: 3,
	SCALAR: 4,
	ALIAS: 5,
	POP: 6
};
/** @category Nodes */
var SCALAR_STYLE = {
	PLAIN: 1,
	SINGLE_QUOTED: 2,
	DOUBLE_QUOTED: 3,
	LITERAL_BLOCK: 4,
	FOLDED_BLOCK: 5
};
/** @category Nodes */
var COLLECTION_STYLE = {
	BLOCK: 1,
	FLOW: 2
};
/** @category Nodes */
var CHOMPING_MODE = {
	CLIP: 1,
	STRIP: 2,
	KEEP: 3
};
var NO_RANGE$3 = -1;
function simpleEscapeSequence(c) {
	switch (c) {
		case 48: return "\0";
		case 97: return "\x07";
		case 98: return "\b";
		case 116: return "	";
		case 9: return "	";
		case 110: return "\n";
		case 118: return "\v";
		case 102: return "\f";
		case 114: return "\r";
		case 101: return "\x1B";
		case 32: return " ";
		case 34: return "\"";
		case 47: return "/";
		case 92: return "\\";
		case 78: return "\u0085";
		case 95: return "\u00A0";
		case 76: return "\u2028";
		case 80: return "\u2029";
		default: return "";
	}
}
var simpleEscapeCheck = new Array(256);
var simpleEscapeMap = new Array(256);
for (let i = 0; i < 256; i++) {
	simpleEscapeCheck[i] = simpleEscapeSequence(i) ? 1 : 0;
	simpleEscapeMap[i] = simpleEscapeSequence(i);
}
function charFromCodepoint(c) {
	if (c <= 65535) return String.fromCharCode(c);
	return String.fromCharCode((c - 65536 >> 10) + 55296, (c - 65536 & 1023) + 56320);
}
function fromHexCode$1(c) {
	if (c >= 48 && c <= 57) return c - 48;
	return (c | 32) - 87;
}
function escapedHexLen$1(c) {
	if (c === 120) return 2;
	if (c === 117) return 4;
	return 8;
}
function skipFoldedBreaks(input, position, end) {
	let breaks = 0;
	while (position < end) {
		const ch = input.charCodeAt(position);
		if (ch === 10) {
			breaks++;
			position++;
		} else if (ch === 13) {
			breaks++;
			position++;
			if (input.charCodeAt(position) === 10) position++;
		} else if (ch === 32 || ch === 9) position++;
		else break;
	}
	return {
		position,
		breaks
	};
}
function foldedBreaks(count) {
	if (count === 1) return " ";
	return "\n".repeat(count - 1);
}
function getPlainValue(input, start, end) {
	let result = "";
	let position = start;
	let captureStart = start;
	let captureEnd = start;
	while (position < end) {
		const ch = input.charCodeAt(position);
		if (ch === 10 || ch === 13) {
			result += input.slice(captureStart, captureEnd);
			const fold = skipFoldedBreaks(input, position, end);
			result += foldedBreaks(fold.breaks);
			position = captureStart = captureEnd = fold.position;
		} else {
			position++;
			if (ch !== 32 && ch !== 9) captureEnd = position;
		}
	}
	return result + input.slice(captureStart, captureEnd);
}
function getSingleQuotedValue(input, start, end) {
	let result = "";
	let position = start;
	let captureStart = start;
	let captureEnd = start;
	while (position < end) {
		const ch = input.charCodeAt(position);
		if (ch === 39) {
			result += input.slice(captureStart, position) + "'";
			position += 2;
			captureStart = captureEnd = position;
		} else if (ch === 10 || ch === 13) {
			result += input.slice(captureStart, captureEnd);
			const fold = skipFoldedBreaks(input, position, end);
			result += foldedBreaks(fold.breaks);
			position = captureStart = captureEnd = fold.position;
		} else {
			position++;
			if (ch !== 32 && ch !== 9) captureEnd = position;
		}
	}
	return result + input.slice(captureStart, end);
}
function getDoubleQuotedValue(input, start, end) {
	let result = "";
	let position = start;
	let captureStart = start;
	let captureEnd = start;
	while (position < end) {
		const ch = input.charCodeAt(position);
		if (ch === 92) {
			result += input.slice(captureStart, position);
			position++;
			const escaped = input.charCodeAt(position);
			if (escaped === 10 || escaped === 13) position = skipFoldedBreaks(input, position, end).position;
			else if (escaped < 256 && simpleEscapeCheck[escaped]) {
				result += simpleEscapeMap[escaped];
				position++;
			} else {
				let hexLength = escapedHexLen$1(escaped);
				let hexResult = 0;
				for (; hexLength > 0; hexLength--) {
					position++;
					const digit = fromHexCode$1(input.charCodeAt(position));
					hexResult = (hexResult << 4) + digit;
				}
				result += charFromCodepoint(hexResult);
				position++;
			}
			captureStart = captureEnd = position;
		} else if (ch === 10 || ch === 13) {
			result += input.slice(captureStart, captureEnd);
			const fold = skipFoldedBreaks(input, position, end);
			result += foldedBreaks(fold.breaks);
			position = captureStart = captureEnd = fold.position;
		} else {
			position++;
			if (ch !== 32 && ch !== 9) captureEnd = position;
		}
	}
	return result + input.slice(captureStart, end);
}
function getBlockValue(input, start, end, indent, chomping, folded) {
	const textIndent = indent < 0 ? 0 : indent;
	const region = input.slice(start, end).replace(/\r\n?/g, "\n");
	const lines = region === "" ? [] : (region.endsWith("\n") ? region.slice(0, -1) : region).split("\n");
	let result = "";
	let didReadContent = false;
	let emptyLines = 0;
	let atMoreIndented = false;
	for (const line of lines) {
		let column = 0;
		while (column < textIndent && line.charCodeAt(column) === 32) column++;
		if (indent < 0 || column >= line.length) {
			emptyLines++;
			continue;
		}
		const content = line.slice(textIndent);
		const first = content.charCodeAt(0);
		if (folded) {
			if (first === 32 || first === 9) {
				atMoreIndented = true;
				result += "\n".repeat(didReadContent ? 1 + emptyLines : emptyLines);
			} else if (atMoreIndented) {
				atMoreIndented = false;
				result += "\n".repeat(emptyLines + 1);
			} else if (emptyLines === 0) {
				if (didReadContent) result += " ";
			} else result += "\n".repeat(emptyLines);
		} else result += "\n".repeat(didReadContent ? 1 + emptyLines : emptyLines);
		result += content;
		didReadContent = true;
		emptyLines = 0;
	}
	if (chomping === CHOMPING_MODE.KEEP) result += "\n".repeat(didReadContent ? 1 + emptyLines : emptyLines);
	else if (chomping !== CHOMPING_MODE.STRIP) {
		if (didReadContent) result += "\n";
	}
	return result;
}
/**
* Decodes the scalar referenced by event offsets in `input`.
*
* @category Events
*/
function getScalarValue(input, scalar) {
	if (scalar.valueStart === NO_RANGE$3) return "";
	const { valueStart, valueEnd } = scalar;
	if (scalar.fast) return input.slice(valueStart, valueEnd);
	switch (scalar.style) {
		case SCALAR_STYLE.SINGLE_QUOTED: return getSingleQuotedValue(input, valueStart, valueEnd);
		case SCALAR_STYLE.DOUBLE_QUOTED: return getDoubleQuotedValue(input, valueStart, valueEnd);
		case SCALAR_STYLE.LITERAL_BLOCK: return getBlockValue(input, valueStart, valueEnd, scalar.indent, scalar.chomping, false);
		case SCALAR_STYLE.FOLDED_BLOCK: return getBlockValue(input, valueStart, valueEnd, scalar.indent, scalar.chomping, true);
		default: return getPlainValue(input, valueStart, valueEnd);
	}
}
var DEFAULT_TAG_HANDLERS = Object.assign(Object.create(null), {
	"!": "!",
	"!!": "tag:yaml.org,2002:"
});
var TAG_SUFFIX_CHARS = "-#;/?:@&=+$_.~*'()";
var TAG_URI_CHARS = TAG_SUFFIX_CHARS + "!,[]";
function tagPercentDecode(source) {
	let result = "";
	let index = 0;
	while (index < source.length) {
		if (source.charCodeAt(index) !== 37) {
			result += source[index++];
			continue;
		}
		let ch = parseInt(source.slice(index + 1, index + 3), 16);
		index += 3;
		if (ch >= 192) {
			let remaining = ch < 224 ? 1 : ch < 240 ? 2 : 3;
			ch &= (1 << 6 - remaining) - 1;
			while (remaining-- > 0) {
				ch = ch << 6 | parseInt(source.slice(index + 1, index + 3), 16) & 63;
				index += 3;
			}
		}
		if (ch < 65536) result += String.fromCharCode(ch);
		else {
			ch -= 65536;
			result += String.fromCharCode(55296 | ch >> 10, 56320 | ch & 1023);
		}
	}
	return result;
}
function tagNameFull(rawTag, tagHandlers) {
	if (rawTag.startsWith("!<") && rawTag.endsWith(">")) return tagPercentDecode(rawTag.slice(2, -1));
	const handleEnd = rawTag.indexOf("!", 1);
	const handle = handleEnd === -1 ? "!" : rawTag.slice(0, handleEnd + 1);
	return tagPercentDecode(tagHandlers?.[handle] ?? DEFAULT_TAG_HANDLERS[handle] ?? handle) + tagPercentDecode(rawTag.slice(handle.length));
}
var NO_RANGE$2 = -1;
var MERGE_TAG_NAME = "tag:yaml.org,2002:merge";
var DEFAULT_CONSTRUCTOR_OPTIONS = {
	filename: "",
	schema: CORE_SCHEMA,
	json: false,
	maxTotalMergeKeys: 1e4,
	maxAliases: -1
};
function eventPosition$1(event) {
	if ("tagStart" in event && event.tagStart !== NO_RANGE$2) return event.tagStart;
	if ("anchorStart" in event && event.anchorStart !== NO_RANGE$2) return event.anchorStart;
	if ("valueStart" in event && event.valueStart !== NO_RANGE$2) return event.valueStart;
	if ("start" in event) return event.start;
	return 0;
}
function throwError$1(state, message) {
	YAMLException.throwAt(state.source, state.position, message, state.filename);
}
function finalizeCollection(state, position, tag, carrier) {
	try {
		return tag.finalize(carrier);
	} catch (error) {
		if (error instanceof YAMLException) throw error;
		YAMLException.throwAt(state.source, position, error instanceof Error ? error.message : String(error), state.filename);
	}
}
function constructScalar(state, event) {
	const source = getScalarValue(state.source, event);
	const rawTag = event.tagStart === NO_RANGE$2 ? "" : state.source.slice(event.tagStart, event.tagEnd);
	const strTag = state.schema.defaultScalarTag;
	if (rawTag !== "") {
		if (rawTag === "!") return {
			value: source,
			tag: strTag
		};
		const tagName = tagNameFull(rawTag, state.tagHandlers);
		const scalarTag = state.schema.lookupScalarTag(tagName);
		if (scalarTag) {
			const result = scalarTag.resolve(source, true, tagName);
			if (result === NOT_RESOLVED) throwError$1(state, `cannot resolve a node with !<${tagName}> explicit tag`);
			return {
				value: result,
				tag: scalarTag
			};
		}
		const collectionTagDef = state.schema.lookupMappingTag(tagName) ?? state.schema.lookupSequenceTag(tagName);
		if (collectionTagDef) {
			if (source !== "") throwError$1(state, `cannot resolve a node with !<${tagName}> explicit tag`);
			const carrier = collectionTagDef.create(tagName);
			return {
				value: collectionTagDef.carrierIsResult ? carrier : finalizeCollection(state, state.position, collectionTagDef, carrier),
				tag: collectionTagDef
			};
		}
		throwError$1(state, `unknown scalar tag !<${tagName}>`);
	}
	if (event.style === SCALAR_STYLE.PLAIN) return state.schema.resolveImplicitScalarTag(source);
	return {
		value: strTag.resolve(source, false, strTag.tagName),
		tag: strTag
	};
}
function collectionTagName(state, event, defaultTagName) {
	const rawTag = event.tagStart === NO_RANGE$2 ? "" : state.source.slice(event.tagStart, event.tagEnd);
	return rawTag === "" || rawTag === "!" ? defaultTagName : tagNameFull(rawTag, state.tagHandlers);
}
function isMappingTag(tag) {
	return tag.nodeKind === "mapping";
}
function chargeMergeWork(state) {
	state.totalMergeKeys++;
	if (state.maxTotalMergeKeys !== -1 && state.totalMergeKeys > state.maxTotalMergeKeys) throwError$1(state, `merge keys exceeded maxTotalMergeKeys (${state.maxTotalMergeKeys})`);
}
function mergeKeys(state, frame, source, sourceTag) {
	chargeMergeWork(state);
	for (const sourceKey of sourceTag.keys(source)) {
		chargeMergeWork(state);
		if (frame.tag.has(frame.value, sourceKey)) continue;
		const err = frame.tag.addPair(frame.value, sourceKey, sourceTag.get(source, sourceKey));
		if (err) throwError$1(state, err);
		frame.overridable ??= /* @__PURE__ */ new Set();
		frame.overridable.add(sourceKey);
	}
}
function mergeSource(state, frame, source, sourceTag) {
	state.position = frame.keyPosition;
	if (isMappingTag(sourceTag)) mergeKeys(state, frame, source, sourceTag);
	else if (sourceTag.nodeKind === "sequence" && Array.isArray(source)) {
		if (source.length > 100) throwError$1(state, "abnormal merge sequence size");
		for (const element of source) {
			const elementTag = state.nodeTags.get(element);
			if (!elementTag) throwError$1(state, "cannot merge mappings; the provided source object is unacceptable");
			mergeKeys(state, frame, element, elementTag);
		}
	} else throwError$1(state, "cannot merge mappings; the provided source object is unacceptable");
}
function addMappingValue(state, frame, key, value, tag) {
	state.position = frame.keyPosition;
	if (frame.keyIsMerge) {
		mergeSource(state, frame, value, tag);
		return;
	}
	if (!state.json && frame.tag.has(frame.value, key) && !frame.overridable?.has(key)) throwError$1(state, "duplicated mapping key");
	const err = frame.tag.addPair(frame.value, key, value);
	if (err) throwError$1(state, err);
	frame.overridable?.delete(key);
}
function addValue(state, value, tag) {
	const frame = state.frames[state.frames.length - 1];
	if (frame.kind === "document") {
		frame.value = value;
		frame.hasValue = true;
	} else if (frame.kind === "sequence") {
		if (isMappingTag(tag)) state.nodeTags.set(value, tag);
		const err = frame.tag.addItem(frame.value, value, frame.index++);
		if (err) throwError$1(state, err);
	} else if (frame.hasKey) {
		const key = frame.key;
		frame.key = void 0;
		frame.hasKey = false;
		addMappingValue(state, frame, key, value, tag);
	} else {
		frame.key = value;
		frame.keyPosition = state.position;
		frame.hasKey = true;
		frame.keyIsMerge = tag.tagName === MERGE_TAG_NAME;
	}
}
function storeAnchor(state, event, value, tag, isValueFinal) {
	if (event.anchorStart !== NO_RANGE$2) {
		const anchor = {
			value,
			tag,
			isValueFinal
		};
		state.anchors.set(state.source.slice(event.anchorStart, event.anchorEnd), anchor);
		return anchor;
	}
	return null;
}
/**
* Constructs JavaScript documents directly from parser events, without an
* intermediate AST.
*
* @category Events
*/
function constructFromEvents(events, options) {
	const state = {
		...DEFAULT_CONSTRUCTOR_OPTIONS,
		...options,
		events,
		documents: [],
		eventIndex: 0,
		position: 0,
		frames: [],
		anchors: /* @__PURE__ */ new Map(),
		nodeTags: /* @__PURE__ */ new Map(),
		tagHandlers: Object.create(null),
		totalMergeKeys: 0,
		aliasCount: 0
	};
	while (state.eventIndex < state.events.length) {
		const event = state.events[state.eventIndex++];
		state.position = eventPosition$1(event);
		switch (event.type) {
			case EVENT_ID.DOCUMENT:
				state.anchors = /* @__PURE__ */ new Map();
				state.nodeTags = /* @__PURE__ */ new Map();
				state.aliasCount = 0;
				state.tagHandlers = Object.create(null);
				for (const directive of event.directives) if (directive.kind === "tag") state.tagHandlers[directive.handle] = directive.prefix;
				state.frames.push({
					kind: "document",
					position: state.position,
					value: void 0,
					hasValue: false
				});
				break;
			case EVENT_ID.SCALAR: {
				const { value, tag } = constructScalar(state, event);
				storeAnchor(state, event, value, tag, true);
				addValue(state, value, tag);
				break;
			}
			case EVENT_ID.SEQUENCE: {
				const tagName = collectionTagName(state, event, "tag:yaml.org,2002:seq");
				const tag = state.schema.lookupSequenceTag(tagName);
				if (!tag) throwError$1(state, `unknown sequence tag !<${tagName}>`);
				const value = tag.create(tagName);
				const anchor = storeAnchor(state, event, value, tag, tag.carrierIsResult);
				state.frames.push({
					kind: "sequence",
					position: state.position,
					value,
					tag,
					anchor,
					index: 0
				});
				break;
			}
			case EVENT_ID.MAPPING: {
				const tagName = collectionTagName(state, event, "tag:yaml.org,2002:map");
				const tag = state.schema.lookupMappingTag(tagName);
				if (!tag) throwError$1(state, `unknown mapping tag !<${tagName}>`);
				const value = tag.create(tagName);
				const anchor = storeAnchor(state, event, value, tag, tag.carrierIsResult);
				state.frames.push({
					kind: "mapping",
					position: state.position,
					value,
					tag,
					anchor,
					key: void 0,
					keyPosition: state.position,
					hasKey: false,
					keyIsMerge: false,
					overridable: null
				});
				break;
			}
			case EVENT_ID.ALIAS: {
				if (state.maxAliases !== -1 && ++state.aliasCount > state.maxAliases) throwError$1(state, `aliases exceeded maxAliases (${state.maxAliases})`);
				const name = state.source.slice(event.anchorStart, event.anchorEnd);
				const anchor = state.anchors.get(name);
				if (!anchor) throwError$1(state, `unidentified alias "${name}"`);
				if (!anchor.isValueFinal) throwError$1(state, `recursive alias "${name}" is not supported for tag ${anchor.tag.tagName} because it uses finalize()`);
				addValue(state, anchor.value, anchor.tag);
				break;
			}
			case EVENT_ID.POP: {
				const frame = state.frames.pop();
				if (frame.kind === "mapping" && frame.hasKey) {
					state.position = frame.keyPosition;
					throwError$1(state, "incomplete mapping pair in event stream");
				}
				if (frame.kind === "document") state.documents.push(frame.value);
				else {
					const value = frame.tag.carrierIsResult ? frame.value : finalizeCollection(state, frame.position, frame.tag, frame.value);
					if (frame.anchor) {
						frame.anchor.value = value;
						frame.anchor.isValueFinal = true;
					}
					addValue(state, value, frame.tag);
				}
				break;
			}
		}
	}
	return state.documents;
}
var NO_RANGE$1 = -1;
var HAS_OWN = Object.prototype.hasOwnProperty;
var CONTEXT_FLOW_IN = 1;
var CONTEXT_FLOW_OUT = 2;
var CONTEXT_BLOCK_IN = 3;
var CONTEXT_BLOCK_OUT = 4;
var PATTERN_NON_PRINTABLE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x84\x86-\x9F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/;
var PATTERN_FLOW_INDICATORS = /[,\[\]{}]/;
var PATTERN_TAG_HANDLE = /^(?:!|!!|![0-9A-Za-z-]+!)$/;
var NS_URI_CHAR = String.raw`(?:%[0-9A-Fa-f]{2}|[0-9A-Za-z\-#;/?:@&=+$,_.!~*'()\[\]])`;
var NS_TAG_CHAR = String.raw`(?:%[0-9A-Fa-f]{2}|[0-9A-Za-z\-#;/?:@&=+$.~*'()_])`;
var PATTERN_TAG_URI = new RegExp(`^(?:${NS_URI_CHAR})*$`);
var PATTERN_TAG_SUFFIX = new RegExp(`^(?:${NS_TAG_CHAR})+$`);
var PATTERN_TAG_PREFIX = new RegExp(`^(?:!(?:${NS_URI_CHAR})*|${NS_TAG_CHAR}(?:${NS_URI_CHAR})*)$`);
var DEFAULT_PARSER_OPTIONS = {
	filename: "",
	maxDepth: 100
};
function addDocumentEvent(state, explicitStart, explicitEnd) {
	state.events.push({
		type: EVENT_ID.DOCUMENT,
		explicitStart,
		explicitEnd,
		directives: state.directives
	});
}
function addSequenceEvent(state, start, anchorStart, anchorEnd, tagStart, tagEnd, style) {
	state.events.push({
		type: EVENT_ID.SEQUENCE,
		start,
		anchorStart,
		anchorEnd,
		tagStart,
		tagEnd,
		style
	});
}
function addMappingEvent(state, start, anchorStart, anchorEnd, tagStart, tagEnd, style) {
	state.events.push({
		type: EVENT_ID.MAPPING,
		start,
		anchorStart,
		anchorEnd,
		tagStart,
		tagEnd,
		style
	});
}
function insertFlowPairMappingEvent(state, snapshot) {
	state.events.splice(snapshot.eventsLength, 0, {
		type: EVENT_ID.MAPPING,
		start: snapshot.position,
		anchorStart: NO_RANGE$1,
		anchorEnd: NO_RANGE$1,
		tagStart: NO_RANGE$1,
		tagEnd: NO_RANGE$1,
		style: COLLECTION_STYLE.FLOW
	});
}
function addScalarEvent(state, valueStart, valueEnd, anchorStart, anchorEnd, tagStart, tagEnd, style, chomping = CHOMPING_MODE.CLIP, indent = -1, fast = false) {
	state.events.push({
		type: EVENT_ID.SCALAR,
		valueStart,
		valueEnd,
		anchorStart,
		anchorEnd,
		tagStart,
		tagEnd,
		style,
		chomping,
		indent,
		fast
	});
}
function addAliasEvent(state, anchorStart, anchorEnd) {
	state.events.push({
		type: EVENT_ID.ALIAS,
		anchorStart,
		anchorEnd
	});
}
function addPopEvent(state) {
	state.events.push({ type: EVENT_ID.POP });
}
function addEmptyScalarEvent(state) {
	addScalarEvent(state, NO_RANGE$1, NO_RANGE$1, NO_RANGE$1, NO_RANGE$1, NO_RANGE$1, NO_RANGE$1, SCALAR_STYLE.PLAIN);
}
function emptyProperties() {
	return {
		anchorStart: NO_RANGE$1,
		anchorEnd: NO_RANGE$1,
		tagStart: NO_RANGE$1,
		tagEnd: NO_RANGE$1
	};
}
function snapshotState(state) {
	return {
		position: state.position,
		line: state.line,
		lineStart: state.lineStart,
		lineIndent: state.lineIndent,
		firstTabInLine: state.firstTabInLine,
		eventsLength: state.events.length
	};
}
function restoreState(state, snapshot) {
	state.position = snapshot.position;
	state.line = snapshot.line;
	state.lineStart = snapshot.lineStart;
	state.lineIndent = snapshot.lineIndent;
	state.firstTabInLine = snapshot.firstTabInLine;
	state.events.length = snapshot.eventsLength;
}
function throwError(state, message) {
	YAMLException.throwAt(state.input.slice(0, state.length), state.position, message, state.filename);
}
function isEol(c) {
	return c === 10 || c === 13;
}
function isWhiteSpace(c) {
	return c === 9 || c === 32;
}
function isWsOrEol(c) {
	return isWhiteSpace(c) || isEol(c);
}
function isWsOrEolOrEnd(c) {
	return c === 0 || isWsOrEol(c);
}
function isFlowIndicator(c) {
	return c === 44 || c === 91 || c === 93 || c === 123 || c === 125;
}
function fromDecimalCode(c) {
	return c >= 48 && c <= 57 ? c - 48 : -1;
}
function fromHexCode(c) {
	if (c >= 48 && c <= 57) return c - 48;
	const lc = c | 32;
	if (lc >= 97 && lc <= 102) return lc - 97 + 10;
	return -1;
}
function escapedHexLen(c) {
	if (c === 120) return 2;
	if (c === 117) return 4;
	if (c === 85) return 8;
	return 0;
}
function isSimpleEscape(c) {
	return c === 48 || c === 97 || c === 98 || c === 116 || c === 9 || c === 110 || c === 118 || c === 102 || c === 114 || c === 101 || c === 32 || c === 34 || c === 47 || c === 92 || c === 78 || c === 95 || c === 76 || c === 80;
}
function consumeLineBreak(state) {
	if (state.input.charCodeAt(state.position) === 10) state.position++;
	else {
		state.position++;
		if (state.input.charCodeAt(state.position) === 10) state.position++;
	}
	state.line++;
	state.lineStart = state.position;
	state.lineIndent = 0;
	state.firstTabInLine = -1;
}
function skipSeparationSpace(state, allowComments) {
	let lineBreaks = 0;
	let ch = state.input.charCodeAt(state.position);
	let hasSeparation = state.position === state.lineStart || isWsOrEol(state.input.charCodeAt(state.position - 1));
	while (ch !== 0) {
		while (isWhiteSpace(ch)) {
			hasSeparation = true;
			if (ch === 9 && state.firstTabInLine === -1) state.firstTabInLine = state.position;
			ch = state.input.charCodeAt(++state.position);
		}
		if (allowComments && hasSeparation && ch === 35) do
			ch = state.input.charCodeAt(++state.position);
		while (!isEol(ch) && ch !== 0);
		if (!isEol(ch)) break;
		consumeLineBreak(state);
		lineBreaks++;
		hasSeparation = true;
		ch = state.input.charCodeAt(state.position);
		while (ch === 32) {
			state.lineIndent++;
			ch = state.input.charCodeAt(++state.position);
		}
	}
	return lineBreaks;
}
function testDocumentSeparator(state, position = state.position) {
	const ch = state.input.charCodeAt(position);
	if ((ch === 45 || ch === 46) && ch === state.input.charCodeAt(position + 1) && ch === state.input.charCodeAt(position + 2)) {
		const following = state.input.charCodeAt(position + 3);
		return following === 0 || isWsOrEol(following);
	}
	return false;
}
function skipByteOrderMark(state) {
	if (state.position === state.lineStart && state.input.charCodeAt(state.position) === 65279) {
		state.position++;
		state.lineStart = state.position;
	}
}
function testDocumentBoundary(state) {
	if (state.position !== state.lineStart) return false;
	if (testDocumentSeparator(state)) return true;
	if (state.input.charCodeAt(state.position) !== 65279) return false;
	const snapshot = snapshotState(state);
	skipByteOrderMark(state);
	skipSeparationSpace(state, true);
	const ch = state.input.charCodeAt(state.position);
	const result = state.position === state.lineStart && (ch === 37 || ch === 45 && testDocumentSeparator(state));
	restoreState(state, snapshot);
	return result;
}
function skipUntilLineEnd(state) {
	let ch = state.input.charCodeAt(state.position);
	while (ch !== 0 && !isEol(ch)) ch = state.input.charCodeAt(++state.position);
}
function checkPrintable(state, start, end) {
	const match = PATTERN_NON_PRINTABLE.exec(state.input.slice(start, end));
	if (match !== null) {
		state.position = start + match.index + match[0].length - 1;
		throwError(state, "the stream contains non-printable characters");
	}
}
function readTagProperty(state, props, inFlow) {
	if (state.input.charCodeAt(state.position) !== 33) return false;
	if (props.tagStart !== NO_RANGE$1) throwError(state, "duplication of a tag property");
	const start = state.position;
	let isVerbatim = false;
	let isNamed = false;
	let tagHandle = "!";
	let ch = state.input.charCodeAt(++state.position);
	if (ch === 60) {
		isVerbatim = true;
		ch = state.input.charCodeAt(++state.position);
	} else if (ch === 33) {
		isNamed = true;
		tagHandle = "!!";
		ch = state.input.charCodeAt(++state.position);
	}
	let suffixStart = state.position;
	let tagName;
	if (isVerbatim) {
		while (ch !== 0 && ch !== 62) ch = state.input.charCodeAt(++state.position);
		if (ch !== 62) throwError(state, "unexpected end of the stream within a verbatim tag");
		tagName = state.input.slice(suffixStart, state.position);
		state.position++;
	} else {
		while (ch !== 0 && !isWsOrEol(ch) && !(inFlow && isFlowIndicator(ch))) {
			if (ch === 33) {
				if (!isNamed) {
					tagHandle = state.input.slice(suffixStart - 1, state.position + 1);
					if (!PATTERN_TAG_HANDLE.test(tagHandle)) throwError(state, "named tag handle cannot contain such characters");
					isNamed = true;
					suffixStart = state.position + 1;
				} else throwError(state, "tag suffix cannot contain exclamation marks");
			}
			ch = state.input.charCodeAt(++state.position);
		}
		tagName = state.input.slice(suffixStart, state.position);
		if (PATTERN_FLOW_INDICATORS.test(tagName)) throwError(state, "tag suffix cannot contain flow indicator characters");
	}
	if (tagName && !(isVerbatim ? PATTERN_TAG_URI.test(tagName) : PATTERN_TAG_SUFFIX.test(tagName))) throwError(state, `tag name cannot contain such characters: ${tagName}`);
	if (!isVerbatim && tagHandle !== "!" && tagHandle !== "!!" && !HAS_OWN.call(state.tagHandlers, tagHandle)) throwError(state, `undeclared tag handle "${tagHandle}"`);
	props.tagStart = start;
	props.tagEnd = state.position;
	return true;
}
function readAnchorProperty(state, props) {
	if (state.input.charCodeAt(state.position) !== 38) return false;
	if (props.anchorStart !== NO_RANGE$1) throwError(state, "duplication of an anchor property");
	state.position++;
	const start = state.position;
	while (state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position)) && !isFlowIndicator(state.input.charCodeAt(state.position))) state.position++;
	if (state.position === start) throwError(state, "name of an anchor node must contain at least one character");
	props.anchorStart = start;
	props.anchorEnd = state.position;
	return true;
}
function readAlias(state, props) {
	if (state.input.charCodeAt(state.position) !== 42) return false;
	if (props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1) throwError(state, "alias node should not have any properties");
	state.position++;
	const start = state.position;
	while (state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position)) && !isFlowIndicator(state.input.charCodeAt(state.position))) state.position++;
	if (state.position === start) throwError(state, "name of an alias node must contain at least one character");
	addAliasEvent(state, start, state.position);
	return true;
}
function readFlowScalarBreak(state, nodeIndent) {
	skipSeparationSpace(state, false);
	if (state.lineIndent < nodeIndent) throwError(state, "deficient indentation");
}
function readSingleQuotedScalar(state, nodeIndent, props) {
	if (state.input.charCodeAt(state.position) !== 39) return false;
	state.position++;
	const start = state.position;
	let simple = true;
	while (state.input.charCodeAt(state.position) !== 0) {
		const ch = state.input.charCodeAt(state.position);
		if (ch === 39) {
			if (state.input.charCodeAt(state.position + 1) === 39) {
				simple = false;
				state.position += 2;
				continue;
			}
			const end = state.position;
			state.position++;
			addScalarEvent(state, start, end, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.SINGLE_QUOTED, CHOMPING_MODE.CLIP, -1, simple);
			return true;
		}
		if (isEol(ch)) {
			simple = false;
			readFlowScalarBreak(state, nodeIndent);
		} else if (state.position === state.lineStart && testDocumentSeparator(state)) throwError(state, "unexpected end of the document within a single quoted scalar");
		else if (ch !== 9 && ch < 32) throwError(state, "expected valid JSON character");
		else state.position++;
	}
	throwError(state, "unexpected end of the stream within a single quoted scalar");
}
function readDoubleQuotedScalar(state, nodeIndent, props) {
	if (state.input.charCodeAt(state.position) !== 34) return false;
	state.position++;
	const start = state.position;
	let simple = true;
	while (state.input.charCodeAt(state.position) !== 0) {
		const ch = state.input.charCodeAt(state.position);
		if (ch === 34) {
			const end = state.position;
			state.position++;
			addScalarEvent(state, start, end, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.DOUBLE_QUOTED, CHOMPING_MODE.CLIP, -1, simple);
			return true;
		}
		if (ch === 92) {
			simple = false;
			const escapeStart = state.position;
			const escaped = state.input.charCodeAt(++state.position);
			if (isEol(escaped)) readFlowScalarBreak(state, nodeIndent);
			else if (isSimpleEscape(escaped)) state.position++;
			else {
				let hexLength = escapedHexLen(escaped);
				let codePoint = 0;
				if (hexLength === 0) throwError(state, "unknown escape sequence");
				while (hexLength-- > 0) {
					state.position++;
					const digit = fromHexCode(state.input.charCodeAt(state.position));
					if (digit < 0) throwError(state, "expected hexadecimal character");
					codePoint = codePoint * 16 + digit;
				}
				if (codePoint > 1114111) {
					state.position = escapeStart;
					throwError(state, "expected a valid Unicode code point");
				}
				state.position++;
			}
		} else if (isEol(ch)) {
			simple = false;
			readFlowScalarBreak(state, nodeIndent);
		} else if (state.position === state.lineStart && testDocumentSeparator(state)) throwError(state, "unexpected end of the document within a double quoted scalar");
		else if (ch !== 9 && ch < 32) throwError(state, "expected valid JSON character");
		else state.position++;
	}
	throwError(state, "unexpected end of the stream within a double quoted scalar");
}
function readBlockScalar(state, parentIndent, props) {
	const ch = state.input.charCodeAt(state.position);
	let chomping = CHOMPING_MODE.CLIP;
	let indent = -1;
	let detectedIndent = false;
	if (ch !== 124 && ch !== 62) return false;
	const style = ch === 124 ? SCALAR_STYLE.LITERAL_BLOCK : SCALAR_STYLE.FOLDED_BLOCK;
	state.position++;
	while (state.input.charCodeAt(state.position) !== 0) {
		const current = state.input.charCodeAt(state.position);
		const digit = fromDecimalCode(current);
		if (current === 43 || current === 45) {
			if (chomping !== CHOMPING_MODE.CLIP) throwError(state, "repeat of a chomping mode identifier");
			chomping = current === 43 ? CHOMPING_MODE.KEEP : CHOMPING_MODE.STRIP;
			state.position++;
		} else if (digit >= 0) {
			if (digit === 0) throwError(state, "bad explicit indentation width of a block scalar; it cannot be less than one");
			if (detectedIndent) throwError(state, "repeat of an indentation width identifier");
			indent = parentIndent + digit - 1;
			detectedIndent = true;
			state.position++;
		} else break;
	}
	let hadWhitespace = false;
	while (isWhiteSpace(state.input.charCodeAt(state.position))) {
		hadWhitespace = true;
		state.position++;
	}
	if (hadWhitespace && state.input.charCodeAt(state.position) === 35) skipUntilLineEnd(state);
	if (isEol(state.input.charCodeAt(state.position))) consumeLineBreak(state);
	else if (state.input.charCodeAt(state.position) !== 0) throwError(state, "a line break is expected");
	let contentIndent = detectedIndent ? indent : -1;
	let maxLeadingIndent = 0;
	const valueStart = state.position;
	let valueEnd = state.position;
	while (state.input.charCodeAt(state.position) !== 0) {
		const linePosition = state.position;
		let column = 0;
		while (state.input.charCodeAt(linePosition + column) === 32) column++;
		const first = state.input.charCodeAt(linePosition + column);
		if (first === 0) {
			if (contentIndent >= 0) {
				if (column > contentIndent) valueEnd = linePosition + column;
			} else if (column > 0) valueEnd = linePosition + column;
			break;
		}
		if (testDocumentBoundary(state)) break;
		if (!detectedIndent && contentIndent === -1 && isEol(first)) maxLeadingIndent = Math.max(maxLeadingIndent, column);
		if (!detectedIndent && contentIndent === -1 && !isEol(first)) {
			if (first === 9 && column < parentIndent) {
				state.position = linePosition + column;
				throwError(state, "tab characters must not be used in indentation");
			}
			if (column >= parentIndent && column < maxLeadingIndent) {
				state.position = linePosition + column;
				throwError(state, "bad indentation of a mapping entry");
			}
		}
		if (contentIndent === -1 && first !== 0 && !isEol(first) && column < parentIndent) {
			state.lineIndent = column;
			state.position = linePosition + column;
			break;
		}
		if (!detectedIndent && first !== 0 && !isEol(first) && contentIndent === -1) contentIndent = column;
		const requiredIndent = contentIndent === -1 ? parentIndent + 1 : contentIndent;
		if (first !== 0 && !isEol(first) && column < requiredIndent) {
			state.lineIndent = column;
			state.position = linePosition + column;
			break;
		}
		skipUntilLineEnd(state);
		valueEnd = state.position;
		if (isEol(state.input.charCodeAt(state.position))) {
			consumeLineBreak(state);
			valueEnd = state.position;
		}
	}
	checkPrintable(state, valueStart, valueEnd);
	addScalarEvent(state, valueStart, valueEnd, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, style, chomping, contentIndent);
	return true;
}
function canStartPlainScalar(state, nodeContext) {
	const ch = state.input.charCodeAt(state.position);
	const inFlow = nodeContext === CONTEXT_FLOW_IN;
	if (ch === 0 || isWsOrEol(ch) || ch === 35 || ch === 38 || ch === 42 || ch === 33 || ch === 124 || ch === 62 || ch === 39 || ch === 34 || ch === 37 || ch === 64 || ch === 96 || isFlowIndicator(ch)) return false;
	if (ch === 63 || ch === 45) {
		const following = state.input.charCodeAt(state.position + 1);
		if (isWsOrEolOrEnd(following) || inFlow && isFlowIndicator(following)) return false;
	}
	return true;
}
function readPlainScalar(state, nodeIndent, nodeContext, props) {
	if (!canStartPlainScalar(state, nodeContext)) return false;
	const start = state.position;
	let end = state.position;
	let ch = state.input.charCodeAt(state.position);
	const inFlow = nodeContext === CONTEXT_FLOW_IN;
	let multiline = false;
	while (ch !== 0) {
		if (testDocumentBoundary(state)) break;
		if (ch === 58) {
			const following = state.input.charCodeAt(state.position + 1);
			if (isWsOrEolOrEnd(following) || inFlow && isFlowIndicator(following)) break;
		} else if (ch === 35) {
			if (isWsOrEol(state.input.charCodeAt(state.position - 1))) break;
		} else if (inFlow && isFlowIndicator(ch)) break;
		else if (isEol(ch)) {
			const savedPosition = state.position;
			const savedLine = state.line;
			const savedLineStart = state.lineStart;
			const savedLineIndent = state.lineIndent;
			skipSeparationSpace(state, false);
			if (state.lineIndent >= nodeIndent) {
				multiline = true;
				ch = state.input.charCodeAt(state.position);
				continue;
			}
			state.position = savedPosition;
			state.line = savedLine;
			state.lineStart = savedLineStart;
			state.lineIndent = savedLineIndent;
			break;
		}
		if (!isWhiteSpace(ch)) end = state.position + 1;
		ch = state.input.charCodeAt(++state.position);
	}
	if (end === start) return false;
	checkPrintable(state, start, end);
	addScalarEvent(state, start, end, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.PLAIN, CHOMPING_MODE.CLIP, -1, !multiline);
	return true;
}
function skipFlowSeparationSpace(state, nodeIndent) {
	const startLine = state.line;
	skipSeparationSpace(state, true);
	if (state.line > startLine && state.lineIndent < nodeIndent || state.firstTabInLine !== -1 && state.lineIndent < nodeIndent) throwError(state, "deficient indentation");
}
function readFlowCollection(state, nodeIndent, props) {
	const ch = state.input.charCodeAt(state.position);
	const isMapping = ch === 123;
	const start = state.position;
	let readNext = true;
	if (ch !== 91 && ch !== 123) return false;
	const terminator = isMapping ? 125 : 93;
	if (isMapping) addMappingEvent(state, start, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.FLOW);
	else addSequenceEvent(state, start, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.FLOW);
	state.position++;
	while (state.input.charCodeAt(state.position) !== 0) {
		skipFlowSeparationSpace(state, nodeIndent);
		let ch = state.input.charCodeAt(state.position);
		if (ch === terminator) {
			state.position++;
			addPopEvent(state);
			return true;
		} else if (!readNext) throwError(state, "missed comma between flow collection entries");
		else if (ch === 44) throwError(state, "expected the node content, but found ','");
		let isPair = false;
		let isExplicitPair = false;
		if (ch === 63 && isWsOrEol(state.input.charCodeAt(state.position + 1))) {
			isPair = isExplicitPair = true;
			state.position += 1;
			skipFlowSeparationSpace(state, nodeIndent);
		}
		const entryLine = state.line;
		const entryStart = snapshotState(state);
		const keyWasRead = parseNode(state, nodeIndent, CONTEXT_FLOW_IN, false, true);
		skipFlowSeparationSpace(state, nodeIndent);
		ch = state.input.charCodeAt(state.position);
		if ((isMapping || isExplicitPair || state.line === entryLine) && ch === 58) {
			isPair = true;
			state.position++;
			skipFlowSeparationSpace(state, nodeIndent);
			if (!isMapping) {
				insertFlowPairMappingEvent(state, entryStart);
				if (!keyWasRead) addEmptyScalarEvent(state);
			} else if (!keyWasRead) addEmptyScalarEvent(state);
			if (!parseNode(state, nodeIndent, CONTEXT_FLOW_IN, false, true)) addEmptyScalarEvent(state);
			skipFlowSeparationSpace(state, nodeIndent);
			if (!isMapping) addPopEvent(state);
		} else if (isMapping && isPair) {
			if (!keyWasRead) addEmptyScalarEvent(state);
			addEmptyScalarEvent(state);
		} else if (isMapping) addEmptyScalarEvent(state);
		else if (isPair) {
			insertFlowPairMappingEvent(state, entryStart);
			if (!keyWasRead) addEmptyScalarEvent(state);
			addEmptyScalarEvent(state);
			addPopEvent(state);
		}
		ch = state.input.charCodeAt(state.position);
		if (ch === 44) {
			readNext = true;
			state.position++;
		} else readNext = false;
	}
	throwError(state, "unexpected end of the stream within a flow collection");
}
function readBlockSequence(state, nodeIndent, props) {
	if (state.firstTabInLine !== -1 || state.input.charCodeAt(state.position) !== 45 || !isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1))) return false;
	addSequenceEvent(state, state.position, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.BLOCK);
	while (state.input.charCodeAt(state.position) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1))) {
		if (state.firstTabInLine !== -1) {
			state.position = state.firstTabInLine;
			throwError(state, "tab characters must not be used in indentation");
		}
		const entryLine = state.line;
		state.position++;
		const hadBreak = skipSeparationSpace(state, true) > 0;
		if (state.firstTabInLine !== -1 && state.input.charCodeAt(state.position) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1))) throwError(state, "bad indentation of a sequence entry");
		if (hadBreak && state.lineIndent <= nodeIndent) addEmptyScalarEvent(state);
		else parseNode(state, nodeIndent, CONTEXT_BLOCK_IN, false, true);
		skipSeparationSpace(state, true);
		if (state.lineIndent < nodeIndent || state.position >= state.length) break;
		if (state.lineIndent > nodeIndent) throwError(state, "bad indentation of a sequence entry");
		if (state.line === entryLine && state.input.charCodeAt(state.position) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1))) throwError(state, "bad indentation of a sequence entry");
	}
	addPopEvent(state);
	return true;
}
function readBlockMapping(state, nodeIndent, flowIndent, props) {
	let atExplicitKey = false;
	let detected = false;
	let mappingOpened = false;
	let pendingExplicitKey = false;
	if (state.firstTabInLine !== -1) return false;
	let ch = state.input.charCodeAt(state.position);
	while (ch !== 0) {
		if (!atExplicitKey && state.firstTabInLine !== -1) {
			state.position = state.firstTabInLine;
			throwError(state, "tab characters must not be used in indentation");
		}
		const following = state.input.charCodeAt(state.position + 1);
		const entryLine = state.line;
		if ((ch === 63 || ch === 58) && isWsOrEolOrEnd(following)) {
			if (!mappingOpened) {
				addMappingEvent(state, state.position, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.BLOCK);
				mappingOpened = true;
			}
			if (ch === 63) {
				if (atExplicitKey) addEmptyScalarEvent(state);
				detected = true;
				atExplicitKey = true;
			} else if (atExplicitKey) atExplicitKey = false;
			else {
				addEmptyScalarEvent(state);
				detected = true;
				atExplicitKey = false;
			}
			state.position += 1;
			pendingExplicitKey = true;
		} else {
			if (atExplicitKey) {
				addEmptyScalarEvent(state);
				atExplicitKey = false;
			}
			const beforeKey = snapshotState(state);
			if (!parseNode(state, flowIndent, CONTEXT_FLOW_OUT, false, true)) break;
			if (state.line === entryLine) {
				ch = state.input.charCodeAt(state.position);
				while (isWhiteSpace(ch)) ch = state.input.charCodeAt(++state.position);
				if (ch === 58) {
					ch = state.input.charCodeAt(++state.position);
					if (!isWsOrEolOrEnd(ch)) throwError(state, "a whitespace character is expected after the key-value separator within a block mapping");
					if (!mappingOpened) {
						state.events.splice(beforeKey.eventsLength, 0, {
							type: EVENT_ID.MAPPING,
							start: beforeKey.position,
							anchorStart: props.anchorStart,
							anchorEnd: props.anchorEnd,
							tagStart: props.tagStart,
							tagEnd: props.tagEnd,
							style: COLLECTION_STYLE.BLOCK
						});
						mappingOpened = true;
					}
					detected = true;
					atExplicitKey = false;
					pendingExplicitKey = false;
				} else if (detected) throwError(state, "expected ':' after a mapping key");
				else {
					if (props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1) {
						restoreState(state, beforeKey);
						return false;
					}
					return true;
				}
			} else if (detected) throwError(state, "can not read a block mapping entry; a multiline key may not be an implicit key");
			else {
				if (props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1) {
					restoreState(state, beforeKey);
					return false;
				}
				return true;
			}
		}
		if (parseNode(state, nodeIndent, CONTEXT_BLOCK_OUT, true, pendingExplicitKey)) pendingExplicitKey = false;
		if (!atExplicitKey) {
			if (pendingExplicitKey) {
				addEmptyScalarEvent(state);
				pendingExplicitKey = false;
			}
		}
		skipSeparationSpace(state, true);
		ch = state.input.charCodeAt(state.position);
		if ((state.line === entryLine || state.lineIndent > nodeIndent) && ch !== 0) throwError(state, "bad indentation of a mapping entry");
		else if (state.lineIndent < nodeIndent) break;
	}
	if (!detected) return false;
	if (atExplicitKey) addEmptyScalarEvent(state);
	if (mappingOpened) addPopEvent(state);
	return true;
}
function parseNode(state, parentIndent, nodeContext, allowToSeek, allowCompact, allowPropertyMapping = true) {
	if (state.depth >= state.maxDepth) throwError(state, `nesting exceeded maxDepth (${state.maxDepth})`);
	state.depth++;
	let indentStatus = 1;
	let atNewLine = false;
	let hasContent = false;
	let propertyStart = null;
	const props = emptyProperties();
	let allowBlockScalars = nodeContext === CONTEXT_BLOCK_OUT || nodeContext === CONTEXT_BLOCK_IN;
	let allowBlockCollections = allowBlockScalars;
	const allowBlockStyles = allowBlockScalars;
	if (allowToSeek && skipSeparationSpace(state, true)) {
		atNewLine = true;
		if (state.lineIndent > parentIndent) indentStatus = 1;
		else if (state.lineIndent === parentIndent) indentStatus = 0;
		else indentStatus = -1;
	}
	if (indentStatus === 1) while (true) {
		const ch = state.input.charCodeAt(state.position);
		if (ch !== 33 && ch !== 38) break;
		if (atNewLine && indentStatus !== 1) break;
		if (atNewLine && allowBlockStyles && (props.tagStart !== NO_RANGE$1 || props.anchorStart !== NO_RANGE$1)) {
			const fallbackState = snapshotState(state);
			const flowIndent = parentIndent + 1;
			if (readBlockMapping(state, state.position - state.lineStart, flowIndent, props) && state.events[fallbackState.eventsLength]?.type === EVENT_ID.MAPPING) {
				state.depth--;
				return true;
			}
			restoreState(state, fallbackState);
		}
		if (atNewLine && (ch === 33 && props.tagStart !== NO_RANGE$1 || ch === 38 && props.anchorStart !== NO_RANGE$1)) break;
		const propertyState = snapshotState(state);
		if (!readTagProperty(state, props, nodeContext === CONTEXT_FLOW_IN) && !readAnchorProperty(state, props)) break;
		if (propertyStart === null) propertyStart = propertyState;
		if (skipSeparationSpace(state, true)) {
			atNewLine = true;
			allowBlockCollections = allowBlockStyles;
			if (state.lineIndent > parentIndent) indentStatus = 1;
			else if (state.lineIndent === parentIndent) indentStatus = 0;
			else indentStatus = -1;
		} else allowBlockCollections = false;
	}
	if (allowBlockCollections) allowBlockCollections = atNewLine || allowCompact;
	if (indentStatus === 1 || nodeContext === CONTEXT_BLOCK_OUT) {
		const flowIndent = nodeContext === CONTEXT_FLOW_IN || nodeContext === CONTEXT_FLOW_OUT ? parentIndent : parentIndent + 1;
		const blockIndent = state.position - state.lineStart;
		if (indentStatus === 1) {
			if (allowBlockCollections && (readBlockSequence(state, blockIndent, props) || readBlockMapping(state, blockIndent, flowIndent, props)) || readFlowCollection(state, flowIndent, props)) hasContent = true;
			else {
				const ch = state.input.charCodeAt(state.position);
				if (propertyStart !== null && allowPropertyMapping && allowBlockStyles && !allowBlockCollections && ch !== 124 && ch !== 62) {
					const fallbackState = snapshotState(state);
					const propertyIndent = propertyStart.position - propertyStart.lineStart;
					restoreState(state, propertyStart);
					if (readBlockMapping(state, propertyIndent, flowIndent, emptyProperties()) && state.events[fallbackState.eventsLength]?.type === EVENT_ID.MAPPING) hasContent = true;
					else restoreState(state, fallbackState);
				}
				if (!hasContent && (allowBlockScalars && readBlockScalar(state, flowIndent, props) || readSingleQuotedScalar(state, flowIndent, props) || readDoubleQuotedScalar(state, flowIndent, props) || readAlias(state, props) || readPlainScalar(state, flowIndent, nodeContext, props))) hasContent = true;
			}
		} else if (indentStatus === 0) hasContent = allowBlockCollections && readBlockSequence(state, blockIndent, props);
	}
	allowBlockScalars = allowBlockScalars && !hasContent;
	if (!hasContent && (props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1 || allowBlockScalars)) {
		addScalarEvent(state, NO_RANGE$1, NO_RANGE$1, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.PLAIN);
		hasContent = true;
	}
	state.depth--;
	return hasContent || props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1;
}
function readDirective(state) {
	if (state.lineIndent > 0 || state.input.charCodeAt(state.position) !== 37) return false;
	state.position++;
	const nameStart = state.position;
	while (state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position))) state.position++;
	const name = state.input.slice(nameStart, state.position);
	const args = [];
	if (name.length === 0) throwError(state, "directive name must not be less than one character in length");
	while (state.input.charCodeAt(state.position) !== 0 && !isEol(state.input.charCodeAt(state.position))) {
		while (isWhiteSpace(state.input.charCodeAt(state.position))) state.position++;
		if (state.input.charCodeAt(state.position) === 35 || isEol(state.input.charCodeAt(state.position)) || state.input.charCodeAt(state.position) === 0) break;
		const start = state.position;
		while (state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position))) state.position++;
		args.push(state.input.slice(start, state.position));
	}
	if (isEol(state.input.charCodeAt(state.position))) consumeLineBreak(state);
	if (name === "YAML") {
		if (state.directives.some((directive) => directive.kind === "yaml")) throwError(state, "duplication of %YAML directive");
		if (args.length !== 1) throwError(state, "YAML directive accepts exactly one argument");
		const match = /^([0-9]+)\.([0-9]+)$/.exec(args[0]);
		if (match === null) throwError(state, "ill-formed argument of the YAML directive");
		if (parseInt(match[1], 10) !== 1) throwError(state, "unacceptable YAML version of the document");
		state.directives.push({
			kind: "yaml",
			version: args[0]
		});
	} else if (name === "TAG") {
		if (args.length !== 2) throwError(state, "TAG directive accepts exactly two arguments");
		const [handle, prefix] = args;
		if (!PATTERN_TAG_HANDLE.test(handle)) throwError(state, "ill-formed tag handle (first argument) of the TAG directive");
		if (HAS_OWN.call(state.tagHandlers, handle)) throwError(state, `there is a previously declared suffix for "${handle}" tag handle`);
		if (!PATTERN_TAG_PREFIX.test(prefix)) throwError(state, "ill-formed tag prefix (second argument) of the TAG directive");
		state.tagHandlers[handle] = prefix;
		state.directives.push({
			kind: "tag",
			handle,
			prefix
		});
	}
	return true;
}
function readDocument(state) {
	state.directives = [];
	state.tagHandlers = Object.create(null);
	let hasDirectives = false;
	skipSeparationSpace(state, true);
	while (readDirective(state)) {
		hasDirectives = true;
		skipSeparationSpace(state, true);
	}
	let explicitStart = false;
	let explicitEnd = false;
	let allowCompact = true;
	if (state.lineIndent === 0 && state.input.charCodeAt(state.position) === 45 && state.input.charCodeAt(state.position + 1) === 45 && state.input.charCodeAt(state.position + 2) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 3))) {
		explicitStart = true;
		const markerLine = state.line;
		state.position += 3;
		skipSeparationSpace(state, true);
		allowCompact = state.line > markerLine;
	} else if (hasDirectives) throwError(state, "directives end mark is expected");
	const documentEventIndex = state.events.length;
	if (!explicitStart && state.position === state.lineStart && state.input.charCodeAt(state.position) === 46 && testDocumentSeparator(state)) {
		const markerLine = state.line;
		state.position += 3;
		skipSeparationSpace(state, true);
		if (state.line === markerLine && state.position < state.length) throwError(state, "end of the stream or a document separator is expected");
		return;
	}
	addDocumentEvent(state, explicitStart, false);
	if (!parseNode(state, state.lineIndent - 1, CONTEXT_BLOCK_OUT, false, allowCompact, allowCompact)) addEmptyScalarEvent(state);
	skipSeparationSpace(state, true);
	if (state.position === state.lineStart && testDocumentSeparator(state)) {
		explicitEnd = state.input.charCodeAt(state.position) === 46;
		if (explicitEnd) {
			const markerLine = state.line;
			state.position += 3;
			skipSeparationSpace(state, true);
			if (state.line === markerLine && state.position < state.length) throwError(state, "end of the stream or a document separator is expected");
		}
	}
	const documentEvent = state.events[documentEventIndex];
	if (documentEvent?.type === EVENT_ID.DOCUMENT) documentEvent.explicitEnd = explicitEnd;
	addPopEvent(state);
	if (!explicitEnd && state.position < state.length && !testDocumentBoundary(state)) throwError(state, "end of the stream or a document separator is expected");
}
/**
* Parses YAML into a flat event stream referencing source text by offsets.
*
* @category Events
*/
function parseEvents(input, options) {
	const length = input.length;
	const state = {
		...DEFAULT_PARSER_OPTIONS,
		...options,
		input: `${input}\0`,
		length,
		position: 0,
		line: 0,
		lineStart: 0,
		lineIndent: 0,
		firstTabInLine: -1,
		depth: 0,
		directives: [],
		tagHandlers: Object.create(null),
		events: []
	};
	const nullpos = input.indexOf("\0");
	if (nullpos !== -1) YAMLException.throwAt(input, nullpos, "null byte is not allowed in input", state.filename);
	while (state.position < state.length) {
		skipByteOrderMark(state);
		skipSeparationSpace(state, true);
		if (state.position >= state.length) break;
		const documentStart = state.position;
		readDocument(state);
		if (state.position === documentStart)
 /* c8 ignore next */
		throwError(state, "can not read a document");
	}
	return state.events;
}
var DEFAULT_LOAD_OPTIONS = {
	...DEFAULT_PARSER_OPTIONS,
	...DEFAULT_CONSTRUCTOR_OPTIONS
};
function loadDocuments(input, options = {}) {
	const opts = {
		...DEFAULT_LOAD_OPTIONS,
		...options
	};
	const source = String(input);
	const PARSER_OPT_KEYS = Object.keys(DEFAULT_PARSER_OPTIONS);
	const CONSTRUCTOR_OPT_KEYS = Object.keys(DEFAULT_CONSTRUCTOR_OPTIONS);
	return constructFromEvents(parseEvents(source, pick(opts, PARSER_OPT_KEYS)), {
		...pick(opts, CONSTRUCTOR_OPT_KEYS),
		source
	});
}
/**
* Parses `string` as a single YAML document. Throws {@link YAMLException} on
* error. This function does not understand multi-document or empty sources; it
* throws an exception on those.
*
* > [!NOTE]
* > 1. When processing untrusted input, see the
* >    [security considerations](../docs/safety.md).
* > 2. All exceptions MUST be caught, not just {@link YAMLException}.
* > 3. The default {@link CORE_SCHEMA} comes without the `!!merge` tag. You can
* >    easily enable it if needed.
* > 4. The default {@link mapTag} is `{}`-object based, with known limitations
* >    (see description). For full compatibility use {@link realMapTag}
* >    instead (it uses native JS `Map`).
*
* @example
* Enable {@link mergeTag} and {@link realMapTag}:
*
* ```javascript
* import { load, CORE_SCHEMA, mergeTag, realMapTag } from 'js-yaml'
*
* try {
*   load(data, { schema: CORE_SCHEMA.withTags(mergeTag, realMapTag) })
* } catch (e) {
*   console.error(e)
* }
* ```
*
* @category Main
*/
function load(input, options) {
	const documents = loadDocuments(input, options);
	if (documents.length === 0) throw new YAMLException("expected a document, but the input is empty");
	if (documents.length === 1) return documents[0];
	throw new YAMLException("expected a single document in the stream, but found more");
}
function hasBit(mask, bit) {
	return (mask & 1 << bit) !== 0;
}
/**
* Default scalar styling rules in application order.
* See [Scalar styling](../../docs/scalar_styling.md) for usage details.
*
* @category AST
*/
var DEFAULT_SCALAR_STYLE_RULES = {
	applyQuoteFlowKeysOption,
	doubleQuoteForInvisibles,
	doubleQuoteWhitespaceOnly,
	applyForceQuotesOption,
	tryLongOrMultilineAsBlock,
	forbidRootBlockScalarWithIndentIndicator,
	quoteInvalidPlain,
	fallbackToDoubleQuoted
};
function _preferredQuotedStyle(layout) {
	if (layout.presenterOptions.quoteStyle === "single" && hasBit(layout.allowedStylesMask, SCALAR_STYLE.SINGLE_QUOTED)) return SCALAR_STYLE.SINGLE_QUOTED;
	return SCALAR_STYLE.DOUBLE_QUOTED;
}
function applyQuoteFlowKeysOption(layout) {
	if (!layout.presenterOptions.quoteFlowKeys) return;
	if (!layout.isKey || !layout.flowOnly || layout.style !== SCALAR_STYLE.PLAIN) return;
	layout.style = SCALAR_STYLE.DOUBLE_QUOTED;
}
function doubleQuoteForInvisibles(layout) {
	if (layout.style === SCALAR_STYLE.PLAIN && /[\t\x7F-\xA0\u2028\u2029\uFEFF\uFFFE\uFFFF]/.test(layout.node.value)) layout.style = SCALAR_STYLE.DOUBLE_QUOTED;
}
function doubleQuoteWhitespaceOnly(layout) {
	if (layout.style === SCALAR_STYLE.PLAIN && /^\s+$/.test(layout.node.value)) layout.style = SCALAR_STYLE.DOUBLE_QUOTED;
}
function applyForceQuotesOption(layout) {
	if (!layout.presenterOptions.forceQuotes) return;
	if (layout.isKey || layout.style !== SCALAR_STYLE.PLAIN) return;
	if (layout.node.tag !== layout.presenterOptions.schema.defaultScalarTag.tagName) return;
	layout.style = layout.node.value.includes("\n") ? SCALAR_STYLE.DOUBLE_QUOTED : _preferredQuotedStyle(layout);
}
function tryLongOrMultilineAsBlock(layout) {
	if (layout.style !== SCALAR_STYLE.PLAIN || layout.isKey) return;
	const value = layout.node.value;
	const multiline = value.indexOf("\n") !== -1;
	if (!hasBit(layout.allowedStylesMask, SCALAR_STYLE.LITERAL_BLOCK)) {
		if (multiline) layout.style = SCALAR_STYLE.DOUBLE_QUOTED;
		return;
	}
	const w = layout.presenterOptions.lineWidth;
	if (w === -1) {
		if (multiline) layout.style = SCALAR_STYLE.LITERAL_BLOCK;
		return;
	}
	const availableWidth = Math.max(Math.min(w, 40), w - layout.shiftOfContent);
	let position = 0;
	let shouldFold = false;
	while (position <= value.length) {
		let lineEnd = value.length;
		const nextLineBreak = value.indexOf("\n", position);
		if (nextLineBreak !== -1) lineEnd = nextLineBreak;
		const line = value.slice(position, lineEnd);
		if (line.length > availableWidth && line[0] !== " " && / [^ \t]/.test(line)) shouldFold = true;
		if (nextLineBreak === -1) break;
		position = nextLineBreak + 1;
	}
	if (shouldFold) layout.style = SCALAR_STYLE.FOLDED_BLOCK;
	else if (multiline) layout.style = SCALAR_STYLE.LITERAL_BLOCK;
}
function forbidRootBlockScalarWithIndentIndicator(layout) {
	if (layout.parent !== null) return;
	if (layout.style !== SCALAR_STYLE.LITERAL_BLOCK && layout.style !== SCALAR_STYLE.FOLDED_BLOCK) return;
	if (/^\n* /.test(layout.node.value)) layout.style = SCALAR_STYLE.DOUBLE_QUOTED;
}
function quoteInvalidPlain(layout) {
	if (layout.style === SCALAR_STYLE.PLAIN && !hasBit(layout.allowedStylesMask, SCALAR_STYLE.PLAIN)) layout.style = _preferredQuotedStyle(layout);
}
function fallbackToDoubleQuoted(layout) {
	if (!hasBit(layout.allowedStylesMask, layout.style)) layout.style = SCALAR_STYLE.DOUBLE_QUOTED;
}
var SRC_C_PRINTABLE = "[\\x09\\x0A\\x0D\\x20-\\x7E\\x85\\xA0-\\uD7FF\\uE000-\\uFFFD\\u{10000}-\\u{10FFFF}]";
var SRC_B_CHAR = "[\\n\\r]";
var SRC_C_BYTE_ORDER_MARK = "\\uFEFF";
var SRC_S_WHITE = "[ \\t]";
var SRC_NB_CHAR = `(?:(?!(?:${SRC_B_CHAR}|${SRC_C_BYTE_ORDER_MARK}))${SRC_C_PRINTABLE})`;
var SRC_NS_CHAR = `(?:(?!${SRC_S_WHITE})${SRC_NB_CHAR})`;
var SRC_NB_JSON = "[\\x09\\x20-\\uD7FF\\uE000-\\uFFFF\\u{10000}-\\u{10FFFF}]";
var SRC_C_INDICATOR = "[-?:,\\[\\]{}#&*!|>'\"%@`]";
var SRC_C_FLOW_INDICATOR = "[,\\[\\]{}]";
var SRC_NS_PLAIN_SAFE_FLOW_OUT = SRC_NS_CHAR;
var SRC_NS_PLAIN_SAFE_FLOW_IN = `(?:(?!${SRC_C_FLOW_INDICATOR})${SRC_NS_CHAR})`;
var SRC_NS_PLAIN_FIRST_FLOW_OUT = `(?:(?:(?!${SRC_C_INDICATOR})${SRC_NS_CHAR})|[?:-](?=${SRC_NS_PLAIN_SAFE_FLOW_OUT}))`;
var SRC_NS_PLAIN_FIRST_FLOW_IN = `(?:(?:(?!${SRC_C_INDICATOR})${SRC_NS_CHAR})|[?:-](?=${SRC_NS_PLAIN_SAFE_FLOW_IN}))`;
var SRC_NS_PLAIN_CHAR_FLOW_OUT = `(?:(?:(?![:#])${SRC_NS_PLAIN_SAFE_FLOW_OUT})|:(?=${SRC_NS_PLAIN_SAFE_FLOW_OUT}))#*`;
var SRC_NS_PLAIN_CHAR_FLOW_IN = `(?:(?:(?![:#])${SRC_NS_PLAIN_SAFE_FLOW_IN})|:(?=${SRC_NS_PLAIN_SAFE_FLOW_IN}))#*`;
var SRC_NB_NS_PLAIN_IN_LINE_FLOW_OUT = `(?:${SRC_S_WHITE}*${SRC_NS_PLAIN_CHAR_FLOW_OUT})*`;
var SRC_NB_NS_PLAIN_IN_LINE_FLOW_IN = `(?:${SRC_S_WHITE}*${SRC_NS_PLAIN_CHAR_FLOW_IN})*`;
var SRC_NS_PLAIN_ONE_LINE_FLOW_OUT = `${SRC_NS_PLAIN_FIRST_FLOW_OUT}#*${SRC_NB_NS_PLAIN_IN_LINE_FLOW_OUT}`;
var SRC_NS_PLAIN_ONE_LINE_FLOW_IN = `${SRC_NS_PLAIN_FIRST_FLOW_IN}#*${SRC_NB_NS_PLAIN_IN_LINE_FLOW_IN}`;
var SRC_NS_PLAIN_ONE_LINE_BLOCK_KEY = SRC_NS_PLAIN_ONE_LINE_FLOW_OUT;
var SRC_NS_PLAIN_ONE_LINE_FLOW_KEY = SRC_NS_PLAIN_ONE_LINE_FLOW_IN;
var SRC_S_NS_PLAIN_NEXT_LINE_FLOW_OUT = `\\n+${SRC_NS_PLAIN_CHAR_FLOW_OUT}${SRC_NB_NS_PLAIN_IN_LINE_FLOW_OUT}`;
var SRC_S_NS_PLAIN_NEXT_LINE_FLOW_IN = `\\n+${SRC_NS_PLAIN_CHAR_FLOW_IN}${SRC_NB_NS_PLAIN_IN_LINE_FLOW_IN}`;
var SRC_NS_PLAIN_MULTI_LINE_FLOW_OUT = `${SRC_NS_PLAIN_ONE_LINE_FLOW_OUT}(?:${SRC_S_NS_PLAIN_NEXT_LINE_FLOW_OUT})*`;
var SRC_NS_PLAIN_MULTI_LINE_FLOW_IN = `${SRC_NS_PLAIN_ONE_LINE_FLOW_IN}(?:${SRC_S_NS_PLAIN_NEXT_LINE_FLOW_IN})*`;
var NS_PLAIN_FLOW_OUT = new RegExp(`^(?:${SRC_NS_PLAIN_MULTI_LINE_FLOW_OUT})$`, "u");
var NS_PLAIN_FLOW_IN = new RegExp(`^(?:${SRC_NS_PLAIN_MULTI_LINE_FLOW_IN})$`, "u");
var NS_PLAIN_BLOCK_KEY = new RegExp(`^(?:${SRC_NS_PLAIN_ONE_LINE_BLOCK_KEY})$`, "u");
var NS_PLAIN_FLOW_KEY = new RegExp(`^(?:${SRC_NS_PLAIN_ONE_LINE_FLOW_KEY})$`, "u");
var NB_SINGLE_ONE_LINE = new RegExp(`^(?:${SRC_NB_JSON})*$`, "u");
var NB_SINGLE_MULTI_LINE = new RegExp(`^(?:${SRC_NB_JSON}|\\n)*$`, "u");
var BLOCK_SCALAR_CONTENT = new RegExp(`^(?:${SRC_NB_CHAR}|\\n)*$`, "u");
var DEFAULT_PRESENTER_OPTIONS = {
	indent: 2,
	seqNoIndent: false,
	seqInlineFirst: true,
	lineWidth: 80,
	flowBracketPadding: false,
	flowSkipCommaSpace: false,
	flowSkipColonSpace: false,
	quoteFlowKeys: false,
	quoteStyle: "single",
	forceQuotes: false,
	scalarStyleRules: Object.keys(DEFAULT_SCALAR_STYLE_RULES).map((name) => Reflect.get(DEFAULT_SCALAR_STYLE_RULES, name)),
	tagBeforeAnchor: false
};
var DEFAULT_DUMP_OPTIONS = {
	...DEFAULT_PRESENTER_OPTIONS,
	schema: DUMP_SCHEMA,
	skipInvalid: false,
	noRefs: false,
	flowLevel: -1,
	sortKeys: false,
	transform: () => {}
};
/** @deprecated Use `EVENT_ID.DOCUMENT` instead. @internal */
var EVENT_DOCUMENT = EVENT_ID.DOCUMENT;
/** @deprecated Use `EVENT_ID.SEQUENCE` instead. @internal */
var EVENT_SEQUENCE = EVENT_ID.SEQUENCE;
/** @deprecated Use `EVENT_ID.MAPPING` instead. @internal */
var EVENT_MAPPING = EVENT_ID.MAPPING;
/** @deprecated Use `EVENT_ID.SCALAR` instead. @internal */
var EVENT_SCALAR = EVENT_ID.SCALAR;
/** @deprecated Use `EVENT_ID.ALIAS` instead. @internal */
var EVENT_ALIAS = EVENT_ID.ALIAS;
/** @deprecated Use `EVENT_ID.POP` instead. @internal */
var EVENT_POP = EVENT_ID.POP;
/** @deprecated Use `SCALAR_STYLE.PLAIN` instead. @internal */
var SCALAR_STYLE_PLAIN = SCALAR_STYLE.PLAIN;
/** @deprecated Use `SCALAR_STYLE.SINGLE_QUOTED` instead. @internal */
var SCALAR_STYLE_SINGLE_QUOTED = SCALAR_STYLE.SINGLE_QUOTED;
/** @deprecated Use `SCALAR_STYLE.DOUBLE_QUOTED` instead. @internal */
var SCALAR_STYLE_DOUBLE_QUOTED = SCALAR_STYLE.DOUBLE_QUOTED;
/** @deprecated Use `SCALAR_STYLE.LITERAL_BLOCK` instead. @internal */
var SCALAR_STYLE_LITERAL_BLOCK = SCALAR_STYLE.LITERAL_BLOCK;
/** @deprecated Use `SCALAR_STYLE.FOLDED_BLOCK` instead. @internal */
var SCALAR_STYLE_FOLDED_BLOCK = SCALAR_STYLE.FOLDED_BLOCK;
/** @deprecated Use `COLLECTION_STYLE.BLOCK` instead. @internal */
var COLLECTION_STYLE_BLOCK = COLLECTION_STYLE.BLOCK;
/** @deprecated Use `COLLECTION_STYLE.FLOW` instead. @internal */
var COLLECTION_STYLE_FLOW = COLLECTION_STYLE.FLOW;
/** @deprecated Use `CHOMPING_MODE.CLIP` instead. @internal */
var CHOMPING_CLIP = CHOMPING_MODE.CLIP;
/** @deprecated Use `CHOMPING_MODE.STRIP` instead. @internal */
var CHOMPING_STRIP = CHOMPING_MODE.STRIP;
/** @deprecated Use `CHOMPING_MODE.KEEP` instead. @internal */
var CHOMPING_KEEP = CHOMPING_MODE.KEEP;
// packages/core/src/config/local-config-file.ts
var LOCAL_CONFIG_OPEN_FLAGS = constants.O_RDONLY | (typeof constants.O_NOFOLLOW === "number" ? constants.O_NOFOLLOW : 0);
var LOCAL_CONFIG_CWD_FLAGS = constants.O_RDONLY | (typeof constants.O_DIRECTORY === "number" ? constants.O_DIRECTORY : 0);
var LocalConfigFileBoundaryError = class extends Error {
	reason;
	constructor(message, reason) {
		super(message);
		this.reason = reason;
		this.name = "LocalConfigFileBoundaryError";
	}
};
// packages/core/src/config/load-config.ts
var SUPPORTED_EXTENSIONS = [
	"json",
	"yml",
	"yaml"
];
var MAX_EXTENDS_DEPTH = 33;
var ConfigLoadError = class extends Error {
	kind;
	targets;
	position;
	detail;
	constructor(message, kind, targets, position, detail, options) {
		super(message, options);
		this.kind = kind;
		this.targets = targets;
		this.position = position;
		this.detail = detail;
		this.name = "ConfigLoadError";
	}
};
var sameRepository = (left, right) => left.owner === right.owner && left.name === right.name && normalizedServerUrl(left.serverUrl) === normalizedServerUrl(right.serverUrl);
var normalizedServerUrl = (serverUrl) => serverUrl.replace(/\/+$/, "");
var describeTarget = (target) => {
	const repository = `${target.repository.owner}/${target.repository.name}`;
	const ref = target.ref ? `@${target.ref}` : "";
	return `${target.scheme}:${repository}:${target.path}${ref}`;
};
var safeTargetText = (target) => {
	return target.replace(/[?#].*$/, "").replace(/^(https?:\/\/)[^/@]+@/i, "$1");
};
var targetError = (target, detail) => /* @__PURE__ */ new Error(`Invalid config target "${safeTargetText(target)}": ${detail} Expected [github:][[owner/]repo:]filepath[@ref], file:relative/path, or a matching repository blob URL.`);
var parseBlobUrl = (target, repository) => {
	if (!/^https?:\/\//i.test(target)) return void 0;
	let targetUrl;
	let serverUrl;
	try {
		targetUrl = new URL(target);
		serverUrl = new URL(repository.serverUrl);
	} catch {
		throw targetError(target, "The URL is malformed.");
	}
	if (targetUrl.origin !== serverUrl.origin) throw targetError(target, "The URL origin does not match the repository server.");
	const serverPrefix = serverUrl.pathname.replace(/^\/+|\/+$/g, "");
	const targetParts = targetUrl.pathname.split("/").filter(Boolean);
	const prefixParts = serverPrefix ? serverPrefix.split("/") : [];
	if (!prefixParts.every((part, index) => targetParts[index] === part)) throw targetError(target, "The URL path does not match the repository server.");
	const parts = targetParts.slice(prefixParts.length);
	if (parts.length < 5 || parts[2] !== "blob") throw targetError(target, "The URL must be a repository blob URL.");
	const [owner, name, , ...refAndPathParts] = parts;
	if (!owner || !name || refAndPathParts.length < 2) throw targetError(target, "The blob URL is missing a repository, ref, or path.");
	const targetRepository = {
		owner: decodeURIComponent(owner),
		name: decodeURIComponent(name),
		serverUrl: normalizedServerUrl(repository.serverUrl)
	};
	const decodedParts = refAndPathParts.map((part) => decodeURIComponent(part));
	const [primary, ...alternatives] = decodedParts.slice(0, -1).map((_, splitIndex) => ({
		scheme: "github",
		repository: targetRepository,
		path: `/${decodedParts.slice(splitIndex + 1).join("/")}`,
		ref: decodedParts.slice(0, splitIndex + 1).join("/").replace(/^refs\/heads\//, "")
	}));
	return {
		...primary,
		hasExplicitRepository: true,
		alternatives
	};
};
var parseConfigTarget = (value, context) => {
	const target = value.trim();
	if (!target) throw targetError(value, "The target is blank.");
	if (/\s/.test(target)) throw targetError(target, "Spaces are not allowed.");
	const blobTarget = parseBlobUrl(target, context.repository);
	if (blobTarget) return blobTarget;
	const scheme = target.startsWith("file:") ? "file" : "github";
	let body = target;
	if (body.startsWith("file:")) body = body.slice(5);
	else if (body.startsWith("github:")) body = body.slice(7);
	const inheritedRef = context.ref?.replace(/^refs\/heads\//, "");
	if (scheme === "file") {
		if (!body) throw targetError(target, "The local path is missing.");
		if (body.includes(":") || body.includes("@")) throw targetError(target, "Local targets cannot contain repository or ref specifiers.");
		return {
			scheme,
			repository: context.repository,
			path: body,
			ref: inheritedRef,
			hasExplicitRepository: false
		};
	}
	const colonIndex = body.indexOf(":");
	if (colonIndex !== body.lastIndexOf(":")) throw targetError(target, "\":\" may be specified at most once.");
	let repositorySpecifier;
	let pathAndRef = body;
	if (colonIndex >= 0) {
		repositorySpecifier = body.slice(0, colonIndex);
		pathAndRef = body.slice(colonIndex + 1);
		if (!repositorySpecifier) throw targetError(target, "The repository specifier is missing.");
	} else {
		const atIndex = body.lastIndexOf("@");
		const withoutRef = atIndex >= 0 ? body.slice(0, atIndex) : body;
		const basename = withoutRef.split("/").at(-1) ?? "";
		if (basename === ".github" || !basename.includes(".")) {
			repositorySpecifier = withoutRef;
			pathAndRef = atIndex >= 0 ? body.slice(atIndex) : "";
		}
	}
	let targetRepository = context.repository;
	if (repositorySpecifier !== void 0) {
		const repositoryParts = repositorySpecifier.split("/");
		if (repositoryParts.length > 2 || repositoryParts.some((part) => part.length === 0)) throw targetError(target, "The repository must be `repo` or `owner/repo`.");
		targetRepository = {
			owner: repositoryParts.length === 2 ? repositoryParts[0] : context.repository.owner,
			name: repositoryParts.length === 2 ? repositoryParts[1] : repositoryParts[0],
			serverUrl: normalizedServerUrl(context.repository.serverUrl)
		};
	}
	const atIndex = pathAndRef.lastIndexOf("@");
	if (atIndex !== pathAndRef.indexOf("@")) throw targetError(target, "\"@\" may be specified at most once.");
	const path = atIndex >= 0 ? pathAndRef.slice(0, atIndex) : pathAndRef;
	const explicitRef = atIndex >= 0 ? pathAndRef.slice(atIndex + 1) : void 0;
	if (atIndex >= 0 && !explicitRef) throw targetError(target, "The ref specifier is empty.");
	return {
		scheme,
		repository: targetRepository,
		path,
		ref: explicitRef?.replace(/^refs\/heads\//, "") ?? (sameRepository(targetRepository, context.repository) ? inheritedRef : void 0),
		hasExplicitRepository: repositorySpecifier !== void 0
	};
};
var ensureSupportedExtension = (target) => {
	const extension = target.path.split(".").pop()?.toLowerCase();
	if (!extension || !SUPPORTED_EXTENSIONS.includes(extension)) throw new Error(`Unsupported config extension for ${describeTarget(target)}. Supported extensions are .json, .yml, and .yaml.`);
};
var normalizeRepositoryPath = (target, parent) => {
	const rawPath = target.path.replaceAll("\\", "/");
	let normalized;
	if (rawPath.startsWith("/")) normalized = posix.normalize(rawPath).replace(/^\/+/, "");
	else if (parent && sameRepository(target.repository, parent.repository) && target.ref === parent.ref) normalized = posix.normalize(posix.join(posix.dirname(parent.path.replaceAll("\\", "/")), rawPath));
	else {
		const trimmed = rawPath.replace(/^(?:\.\/)+/, "");
		normalized = posix.normalize(trimmed.startsWith(".github/") ? trimmed : posix.join(".github", rawPath));
	}
	if (!normalized || normalized === ".." || normalized.startsWith("../")) throw new Error(`Repository config path escapes the repository for ${describeTarget(target)}.`);
	return normalized;
};
var normalizeLocalPathLexically = (target, parent, cwd) => {
	if (isAbsolute(target.path)) throw new Error(`Local config path must be relative for ${describeTarget(target)}.`);
	const base = parent?.scheme === "file" ? dirname(parent.path) : "";
	const candidate = resolve(cwd, base, target.path);
	const relativePath = relative(resolve(cwd), candidate);
	if (!relativePath || relativePath === ".." || relativePath.startsWith(`..${sep$1}`) || isAbsolute(relativePath)) throw new Error(`Local config path must remain within cwd for ${describeTarget(target)}.`);
	return {
		absolutePath: candidate,
		relativePath: relativePath.split(sep$1).join("/")
	};
};
var isNotFoundError = (error) => {
	if (!error || typeof error !== "object") return false;
	const candidate = error;
	if (candidate.status === 404 || candidate.statusCode === 404 || candidate.response?.status === 404 || candidate.code === "ENOENT" || candidate.code === "NOT_FOUND") return true;
	return typeof candidate.message === "string" && /(?:\b404\b|not[ -]?found|no such file)/i.test(candidate.message);
};
var assertAllowedSchemeTransition = (target, parent) => {
	if (parent?.scheme === "github" && target.scheme === "file") throw new Error(`The _extends chain cannot transition from github to file at ${describeTarget(target)}.`);
};
var normalizeTargetPath = (target, parent, options) => {
	assertAllowedSchemeTransition(target, parent);
	if (target.scheme === "file") {
		if (options.localPathMode === "repository") {
			const relativePath = normalizeRepositoryPath(target, parent);
			return {
				absolutePath: options.cwd ? resolve(options.cwd, relativePath) : relativePath,
				relativePath
			};
		}
		return normalizeLocalPathLexically(target, parent, options.cwd);
	}
	return { relativePath: normalizeRepositoryPath(target, parent) };
};
var getYamlErrorPosition = (error) => {
	if (!(error instanceof YAMLException) || !error.mark) return void 0;
	return {
		line: error.mark.line + 1,
		col: error.mark.column + 1
	};
};
var DANGEROUS_CONFIG_KEYS = /* @__PURE__ */ new Set([
	"__proto__",
	"constructor",
	"prototype"
]);
var rejectDangerousConfigKeys = (value, target, path = "$", visited = /* @__PURE__ */ new WeakSet()) => {
	if (value === null || typeof value !== "object" || visited.has(value)) return;
	visited.add(value);
	for (const key of Object.keys(value)) {
		const keyPath = `${path}.${key}`;
		if (DANGEROUS_CONFIG_KEYS.has(key)) {
			const detail = `Unsafe config key '${key}' at ${keyPath}.`;
			throw new ConfigLoadError(`Unsafe config key '${key}' at ${keyPath} in ${describeTarget(target)}.`, "unsafe-key", [target], void 0, detail);
		}
		rejectDangerousConfigKeys(value[key], target, keyPath, visited);
	}
};
var parseConfigFile = (contents, target) => {
	const extension = target.path.split(".").pop()?.toLowerCase();
	let rawConfig;
	try {
		rawConfig = extension === "json" ? JSON.parse(contents) : load(contents, { maxAliases: 25 });
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		throw new ConfigLoadError(`Could not parse config syntax in ${describeTarget(target)}.`, "syntax", [target], getYamlErrorPosition(error), detail, { cause: error });
	}
	rejectDangerousConfigKeys(rawConfig, target);
	const parsed = configFileSchema(rawConfig);
	if (parsed instanceof Issues) throw new ConfigLoadError(`Invalid config inheritance envelope in ${describeTarget(target)}:\n${parsed.summary}`, "envelope", [target], void 0, parsed.summary, { cause: new ThrownIssues(parsed) });
	return parsed;
};
var loadSingleConfigFile = async (target, options, parent) => {
	const normalizedPath = normalizeTargetPath(target, parent, options);
	if (target.scheme === "file") {
		const fetchedTarget = {
			...target,
			path: normalizedPath.relativePath
		};
		ensureSupportedExtension(fetchedTarget);
		if (!options.readLocalFile) throw new Error(`No local file reader was provided for ${describeTarget(fetchedTarget)}.`);
		let contents;
		try {
			const localFile = await options.readLocalFile(normalizedPath.absolutePath ?? normalizedPath.relativePath, options.cwd);
			fetchedTarget.path = relative(localFile.canonicalCwd, localFile.canonicalPath).split(sep$1).join("/");
			contents = localFile.contents;
		} catch (error) {
			if (error instanceof LocalConfigFileBoundaryError) {
				const detail = error.reason === "outside-cwd" ? "Local config path must remain within cwd" : "Local config path changed while it was being opened";
				throw new Error(`${detail} for ${describeTarget(fetchedTarget)}.`);
			}
			const detail = error instanceof Error ? error.message : String(error);
			throw new ConfigLoadError(`Could not read local config ${describeTarget(fetchedTarget)}.`, "read-local", [fetchedTarget], void 0, detail, { cause: error });
		}
		return {
			config: parseConfigFile(contents, fetchedTarget),
			target: fetchedTarget
		};
	}
	const fetchedTarget = {
		...target,
		path: normalizedPath.relativePath
	};
	ensureSupportedExtension(fetchedTarget);
	let contents;
	try {
		contents = await options.reader.getRepositoryConfig({
			repository: fetchedTarget.repository,
			path: fetchedTarget.path,
			ref: fetchedTarget.ref
		});
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		const safeError = new ConfigLoadError(`Could not read repository config ${describeTarget(fetchedTarget)}.`, "read-repo", [fetchedTarget], void 0, detail, { cause: error });
		safeError.configNotFound = isNotFoundError(error);
		throw safeError;
	}
	return {
		config: parseConfigFile(contents, fetchedTarget),
		target: fetchedTarget
	};
};
var loadConfigFile = async (target, options, parent) => {
	const { alternatives = [], ...primary } = target;
	const candidates = [primary, ...alternatives];
	let lastNotFound;
	for (const candidate of candidates) try {
		return await loadSingleConfigFile(candidate, options, parent);
	} catch (error) {
		if (!(error instanceof Error && error.configNotFound === true)) throw error;
		lastNotFound = error;
	}
	throw lastNotFound;
};
var recursionKey = (target) => [
	target.scheme,
	normalizedServerUrl(target.repository.serverUrl),
	target.repository.owner,
	target.repository.name,
	target.ref ?? "",
	target.path
].join("\0");
var localFileAlreadyLoaded = (files, candidate) => candidate.scheme === "github" && files.some(({ target }) => target.scheme === "file" && sameRepository(target.repository, candidate.repository) && target.path.replaceAll("\\", "/") === candidate.path.replaceAll("\\", "/"));
var toMergeableList = (value, strategy, key, description) => {
	if (value == null) return [];
	if (!Array.isArray(value)) throw new Error(`Cannot ${strategy} '${key}': ${description} is not a list (got ${typeof value}).`);
	return value;
};
var mergeConfigChain = (files, logger) => {
	const merged = {};
	for (const { config, target } of [...files].reverse()) {
		const { _extends, ...ownConfig } = config;
		const strategies = _extends?.strategy ?? {};
		for (const key of Object.keys(strategies)) if (!Object.hasOwn(ownConfig, key)) logger.warning(`_extends strategy declares '${key}' in ${describeTarget(target)}, but that file does not set '${key}'.`);
		for (const [key, value] of Object.entries(ownConfig)) {
			const strategy = Object.hasOwn(strategies, key) ? strategies[key] : "override";
			if (strategy === "override") {
				Object.defineProperty(merged, key, {
					value,
					enumerable: true,
					writable: true,
					configurable: true
				});
				continue;
			}
			const inherited = toMergeableList(Object.hasOwn(merged, key) ? merged[key] : void 0, strategy, key, `the value inherited by ${describeTarget(target)}`);
			const own = toMergeableList(value, strategy, key, `the value in ${describeTarget(target)}`);
			Object.defineProperty(merged, key, {
				value: strategy === "append" ? [...inherited, ...own] : [...own, ...inherited],
				enumerable: true,
				writable: true,
				configurable: true
			});
			logger.info(`_extends strategy ${strategy} merged ${own.length} '${key}' item(s) in ${describeTarget(target)}.`);
		}
	}
	return merged;
};
/**
* Loads and composes a raw configuration chain without running a specific
* action schema validator. Used by GitHub Actions (Drafter, Autolabeler,
* Check PR) and by `loadConfig`.
*/
async function loadConfigChain(options) {
	const initialTarget = parseConfigTarget(options.target, {
		repository: options.repository,
		ref: options.ref
	});
	const canUseOrgFallback = initialTarget.scheme === "github" && !initialTarget.hasExplicitRepository && sameRepository(initialTarget.repository, options.repository) && options.repository.name !== ".github";
	options.logger.debug(`Loading config ${describeTarget(initialTarget)}.`);
	let initial;
	try {
		initial = await loadConfigFile(initialTarget, options);
	} catch (error) {
		const configNotFound = error instanceof Error && error.configNotFound === true;
		if (!canUseOrgFallback || !configNotFound) throw error;
		const fallbackTarget = {
			...initialTarget,
			repository: {
				...options.repository,
				name: ".github"
			},
			ref: void 0
		};
		options.logger.info(`Config not found in ${options.repository.owner}/${options.repository.name}; falling back to ${options.repository.owner}/.github.`);
		initial = await loadConfigFile(fallbackTarget, options);
	}
	const files = [initial];
	const loadedTargets = /* @__PURE__ */ new Set([recursionKey(initial.target)]);
	let current = initial;
	let depth = 0;
	while (current.config._extends) {
		depth += 1;
		if (depth > MAX_EXTENDS_DEPTH) {
			options.logger.error(`Maximum _extends depth (${MAX_EXTENDS_DEPTH}) exceeded at ${describeTarget(current.target)}.`);
			throw new Error(`Maximum _extends depth (${MAX_EXTENDS_DEPTH}) exceeded at ${describeTarget(current.target)}.`);
		}
		const declaration = current.config._extends;
		const parsedParent = parseConfigTarget(declaration.from, current.target);
		if (!parsedParent.path) parsedParent.path = posix.basename(current.target.path.replaceAll("\\", "/"));
		const normalizedParent = {
			...parsedParent,
			path: normalizeTargetPath(parsedParent, current.target, options).relativePath
		};
		const key = recursionKey(normalizedParent);
		if (loadedTargets.has(key) || localFileAlreadyLoaded(files, normalizedParent)) {
			options.logger.warning(`Recursion detected. Ignoring "_extends: ${safeTargetText(declaration.from)}" in ${describeTarget(current.target)}.`);
			break;
		}
		options.logger.debug(`Loading inherited config ${describeTarget(normalizedParent)}.`);
		const inherited = await loadConfigFile(parsedParent, options, current.target);
		const inheritedKey = recursionKey(inherited.target);
		if (loadedTargets.has(inheritedKey) || localFileAlreadyLoaded(files, inherited.target)) {
			options.logger.warning(`Recursion detected. Ignoring "_extends: ${safeTargetText(declaration.from)}" in ${describeTarget(current.target)}.`);
			break;
		}
		files.push(inherited);
		loadedTargets.add(inheritedKey);
		current = inherited;
	}
	return {
		config: mergeConfigChain(files, options.logger),
		files
	};
}
// node_modules/escape-string-regexp/index.js
function escapeStringRegexp(string) {
	if (typeof string !== "string") throw new TypeError("Expected a string");
	return string.replace(/[|\\{}()[\]^$+*?.]/g, "\\$&").replace(/-/g, "\\x2d");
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
// packages/core/src/ports.ts
var noopLogger = {
	debug() {},
	info() {},
	warning() {},
	error() {}
};
// packages/github-adapter/src/types/github.graphql.generated.ts
var TypedDocumentString = class extends String {
	__apiType;
	value;
	__meta__;
	constructor(value, __meta__) {
		super(value);
		this.value = value;
		this.__meta__ = __meta__;
	}
	toString() {
		return this.value;
	}
};
var AdapterPullRequestFieldsFragmentDoc = new TypedDocumentString(`
    fragment AdapterPullRequestFields on PullRequest {
  title
  number
  url @include(if: $withPullRequestURL)
  body @include(if: $withPullRequestBody)
  author {
    __typename
    login
    url
  }
  baseRepository {
    nameWithOwner
  }
  isCrossRepository
  mergedAt
  labels(first: 100) {
    nodes {
      name
    }
  }
  merged
  baseRefName @include(if: $withBaseRefName)
  headRefName @include(if: $withHeadRefName)
}
    `, { "fragmentName": "AdapterPullRequestFields" });
var FindPullRequestChangedFilesDocument = new TypedDocumentString(`
    query findPullRequestChangedFiles($name: String!, $owner: String!, $number: Int!, $cursor: String) {
  repository(name: $name, owner: $owner) {
    pullRequest(number: $number) {
      files(first: 100, after: $cursor) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          path
        }
      }
    }
  }
}
    `);
var FindRecentMergedPullRequestsDocument = new TypedDocumentString(`
    query findRecentMergedPullRequests($name: String!, $owner: String!, $baseRefName: String, $limit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {
  repository(name: $name, owner: $owner) {
    pullRequests(
      states: [MERGED]
      baseRefName: $baseRefName
      orderBy: { field: UPDATED_AT, direction: DESC }
      first: $limit
    ) {
      nodes {
        ...AdapterPullRequestFields
        mergeCommit {
          oid
        }
      }
    }
  }
}
    fragment AdapterPullRequestFields on PullRequest {
  title
  number
  url @include(if: $withPullRequestURL)
  body @include(if: $withPullRequestBody)
  author {
    __typename
    login
    url
  }
  baseRepository {
    nameWithOwner
  }
  isCrossRepository
  mergedAt
  labels(first: 100) {
    nodes {
      name
    }
  }
  merged
  baseRefName @include(if: $withBaseRefName)
  headRefName @include(if: $withHeadRefName)
}`);
var HydrateComparisonCommitsDocument = new TypedDocumentString(`
    query hydrateComparisonCommits($name: String!, $owner: String!, $headRef: String!, $cursor: String, $historyLimit: Int!, $pullRequestLimit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {
  repository(name: $name, owner: $owner) {
    object(expression: $headRef) {
      __typename
      ... on Commit {
        history(first: $historyLimit, after: $cursor) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            id
            oid
            url
            authoredDate
            committedDate
            message
            author {
              name
              email
              avatarUrl
              user {
                __typename
                login
                url
              }
            }
            authors(first: 100) {
              nodes {
                name
                email
                avatarUrl
                user {
                  __typename
                  login
                  url
                }
              }
            }
            associatedPullRequests(first: $pullRequestLimit) {
              totalCount
              nodes {
                ...AdapterPullRequestFields
              }
            }
          }
        }
      }
    }
  }
}
    fragment AdapterPullRequestFields on PullRequest {
  title
  number
  url @include(if: $withPullRequestURL)
  body @include(if: $withPullRequestBody)
  author {
    __typename
    login
    url
  }
  baseRepository {
    nameWithOwner
  }
  isCrossRepository
  mergedAt
  labels(first: 100) {
    nodes {
      name
    }
  }
  merged
  baseRefName @include(if: $withBaseRefName)
  headRefName @include(if: $withHeadRefName)
}`);
var PollCommitAssociationsDocument = new TypedDocumentString(`
    query pollCommitAssociations($ids: [ID!]!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {
  nodes(ids: $ids) {
    ... on Commit {
      id
      associatedPullRequests(first: 100) {
        totalCount
        nodes {
          ...AdapterPullRequestFields
          mergeCommit {
            oid
          }
        }
      }
    }
  }
}
    fragment AdapterPullRequestFields on PullRequest {
  title
  number
  url @include(if: $withPullRequestURL)
  body @include(if: $withPullRequestBody)
  author {
    __typename
    login
    url
  }
  baseRepository {
    nameWithOwner
  }
  isCrossRepository
  mergedAt
  labels(first: 100) {
    nodes {
      name
    }
  }
  merged
  baseRefName @include(if: $withBaseRefName)
  headRefName @include(if: $withHeadRefName)
}`);
var ResolveCommitishDocument = new TypedDocumentString(`
    query resolveCommitish($name: String!, $owner: String!, $expression: String!) {
  repository(name: $name, owner: $owner) {
    object(expression: $expression) {
      __typename
      oid
    }
  }
}
    `);
var ResolvePullRequestCommitishDocument = new TypedDocumentString(`
    query resolvePullRequestCommitish($name: String!, $owner: String!, $number: Int!) {
  repository(name: $name, owner: $owner) {
    pullRequest(number: $number) {
      headRefOid
      mergeCommit {
        oid
      }
      potentialMergeCommit {
        oid
      }
    }
  }
}
    `);
// packages/github-adapter/src/utils/map-concurrent.ts
var mapConcurrent = async (items, concurrency, task) => {
	const results = [];
	let next = 0;
	const workers = Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, async () => {
		while (next < items.length) {
			const index = next++;
			results[index] = await task(items[index]);
		}
	});
	await Promise.all(workers);
	return results;
};
// packages/github-adapter/src/utils/normalize.ts
var normalizeRelease = (release) => ({
	id: release.id,
	tagName: release.tag_name,
	name: release.name,
	targetCommitish: release.target_commitish,
	createdAt: release.created_at,
	draft: release.draft,
	prerelease: release.prerelease,
	url: release.html_url,
	uploadUrl: release.upload_url
});
var normalizePullRequest = (pullRequest) => ({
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
});
var normalizeCommit = (commit) => ({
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
	authors: commit.authors ? (commit.authors.nodes ?? []).map((author) => author ? {
		name: author.name,
		login: author.user?.login,
		email: author.email,
		avatarUrl: author.avatarUrl,
		url: author.user?.url,
		type: author.user?.__typename
	} : author) : commit.authors,
	associationStatus: (commit.associatedPullRequests?.totalCount ?? 0) > 0 || (commit.associatedPullRequests?.nodes?.length ?? 0) > 0 ? "associated" : "unresolved",
	associatedPullRequests: commit.associatedPullRequests ? (commit.associatedPullRequests.nodes ?? []).map((pullRequest) => pullRequest ? {
		number: pullRequest.number,
		baseRepository: pullRequest.baseRepository?.nameWithOwner ?? null
	} : pullRequest) : commit.associatedPullRequests
});
// node_modules/universal-user-agent/index.js
function getUserAgent() {
	if (typeof navigator === "object" && "userAgent" in navigator) return navigator.userAgent;
	if (typeof process === "object" && process.version !== void 0) return `Node.js/${process.version.substr(1)} (${process.platform}; ${process.arch})`;
	return "<environment undetectable>";
}
// node_modules/before-after-hook/lib/register.js
function register(state, name, method, options) {
	if (typeof method !== "function") throw new Error("method for before hook must be a function");
	if (!options) options = {};
	if (Array.isArray(name)) return name.reverse().reduce((callback, name) => {
		return register.bind(null, state, name, callback, options);
	}, method)();
	return Promise.resolve().then(() => {
		if (!state.registry[name]) return method(options);
		return state.registry[name].reduce((method, registered) => {
			return registered.hook.bind(null, method, options);
		}, method)();
	});
}
// node_modules/before-after-hook/lib/add.js
function addHook(state, kind, name, hook) {
	const orig = hook;
	if (!state.registry[name]) state.registry[name] = [];
	if (kind === "before") hook = (method, options) => {
		return Promise.resolve().then(orig.bind(null, options)).then(method.bind(null, options));
	};
	if (kind === "after") hook = (method, options) => {
		let result;
		return Promise.resolve().then(method.bind(null, options)).then((result_) => {
			result = result_;
			return orig(result, options);
		}).then(() => {
			return result;
		});
	};
	if (kind === "error") hook = (method, options) => {
		return Promise.resolve().then(method.bind(null, options)).catch((error) => {
			return orig(error, options);
		});
	};
	state.registry[name].push({
		hook,
		orig
	});
}
// node_modules/before-after-hook/lib/remove.js
function removeHook(state, name, method) {
	if (!state.registry[name]) return;
	const index = state.registry[name].map((registered) => {
		return registered.orig;
	}).indexOf(method);
	if (index === -1) return;
	state.registry[name].splice(index, 1);
}
// node_modules/before-after-hook/index.js
var bind = Function.bind;
var bindable = bind.bind(bind);
function bindApi(hook, state, name) {
	const removeHookRef = bindable(removeHook, null).apply(null, name ? [state, name] : [state]);
	hook.api = { remove: removeHookRef };
	hook.remove = removeHookRef;
	[
		"before",
		"error",
		"after",
		"wrap"
	].forEach((kind) => {
		const args = name ? [
			state,
			kind,
			name
		] : [state, kind];
		hook[kind] = hook.api[kind] = bindable(addHook, null).apply(null, args);
	});
}
function Singular() {
	const singularHookName = Symbol("Singular");
	const singularHookState = { registry: {} };
	const singularHook = register.bind(null, singularHookState, singularHookName);
	bindApi(singularHook, singularHookState, singularHookName);
	return singularHook;
}
function Collection() {
	const state = { registry: {} };
	const hook = register.bind(null, state);
	bindApi(hook, state);
	return hook;
}
var before_after_hook_default = {
	Singular,
	Collection
};
// node_modules/@octokit/endpoint/dist-bundle/index.js
var DEFAULTS = {
	method: "GET",
	baseUrl: "https://api.github.com",
	headers: {
		accept: "application/vnd.github.v3+json",
		"user-agent": `octokit-endpoint.js/0.0.0-development ${getUserAgent()}`
	},
	mediaType: { format: "" }
};
function lowercaseKeys(object) {
	if (!object) return {};
	return Object.keys(object).reduce((newObj, key) => {
		newObj[key.toLowerCase()] = object[key];
		return newObj;
	}, {});
}
function isPlainObject$1(value) {
	if (typeof value !== "object" || value === null) return false;
	if (Object.prototype.toString.call(value) !== "[object Object]") return false;
	const proto = Object.getPrototypeOf(value);
	if (proto === null) return true;
	const Ctor = Object.prototype.hasOwnProperty.call(proto, "constructor") && proto.constructor;
	return typeof Ctor === "function" && Ctor instanceof Ctor && Function.prototype.call(Ctor) === Function.prototype.call(value);
}
function mergeDeep(defaults, options) {
	const result = Object.assign({}, defaults);
	Object.keys(options).forEach((key) => {
		if (isPlainObject$1(options[key])) {
			if (!(key in defaults)) Object.assign(result, { [key]: options[key] });
			else result[key] = mergeDeep(defaults[key], options[key]);
		} else Object.assign(result, { [key]: options[key] });
	});
	return result;
}
function removeUndefinedProperties(obj) {
	for (const key in obj) if (obj[key] === void 0) delete obj[key];
	return obj;
}
function merge(defaults, route, options) {
	if (typeof route === "string") {
		let [method, url] = route.split(" ");
		options = Object.assign(url ? {
			method,
			url
		} : { url: method }, options);
	} else options = Object.assign({}, route);
	options.headers = lowercaseKeys(options.headers);
	removeUndefinedProperties(options);
	removeUndefinedProperties(options.headers);
	const mergedOptions = mergeDeep(defaults || {}, options);
	if (options.url === "/graphql") {
		if (defaults && defaults.mediaType.previews?.length) mergedOptions.mediaType.previews = defaults.mediaType.previews.filter((preview) => !mergedOptions.mediaType.previews.includes(preview)).concat(mergedOptions.mediaType.previews);
		mergedOptions.mediaType.previews = (mergedOptions.mediaType.previews || []).map((preview) => preview.replace(/-preview/, ""));
	}
	return mergedOptions;
}
function addQueryParameters(url, parameters) {
	const separator = /\?/.test(url) ? "&" : "?";
	const names = Object.keys(parameters);
	if (names.length === 0) return url;
	return url + separator + names.map((name) => {
		if (name === "q") return "q=" + parameters.q.split("+").map(encodeURIComponent).join("+");
		return `${name}=${encodeURIComponent(parameters[name])}`;
	}).join("&");
}
var urlVariableRegex = /\{[^{}}]+\}/g;
function removeNonChars(variableName) {
	return variableName.replace(/(?:^\W+)|(?:(?<!\W)\W+$)/g, "").split(/,/);
}
function extractUrlVariableNames(url) {
	const matches = url.match(urlVariableRegex);
	if (!matches) return [];
	return matches.map(removeNonChars).reduce((a, b) => a.concat(b), []);
}
function omit(object, keysToOmit) {
	const result = { __proto__: null };
	for (const key of Object.keys(object)) if (keysToOmit.indexOf(key) === -1) result[key] = object[key];
	return result;
}
function encodeReserved(str) {
	return str.split(/(%[0-9A-Fa-f]{2})/g).map(function(part) {
		if (!/%[0-9A-Fa-f]/.test(part)) part = encodeURI(part).replace(/%5B/g, "[").replace(/%5D/g, "]");
		return part;
	}).join("");
}
function encodeUnreserved(str) {
	return encodeURIComponent(str).replace(/[!'()*]/g, function(c) {
		return "%" + c.charCodeAt(0).toString(16).toUpperCase();
	});
}
function encodeValue(operator, value, key) {
	value = operator === "+" || operator === "#" ? encodeReserved(value) : encodeUnreserved(value);
	if (key) return encodeUnreserved(key) + "=" + value;
	else return value;
}
function isDefined(value) {
	return value !== void 0 && value !== null;
}
function isKeyOperator(operator) {
	return operator === ";" || operator === "&" || operator === "?";
}
function getValues(context, operator, key, modifier) {
	var value = context[key], result = [];
	if (isDefined(value) && value !== "") {
		if (typeof value === "string" || typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") {
			value = value.toString();
			if (modifier && modifier !== "*") value = value.substring(0, parseInt(modifier, 10));
			result.push(encodeValue(operator, value, isKeyOperator(operator) ? key : ""));
		} else if (modifier === "*") {
			if (Array.isArray(value)) value.filter(isDefined).forEach(function(value2) {
				result.push(encodeValue(operator, value2, isKeyOperator(operator) ? key : ""));
			});
			else Object.keys(value).forEach(function(k) {
				if (isDefined(value[k])) result.push(encodeValue(operator, value[k], k));
			});
		} else {
			const tmp = [];
			if (Array.isArray(value)) value.filter(isDefined).forEach(function(value2) {
				tmp.push(encodeValue(operator, value2));
			});
			else Object.keys(value).forEach(function(k) {
				if (isDefined(value[k])) {
					tmp.push(encodeUnreserved(k));
					tmp.push(encodeValue(operator, value[k].toString()));
				}
			});
			if (isKeyOperator(operator)) result.push(encodeUnreserved(key) + "=" + tmp.join(","));
			else if (tmp.length !== 0) result.push(tmp.join(","));
		}
	} else if (operator === ";") {
		if (isDefined(value)) result.push(encodeUnreserved(key));
	} else if (value === "" && (operator === "&" || operator === "?")) result.push(encodeUnreserved(key) + "=");
	else if (value === "") result.push("");
	return result;
}
function parseUrl(template) {
	return { expand: expand.bind(null, template) };
}
function expand(template, context) {
	var operators = [
		"+",
		"#",
		".",
		"/",
		";",
		"?",
		"&"
	];
	template = template.replace(/\{([^\{\}]+)\}|([^\{\}]+)/g, function(_, expression, literal) {
		if (expression) {
			let operator = "";
			const values = [];
			if (operators.indexOf(expression.charAt(0)) !== -1) {
				operator = expression.charAt(0);
				expression = expression.substr(1);
			}
			expression.split(/,/g).forEach(function(variable) {
				var tmp = /([^:\*]*)(?::(\d+)|(\*))?/.exec(variable);
				values.push(getValues(context, operator, tmp[1], tmp[2] || tmp[3]));
			});
			if (operator && operator !== "+") {
				var separator = ",";
				if (operator === "?") separator = "&";
				else if (operator !== "#") separator = operator;
				return (values.length !== 0 ? operator : "") + values.join(separator);
			} else return values.join(",");
		} else return encodeReserved(literal);
	});
	if (template === "/") return template;
	else return template.replace(/\/$/, "");
}
function parse$1(options) {
	let method = options.method.toUpperCase();
	let url = (options.url || "/").replace(/:([a-z]\w+)/g, "{$1}");
	let headers = Object.assign({}, options.headers);
	let body;
	let parameters = omit(options, [
		"method",
		"baseUrl",
		"url",
		"headers",
		"request",
		"mediaType"
	]);
	const urlVariableNames = extractUrlVariableNames(url);
	url = parseUrl(url).expand(parameters);
	if (!/^http/.test(url)) url = options.baseUrl + url;
	const remainingParameters = omit(parameters, Object.keys(options).filter((option) => urlVariableNames.includes(option)).concat("baseUrl"));
	if (!/application\/octet-stream/i.test(headers.accept)) {
		if (options.mediaType.format) headers.accept = headers.accept.split(/,/).map((format) => format.replace(/application\/vnd(\.\w+)(\.v3)?(\.\w+)?(\+json)?$/, `application/vnd$1$2.${options.mediaType.format}`)).join(",");
		if (url.endsWith("/graphql")) {
			if (options.mediaType.previews?.length) headers.accept = (headers.accept.match(/(?<![\w-])[\w-]+(?=-preview)/g) || []).concat(options.mediaType.previews).map((preview) => {
				return `application/vnd.github.${preview}-preview${options.mediaType.format ? `.${options.mediaType.format}` : "+json"}`;
			}).join(",");
		}
	}
	if (["GET", "HEAD"].includes(method)) url = addQueryParameters(url, remainingParameters);
	else if ("data" in remainingParameters) body = remainingParameters.data;
	else if (Object.keys(remainingParameters).length) body = remainingParameters;
	if (!headers["content-type"] && typeof body !== "undefined") headers["content-type"] = "application/json; charset=utf-8";
	if (["PATCH", "PUT"].includes(method) && typeof body === "undefined") body = "";
	return Object.assign({
		method,
		url,
		headers
	}, typeof body !== "undefined" ? { body } : null, options.request ? { request: options.request } : null);
}
function endpointWithDefaults(defaults, route, options) {
	return parse$1(merge(defaults, route, options));
}
function withDefaults$2(oldDefaults, newDefaults) {
	const DEFAULTS2 = merge(oldDefaults, newDefaults);
	const endpoint2 = endpointWithDefaults.bind(null, DEFAULTS2);
	return Object.assign(endpoint2, {
		DEFAULTS: DEFAULTS2,
		defaults: withDefaults$2.bind(null, DEFAULTS2),
		merge: merge.bind(null, DEFAULTS2),
		parse: parse$1
	});
}
var endpoint = withDefaults$2(null, DEFAULTS);
// node_modules/content-type/dist/index.js
/*!
* content-type
* Copyright(c) 2015 Douglas Christopher Wilson
* MIT Licensed
*/
var SP = 32;
var HTAB = 9;
var SEMI = 59;
var EQ = 61;
var DQUOTE = 34;
var BSLASH = 92;
var COMMA = 44;
var LOWER_CASE = 1;
var OWS = 2;
var SEMI_FLAG = 4;
var COMMA_FLAG = 8;
var TOKEN_FLAG = 16;
var NON_ASCII = 65280;
var CASE_FLAGS = 65281;
/**
* Character flags used to normalize HTTP field values while scanning.
* Out-of-range reads intentionally coerce to zero in bitwise expressions.
*/
var CHAR_MAP = /* @__PURE__ */ new Uint8Array(256);
CHAR_MAP[HTAB] |= OWS;
CHAR_MAP[SP] |= OWS;
CHAR_MAP[SEMI] |= SEMI_FLAG;
CHAR_MAP[COMMA] |= COMMA_FLAG;
for (let code = 128; code <= 255; code++) CHAR_MAP[code] |= LOWER_CASE;
for (const char of "!#$%&'*+-.^_`|~") CHAR_MAP[char.charCodeAt(0)] |= TOKEN_FLAG;
for (let code = 48; code <= 57; code++) CHAR_MAP[code] |= TOKEN_FLAG;
for (let code = 65; code <= 90; code++) CHAR_MAP[code] |= 17;
for (let code = 97; code <= 122; code++) CHAR_MAP[code] |= TOKEN_FLAG;
/**
* Null object perf optimization. Faster than `Object.create(null)` and `{ __proto__: null }`.
*/
var NullObject = /* @__PURE__ */ (() => {
	const C = function() {};
	C.prototype = Object.create(null);
	return C;
})();
/**
* Parse a `Content-Type` header.
*/
function parse(header, options) {
	const stopFlags = SEMI_FLAG | (options?.comma === true ? COMMA_FLAG : 0);
	const len = header.length;
	let valueStart = options?.start ?? 0;
	while ((CHAR_MAP[header.charCodeAt(valueStart)] & OWS) !== 0) valueStart++;
	let index = valueStart;
	let typeFlags = 0;
	let whitespace = -1;
	let stop = options?.parameters === false ? COMMA_FLAG : 0;
	while (index < len) {
		const code = header.charCodeAt(index);
		const flags = CHAR_MAP[code];
		if ((flags & stopFlags) !== 0) {
			stop |= flags & COMMA_FLAG;
			break;
		}
		if ((flags & OWS) !== 0) {
			if (whitespace === -1) whitespace = index;
		} else whitespace = -1;
		typeFlags |= code & NON_ASCII | flags;
		index++;
	}
	const valueEnd = whitespace === -1 ? index : whitespace;
	const value = header.slice(valueStart, valueEnd);
	const type = (typeFlags & CASE_FLAGS) === 0 ? value : value.toLowerCase();
	if (index === len || stop !== 0) return {
		type,
		index,
		parameters: new NullObject()
	};
	return parseParameters(header, type, index, len, stopFlags);
}
/**
* Parses the parameters of a `Content-Type` header starting at the given index.
*/
function parseParameters(header, type, index, len, stopFlags) {
	const parameters = new NullObject();
	parameter: while (index < len) {
		index++;
		while ((CHAR_MAP[header.charCodeAt(index)] & OWS) !== 0) index++;
		const keyStart = index;
		let keyFlags = 0;
		let keyWhitespace = -1;
		while (index < len) {
			const code = header.charCodeAt(index);
			const flags = CHAR_MAP[code];
			if ((flags & stopFlags) !== 0) {
				if ((flags & COMMA_FLAG) !== 0) break parameter;
				continue parameter;
			}
			if (code === EQ) {
				const keyEnd = keyWhitespace === -1 ? index : keyWhitespace;
				const value = header.slice(keyStart, keyEnd);
				const key = (keyFlags & CASE_FLAGS) === 0 ? value : value.toLowerCase();
				index++;
				while ((CHAR_MAP[header.charCodeAt(index)] & OWS) !== 0) index++;
				if (index < len && header.charCodeAt(index) === DQUOTE) {
					const quotedStart = ++index;
					let escaped = false;
					while (index < len) {
						const code = header.charCodeAt(index);
						if (code === DQUOTE) {
							if (parameters[key] === void 0) parameters[key] = escaped ? unescapeQuotedPairs(header, quotedStart, index) : header.slice(quotedStart, index);
							index++;
							let stop = 0;
							while (index < len) {
								const code = header.charCodeAt(index);
								const flags = CHAR_MAP[code];
								if ((flags & stopFlags) !== 0) {
									stop = flags & COMMA_FLAG;
									break;
								}
								index++;
							}
							if (stop !== 0) break parameter;
							continue parameter;
						}
						if (code === BSLASH && index + 1 < len) {
							escaped = true;
							index += 2;
							continue;
						}
						index++;
					}
					continue parameter;
				}
				const valueStart = index;
				let stop = 0;
				let valueWhitespace = -1;
				while (index < len) {
					const code = header.charCodeAt(index);
					const flags = CHAR_MAP[code];
					if ((flags & stopFlags) !== 0) {
						stop = flags & COMMA_FLAG;
						break;
					}
					if ((flags & OWS) !== 0) {
						if (valueWhitespace === -1) valueWhitespace = index;
					} else valueWhitespace = -1;
					index++;
				}
				if (parameters[key] === void 0) {
					const valueEnd = valueWhitespace === -1 ? index : valueWhitespace;
					parameters[key] = header.slice(valueStart, valueEnd);
				}
				if (stop !== 0) break parameter;
				continue parameter;
			}
			if ((flags & OWS) !== 0) {
				if (keyWhitespace === -1) keyWhitespace = index;
			} else keyWhitespace = -1;
			keyFlags |= code & NON_ASCII | flags;
			index++;
		}
	}
	return {
		type,
		index,
		parameters
	};
}
/**
* Remove backslashes from quoted pairs in a known-terminated quoted string body.
*/
function unescapeQuotedPairs(str, start, end) {
	let result = "";
	for (let index = start; index < end; index++) if (str.charCodeAt(index) === BSLASH) {
		result += str.slice(start, index);
		start = ++index;
	}
	return result + str.slice(start, end);
}
// node_modules/json-with-bigint/json-with-bigint.js
var intRegex = /^-?\d+$/;
var noiseValue = /^-?\d+n+$/;
var originalStringify = JSON.stringify;
var originalParse = JSON.parse;
var customFormat = /^-?\d+n$/;
var bigIntsStringify = /([\[:])?"(-?\d+)n"($|\s*[,\}\]])/g;
var noiseStringify = /([\[:])?("-?\d+n+)n("$|"\s*[,\}\]])/g;
/**
* @typedef {(this: any, key: string | number | undefined, value: any) => any} Replacer
* @typedef {(key: string | number | undefined, value: any, context?: { source: string }) => any} Reviver
*/
/**
* Checks if a value is unstringifiable according to native JSON.stringify rules.
*
* @param {any} val The value to check.
* @returns {boolean} True if the value is undefined, a function, or a symbol.
*/
var isUnstringifiable = (val) => val === void 0 || typeof val === "function" || typeof val === "symbol";
/**
* Checks if a value is a native JSON.rawJSON object (Node.js 22+).
*
* @param {any} val The value to check.
* @returns {boolean} True if the value is a RawJSON instance.
*/
var isRawJSON = (val) => val !== null && typeof val === "object" && val.constructor && val.constructor.name === "RawJSON";
/**
* Iteratively converts a JS value to a JSON string.
* Used as a fallback when the native JSON.stringify hits the Maximum Call Stack size.
* Fully compliant with JSON formatting (space), replacers, and toJSON behaviors.
*
* @param {any} rootValue The value to stringify.
* @param {Replacer | Array<string | number> | null} [replacer] User's custom replacer function.
* @param {string | number} [spaceParam] Indentation for pretty-printing.
* @returns {string | undefined} The generated JSON string.
*/
var stringifyIteratively = (rootValue, replacer, spaceParam) => {
	let space = "";
	if (typeof spaceParam === "number") space = " ".repeat(Math.min(10, Math.max(0, Math.floor(spaceParam))));
	else if (typeof spaceParam === "string") space = spaceParam.slice(0, 10);
	const isFunctionReplacer = typeof replacer === "function";
	const propertyList = Array.isArray(replacer) ? new Set(replacer.map(String)) : null;
	/**
	* Prepares a value for stringification by resolving toJSON, handling BigInts,
	* applying custom replacers, and unwrapping primitive objects.
	*
	* @param {object|Array} parent The parent object or array holding the value.
	* @param {string} key The key associated with the value.
	* @param {any} val The raw value to process.
	* @returns {any} The processed value ready for stringification.
	*/
	const prepareVal = (parent, key, val) => {
		if (val !== null && typeof val === "object" && typeof val.toJSON === "function") val = val.toJSON(key);
		if (typeof val === "string" && noiseValue.test(val)) return val + "n";
		if (typeof val === "bigint") {
			if ("rawJSON" in JSON) return JSON.rawJSON(val.toString());
			return val.toString() + "n";
		}
		if (isFunctionReplacer) val = replacer.call(parent, key, val);
		if (val !== null && typeof val === "object") {
			if (val instanceof Number || val instanceof String || val instanceof Boolean) val = val.valueOf();
		}
		return val;
	};
	const rootProcessed = prepareVal({ "": rootValue }, "", rootValue);
	if (isUnstringifiable(rootProcessed)) return;
	const isRootPrimitive = rootProcessed === null || typeof rootProcessed !== "object";
	const isRootNativeRawJSON = isRawJSON(rootProcessed);
	if (isRootPrimitive || isRootNativeRawJSON) return originalStringify(rootProcessed);
	const chunks = [];
	let level = 0;
	const stack = [{
		parent: { "": rootProcessed },
		key: "",
		val: rootProcessed,
		isArray: Array.isArray(rootProcessed),
		keys: Array.isArray(rootProcessed) ? null : Object.keys(rootProcessed),
		index: 0,
		first: true
	}];
	const visited = new WeakSet([rootProcessed]);
	while (stack.length > 0) {
		const node = stack[stack.length - 1];
		if (node.index === 0) {
			chunks.push(node.isArray ? "[" : "{");
			level++;
		}
		let isDone = false;
		if (node.isArray) {
			if (node.index < node.val.length) {
				if (!node.first) chunks.push(",");
				if (space) chunks.push("\n" + space.repeat(level));
				const childRaw = node.val[node.index];
				const childVal = prepareVal(node.val, String(node.index), childRaw);
				if (isUnstringifiable(childVal)) {
					chunks.push("null");
					node.first = false;
					node.index++;
				} else {
					const isComplexObject = childVal !== null && typeof childVal === "object";
					const isNativeRaw = isRawJSON(childVal);
					if (isComplexObject && !isNativeRaw) {
						if (visited.has(childVal)) throw new TypeError("Converting circular structure to JSON");
						visited.add(childVal);
						stack.push({
							parent: node.val,
							key: String(node.index),
							val: childVal,
							isArray: Array.isArray(childVal),
							keys: Array.isArray(childVal) ? null : Object.keys(childVal),
							index: 0,
							first: true
						});
						node.first = false;
						node.index++;
					} else {
						chunks.push(originalStringify(childVal));
						node.first = false;
						node.index++;
					}
				}
			} else isDone = true;
		} else {
			while (node.index < node.keys.length) {
				const k = node.keys[node.index++];
				if (propertyList && !propertyList.has(k)) continue;
				const childRaw = node.val[k];
				const childVal = prepareVal(node.val, k, childRaw);
				if (isUnstringifiable(childVal)) continue;
				if (!node.first) chunks.push(",");
				if (space) chunks.push("\n" + space.repeat(level) + originalStringify(k) + ": ");
				else chunks.push(originalStringify(k) + ":");
				const isComplexObject = childVal !== null && typeof childVal === "object";
				const isNativeRaw = isRawJSON(childVal);
				if (isComplexObject && !isNativeRaw) {
					if (visited.has(childVal)) throw new TypeError("Converting circular structure to JSON");
					visited.add(childVal);
					stack.push({
						parent: node.val,
						key: k,
						val: childVal,
						isArray: Array.isArray(childVal),
						keys: Array.isArray(childVal) ? null : Object.keys(childVal),
						index: 0,
						first: true
					});
					node.first = false;
					break;
				} else {
					chunks.push(originalStringify(childVal));
					node.first = false;
				}
			}
			if (node.index >= node.keys.length && stack[stack.length - 1] === node) isDone = true;
		}
		if (isDone) {
			level--;
			if (!node.first && space) chunks.push("\n" + space.repeat(level));
			chunks.push(node.isArray ? "]" : "}");
			visited.delete(node.val);
			stack.pop();
		}
	}
	return chunks.join("");
};
/**
* Converts a JavaScript value to a JSON string.
*
* Supports serialization of BigInt values using two strategies:
* 1. Custom format "123n" → "123" (universal fallback)
* 2. Native JSON.rawJSON() (Node.js 22+, fastest) when available
*
* All other values are serialized exactly like native JSON.stringify().
*
* @param {*} value The value to convert to a JSON string.
* @param {Replacer | Array<string | number> | null} [replacer]
* A function that alters the behavior of the stringification process,
* or an array of strings/numbers to indicate properties to exclude.
* @param {string | number} [space]
* A string or number to specify indentation or pretty-printing.
* @returns {string} The JSON string representation.
*/
var JSONStringify = (value, replacer, space) => {
	try {
		if ("rawJSON" in JSON) return originalStringify(value, (key, val) => {
			if (typeof val === "bigint") return JSON.rawJSON(val.toString());
			if (typeof replacer === "function") return replacer(key, val);
			if (Array.isArray(replacer) && replacer.includes(key)) return val;
			return val;
		}, space);
		if (!value) return originalStringify(value, replacer, space);
		return originalStringify(value, (key, val) => {
			if (typeof val === "string" && noiseValue.test(val)) return val.toString() + "n";
			if (typeof val === "bigint") return val.toString() + "n";
			if (typeof replacer === "function") return replacer(key, val);
			if (Array.isArray(replacer) && replacer.includes(key)) return val;
			return val;
		}, space).replace(bigIntsStringify, "$1$2$3").replace(noiseStringify, "$1$2$3");
	} catch (error) {
		if (error instanceof RangeError) {
			const convertedJSON = stringifyIteratively(value, replacer, space);
			if (convertedJSON === void 0) return void 0;
			if ("rawJSON" in JSON) return convertedJSON;
			return convertedJSON.replace(bigIntsStringify, "$1$2$3").replace(noiseStringify, "$1$2$3");
		}
		throw error;
	}
};
var featureCache = /* @__PURE__ */ new Map();
/**
* Detects if the current JSON.parse implementation supports the context.source feature.
*
* Uses toString() fingerprinting to cache results and automatically detect runtime
* replacements of JSON.parse (polyfills, mocks, etc.).
*
* @returns {boolean} true if context.source is supported, false otherwise.
*/
var isContextSourceSupported = () => {
	const parseFingerprint = JSON.parse.toString();
	if (featureCache.has(parseFingerprint)) return featureCache.get(parseFingerprint);
	try {
		const result = JSON.parse("1", (_, __, context) => !!context?.source && context.source === "1");
		featureCache.set(parseFingerprint, result);
		return result;
	} catch {
		featureCache.set(parseFingerprint, false);
		return false;
	}
};
/**
* Reviver function that converts custom-format BigInt strings back to BigInt values.
* Also handles "noise" strings that accidentally match the BigInt format.
*
* @param {string | number | undefined} key The object key.
* @param {*} value The value being parsed.
* @param {object} [context] Parse context (if supported by JSON.parse).
* @param {Reviver} [userReviver] User's custom reviver function.
* @returns {any} The transformed value.
*/
var convertMarkedBigIntsReviver = (key, value, context, userReviver) => {
	if (typeof value === "string" && customFormat.test(value)) return BigInt(value.slice(0, -1));
	if (typeof value === "string" && noiseValue.test(value)) return value.slice(0, -1);
	if (!(typeof userReviver === "function")) return value;
	return userReviver(key, value, context);
};
/**
* Fast JSON.parse implementation (~2x faster than classic fallback).
* Uses JSON.parse's context.source feature to detect integers and convert
* large numbers directly to BigInt without string manipulation.
*
* Does not support legacy custom format from v1 of this library.
*
* @param {string} text JSON string to parse.
* @param {Reviver} [reviver] Transform function to apply to each value.
* @returns {any} Parsed JavaScript value.
*/
var JSONParseV2 = (text, reviver) => {
	return JSON.parse(text, (key, value, context) => {
		const isBigNumber = typeof value === "number" && (value > Number.MAX_SAFE_INTEGER || value < Number.MIN_SAFE_INTEGER);
		const isInt = context && intRegex.test(context.source);
		if (isBigNumber && isInt) return BigInt(context.source);
		if (!(typeof reviver === "function")) return value;
		return reviver(key, value, context);
	});
};
var MAX_INT = Number.MAX_SAFE_INTEGER.toString();
var MAX_DIGITS = MAX_INT.length;
var stringsOrLargeNumbers = /"(?:[^"\\]|\\.)*"|-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/g;
var noiseValueWithQuotes = /^"-?\d+n+"$/;
/**
* Iteratively traverses the parsed object bottom-up (post-order),
* emulating the native JSON.parse reviver behavior.
* This avoids Call Stack overflows (RangeError) on deeply nested structures.
*
* @param {any} parsed The natively parsed JSON object.
* @param {Reviver} [userReviver] User's custom reviver function.
* @returns {any} The fully processed object.
*/
var applyReviverIteratively = (parsed, userReviver) => {
	const rootHolder = { "": parsed };
	const stack = [{
		parent: rootHolder,
		key: "",
		visited: false
	}];
	while (stack.length > 0) {
		const node = stack[stack.length - 1];
		if (!node.visited) {
			node.visited = true;
			const value = node.parent[node.key];
			if (value !== null && typeof value === "object") {
				const keys = Object.keys(value);
				for (let i = keys.length - 1; i >= 0; i--) stack.push({
					parent: value,
					key: keys[i],
					visited: false
				});
			}
		} else {
			const { parent, key } = node;
			let value = parent[key];
			if (typeof value === "string") {
				if (customFormat.test(value)) value = BigInt(value.slice(0, -1));
				else if (noiseValue.test(value)) value = value.slice(0, -1);
			}
			if (typeof userReviver === "function") value = userReviver.call(parent, key, value);
			if (value === void 0) delete parent[key];
			else parent[key] = value;
			stack.pop();
		}
	}
	return rootHolder[""];
};
/**
* Pre-processes the JSON string to mark large numbers with an 'n' suffix.
*
* @param {string} text The raw JSON string.
* @returns {string} The serialized string with marked BigInts.
*/
var serializeBigInts = (text) => {
	return text.replace(stringsOrLargeNumbers, (match, digits, fractional, exponential) => {
		const isString = match[0] === "\"";
		if (isString && noiseValueWithQuotes.test(match)) return match.substring(0, match.length - 1) + "n\"";
		const hasFractionalOrExponential = fractional || exponential;
		const isLessThanMaxSafeInt = digits && (digits.length < MAX_DIGITS || digits.length === MAX_DIGITS && digits <= MAX_INT);
		if (isString || hasFractionalOrExponential || isLessThanMaxSafeInt) return match;
		return "\"" + match + "n\"";
	});
};
/**
* Converts a JSON string into a JavaScript value.
*
* Supports parsing of large integers using two strategies:
* 1. Classic fallback: Marks large numbers with "123n" format, then converts to BigInt
* 2. Fast path (JSONParseV2): Uses context.source feature (~2x faster) when available
*
* All other JSON values are parsed exactly like native JSON.parse().
*
* @param {string} text A valid JSON string.
* @param {Reviver} [reviver]
* A function that transforms the results. This function is called for each member
* of the object. If a member contains nested objects, the nested objects are
* transformed before the parent object is.
* @returns {any} The parsed JavaScript value.
* @throws {SyntaxError} If text is not valid JSON.
*/
var JSONParse = (text, reviver) => {
	if (!text) return originalParse(text, reviver);
	try {
		if (isContextSourceSupported()) return JSONParseV2(text, reviver);
		const serializedData = serializeBigInts(text);
		return originalParse(serializedData, (key, value, context) => convertMarkedBigIntsReviver(key, value, context, reviver));
	} catch (error) {
		if (error instanceof RangeError) {
			const serializedData = serializeBigInts(text);
			const parsed = originalParse(serializedData);
			return applyReviverIteratively(parsed, reviver);
		}
		throw error;
	}
};
// node_modules/@octokit/request-error/dist-src/index.js
var RequestError = class extends Error {
	name;
	/**
	* http status code
	*/
	status;
	/**
	* Request options that lead to the error.
	*/
	request;
	/**
	* Response object if a response was received
	*/
	response;
	constructor(message, statusCode, options) {
		super(message, { cause: options.cause });
		this.name = "HttpError";
		this.status = Number.parseInt(statusCode);
		if (Number.isNaN(this.status)) this.status = 0;
		/* v8 ignore else -- @preserve -- Bug with vitest coverage where it sees an else branch that doesn't exist */
		if ("response" in options) this.response = options.response;
		const requestCopy = Object.assign({}, options.request);
		if (options.request.headers.authorization) requestCopy.headers = Object.assign({}, options.request.headers, { authorization: options.request.headers.authorization.replace(/(?<! ) .*$/, " [REDACTED]") });
		requestCopy.url = requestCopy.url.replace(/\bclient_secret=\w+/g, "client_secret=[REDACTED]").replace(/\baccess_token=\w+/g, "access_token=[REDACTED]");
		this.request = requestCopy;
	}
};
// node_modules/@octokit/request/dist-bundle/index.js
var defaults_default = { headers: { "user-agent": `octokit-request.js/10.0.16 ${getUserAgent()}` } };
function isPlainObject(value) {
	if (typeof value !== "object" || value === null) return false;
	if (Object.prototype.toString.call(value) !== "[object Object]") return false;
	const proto = Object.getPrototypeOf(value);
	if (proto === null) return true;
	const Ctor = Object.prototype.hasOwnProperty.call(proto, "constructor") && proto.constructor;
	return typeof Ctor === "function" && Ctor instanceof Ctor && Function.prototype.call(Ctor) === Function.prototype.call(value);
}
var noop$1 = () => "";
async function fetchWrapper(requestOptions) {
	const fetch = requestOptions.request?.fetch || globalThis.fetch;
	if (!fetch) throw new Error("fetch is not set. Please pass a fetch implementation as new Octokit({ request: { fetch }}). Learn more at https://github.com/octokit/octokit.js/#fetch-missing");
	const log = requestOptions.request?.log || console;
	const parseSuccessResponseBody = requestOptions.request?.parseSuccessResponseBody !== false;
	const body = isPlainObject(requestOptions.body) || Array.isArray(requestOptions.body) ? JSONStringify(requestOptions.body) : requestOptions.body;
	const requestHeaders = Object.fromEntries(Object.entries(requestOptions.headers).map(([name, value]) => [name, String(value)]));
	let fetchResponse;
	try {
		fetchResponse = await fetch(requestOptions.url, {
			method: requestOptions.method,
			body,
			redirect: requestOptions.request?.redirect,
			headers: requestHeaders,
			signal: requestOptions.request?.signal,
			...requestOptions.body && { duplex: "half" }
		});
	} catch (error) {
		let message = "Unknown Error";
		if (error instanceof Error) {
			if (error.name === "AbortError") {
				error.status = 500;
				throw error;
			}
			message = error.message;
			if (error.name === "TypeError" && "cause" in error) {
				if (error.cause instanceof Error) message = error.cause.message;
				else if (typeof error.cause === "string") message = error.cause;
			}
		}
		const requestError = new RequestError(message, 500, { request: requestOptions });
		requestError.cause = error;
		throw requestError;
	}
	const status = fetchResponse.status;
	const url = fetchResponse.url;
	const responseHeaders = {};
	for (const [key, value] of fetchResponse.headers) responseHeaders[key] = value;
	const octokitResponse = {
		url,
		status,
		headers: responseHeaders,
		data: ""
	};
	if ("deprecation" in responseHeaders) {
		const matches = responseHeaders.link && responseHeaders.link.match(/<([^<>]+)>; rel="deprecation"/);
		const deprecationLink = matches && matches.pop();
		log.warn(`[@octokit/request] "${requestOptions.method} ${requestOptions.url}" is deprecated. It is scheduled to be removed on ${responseHeaders.sunset}${deprecationLink ? `. See ${deprecationLink}` : ""}`);
	}
	if (status === 204 || status === 205) return octokitResponse;
	if (requestOptions.method === "HEAD") {
		if (status < 400) return octokitResponse;
		throw new RequestError(fetchResponse.statusText, status, {
			response: octokitResponse,
			request: requestOptions
		});
	}
	if (status === 304) {
		octokitResponse.data = await getResponseData(fetchResponse);
		throw new RequestError("Not modified", status, {
			response: octokitResponse,
			request: requestOptions
		});
	}
	if (status >= 400) {
		octokitResponse.data = await getResponseData(fetchResponse);
		throw new RequestError(toErrorMessage(octokitResponse.data), status, {
			response: octokitResponse,
			request: requestOptions
		});
	}
	octokitResponse.data = parseSuccessResponseBody ? await getResponseData(fetchResponse) : fetchResponse.body;
	return octokitResponse;
}
async function getResponseData(response) {
	const contentType = response.headers.get("content-type");
	if (!contentType) return response.text().catch(noop$1);
	const mimetype = parse(contentType);
	if (isJSONResponse(mimetype)) {
		let text = "";
		try {
			text = await response.text();
			return JSONParse(text);
		} catch (err) {
			return text;
		}
	} else if (mimetype.type.startsWith("text/") || mimetype.parameters.charset?.toLowerCase() === "utf-8" && mimetype.type !== "application/octet-stream") return response.text().catch(noop$1);
	else return response.arrayBuffer().catch(
		/* v8 ignore next -- @preserve */
		() => /* @__PURE__ */ new ArrayBuffer(0)
	);
}
function isJSONResponse(mimetype) {
	return mimetype.type === "application/json" || mimetype.type === "application/scim+json";
}
function toErrorMessage(data) {
	if (typeof data === "string") return data;
	if (data instanceof ArrayBuffer) return "Unknown error";
	if (typeof data === "object" && data !== null && "message" in data) {
		const objectData = data;
		const suffix = "documentation_url" in objectData ? ` - ${objectData.documentation_url}` : "";
		return Array.isArray(objectData.errors) ? `${objectData.message}: ${objectData.errors.map((v) => JSON.stringify(v)).join(", ")}${suffix}` : `${objectData.message}${suffix}`;
	}
	return `Unknown error: ${JSON.stringify(data)}`;
}
function withDefaults$1(oldEndpoint, newDefaults) {
	const endpoint2 = oldEndpoint.defaults(newDefaults);
	const newApi = function(route, parameters) {
		const endpointOptions = endpoint2.merge(route, parameters);
		if (!endpointOptions.request || !endpointOptions.request.hook) return fetchWrapper(endpoint2.parse(endpointOptions));
		const request2 = (route2, parameters2) => {
			return fetchWrapper(endpoint2.parse(endpoint2.merge(route2, parameters2)));
		};
		Object.assign(request2, {
			endpoint: endpoint2,
			defaults: withDefaults$1.bind(null, endpoint2)
		});
		return endpointOptions.request.hook(request2, endpointOptions);
	};
	return Object.assign(newApi, {
		endpoint: endpoint2,
		defaults: withDefaults$1.bind(null, endpoint2)
	});
}
var request = withDefaults$1(endpoint, defaults_default);
/* v8 ignore next -- @preserve */
/* v8 ignore else -- @preserve */
// node_modules/@octokit/graphql/dist-bundle/index.js
var VERSION$2 = "0.0.0-development";
function _buildMessageForResponseErrors(data) {
	return `Request failed due to following response errors:
` + data.errors.map((e) => ` - ${e.message}`).join("\n");
}
var GraphqlResponseError = class extends Error {
	constructor(request2, headers, response) {
		super(_buildMessageForResponseErrors(response));
		this.request = request2;
		this.headers = headers;
		this.response = response;
		this.errors = response.errors;
		this.data = response.data;
		if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
	}
	request;
	headers;
	response;
	name = "GraphqlResponseError";
	errors;
	data;
};
var NON_VARIABLE_OPTIONS = [
	"method",
	"baseUrl",
	"url",
	"headers",
	"request",
	"query",
	"mediaType",
	"operationName"
];
var FORBIDDEN_VARIABLE_OPTIONS = [
	"query",
	"method",
	"url"
];
var GHES_V3_SUFFIX_REGEX = /\/api\/v3\/?$/;
function graphql(request2, query, options) {
	if (options) {
		if (typeof query === "string" && "query" in options) return Promise.reject(/* @__PURE__ */ new Error(`[@octokit/graphql] "query" cannot be used as variable name`));
		for (const key in options) {
			if (!FORBIDDEN_VARIABLE_OPTIONS.includes(key)) continue;
			return Promise.reject(/* @__PURE__ */ new Error(`[@octokit/graphql] "${key}" cannot be used as variable name`));
		}
	}
	const parsedOptions = typeof query === "string" ? Object.assign({ query }, options) : query;
	const requestOptions = Object.keys(parsedOptions).reduce((result, key) => {
		if (NON_VARIABLE_OPTIONS.includes(key)) {
			result[key] = parsedOptions[key];
			return result;
		}
		if (!result.variables) result.variables = {};
		result.variables[key] = parsedOptions[key];
		return result;
	}, {});
	const baseUrl = parsedOptions.baseUrl || request2.endpoint.DEFAULTS.baseUrl;
	if (GHES_V3_SUFFIX_REGEX.test(baseUrl)) requestOptions.url = baseUrl.replace(GHES_V3_SUFFIX_REGEX, "/api/graphql");
	return request2(requestOptions).then((response) => {
		if (response.data.errors) {
			const headers = {};
			for (const key of Object.keys(response.headers)) headers[key] = response.headers[key];
			throw new GraphqlResponseError(requestOptions, headers, response.data);
		}
		return response.data.data;
	});
}
function withDefaults(request2, newDefaults) {
	const newRequest = request2.defaults(newDefaults);
	const newApi = (query, options) => {
		return graphql(newRequest, query, options);
	};
	return Object.assign(newApi, {
		defaults: withDefaults.bind(null, newRequest),
		endpoint: newRequest.endpoint
	});
}
var graphql2 = withDefaults(request, {
	headers: { "user-agent": `octokit-graphql.js/${VERSION$2} ${getUserAgent()}` },
	method: "POST",
	url: "/graphql"
});
function withCustomRequest(customRequest) {
	return withDefaults(customRequest, {
		method: "POST",
		url: "/graphql"
	});
}
/* v8 ignore if -- @preserve */
// node_modules/@octokit/auth-token/dist-bundle/index.js
var b64url = "(?:[a-zA-Z0-9_-]+)";
var sep = "\\.";
var jwtRE = new RegExp(`^${b64url}${sep}${b64url}${sep}${b64url}$`);
var isJWT = jwtRE.test.bind(jwtRE);
async function auth(token) {
	const isApp = isJWT(token);
	const isInstallation = token.startsWith("v1.") || token.startsWith("ghs_");
	const isUserToServer = token.startsWith("ghu_");
	return {
		type: "token",
		token,
		tokenType: isApp ? "app" : isInstallation ? "installation" : isUserToServer ? "user-to-server" : "oauth"
	};
}
function withAuthorizationPrefix(token) {
	if (token.split(/\./).length === 3) return `bearer ${token}`;
	return `token ${token}`;
}
async function hook(token, request, route, parameters) {
	const endpoint = request.endpoint.merge(route, parameters);
	endpoint.headers.authorization = withAuthorizationPrefix(token);
	return request(endpoint);
}
var createTokenAuth = function createTokenAuth2(token) {
	if (!token) throw new Error("[@octokit/auth-token] No token passed to createTokenAuth");
	if (typeof token !== "string") throw new Error("[@octokit/auth-token] Token passed to createTokenAuth is not a string");
	token = token.replace(/^(token|bearer) +/i, "");
	return Object.assign(auth.bind(null, token), { hook: hook.bind(null, token) });
};
// node_modules/@octokit/core/dist-src/version.js
var VERSION$1 = "7.0.8";
// node_modules/@octokit/core/dist-src/index.js
var noop = () => {};
var consoleWarn = console.warn.bind(console);
var consoleError = console.error.bind(console);
function createLogger(logger = {}) {
	if (typeof logger.debug !== "function") logger.debug = noop;
	if (typeof logger.info !== "function") logger.info = noop;
	if (typeof logger.warn !== "function") logger.warn = consoleWarn;
	if (typeof logger.error !== "function") logger.error = consoleError;
	return logger;
}
var userAgentTrail = `octokit-core.js/${VERSION$1} ${getUserAgent()}`;
var Octokit = class {
	static VERSION = VERSION$1;
	static defaults(defaults) {
		const OctokitWithDefaults = class extends this {
			constructor(...args) {
				const options = args[0] || {};
				if (typeof defaults === "function") {
					super(defaults(options));
					return;
				}
				super(Object.assign({}, defaults, options, options.userAgent && defaults.userAgent ? { userAgent: `${options.userAgent} ${defaults.userAgent}` } : null));
			}
		};
		return OctokitWithDefaults;
	}
	static plugins = [];
	/**
	* Attach a plugin (or many) to your Octokit instance.
	*
	* @example
	* const API = Octokit.plugin(plugin1, plugin2, plugin3, ...)
	*/
	static plugin(...newPlugins) {
		const currentPlugins = this.plugins;
		const NewOctokit = class extends this {
			static plugins = currentPlugins.concat(newPlugins.filter((plugin) => !currentPlugins.includes(plugin)));
		};
		return NewOctokit;
	}
	constructor(options = {}) {
		const hook = new before_after_hook_default.Collection();
		const requestDefaults = {
			baseUrl: request.endpoint.DEFAULTS.baseUrl,
			headers: {},
			request: Object.assign({}, options.request, { hook: hook.bind(null, "request") }),
			mediaType: {
				previews: [],
				format: ""
			}
		};
		requestDefaults.headers["user-agent"] = options.userAgent ? `${options.userAgent} ${userAgentTrail}` : userAgentTrail;
		if (options.baseUrl) requestDefaults.baseUrl = options.baseUrl;
		if (options.previews) requestDefaults.mediaType.previews = options.previews;
		if (options.timeZone) requestDefaults.headers["time-zone"] = options.timeZone;
		this.request = request.defaults(requestDefaults);
		this.graphql = withCustomRequest(this.request).defaults(requestDefaults);
		this.log = createLogger(options.log);
		this.hook = hook;
		if (!options.authStrategy) {
			if (!options.auth) this.auth = async () => ({ type: "unauthenticated" });
			else {
				const auth = createTokenAuth(options.auth);
				hook.wrap("request", auth.hook);
				this.auth = auth;
			}
		} else {
			const { authStrategy, ...otherOptions } = options;
			const auth = authStrategy(Object.assign({
				request: this.request,
				log: this.log,
				octokit: this,
				octokitOptions: otherOptions
			}, options.auth));
			hook.wrap("request", auth.hook);
			this.auth = auth;
		}
		const classConstructor = this.constructor;
		for (let i = 0; i < classConstructor.plugins.length; ++i) Object.assign(this, classConstructor.plugins[i](this, options));
	}
	request;
	graphql;
	log;
	hook;
	auth;
};
// node_modules/@octokit/plugin-paginate-graphql/dist-bundle/index.js
var generateMessage = (path, cursorValue) => `The cursor at "${path.join(",")}" did not change its value "${cursorValue}" after a page transition. Please make sure your that your query is set up correctly.`;
var MissingCursorChange = class extends Error {
	constructor(pageInfo, cursorValue) {
		super(generateMessage(pageInfo.pathInQuery, cursorValue));
		this.pageInfo = pageInfo;
		this.cursorValue = cursorValue;
		if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
	}
	name = "MissingCursorChangeError";
};
var MissingPageInfo = class extends Error {
	constructor(response) {
		super(`No pageInfo property found in response. Please make sure to specify the pageInfo in your query. Response-Data: ${JSON.stringify(response, null, 2)}`);
		this.response = response;
		if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
	}
	name = "MissingPageInfo";
};
var isObject = (value) => Object.prototype.toString.call(value) === "[object Object]";
function findPaginatedResourcePath(responseData) {
	const paginatedResourcePath = deepFindPathToProperty(responseData, "pageInfo");
	if (paginatedResourcePath.length === 0) throw new MissingPageInfo(responseData);
	return paginatedResourcePath;
}
var deepFindPathToProperty = (object, searchProp, path = []) => {
	for (const key of Object.keys(object)) {
		const currentPath = [...path, key];
		const currentValue = object[key];
		if (isObject(currentValue)) {
			if (currentValue.hasOwnProperty(searchProp)) return currentPath;
			const result = deepFindPathToProperty(currentValue, searchProp, currentPath);
			if (result.length > 0) return result;
		}
	}
	return [];
};
var get = (object, path) => {
	return path.reduce((current, nextProperty) => current[nextProperty], object);
};
var set = (object, path, mutator) => {
	const lastProperty = path[path.length - 1];
	const parent = get(object, [...path].slice(0, -1));
	if (typeof mutator === "function") parent[lastProperty] = mutator(parent[lastProperty]);
	else parent[lastProperty] = mutator;
};
var extractPageInfos = (responseData) => {
	const pageInfoPath = findPaginatedResourcePath(responseData);
	return {
		pathInQuery: pageInfoPath,
		pageInfo: get(responseData, [...pageInfoPath, "pageInfo"])
	};
};
var isForwardSearch = (givenPageInfo) => {
	return givenPageInfo.hasOwnProperty("hasNextPage");
};
var getCursorFrom = (pageInfo) => isForwardSearch(pageInfo) ? pageInfo.endCursor : pageInfo.startCursor;
var hasAnotherPage = (pageInfo) => isForwardSearch(pageInfo) ? pageInfo.hasNextPage : pageInfo.hasPreviousPage;
var createIterator = (octokit) => {
	return (query, initialParameters = {}) => {
		let nextPageExists = true;
		let parameters = { ...initialParameters };
		return { [Symbol.asyncIterator]: () => ({ async next() {
			if (!nextPageExists) return {
				done: true,
				value: {}
			};
			const response = await octokit.graphql(query, parameters);
			const pageInfoContext = extractPageInfos(response);
			const nextCursorValue = getCursorFrom(pageInfoContext.pageInfo);
			nextPageExists = hasAnotherPage(pageInfoContext.pageInfo);
			if (nextPageExists && nextCursorValue === parameters.cursor) throw new MissingCursorChange(pageInfoContext, nextCursorValue);
			parameters = {
				...parameters,
				cursor: nextCursorValue
			};
			return {
				done: false,
				value: response
			};
		} }) };
	};
};
var mergeResponses = (response1, response2) => {
	if (Object.keys(response1).length === 0) return Object.assign(response1, response2);
	const path = findPaginatedResourcePath(response1);
	const nodesPath = [...path, "nodes"];
	const newNodes = get(response2, nodesPath);
	if (newNodes) set(response1, nodesPath, (values) => {
		return [...values, ...newNodes];
	});
	const edgesPath = [...path, "edges"];
	const newEdges = get(response2, edgesPath);
	if (newEdges) set(response1, edgesPath, (values) => {
		return [...values, ...newEdges];
	});
	const pageInfoPath = [...path, "pageInfo"];
	set(response1, pageInfoPath, get(response2, pageInfoPath));
	return response1;
};
var createPaginate = (octokit) => {
	const iterator = createIterator(octokit);
	return async (query, initialParameters = {}) => {
		let mergedResponse = {};
		for await (const response of iterator(query, initialParameters)) mergedResponse = mergeResponses(mergedResponse, response);
		return mergedResponse;
	};
};
function paginateGraphQL(octokit) {
	return { graphql: Object.assign(octokit.graphql, { paginate: Object.assign(createPaginate(octokit), { iterator: createIterator(octokit) }) }) };
}
// packages/github-adapter/node_modules/@octokit/plugin-paginate-rest/dist-bundle/index.js
var VERSION = "0.0.0-development";
function normalizePaginatedListResponse(response) {
	if (!response.data) return {
		...response,
		data: []
	};
	if (!(("total_count" in response.data || "total_commits" in response.data) && !("url" in response.data))) return response;
	const incompleteResults = response.data.incomplete_results;
	const repositorySelection = response.data.repository_selection;
	const totalCount = response.data.total_count;
	const totalCommits = response.data.total_commits;
	delete response.data.incomplete_results;
	delete response.data.repository_selection;
	delete response.data.total_count;
	delete response.data.total_commits;
	const namespaceKey = Object.keys(response.data)[0];
	response.data = response.data[namespaceKey];
	if (typeof incompleteResults !== "undefined") response.data.incomplete_results = incompleteResults;
	if (typeof repositorySelection !== "undefined") response.data.repository_selection = repositorySelection;
	response.data.total_count = totalCount;
	response.data.total_commits = totalCommits;
	return response;
}
function iterator(octokit, route, parameters) {
	const options = typeof route === "function" ? route.endpoint(parameters) : octokit.request.endpoint(route, parameters);
	const requestMethod = typeof route === "function" ? route : octokit.request;
	const method = options.method;
	const headers = options.headers;
	let url = options.url;
	return { [Symbol.asyncIterator]: () => ({ async next() {
		if (!url) return { done: true };
		try {
			const normalizedResponse = normalizePaginatedListResponse(await requestMethod({
				method,
				url,
				headers
			}));
			url = ((normalizedResponse.headers.link || "").match(/<([^<>]+)>;\s*rel="next"/) || [])[1];
			if (!url && "total_commits" in normalizedResponse.data) {
				const parsedUrl = new URL(normalizedResponse.url);
				const params = parsedUrl.searchParams;
				const page = parseInt(params.get("page") || "1", 10);
				if (page * parseInt(params.get("per_page") || "250", 10) < normalizedResponse.data.total_commits) {
					params.set("page", String(page + 1));
					url = parsedUrl.toString();
				}
			}
			return { value: normalizedResponse };
		} catch (error) {
			if (error.status !== 409) throw error;
			url = "";
			return { value: {
				status: 200,
				headers: {},
				data: []
			} };
		}
	} }) };
}
function paginate(octokit, route, parameters, mapFn) {
	if (typeof parameters === "function") {
		mapFn = parameters;
		parameters = void 0;
	}
	return gather(octokit, [], iterator(octokit, route, parameters)[Symbol.asyncIterator](), mapFn);
}
function gather(octokit, results, iterator2, mapFn) {
	return iterator2.next().then((result) => {
		if (result.done) return results;
		let earlyExit = false;
		function done() {
			earlyExit = true;
		}
		results = results.concat(mapFn ? mapFn(result.value, done) : result.value.data);
		if (earlyExit) return results;
		return gather(octokit, results, iterator2, mapFn);
	});
}
var composePaginateRest = Object.assign(paginate, { iterator });
function paginateRest(octokit) {
	return { paginate: Object.assign(paginate.bind(null, octokit), { iterator: iterator.bind(null, octokit) }) };
}
paginateRest.VERSION = VERSION;
/* v8 ignore next -- @preserve */
// packages/github-adapter/src/utils/retry.ts
var DEFAULT_REQUEST_RETRIES = 3;
var DEFAULT_DO_NOT_RETRY = [
	400,
	401,
	403,
	404,
	410,
	422,
	451
];
var DEFAULT_RETRY_AFTER_BASE_MS = 1e3;
var DEFAULT_MAX_RETRY_DELAY_MS = 6e4;
var NUMERIC_RETRY_AFTER = /^-?\d+(?:\.\d+)?$/;
var HTTP_DATE_PATTERN = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+.+\d{2}:\d{2}:\d{2}\s+(?:GMT|\d{4})$/i;
var TRANSIENT_GRAPHQL_ERROR_PATTERN = /Something went wrong while executing your query/;
var normalizeRetries = (value, fallback) => {
	if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
	return Math.max(0, Math.floor(value));
};
var normalizeDelayMs = (value, fallback) => {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return fallback;
	return value;
};
var parseRetryAfterMs = (value, now = Date.now()) => {
	const trimmed = value?.trim();
	if (!trimmed) return void 0;
	if (NUMERIC_RETRY_AFTER.test(trimmed)) {
		const ms = Math.round(Number(trimmed) * 1e3);
		return Number.isFinite(ms) && ms >= 0 ? ms : void 0;
	}
	if (!HTTP_DATE_PATTERN.test(trimmed)) return void 0;
	const timestamp = Date.parse(/GMT$/i.test(trimmed) ? trimmed : `${trimmed} GMT`);
	if (!Number.isFinite(timestamp)) return void 0;
	return Math.max(0, timestamp - now);
};
var getRetryAfterHeader = (headers) => {
	if (!headers) return void 0;
	for (const [key, value] of Object.entries(headers)) if (key.toLowerCase() === "retry-after" && (typeof value === "string" || typeof value === "number")) return String(value);
};
var getErrorStatus = (error) => {
	if (typeof error !== "object" || error === null) return void 0;
	const { status } = error;
	return typeof status === "number" && Number.isFinite(status) ? status : void 0;
};
var getErrorHeaders = (error) => {
	const headers = (error?.response)?.headers;
	return typeof headers === "object" && headers !== null ? headers : void 0;
};
var isAbortError = (error) => error instanceof Error && error.name === "AbortError";
var isGraphqlRequest = (options) => options.method?.toUpperCase() === "POST" && typeof options.query === "string";
var isTransientGraphqlResponse = (response) => {
	const errors = (response?.data)?.errors;
	if (!Array.isArray(errors) || errors.length === 0) return false;
	return errors.every((entry) => {
		const message = entry?.message;
		return typeof message === "string" && TRANSIENT_GRAPHQL_ERROR_PATTERN.test(message);
	});
};
var waitWithAbort = (delayMs, signal) => {
	if (signal?.aborted) return Promise.reject(signal.reason);
	if (delayMs <= 0) return Promise.resolve();
	return new Promise((resolve, reject) => {
		const onAbort = () => {
			clearTimeout(timer);
			reject(signal?.reason);
		};
		const timer = setTimeout(() => {
			signal?.removeEventListener("abort", onAbort);
			resolve();
		}, delayMs);
		signal?.addEventListener("abort", onAbort, { once: true });
	});
};
var computeRetryDelayMs = (params) => {
	const rawDelay = params.retryAfterMs ?? (params.attempt + 1) ** 2 * params.baseDelayMs;
	return Math.min(Math.max(0, rawDelay), params.maxDelayMs);
};
function retryPlugin(octokit, octokitOptions) {
	const retryOptions = octokitOptions.retry;
	if (retryOptions?.enabled === false) return;
	const defaultRetries = normalizeRetries(retryOptions?.retries, 3);
	const doNotRetry = new Set(retryOptions?.doNotRetry ?? DEFAULT_DO_NOT_RETRY);
	const baseDelayMs = normalizeDelayMs(retryOptions?.retryAfterBaseValue, DEFAULT_RETRY_AFTER_BASE_MS);
	const maxDelayMs = normalizeDelayMs(retryOptions?.maxRetryDelayMs, DEFAULT_MAX_RETRY_DELAY_MS);
	octokit.hook.wrap("request", async (request, options) => {
		const retries = normalizeRetries(options.request?.retries, defaultRetries);
		const signal = options.request?.signal;
		const graphqlRequest = isGraphqlRequest(options);
		for (let attempt = 0;; attempt += 1) try {
			const response = await request(options);
			if (graphqlRequest && isTransientGraphqlResponse(response) && !signal?.aborted && attempt < retries) {
				const retryAfterMs = parseRetryAfterMs(getRetryAfterHeader(response.headers));
				const delayMs = computeRetryDelayMs({
					attempt,
					retryAfterMs,
					baseDelayMs,
					maxDelayMs
				});
				octokit.log.debug(`GitHub GraphQL transient error; retrying in ${delayMs}ms (attempt ${attempt + 1}/${retries}).`);
				await waitWithAbort(delayMs, signal);
				continue;
			}
			return response;
		} catch (error) {
			if (signal?.aborted || isAbortError(error)) throw error;
			const status = getErrorStatus(error);
			if (status === void 0 || status < 400 || doNotRetry.has(status) || attempt >= retries) throw error;
			const retryAfterMs = parseRetryAfterMs(getRetryAfterHeader(getErrorHeaders(error)));
			const delayMs = computeRetryDelayMs({
				attempt,
				retryAfterMs,
				baseDelayMs,
				maxDelayMs
			});
			octokit.log.debug(`GitHub request failed with status ${status}; retrying in ${delayMs}ms (attempt ${attempt + 1}/${retries}).`);
			await waitWithAbort(delayMs, signal);
		}
	});
}
// packages/github-adapter/src/utils/octokit.ts
var GitHubOctokitClient = Octokit.plugin(paginateRest, paginateGraphQL, retryPlugin);
var deriveEndpoints = (options) => {
	const serverUrl = (options.serverUrl ?? "https://github.com").replace(/\/$/, "");
	const githubDotCom = serverUrl === "https://github.com";
	return {
		serverUrl,
		apiUrl: (options.apiUrl ?? (githubDotCom ? "https://api.github.com" : `${serverUrl}/api/v3`)).replace(/\/$/, ""),
		graphqlUrl: (options.graphqlUrl ?? (githubDotCom ? "https://api.github.com/graphql" : `${serverUrl}/api/graphql`)).replace(/\/$/, "")
	};
};
// packages/github-adapter/src/utils/sleep.ts
var sleep = (milliseconds) => setTimeout$1(milliseconds);
// packages/github-adapter/src/index.ts
var RELEASE_COUNT_LIMIT = 1e3;
var RECENT_PULL_REQUEST_LOOKBACK = 5;
var DEFAULT_CONCURRENCY = 5;
var ASSOCIATION_INITIAL_QUIET_PERIOD_MS = 15e3;
var ASSOCIATION_POLL_INTERVAL_MS = 5e3;
var ASSOCIATION_POLL_TIMEOUT_MS = 6e4;
var ASSOCIATION_SETTLING_DELAY_MS = 2500;
var ASSOCIATION_POLL_BATCH_SIZE = 50;
var ASSOCIATION_POLL_ATTEMPTS = Math.ceil(45e3 / ASSOCIATION_POLL_INTERVAL_MS);
var hasPullRequestAssociation = (commit) => (commit.associatedPullRequests?.totalCount ?? 0) > 0 || (commit.associatedPullRequests?.nodes?.length ?? 0) > 0;
var pullRequestKey = (pullRequest) => `${pullRequest.baseRepository?.nameWithOwner}#${pullRequest.number}`;
var pullRequestKeysForCommit = (commit) => new Set((commit.associatedPullRequests?.nodes ?? []).flatMap((pullRequest) => pullRequest ? [pullRequestKey(pullRequest)] : []));
var hasExpectedPullRequestAssociation = ({ commit, expectedPullRequestKey }) => pullRequestKeysForCommit(commit).has(expectedPullRequestKey);
var GitHubAdapter = class {
	capabilities = { draftReleases: true };
	serverUrl;
	apiUrl;
	graphqlUrl;
	octokit;
	graphql;
	logger;
	changedFilesConcurrency;
	contributorConcurrency;
	constructor(options) {
		if (!options.token?.trim()) throw new Error("GitHub authentication token is required");
		const endpoints = deriveEndpoints(options);
		this.serverUrl = endpoints.serverUrl;
		this.apiUrl = endpoints.apiUrl;
		this.graphqlUrl = endpoints.graphqlUrl;
		this.logger = options.logger ?? noopLogger;
		this.changedFilesConcurrency = options.changedFilesConcurrency ?? DEFAULT_CONCURRENCY;
		this.contributorConcurrency = options.contributorConcurrency ?? DEFAULT_CONCURRENCY;
		if (options.octokit) this.octokit = options.octokit;
		else this.octokit = new GitHubOctokitClient({
			auth: options.token,
			baseUrl: this.apiUrl,
			log: {
				...this.logger,
				warn: this.logger.warning.bind(this.logger)
			},
			request: {
				fetch: options.fetch ?? globalThis.fetch,
				...options.requestAgent ? { agent: options.requestAgent } : {},
				...options.requestRetries === void 0 ? {} : { retries: options.requestRetries }
			},
			graphql: { baseUrl: this.graphqlUrl }
		});
		const graphqlEndpoint = new URL(this.graphqlUrl);
		this.graphql = this.octokit.graphql.defaults ? this.octokit.graphql.defaults({
			baseUrl: graphqlEndpoint.origin,
			url: `${graphqlEndpoint.pathname}${graphqlEndpoint.search}`
		}) : this.octokit.graphql;
	}
	async listReleases({ repository }) {
		let releaseCount = 0;
		return (await this.octokit.paginate("GET /repos/{owner}/{repo}/releases", {
			owner: repository.owner,
			repo: repository.name,
			per_page: 100
		}, (response, done) => {
			const remaining = RELEASE_COUNT_LIMIT - releaseCount;
			const page = response.data.slice(0, remaining);
			releaseCount += page.length;
			if (releaseCount >= RELEASE_COUNT_LIMIT) done();
			return page;
		})).map(normalizeRelease);
	}
	async getDefaultBranch(repository) {
		const branch = (await this.octokit.request("GET /repos/{owner}/{repo}", {
			owner: repository.owner,
			repo: repository.name
		})).data.default_branch?.trim();
		if (!branch) throw new Error("GitHub returned a blank default branch");
		return branch;
	}
	async findChanges(params) {
		const { repository, comparison } = params;
		const comparisonOids = [];
		for await (const response of this.octokit.paginate.iterator("GET /repos/{owner}/{repo}/compare/{basehead}", {
			owner: repository.owner,
			repo: repository.name,
			basehead: `${comparison.baseRef}...${comparison.headRef}`,
			per_page: 100
		})) {
			const data = response.data;
			comparisonOids.push(...data.commits.map((commit) => commit.sha));
		}
		if (comparisonOids.length === 0) return {
			commits: [],
			pullRequests: [],
			newContributorLogins: /* @__PURE__ */ new Set()
		};
		const graphCommits = await this.hydrateComparisonCommits(params, comparisonOids);
		const commitsByOid = new Map(graphCommits.map((commit) => [commit.oid, commit]));
		const missingOids = comparisonOids.filter((oid) => !commitsByOid.has(oid));
		if (missingOids.length > 0) throw new Error(`GitHub GraphQL did not return data for ${missingOids.length} comparison commits: ${missingOids.join(", ")}`);
		const orderedGraphCommits = comparisonOids.map((oid) => commitsByOid.get(oid));
		const repositoryName = `${repository.owner}/${repository.name}`;
		const isBranchRef = comparison.headRef.startsWith("refs/heads/");
		const isPullRequestRef = comparison.headRef.startsWith("refs/pull/");
		let emptyAssociationsCanBeClassifiedAsUnassociated = false;
		let matchingRecentPullRequests = [];
		if (isPullRequestRef) this.logger.debug(`Skipping recent pull request recovery for ephemeral ref ${comparison.headRef}.`);
		else {
			const baseRefName = isBranchRef ? comparison.headRef.replace(/^refs\/heads\//, "") : null;
			this.logger.debug(`Checking the ${RECENT_PULL_REQUEST_LOOKBACK} most recently updated merged pull requests${baseRefName ? ` targeting ${baseRefName}` : ""} for delayed commit associations.`);
			const recentCheck = await this.checkRecentPullRequestAssociations(params, new Set(comparisonOids), commitsByOid, baseRefName);
			matchingRecentPullRequests = recentCheck.matchingPullRequests;
			this.logger.debug(`Recent pull request check matched ${matchingRecentPullRequests.length} pull request${matchingRecentPullRequests.length === 1 ? "" : "s"} in the comparison and found ${recentCheck.contradictoryAssociations.length} contradictory merge commit association${recentCheck.contradictoryAssociations.length === 1 ? "" : "s"}.`);
			const commitsWithEmptyAssociations = orderedGraphCommits.filter((commit) => !hasPullRequestAssociation(commit));
			if (recentCheck.contradictoryAssociations.length === 0) {
				if (params.includeCommits && matchingRecentPullRequests.length > 0 && commitsWithEmptyAssociations.length > 0) {
					const commitsById = new Map(orderedGraphCommits.flatMap((commit) => commit.id ? [[commit.id, commit]] : []));
					emptyAssociationsCanBeClassifiedAsUnassociated = await this.performFinalAssociationRefresh({
						params,
						commits: commitsWithEmptyAssociations,
						commitsById,
						reason: "Recent merged pull requests and empty commit associations were returned together."
					});
				} else {
					emptyAssociationsCanBeClassifiedAsUnassociated = true;
					this.logger.debug("The recent pull request check found no contradictory or unsettled commit associations; empty associations can be classified as unassociated.");
				}
			} else if (!params.includeCommits) this.logger.debug("Skipping commit association polling because individual commits are disabled.");
			else emptyAssociationsCanBeClassifiedAsUnassociated = await this.waitForCommitAssociations({
				params,
				commits: orderedGraphCommits,
				contradictoryAssociations: recentCheck.contradictoryAssociations
			});
			this.backfillRecentPullRequestAssociations(commitsByOid, matchingRecentPullRequests);
		}
		const pullRequestsByKey = /* @__PURE__ */ new Map();
		for (const commit of orderedGraphCommits) for (const pullRequest of commit.associatedPullRequests?.nodes ?? []) if (pullRequest) pullRequestsByKey.set(pullRequestKey(pullRequest), pullRequest);
		for (const pullRequest of matchingRecentPullRequests) pullRequestsByKey.set(pullRequestKey(pullRequest), pullRequest);
		const graphPullRequests = [...pullRequestsByKey.values()].filter((pullRequest) => pullRequest.baseRepository?.nameWithOwner === repositoryName && pullRequest.merged);
		const changedFiles = params.includeChangedFiles ? await this.loadChangedFiles(repository, graphPullRequests) : /* @__PURE__ */ new Map();
		const pullRequests = graphPullRequests.map((pullRequest) => ({
			...normalizePullRequest(pullRequest),
			...params.includeChangedFiles ? { changedFiles: changedFiles.get(`${repositoryName}#${pullRequest.number}`) ?? [] } : {}
		}));
		const newContributorLogins = params.includeNewContributors ? await this.findNewContributorLogins(repository, graphPullRequests) : /* @__PURE__ */ new Set();
		const commits = orderedGraphCommits.map(normalizeCommit);
		if (emptyAssociationsCanBeClassifiedAsUnassociated) {
			let directCommitCount = 0;
			for (const commit of commits) if (commit.associationStatus === "unresolved") {
				commit.associationStatus = "unassociated";
				directCommitCount += 1;
			}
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
		const needed = new Set(comparisonOids);
		const found = /* @__PURE__ */ new Map();
		let cursor = null;
		let shouldContinue = true;
		while (shouldContinue) {
			const object = (await this.graphql(HydrateComparisonCommitsDocument.toString(), {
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
			if (object?.__typename !== "Commit" || !object.history) throw new Error(`GitHub GraphQL head ref ${params.comparison.headRef} did not resolve to a commit`);
			for (const commit of object.history.nodes ?? []) if (commit && needed.has(commit.oid)) found.set(commit.oid, commit);
			if (found.size === needed.size || !object.history.pageInfo.hasNextPage) {
				shouldContinue = false;
				continue;
			}
			cursor = object.history.pageInfo.endCursor ?? null;
			if (!cursor) shouldContinue = false;
		}
		return [...found.values()];
	}
	/**
	* Checks a small, fresh PR-table window for merge commits present in the
	* comparison. A matching PR whose merge commit reported no reverse association
	* is concrete evidence that GitHub's commit association data is delayed.
	*/
	async checkRecentPullRequestAssociations(params, comparisonOids, commitsByOid, baseRefName) {
		const pullRequestConnection = (await this.graphql(FindRecentMergedPullRequestsDocument.toString(), {
			name: params.repository.name,
			owner: params.repository.owner,
			baseRefName,
			limit: RECENT_PULL_REQUEST_LOOKBACK,
			withPullRequestBody: params.pullRequestFields.body,
			withPullRequestURL: params.pullRequestFields.url,
			withBaseRefName: params.pullRequestFields.baseRefName,
			withHeadRefName: params.pullRequestFields.headRefName
		})).repository?.pullRequests;
		if (!pullRequestConnection) throw new Error("Query returned no recent pull request connection");
		const matchingPullRequests = (pullRequestConnection.nodes ?? []).flatMap((pullRequest) => {
			const mergeCommitOid = pullRequest?.mergeCommit?.oid;
			return pullRequest && mergeCommitOid && comparisonOids.has(mergeCommitOid) ? [pullRequest] : [];
		});
		return {
			matchingPullRequests,
			contradictoryAssociations: matchingPullRequests.flatMap((pullRequest) => {
				const mergeCommitOid = pullRequest.mergeCommit?.oid;
				const mergeCommit = mergeCommitOid ? commitsByOid.get(mergeCommitOid) : void 0;
				if (!mergeCommit) return [];
				const contradiction = {
					commit: mergeCommit,
					expectedPullRequestKey: pullRequestKey(pullRequest)
				};
				return hasExpectedPullRequestAssociation(contradiction) ? [] : [contradiction];
			})
		};
	}
	async performFinalAssociationRefresh(params) {
		const { params: request, commits, commitsById, reason } = params;
		const commitsWithNodeIds = commits.filter((commit) => commit.id).length;
		if (commitsWithNodeIds !== commits.length) {
			const missingNodeIdCount = commits.length - commitsWithNodeIds;
			this.logger.warning(`GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? "" : "s"}. Release Drafter cannot perform the final association refresh, so those commits will be omitted.`);
			return false;
		}
		this.logger.info(`${reason} Waiting ${ASSOCIATION_SETTLING_DELAY_MS / 1e3} seconds before one final refresh of ${commits.length} possible sibling or direct commit${commits.length === 1 ? "" : "s"}.`);
		await sleep(ASSOCIATION_SETTLING_DELAY_MS);
		const finalRefreshSignal = AbortSignal.timeout(ASSOCIATION_POLL_INTERVAL_MS);
		let finalRefresh;
		try {
			finalRefresh = await this.refreshCommitAssociations(request, commits, commitsById, finalRefreshSignal);
		} catch (error) {
			if (finalRefreshSignal.aborted) {
				this.logger.warning(`GitHub's final association refresh exceeded ${ASSOCIATION_POLL_INTERVAL_MS / 1e3} seconds. Release Drafter cannot safely classify the remaining empty associations.`);
				return false;
			}
			throw error;
		}
		if (finalRefresh.missingNodeIds.length > 0) {
			this.logger.warning(`GitHub omitted ${finalRefresh.missingNodeIds.length} commit${finalRefresh.missingNodeIds.length === 1 ? "" : "s"} from the final association response. Release Drafter cannot safely classify their empty associations.`);
			return false;
		}
		this.logger.debug(`Final association refresh found ${finalRefresh.newlyAssociatedCount} newly associated commit${finalRefresh.newlyAssociatedCount === 1 ? "" : "s"}.`);
		return true;
	}
	/**
	* Polls only commits whose associations were initially empty. The loop starts
	* only after the recent PR check proves a contradiction, and the caller may
	* classify empty results as unassociated only when the contradiction clears.
	*/
	async waitForCommitAssociations(params) {
		const { params: request, commits, contradictoryAssociations } = params;
		const commitsById = new Map(commits.flatMap((commit) => commit.id ? [[commit.id, commit]] : []));
		const missingNodeIdCount = commits.filter((commit) => !hasPullRequestAssociation(commit) && !commit.id).length;
		if (missingNodeIdCount > 0) {
			this.logger.warning(`GitHub omitted node IDs for ${missingNodeIdCount} unresolved comparison commit${missingNodeIdCount === 1 ? "" : "s"}. Release Drafter cannot poll their pull request associations safely, so those commits will be omitted.`);
			return false;
		}
		this.logger.info(`GitHub returned contradictory pull request data for ${contradictoryAssociations.length} merge commit${contradictoryAssociations.length === 1 ? "" : "s"}. Polling commit associations for up to ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3} seconds before classifying individual commits.`);
		const pollingDeadline = Date.now() + ASSOCIATION_POLL_TIMEOUT_MS;
		this.logger.debug(`Waiting ${ASSOCIATION_INITIAL_QUIET_PERIOD_MS / 1e3} seconds before the first association refresh.`);
		await sleep(ASSOCIATION_INITIAL_QUIET_PERIOD_MS);
		for (let attempt = 1; attempt <= ASSOCIATION_POLL_ATTEMPTS; attempt += 1) {
			if (attempt > 1 && Date.now() >= pollingDeadline) break;
			const unresolvedContradictions = contradictoryAssociations.filter((contradiction) => !hasExpectedPullRequestAssociation(contradiction));
			this.logger.debug(`Refreshing ${unresolvedContradictions.length} contradictory merge commit association${unresolvedContradictions.length === 1 ? "" : "s"} (attempt ${attempt}).`);
			const remainingMilliseconds = pollingDeadline - Date.now();
			if (remainingMilliseconds <= 0) break;
			let refresh;
			try {
				refresh = await this.refreshCommitAssociations(request, unresolvedContradictions.map(({ commit }) => commit), commitsById, AbortSignal.timeout(remainingMilliseconds));
			} catch (error) {
				if (error instanceof Error && (error.name === "AbortError" || Date.now() >= pollingDeadline)) {
					this.logger.warning(`GitHub commit association polling exceeded the ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3}-second limit. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`);
					return false;
				}
				throw error;
			}
			if (refresh.missingNodeIds.length > 0) {
				this.logger.warning(`GitHub omitted ${refresh.missingNodeIds.length} contradictory merge commit${refresh.missingNodeIds.length === 1 ? "" : "s"} from the association response. Release Drafter cannot continue polling safely.`);
				return false;
			}
			this.logger.debug(`Association refresh found ${refresh.newlyAssociatedCount} newly associated commit${refresh.newlyAssociatedCount === 1 ? "" : "s"}.`);
			if (contradictoryAssociations.every(hasExpectedPullRequestAssociation)) {
				const unresolvedSiblingCandidates = [...commitsById.values()].filter((commit) => !hasPullRequestAssociation(commit));
				this.logger.info(`GitHub's delayed merge commit association became available after ${attempt} refresh attempt${attempt === 1 ? "" : "s"}.`);
				if (unresolvedSiblingCandidates.length > 0) {
					if (!await this.performFinalAssociationRefresh({
						params: request,
						commits: unresolvedSiblingCandidates,
						commitsById,
						reason: "The contradictory merge commit association is now available."
					})) return false;
				}
				this.logger.info("GitHub commit association polling settled. Remaining empty associations will be classified as unassociated commits.");
				return true;
			}
			if (attempt < ASSOCIATION_POLL_ATTEMPTS) {
				const delayMilliseconds = Math.min(ASSOCIATION_POLL_INTERVAL_MS, Math.max(0, pollingDeadline - Date.now()));
				if (delayMilliseconds === 0) break;
				this.logger.debug(`Merge commit associations are still delayed; retrying in ${delayMilliseconds / 1e3} seconds.`);
				await sleep(delayMilliseconds);
			}
		}
		this.logger.warning(`GitHub still returned contradictory pull request data after ${ASSOCIATION_POLL_TIMEOUT_MS / 1e3} seconds. Release Drafter will leave commits with empty associations unresolved and omit them to prevent duplicate release entries.`);
		return false;
	}
	async refreshCommitAssociations(params, commits, commitsById, signal) {
		let newlyAssociatedCount = 0;
		const nodeIds = commits.flatMap((commit) => commit.id ? [commit.id] : []);
		const returnedNodeIds = /* @__PURE__ */ new Set();
		for (let offset = 0; offset < nodeIds.length; offset += ASSOCIATION_POLL_BATCH_SIZE) {
			const ids = nodeIds.slice(offset, offset + ASSOCIATION_POLL_BATCH_SIZE);
			const data = await this.graphql(PollCommitAssociationsDocument.toString(), {
				ids,
				withPullRequestBody: params.pullRequestFields.body,
				withPullRequestURL: params.pullRequestFields.url,
				withBaseRefName: params.pullRequestFields.baseRefName,
				withHeadRefName: params.pullRequestFields.headRefName,
				...signal ? { request: { signal } } : {}
			});
			for (const refreshedCommit of data.nodes ?? []) {
				if (!refreshedCommit?.id) continue;
				returnedNodeIds.add(refreshedCommit.id);
				const commit = commitsById.get(refreshedCommit.id);
				if (!commit || !refreshedCommit.associatedPullRequests) continue;
				const wasUnassociated = !hasPullRequestAssociation(commit);
				commit.associatedPullRequests = refreshedCommit.associatedPullRequests;
				if (wasUnassociated && hasPullRequestAssociation(commit)) newlyAssociatedCount += 1;
			}
		}
		return {
			newlyAssociatedCount,
			missingNodeIds: nodeIds.filter((nodeId) => !returnedNodeIds.has(nodeId))
		};
	}
	backfillRecentPullRequestAssociations(commitsByOid, pullRequests) {
		const pullRequestsByMergeOid = /* @__PURE__ */ new Map();
		for (const pullRequest of pullRequests) {
			const mergeCommitOid = pullRequest.mergeCommit?.oid;
			if (!mergeCommitOid) continue;
			const existing = pullRequestsByMergeOid.get(mergeCommitOid) ?? [];
			existing.push(pullRequest);
			pullRequestsByMergeOid.set(mergeCommitOid, existing);
		}
		for (const [mergeCommitOid, matchingPullRequests] of pullRequestsByMergeOid) {
			const commit = commitsByOid.get(mergeCommitOid);
			if (!commit || hasPullRequestAssociation(commit)) continue;
			commit.associatedPullRequests = {
				totalCount: matchingPullRequests.length,
				nodes: matchingPullRequests
			};
		}
	}
	async loadChangedFiles(repository, pullRequests) {
		const entries = await mapConcurrent(pullRequests, this.changedFilesConcurrency, async (pullRequest) => {
			try {
				const paths = await this.findPullRequestChangedFiles({
					repository,
					number: pullRequest.number
				});
				return [`${repository.owner}/${repository.name}#${pullRequest.number}`, paths];
			} catch (error) {
				throw new Error(`Failed to list changed files for pull request #${pullRequest.number}.`, { cause: error });
			}
		});
		return new Map(entries);
	}
	async findPullRequestChangedFiles(params) {
		const paths = [];
		let cursor = null;
		let shouldContinue = true;
		while (shouldContinue) {
			const files = (await this.graphql(FindPullRequestChangedFilesDocument.toString(), {
				name: params.repository.name,
				owner: params.repository.owner,
				number: params.number,
				cursor
			})).repository?.pullRequest?.files;
			if (!files) throw new Error("Query returned no pull request file connection");
			paths.push(...(files.nodes ?? []).flatMap((file) => file?.path ? [file.path] : []));
			if (files.pageInfo.hasNextPage && !files.pageInfo.endCursor) throw new Error("Query returned no end cursor for the next pull request file page");
			cursor = files.pageInfo.endCursor ?? null;
			shouldContinue = files.pageInfo.hasNextPage && Boolean(cursor);
		}
		return paths;
	}
	async getPullRequest({ repository, number }) {
		const response = await this.octokit.request("GET /repos/{owner}/{repo}/pulls/{pull_number}", {
			owner: repository.owner,
			repo: repository.name,
			pull_number: number
		});
		const title = response.data.title?.trim();
		const baseRefName = response.data.base?.ref?.trim();
		if (!title) throw new Error(`Pull request #${number} returned a blank title`);
		if (!baseRefName) throw new Error(`Pull request #${number} returned a blank base branch`);
		return {
			number,
			title,
			baseRefName,
			labels: response.data.labels.flatMap((label) => typeof label === "string" ? label ? [label] : [] : label.name ? [label.name] : [])
		};
	}
	async findNewContributorLogins(repository, pullRequests) {
		const firstMergedAtByLogin = /* @__PURE__ */ new Map();
		for (const pullRequest of pullRequests) {
			if (pullRequest.author?.__typename !== "User" || !pullRequest.mergedAt) continue;
			const previous = firstMergedAtByLogin.get(pullRequest.author.login);
			if (!previous || pullRequest.mergedAt < previous) firstMergedAtByLogin.set(pullRequest.author.login, pullRequest.mergedAt);
		}
		const candidates = [...firstMergedAtByLogin];
		const chunks = Array.from({ length: Math.ceil(candidates.length / 20) }, (_, index) => candidates.slice(index * 20, index * 20 + 20));
		const results = await mapConcurrent(chunks, this.contributorConcurrency, async (chunk) => {
			const variables = Object.fromEntries(chunk.map(([login, mergedAt], index) => [`query${index}`, `repo:${repository.owner}/${repository.name} is:pr is:merged author:${login} merged:<${mergedAt}`]));
			const data = await this.graphql(`query findPreviousContributions(${chunk.map((_, index) => `$query${index}: String!`).join(", ")}) {
          ${chunk.map((_, index) => `author${index}: search(query: $query${index}, type: ISSUE, first: 1) { issueCount }`).join("\n")}
        }`, variables);
			return chunk.flatMap(([login], index) => data[`author${index}`]?.issueCount === 0 ? [login] : []);
		});
		return new Set(results.flat());
	}
	/**
	* Checks only proven direct commits with linked users and dates, using each
	* login's earliest commit as the cutoff. Prior merged PRs and commits reachable
	* from the base disqualify candidates; limits and failed checks omit them.
	*/
	async findNewCommitContributors(params, commits) {
		const earliestCommitByLogin = /* @__PURE__ */ new Map();
		for (const commit of commits) {
			if (commit.associationStatus !== "unassociated" || !commit.author?.login || !commit.committedAt) continue;
			const previous = earliestCommitByLogin.get(commit.author.login);
			if (!previous || commit.committedAt < previous) earliestCommitByLogin.set(commit.author.login, commit.committedAt);
		}
		const noPriorPullRequest = await this.findNewContributorLogins(params.repository, [...earliestCommitByLogin].map(([login, committedAt]) => ({
			number: 0,
			title: "",
			mergedAt: committedAt,
			author: {
				__typename: "User",
				login
			}
		})));
		const candidates = [...noPriorPullRequest].slice(0, params.historyLimit);
		if (noPriorPullRequest.size > candidates.length) this.logger.warning(`Skipped new-contributor checks for ${noPriorPullRequest.size - candidates.length} direct commit authors beyond the history-limit of ${params.historyLimit}.`);
		return (await mapConcurrent(candidates, this.contributorConcurrency, async (login) => {
			try {
				return (await this.octokit.request("GET /repos/{owner}/{repo}/commits", {
					owner: params.repository.owner,
					repo: params.repository.name,
					sha: params.comparison.baseRef,
					author: login,
					per_page: 1
				})).data.length === 0 ? { login } : void 0;
			} catch (error) {
				this.logger.warning(`Could not determine whether ${login} is a new commit contributor. The contributor will not be labeled new. ${error instanceof Error ? error.message : String(error)}`);
				return;
			}
		})).filter((author) => author !== void 0);
	}
	async resolveCommitish({ repository, commitish }) {
		if (commitish.startsWith("refs/heads/")) return commitish.replace(/^refs\/heads\//, "");
		if (commitish.startsWith("refs/tags/")) try {
			return await this.resolveObject(repository, `${commitish}^{commit}`);
		} catch {
			this.logger.warning(`GitHub could not resolve ${commitish} to a commit SHA. Release Drafter will use the default branch.`);
			return "";
		}
		if (commitish.startsWith("refs/pull/")) {
			const match = /^refs\/pull\/(\d+)\/(head|merge)$/.exec(commitish);
			if (!match) {
				this.logger.warning(`${commitish} is not a supported pull request ref. Release Drafter will use the default branch.`);
				return "";
			}
			try {
				const pullRequest = (await this.graphql(ResolvePullRequestCommitishDocument.toString(), {
					name: repository.name,
					owner: repository.owner,
					number: Number(match[1])
				})).repository?.pullRequest;
				const oid = match[2] === "head" ? pullRequest?.headRefOid : pullRequest?.potentialMergeCommit?.oid ?? pullRequest?.mergeCommit?.oid;
				if (!oid) throw new Error(`Pull request #${match[1]} does not have a ${match[2]} commit`);
				return oid;
			} catch {
				this.logger.warning(`GitHub could not resolve ${commitish} to a commit SHA. Release Drafter will use the default branch.`);
				return "";
			}
		}
		return commitish;
	}
	async resolveObject(repository, expression) {
		const data = await this.graphql(ResolveCommitishDocument.toString(), {
			name: repository.name,
			owner: repository.owner,
			expression
		});
		if (data.repository?.object?.__typename !== "Commit" || !data.repository.object.oid) throw new Error(`${expression} does not point to a commit`);
		return data.repository.object.oid;
	}
	async createRelease({ repository, payload }) {
		const response = await this.octokit.request("POST /repos/{owner}/{repo}/releases", {
			owner: repository.owner,
			repo: repository.name,
			body: payload.body,
			draft: payload.draft,
			prerelease: payload.prerelease,
			make_latest: this.toMakeLatest(payload),
			name: payload.name,
			tag_name: payload.tag,
			target_commitish: payload.targetCommitish
		});
		return normalizeRelease(response.data);
	}
	async updateRelease({ repository, release, payload }) {
		const response = await this.octokit.request("PATCH /repos/{owner}/{repo}/releases/{release_id}", {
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
		});
		return normalizeRelease(response.data);
	}
	toMakeLatest(payload) {
		if (payload.prerelease) return "false";
		if (payload.makeLatest === "legacy") return "legacy";
		return payload.makeLatest ? "true" : "false";
	}
	async getRepositoryConfig({ repository, path, ref }) {
		const target = `${repository.owner}/${repository.name}:${path}${ref ? `@${ref}` : ""}`;
		const canonicalRef = ref?.replace(/^refs\/heads\//, "");
		const fetchConfig = () => this.octokit.request("GET /repos/{owner}/{repo}/contents/{path}", {
			owner: repository.owner,
			repo: repository.name,
			path,
			...canonicalRef ? { ref: canonicalRef } : {},
			mediaType: { format: "raw" }
		});
		let response;
		try {
			response = await fetchConfig();
		} catch (error) {
			if (typeof error === "object" && error !== null && "status" in error && error.status === 404) throw new Error(`Config file not found with error 404. (target: ${target})`);
			throw new Error(`Failed to fetch config from repo: ${error.message}`);
		}
		if (response.data == null) throw new Error(`Fetched content is null, expected a file. (target: ${target})`);
		if (Array.isArray(response.data)) throw new Error(`Fetched content is a directory (array), expected a file. (target: ${target})`);
		const contentType = response.headers?.["content-type"];
		const isContentObject = typeof response.data === "object" && response.data !== null && !Array.isArray(response.data) && "content" in response.data;
		if (contentType && !contentType.startsWith("application/vnd.github.v3.raw") && !contentType.startsWith("text/plain") && !isContentObject) throw new Error(`Fetched content has wrong content-type (${contentType}), expected a raw file. (target: ${target})`);
		if (typeof response.data === "string") {
			if (contentType && !contentType.startsWith("application/vnd.github.v3.raw") && !contentType.startsWith("text/plain")) throw new Error(`Fetched content has wrong content-type (${contentType}), expected a raw file. (target: ${target})`);
			return response.data;
		}
		if ("type" in response.data && response.data.type !== "file") throw new Error(`Fetched content has wrong type (${response.data.type}), expected a file. (target: ${target})`);
		if ("content" in response.data && typeof response.data.content === "string") return Buffer.from(response.data.content, response.data.encoding === "base64" ? "base64" : "utf8").toString("utf8");
		throw new Error(`Fetched content is not a string. (target: ${target})`);
	}
};
var createGitHubAdapter = (options) => new GitHubAdapter(options);
// packages/gh-actions/src/common/github-fetch.ts
var PROXY_ENV_VARS = [
	"HTTP_PROXY",
	"http_proxy",
	"HTTPS_PROXY",
	"https_proxy"
];
var hasProxyEnvVar = (env) => PROXY_ENV_VARS.some((name) => Boolean(env[name]?.trim()));
var hasNodeEnvProxyEnabled = (env, execArgv) => env.NODE_USE_ENV_PROXY === "1" || execArgv.includes("--use-env-proxy") || /(?:^|\s)--use-env-proxy(?:\s|$)/.test(env.NODE_OPTIONS ?? "");
var hasWarnedAboutProxy = false;
/** Warn once when proxy env vars are configured without Node 24 env proxy support. */
var warnIfEnvProxyDisabled = (env = process$1.env, execArgv = process$1.execArgv) => {
	if (hasWarnedAboutProxy) return;
	if (!hasProxyEnvVar(env) || hasNodeEnvProxyEnabled(env, execArgv)) return;
	hasWarnedAboutProxy = true;
	warning("Proxy environment variables (HTTP_PROXY/HTTPS_PROXY) are set, but NODE_USE_ENV_PROXY is not enabled. Set NODE_USE_ENV_PROXY=1 in your workflow env or self-hosted runner .env file so Node.js routes GitHub API requests through the proxy.");
};
// packages/gh-actions/src/common/github.ts
var actionLogger = {
	debug,
	info,
	warning,
	error
};
var getRepository = () => ({
	owner: context.repo.owner,
	name: context.repo.repo,
	serverUrl: process$1.env.GITHUB_SERVER_URL ?? "https://github.com"
});
var getGitHubAdapterOptions = (token, octokit) => {
	if (!octokit) warnIfEnvProxyDisabled(process$1.env);
	return {
		token,
		serverUrl: process$1.env.GITHUB_SERVER_URL,
		apiUrl: process$1.env.GITHUB_API_URL,
		graphqlUrl: process$1.env.GITHUB_GRAPHQL_URL,
		logger: actionLogger,
		octokit
	};
};
var defaultAdapter;
var getGitHubAdapter = (token, octokit, factory = createGitHubAdapter) => {
	if (octokit || factory !== createGitHubAdapter) return factory(getGitHubAdapterOptions(token, octokit));
	if (defaultAdapter?.token !== token) defaultAdapter = {
		token,
		adapter: factory(getGitHubAdapterOptions(token))
	};
	return defaultAdapter.adapter;
};
// packages/gh-actions/src/common/action-contract.ts
/** Define every action input name exactly once and require complete coverage. */
var defineActionInputNames = () => (names, ..._missing) => names;
/** Read the inputs declared by an action contract, omitting unset values. */
var readActionInputs = (names) => {
	const inputs = {};
	for (const name of names) {
		const value = getInput(name);
		if (value) inputs[name] = value;
	}
	return inputs;
};
/** Write every defined output through the names declared by the contract. */
var writeActionOutputs = (names, values) => {
	for (const name of names) {
		const value = values[name];
		if (value !== void 0) setOutput(name, value);
	}
};
// \0~arktype/intersectionva77sf1b4nkwe
var intersectionva77sf1b4nkweAllows = (data, ctx) => {
	if (!(typeof data === "string")) return !failsWith(ctx, data, "domain", "a string", "Unable to find a token. Please see input 'token'.");
	return data.length >= 1 || !failsWith(ctx, data, "minLength", "non-empty", "Unable to find a token. Please see input 'token'.");
};
// \0~arktype/expression1gjisfn1fy0h5o
var expression1gjisfn1fy0h5o = () => {
	return "string >= 1";
};
// \0~arktype/jsonl5dixm0iqn8g0
var jsonl5dixm0iqn8g0 = /* @__PURE__ */ (() => deepFreeze({ "message": "Unable to find a token. Please see input 'token'." }))();
// \0~arktype/json1gpdfuj02z1crc
var json1gpdfuj02z1crc = /* @__PURE__ */ (() => deepFreeze({
	"domain": {
		"domain": "string",
		"meta": jsonl5dixm0iqn8g0
	},
	"minLength": {
		"rule": 1,
		"meta": jsonl5dixm0iqn8g0
	},
	"meta": jsonl5dixm0iqn8g0
}))();
// \0~arktype/create13knf7l0rdv2g1
var create13knf7l0rdv2g1 = (allows, attributes) => {
	const validator = (data, pipedFromCtx, onFail) => allows(data) ? data : unreadErrors(allows, data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail);
	validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault);
	own(validator, attributes);
	validator.allows = allows;
	return validator;
};
// \0~arktype/14clukg05yuzns
var created0 = /* @__PURE__ */ (() => {
	const jsonSchema0 = () => ({
		"$schema": "https://json-schema.org/draft/2020-12/schema",
		"type": "string",
		"minLength": 1
	});
	return create13knf7l0rdv2g1(intersectionva77sf1b4nkweAllows, {
		expression: expression1gjisfn1fy0h5o(),
		description: "a string and non-empty",
		json: json1gpdfuj02z1crc,
		toJSON: () => json1gpdfuj02z1crc,
		toJsonSchema: bakedJsonSchema(jsonSchema0, [
			jsonSchema0,
			0,
			0
		], 1)
	});
})();
// packages/gh-actions/src/common/shared-input.schema.ts
/**
* Resolves the GitHub token from the explicit action input or `GITHUB_TOKEN`,
* propagating an explicit input to `process.env.GITHUB_TOKEN` when unset.
*/
var resolveActionToken = (inputs) => {
	const token = inputs.token || process$1.env.GITHUB_TOKEN || "";
	if (token && !process$1.env.GITHUB_TOKEN) process$1.env.GITHUB_TOKEN = token;
	return {
		...inputs,
		token
	};
};
/** Input fields shared across all GitHub Actions entrypoints. */
var sharedActionInputDefinition = {
	"config-name": "string = 'release-drafter.yml'",
	token: created0
};
// packages/gh-actions/src/common/config/config-error.ts
var describeConfigTarget = (target) => `${target.scheme}:${target.filepath}${target.repo ? ` (${target.repo.owner}/${target.repo.repo}${target.ref ? `@${target.ref}` : ""})` : ""}`;
/** Carries source locations without attaching external config to local files. */
var ConfigError = class extends Error {
	targets;
	position;
	constructor(message, targets, position, options) {
		super(message, options);
		this.targets = targets;
		this.position = position;
		this.name = "ConfigError";
	}
	/** Only annotate a single local source or one at the PR head being checked. */
	annotation(repo, headRef) {
		const target = this.targets.length === 1 ? this.targets[0] : void 0;
		const isLocal = target && (target.scheme === "file" || target.repo.owner === repo.owner && target.repo.repo === repo.repo && target.ref === headRef);
		return {
			title: "Invalid Release Drafter configuration",
			...isLocal ? { file: target.filepath } : {},
			...isLocal && this.position ? {
				startLine: this.position.line,
				startColumn: this.position.col
			} : {}
		};
	}
};
// packages/gh-actions/src/common/config/get-config-file-from-fs.ts
var getConfigFileFromFs = (normalizedFilepath) => {
	if (isAbsolute(normalizedFilepath)) throw new Error(`Absolute paths are not supported for config file path: ${normalizedFilepath}`);
	if (!process$1.env.GITHUB_WORKSPACE) throw new Error(`env GITHUB_WORKSPACE is not set. Cannot resolve local repo path.`);
	const repoRoot = process$1.env.GITHUB_WORKSPACE;
	const configPath = path.join(repoRoot, normalizedFilepath);
	info(`Looking for config locally at ${configPath}...`);
	if (!existsSync(repoRoot)) throw new Error(`Root repo path does not exist: ${repoRoot}`);
	if (!existsSync(configPath)) throw new Error(`Config file not found: ${configPath}. Did you clone your sources ? (ex: using @actions/checkout)`);
	info(`Loading from file: ${configPath}`);
	return readFileSync(configPath, "utf8");
};
// packages/gh-actions/src/common/config/get-config-file-from-repo.ts
var getConfigFileFromRepo = async (configTarget, token = process$1.env.GITHUB_TOKEN ?? "") => getGitHubAdapter(token).getRepositoryConfig({
	repository: {
		owner: configTarget.repo.owner,
		name: configTarget.repo.repo,
		serverUrl: process$1.env.GITHUB_SERVER_URL ?? "https://github.com"
	},
	path: configTarget.filepath,
	ref: configTarget.ref
});
// packages/gh-actions/src/common/config/index.ts
var toActionConfigTarget = (target) => ({
	scheme: target.scheme,
	filepath: target.path,
	ref: target.ref,
	repo: {
		owner: target.repository.owner,
		repo: target.repository.name
	}
});
var readWorkspaceConfigFile = async (configPath, workspaceRoot) => {
	const relativePath = workspaceRoot ? path.relative(workspaceRoot, configPath) : configPath;
	return {
		contents: getConfigFileFromFs(relativePath),
		canonicalCwd: workspaceRoot,
		canonicalPath: path.join(workspaceRoot, relativePath)
	};
};
/**
* Loads configuration from one or multiple files and resolves with
* the combined configuration as well as the list of contexts the configuration
* was loaded from
*/
async function composeConfigGet(configFilename, currentContext, token) {
	debug(`composeConfigGet: Starting config composition with filename: ${configFilename}`);
	debug(`composeConfigGet: Current context - repo: ${currentContext.repo.owner}/${currentContext.repo.repo}, ref: ${currentContext.ref}`);
	const serverUrl = process$1.env.GITHUB_SERVER_URL ?? "https://github.com";
	try {
		const { config, files } = await loadConfigChain({
			target: configFilename,
			repository: {
				owner: currentContext.repo.owner,
				name: currentContext.repo.repo,
				serverUrl
			},
			ref: currentContext.ref,
			cwd: process$1.env.GITHUB_WORKSPACE ?? "",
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
		});
		const contexts = files.map((file) => toActionConfigTarget(file.target));
		debug(`composeConfigGet: Resolved ${contexts.length} context(s)`);
		contexts.forEach((ctx, idx) => {
			debug(`composeConfigGet: Context[${idx}] - scheme: ${ctx.scheme}, filepath: ${ctx.filepath}${ctx.repo ? `, repo: ${ctx.repo.owner}/${ctx.repo.repo}` : ""}`);
		});
		debug(`composeConfigGet: Config composition complete with ${Object.keys(config).length} keys`);
		return {
			contexts,
			config
		};
	} catch (error) {
		if (error instanceof ConfigLoadError) {
			const targets = error.targets.map(toActionConfigTarget);
			const detail = error.detail ?? error.message;
			if (error.kind === "read-local") throw new Error(`Local load failed. ${detail}`, { cause: error.cause });
			if (error.kind === "read-repo") throw new Error(`Repo load failed. ${detail}`, { cause: error.cause });
			if (error.kind === "syntax" || error.kind === "envelope" || error.kind === "unsafe-key") {
				const source = targets.length > 0 ? targets.map(describeConfigTarget).join(", ") : configFilename;
				throw new ConfigError(`Invalid config in ${source}:\n${detail}`, targets, error.position, { cause: error.cause ?? error });
			}
		}
		throw error;
	}
}
export { freeze as $, union1k1fv9g0ordwelApply as A, assign as B, commonConfigDefinition as C, transformsValid as Ct, hole1rmk9hu1qbyv9h as D, info as Dt, create1qlp00v14uo0jp as E, error as Et, union70lvwf156dqqyNode as F, contextualValidatorPrototype as G, checkFacts as H, union70lvwf156dqqyTransform as I, failsBranches as J, describeShape as K, unionmzsp1a11bklze as L, union70lvwf156dqqy as M, union70lvwf156dqqyAllows as N, union1k1fv9g0ordwel as O, setFailed as Ot, union70lvwf156dqqyApply as P, failsWith as Q, emptyCollectionDefaults as R, booleanOrStringBoolSchema as S, transformedInApply as St, held as T, context as Tt, checkHeld as U, checkDigest as V, checkInput as W, failsKeyWith as X, failsIn as Y, failsListed as Z, apply1v5ctub0djtycx as _, runtimeConfig as _t, sharedActionInputDefinition as a, Issues as at, intersection5et56k08qt8is as b, silentCtx as bt, readActionInputs as c, Traversal as ct, getGitHubAdapter as d, copyOf as dt, internIn as et, getRepository as f, describePredicate as ft, createg8kf581qpoa61 as g, missingTextOf as gt, escapeStringRegexp as h, listedIssue as ht, resolveActionToken as i, unreadErrors as it, union1k1fv9g0ordwelTransform as j, union1k1fv9g0ordwelAllows as k, writeActionOutputs as l, addMorphErrs as lt, stringToRegex as m, keepOwn as mt, ConfigError as n, type as nt, intersectionva77sf1b4nkweAllows as o, ThrownIssues as ot, noopLogger as p, failsVal as pt, failsAt as q, describeConfigTarget as r, unfrozenMeta as rt, defineActionInputNames as s, TransformErrors as st, composeConfigGet as t, siteOf as tt, actionLogger as u, computeDefaultValueMorph as ut, intersectionovbqhc0t5nbks as v, setOwnValue as vt, plainObject as w, createPathMatcher as wt, intersection5et56k08qt8isAllows as x, throwOnDefault as xt, intersectionovbqhc0t5nbksAllows as y, setPrototypeOf as yt, applyNodeErrors as z };
