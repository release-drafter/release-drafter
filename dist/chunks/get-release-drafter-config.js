import * as os from "node:os";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import path, { dirname, isAbsolute, posix, relative, resolve, sep as sep$1 } from "node:path";
import { constants, existsSync, readFileSync } from "node:fs";
import process$1 from "node:process";
// node_modules/@actions/core/lib/utils.js
function toCommandValue(input) {
	return input == null ? "" : typeof input == "string" || input instanceof String ? input : JSON.stringify(input);
}
function toCommandProperties(annotationProperties) {
	return Object.keys(annotationProperties).length ? {
		title: annotationProperties.title,
		file: annotationProperties.file,
		line: annotationProperties.startLine,
		endLine: annotationProperties.endLine,
		col: annotationProperties.startColumn,
		endColumn: annotationProperties.endColumn
	} : {};
}
// node_modules/@actions/core/lib/command.js
function issueCommand(command, properties, message) {
	let cmd = new Command(command, properties, message);
	process.stdout.write(cmd.toString() + os.EOL);
}
var CMD_STRING = "::", Command = class {
	constructor(command, properties, message) {
		command ||= "missing.command", this.command = command, this.properties = properties, this.message = message;
	}
	toString() {
		let cmdStr = CMD_STRING + this.command;
		if (this.properties && Object.keys(this.properties).length > 0) {
			cmdStr += " ";
			let first = !0;
			for (let key in this.properties) if (this.properties.hasOwnProperty(key)) {
				let val = this.properties[key];
				val && (first ? first = !1 : cmdStr += ",", cmdStr += `${key}=${escapeProperty(val)}`);
			}
		}
		return cmdStr += `${CMD_STRING}${escapeData(this.message)}`;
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
	let filePath = process.env[`GITHUB_${command}`];
	if (!filePath) throw Error(`Unable to find environment variable for file command ${command}`);
	if (!fs.existsSync(filePath)) throw Error(`Missing file at path: ${filePath}`);
	fs.appendFileSync(filePath, `${toCommandValue(message)}${os.EOL}`, { encoding: "utf8" });
}
function prepareKeyValueMessage(key, value) {
	let delimiter = `ghadelimiter_${crypto.randomUUID()}`, convertedValue = toCommandValue(value);
	if (key.includes(delimiter)) throw Error(`Unexpected input: name should not contain the delimiter "${delimiter}"`);
	if (convertedValue.includes(delimiter)) throw Error(`Unexpected input: value should not contain the delimiter "${delimiter}"`);
	return `${key}<<${delimiter}${os.EOL}${convertedValue}${os.EOL}${delimiter}`;
}
var ExitCode;
{
	let ___0 = ExitCode ||= {};
	___0[___0.Success = 0] = "Success", ___0[___0.Failure = 1] = "Failure";
}
function getInput(name, options) {
	let val = process.env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] || "";
	if (options && options.required && !val) throw Error(`Input required and not supplied: ${name}`);
	return options && options.trimWhitespace === !1 ? val : val.trim();
}
function setOutput(name, value) {
	if (process.env.GITHUB_OUTPUT) return issueFileCommand("OUTPUT", prepareKeyValueMessage(name, value));
	process.stdout.write(os.EOL), issueCommand("set-output", { name }, toCommandValue(value));
}
function setFailed(message) {
	process.exitCode = ExitCode.Failure, error(message);
}
function debug(message) {
	issueCommand("debug", {}, message);
}
function error(message, properties = {}) {
	issueCommand("error", toCommandProperties(properties), message instanceof Error ? message.toString() : message);
}
function warning(message, properties = {}) {
	issueCommand("warning", toCommandProperties(properties), message instanceof Error ? message.toString() : message);
}
function info(message) {
	process.stdout.write(message + os.EOL);
}
// packages/core/src/errors.ts
var formatErrorMessage = (error) => error instanceof Error ? error.message : String(error), regexLiteral = /^\/.+\/[AJUXgimsuxy]*$/, supportedFlags = new Set("gimsuy"), parseRegexLiteral = (value) => {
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
}, e = (e, r, i) => {
	let a = e instanceof RegExp ? t(e, i) : e, o = r instanceof RegExp ? t(r, i) : r, s = a !== null && o != null && n(a, o, i);
	return s && {
		start: s[0],
		end: s[1],
		pre: i.slice(0, s[0]),
		body: i.slice(s[0] + a.length, s[1]),
		post: i.slice(s[1] + o.length)
	};
}, t = (e, t) => {
	let n = t.match(e);
	return n ? n[0] : null;
}, n = (e, t, n) => {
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
}, r = "\0SLASH" + Math.random() + "\0", i = "\0OPEN" + Math.random() + "\0", a = "\0CLOSE" + Math.random() + "\0", o = "\0COMMA" + Math.random() + "\0", s = "\0PERIOD" + Math.random() + "\0", c = new RegExp(r, "g"), l = new RegExp(i, "g"), u = new RegExp(a, "g"), d = new RegExp(o, "g"), f = new RegExp(s, "g"), p = /\\\\/g, m = /\\{/g, h = /\\}/g, g = /\\,/g, _ = /\\\./g;
function v(e) {
	return isNaN(e) ? e.charCodeAt(0) : parseInt(e, 10);
}
function y(e) {
	return e.replace(c, "\\").replace(l, "{").replace(u, "}").replace(d, ",").replace(f, ".");
}
function ee(e, t) {
	for (let n = 0; n < t.length; n++) e.push(t[n]);
}
function te(t) {
	let n = [], r = "";
	for (;;) {
		let i = e("{", "}", t);
		if (!i) {
			let e = t.split(",");
			return e[0] = r + e[0], ee(n, e), n;
		}
		let { pre: a, body: o, post: s } = i, c = a.split(",");
		if (c[0] = r + c[0], c[c.length - 1] += "{" + o + "}", !s.length) return ee(n, c), n;
		r = c.pop(), ee(n, c), t = s;
	}
}
function ne(e, t = {}) {
	if (!e) return [];
	let { max: n = 1e5, maxLength: c = 4e6, maxDepth: l = 1e3, maxRewrites: u = 1e3 } = t;
	return e.slice(0, 2) === "{}" && (e = "\\{\\}" + e.slice(2)), x(e.replace(p, r).replace(m, i).replace(h, a).replace(g, o).replace(_, s), n, c, l, 0, u, !0).map(y);
}
function re(e) {
	return "{" + e + "}";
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
	if (i[0] === void 0 || i[1] === void 0) return a;
	let o = v(i[0]), s = v(i[1]), c = Math.max(i[0].length, i[1].length), l = i.length === 3 && i[2] !== void 0 ? Math.max(Math.abs(v(i[2])), 1) : 1, u = ae;
	s < o && (l *= -1, u = oe);
	let d = i.some(ie), f = 0;
	for (let e = o; u(e, s) && a.length < n; e += l) {
		let n;
		if (t) (n = String.fromCharCode(e)) === "\\" && (n = "");
		else if (n = String(e), d) {
			let t = c - n.length;
			if (t > 0) {
				let r = Array(t + 1).join("0");
				n = e < 0 ? "-" + r + n.slice(1) : r + n;
			}
		}
		if (f + n.length > r) break;
		a.push(n), f += n.length;
	}
	return a;
}
function x(t, n, r, i, o, s, c) {
	if (o > i) return [t];
	let l = [""], u = 0, d = !1, f = !0;
	for (;;) {
		let p = e("{", "}", t);
		if (!p) return b(l, t, [""], n, r, d);
		let m = p.pre;
		if (/\$$/.test(m)) {
			if (l = b(l, m + "{" + p.body + "}", [""], n, r, d && !p.post.length), f = !1, !p.post.length) break;
			t = p.post;
			continue;
		}
		let h = /^-?\d+\.\.-?\d+(?:\.\.-?\d+)?$/.test(p.body), g = /^[a-zA-Z]\.\.[a-zA-Z](?:\.\.-?\d+)?$/.test(p.body), _ = h || g, v = p.body.indexOf(",") >= 0, y;
		if (!_ && !v) {
			if (u < s && p.post.match(/,(?!,).*\}/)) {
				u++, t = p.pre + "{" + p.body + a + p.post, c = !0;
				continue;
			}
			return b(l, m + "{" + p.body + "}" + p.post, [""], n, r, d);
		}
		if (f &&= (d = c && !_, !1), _) y = se(p.body, g, n, r);
		else {
			let e = te(p.body);
			if (e.length === 1 && e[0] !== void 0 && (e = x(e[0], n, r, i, o + 1, s, !1).map(re), e.length === 1)) {
				if (l = b(l, m + e[0], [""], n, r, d && !p.post.length), !p.post.length) break;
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
	t: "lit",
	ch: String(e)
} : {
	t: "class",
	re: RegExp(`^[${e}-${t}]$`)
}, ce = (e, t) => t.map((t) => [S(e, e), ...t]), C = (e, t) => {
	let n = 0;
	for (; n < e.length && e[n] === t[n];) n++;
	if (n) {
		let r = Array.from(e.slice(0, n), (e) => S(+e, +e));
		return C(e.slice(n), t.slice(n)).map((e) => [...r, ...e]);
	}
	if (!e) return [[]];
	let r = +e[0], i = +t[0], a = e.slice(1), o = t.slice(1), s = "0".repeat(a.length), c = "9".repeat(a.length), l = [];
	a !== s && l.push(...ce(r++, C(a, c)));
	let u = o === c ? [] : ce(i--, C(s, o));
	return r <= i && l.push([S(r, i), ...Array.from(a, () => S(0, 9))]), l.push(...u), l;
}, le = (e, t, n) => {
	if (n) return C(String(e).padStart(n, "0"), String(t).padStart(n, "0"));
	let r = [];
	for (let n = String(e).length; n <= String(t).length; n++) {
		let i = Math.max(e, n === 1 ? 0 : 10 ** (n - 1)), a = Math.min(t, 10 ** n - 1);
		r.push(...C(String(i), String(a)));
	}
	return r;
}, ue = (e, t) => {
	let n = Number(e), r = Number(t);
	if (!Number.isSafeInteger(n) || !Number.isSafeInteger(r)) return;
	n > r && ([n, r] = [r, n]);
	let i = /^-?0\d/.test(e) || /^-?0\d/.test(t) ? Math.max(e.length, t.length) : 0, a = [];
	if (n < 0) {
		let e = le(Math.max(-r, 1), -n, i && i - 1);
		a.push(...e.map((e) => [{
			t: "lit",
			ch: "-"
		}, ...e]));
	}
	return r >= 0 && a.push(...le(Math.max(n, 0), r, i)), a;
}, de = {
	"[:alnum:]": ["\\p{L}\\p{Nl}\\p{Nd}"],
	"[:alpha:]": ["\\p{L}\\p{Nl}"],
	"[:ascii:]": ["\\x00-\\x7f"],
	"[:blank:]": ["\\p{Zs}\\t"],
	"[:cntrl:]": ["\\p{Cc}"],
	"[:digit:]": ["\\p{Nd}"],
	"[:graph:]": ["\\p{Z}\\p{C}", !0],
	"[:lower:]": ["\\p{Ll}"],
	"[:print:]": ["\\p{C}", !0],
	"[:punct:]": ["\\p{P}\\p{S}"],
	"[:space:]": ["\\p{Z}\\t\\r\\n\\v\\f"],
	"[:upper:]": ["\\p{Lu}"],
	"[:word:]": ["\\p{L}\\p{Nl}\\p{Nd}\\p{Pc}"],
	"[:xdigit:]": ["A-Fa-f0-9"]
}, w = (e) => e.replace(/[[\]\\^-]/g, "\\$&"), T = /$./, et = (e, t, n = !1, r) => {
	let i = (e) => {
		let t = r ? e.normalize(r) : e;
		return [...t].length === 1 ? t : e;
	}, a = t;
	if (e.charAt(a) !== "[") throw Error("not in a brace expression");
	let o = [], s = [], c = a + 1, l = !1, u = !1, d = !1, f = a, p = "";
	e: for (; c < e.length;) {
		let t = String.fromCodePoint(e.codePointAt(c));
		if ((t === "!" || t === "^") && c === a + 1) {
			d = !0, c++;
			continue;
		}
		if (t === "]" && l && !u) {
			f = c + 1;
			break;
		}
		if (l = !0, t === "\\" && !u) {
			u = !0, c++;
			continue;
		}
		if (t === "[" && !u) {
			for (let [t, [n, r]] of Object.entries(de)) if (e.startsWith(t, c)) {
				if (p) return [T, e.length - a];
				c += t.length, r ? s.push(n) : o.push(n);
				continue e;
			}
		}
		u = !1;
		let n = i(t);
		p ? (n.codePointAt(0) > p.codePointAt(0) ? o.push(w(p) + "-" + w(n)) : n === p && o.push(w(n)), p = "", c += t.length) : e.startsWith("-]", c + t.length) ? (o.push(w(n + "-")), c += t.length + 1) : e.startsWith("-", c + t.length) ? (p = n, c += t.length + 1) : (o.push(w(n)), c += t.length);
	}
	if (f < c) return [T, 0];
	if (!o.length && !s.length) return [T, e.length - a];
	let m = "[" + (d ? "^" : "") + o.join("") + "]", h = "[" + (d ? "" : "^") + s.join("") + "]", g = "^" + (o.length && s.length ? "(" + m + "|" + h + ")" : o.length ? m : h);
	return [new RegExp(g, n ? "iu" : "u"), f - a];
}, E = {
	t: "match",
	id: 0
}, D = (e) => ({
	t: "lit",
	ch: e
}), tt = (e) => e.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"), nt = (e) => RegExp(`^${tt(e)}$`, "iu"), O = new Map(), rt = (e) => {
	let t = O.get(e);
	return t || (t = nt(e), O.size >= 1e3 && O.clear(), O.set(e, t)), t;
}, k = (e, t) => {
	if (t === e.ch) return !0;
	if (!e.re) return !1;
	let n = t.charCodeAt(0);
	if (n >= 128) return e.re.test(t);
	let r = e.ascii ??= new Uint8Array(128);
	return r[n] ||= e.re.test(t) ? 1 : 2, r[n] === 1;
}, it = (e, t, n, r, i) => {
	let a = [];
	for (let o = 0; o < e.length;) {
		let s = String.fromCodePoint(e.codePointAt(o));
		if (i) {
			let t = s === "\\" && e.startsWith(i, o + 1) ? 1 : 0;
			if (t || s === i) {
				let n = o + t + i.length, r = e.indexOf(i, n), s = /^(-?\d+)\.\.(-?\d+)$/.exec(e.slice(n, r)), c = r !== -1 && s && ue(s[1], s[2]);
				if (c) {
					a.push({
						t: "ext",
						type: "@",
						alts: c
					}), o = r + i.length;
					continue;
				}
			}
		}
		if (s === "\\") {
			let t = e.codePointAt(o + 1), n = t === void 0 ? s : String.fromCodePoint(t);
			a.push(D(n)), o += 1 + n.length;
		} else {
			if (s === "[") {
				let [n, i] = et(e, o, t, r);
				if (i) {
					a.push({
						t: "class",
						re: n
					}), o += i;
					continue;
				}
			}
			!n && "!?+*@".includes(s) && e[o + 1] === "(" ? (a.push({
				t: "open",
				type: s
			}), o += 2) : (a.push(!n && s === "|" ? { t: "bar" } : !n && s === ")" ? { t: "close" } : s === "*" ? { t: "star" } : s === "?" ? { t: "any" } : D(s)), o += s.length);
		}
	}
	return a;
}, at = (e) => {
	let t = new Map(), n = [];
	return e.forEach((e, r) => {
		e.t === "open" ? n.push(r) : e.t === "close" && n.length && t.set(n.pop(), r);
	}), t;
}, ot = (e, t, n, r, i) => {
	let a = [], o = [a];
	for (let s = n; s < r; s++) {
		let n = e[s], r = t.get(s);
		if (n.t === "open" && r !== void 0) {
			let i = ot(e, t, s + 1, r, !1);
			a.push({
				t: "ext",
				type: n.type,
				alts: i
			}), s = r;
		} else n.t === "bar" && !i ? o.push(a = []) : n.t === "open" ? a.push(D(n.type), D("(")) : n.t === "bar" ? a.push(D("|")) : n.t === "close" ? a.push(D(")")) : a.push(n);
	}
	return o;
}, st = (e, t) => {
	let n = [], r = "", i = () => {
		for (let e of r.normalize(t)) n.push(D(e));
		r = "";
	};
	for (let a of e) a.t === "lit" ? r += a.ch : (i(), n.push(a.t === "ext" ? {
		...a,
		alts: a.alts.map((e) => st(e, t))
	} : a));
	return i(), n;
}, ct = (e, t) => {
	let n = 1, r = (e) => ({
		t: "split",
		id: n++,
		out: e
	}), i = (e, t) => e.reduceRight((e, t) => a(t, e), t), a = (e, a) => {
		switch (e.t) {
			case "lit":
				let r = t ? rt(e.ch) : void 0;
				return {
					t: "lit",
					id: n++,
					ch: e.ch,
					re: r,
					next: a
				};
			case "any":
			case "star": return {
				t: e.t,
				id: n++,
				next: a
			};
			case "class": return {
				t: "class",
				id: n++,
				re: e.re,
				next: a
			};
		}
		let o = (t) => e.alts.map((e) => i(e, t));
		switch (e.type) {
			case "@": return r(o(a));
			case "?": return r([a, ...o(a)]);
			case "!": return {
				t: "neg",
				id: n++,
				sub: r(o(E)),
				next: a
			};
		}
		let s = r([]), c = r(o(s));
		return s.out.push(a, c), e.type === "*" ? s : c;
	};
	return [i(e, E), n];
}, lt = (e) => {
	let t = [], n = new Set(), r = (e) => e.t === "match" ? "match" : String(e.id), i = (e, a) => {
		if (e.t === "match" || n.has(e)) return;
		n.add(e);
		let o = (n) => t.push(`${a}${e.id}: ${n}`);
		switch (e.t) {
			case "split":
				o(`split -> ${e.out.map(r).join(", ")}`);
				for (let t of e.out) i(t, a);
				return;
			case "neg": return o(`!(${r(e.sub)}) -> ${r(e.next)}`), i(e.sub, a + "  "), i(e.next, a);
			case "lit":
				o(`${JSON.stringify(e.ch)} -> ${r(e.next)}`);
				break;
			case "class":
				o(`${e.re} -> ${r(e.next)}`);
				break;
			default: o(`${e.t === "any" ? "?" : "*"} -> ${r(e.next)}`);
		}
		i(e.next, a);
	};
	return i(e, ""), [`start -> ${r(e)}`, ...t].join("\n");
}, ut = class {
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
}, dt = 0, en = 0, A = (e = 1) => {
	if ((dt += e) > en) throw RangeError("pattern is too complex to match");
}, tn = (e, t) => (A(), e.ids.length !== t.ids.length || e.runs.length !== t.runs.length || e.ids.some((e, n) => e !== t.ids[n]) ? !1 : e.runs.every((e) => t.runs.some((t) => t.neg === e.neg && tn(t.state, e.state)))), nn = (e) => ({
	has: new Float64Array(e),
	seen: new Float64Array(e),
	gen: 0
}), j = class {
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
			case "split":
				if (!this.#t(e, t)) return;
				for (let i of t.out) this.add(e, i, n, r);
				return;
			case "neg":
				if (!this.#t(e, t)) return;
				let i = this.state();
				return this.add(i, t.sub, n, !1), this.done(i), this.addRun(e, {
					t: "run",
					neg: t,
					state: i
				}, n, r);
			case "star":
				if (this.restricted(n, r)) return;
				this.#n(e, t) && this.add(e, t.next, n, r);
				return;
			case "match":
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
			case "lit":
				k(a, t) && this.add(i, a.next, n + 1, r);
				break;
			case "any":
				this.restricted(n, r) || this.add(i, a.next, n + 1, r);
				break;
			case "class":
				!this.restricted(n, r) && a.re.test(t) && this.add(i, a.next, n + 1, r);
				break;
			case "star": this.restricted(n, r) || this.add(i, a, n + 1, r);
		}
		if (!this.restricted(n, r)) for (let a of e.runs) {
			if (a.state.dead) {
				this.addRun(i, a, n + 1, r);
				continue;
			}
			let e = this.step(a.state, t, n, !1);
			this.addRun(i, {
				t: "run",
				neg: a.neg,
				state: e
			}, n + 1, r);
		}
		return this.done(i);
	}
}, rn = (e) => {
	A(e.ids.length + 1);
	let t = e.ids.join();
	return e.runs.length ? `${t}|${e.runs.map((e) => `${e.neg.id}(${rn(e.state)})`).sort().join("|")}` : t;
}, an = class {
	#e;
	#t = new Map();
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
			next: new Map()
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
}, on = (e) => {
	let t = [];
	for (let n = e; n.t !== "match"; n = n.next) {
		if (n.t === "split" || n.t === "neg") return;
		t.push(n);
	}
	return t;
}, sn = (e, t, n, r) => {
	let i = e.length - 1;
	for (; i >= 0 && e[i].t !== "star";) i--;
	let a = 0, o = n, s = -1, c = 0;
	for (; o < r;) {
		let n = e[a];
		if (n?.t === "star") {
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
		if (n && (n.t === "any" || n.t === "lit" && k(n, l) || n.t === "class" && n.re.test(l))) a++, o++;
		else {
			if (s === -1) return !1;
			a = s + 1, o = ++c;
		}
	}
	for (; e[a]?.t === "star";) a++;
	return a === e.length;
}, cn = (e) => {
	let t = 0, n = 0;
	for (let r of e) {
		let [e, i] = ln(r);
		t += e, n += i;
	}
	return [t, n];
}, ln = (e) => {
	if (e.t === "star") return [0, 1 / 0];
	if (e.t !== "ext") return [1, 1];
	if (e.type === "!") return [0, 1 / 0];
	let t = e.alts.map(cn), n = Math.min(...t.map((e) => e[0])), r = Math.max(...t.map((e) => e[1])), i = r === 0 ? 0 : 1 / 0;
	return e.type === "@" ? [n, r] : e.type === "?" ? [0, r] : e.type === "*" ? [0, i] : [n, i];
}, un = (e, t, n) => {
	for (let r = 0; r < e.length; r++) if (!k(e[r], t[n + r])) return !1;
	return !0;
}, dn = /[/\ud800-\udfff]/, er = /[\ud800-\udfff]/, M = (e) => er.test(e) ? [...e] : e, tr = (e) => {
	if (e.includes("/")) throw Error("can only match a single path portion, got: " + e);
}, nr = class {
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
		if (e.includes("/")) throw Error("can only match a single path portion, got pattern: " + e);
		this.pattern = e, this.options = t;
		let { nocase: n = !1, noext: r = !1, normalize: i } = t;
		this.#_ = i === !0 ? "NFC" : i || void 0;
		let a = /^[?*+@]\(\)$/.test(e), o = it(e, n, r || a, this.#_, t.rangeMark), [s] = ot(o, at(o), 0, o.length, !0);
		this.#_ && (s = st(s, this.#_));
		let [c, l] = ct(s, n);
		if (this.#e = c, this.#t = l, s.every((e) => e.t === "lit")) this.#i = s.map((e) => e.ch).join(""), this.#a = n;
		else {
			let e = (e) => e.t === "lit" ? n ? {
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
			this.#h = !!(this.#d.length || this.#f.length), n || (this.#p = this.#d.map((e) => e.ch).join(""), this.#m = this.#f.map((e) => e.ch).join("")), this.#s = on(this.#e)?.slice(this.#d.length, -this.#f.length || void 0), this.#c = !!this.#s?.every((e) => e.t === "star" || e.t === "any");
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
		let a = !this.options.dot && e.startsWith(".");
		if (this.#s) {
			if (e === "." || e === ".." || a && !i) return !1;
			if (this.#c) return !0;
			t ??= M(e);
			let n = t.length - this.#f.length;
			return sn(this.#s, t, i, n);
		}
		if (t ??= M(e), dt = 0, en = Math.min(16 * (t.length + 1) * this.#t, 4194304), e === "." || e === "..") {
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
}, N = (e) => {
	if (typeof e != "string") throw TypeError("invalid pattern");
	if (e.length > 65536) throw TypeError("pattern is too long");
}, rr = (e, { windowsPathsNoEscape: t = !1, allowWindowsEscape: n, magicalBraces: r = !1 } = {}) => {
	let i = t || n === !1, a = r ? i ? e.replace(/[?*()[\]{}]/g, "[$&]") : e.replace(/[?*()[\]\\{}]/g, "\\$&") : i ? e.replace(/[?*()[\]]/g, "[$&]") : e.replace(/[?*()[\]\\]/g, "\\$&"), o = a.charAt(0);
	return o === "#" ? (i ? "[#]" : "\\#") + a.slice(1) : o === "!" ? (i ? "@(!)" : "\\!") + a.slice(1) : a;
}, P = (e, { windowsPathsNoEscape: t = !1, allowWindowsEscape: n, magicalBraces: r = !0 } = {}) => {
	let i = t || n === !1;
	return i && e.startsWith("@(!)") ? "!" + P(e.slice(4), {
		windowsPathsNoEscape: i,
		magicalBraces: r
	}) : r ? i ? e.replace(/\[([^/\\])\]/g, "$1") : e.replace(/\\.|\[([^/\\])\]/g, (e, t) => t ?? e).replace(/\\([^/])/g, "$1") : i ? e.replace(/\[([^/\\{}])\]/g, "$1") : e.replace(/\\.|\[([^/\\{}])\]/g, (e, t) => t ?? e).replace(/\\([^/{}])/g, "$1");
}, F = 1e5, I = (e) => Number.isFinite(e) ? e : void 0, L = "allowWindowsEscape", R = (e, t, n) => (N(t), !n?.nocomment && t.charAt(0) === "#" ? !1 : dr(t, n).match(e)), z = new Map(), ir = new Map(), B = 0, V = 0, H = 4096, ar = (e) => {
	let t = 0;
	for (let n of e.globSet) if ((t += n.length + 1) > H) return t;
	let n = 0;
	for (let t of e.globParts) {
		for (let e of t) n += e.length + 1;
		if (n > H) return n;
	}
	return e.pattern.length + Math.max(t, n);
}, or = (e) => e === void 0 ? 0 : e ? 2 : 1, sr = new Map(Object.keys({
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
}).map((e, t) => [e, 24 * 3 ** t])), U = (e) => JSON.stringify(lr(e), (e, t) => typeof t == "string" ? "s" + t : typeof t == "number" && !Number.isFinite(t) ? "n" + t : t), cr = (e) => {
	let t = 0, n = !1;
	for (let r in e) {
		let i = e[r];
		switch (r) {
			case "windowsPathsNoEscape":
				i && (n = !0);
				break;
			case L:
				i === !1 && (n = !0);
				break;
			case "platform": {
				let n = i || W;
				if (n === W) break;
				if (n === "darwin") t += 3;
				else if (n === "win32") t += 6;
				else if (n === "linux") t += 9;
				else return U(e);
				break;
			}
			case "optimizationLevel":
				if (i === void 0) break;
				t += i >= 2 ? 1 : i >= 1 ? 0 : 2;
				break;
			case "braceExpandMax":
				if ((I(i) ?? F) !== F) return U(e);
				break;
			case "maxGlobstarRecursion":
				if ((I(i) ?? 200) !== 200) return U(e);
				break;
			case "normalize":
				if (i !== void 0) return U(e);
				break;
			default: t += (sr.get(r) ?? 0) * or(i);
		}
	}
	return n ? t + 12 : t;
}, lr = (e) => {
	let t = Object.create(null);
	for (let n in e) t[n] = e[n];
	return t;
}, ur = {}, dr = (e, t) => {
	t ||= ur;
	let n = cr(t), r = z.get(n)?.get(e);
	if (r) return r;
	r = ir.get(n)?.get(e) ?? new $(e, lr(t));
	let i = ar(r);
	if (i > H) return r;
	(B >= 256 || V + i > 32768) && (ir = z, z = new Map(), V = B = 0);
	let a = z.get(n);
	return a || z.set(n, a = new Map()), a.set(e, r), B++, V += i, r;
}, W = typeof process == "object" && process ? process.env?.__MINIMATCH_TESTING_PLATFORM__ || process.platform : "posix", ei = {
	win32: { sep: "\\" },
	posix: { sep: "/" }
};
R.sep = W === "win32" ? ei.win32.sep : ei.posix.sep;
var G = Symbol("globstar **");
R.GLOBSTAR = G, R.filter = (e, t) => {
	let n;
	return (r) => (n ??= dr(e, t)).match(r);
};
var K = (e, t = {}) => {
	let n = {};
	for (let r of [e, t]) for (let e in r) {
		let t = r[e];
		e === "__proto__" ? Object.assign(n, { [e]: t }) : n[e] = t;
	}
	return n;
};
R.defaults = (e) => {
	let t = !0;
	if (e && typeof e == "object") for (let n in e) {
		t = !1;
		break;
	}
	if (t) return R;
	let n = R;
	return Object.assign((t, r, i = {}) => n(t, r, K(e, i)), {
		Minimatch: class extends n.Minimatch {
			constructor(t, n = {}) {
				super(t, K(e, n));
			}
			static defaults(t) {
				return n.defaults(K(e, t)).Minimatch;
			}
		},
		unescape: (t, r = {}) => n.unescape(t, K(e, r)),
		escape: (t, r = {}) => n.escape(t, K(e, r)),
		filter: (t, r = {}) => n.filter(t, K(e, r)),
		defaults: (t) => n.defaults(K(e, t)),
		braceExpand: (t, r = {}) => n.braceExpand(t, K(e, r)),
		match: (t, r, i = {}) => n.match(t, r, K(e, i)),
		sep: n.sep,
		GLOBSTAR: G
	});
};
var q = (e, t = {}) => {
	if (N(e), t.nobrace || !/\{(?:(?!\{).)*\}/.test(e)) return [e];
	let n = e.replace(/\\\\/g, "\\\\\\\\");
	return (t.windowsPathsNoEscape || t[L] === !1) && (n = n.replace(/\[([{}])\]/g, "[\\$1]")), ne(n, { max: I(t.braceExpandMax) });
};
R.braceExpand = q;
var ii = /(?<![\\$])\{(-?\d+)\.\.(-?\d+)\}/g, ai = (e, t) => {
	let n = [];
	for (let r = 0; r < e.length; r++) {
		let i = e.charAt(r);
		if (i === "\\") r++;
		else if (i === t) {
			if (n.some((e) => e !== "@" && e !== "?")) return !0;
		} else e.charAt(r + 1) === "(" && "!?+*@".includes(i) ? (n.push(i), r++) : i === ")" && n.pop();
	}
	return !1;
};
R.match = (e, t, n = {}) => {
	let r = new $(t, n);
	return e = e.filter((e) => r.match(e)), r.options.nonull && !e.length && e.push(t), e;
};
var si = /[?*]|[+@!]\(.*?\)|\[|\]/, ci = (e, t) => {
	let n = t + 1;
	(e.charAt(n) === "!" || e.charAt(n) === "^") && n++;
	let r = !1;
	for (; n < e.length; n++) {
		let t = e.charAt(n);
		if (t === "]" && r) return n;
		r = !0, t === "\\" && n++;
	}
	return -1;
}, li = (e, t) => {
	if (!t && /^[?*+@]\(\)$/.test(e)) return e;
	let n = "";
	for (let r = 0; r < e.length; r++) {
		let i = e.charAt(r);
		if (i === "\\") n += e.charAt(++r) || i;
		else if (i === "*" || i === "?") return;
		else if (i === "[") {
			let t = ci(e, r);
			if (t === -1) {
				n += i;
				continue;
			}
			let a = e.slice(r + 1, t);
			if (a.startsWith("\\") && (a = a.slice(1)), [...a].length !== 1 || "!^".includes(e.charAt(r + 1))) return;
			n += a, r = t;
		} else if (!t && "+@!".includes(i) && e.charAt(r + 1) === "(" && e.includes(")", r + 2)) return;
		else n += i;
	}
	return n;
}, ui = (e) => {
	let t = 0;
	for (let n = 0; n < e.length - 1; n++) {
		let r = e.charAt(n);
		r === "\\" ? n++ : "+@!?*".includes(r) && e.charAt(n + 1) === "(" && (t++, n++);
	}
	return t;
}, di = (e) => {
	if (ui(e) > 256) throw TypeError("pattern has too many extglobs");
}, ea = (e) => {
	if (/^[?*+@]\(\)$/.test(e) || e.includes("[:")) return !1;
	let t = 0;
	for (let n = 0; n < e.length; n++) {
		let r = e.charAt(n);
		if (r === "\\") {
			if (++n === e.length) return !1;
		} else if (r === "[") {
			let t = ci(e, n);
			if (t === -1) return !1;
			n = t;
		} else if ("+@!?*".includes(r) && e.charAt(n + 1) === "(") t++, n++;
		else if (r === ")") {
			if (!t--) return !1;
		} else if (r === "|" && !t) return !1;
	}
	return !t;
}, ta, na, J = (e, t) => typeof e == "string" ? t === e : t !== "" && e.testUnchecked(t), ra = (e, t, n, r, i) => J(e, t) ? n : r !== void 0 && J(e, r) ? i : -1, ia = (e) => e === "." || e === "..", aa = (e) => typeof e == "string" && /^[a-z]:$/i.test(e), Y = (e) => typeof e == "string" && /^unc$/i.test(e), oa = (e) => {
	if (e[0] !== "" || e[1] !== "") return -1;
	let t = e[2] === "?" ? Y(e[3]) ? 4 : -1 : 2, n = e[t], r = e[t + 1];
	return t !== -1 && n !== void 0 && n !== "" && n !== G && r !== void 0 && r !== "" && r !== G ? t : -1;
}, X = (e, t) => !ia(e) && (t || !e.startsWith(".")), Z = (e, t, n, r, i) => {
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
}, Q = (e, t) => t === "/" ? e === 47 : t === "\\" ? e === 92 : e === 47 || e === 92, sa = (e, t, n) => {
	if (n !== "both") return e.indexOf(n, t);
	let r = e.indexOf("/", t), i = e.indexOf("\\", t);
	return r === -1 ? i : i === -1 ? r : Math.min(r, i);
}, ca = (e, t, n) => n === "both" ? Math.max(e.lastIndexOf("/", t), e.lastIndexOf("\\", t)) : e.lastIndexOf(n, t), la = {}, $ = class {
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
	#s = new Map();
	#c = !1;
	#l;
	#u = new WeakMap();
	constructor(e, t = {}) {
		N(e), t ||= {}, this.options = t, this.maxGlobstarRecursion = I(t.maxGlobstarRecursion) ?? 200, this.pattern = e, this.platform = t.platform || W, this.isWindows = this.platform === "win32", this.windowsPathsNoEscape = !!t.windowsPathsNoEscape || t[L] === !1, this.windowsPathsNoEscape && (this.pattern = this.pattern.replace(/\\/g, "/")), this.preserveMultipleSlashes = !!t.preserveMultipleSlashes, this.negate = !1, this.nonegate = !!t.nonegate, this.comment = !1, this.empty = !1, this.partial = !!t.partial, this.nocase = !!this.options.nocase, this.windowsNoMagicRoot = t.windowsNoMagicRoot === void 0 ? !!(this.isWindows && this.nocase) : t.windowsNoMagicRoot, this.globSet = [], this.globParts = [], this.set = [], this.#e = !this.preserveMultipleSlashes, this.#n = (t.optimizationLevel ?? 1) >= 2;
		let n = t.normalize;
		this.#r = n === !0 ? "NFC" : n || void 0, this.make();
		let r = this.set.map((e) => this.#f(e));
		this.#o = this.set.map((e, t) => this.#e && e.length - 1 > r[t]), this.#i = this.set.map((e, t) => {
			let n = this.#o[t] ? e.length - 1 : e.length, i = e.slice(r[t] + 1, n).filter((e) => typeof e == "string" && !!e);
			return [...new Set(i)];
		}), this.#t = this.#i.some((e) => e.length), this.#a = this.set.map((e, n) => {
			let [i, a, o] = e;
			if (this.#o[n] && e.length === 2 && i === G && a !== G) return "tail";
			if (this.#o[n] && t.matchBase && e.length === 1 && i !== G && i !== "") return "base";
			if (this.#e && r[n] === -1) {
				if (e.length === 3 && i === G && o === G && a !== G && a !== "" && this.maxGlobstarRecursion > 0) return "mid";
				if (e.length === 2 && a === G && i !== G && i !== "") return "head";
			}
		});
	}
	#d(e) {
		return this.#r ? e.normalize(this.#r) : e;
	}
	#f(e) {
		if (!this.isWindows) return -1;
		if (aa(e[0])) return 0;
		if (e[0] === "" && e[1] === "" && e[2] === "?" && aa(e[3])) return 3;
		let t = oa(e);
		return t === -1 ? -1 : t + 1;
	}
	hasMagic() {
		if (this.options.magicalBraces && this.set.length > 1) return !0;
		for (let e of this.set) for (let t of e) if (typeof t != "string") return !0;
		return !1;
	}
	make() {
		let e = this.pattern, t = this.options;
		if (!t.nocomment && e.charAt(0) === "#") {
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
				let t = e[2] === "?" && Y(e[3]) ? 6 : 4, n = e[0] === "" && e[1] === "" && (e[2] === "?" || !si.test(e[2])) && e.slice(3, t).every((e) => !si.test(e)), r = /^[a-z]:/i.test(e[0]);
				if (n) return [...e.slice(0, t).map((e) => this.#d(e)), ...e.slice(t).map((e) => this.parse(e))];
				if (r) return [this.#d(e[0]), ...e.slice(1).map((e) => this.parse(e))];
			}
			return e.map((e) => this.parse(e));
		});
		if (this.set = r.filter((e) => e.indexOf(!1) === -1), this.isWindows) for (let e = 0; e < this.set.length; e++) {
			let t = this.set[e];
			t[0] === "" && t[1] === "" && this.globParts[e][2] === "?" && (aa(t[3]) || Y(this.globParts[e][3])) && (Y(this.globParts[e][3]) && (t[3] = "UNC"), t[2] = "?");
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
				let n = new Map(), i = this.set.length + 1;
				this.set.forEach((e, a) => {
					if (!(e[r] instanceof nr || e[r] === la) || !ea(this.globParts[a][r])) return;
					let { pre: o, suf: s } = t[a], c = o[r] * i + s[r + 1], l = n.get(c);
					l ? l.push(a) : n.set(c, [a]);
				});
				let a = new Set();
				for (let e of n.values()) {
					if (e.length < 2) continue;
					let [t, ...n] = e, i = `@(${e.map((e) => this.globParts[e][r]).join("|")})`;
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
		let e = new Map(), t = this.globParts.map((t) => t.map((t) => {
			let n = e.get(t);
			return n === void 0 && e.set(t, n = e.size), n;
		})), n = e.size, r = Math.max(0, ...t.map((e) => e.length)), i = t.map((e) => ({
			pre: [0],
			suf: Array(e.length + 1).fill(0)
		}));
		for (let e = 0; e < r; e++) {
			let r = new Map();
			t.forEach((t, a) => {
				if (e >= t.length) return;
				let { pre: o } = i[a], s = o[e] * n + t[e], c = r.get(s);
				c === void 0 && r.set(s, c = r.size + 1), o.push(c);
			});
		}
		for (let e = r - 1; e >= 0; e--) {
			let r = new Map();
			t.forEach((t, a) => {
				if (e >= t.length) return;
				let { suf: o } = i[a], s = o[e + 1] * n + t[e], c = r.get(s);
				c === void 0 && r.set(s, c = r.size + 1), o[e] = c;
			});
		}
		return i;
	}
	preprocess(e) {
		if (this.options.noglobstar) for (let t of e) for (let e = 0; e < t.length; e++) t[e] === "**" && (t[e] = "*");
		let { optimizationLevel: t = 1 } = this.options;
		return t >= 2 ? (e = this.firstPhasePreProcess(e), e = this.secondPhasePreProcess(e)) : e = t >= 1 ? this.levelOneOptimize(e) : this.adjascentGlobstarOptimize(e), e;
	}
	adjascentGlobstarOptimize(e) {
		return e.map((e) => {
			let t = -1;
			for (; (t = e.indexOf("**", t + 1)) !== -1;) {
				let n = t;
				for (; e[n + 1] === "**";) n++;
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
				return n === "**" && r === "**" ? e : n === ".." && e.length > t && r && r !== ".." && r !== "." && r !== "**" ? (e.pop(), e) : (e.push(n), e);
			}, [])).length === 0 ? [""] : e;
		});
	}
	#m(e) {
		let t = !this.isWindows || !e.includes("\\") ? "/" : e.includes("/") ? "both" : "\\", n = this.#e ? 0 : -1, r = "", i = 0, a, o = 0, s = !!this.options.dot;
		e: for (let c = 0; c < this.set.length; c++) {
			let l = this.set[c], u = l[l.length - 1], d = n !== -1 && this.#o[c] && u !== G;
			if (d && n === 0) {
				let s = ca(e, e.length, t);
				if (i = s + 1, (r = e.slice(i)) === "" && s >= 0) {
					let n = s;
					for (; n > 0 && Q(e.charCodeAt(n - 1), t);) n--;
					o = n === 0 ? 0 : ca(e, n - 1, t) + 1, a = e.slice(o, n);
				}
				let c = this.#n && (ia(r) || r === "" && a !== void 0 && ia(a));
				n = c ? -1 : 1, d = !c;
			}
			let f = -1;
			if (d && typeof u == "string" && (f = ra(u, r, i, a, o)) === -1) continue;
			if (this.#t) {
				for (let t of this.#i[c]) if (!e.includes(t)) continue e;
			}
			if (d && typeof u == "object" && (f = ra(u, r, i, a, o)) === -1) continue;
			let p = this.#a[c];
			if (p === "base" && d) return "yes";
			if (p === "tail" && d) {
				if (this.#n && Z(e, 0, f, !0, t)) return "maybe";
				if (!Z(e, 0, f, s, t)) return "yes";
			} else if (p === "mid" || p === "head") {
				let n = this.#g(e, l, p === "head", s, t);
				if (n !== "no") return n;
			} else return "maybe";
		}
		return "no";
	}
	#h(e, t, n) {
		let r = !!this.options.dot, i = e.length;
		if (n === "head") {
			if (i < 2 || !J(t[0], e[0])) return !1;
			for (let t = 1; t < i; t++) if (!X(e[t], r)) return !1;
			return !0;
		}
		let a = t[1];
		if (n === "tail") {
			let t = i - 1;
			if (!J(a, e[t]) && (e[t] !== "" || i === 1 || !J(a, e[--t]))) return !1;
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
		if (this.#n && Z(e, 0, e.length, !0, i)) return "maybe";
		let a = t[+!n], o = 0;
		for (let t = sa(e, o, i); t !== -1; t = sa(e, o, i)) {
			let s = t + 1;
			for (; s < e.length && Q(e.charCodeAt(s), i);) s++;
			if ((typeof a == "string" ? t - o === a.length && e.startsWith(a, o) : t > o && a.testUnchecked(e.slice(o, t))) && !Z(e, s, e.length, r, i)) return "yes";
			if (n || Z(e, o, s, r, i)) return "no";
			o = s;
		}
		return "no";
	}
	#_(e) {
		let t = ta;
		return t?.f === e && t.isWindows === this.isWindows && t.preserveMultipleSlashes === this.preserveMultipleSlashes && t.normalize === this.#r ? t : void 0;
	}
	#v(e) {
		let { isWindows: t, preserveMultipleSlashes: n } = this, r = this.#D(t ? e.split("\\").join("/") : e), i = this.#r;
		return i && (r = r.map((e) => e.normalize(i))), ta = {
			f: e,
			isWindows: t,
			preserveMultipleSlashes: n,
			normalize: i,
			parts: r
		};
	}
	#y(e, t) {
		return this.isWindows && t === 2 && e[t] === "." && e[0] === "" && e[1] === "";
	}
	#b(e) {
		let t = [...e], n = !1;
		do {
			if (n = !1, !this.preserveMultipleSlashes) {
				for (let e = 1; e < t.length - 1; e++) {
					let r = t[e];
					e === 1 && r === "" && t[0] === "" || this.#y(t, e) || (r === "." || r === "") && (n = !0, t.splice(e, 1), e--);
				}
				t[0] === "." && t.length === 2 && (t[1] === "." || t[1] === "") && (n = !0, t.pop());
			}
			let e = this.#f(t) + 1, r = e;
			for (; (r = t.indexOf("..", r + 1)) !== -1;) {
				let i = t[r - 1];
				i && i !== "." && i !== ".." && (n = !0, t.splice(r - 1, 2), r = Math.max(r - 2, e));
			}
		} while (n);
		return t.length === 0 ? [""] : t;
	}
	firstPhasePreProcess(e) {
		let t = I(this.options.braceExpandMax) ?? F, n = 0, r = !1;
		do {
			r = !1;
			for (let i of e) {
				let a = -1;
				for (; (a = i.indexOf("**", a + 1)) !== -1;) {
					let o = a;
					for (; i[o + 1] === "**";) o++;
					o > a && i.splice(a + 1, o - a);
					let s = i[a + 1], c = i[a + 2], l = i[a + 3];
					if (s !== ".." || !c || c === "." || c === ".." || !l || l === "." || l === "..") continue;
					let u = i.length - 1;
					if (e.length >= t || n + u > 1e6) throw RangeError("optimizationLevel 2: too many patterns from '**/..'");
					r = !0, i.splice(a, 1);
					let d = i.slice(0);
					d[a] = "**", n += u, e.push(d), a--;
				}
				if (!this.preserveMultipleSlashes) {
					for (let e = 1; e < i.length - 1; e++) {
						let t = i[e];
						e === 1 && t === "" && i[0] === "" || this.#y(i, e) || (t === "." || t === "") && (r = !0, i.splice(e, 1), e--);
					}
					i[0] === "." && i.length === 2 && (i[1] === "." || i[1] === "") && (r = !0, i.pop());
				}
				let o = this.#f(i) + 1, s = o;
				for (; (s = i.indexOf("..", s + 1)) !== -1;) {
					let e = i[s - 1];
					if (e && e !== "." && e !== ".." && e !== "**") {
						r = !0;
						let e = s === 1 && i[s + 1] === "**" ? ["."] : [];
						i.splice(s - 1, 2, ...e), i.length === 0 && i.push(""), s = Math.max(s - 2, o);
					}
				}
			}
		} while (r);
		return e;
	}
	secondPhasePreProcess(e) {
		let t = new Set(), n = e.filter((e) => {
			let n = e.join("/");
			return !t.has(n) && (t.add(n), !0);
		}), r = new Map();
		for (let e of n) {
			let t = [];
			for (let n = 0; n < e.length; n++) e[n] === "*" && t.push(n);
			t.length && r.set(t.join(","), t);
		}
		if (!r.size || n.length * r.size > 1e5) return n;
		let { dot: i } = this.options;
		return n.filter((e) => {
			for (let n of r.values()) {
				if (n[n.length - 1] >= e.length) continue;
				let r = [...e], a = !0, o = !1;
				for (let t of n) {
					let n = e[t];
					if (n !== "*") {
						if (!n || n === "**" || n === "." || n === ".." || !i && n.startsWith(".")) {
							a = !1;
							break;
						}
						r[t] = "*", o = !0;
					}
				}
				if (a && o && t.has(r.join("/"))) return !1;
			}
			return !0;
		});
	}
	parseNegate() {
		if (this.nonegate) return;
		let e = this.pattern, t = !1, n = 0;
		for (let r = 0; r < e.length && e.charAt(r) === "!"; r++) t = !t, n++;
		n && (this.pattern = e.slice(n)), this.negate = t;
	}
	#x(e, t, n, r) {
		let i = 0, a = 0, o = this.isWindows ? oa(t) : -1, s = o === -1 ? -1 : oa(n);
		if (s !== -1) {
			let e = n[s], r = n[s + 1];
			typeof e != "string" || typeof r != "string" ? (i = o, a = s) : t[o].toLowerCase() === e.toLowerCase() && t[o + 1].toLowerCase() === r.toLowerCase() && (i = o + 2, a = s + 2);
		} else if (this.isWindows) {
			let t = typeof e[0] == "string" && /^[a-z]:$/i.test(e[0]), r = !t && e[0] === "" && e[1] === "" && e[2] === "?" && /^[a-z]:$/i.test(e[3]), o = typeof n[0] == "string" && /^[a-z]:$/i.test(n[0]), s = !o && n[0] === "" && n[1] === "" && n[2] === "?" && typeof n[3] == "string" && /^[a-z]:$/i.test(n[3]), c = r ? 3 : t ? 0 : void 0, l = s ? 3 : o ? 0 : void 0;
			if (typeof c == "number" && typeof l == "number") {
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
				if (e[e.length - 1] !== "" || r + s.length === e.length || (t--, !this.#T(e, s, n, t, 0))) return !1;
				l = s.length + 1;
			}
		}
		if (!o.length) {
			let t = !!l;
			for (let n = r; n < e.length - l; n++) {
				let r = String(e[n]);
				if (t = !0, r === "." || r === ".." || !this.options.dot && r.startsWith(".")) return !1;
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
			if (a) return r >= n || r === n - 1 && e[r] === "";
			for (let t = r; t < n; t++) {
				s = !0;
				let n = e[t];
				if (n === "." || n === ".." || !this.options.dot && n.startsWith(".")) return !1;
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
			if (l === "." || l === ".." || !this.options.dot && l.startsWith(".")) return !1;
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
		if (s === c) return o === l - 1 && e[o] === "";
		throw Error("wtf?");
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
		for (let e of a) for (let t of e.split("/")) {
			let e = t.indexOf("[");
			if (e !== -1 && e < t.lastIndexOf(n) || !this.options.noext && ai(t, n)) return this.braceExpand();
		}
		return this.#l = n, a;
	}
	parse(e) {
		N(e);
		let t = this.options;
		if (e === "**") return G;
		if (e === "") return "";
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
		return this.preserveMultipleSlashes ? e.split("/") : this.isWindows && /^\/\/[^/]+/.test(e) ? ["", ...e.split(/\/+/)] : e.split(/\/+/);
	}
	match(e, t = this.partial) {
		if (this.comment) return !1;
		if (this.empty) return e === "";
		if (e === "/" && t) return !0;
		let n = this.options, r = this.#_(e);
		if (!r) {
			if (!t && !this.#r && (this.#e || this.#t) && na !== e) {
				na = e;
				let t = this.#m(e);
				if (t === "no") return !n.flipNegate && this.negate;
				if (t === "yes") return n.flipNegate ? !0 : !this.negate;
			}
			r = this.#v(e);
		}
		let i = r.parts, a = this.#n ? r.resolved ??= this.#b(i) : i, o = this.set, s = i[i.length - 1];
		if (!s) for (let e = i.length - 2; !s && e >= 0; e--) s = i[e];
		for (let e = 0; e < o.length; e++) {
			let r = o[e], c = t ? void 0 : this.#a[e];
			if (c === "base" ? J(r[0], s) : c ? this.#h(a, r, c) : n.matchBase && r.length === 1 ? this.#x([s], [s], r, t) : this.#x(i, a, r, t)) return n.flipNegate ? !0 : !this.negate;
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
}, hasDomain = (data, kind) => domainOf(data) === kind, domainOf = (data) => {
	let builtinType = typeof data;
	return builtinType === "object" ? data === null ? "null" : "object" : builtinType === "function" ? "object" : builtinType;
}, throwError$3 = (message, ctor = Error) => {
	throw new ctor(message);
}, prototypeOf = (o) => Object.getPrototypeOf(o), dateGetTime = Date.prototype.getTime, throwError$2 = (message, ctor = Error) => {
	throw new ctor(message);
}, arityOf = (fn) => {
	let proto = Object.getPrototypeOf(fn);
	return proto && Object.prototype.hasOwnProperty.call(proto, "traverse") ? 2 : fn.length;
}, functionNameOf = (fn) => fn.name, hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k), defineProperty = Object.defineProperty, setPrototypeOf = Object.setPrototypeOf, defineValue = (o, k, value) => (defineProperty(o, k, {
	value,
	writable: !0,
	enumerable: !0,
	configurable: !0
}), value), isArray = Array.isArray, isThunk = (value) => typeof value == "function" && arityOf(value) === 0, summaryOf = (issues) => {
	let out = "";
	for (let i = 0; i < issues.length; i++) {
		let issue = issues[i], { path, expected, code, message } = issue, w = written[i], before = out, keys, j = path.length, hit = issue._l === void 0 && w?.[4] === out && w[2] === code && w[1] === expected && w[3] === message && (keys = w[0]).length === j;
		for (let key; hit && j--;) hit = typeof (key = path[j]) == "number" ? key === keys[j] : keys[j] === key;
		hit ? out = w[5] : (out += (i ? "\n" : "") + issueLineOf(issue), i < 64 && issue._l === void 0 && (written[i] = [
			path.slice(),
			expected,
			code,
			message,
			before,
			out
		]));
	}
	return out;
}, jsonIssueOf = (issue) => ({
	code: issue.code,
	path: issue.path.map((k) => typeof k == "symbol" ? String(k) : k),
	...issue.expected !== void 0 && { expected: issue.expected },
	message: issue.message ?? messageOf(issue),
	...issue.errors?.length && { errors: issue.errors.map(jsonIssueOf) }
}), issuesToJson = {
	value() {
		return this.map(jsonIssueOf);
	},
	writable: !0,
	configurable: !0
}, serializableIssues = (issues) => {
	for (let issue of issues) issue.message ??= messageOf(issue);
	return issues.toJSON ? issues : defineProperty(issues, "toJSON", issuesToJson);
}, definedIssues, definedThrown, thrownErrorClass = () => definedThrown ??= class extends Error {
	constructor(errors) {
		super(errors.summary), this.name = "TraversalError", defineProperty(this, "arkErrors", { value: errors });
	}
}, issueLineOf = (issue) => {
	if (issue._l !== void 0) return issue._l;
	let path = pathOf(issue), msg = issue.message;
	if (msg !== void 0) {
		let defaultMessage = messageOf(issue);
		if (path && (msg !== "is invalid" || issue.expected !== "valid") && !msg.startsWith(defaultMessage)) return path + ": " + msg;
	}
	return (path && path + " ") + (msg ?? messageOf(issue));
}, messageOf = ({ code, expected }) => expected === void 0 ? code === "required" ? "is missing" : "is invalid" : "must be " + expected + (code === "required" ? " (was missing)" : ""), pathOf = (issue) => issue.path.reduce((out, k) => typeof k == "number" ? out + "[" + k + "]" : isIdent(String(k)) ? (out && out + ".") + String(k) : out + `[${JSON.stringify(k) ?? String(k)}]`, ""), written = [], isIdent = (k) => {
	let i = k.length;
	for (; i--;) {
		let c = k.charCodeAt(i), l = c | 32;
		if (!(l > 96 && l < 123 || c === 36 || c === 95 || i && c > 47 && c < 58)) return !1;
	}
	return k > "";
}, definedFirst;
function issuesClass() {
	return definedIssues ||= class {
		_p = [];
		constructor(data, at, apply) {
			this._d = data, this._j = at, this._a = apply;
		}
		get _() {
			let list = this._f;
			return list || (this._f = list = [], this._a && (this._a(this._d, this), !list.length) && this._e(this._d, "predicate", "valid", "is invalid")), list;
		}
		get count() {
			return this._.length;
		}
		get issues() {
			return serializableIssues(this._);
		}
		_e(data, code, expected, message, text) {
			return this._.push({
				code,
				path: this._p.slice(),
				data,
				expected,
				message
			}), this.failFast;
		}
		_k(apply, data, key, ...missing) {
			this._p.push(key);
			var stops = (stops = data[key]) === void 0 && missing.length && !(key in data) ? this._e(data, "required", ...missing) : !apply(stops, this);
			return this._p.pop(), stops;
		}
		get summary() {
			return summaryOf(this._);
		}
		summaryIn(locale) {
			if (locale !== void 0) throw Error(typeof locale != "object" || !locale || Array.isArray(locale) ? "Expected a Locale object" : "import \"arktype/i18n\" to write errors in locales other than en");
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
var firstIssuesClass = () => definedFirst ??= class extends issuesClass() {
	failFast = !0;
}, failsVal = (ctx, data, key, code, expected, message, text) => ctx._k((value, ctx2) => !ctx2._e(value, code, expected, message, text), data, key), failsSite = (ctx, context, data) => ctx._e(data, context.code, context.description, context.x, context.text), missingTextOf = (missing) => missing ? [
	missing.description,
	missing.x,
	missing.text
] : [], Issues = issuesClass(), issueAt = (path, site, data, key) => {
	let context = site.v ?? site;
	key !== void 0 && (path.push(key), site.m && !(key in data) ? context = site.m : data = data[key]);
	let issue = {
		code: context.code,
		path: path.slice(),
		data,
		expected: context.description,
		message: context.x
	};
	return key !== void 0 && path.pop(), issue;
}, throwOnDefault = (errors) => errors.throw(), mergeIssues = (errors, merged, prefix) => {
	for (let issue of merged.issues) errors._.push(issue._m ? issue._m(prefix) : movedIssue(issue, [...prefix, ...issue.path]));
}, isCustomIssue = (issue) => issue._l === void 0 && issue.message !== void 0 && !issue.message.startsWith(messageOf(issue)), codedIssue = (issue) => defineProperty(issue, "_c", { value: 2 }), notedAs = (issue, copy) => issue._c ? codedIssue(copy) : copy, movedIssue = (issue, path) => notedAs(issue, {
	code: issue.code,
	path,
	data: issue.data,
	expected: issue.expected,
	message: issue.message
}), ThrownIssues = definedThrown ??= class extends Error {
	constructor(errors) {
		super(errors.summary), this.name = "TraversalError", defineProperty(this, "arkErrors", { value: errors });
	}
}, writeBranches = (alternatives) => {
	let unique = [...new Set(alternatives)];
	if ([...unique].sort().join() === "false,true") return "boolean";
	let last = unique.pop();
	return unique.length ? `${unique.join(", ")} or ${last}` : last;
}, alternativesOf = (issues) => issues.flatMap(({ code, expected = "valid" }) => issues.length > 1 && /^(req|disc|union)/.test(code) ? expected.split(/(?:, | or )(?=(?:[^"]*"[^"]*")*[^"]*$)/) : [expected]), writeListed = (errors) => {
	let atSubject = {};
	for (let error of errors) {
		error.message ??= messageOf(error);
		let subject = pathOf(error);
		(atSubject[(subject && subject + " ") + "must be "] ??= []).push(error);
	}
	return writeBranches(Object.entries(atSubject).map(([subject, same]) => subject + writeBranches(alternativesOf(same))));
}, sharedMessageOf = (errors) => {
	let shared;
	for (let error of errors) {
		if (!isCustomIssue(error) || error._c || shared !== void 0 && error.message !== shared) return;
		shared = error.message;
	}
	return shared;
}, listedOf = (path, data, errors, line, expected, message = expected, write) => {
	let issue = {
		code: "union",
		path,
		data,
		errors,
		expected,
		message
	};
	return line !== void 0 && defineProperty(issue, "_l", { value: line }), write && defineProperty(issue, "_m", { value(prefix) {
		let moved = movedBy(this.errors, (error) => [...prefix, ...error.path]);
		return listedOf([...prefix, ...this.path], this.data, moved, this._l === void 0 ? void 0 : write(moved), this.expected, this.message, write);
	} }), issue;
}, movedBy = (errors, path) => errors.map((error) => ({
	...error,
	path: path(error)
})), writeFromPath = (path, errors, write) => write(path.length ? movedBy(errors, (error) => error.path.slice(path.length)) : errors), basesIssueOf = (path, data, errors, describe) => {
	for (let { code, path: at } of errors) if (code !== "domain" && code !== "proto" && code !== "unit" || at.length !== path.length || at.some((k, i) => k !== path[i])) return;
	let expected = describe(errors.map((error) => error.expected));
	return listedOf(path.slice(), data, [], void 0, expected, messageOf({ expected }));
}, listed = (path, data, errors, write) => {
	let line = write(errors), expected = writeFromPath(path, errors, write), shared = sharedMessageOf(errors);
	return listedOf(path.slice(), data, errors, shared === void 0 ? line : void 0, expected, shared, write);
}, listedIssue = ((write, describeBases) => (path, data, errors) => basesIssueOf(path, data, errors, describeBases) ?? listed(path, data, errors, write))(writeListed, writeBranches), TransformErrors = class TransformErrors {
	constructor(result, data) {
		let errors = setPrototypeOf(() => {}, TransformErrors.prototype);
		return errors.entries = [{
			reversedPath: [],
			result,
			data
		}], errors;
	}
	addTo(gathered, key) {
		if (key !== void 0) for (let entry of this.entries) entry.reversedPath.push(key);
		return gathered ? (gathered.entries.push(...this.entries), gathered) : this;
	}
}, copyOf = (data) => {
	if (isArray(data)) {
		let copy = Array.prototype.slice.call(data), keys = Object.keys(data);
		return keys.length !== copy.length || keys[copy.length - 1] !== `${copy.length - 1}` || Object.getOwnPropertySymbols(data).length ? Object.defineProperties(copy, Object.getOwnPropertyDescriptors({ ...data })) : copy;
	}
	let prototype = Object.getPrototypeOf(data);
	return prototype === Object.prototype ? { ...data } : Object.prototype.toString.call(data) === "[object Object]" ? setPrototypeOf({ ...data }, prototype) : data;
}, setOwnValue = (out, k, value) => {
	k in out && !hasOwn(out, k) ? defineValue(out, k, value) : out[k] = value;
};
function keepOwn(out, data) {
	for (let i = 2; i < arguments.length; i++) {
		let k = arguments[i];
		!hasOwn(out, k) && hasOwn(data, k) && setOwnValue(out, k, data[k]);
	}
}
var inProgress = {
	definitions: 0,
	resolutions: 0,
	ioReads: 0,
	compositions: 0,
	cyclic: 0
}, removedProblemMessage = "problem was removed in 3.0; write message", noBranches = [], InternalTraversal = class {
	constructor(root, config) {
		this.context = callContext, onContextRead && Object.defineProperty(this, "context", { get: onContextRead }), this.path = [], this._errors = void 0, this.root = root, this.config = config, this.branches = noBranches, this.res = void 0, this.allowRes = void 0, this.isTree = !0, this.tfdById = void 0, this.recv = root, this.recvAt = 0, this.chkOnly = !1, this.retFrom = void 0;
	}
	hasError() {
		return this.errN !== 0;
	}
	get currentBranch() {
		return this.branches.length === 0 ? void 0 : this.branches[this.branches.length - 1];
	}
	fin(onFail) {
		return this.hasError() ? onFail ? onFail(this._errors) : this._errors : this.root;
	}
	get errN() {
		let branches = this.branches;
		return branches.length === 0 ? this._errors?.count ?? 0 : branches[branches.length - 1].errN;
	}
	get failFast() {
		return this.branches.length !== 0;
	}
	pushBr() {
		let branch = {
			error: void 0,
			errN: 0
		};
		this.branches === noBranches ? this.branches = [branch] : this.branches.push(branch);
	}
	popBr() {
		return this.branches.pop();
	}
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
	_e(data, code, expected, message, text) {
		let issue = {
			code,
			path: this.path.slice(),
			data,
			expected,
			message
		};
		return this.addError(issue), this.failFast;
	}
	_k(apply, data, key, expected, message, text) {
		this.path.push(key);
		let value = data[key], stops = value === void 0 && arguments.length > 3 && !(key in data) ? this._e(data, "required", expected, message, text) : !apply(value, this);
		return this.path.pop(), stops;
	}
	failsUnion(branches, site, data) {
		return this.addError(issueAt(this.path, site, data, void 0)), this.failFast;
	}
	addError(error) {
		return this.currentBranch ? this.failBranch(error) : errorsOf(this)._.push(error), error;
	}
	piped(errors) {
		let target = errorsOf(this);
		if (target._merge) target._merge(errors, this.path);
		else for (let issue of errors._) target._.push(issue._m ? issue._m(this.path) : notedAs(issue, {
			...issue,
			path: [...this.path, ...issue.path]
		}));
		return target;
	}
	createErrors() {
		return new Issues();
	}
	failBranch(error) {
		let branch = this.currentBranch;
		branch.error = error, branch.errN++;
	}
}, Traversal = class extends InternalTraversal {
	get errors() {
		return errorsOf(this);
	}
	get data() {
		let result = this.recv;
		for (let i = this.recvAt; i < this.path.length; i++) result = result?.[this.path[i]];
		return result;
	}
	get propString() {
		return pathOf(this);
	}
	reject(input) {
		return this.raise(input), !1;
	}
	mustBe(expected) {
		return this.raise(expected), !1;
	}
	error(input) {
		return this.retFrom ??= errorsOf(this).count, this.raise(input);
	}
	raise(input) {
		throwOnProblem(input);
		let supplied = typeof input == "object" ? input : { expected: input }, code = supplied.code ?? "predicate", issue = {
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
		else supplied.actual && (issue.message = `must be ${issue.expected} (was ${supplied.actual})`);
		return this.addError(issue);
	}
}, throwOnProblem = (input) => {
	typeof input == "object" && "problem" in input && throwError$2(removedProblemMessage);
}, errorsOf = (ctx) => ctx._errors ??= ctx.createErrors(), receive = (ctx, data) => {
	ctx.recv = data, ctx.recvAt = ctx.path.length;
}, describePredicate = (ctx) => {
	let fn = ctx.predicate ?? ctx.morph;
	return `valid according to ${fn && functionNameOf(fn) || "an anonymous predicate"}`;
}, callMorph = (ctx, morph, data, label) => {
	let { recv, recvAt, lbl } = ctx, result;
	receive(ctx, data), ctx.retFrom = void 0, label !== void 0 && (ctx.lbl = label);
	try {
		result = morph(data, ctx);
	} finally {
		ctx.recv = recv, ctx.recvAt = recvAt, label !== void 0 && (ctx.lbl = lbl);
	}
	return ctx.retFrom === void 0 ? result : returned(ctx, result);
}, returned = (ctx, result) => typeof result == "object" && ctx._errors._.includes(result, ctx.retFrom) ? ctx._errors : result, transformAcyclic = (ctx, node, data) => transformed(ctx, node.tTransform(data, ctx), data), transformed = (ctx, result, data) => result instanceof TransformErrors ? (addMorphErrs(ctx, result), data) : result, pipeChecked = (ctx, node, data) => allowsPiped(ctx, node, data) ? data : errorsOf(ctx), pipeApplied = (ctx, node, data) => node.allows(data) ? data : (node.tApply(data, ctx), errorsOf(ctx)), pipeTransformed = (ctx, node, data) => allowsPiped(ctx, node, data) ? transformPiped(ctx, node, data, transformAcyclic) : errorsOf(ctx), allowsPiped = (ctx, node, data) => node.allowsCtx || node.reportsPred ? applyPiped(ctx, node, data) : node.allows(data) ? !0 : (applyPiped(ctx, node, data), !1), transformPiped = (ctx, node, data, transformNode) => {
	let { recv, recvAt } = ctx, errN = ctx.errN, result = transformNode(ctx, node, data);
	return ctx.recv = recv, ctx.recvAt = recvAt, ctx.errN > errN ? errorsOf(ctx) : result;
}, applyPiped = (ctx, node, data) => {
	let errN = ctx.errN, { recv, recvAt, chkOnly } = ctx;
	return receive(ctx, data), ctx.chkOnly = !0, node.tApply(data, ctx), ctx.chkOnly = chkOnly, ctx.recv = recv, ctx.recvAt = recvAt, ctx.errN === errN;
}, transformsValid = (ctx) => ctx.branches.length === 0 && !ctx.chkOnly, transformedInApply = (ctx, result) => {
	result instanceof TransformErrors && addMorphErrs(ctx, result);
}, silentCtx = {
	mustBe: () => !1,
	reject: () => !1,
	get context() {
		return onContextRead ? onContextRead() : callContext;
	}
}, callContext, inContext = (context, run) => {
	let outer = callContext;
	callContext = context;
	try {
		return run();
	} finally {
		callContext = outer;
	}
}, onContextRead, withContextOf$1 = (t, context) => {
	let standard = t["~standard"], bound = Object.assign((data) => inContext(context, () => t(data)), {
		assert: (data) => inContext(context, () => t.assert(data)),
		allows: (data) => inContext(context, () => t.allows(data))
	});
	return standard && Object.defineProperty(bound, "~standard", {
		value: Object.defineProperties({}, {
			...Object.getOwnPropertyDescriptors(standard),
			validate: {
				value: (value, options) => inContext(context, () => standard.validate(value, options)),
				enumerable: !0
			}
		}),
		enumerable: !0
	}), bound;
}, allowsInBranchBy = (ctx, allows, data, node) => {
	let pathLength = ctx.path.length, outerAllowRes = ctx.allowRes;
	ctx.pushBr();
	try {
		let allowed = allows.call(node, data, ctx);
		return ctx.currentBranch.errN === 0 && allowed;
	} finally {
		ctx.popBr(), ctx.path.length !== pathLength && (ctx.path.length = pathLength), outerAllowRes || (ctx.allowRes = void 0);
	}
}, addErrors = (ctx, errors) => {
	if (errors === ctx._errors) return;
	let target = errorsOf(ctx);
	target._merge ? target._merge(errors, ctx.path) : mergeIssues(target, errors, ctx.path);
}, addMorphErrs = (ctx, errors, key) => {
	let { path, recv, recvAt } = ctx;
	for (let { reversedPath, result, data } of errors.entries) {
		ctx.path = [...path], key !== void 0 && ctx.path.push(key);
		for (let i = reversedPath.length - 1; i >= 0; i--) ctx.path.push(reversedPath[i]);
		receive(ctx, data), addErrors(ctx, result);
	}
	ctx.path = path, ctx.recv = recv, ctx.recvAt = recvAt;
}, continuation, continuationConfig, aliasVisits = {
	count: 0,
	tracked: !1,
	cfg: void 0,
	clear: () => {
		aliasVisits.tracked = !1, continuation = void 0;
	},
	exceed: (data) => (aliasVisits.count += 64, aliasVisits.count > 1e3 ? (aliasVisits.count = 1e400, !1) : (aliasVisits.tracked = !0, continuation ??= new InternalTraversal(data, continuationConfig ?? aliasVisits.cfg)))
}, allowsUntracked = (node, data) => {
	if (inProgress.definitions || inProgress.resolutions || node.checksCtx) return;
	let outerVisits = aliasVisits.count, outerContinuation = continuation, outerConfig = continuationConfig;
	aliasVisits.count = 0, continuation = void 0, continuationConfig = node.$.cfg, inProgress.cyclic++;
	try {
		let allowed = node.tAllows(data, 0);
		return aliasVisits.count > 1e3 ? void 0 : allowed;
	} finally {
		inProgress.cyclic--, aliasVisits.count = outerVisits, continuation = outerContinuation, continuationConfig = outerConfig;
	}
}, allowsInContext = (node, data, config, ctor = Traversal) => allowsInTraversal(node, data, new ctor(data, config)), allowsInTraversal = (node, data, ctx) => node.tAllows(data, ctx) && !ctx.hasError(), travKey = (key, fn, ctx) => {
	if (!ctx || typeof ctx == "number") return fn();
	ctx.path.push(key);
	let result = fn();
	return ctx.path.pop(), result;
}, computeDefaultValueMorph = (key, value, defaultInput, node = value, isThunkInput = isThunk(defaultInput)) => {
	let thunk = isThunkInput ? defaultInput : void 0, write = (data, v) => (setOwnValue(data, key, v), data);
	if (!thunk && !node.alters && !node.hasAlias) return (data) => write(data, defaultInput);
	if (!node.allowsCtx && !node.ctxMorph) return (data) => {
		let input = thunk ? thunk() : defaultInput, output = value.traverse(input);
		return output instanceof Issues ? new TransformErrors(output, input).addTo(void 0, key) : write(data, output);
	};
	let transformingDefault = !1;
	return (data, ctx) => {
		if (transformingDefault) return data;
		if (!thunk && !node.tfs) return write(data, defaultInput);
		transformingDefault = !0;
		try {
			write(data, travKey(key, () => value(thunk ? thunk() : defaultInput, ctx), ctx));
		} finally {
			transformingDefault = !1;
		}
		return data;
	};
}, arrayPathKeyOf = (k) => typeof k == "string" && `${k >>> 0}` === k && +k < 0xffffffff ? +k : k, runtimeConfig = {
	jitless: !0,
	onFail: null
}, runtimeScope = Object.freeze({ cfg: runtimeConfig }), is = Object.is, freeze = Object.freeze, isPrototypeOf = Object.prototype.isPrototypeOf, validatorMethods = {
	traverse(data, pipedFromCtx) {
		return this(data, pipedFromCtx, null);
	},
	from(input) {
		return this.assert(input);
	},
	toString() {
		return this.expression === void 0 ? "Type" : `Type<${this.expression}>`;
	}
}, failsWith = ((ctx, data, code, expected, message, text) => !ctx?._e || ctx._e(data, code, expected, message, text)), unreadErrors = (apply, data, onFail, Ctx = issuesClass()) => (data = new Ctx(data, 0, apply), onFail ? onFail(data) : data), unfrozenMeta = {}, failsKeyWith = (ctx, data, key, code, expected, missing) => !ctx?._e || ctx._k((value, ctx2) => !ctx2._e(value, code, expected), data, key, missing ?? expected), validatorPrototype = {
	traverse(data, pipedFromCtx) {
		return this(data, pipedFromCtx, null);
	},
	from(input) {
		return this.assert(input);
	},
	toString() {
		return this.expression === void 0 ? "Type" : `Type<${this.expression}>`;
	},
	get "~standard"() {
		return defineValue(this, "~standard", {
			vendor: "arktype",
			version: 1,
			validate: (input, options) => {
				let context = options?.libraryOptions?.context, out = context === void 0 ? this(input, void 0, null) : inContext(context, () => this(input, void 0, null));
				return definedIssues && out instanceof definedIssues ? {
					issues: out.issues,
					get message() {
						return out.summary;
					}
				} : { value: out };
			}
		});
	},
	withContext() {
		return this;
	}
}, contextualValidatorPrototype = setPrototypeOf({ withContext(context) {
	return withContextOf(this, context);
} }, validatorPrototype), getOwnPropertyDescriptors = Object.getOwnPropertyDescriptors, own = (validator, attributes) => Object.defineProperties(validator, getOwnPropertyDescriptors(attributes)), withContextOf = (validator, context) => withContextOf$1(validator, context), siteOf = (code, description, message) => ({
	code,
	description,
	x: message
}), type = freeze({ errors: Issues }), failsAt = (ctx, site, data) => !ctx?._e || failsSite(ctx, site, data), failsIn = ((ctx, apply, data, key, ...missing) => ctx?._e ? ctx._k(apply, data, key, ...missing) : !apply(data[key])), failsListed = (ctx, firsts, data, issueOf) => {
	let issue = issueOf(ctx._p ?? ctx.path, data, [...new Set(firsts.flatMap((first) => first.errors?.length ? first.errors : first))]);
	return ctx._p ? ctx._.push(issue) : ctx.addError(issue), ctx.failFast;
}, stops = () => !0, failsBranches = (ctx, branches, data, issueOf) => {
	if (!ctx?._e) return !0;
	if (ctx._e === stops) return !branches.some((branch) => allowsInBranchBy(ctx, branch, data));
	let firsts = [];
	for (let branch of branches) {
		let first;
		if (!ctx._p) ctx.pushBr(), branch(data, ctx), first = ctx.popBr().error;
		else {
			let issues = new (firstIssuesClass())();
			issues._p = ctx._p.slice(), branch(data, issues), first = issues._[0];
		}
		if (!first) return;
		firsts.push(first);
	}
	return failsListed(ctx, firsts, data, issueOf);
}, applyErrors = (apply, data, config, onFail, Ctx) => {
	let ctx = new Ctx(data, config);
	apply(data, ctx);
	let errors = definedIssues && ctx instanceof definedIssues ? ctx : ctx._errors;
	return errors?.count ? onFail ? onFail(errors) : errors : data;
}, applyNodeErrors = (node, data, config, onFail, Ctx) => applyErrors(node.tApply, data, config, onFail, Ctx), describeShape = (value) => {
	if (!hasDomain(value, "object")) return describeValue(value);
	if (value instanceof Date) return `a Date at ${dateGetTime.call(value)}`;
	if (value instanceof RegExp) return `the RegExp ${value}`;
	if (Array.isArray(value)) return `an array of length ${value.length}`;
	let prototype = prototypeOf(value);
	if (prototype !== Object.prototype && prototype !== null) return describeValue(value);
	let kind = prototype ? "object" : "null-prototype object", keys = Reflect.ownKeys(value);
	return keys.length ? `${prototype ? "an" : "a"} ${kind} with keys ${keys.map(String).join(", ")}` : `an empty ${kind}`;
}, digestOf = (value) => {
	let low = 0xdeadbeef, high = 0x41c6ce57, add = (part) => {
		for (let i = 0; i <= part.length; i++) {
			let code = i < part.length ? part.charCodeAt(i) : 1114111;
			low = Math.imul(low ^ code, 0x9e3779b1), high = Math.imul(high ^ code, 0x5f356495);
		}
	}, prototype = prototypeOf(value);
	add(Array.isArray(value) ? "array" : prototype === Object.prototype ? "object" : prototype === null ? "null" : "instance");
	for (let k of Reflect.ownKeys(value)) {
		if (k === "length" && Array.isArray(value)) continue;
		let v = Reflect.get(value, k);
		add(String(k)), add(typeof v), add(Object.is(v, -0) ? "-0" : String(v));
	}
	return low = Math.imul(low ^ low >>> 16, 0x85ebca6b) ^ Math.imul(high ^ high >>> 13, 0xc2b2ae35), high = Math.imul(high ^ high >>> 16, 0x85ebca6b) ^ Math.imul(low ^ low >>> 13, 0xc2b2ae35), (4294967296 * (2097151 & high) + (low >>> 0)).toString(36);
}, writeDigestMismatchMessage = (label) => `${label} holds other keys or values than it was precompiled with`, unnamed2 = "A value a validator reads", checkDigest = (value, expected, label = unnamed2) => {
	hasDomain(value, "object") && digestOf(value) === expected || throwError$3(writeDigestMismatchMessage(label));
}, checkFacts = (actual, expected, label = unnamed2) => {
	actual !== expected && throwError$3(writeCreationMismatchMessage(label, describeFact(actual), describeFact(expected)));
}, describeFact = (fact) => typeof fact == "string" ? fact : `a function of ${fact === 0 ? "no parameters" : fact === 1 ? "1 parameter" : "2 or more parameters"}`, checkInput = (value, expected, label = unnamed2) => {
	is(value, expected) || throwError$3(writeCreationMismatchMessage(label, describeValue(value), describeValue(expected)));
}, checkHeld = (value, label = unnamed2, kind = "Type") => {
	value === void 0 && throwError$3(writeCreationMismatchMessage(label, describeValue(value), `the ${kind} it was at build`));
}, isValidator = (value) => isPrototypeOf.call(validatorMethods, value) || isPrototypeOf.call(validatorPrototype, value), describeValue = (value) => isValidator(value) ? Reflect.getOwnPropertyDescriptor(value, "expression") ? String(value) : "a Type" : typeof value == "string" ? JSON.stringify(value) : typeof value == "function" ? "a function" : typeof value == "object" && value ? "an object" : String(value), writeCreationMismatchMessage = (label, actual, expected) => `${label} is ${actual}, but was precompiled as ${expected}`, deepFreeze = (value) => {
	if (value && typeof value == "object" && !Object.isFrozen(value)) for (let k in freeze(value)) deepFreeze(value[k]);
	return value;
}, integerParseError = {
	code: "predicate",
	description: "an integer in the range Number.MIN_SAFE_INTEGER to Number.MAX_SAFE_INTEGER",
	meta: { keyword: "string.integer.parse" }
}, parseInteger = (s, ctx, says) => {
	let parsed = Number.parseInt(s);
	return Number.isSafeInteger(parsed) ? parsed : ctx.error({
		...integerParseError,
		...says
	});
}, parseBoolean = (s) => s === "true", lowercaseString = (s) => s.toLowerCase(), hole1rmk9hu1qbyv9h, unionp8batl0sdnsnhAllows = (data, ctx) => {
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
}, intersection9vnb5803vfke5Allows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersection5et56k08qt8isAllows, data, "pattern", "a string") && !failsIn(ctx, intersection5et56k08qt8isAllows, data, "title-template", "a string") : !failsWith(ctx, data, "domain", "an object"), union4l1g7x1n1ktm4Allows = (data, ctx) => !failsWith(ctx, data, "union", "never"), union1q4sc5402zeon2Allows = (data, ctx) => {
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
}, intersectionjwoce80uu70f1Allows = (data, ctx) => Number.isFinite(data) ? !(data % 1 != 0 && failsWith(ctx, data, "divisor", "an integer") || !(data > 0) && failsWith(ctx, data, "min", "positive")) : !failsWith(ctx, data, "domain", "a number"), intersectionjwoce80uu70f1$1 = [intersectionjwoce80uu70f1Allows], intersectionjwoce80uu70f1Node = freeze({
	tApply: intersectionjwoce80uu70f1$1[0],
	allows: intersectionjwoce80uu70f1$1[0]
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
}((value, ctx) => nonArrayObject(value, ctx)), plainObject, mergeStrategiesSchema, extendsObjectSchema, extendsDeclarationInputSchema), trimTrailingSlashes = (value) => value.replace(/\/+$/, ""), stripBranchRefPrefix = (ref) => ref.replace(/^refs\/heads\//, ""), stripTagRefPrefix = (ref) => ref.replace(/^refs\/tags\//, ""), LOCAL_CONFIG_OPEN_FLAGS = constants.O_RDONLY | (typeof constants.O_NOFOLLOW == "number" ? constants.O_NOFOLLOW : 0), LOCAL_CONFIG_CWD_FLAGS = constants.O_RDONLY | (typeof constants.O_DIRECTORY == "number" ? constants.O_DIRECTORY : 0), LocalConfigFileBoundaryError = class extends Error {
	reason;
	constructor(message, reason) {
		super(message), this.reason = reason, this.name = "LocalConfigFileBoundaryError";
	}
}, isPathWithinBase = (parent, candidate) => {
	let relativePath = relative(parent, candidate);
	return !(!relativePath || relativePath === ".." || relativePath.startsWith(`..${sep$1}`) || isAbsolute(relativePath));
}, sameFile = (opened, canonical) => opened.dev === canonical.dev && opened.ino === canonical.ino, assertSameFile = (opened, canonical) => {
	if (!sameFile(opened, canonical)) throw new LocalConfigFileBoundaryError("Local config path changed while it was being opened.", "changed");
}, createLocalConfigFileReader = (fileSystem) => async (path, cwd) => {
	let cwdHandle = await fileSystem.open(cwd, LOCAL_CONFIG_CWD_FLAGS);
	try {
		let canonicalCwd = await fileSystem.realpath(cwd), cwdIdentity = await cwdHandle.stat();
		assertSameFile(cwdIdentity, await fileSystem.stat(canonicalCwd));
		let handle = await fileSystem.open(path, LOCAL_CONFIG_OPEN_FLAGS);
		try {
			let canonicalPath = await fileSystem.realpath(path);
			if (!isPathWithinBase(canonicalCwd, canonicalPath)) throw new LocalConfigFileBoundaryError("Local config path must remain within cwd.", "outside-cwd");
			let [openedIdentity, canonicalIdentity] = await Promise.all([handle.stat(), fileSystem.stat(canonicalPath)]);
			assertSameFile(openedIdentity, canonicalIdentity), assertSameFile(cwdIdentity, await fileSystem.stat(canonicalCwd));
			let contents = await handle.readFile({ encoding: "utf8" });
			return assertSameFile(cwdIdentity, await fileSystem.stat(canonicalCwd)), {
				contents,
				canonicalCwd,
				canonicalPath
			};
		} finally {
			await handle.close();
		}
	} finally {
		await cwdHandle.close();
	}
}, createNodeLocalConfigFileReader = () => createLocalConfigFileReader({
	open,
	realpath,
	stat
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
// node_modules/js-yaml/dist/js-yaml.mjs
var NOT_RESOLVED = Symbol("NOT_RESOLVED");
function defineScalarTag(tagName, options) {
	return {
		tagName,
		nodeKind: "scalar",
		implicit: options.implicit ?? !1,
		matchByTagPrefix: options.matchByTagPrefix ?? !1,
		implicitFirstChars: options.implicitFirstChars ?? null,
		resolve: options.resolve,
		checkPattern: options.checkPattern ?? ((source) => options.resolve(source, !1, tagName) !== NOT_RESOLVED),
		identify: options.identify,
		represent: options.represent ?? ((data) => String(data)),
		representTagName: options.representTagName ?? (() => tagName)
	};
}
function defineSequenceTag(tagName, options) {
	let carrierIsResult = options.finalize === void 0;
	return {
		tagName,
		nodeKind: "sequence",
		implicit: !1,
		matchByTagPrefix: options.matchByTagPrefix ?? !1,
		create: options.create,
		addItem: options.addItem,
		finalize: options.finalize ?? ((carrier) => carrier),
		carrierIsResult,
		identify: options.identify,
		represent: options.represent ?? ((data) => data),
		representTagName: options.representTagName ?? (() => tagName)
	};
}
function defineMappingTag(tagName, options) {
	let carrierIsResult = options.finalize === void 0;
	return {
		tagName,
		nodeKind: "mapping",
		implicit: !1,
		matchByTagPrefix: options.matchByTagPrefix ?? !1,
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
var strTag = defineScalarTag("tag:yaml.org,2002:str", {
	resolve: (source) => source,
	identify: (data) => typeof data == "string"
}), NULL_VALUES$1 = [
	"",
	"~",
	"null",
	"Null",
	"NULL"
], nullCoreTag = defineScalarTag("tag:yaml.org,2002:null", {
	implicit: !0,
	implicitFirstChars: [
		"",
		"~",
		"n",
		"N"
	],
	resolve: (source) => NULL_VALUES$1.indexOf(source) === -1 ? NOT_RESOLVED : null,
	identify: (object) => object === null,
	represent: () => "null"
}), nullJsonTag = defineScalarTag("tag:yaml.org,2002:null", {
	implicit: !0,
	implicitFirstChars: ["n"],
	resolve: (source, isExplicit) => source === "null" || isExplicit && source === "" ? null : NOT_RESOLVED,
	identify: (object) => object === null,
	represent: () => "null"
}), NULL_VALUES = [
	"",
	"~",
	"null",
	"Null",
	"NULL"
], nullYaml11Tag = defineScalarTag("tag:yaml.org,2002:null", {
	implicit: !0,
	implicitFirstChars: [
		"",
		"~",
		"n",
		"N"
	],
	resolve: (source) => NULL_VALUES.indexOf(source) === -1 ? NOT_RESOLVED : null,
	identify: (object) => object === null,
	represent: () => "null"
}), TRUE_VALUES$2 = [
	"true",
	"True",
	"TRUE"
], FALSE_VALUES$2 = [
	"false",
	"False",
	"FALSE"
], boolCoreTag = defineScalarTag("tag:yaml.org,2002:bool", {
	implicit: !0,
	implicitFirstChars: [
		"t",
		"T",
		"f",
		"F"
	],
	resolve: (source) => TRUE_VALUES$2.indexOf(source) !== -1 || FALSE_VALUES$2.indexOf(source) === -1 && NOT_RESOLVED,
	identify: (object) => Object.prototype.toString.call(object) === "[object Boolean]",
	represent: (object) => object ? "true" : "false"
}), TRUE_VALUES$1 = ["true"], FALSE_VALUES$1 = ["false"], boolJsonTag = defineScalarTag("tag:yaml.org,2002:bool", {
	implicit: !0,
	implicitFirstChars: ["t", "f"],
	resolve: (source) => TRUE_VALUES$1.indexOf(source) !== -1 || FALSE_VALUES$1.indexOf(source) === -1 && NOT_RESOLVED,
	identify: (object) => Object.prototype.toString.call(object) === "[object Boolean]",
	represent: (object) => object ? "true" : "false"
}), TRUE_VALUES = [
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
], FALSE_VALUES = [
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
], boolYaml11Tag = defineScalarTag("tag:yaml.org,2002:bool", {
	implicit: !0,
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
	resolve: (source) => TRUE_VALUES.indexOf(source) !== -1 || FALSE_VALUES.indexOf(source) === -1 && NOT_RESOLVED,
	identify: (object) => Object.prototype.toString.call(object) === "[object Boolean]",
	represent: (object) => object ? "true" : "false"
}), YAML_INTEGER_IMPLICIT_PATTERN$1 = RegExp("^(?:0o[0-7]+|0x[0-9a-fA-F]+|[-+]?[0-9]+)$"), YAML_INTEGER_EXPLICIT_PATTERN$1 = RegExp("^(?:[-+]?0b[0-1]+|[-+]?0o[0-7]+|[-+]?0x[0-9a-fA-F]+|[-+]?[0-9]+)$");
function parseYamlInteger$2(source) {
	let value = source, sign = 1;
	return (value[0] === "-" || value[0] === "+") && (value[0] === "-" && (sign = -1), value = value.slice(1)), value.startsWith("0b") ? sign * parseInt(value.slice(2), 2) : value.startsWith("0o") ? sign * parseInt(value.slice(2), 8) : value.startsWith("0x") ? sign * parseInt(value.slice(2), 16) : sign * parseInt(value, 10);
}
function checkYamlInteger$2(source) {
	return YAML_INTEGER_IMPLICIT_PATTERN$1.test(source);
}
var intCoreTag = defineScalarTag("tag:yaml.org,2002:int", {
	implicit: !0,
	implicitFirstChars: [
		"-",
		"+",
		..."0123456789"
	],
	resolve: function(source, isExplicit) {
		if (isExplicit) {
			if (!YAML_INTEGER_EXPLICIT_PATTERN$1.test(source)) return NOT_RESOLVED;
		} else if (!checkYamlInteger$2(source)) return NOT_RESOLVED;
		let result = parseYamlInteger$2(source);
		return Number.isFinite(result) ? result : NOT_RESOLVED;
	},
	checkPattern: checkYamlInteger$2,
	identify: (object) => Number.isInteger(object) && !Object.is(object, -0) && object.toString(10).indexOf("e") < 0,
	represent: (object) => object.toString(10)
}), YAML_INTEGER_IMPLICIT_PATTERN = RegExp("^-?(?:0|[1-9][0-9]*)$"), YAML_INTEGER_EXPLICIT_PATTERN = RegExp("^(?:[-+]?0b[0-1]+|[-+]?0o[0-7]+|[-+]?0x[0-9a-fA-F]+|[-+]?[0-9]+)$");
function parseYamlInteger$1(source) {
	let value = source, sign = 1;
	return (value[0] === "-" || value[0] === "+") && (value[0] === "-" && (sign = -1), value = value.slice(1)), value.startsWith("0b") ? sign * parseInt(value.slice(2), 2) : value.startsWith("0o") ? sign * parseInt(value.slice(2), 8) : value.startsWith("0x") ? sign * parseInt(value.slice(2), 16) : sign * parseInt(value, 10);
}
function checkYamlInteger$1(source) {
	return YAML_INTEGER_IMPLICIT_PATTERN.test(source);
}
var intJsonTag = defineScalarTag("tag:yaml.org,2002:int", {
	implicit: !0,
	implicitFirstChars: ["-", ..."0123456789"],
	resolve: function(source, isExplicit) {
		if (isExplicit) {
			if (!YAML_INTEGER_EXPLICIT_PATTERN.test(source)) return NOT_RESOLVED;
		} else if (!checkYamlInteger$1(source)) return NOT_RESOLVED;
		let result = parseYamlInteger$1(source);
		return Number.isFinite(result) ? result : NOT_RESOLVED;
	},
	checkPattern: checkYamlInteger$1,
	identify: (object) => Number.isInteger(object) && !Object.is(object, -0) && object.toString(10).indexOf("e") < 0,
	represent: (object) => object.toString(10)
}), YAML_INTEGER_PATTERN = RegExp("^(?:[-+]?0b[0-1_]+|[-+]?0[0-7_]+|[-+]?0x[0-9a-fA-F_]+|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+|[-+]?(?:0|[1-9][0-9_]*))$");
function parseYamlInteger(source) {
	let value = source.replace(/_/g, ""), sign = 1;
	if ((value[0] === "-" || value[0] === "+") && (value[0] === "-" && (sign = -1), value = value.slice(1)), value.startsWith("0b")) return sign * parseInt(value.slice(2), 2);
	if (value.startsWith("0x")) return sign * parseInt(value.slice(2), 16);
	if (value.includes(":")) {
		let result = 0;
		for (let part of value.split(":")) result = result * 60 + Number(part);
		return sign * result;
	}
	return value !== "0" && value[0] === "0" ? sign * parseInt(value, 8) : sign * parseInt(value, 10);
}
function checkYamlInteger(source) {
	return YAML_INTEGER_PATTERN.test(source);
}
var intYaml11Tag = defineScalarTag("tag:yaml.org,2002:int", {
	implicit: !0,
	implicitFirstChars: [
		"-",
		"+",
		..."0123456789"
	],
	resolve: function(source) {
		if (!checkYamlInteger(source)) return NOT_RESOLVED;
		let result = parseYamlInteger(source);
		return Number.isFinite(result) ? result : NOT_RESOLVED;
	},
	checkPattern: checkYamlInteger,
	identify: (object) => Number.isInteger(object) && !Object.is(object, -0) && object.toString(10).indexOf("e") < 0,
	represent: (object) => object.toString(10)
}), YAML_FLOAT_PATTERN$1 = RegExp("^(?:[-+]?[0-9]+(?:\\.[0-9]*)?(?:[eE][-+]?[0-9]+)?|[-+]?\\.[0-9]+(?:[eE][-+]?[0-9]+)?|[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$"), YAML_FLOAT_SPECIAL_PATTERN$1 = RegExp("^(?:[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
function checkYamlFloat$2(source) {
	return YAML_FLOAT_PATTERN$1.test(source);
}
var floatCoreTag = defineScalarTag("tag:yaml.org,2002:float", {
	implicit: !0,
	implicitFirstChars: [
		"-",
		"+",
		".",
		..."0123456789"
	],
	resolve: function(source) {
		if (!checkYamlFloat$2(source)) return NOT_RESOLVED;
		let value = source.toLowerCase(), sign = value[0] === "-" ? -1 : 1;
		if ("+-".includes(value[0]) && (value = value.slice(1)), value === ".inf") return sign === 1 ? 1e400 : -1e400;
		if (value === ".nan") return NaN;
		let result = sign * parseFloat(value);
		return Number.isFinite(result) || YAML_FLOAT_SPECIAL_PATTERN$1.test(source) ? result : NOT_RESOLVED;
	},
	checkPattern: checkYamlFloat$2,
	identify: (object) => typeof object == "number" && (!Number.isInteger(object) || Object.is(object, -0) || object.toString(10).indexOf("e") >= 0),
	represent: function(object) {
		if (isNaN(object)) return ".nan";
		if (object === 1e400) return ".inf";
		if (object === -1e400) return "-.inf";
		if (Object.is(object, -0)) return "-0.0";
		let result = object.toString(10);
		return /^[-+]?[0-9]+e/.test(result) ? result.replace("e", ".e") : result;
	}
}), YAML_FLOAT_IMPLICIT_PATTERN = RegExp("^-?(?:0|[1-9][0-9]*)(?:\\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$"), YAML_FLOAT_EXPLICIT_PATTERN = RegExp("^(?:[-+]?[0-9]+(?:\\.[0-9]*)?(?:[eE][-+]?[0-9]+)?|[-+]?\\.[0-9]+(?:[eE][-+]?[0-9]+)?|[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
function checkYamlFloat$1(source) {
	return YAML_FLOAT_IMPLICIT_PATTERN.test(source);
}
var floatJsonTag = defineScalarTag("tag:yaml.org,2002:float", {
	implicit: !0,
	implicitFirstChars: ["-", ..."0123456789"],
	resolve: function(source, isExplicit) {
		if (isExplicit) {
			if (!YAML_FLOAT_EXPLICIT_PATTERN.test(source)) return NOT_RESOLVED;
			let value = source.toLowerCase(), sign = value[0] === "-" ? -1 : 1;
			if ("+-".includes(value[0]) && (value = value.slice(1)), value === ".inf") return sign === 1 ? 1e400 : -1e400;
			if (value === ".nan") return NaN;
			let result = sign * parseFloat(value);
			return Number.isFinite(result) ? result : NOT_RESOLVED;
		}
		if (!checkYamlFloat$1(source)) return NOT_RESOLVED;
		let result = Number(source);
		return Number.isFinite(result) ? result : NOT_RESOLVED;
	},
	checkPattern: checkYamlFloat$1,
	identify: (object) => typeof object == "number" && (!Number.isInteger(object) || Object.is(object, -0) || object.toString(10).indexOf("e") >= 0),
	represent: function(object) {
		if (isNaN(object)) return ".nan";
		if (object === 1e400) return ".inf";
		if (object === -1e400) return "-.inf";
		if (Object.is(object, -0)) return "-0.0";
		let result = object.toString(10);
		return /^[-+]?[0-9]+e/.test(result) ? result.replace("e", ".e") : result;
	}
}), YAML_FLOAT_PATTERN = RegExp("^(?:[-+]?(?:(?:[0-9][0-9_]*)?\\.[0-9_]*)(?:[eE][-+][0-9]+)?|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\\.[0-9_]*|[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$"), YAML_FLOAT_SPECIAL_PATTERN = RegExp("^(?:[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
function checkYamlFloat(source) {
	return YAML_FLOAT_PATTERN.test(source);
}
var floatYaml11Tag = defineScalarTag("tag:yaml.org,2002:float", {
	implicit: !0,
	implicitFirstChars: [
		"-",
		"+",
		".",
		..."0123456789"
	],
	resolve: function(source) {
		if (!checkYamlFloat(source)) return NOT_RESOLVED;
		let value = source.toLowerCase().replace(/_/g, ""), sign = value[0] === "-" ? -1 : 1;
		if ("+-".includes(value[0]) && (value = value.slice(1)), value === ".inf") return sign === 1 ? 1e400 : -1e400;
		if (value === ".nan") return NaN;
		let result = 0;
		if (value.includes(":")) {
			for (let part of value.split(":")) result = result * 60 + Number(part);
			result *= sign;
		} else result = sign * parseFloat(value);
		return Number.isFinite(result) || YAML_FLOAT_SPECIAL_PATTERN.test(source) ? result : NOT_RESOLVED;
	},
	checkPattern: checkYamlFloat,
	identify: (object) => typeof object == "number" && (!Number.isInteger(object) || Object.is(object, -0) || object.toString(10).indexOf("e") >= 0),
	represent: function(object) {
		if (isNaN(object)) return ".nan";
		if (object === 1e400) return ".inf";
		if (object === -1e400) return "-.inf";
		if (Object.is(object, -0)) return "-0.0";
		let result = object.toString(10);
		return /^[-+]?[0-9]+e/.test(result) ? result.replace("e", ".e") : result;
	}
}), mergeTag = defineScalarTag("tag:yaml.org,2002:merge", {
	implicit: !0,
	implicitFirstChars: ["<"],
	resolve: (source, isExplicit) => source === "<<" || isExplicit && source === "" ? "<<" : NOT_RESOLVED,
	identify: () => !1
}), BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/, binaryTag = defineScalarTag("tag:yaml.org,2002:binary", {
	resolve: function(source) {
		let input = source.replace(/\s/g, "");
		if (input.length % 4 != 0 || !BASE64_PATTERN.test(input)) return NOT_RESOLVED;
		let binary = atob(input), result = new Uint8Array(binary.length);
		for (let index = 0; index < binary.length; index++) result[index] = binary.charCodeAt(index);
		return result;
	},
	identify: (object) => Object.prototype.toString.call(object) === "[object Uint8Array]",
	represent: function(object) {
		let binary = "";
		for (let index = 0; index < object.length; index++) binary += String.fromCharCode(object[index]);
		return btoa(binary);
	}
}), YAML_DATE_REGEXP = RegExp("^([0-9][0-9][0-9][0-9])-([0-9][0-9])-([0-9][0-9])$"), YAML_TIMESTAMP_REGEXP = RegExp("^([0-9][0-9][0-9][0-9])-([0-9][0-9]?)-([0-9][0-9]?)(?:[Tt]|[ \\t]+)([0-9][0-9]?):([0-9][0-9]):([0-9][0-9])(?:\\.([0-9]*))?(?:[ \\t]*(Z|([-+])([0-9][0-9]?)(?::([0-9][0-9]))?))?$");
function makeUtcDate(year, month, day, hour = 0, minute = 0, second = 0, fraction = 0) {
	let date = new Date(Date.UTC(year, month, day, hour, minute, second, fraction));
	return date.setUTCFullYear(year, month, day), date;
}
var timestampTag = defineScalarTag("tag:yaml.org,2002:timestamp", {
	implicit: !0,
	implicitFirstChars: [..."0123456789"],
	resolve: function(source) {
		let match = YAML_DATE_REGEXP.exec(source);
		if (match === null && (match = YAML_TIMESTAMP_REGEXP.exec(source)), match === null) return NOT_RESOLVED;
		let year = +match[1], month = match[2] - 1, day = +match[3];
		if (!match[4]) {
			let date = makeUtcDate(year, month, day);
			return date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day ? NOT_RESOLVED : date;
		}
		let hour = +match[4], minute = +match[5], second = +match[6], fraction = 0;
		if (hour > 23 || minute > 59 || second > 59) return NOT_RESOLVED;
		if (match[7]) {
			let value = match[7].slice(0, 3);
			for (; value.length < 3;) value += "0";
			fraction = +value;
		}
		let date = makeUtcDate(year, month, day, hour, minute, second, fraction);
		if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return NOT_RESOLVED;
		if (match[9]) {
			let offsetHour = +match[10], offsetMinute = +(match[11] || 0);
			if (offsetHour > 23 || offsetMinute > 59) return NOT_RESOLVED;
			let offset = (offsetHour * 60 + offsetMinute) * 6e4;
			date.setTime(date.getTime() - (match[9] === "-" ? -offset : offset));
		}
		return date;
	},
	checkPattern: function(source) {
		return YAML_DATE_REGEXP.test(source) || YAML_TIMESTAMP_REGEXP.test(source);
	},
	identify: (object) => {
		if (!(object instanceof Date)) return !1;
		let year = object.getUTCFullYear();
		return year >= 0 && year <= 9999;
	},
	represent: (object) => object.toISOString()
}), seqTag = defineSequenceTag("tag:yaml.org,2002:seq", {
	create: () => [],
	addItem: (container, item) => {
		container.push(item);
	},
	identify: Array.isArray
});
function isPlainObject$2(data) {
	if (typeof data != "object" || !data || Array.isArray(data)) return !1;
	let prototype = Object.getPrototypeOf(data);
	return prototype === null || prototype === Object.prototype;
}
function pick(object, keys) {
	let result = {};
	for (let key of keys) object[key] !== void 0 && (result[key] = object[key]);
	return result;
}
var omapTag = defineSequenceTag("tag:yaml.org,2002:omap", {
	create: () => ({
		list: [],
		seen: new Set()
	}),
	addItem: (carrier, item) => {
		let key;
		if (item instanceof Map) {
			if (item.size !== 1) return "cannot resolve an ordered map item";
			key = item.keys().next().value;
		} else if (isPlainObject$2(item)) {
			let itemKeys = Object.keys(item);
			if (itemKeys.length !== 1) return "cannot resolve an ordered map item";
			key = itemKeys[0];
		} else return "cannot resolve an ordered map item";
		return carrier.seen.has(key) ? "duplicate key in ordered map" : (carrier.seen.add(key), carrier.list.push(item), "");
	},
	finalize: (carrier) => carrier.list,
	identify: () => !1
}), pairsTag = defineSequenceTag("tag:yaml.org,2002:pairs", {
	create: () => [],
	addItem: (container, item) => {
		if (item instanceof Map) return item.size === 1 ? (container.push(item.entries().next().value), "") : "cannot resolve a pairs item";
		if (Object.prototype.toString.call(item) !== "[object Object]") return "cannot resolve a pairs item";
		let object = item, keys = Object.keys(object);
		return keys.length === 1 ? (container.push([keys[0], object[keys[0]]]), "") : "cannot resolve a pairs item";
	},
	identify: () => !1
}), mapTag = defineMappingTag("tag:yaml.org,2002:map", {
	create: () => ({}),
	identify: isPlainObject$2,
	represent: (o) => {
		let map = new Map();
		for (let key of Object.keys(o)) map.set(key, o[key]);
		return map;
	},
	addPair: (container, key, value) => {
		if (typeof key == "object" && key) return "object-based map does not support complex keys";
		let normalizedKey = String(key);
		return normalizedKey === "__proto__" ? Object.defineProperty(container, normalizedKey, {
			value,
			enumerable: !0,
			configurable: !0,
			writable: !0
		}) : container[normalizedKey] = value, "";
	},
	has: (container, key) => typeof key == "object" && key ? !1 : Object.prototype.hasOwnProperty.call(container, String(key)),
	keys: (container) => Object.keys(container),
	get: (container, key) => {
		let normalizedKey = String(key);
		return Object.prototype.hasOwnProperty.call(container, normalizedKey) ? container[normalizedKey] : null;
	}
}), setTag = defineMappingTag("tag:yaml.org,2002:set", {
	create: () => new Set(),
	identify: (data) => data instanceof Set,
	represent: (data) => {
		let map = new Map();
		for (let key of data) map.set(key, null);
		return map;
	},
	addPair: (container, key, value) => value === null ? (container.add(key), "") : "cannot resolve a set item",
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
	let result = [];
	for (let tag of tags) {
		let index = result.length;
		for (let previousIndex = 0; previousIndex < result.length; previousIndex++) {
			let previous = result[previousIndex];
			if (previous.nodeKind === tag.nodeKind && previous.tagName === tag.tagName && previous.matchByTagPrefix === tag.matchByTagPrefix) {
				index = previousIndex;
				break;
			}
		}
		result[index] = tag;
	}
	return result;
}
var Schema = class Schema {
	tags;
	implicitScalarTags;
	implicitScalarByFirstChar;
	implicitScalarAnyFirstChar;
	defaultScalarTag;
	defaultSequenceTag;
	defaultMappingTag;
	exact;
	prefix;
	constructor(tags) {
		let compiledTags = compileTags(tags), implicitScalarTags = [], exact = createTagDefinitionMap(), prefix = createTagDefinitionListMap();
		for (let tag of compiledTags) {
			if (tag.nodeKind === "scalar" && tag.implicit) {
				if (tag.matchByTagPrefix) throw Error("Implicit scalar tags cannot match by tag prefix");
				implicitScalarTags.push(tag);
			}
			switch (tag.nodeKind) {
				case "scalar":
					tag.matchByTagPrefix ? prefix.scalar.push(tag) : exact.scalar[tag.tagName] = tag;
					break;
				case "sequence":
					tag.matchByTagPrefix ? prefix.sequence.push(tag) : exact.sequence[tag.tagName] = tag;
					break;
				case "mapping": tag.matchByTagPrefix ? prefix.mapping.push(tag) : exact.mapping[tag.tagName] = tag;
			}
		}
		let implicitScalarAnyFirstChar = implicitScalarTags.filter((tag) => tag.implicitFirstChars === null), keys = new Set();
		for (let tag of implicitScalarTags) if (tag.implicitFirstChars !== null) for (let key of tag.implicitFirstChars) keys.add(key);
		let implicitScalarByFirstChar = new Map();
		for (let key of keys) implicitScalarByFirstChar.set(key, implicitScalarTags.filter((tag) => tag.implicitFirstChars === null || tag.implicitFirstChars.indexOf(key) !== -1));
		let defaultScalarTag = exact.scalar["tag:yaml.org,2002:str"];
		if (!defaultScalarTag) throw Error("schema does not define the default scalar tag (tag:yaml.org,2002:str)");
		this.tags = compiledTags, this.implicitScalarTags = implicitScalarTags, this.implicitScalarByFirstChar = implicitScalarByFirstChar, this.implicitScalarAnyFirstChar = implicitScalarAnyFirstChar, this.defaultScalarTag = defaultScalarTag, this.defaultSequenceTag = exact.sequence["tag:yaml.org,2002:seq"], this.defaultMappingTag = exact.mapping["tag:yaml.org,2002:map"], this.exact = exact, this.prefix = prefix;
	}
	lookupScalarTag(tagName) {
		let exactTag = this.exact.scalar[tagName];
		if (exactTag) return exactTag;
		for (let tag of this.prefix.scalar) if (tagName.startsWith(tag.tagName)) return tag;
	}
	lookupSequenceTag(tagName) {
		let exactTag = this.exact.sequence[tagName];
		if (exactTag) return exactTag;
		for (let tag of this.prefix.sequence) if (tagName.startsWith(tag.tagName)) return tag;
	}
	lookupMappingTag(tagName) {
		let exactTag = this.exact.mapping[tagName];
		if (exactTag) return exactTag;
		for (let tag of this.prefix.mapping) if (tagName.startsWith(tag.tagName)) return tag;
	}
	resolveImplicitScalarTag(source) {
		let candidates = this.implicitScalarByFirstChar.get(source.charAt(0)) ?? this.implicitScalarAnyFirstChar;
		for (let tag of candidates) {
			let value = tag.resolve(source, !1, tag.tagName);
			if (value !== NOT_RESOLVED) return {
				value,
				tag
			};
		}
		let tag = this.defaultScalarTag;
		return {
			value: tag.resolve(source, !1, tag.tagName),
			tag
		};
	}
	checkImplicitScalarTag(source) {
		let candidates = this.implicitScalarByFirstChar.get(source.charAt(0)) ?? this.implicitScalarAnyFirstChar;
		for (let tag of candidates) if (tag.checkPattern(source)) return tag;
		return this.defaultScalarTag;
	}
	withTags(...tags) {
		let flatTags = [];
		for (let tag of tags) flatTags = flatTags.concat(tag);
		return new Schema([...this.tags, ...flatTags]);
	}
}, FAILSAFE_SCHEMA = new Schema([
	strTag,
	seqTag,
	mapTag
]);
new Schema([
	...FAILSAFE_SCHEMA.tags,
	nullJsonTag,
	boolJsonTag,
	intJsonTag,
	floatJsonTag
]);
var CORE_SCHEMA = new Schema([
	...FAILSAFE_SCHEMA.tags,
	nullCoreTag,
	boolCoreTag,
	intCoreTag,
	floatCoreTag
]);
new Schema([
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
]).withTags({
	...intYaml11Tag,
	checkPattern: (source) => intYaml11Tag.checkPattern(source) || intCoreTag.checkPattern(source)
}, {
	...floatYaml11Tag,
	checkPattern: (source) => floatYaml11Tag.checkPattern(source) || floatCoreTag.checkPattern(source)
}), defineMappingTag("tag:yaml.org,2002:map", {
	create: () => new Map(),
	addPair: (container, key, value) => (container.set(key, value), ""),
	has: (container, key) => container.has(key),
	keys: (container) => container.keys(),
	get: (container, key) => container.get(key),
	identify: (data) => data instanceof Map || isPlainObject$2(data),
	represent: (data) => {
		if (data instanceof Map) return data;
		let map = new Map(), obj = data;
		for (let key of Object.keys(obj)) map.set(key, obj[key]);
		return map;
	}
});
var MAX_SEQ_KEY_ITEMS = 20, MAX_SEQ_KEY_LENGTH = 256;
function normalizeKey(key) {
	if (Array.isArray(key)) {
		let result = "";
		for (let index = 0; index < key.length; index++) {
			if (index === MAX_SEQ_KEY_ITEMS || result.length === MAX_SEQ_KEY_LENGTH) return result + "...";
			let item = key[index];
			if (Array.isArray(item)) return null;
			index > 0 && (result += ",");
			let remaining = MAX_SEQ_KEY_LENGTH - result.length;
			if (item == null) item = "";
			else if (typeof item == "object") {
				let cls = Object.prototype.toString.call(item);
				cls === "[object Object]" ? item = "[object Object]" : cls === "[object Uint8Array]" && (item = "[Binary]");
			}
			let part = String(item);
			if (part.length > remaining) return result + part.slice(0, remaining) + "...";
			result += part;
		}
		return result;
	}
	if (typeof key == "object" && key) {
		let cls = Object.prototype.toString.call(key);
		if (cls === "[object Object]") return "[object Object]";
		if (cls === "[object Uint8Array]") return null;
	}
	return String(key);
}
defineMappingTag("tag:yaml.org,2002:map", {
	create: () => ({}),
	identify: isPlainObject$2,
	represent: (o) => {
		let map = new Map();
		for (let key of Object.keys(o)) map.set(key, o[key]);
		return map;
	},
	addPair: (container, key, value) => {
		let normalizedKey = normalizeKey(key);
		return normalizedKey === null ? Array.isArray(key) ? "nested arrays are not supported inside keys" : "binary keys are not supported" : (normalizedKey === "__proto__" ? Object.defineProperty(container, normalizedKey, {
			value,
			enumerable: !0,
			configurable: !0,
			writable: !0
		}) : container[normalizedKey] = value, "");
	},
	has: (container, key) => {
		let normalizedKey = normalizeKey(key);
		return normalizedKey !== null && Object.prototype.hasOwnProperty.call(container, normalizedKey);
	},
	keys: (container) => Object.keys(container),
	get: (container, key) => {
		let normalizedKey = String(key);
		return Object.prototype.hasOwnProperty.call(container, normalizedKey) ? container[normalizedKey] : null;
	}
});
var DEFAULT_SNIPPET_OPTIONS = {
	maxLength: 79,
	indent: 1,
	linesBefore: 3,
	linesAfter: 2
};
function getLine(buffer, lineStart, lineEnd, position, maxLineLength) {
	let head = "", tail = "", maxHalfLength = Math.floor(maxLineLength / 2) - 1;
	return position - lineStart > maxHalfLength && (head = " ... ", lineStart = position - maxHalfLength + head.length), lineEnd - position > maxHalfLength && (tail = " ...", lineEnd = position + maxHalfLength - tail.length), {
		str: head + buffer.slice(lineStart, lineEnd).replace(/\t/g, "\u2192") + tail,
		pos: position - lineStart + head.length
	};
}
function padStart(string, max) {
	return " ".repeat(Math.max(max - string.length, 0)) + string;
}
function makeSnippet(mark, options) {
	if (!mark.buffer) return null;
	let opts = {
		...DEFAULT_SNIPPET_OPTIONS,
		...options
	}, re = /\r?\n|\r|\0/g, lineStarts = [0], lineEnds = [], match, foundLineNo = -1;
	for (; match = re.exec(mark.buffer);) lineEnds.push(match.index), lineStarts.push(match.index + match[0].length), mark.position <= match.index && foundLineNo < 0 && (foundLineNo = lineStarts.length - 2);
	foundLineNo < 0 && (foundLineNo = lineStarts.length - 1);
	let result = "", lineNoLength = Math.min(mark.line + opts.linesAfter, lineEnds.length).toString().length, maxLineLength = opts.maxLength - (opts.indent + lineNoLength + 3);
	for (let i = 1; i <= opts.linesBefore && !(foundLineNo - i < 0); i++) {
		let line = getLine(mark.buffer, lineStarts[foundLineNo - i], lineEnds[foundLineNo - i], mark.position - (lineStarts[foundLineNo] - lineStarts[foundLineNo - i]), maxLineLength);
		result = `${" ".repeat(opts.indent)}${padStart((mark.line - i + 1).toString(), lineNoLength)} | ${line.str}
${result}`;
	}
	let line = getLine(mark.buffer, lineStarts[foundLineNo], lineEnds[foundLineNo], mark.position, maxLineLength);
	result += `${" ".repeat(opts.indent)}${padStart((mark.line + 1).toString(), lineNoLength)} | ${line.str}
`, result += `${"-".repeat(opts.indent + lineNoLength + 3 + line.pos)}^
`;
	for (let i = 1; i <= opts.linesAfter && !(foundLineNo + i >= lineEnds.length); i++) {
		let line = getLine(mark.buffer, lineStarts[foundLineNo + i], lineEnds[foundLineNo + i], mark.position - (lineStarts[foundLineNo] - lineStarts[foundLineNo + i]), maxLineLength);
		result += `${" ".repeat(opts.indent)}${padStart((mark.line + i + 1).toString(), lineNoLength)} | ${line.str}
`;
	}
	return result.replace(/\n$/, "");
}
function formatError(exception, compact) {
	let where = "";
	return exception.mark ? (exception.mark.name && (where += `in "${exception.mark.name}" `), where += `(${exception.mark.line + 1}:${exception.mark.column + 1})`, !compact && exception.mark.snippet && (where += `

${exception.mark.snippet}`), `${exception.reason} ${where}`) : exception.reason;
}
var YAMLException = class YAMLException extends Error {
	reason;
	mark;
	constructor(reason, mark) {
		super(), this.name = "YAMLException", this.reason = reason, this.mark = mark, this.message = formatError(this, !1), Error.captureStackTrace && Error.captureStackTrace(this, this.constructor);
	}
	toString(compact) {
		return `${this.name}: ${formatError(this, compact)}`;
	}
	static throwAt(source, position, message, filename = "") {
		let line = 0, lineStart = 0;
		for (let index = 0; index < position; index++) {
			let ch = source.charCodeAt(index);
			ch === 10 ? (line++, lineStart = index + 1) : ch === 13 && (line++, source.charCodeAt(index + 1) === 10 && index++, lineStart = index + 1);
		}
		let mark = {
			name: filename,
			buffer: source,
			position,
			line,
			column: position - lineStart
		};
		throw mark.snippet = makeSnippet(mark), new YAMLException(message, mark);
	}
}, EVENT_ID = {
	DOCUMENT: 1,
	SEQUENCE: 2,
	MAPPING: 3,
	SCALAR: 4,
	ALIAS: 5,
	POP: 6
}, SCALAR_STYLE = {
	PLAIN: 1,
	SINGLE_QUOTED: 2,
	DOUBLE_QUOTED: 3,
	LITERAL_BLOCK: 4,
	FOLDED_BLOCK: 5
}, COLLECTION_STYLE = {
	BLOCK: 1,
	FLOW: 2
}, CHOMPING_MODE = {
	CLIP: 1,
	STRIP: 2,
	KEEP: 3
}, NO_RANGE$3 = -1;
function simpleEscapeSequence(c) {
	switch (c) {
		case 48: return "\0";
		case 97: return "\x07";
		case 98: return "\b";
		case 116:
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
var simpleEscapeCheck = Array(256), simpleEscapeMap = Array(256);
for (let i = 0; i < 256; i++) simpleEscapeCheck[i] = +!!simpleEscapeSequence(i), simpleEscapeMap[i] = simpleEscapeSequence(i);
function charFromCodepoint(c) {
	return c <= 65535 ? String.fromCharCode(c) : String.fromCharCode((c - 65536 >> 10) + 55296, (c - 65536 & 1023) + 56320);
}
function fromHexCode$1(c) {
	return c >= 48 && c <= 57 ? c - 48 : (c | 32) - 87;
}
function escapedHexLen$1(c) {
	return c === 120 ? 2 : c === 117 ? 4 : 8;
}
function skipFoldedBreaks(input, position, end) {
	let breaks = 0;
	for (; position < end;) {
		let ch = input.charCodeAt(position);
		if (ch === 10) breaks++, position++;
		else if (ch === 13) breaks++, position++, input.charCodeAt(position) === 10 && position++;
		else if (ch === 32 || ch === 9) position++;
		else break;
	}
	return {
		position,
		breaks
	};
}
function foldedBreaks(count) {
	return count === 1 ? " " : "\n".repeat(count - 1);
}
function getPlainValue(input, start, end) {
	let result = "", position = start, captureStart = start, captureEnd = start;
	for (; position < end;) {
		let ch = input.charCodeAt(position);
		if (ch === 10 || ch === 13) {
			result += input.slice(captureStart, captureEnd);
			let fold = skipFoldedBreaks(input, position, end);
			result += foldedBreaks(fold.breaks), position = captureStart = captureEnd = fold.position;
		} else position++, ch !== 32 && ch !== 9 && (captureEnd = position);
	}
	return result + input.slice(captureStart, captureEnd);
}
function getSingleQuotedValue(input, start, end) {
	let result = "", position = start, captureStart = start, captureEnd = start;
	for (; position < end;) {
		let ch = input.charCodeAt(position);
		if (ch === 39) result += input.slice(captureStart, position) + "'", position += 2, captureStart = captureEnd = position;
		else if (ch === 10 || ch === 13) {
			result += input.slice(captureStart, captureEnd);
			let fold = skipFoldedBreaks(input, position, end);
			result += foldedBreaks(fold.breaks), position = captureStart = captureEnd = fold.position;
		} else position++, ch !== 32 && ch !== 9 && (captureEnd = position);
	}
	return result + input.slice(captureStart, end);
}
function getDoubleQuotedValue(input, start, end) {
	let result = "", position = start, captureStart = start, captureEnd = start;
	for (; position < end;) {
		let ch = input.charCodeAt(position);
		if (ch === 92) {
			result += input.slice(captureStart, position), position++;
			let escaped = input.charCodeAt(position);
			if (escaped === 10 || escaped === 13) position = skipFoldedBreaks(input, position, end).position;
			else if (escaped < 256 && simpleEscapeCheck[escaped]) result += simpleEscapeMap[escaped], position++;
			else {
				let hexLength = escapedHexLen$1(escaped), hexResult = 0;
				for (; hexLength > 0; hexLength--) {
					position++;
					let digit = fromHexCode$1(input.charCodeAt(position));
					hexResult = (hexResult << 4) + digit;
				}
				result += charFromCodepoint(hexResult), position++;
			}
			captureStart = captureEnd = position;
		} else if (ch === 10 || ch === 13) {
			result += input.slice(captureStart, captureEnd);
			let fold = skipFoldedBreaks(input, position, end);
			result += foldedBreaks(fold.breaks), position = captureStart = captureEnd = fold.position;
		} else position++, ch !== 32 && ch !== 9 && (captureEnd = position);
	}
	return result + input.slice(captureStart, end);
}
function getBlockValue(input, start, end, indent, chomping, folded) {
	let textIndent = indent < 0 ? 0 : indent, region = input.slice(start, end).replace(/\r\n?/g, "\n"), lines = region === "" ? [] : (region.endsWith("\n") ? region.slice(0, -1) : region).split("\n"), result = "", didReadContent = !1, emptyLines = 0, atMoreIndented = !1;
	for (let line of lines) {
		let column = 0;
		for (; column < textIndent && line.charCodeAt(column) === 32;) column++;
		if (indent < 0 || column >= line.length) {
			emptyLines++;
			continue;
		}
		let content = line.slice(textIndent), first = content.charCodeAt(0);
		folded ? first === 32 || first === 9 ? (atMoreIndented = !0, result += "\n".repeat(didReadContent ? 1 + emptyLines : emptyLines)) : atMoreIndented ? (atMoreIndented = !1, result += "\n".repeat(emptyLines + 1)) : emptyLines === 0 ? didReadContent && (result += " ") : result += "\n".repeat(emptyLines) : result += "\n".repeat(didReadContent ? 1 + emptyLines : emptyLines), result += content, didReadContent = !0, emptyLines = 0;
	}
	return chomping === CHOMPING_MODE.KEEP ? result += "\n".repeat(didReadContent ? 1 + emptyLines : emptyLines) : chomping !== CHOMPING_MODE.STRIP && didReadContent && (result += "\n"), result;
}
function getScalarValue(input, scalar) {
	if (scalar.valueStart === NO_RANGE$3) return "";
	let { valueStart, valueEnd } = scalar;
	if (scalar.fast) return input.slice(valueStart, valueEnd);
	switch (scalar.style) {
		case SCALAR_STYLE.SINGLE_QUOTED: return getSingleQuotedValue(input, valueStart, valueEnd);
		case SCALAR_STYLE.DOUBLE_QUOTED: return getDoubleQuotedValue(input, valueStart, valueEnd);
		case SCALAR_STYLE.LITERAL_BLOCK: return getBlockValue(input, valueStart, valueEnd, scalar.indent, scalar.chomping, !1);
		case SCALAR_STYLE.FOLDED_BLOCK: return getBlockValue(input, valueStart, valueEnd, scalar.indent, scalar.chomping, !0);
		default: return getPlainValue(input, valueStart, valueEnd);
	}
}
var DEFAULT_TAG_HANDLERS = Object.assign(Object.create(null), {
	"!": "!",
	"!!": "tag:yaml.org,2002:"
});
function tagPercentDecode(source) {
	let result = "", index = 0;
	for (; index < source.length;) {
		if (source.charCodeAt(index) !== 37) {
			result += source[index++];
			continue;
		}
		let ch = parseInt(source.slice(index + 1, index + 3), 16);
		if (index += 3, ch >= 192) {
			let remaining = ch < 224 ? 1 : ch < 240 ? 2 : 3;
			for (ch &= (1 << 6 - remaining) - 1; remaining-- > 0;) ch = ch << 6 | parseInt(source.slice(index + 1, index + 3), 16) & 63, index += 3;
		}
		ch < 65536 ? result += String.fromCharCode(ch) : (ch -= 65536, result += String.fromCharCode(55296 | ch >> 10, 56320 | ch & 1023));
	}
	return result;
}
function tagNameFull(rawTag, tagHandlers) {
	if (rawTag.startsWith("!<") && rawTag.endsWith(">")) return tagPercentDecode(rawTag.slice(2, -1));
	let handleEnd = rawTag.indexOf("!", 1), handle = handleEnd === -1 ? "!" : rawTag.slice(0, handleEnd + 1);
	return tagPercentDecode(tagHandlers?.[handle] ?? DEFAULT_TAG_HANDLERS[handle] ?? handle) + tagPercentDecode(rawTag.slice(handle.length));
}
var NO_RANGE$2 = -1, MERGE_TAG_NAME = "tag:yaml.org,2002:merge", DEFAULT_CONSTRUCTOR_OPTIONS = {
	filename: "",
	schema: CORE_SCHEMA,
	json: !1,
	maxTotalMergeKeys: 1e4,
	maxAliases: -1
};
function eventPosition$1(event) {
	return "tagStart" in event && event.tagStart !== NO_RANGE$2 ? event.tagStart : "anchorStart" in event && event.anchorStart !== NO_RANGE$2 ? event.anchorStart : "valueStart" in event && event.valueStart !== NO_RANGE$2 ? event.valueStart : "start" in event ? event.start : 0;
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
	let source = getScalarValue(state.source, event), rawTag = event.tagStart === NO_RANGE$2 ? "" : state.source.slice(event.tagStart, event.tagEnd), strTag = state.schema.defaultScalarTag;
	if (rawTag !== "") {
		if (rawTag === "!") return {
			value: source,
			tag: strTag
		};
		let tagName = tagNameFull(rawTag, state.tagHandlers), scalarTag = state.schema.lookupScalarTag(tagName);
		if (scalarTag) {
			let result = scalarTag.resolve(source, !0, tagName);
			return result === NOT_RESOLVED && throwError$1(state, `cannot resolve a node with !<${tagName}> explicit tag`), {
				value: result,
				tag: scalarTag
			};
		}
		let collectionTagDef = state.schema.lookupMappingTag(tagName) ?? state.schema.lookupSequenceTag(tagName);
		if (collectionTagDef) {
			source !== "" && throwError$1(state, `cannot resolve a node with !<${tagName}> explicit tag`);
			let carrier = collectionTagDef.create(tagName);
			return {
				value: collectionTagDef.carrierIsResult ? carrier : finalizeCollection(state, state.position, collectionTagDef, carrier),
				tag: collectionTagDef
			};
		}
		throwError$1(state, `unknown scalar tag !<${tagName}>`);
	}
	return event.style === SCALAR_STYLE.PLAIN ? state.schema.resolveImplicitScalarTag(source) : {
		value: strTag.resolve(source, !1, strTag.tagName),
		tag: strTag
	};
}
function collectionTagName(state, event, defaultTagName) {
	let rawTag = event.tagStart === NO_RANGE$2 ? "" : state.source.slice(event.tagStart, event.tagEnd);
	return rawTag === "" || rawTag === "!" ? defaultTagName : tagNameFull(rawTag, state.tagHandlers);
}
function isMappingTag(tag) {
	return tag.nodeKind === "mapping";
}
function chargeMergeWork(state) {
	state.totalMergeKeys++, state.maxTotalMergeKeys !== -1 && state.totalMergeKeys > state.maxTotalMergeKeys && throwError$1(state, `merge keys exceeded maxTotalMergeKeys (${state.maxTotalMergeKeys})`);
}
function mergeKeys(state, frame, source, sourceTag) {
	chargeMergeWork(state);
	for (let sourceKey of sourceTag.keys(source)) {
		if (chargeMergeWork(state), frame.tag.has(frame.value, sourceKey)) continue;
		let err = frame.tag.addPair(frame.value, sourceKey, sourceTag.get(source, sourceKey));
		err && throwError$1(state, err), frame.overridable ??= new Set(), frame.overridable.add(sourceKey);
	}
}
function mergeSource(state, frame, source, sourceTag) {
	if (state.position = frame.keyPosition, isMappingTag(sourceTag)) mergeKeys(state, frame, source, sourceTag);
	else if (sourceTag.nodeKind === "sequence" && Array.isArray(source)) {
		source.length > 100 && throwError$1(state, "abnormal merge sequence size");
		for (let element of source) {
			let elementTag = state.nodeTags.get(element);
			elementTag || throwError$1(state, "cannot merge mappings; the provided source object is unacceptable"), mergeKeys(state, frame, element, elementTag);
		}
	} else throwError$1(state, "cannot merge mappings; the provided source object is unacceptable");
}
function addMappingValue(state, frame, key, value, tag) {
	if (state.position = frame.keyPosition, frame.keyIsMerge) {
		mergeSource(state, frame, value, tag);
		return;
	}
	!state.json && frame.tag.has(frame.value, key) && !frame.overridable?.has(key) && throwError$1(state, "duplicated mapping key");
	let err = frame.tag.addPair(frame.value, key, value);
	err && throwError$1(state, err), frame.overridable?.delete(key);
}
function addValue(state, value, tag) {
	let frame = state.frames[state.frames.length - 1];
	if (frame.kind === "document") frame.value = value, frame.hasValue = !0;
	else if (frame.kind === "sequence") {
		isMappingTag(tag) && state.nodeTags.set(value, tag);
		let err = frame.tag.addItem(frame.value, value, frame.index++);
		err && throwError$1(state, err);
	} else if (frame.hasKey) {
		let key = frame.key;
		frame.key = void 0, frame.hasKey = !1, addMappingValue(state, frame, key, value, tag);
	} else frame.key = value, frame.keyPosition = state.position, frame.hasKey = !0, frame.keyIsMerge = tag.tagName === MERGE_TAG_NAME;
}
function storeAnchor(state, event, value, tag, isValueFinal) {
	if (event.anchorStart !== NO_RANGE$2) {
		let anchor = {
			value,
			tag,
			isValueFinal
		};
		return state.anchors.set(state.source.slice(event.anchorStart, event.anchorEnd), anchor), anchor;
	}
	return null;
}
function constructFromEvents(events, options) {
	let state = {
		...DEFAULT_CONSTRUCTOR_OPTIONS,
		...options,
		events,
		documents: [],
		eventIndex: 0,
		position: 0,
		frames: [],
		anchors: new Map(),
		nodeTags: new Map(),
		tagHandlers: Object.create(null),
		totalMergeKeys: 0,
		aliasCount: 0
	};
	for (; state.eventIndex < state.events.length;) {
		let event = state.events[state.eventIndex++];
		switch (state.position = eventPosition$1(event), event.type) {
			case EVENT_ID.DOCUMENT:
				state.anchors = new Map(), state.nodeTags = new Map(), state.aliasCount = 0, state.tagHandlers = Object.create(null);
				for (let directive of event.directives) directive.kind === "tag" && (state.tagHandlers[directive.handle] = directive.prefix);
				state.frames.push({
					kind: "document",
					position: state.position,
					value: void 0,
					hasValue: !1
				});
				break;
			case EVENT_ID.SCALAR: {
				let { value, tag } = constructScalar(state, event);
				storeAnchor(state, event, value, tag, !0), addValue(state, value, tag);
				break;
			}
			case EVENT_ID.SEQUENCE: {
				let tagName = collectionTagName(state, event, "tag:yaml.org,2002:seq"), tag = state.schema.lookupSequenceTag(tagName);
				tag || throwError$1(state, `unknown sequence tag !<${tagName}>`);
				let value = tag.create(tagName), anchor = storeAnchor(state, event, value, tag, tag.carrierIsResult);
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
				let tagName = collectionTagName(state, event, "tag:yaml.org,2002:map"), tag = state.schema.lookupMappingTag(tagName);
				tag || throwError$1(state, `unknown mapping tag !<${tagName}>`);
				let value = tag.create(tagName), anchor = storeAnchor(state, event, value, tag, tag.carrierIsResult);
				state.frames.push({
					kind: "mapping",
					position: state.position,
					value,
					tag,
					anchor,
					key: void 0,
					keyPosition: state.position,
					hasKey: !1,
					keyIsMerge: !1,
					overridable: null
				});
				break;
			}
			case EVENT_ID.ALIAS: {
				state.maxAliases !== -1 && ++state.aliasCount > state.maxAliases && throwError$1(state, `aliases exceeded maxAliases (${state.maxAliases})`);
				let name = state.source.slice(event.anchorStart, event.anchorEnd), anchor = state.anchors.get(name);
				anchor || throwError$1(state, `unidentified alias "${name}"`), anchor.isValueFinal || throwError$1(state, `recursive alias "${name}" is not supported for tag ${anchor.tag.tagName} because it uses finalize()`), addValue(state, anchor.value, anchor.tag);
				break;
			}
			case EVENT_ID.POP: {
				let frame = state.frames.pop();
				if (frame.kind === "mapping" && frame.hasKey && (state.position = frame.keyPosition, throwError$1(state, "incomplete mapping pair in event stream")), frame.kind === "document") state.documents.push(frame.value);
				else {
					let value = frame.tag.carrierIsResult ? frame.value : finalizeCollection(state, frame.position, frame.tag, frame.value);
					frame.anchor && (frame.anchor.value = value, frame.anchor.isValueFinal = !0), addValue(state, value, frame.tag);
				}
			}
		}
	}
	return state.documents;
}
var NO_RANGE$1 = -1, HAS_OWN = Object.prototype.hasOwnProperty, CONTEXT_FLOW_IN = 1, CONTEXT_FLOW_OUT = 2, CONTEXT_BLOCK_IN = 3, CONTEXT_BLOCK_OUT = 4, PATTERN_NON_PRINTABLE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x84\x86-\x9F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/, PATTERN_FLOW_INDICATORS = /[,\[\]{}]/, PATTERN_TAG_HANDLE = /^(?:!|!!|![0-9A-Za-z-]+!)$/, NS_URI_CHAR = String.raw`(?:%[0-9A-Fa-f]{2}|[0-9A-Za-z\-#;/?:@&=+$,_.!~*'()\[\]])`, NS_TAG_CHAR = String.raw`(?:%[0-9A-Fa-f]{2}|[0-9A-Za-z\-#;/?:@&=+$.~*'()_])`, PATTERN_TAG_URI = RegExp(`^(?:${NS_URI_CHAR})*$`), PATTERN_TAG_SUFFIX = RegExp(`^(?:${NS_TAG_CHAR})+$`), PATTERN_TAG_PREFIX = RegExp(`^(?:!(?:${NS_URI_CHAR})*|${NS_TAG_CHAR}(?:${NS_URI_CHAR})*)$`), DEFAULT_PARSER_OPTIONS = {
	filename: "",
	maxDepth: 100
};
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
function addScalarEvent(state, valueStart, valueEnd, anchorStart, anchorEnd, tagStart, tagEnd, style, chomping = CHOMPING_MODE.CLIP, indent = -1, fast = !1) {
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
	state.position = snapshot.position, state.line = snapshot.line, state.lineStart = snapshot.lineStart, state.lineIndent = snapshot.lineIndent, state.firstTabInLine = snapshot.firstTabInLine, state.events.length = snapshot.eventsLength;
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
	let lc = c | 32;
	return lc >= 97 && lc <= 102 ? lc - 97 + 10 : -1;
}
function escapedHexLen(c) {
	return c === 120 ? 2 : c === 117 ? 4 : c === 85 ? 8 : 0;
}
function isSimpleEscape(c) {
	return c === 48 || c === 97 || c === 98 || c === 116 || c === 9 || c === 110 || c === 118 || c === 102 || c === 114 || c === 101 || c === 32 || c === 34 || c === 47 || c === 92 || c === 78 || c === 95 || c === 76 || c === 80;
}
function consumeLineBreak(state) {
	state.input.charCodeAt(state.position) === 10 ? state.position++ : (state.position++, state.input.charCodeAt(state.position) === 10 && state.position++), state.line++, state.lineStart = state.position, state.lineIndent = 0, state.firstTabInLine = -1;
}
function skipSeparationSpace(state, allowComments) {
	let lineBreaks = 0, ch = state.input.charCodeAt(state.position), hasSeparation = state.position === state.lineStart || isWsOrEol(state.input.charCodeAt(state.position - 1));
	for (; ch !== 0;) {
		for (; isWhiteSpace(ch);) hasSeparation = !0, ch === 9 && state.firstTabInLine === -1 && (state.firstTabInLine = state.position), ch = state.input.charCodeAt(++state.position);
		if (allowComments && hasSeparation && ch === 35) do
			ch = state.input.charCodeAt(++state.position);
		while (!isEol(ch) && ch !== 0);
		if (!isEol(ch)) break;
		for (consumeLineBreak(state), lineBreaks++, hasSeparation = !0, ch = state.input.charCodeAt(state.position); ch === 32;) state.lineIndent++, ch = state.input.charCodeAt(++state.position);
	}
	return lineBreaks;
}
function testDocumentSeparator(state, position = state.position) {
	let ch = state.input.charCodeAt(position);
	if ((ch === 45 || ch === 46) && ch === state.input.charCodeAt(position + 1) && ch === state.input.charCodeAt(position + 2)) {
		let following = state.input.charCodeAt(position + 3);
		return following === 0 || isWsOrEol(following);
	}
	return !1;
}
function skipByteOrderMark(state) {
	state.position === state.lineStart && state.input.charCodeAt(state.position) === 65279 && (state.position++, state.lineStart = state.position);
}
function testDocumentBoundary(state) {
	if (state.position !== state.lineStart) return !1;
	if (testDocumentSeparator(state)) return !0;
	if (state.input.charCodeAt(state.position) !== 65279) return !1;
	let snapshot = snapshotState(state);
	skipByteOrderMark(state), skipSeparationSpace(state, !0);
	let ch = state.input.charCodeAt(state.position), result = state.position === state.lineStart && (ch === 37 || ch === 45 && testDocumentSeparator(state));
	return restoreState(state, snapshot), result;
}
function skipUntilLineEnd(state) {
	let ch = state.input.charCodeAt(state.position);
	for (; ch !== 0 && !isEol(ch);) ch = state.input.charCodeAt(++state.position);
}
function checkPrintable(state, start, end) {
	let match = PATTERN_NON_PRINTABLE.exec(state.input.slice(start, end));
	match !== null && (state.position = start + match.index + match[0].length - 1, throwError(state, "the stream contains non-printable characters"));
}
function readTagProperty(state, props, inFlow) {
	if (state.input.charCodeAt(state.position) !== 33) return !1;
	props.tagStart !== NO_RANGE$1 && throwError(state, "duplication of a tag property");
	let start = state.position, isVerbatim = !1, isNamed = !1, tagHandle = "!", ch = state.input.charCodeAt(++state.position);
	ch === 60 ? (isVerbatim = !0, ch = state.input.charCodeAt(++state.position)) : ch === 33 && (isNamed = !0, tagHandle = "!!", ch = state.input.charCodeAt(++state.position));
	let suffixStart = state.position, tagName;
	if (isVerbatim) {
		for (; ch !== 0 && ch !== 62;) ch = state.input.charCodeAt(++state.position);
		ch !== 62 && throwError(state, "unexpected end of the stream within a verbatim tag"), tagName = state.input.slice(suffixStart, state.position), state.position++;
	} else {
		for (; ch !== 0 && !isWsOrEol(ch) && !(inFlow && isFlowIndicator(ch));) ch === 33 && (isNamed ? throwError(state, "tag suffix cannot contain exclamation marks") : (tagHandle = state.input.slice(suffixStart - 1, state.position + 1), PATTERN_TAG_HANDLE.test(tagHandle) || throwError(state, "named tag handle cannot contain such characters"), isNamed = !0, suffixStart = state.position + 1)), ch = state.input.charCodeAt(++state.position);
		tagName = state.input.slice(suffixStart, state.position), PATTERN_FLOW_INDICATORS.test(tagName) && throwError(state, "tag suffix cannot contain flow indicator characters");
	}
	return tagName && !(isVerbatim ? PATTERN_TAG_URI.test(tagName) : PATTERN_TAG_SUFFIX.test(tagName)) && throwError(state, `tag name cannot contain such characters: ${tagName}`), !isVerbatim && tagHandle !== "!" && tagHandle !== "!!" && !HAS_OWN.call(state.tagHandlers, tagHandle) && throwError(state, `undeclared tag handle "${tagHandle}"`), props.tagStart = start, props.tagEnd = state.position, !0;
}
function readAnchorProperty(state, props) {
	if (state.input.charCodeAt(state.position) !== 38) return !1;
	props.anchorStart !== NO_RANGE$1 && throwError(state, "duplication of an anchor property"), state.position++;
	let start = state.position;
	for (; state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position)) && !isFlowIndicator(state.input.charCodeAt(state.position));) state.position++;
	return state.position === start && throwError(state, "name of an anchor node must contain at least one character"), props.anchorStart = start, props.anchorEnd = state.position, !0;
}
function readAlias(state, props) {
	if (state.input.charCodeAt(state.position) !== 42) return !1;
	(props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1) && throwError(state, "alias node should not have any properties"), state.position++;
	let start = state.position;
	for (; state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position)) && !isFlowIndicator(state.input.charCodeAt(state.position));) state.position++;
	return state.position === start && throwError(state, "name of an alias node must contain at least one character"), function(state, anchorStart, anchorEnd) {
		state.events.push({
			type: EVENT_ID.ALIAS,
			anchorStart,
			anchorEnd
		});
	}(state, start, state.position), !0;
}
function readFlowScalarBreak(state, nodeIndent) {
	skipSeparationSpace(state, !1), state.lineIndent < nodeIndent && throwError(state, "deficient indentation");
}
function readSingleQuotedScalar(state, nodeIndent, props) {
	if (state.input.charCodeAt(state.position) !== 39) return !1;
	state.position++;
	let start = state.position, simple = !0;
	for (; state.input.charCodeAt(state.position) !== 0;) {
		let ch = state.input.charCodeAt(state.position);
		if (ch === 39) {
			if (state.input.charCodeAt(state.position + 1) === 39) {
				simple = !1, state.position += 2;
				continue;
			}
			let end = state.position;
			return state.position++, addScalarEvent(state, start, end, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.SINGLE_QUOTED, CHOMPING_MODE.CLIP, -1, simple), !0;
		}
		isEol(ch) ? (simple = !1, readFlowScalarBreak(state, nodeIndent)) : state.position === state.lineStart && testDocumentSeparator(state) ? throwError(state, "unexpected end of the document within a single quoted scalar") : ch !== 9 && ch < 32 ? throwError(state, "expected valid JSON character") : state.position++;
	}
	throwError(state, "unexpected end of the stream within a single quoted scalar");
}
function readDoubleQuotedScalar(state, nodeIndent, props) {
	if (state.input.charCodeAt(state.position) !== 34) return !1;
	state.position++;
	let start = state.position, simple = !0;
	for (; state.input.charCodeAt(state.position) !== 0;) {
		let ch = state.input.charCodeAt(state.position);
		if (ch === 34) {
			let end = state.position;
			return state.position++, addScalarEvent(state, start, end, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.DOUBLE_QUOTED, CHOMPING_MODE.CLIP, -1, simple), !0;
		}
		if (ch === 92) {
			simple = !1;
			let escapeStart = state.position, escaped = state.input.charCodeAt(++state.position);
			if (isEol(escaped)) readFlowScalarBreak(state, nodeIndent);
			else if (isSimpleEscape(escaped)) state.position++;
			else {
				let hexLength = escapedHexLen(escaped), codePoint = 0;
				for (hexLength === 0 && throwError(state, "unknown escape sequence"); hexLength-- > 0;) {
					state.position++;
					let digit = fromHexCode(state.input.charCodeAt(state.position));
					digit < 0 && throwError(state, "expected hexadecimal character"), codePoint = codePoint * 16 + digit;
				}
				codePoint > 1114111 && (state.position = escapeStart, throwError(state, "expected a valid Unicode code point")), state.position++;
			}
		} else isEol(ch) ? (simple = !1, readFlowScalarBreak(state, nodeIndent)) : state.position === state.lineStart && testDocumentSeparator(state) ? throwError(state, "unexpected end of the document within a double quoted scalar") : ch !== 9 && ch < 32 ? throwError(state, "expected valid JSON character") : state.position++;
	}
	throwError(state, "unexpected end of the stream within a double quoted scalar");
}
function readBlockScalar(state, parentIndent, props) {
	let ch = state.input.charCodeAt(state.position), chomping = CHOMPING_MODE.CLIP, indent = -1, detectedIndent = !1;
	if (ch !== 124 && ch !== 62) return !1;
	let style = ch === 124 ? SCALAR_STYLE.LITERAL_BLOCK : SCALAR_STYLE.FOLDED_BLOCK;
	for (state.position++; state.input.charCodeAt(state.position) !== 0;) {
		let current = state.input.charCodeAt(state.position), digit = fromDecimalCode(current);
		if (current === 43 || current === 45) chomping !== CHOMPING_MODE.CLIP && throwError(state, "repeat of a chomping mode identifier"), chomping = current === 43 ? CHOMPING_MODE.KEEP : CHOMPING_MODE.STRIP, state.position++;
		else if (digit >= 0) digit === 0 && throwError(state, "bad explicit indentation width of a block scalar; it cannot be less than one"), detectedIndent && throwError(state, "repeat of an indentation width identifier"), indent = parentIndent + digit - 1, detectedIndent = !0, state.position++;
		else break;
	}
	let hadWhitespace = !1;
	for (; isWhiteSpace(state.input.charCodeAt(state.position));) hadWhitespace = !0, state.position++;
	hadWhitespace && state.input.charCodeAt(state.position) === 35 && skipUntilLineEnd(state), isEol(state.input.charCodeAt(state.position)) ? consumeLineBreak(state) : state.input.charCodeAt(state.position) !== 0 && throwError(state, "a line break is expected");
	let contentIndent = detectedIndent ? indent : -1, maxLeadingIndent = 0, valueStart = state.position, valueEnd = state.position;
	for (; state.input.charCodeAt(state.position) !== 0;) {
		let linePosition = state.position, column = 0;
		for (; state.input.charCodeAt(linePosition + column) === 32;) column++;
		let first = state.input.charCodeAt(linePosition + column);
		if (first === 0) {
			contentIndent >= 0 ? column > contentIndent && (valueEnd = linePosition + column) : column > 0 && (valueEnd = linePosition + column);
			break;
		}
		if (testDocumentBoundary(state)) break;
		if (!detectedIndent && contentIndent === -1 && isEol(first) && (maxLeadingIndent = Math.max(maxLeadingIndent, column)), !detectedIndent && contentIndent === -1 && !isEol(first) && (first === 9 && column < parentIndent && (state.position = linePosition + column, throwError(state, "tab characters must not be used in indentation")), column >= parentIndent && column < maxLeadingIndent && (state.position = linePosition + column, throwError(state, "bad indentation of a mapping entry"))), contentIndent === -1 && first !== 0 && !isEol(first) && column < parentIndent) {
			state.lineIndent = column, state.position = linePosition + column;
			break;
		}
		!detectedIndent && first !== 0 && !isEol(first) && contentIndent === -1 && (contentIndent = column);
		let requiredIndent = contentIndent === -1 ? parentIndent + 1 : contentIndent;
		if (first !== 0 && !isEol(first) && column < requiredIndent) {
			state.lineIndent = column, state.position = linePosition + column;
			break;
		}
		skipUntilLineEnd(state), valueEnd = state.position, isEol(state.input.charCodeAt(state.position)) && (consumeLineBreak(state), valueEnd = state.position);
	}
	return checkPrintable(state, valueStart, valueEnd), addScalarEvent(state, valueStart, valueEnd, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, style, chomping, contentIndent), !0;
}
function canStartPlainScalar(state, nodeContext) {
	let ch = state.input.charCodeAt(state.position), inFlow = nodeContext === CONTEXT_FLOW_IN;
	if (ch === 0 || isWsOrEol(ch) || ch === 35 || ch === 38 || ch === 42 || ch === 33 || ch === 124 || ch === 62 || ch === 39 || ch === 34 || ch === 37 || ch === 64 || ch === 96 || isFlowIndicator(ch)) return !1;
	if (ch === 63 || ch === 45) {
		let following = state.input.charCodeAt(state.position + 1);
		if (isWsOrEolOrEnd(following) || inFlow && isFlowIndicator(following)) return !1;
	}
	return !0;
}
function readPlainScalar(state, nodeIndent, nodeContext, props) {
	if (!canStartPlainScalar(state, nodeContext)) return !1;
	let start = state.position, end = state.position, ch = state.input.charCodeAt(state.position), inFlow = nodeContext === CONTEXT_FLOW_IN, multiline = !1;
	for (; ch !== 0 && !testDocumentBoundary(state);) {
		if (ch === 58) {
			let following = state.input.charCodeAt(state.position + 1);
			if (isWsOrEolOrEnd(following) || inFlow && isFlowIndicator(following)) break;
		} else if (ch === 35) {
			if (isWsOrEol(state.input.charCodeAt(state.position - 1))) break;
		} else if (inFlow && isFlowIndicator(ch)) break;
		else if (isEol(ch)) {
			let savedPosition = state.position, savedLine = state.line, savedLineStart = state.lineStart, savedLineIndent = state.lineIndent;
			if (skipSeparationSpace(state, !1), state.lineIndent >= nodeIndent) {
				multiline = !0, ch = state.input.charCodeAt(state.position);
				continue;
			}
			state.position = savedPosition, state.line = savedLine, state.lineStart = savedLineStart, state.lineIndent = savedLineIndent;
			break;
		}
		isWhiteSpace(ch) || (end = state.position + 1), ch = state.input.charCodeAt(++state.position);
	}
	return end !== start && (checkPrintable(state, start, end), addScalarEvent(state, start, end, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.PLAIN, CHOMPING_MODE.CLIP, -1, !multiline), !0);
}
function skipFlowSeparationSpace(state, nodeIndent) {
	let startLine = state.line;
	skipSeparationSpace(state, !0), (state.line > startLine && state.lineIndent < nodeIndent || state.firstTabInLine !== -1 && state.lineIndent < nodeIndent) && throwError(state, "deficient indentation");
}
function readFlowCollection(state, nodeIndent, props) {
	let ch = state.input.charCodeAt(state.position), isMapping = ch === 123, start = state.position, readNext = !0;
	if (ch !== 91 && ch !== 123) return !1;
	let terminator = isMapping ? 125 : 93;
	for (isMapping ? addMappingEvent(state, start, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.FLOW) : addSequenceEvent(state, start, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.FLOW), state.position++; state.input.charCodeAt(state.position) !== 0;) {
		skipFlowSeparationSpace(state, nodeIndent);
		let ch = state.input.charCodeAt(state.position);
		if (ch === terminator) return state.position++, addPopEvent(state), !0;
		readNext ? ch === 44 && throwError(state, "expected the node content, but found ','") : throwError(state, "missed comma between flow collection entries");
		let isPair = !1, isExplicitPair = !1;
		ch === 63 && isWsOrEol(state.input.charCodeAt(state.position + 1)) && (isPair = isExplicitPair = !0, state.position += 1, skipFlowSeparationSpace(state, nodeIndent));
		let entryLine = state.line, entryStart = snapshotState(state), keyWasRead = parseNode(state, nodeIndent, CONTEXT_FLOW_IN, !1, !0);
		skipFlowSeparationSpace(state, nodeIndent), ch = state.input.charCodeAt(state.position), (isMapping || isExplicitPair || state.line === entryLine) && ch === 58 ? (isPair = !0, state.position++, skipFlowSeparationSpace(state, nodeIndent), isMapping || insertFlowPairMappingEvent(state, entryStart), keyWasRead || addEmptyScalarEvent(state), parseNode(state, nodeIndent, CONTEXT_FLOW_IN, !1, !0) || addEmptyScalarEvent(state), skipFlowSeparationSpace(state, nodeIndent), isMapping || addPopEvent(state)) : isMapping && isPair ? (keyWasRead || addEmptyScalarEvent(state), addEmptyScalarEvent(state)) : isMapping ? addEmptyScalarEvent(state) : isPair && (insertFlowPairMappingEvent(state, entryStart), keyWasRead || addEmptyScalarEvent(state), addEmptyScalarEvent(state), addPopEvent(state)), (ch = state.input.charCodeAt(state.position)) === 44 ? (readNext = !0, state.position++) : readNext = !1;
	}
	throwError(state, "unexpected end of the stream within a flow collection");
}
function readBlockSequence(state, nodeIndent, props) {
	if (state.firstTabInLine !== -1 || state.input.charCodeAt(state.position) !== 45 || !isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1))) return !1;
	for (addSequenceEvent(state, state.position, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.BLOCK); state.input.charCodeAt(state.position) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1));) {
		state.firstTabInLine !== -1 && (state.position = state.firstTabInLine, throwError(state, "tab characters must not be used in indentation"));
		let entryLine = state.line;
		state.position++;
		let hadBreak = skipSeparationSpace(state, !0) > 0;
		if (state.firstTabInLine !== -1 && state.input.charCodeAt(state.position) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1)) && throwError(state, "bad indentation of a sequence entry"), hadBreak && state.lineIndent <= nodeIndent ? addEmptyScalarEvent(state) : parseNode(state, nodeIndent, CONTEXT_BLOCK_IN, !1, !0), skipSeparationSpace(state, !0), state.lineIndent < nodeIndent || state.position >= state.length) break;
		state.lineIndent > nodeIndent && throwError(state, "bad indentation of a sequence entry"), state.line === entryLine && state.input.charCodeAt(state.position) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1)) && throwError(state, "bad indentation of a sequence entry");
	}
	return addPopEvent(state), !0;
}
function readBlockMapping(state, nodeIndent, flowIndent, props) {
	let atExplicitKey = !1, detected = !1, mappingOpened = !1, pendingExplicitKey = !1;
	if (state.firstTabInLine !== -1) return !1;
	let ch = state.input.charCodeAt(state.position);
	for (; ch !== 0;) {
		!atExplicitKey && state.firstTabInLine !== -1 && (state.position = state.firstTabInLine, throwError(state, "tab characters must not be used in indentation"));
		let following = state.input.charCodeAt(state.position + 1), entryLine = state.line;
		if ((ch === 63 || ch === 58) && isWsOrEolOrEnd(following)) mappingOpened ||= (addMappingEvent(state, state.position, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.BLOCK), !0), ch === 63 ? (atExplicitKey && addEmptyScalarEvent(state), atExplicitKey = detected = !0) : (atExplicitKey || (addEmptyScalarEvent(state), detected = !0), atExplicitKey = !1), state.position += 1, pendingExplicitKey = !0;
		else {
			atExplicitKey &&= (addEmptyScalarEvent(state), !1);
			let beforeKey = snapshotState(state);
			if (!parseNode(state, flowIndent, CONTEXT_FLOW_OUT, !1, !0)) break;
			if (state.line === entryLine) {
				for (ch = state.input.charCodeAt(state.position); isWhiteSpace(ch);) ch = state.input.charCodeAt(++state.position);
				if (ch === 58) ch = state.input.charCodeAt(++state.position), isWsOrEolOrEnd(ch) || throwError(state, "a whitespace character is expected after the key-value separator within a block mapping"), mappingOpened ||= (state.events.splice(beforeKey.eventsLength, 0, {
					type: EVENT_ID.MAPPING,
					start: beforeKey.position,
					anchorStart: props.anchorStart,
					anchorEnd: props.anchorEnd,
					tagStart: props.tagStart,
					tagEnd: props.tagEnd,
					style: COLLECTION_STYLE.BLOCK
				}), !0), detected = !0, pendingExplicitKey = atExplicitKey = !1;
				else if (detected) throwError(state, "expected ':' after a mapping key");
				else return props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1 ? (restoreState(state, beforeKey), !1) : !0;
			} else if (detected) throwError(state, "can not read a block mapping entry; a multiline key may not be an implicit key");
			else return props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1 ? (restoreState(state, beforeKey), !1) : !0;
		}
		if (parseNode(state, nodeIndent, CONTEXT_BLOCK_OUT, !0, pendingExplicitKey) && (pendingExplicitKey = !1), atExplicitKey || (pendingExplicitKey &&= (addEmptyScalarEvent(state), !1)), skipSeparationSpace(state, !0), ch = state.input.charCodeAt(state.position), (state.line === entryLine || state.lineIndent > nodeIndent) && ch !== 0) throwError(state, "bad indentation of a mapping entry");
		else if (state.lineIndent < nodeIndent) break;
	}
	return detected ? (atExplicitKey && addEmptyScalarEvent(state), mappingOpened && addPopEvent(state), !0) : !1;
}
function parseNode(state, parentIndent, nodeContext, allowToSeek, allowCompact, allowPropertyMapping = !0) {
	state.depth >= state.maxDepth && throwError(state, `nesting exceeded maxDepth (${state.maxDepth})`), state.depth++;
	let indentStatus = 1, atNewLine = !1, hasContent = !1, propertyStart = null, props = emptyProperties(), allowBlockScalars = nodeContext === CONTEXT_BLOCK_OUT || nodeContext === CONTEXT_BLOCK_IN, allowBlockCollections = allowBlockScalars, allowBlockStyles = allowBlockScalars;
	if (allowToSeek && skipSeparationSpace(state, !0) && (atNewLine = !0, indentStatus = state.lineIndent > parentIndent ? 1 : state.lineIndent === parentIndent ? 0 : -1), indentStatus === 1) for (;;) {
		let ch = state.input.charCodeAt(state.position);
		if (ch !== 33 && ch !== 38 || atNewLine && indentStatus !== 1) break;
		if (atNewLine && allowBlockStyles && (props.tagStart !== NO_RANGE$1 || props.anchorStart !== NO_RANGE$1)) {
			let fallbackState = snapshotState(state), flowIndent = parentIndent + 1;
			if (readBlockMapping(state, state.position - state.lineStart, flowIndent, props) && state.events[fallbackState.eventsLength]?.type === EVENT_ID.MAPPING) return state.depth--, !0;
			restoreState(state, fallbackState);
		}
		if (atNewLine && (ch === 33 && props.tagStart !== NO_RANGE$1 || ch === 38 && props.anchorStart !== NO_RANGE$1)) break;
		let propertyState = snapshotState(state);
		if (!readTagProperty(state, props, nodeContext === CONTEXT_FLOW_IN) && !readAnchorProperty(state, props)) break;
		propertyStart === null && (propertyStart = propertyState), skipSeparationSpace(state, !0) ? (atNewLine = !0, allowBlockCollections = allowBlockStyles, indentStatus = state.lineIndent > parentIndent ? 1 : state.lineIndent === parentIndent ? 0 : -1) : allowBlockCollections = !1;
	}
	if (allowBlockCollections &&= atNewLine || allowCompact, indentStatus === 1 || nodeContext === CONTEXT_BLOCK_OUT) {
		let flowIndent = nodeContext === CONTEXT_FLOW_IN || nodeContext === CONTEXT_FLOW_OUT ? parentIndent : parentIndent + 1, blockIndent = state.position - state.lineStart;
		if (indentStatus === 1) {
			if (allowBlockCollections && (readBlockSequence(state, blockIndent, props) || readBlockMapping(state, blockIndent, flowIndent, props)) || readFlowCollection(state, flowIndent, props)) hasContent = !0;
			else {
				let ch = state.input.charCodeAt(state.position);
				if (propertyStart !== null && allowPropertyMapping && allowBlockStyles && !allowBlockCollections && ch !== 124 && ch !== 62) {
					let fallbackState = snapshotState(state), propertyIndent = propertyStart.position - propertyStart.lineStart;
					restoreState(state, propertyStart), readBlockMapping(state, propertyIndent, flowIndent, emptyProperties()) && state.events[fallbackState.eventsLength]?.type === EVENT_ID.MAPPING ? hasContent = !0 : restoreState(state, fallbackState);
				}
				!hasContent && (allowBlockScalars && readBlockScalar(state, flowIndent, props) || readSingleQuotedScalar(state, flowIndent, props) || readDoubleQuotedScalar(state, flowIndent, props) || readAlias(state, props) || readPlainScalar(state, flowIndent, nodeContext, props)) && (hasContent = !0);
			}
		} else indentStatus === 0 && (hasContent = allowBlockCollections && readBlockSequence(state, blockIndent, props));
	}
	return allowBlockScalars &&= !hasContent, !hasContent && (props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1 || allowBlockScalars) && (addScalarEvent(state, NO_RANGE$1, NO_RANGE$1, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.PLAIN), hasContent = !0), state.depth--, hasContent || props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1;
}
function readDirective(state) {
	if (state.lineIndent > 0 || state.input.charCodeAt(state.position) !== 37) return !1;
	state.position++;
	let nameStart = state.position;
	for (; state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position));) state.position++;
	let name = state.input.slice(nameStart, state.position), args = [];
	for (name.length === 0 && throwError(state, "directive name must not be less than one character in length"); state.input.charCodeAt(state.position) !== 0 && !isEol(state.input.charCodeAt(state.position));) {
		for (; isWhiteSpace(state.input.charCodeAt(state.position));) state.position++;
		if (state.input.charCodeAt(state.position) === 35 || isEol(state.input.charCodeAt(state.position)) || state.input.charCodeAt(state.position) === 0) break;
		let start = state.position;
		for (; state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position));) state.position++;
		args.push(state.input.slice(start, state.position));
	}
	if (isEol(state.input.charCodeAt(state.position)) && consumeLineBreak(state), name === "YAML") {
		state.directives.some((directive) => directive.kind === "yaml") && throwError(state, "duplication of %YAML directive"), args.length !== 1 && throwError(state, "YAML directive accepts exactly one argument");
		let match = /^([0-9]+)\.([0-9]+)$/.exec(args[0]);
		match === null && throwError(state, "ill-formed argument of the YAML directive"), parseInt(match[1], 10) !== 1 && throwError(state, "unacceptable YAML version of the document"), state.directives.push({
			kind: "yaml",
			version: args[0]
		});
	} else if (name === "TAG") {
		args.length !== 2 && throwError(state, "TAG directive accepts exactly two arguments");
		let [handle, prefix] = args;
		PATTERN_TAG_HANDLE.test(handle) || throwError(state, "ill-formed tag handle (first argument) of the TAG directive"), HAS_OWN.call(state.tagHandlers, handle) && throwError(state, `there is a previously declared suffix for "${handle}" tag handle`), PATTERN_TAG_PREFIX.test(prefix) || throwError(state, "ill-formed tag prefix (second argument) of the TAG directive"), state.tagHandlers[handle] = prefix, state.directives.push({
			kind: "tag",
			handle,
			prefix
		});
	}
	return !0;
}
function readDocument(state) {
	state.directives = [], state.tagHandlers = Object.create(null);
	let hasDirectives = !1;
	for (skipSeparationSpace(state, !0); readDirective(state);) hasDirectives = !0, skipSeparationSpace(state, !0);
	let explicitStart = !1, explicitEnd = !1, allowCompact = !0;
	if (state.lineIndent === 0 && state.input.charCodeAt(state.position) === 45 && state.input.charCodeAt(state.position + 1) === 45 && state.input.charCodeAt(state.position + 2) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 3))) {
		explicitStart = !0;
		let markerLine = state.line;
		state.position += 3, skipSeparationSpace(state, !0), allowCompact = state.line > markerLine;
	} else hasDirectives && throwError(state, "directives end mark is expected");
	let documentEventIndex = state.events.length;
	if (!explicitStart && state.position === state.lineStart && state.input.charCodeAt(state.position) === 46 && testDocumentSeparator(state)) {
		let markerLine = state.line;
		state.position += 3, skipSeparationSpace(state, !0), state.line === markerLine && state.position < state.length && throwError(state, "end of the stream or a document separator is expected");
		return;
	}
	if (function(state, explicitStart, explicitEnd) {
		state.events.push({
			type: EVENT_ID.DOCUMENT,
			explicitStart,
			explicitEnd,
			directives: state.directives
		});
	}(state, explicitStart, !1), parseNode(state, state.lineIndent - 1, CONTEXT_BLOCK_OUT, !1, allowCompact, allowCompact) || addEmptyScalarEvent(state), skipSeparationSpace(state, !0), state.position === state.lineStart && testDocumentSeparator(state) && (explicitEnd = state.input.charCodeAt(state.position) === 46)) {
		let markerLine = state.line;
		state.position += 3, skipSeparationSpace(state, !0), state.line === markerLine && state.position < state.length && throwError(state, "end of the stream or a document separator is expected");
	}
	let documentEvent = state.events[documentEventIndex];
	documentEvent?.type === EVENT_ID.DOCUMENT && (documentEvent.explicitEnd = explicitEnd), addPopEvent(state), !explicitEnd && state.position < state.length && !testDocumentBoundary(state) && throwError(state, "end of the stream or a document separator is expected");
}
function parseEvents(input, options) {
	let length = input.length, state = {
		...DEFAULT_PARSER_OPTIONS,
		...options,
		input: `${input} `,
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
	}, nullpos = input.indexOf("\0");
	for (nullpos !== -1 && YAMLException.throwAt(input, nullpos, "null byte is not allowed in input", state.filename); state.position < state.length && (skipByteOrderMark(state), skipSeparationSpace(state, !0), !(state.position >= state.length));) {
		let documentStart = state.position;
		readDocument(state), state.position === documentStart && throwError(state, "can not read a document");
	}
	return state.events;
}
var DEFAULT_LOAD_OPTIONS = {
	...DEFAULT_PARSER_OPTIONS,
	...DEFAULT_CONSTRUCTOR_OPTIONS
};
function loadDocuments(input, options = {}) {
	let opts = {
		...DEFAULT_LOAD_OPTIONS,
		...options
	}, source = String(input), PARSER_OPT_KEYS = Object.keys(DEFAULT_PARSER_OPTIONS), CONSTRUCTOR_OPT_KEYS = Object.keys(DEFAULT_CONSTRUCTOR_OPTIONS);
	return constructFromEvents(parseEvents(source, pick(opts, PARSER_OPT_KEYS)), {
		...pick(opts, CONSTRUCTOR_OPT_KEYS),
		source
	});
}
function load(input, options) {
	let documents = loadDocuments(input, options);
	if (documents.length === 0) throw new YAMLException("expected a document, but the input is empty");
	if (documents.length === 1) return documents[0];
	throw new YAMLException("expected a single document in the stream, but found more");
}
function hasBit(mask, bit) {
	return !!(mask & 1 << bit);
}
var DEFAULT_SCALAR_STYLE_RULES = {
	applyQuoteFlowKeysOption: function(layout) {
		layout.presenterOptions.quoteFlowKeys && layout.isKey && layout.flowOnly && layout.style === SCALAR_STYLE.PLAIN && (layout.style = SCALAR_STYLE.DOUBLE_QUOTED);
	},
	doubleQuoteForInvisibles: function(layout) {
		layout.style === SCALAR_STYLE.PLAIN && /[\t\x7F-\xA0\u2028\u2029\uFEFF\uFFFE\uFFFF]/.test(layout.node.value) && (layout.style = SCALAR_STYLE.DOUBLE_QUOTED);
	},
	doubleQuoteWhitespaceOnly: function(layout) {
		layout.style === SCALAR_STYLE.PLAIN && /^\s+$/.test(layout.node.value) && (layout.style = SCALAR_STYLE.DOUBLE_QUOTED);
	},
	applyForceQuotesOption: function(layout) {
		layout.presenterOptions.forceQuotes && (layout.isKey || layout.style !== SCALAR_STYLE.PLAIN || layout.node.tag === layout.presenterOptions.schema.defaultScalarTag.tagName && (layout.style = layout.node.value.includes("\n") ? SCALAR_STYLE.DOUBLE_QUOTED : _preferredQuotedStyle(layout)));
	},
	tryLongOrMultilineAsBlock: function(layout) {
		if (layout.style !== SCALAR_STYLE.PLAIN || layout.isKey) return;
		let value = layout.node.value, multiline = value.indexOf("\n") !== -1;
		if (!hasBit(layout.allowedStylesMask, SCALAR_STYLE.LITERAL_BLOCK)) {
			multiline && (layout.style = SCALAR_STYLE.DOUBLE_QUOTED);
			return;
		}
		let w = layout.presenterOptions.lineWidth;
		if (w === -1) {
			multiline && (layout.style = SCALAR_STYLE.LITERAL_BLOCK);
			return;
		}
		let availableWidth = Math.max(Math.min(w, 40), w - layout.shiftOfContent), position = 0, shouldFold = !1;
		for (; position <= value.length;) {
			let lineEnd = value.length, nextLineBreak = value.indexOf("\n", position);
			nextLineBreak !== -1 && (lineEnd = nextLineBreak);
			let line = value.slice(position, lineEnd);
			if (line.length > availableWidth && line[0] !== " " && / [^ \t]/.test(line) && (shouldFold = !0), nextLineBreak === -1) break;
			position = nextLineBreak + 1;
		}
		shouldFold ? layout.style = SCALAR_STYLE.FOLDED_BLOCK : multiline && (layout.style = SCALAR_STYLE.LITERAL_BLOCK);
	},
	forbidRootBlockScalarWithIndentIndicator: function(layout) {
		layout.parent === null && (layout.style === SCALAR_STYLE.LITERAL_BLOCK || layout.style === SCALAR_STYLE.FOLDED_BLOCK) && /^\n* /.test(layout.node.value) && (layout.style = SCALAR_STYLE.DOUBLE_QUOTED);
	},
	quoteInvalidPlain: function(layout) {
		layout.style === SCALAR_STYLE.PLAIN && !hasBit(layout.allowedStylesMask, SCALAR_STYLE.PLAIN) && (layout.style = _preferredQuotedStyle(layout));
	},
	fallbackToDoubleQuoted: function(layout) {
		hasBit(layout.allowedStylesMask, layout.style) || (layout.style = SCALAR_STYLE.DOUBLE_QUOTED);
	}
};
function _preferredQuotedStyle(layout) {
	return layout.presenterOptions.quoteStyle === "single" && hasBit(layout.allowedStylesMask, SCALAR_STYLE.SINGLE_QUOTED) ? SCALAR_STYLE.SINGLE_QUOTED : SCALAR_STYLE.DOUBLE_QUOTED;
}
var SRC_S_WHITE = "[ \\t]", SRC_NB_CHAR = "(?:(?!(?:[\\n\\r]|\\uFEFF))[\\x09\\x0A\\x0D\\x20-\\x7E\\x85\\xA0-\\uD7FF\\uE000-\\uFFFD\\u{10000}-\\u{10FFFF}])", SRC_NS_CHAR = `(?:(?!${SRC_S_WHITE})${SRC_NB_CHAR})`, SRC_NB_JSON = "[\\x09\\x20-\\uD7FF\\uE000-\\uFFFF\\u{10000}-\\u{10FFFF}]", SRC_C_INDICATOR = "[-?:,\\[\\]{}#&*!|>'\"%@`]", SRC_NS_PLAIN_SAFE_FLOW_OUT = SRC_NS_CHAR, SRC_NS_PLAIN_SAFE_FLOW_IN = `(?:(?![,\\[\\]{}])${SRC_NS_CHAR})`, SRC_NS_PLAIN_FIRST_FLOW_OUT = `(?:(?:(?!${SRC_C_INDICATOR})${SRC_NS_CHAR})|[?:-](?=${SRC_NS_PLAIN_SAFE_FLOW_OUT}))`, SRC_NS_PLAIN_FIRST_FLOW_IN = `(?:(?:(?!${SRC_C_INDICATOR})${SRC_NS_CHAR})|[?:-](?=${SRC_NS_PLAIN_SAFE_FLOW_IN}))`, SRC_NS_PLAIN_CHAR_FLOW_OUT = `(?:(?:(?![:#])${SRC_NS_PLAIN_SAFE_FLOW_OUT})|:(?=${SRC_NS_PLAIN_SAFE_FLOW_OUT}))#*`, SRC_NS_PLAIN_CHAR_FLOW_IN = `(?:(?:(?![:#])${SRC_NS_PLAIN_SAFE_FLOW_IN})|:(?=${SRC_NS_PLAIN_SAFE_FLOW_IN}))#*`, SRC_NB_NS_PLAIN_IN_LINE_FLOW_OUT = `(?:${SRC_S_WHITE}*${SRC_NS_PLAIN_CHAR_FLOW_OUT})*`, SRC_NB_NS_PLAIN_IN_LINE_FLOW_IN = `(?:${SRC_S_WHITE}*${SRC_NS_PLAIN_CHAR_FLOW_IN})*`, SRC_NS_PLAIN_ONE_LINE_FLOW_OUT = `${SRC_NS_PLAIN_FIRST_FLOW_OUT}#*${SRC_NB_NS_PLAIN_IN_LINE_FLOW_OUT}`, SRC_NS_PLAIN_ONE_LINE_FLOW_IN = `${SRC_NS_PLAIN_FIRST_FLOW_IN}#*${SRC_NB_NS_PLAIN_IN_LINE_FLOW_IN}`, SRC_NS_PLAIN_ONE_LINE_BLOCK_KEY = SRC_NS_PLAIN_ONE_LINE_FLOW_OUT, SRC_NS_PLAIN_ONE_LINE_FLOW_KEY = SRC_NS_PLAIN_ONE_LINE_FLOW_IN, SRC_S_NS_PLAIN_NEXT_LINE_FLOW_OUT = `\\n+${SRC_NS_PLAIN_CHAR_FLOW_OUT}${SRC_NB_NS_PLAIN_IN_LINE_FLOW_OUT}`, SRC_S_NS_PLAIN_NEXT_LINE_FLOW_IN = `\\n+${SRC_NS_PLAIN_CHAR_FLOW_IN}${SRC_NB_NS_PLAIN_IN_LINE_FLOW_IN}`, SRC_NS_PLAIN_MULTI_LINE_FLOW_OUT = `${SRC_NS_PLAIN_ONE_LINE_FLOW_OUT}(?:${SRC_S_NS_PLAIN_NEXT_LINE_FLOW_OUT})*`, SRC_NS_PLAIN_MULTI_LINE_FLOW_IN = `${SRC_NS_PLAIN_ONE_LINE_FLOW_IN}(?:${SRC_S_NS_PLAIN_NEXT_LINE_FLOW_IN})*`;
RegExp(`^(?:${SRC_NS_PLAIN_MULTI_LINE_FLOW_OUT})$`, "u"), RegExp(`^(?:${SRC_NS_PLAIN_MULTI_LINE_FLOW_IN})$`, "u"), RegExp(`^(?:${SRC_NS_PLAIN_ONE_LINE_BLOCK_KEY})$`, "u"), RegExp(`^(?:${SRC_NS_PLAIN_ONE_LINE_FLOW_KEY})$`, "u"), RegExp(`^(?:${SRC_NB_JSON})*$`, "u"), RegExp(`^(?:${SRC_NB_JSON}|\\n)*$`, "u"), RegExp(`^(?:${SRC_NB_CHAR}|\\n)*$`, "u"), Object.keys(DEFAULT_SCALAR_STYLE_RULES).map((name) => Reflect.get(DEFAULT_SCALAR_STYLE_RULES, name)), EVENT_ID.DOCUMENT, EVENT_ID.SEQUENCE, EVENT_ID.MAPPING, EVENT_ID.SCALAR, EVENT_ID.ALIAS, EVENT_ID.POP, SCALAR_STYLE.PLAIN, SCALAR_STYLE.SINGLE_QUOTED, SCALAR_STYLE.DOUBLE_QUOTED, SCALAR_STYLE.LITERAL_BLOCK, SCALAR_STYLE.FOLDED_BLOCK, COLLECTION_STYLE.BLOCK, COLLECTION_STYLE.FLOW, CHOMPING_MODE.CLIP, CHOMPING_MODE.STRIP, CHOMPING_MODE.KEEP;
// packages/core/src/config/parse-config-document.ts
var ConfigLoadError = class extends Error {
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
		relativePath: relative(resolvedCwd, candidate).split(sep$1).join("/")
	};
}, isNotFoundError = (error) => {
	if (!error || typeof error != "object") return !1;
	let candidate = error;
	return candidate.status === 404 || candidate.statusCode === 404 || candidate.response?.status === 404 || candidate.code === "ENOENT" || candidate.code === "NOT_FOUND" || typeof candidate.message == "string" && /(?:\b404\b|not[ -]?found|no such file)/i.test(candidate.message);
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
			fetchedTarget.path = relative(localFile.canonicalCwd, localFile.canonicalPath).split(sep$1).join("/"), contents = localFile.contents;
		} catch (error) {
			if (error instanceof LocalConfigFileBoundaryError) {
				let detail = error.reason === "outside-cwd" ? "Local config path must remain within cwd" : "Local config path changed while it was being opened";
				throw Error(`${detail} for ${describeTarget(fetchedTarget)}.`);
			}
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
}, union1qaerco1phixtqAllows = (data, ctx) => {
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
	let token = inputs.token || process$1.env.GITHUB_TOKEN || "";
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
	env = process$1.env;
	constructor(env = process$1.env) {
		this.hydrate(env);
	}
	hydrate(env = process$1.env) {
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
}(), decodeBase64Content = (content) => Buffer.from(content.replace(/\s/gu, ""), "base64").toString("utf8"), getHeaderValue = (headers, headerName) => {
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
}, isAbortError = (error) => error instanceof Error && error.name === "AbortError", createAbortError = (signal) => signal.reason ?? Object.assign(Error("Aborted"), { name: "AbortError" }), waitWithAbort = (delayMs, signal) => signal?.aborted ? Promise.reject(createAbortError(signal)) : delayMs <= 0 ? Promise.resolve() : new Promise((resolve, reject) => {
	let onAbort = () => {
		clearTimeout(timer), reject(signal ? createAbortError(signal) : Error("Aborted"));
	}, timer = setTimeout(() => {
		signal?.removeEventListener("abort", onAbort), resolve();
	}, delayMs);
	signal?.addEventListener("abort", onAbort, { once: !0 });
}), DEFAULT_REQUEST_RETRIES = 3, DEFAULT_DO_NOT_RETRY = [
	400,
	401,
	403,
	404,
	410,
	422,
	451
], DEFAULT_RETRY_AFTER_BASE_MS = 1e3, DEFAULT_MAX_RETRY_DELAY_MS = 6e4, TRANSIENT_GRAPHQL_ERROR_PATTERN = /Something went wrong while executing your query/, getErrorStatus = (error) => {
	if (typeof error != "object" || !error) return;
	let { status } = error;
	return typeof status == "number" && Number.isFinite(status) ? status : void 0;
}, getErrorHeaders = (error) => {
	let headers = error?.response?.headers;
	return typeof headers == "object" && headers ? headers : void 0;
}, isGraphqlRequest = (options) => options.method?.toUpperCase() === "POST" && typeof options.query == "string", isTransientGraphqlResponse = (response) => {
	let errors = response?.data?.errors;
	return !Array.isArray(errors) || errors.length === 0 ? !1 : errors.every((entry) => {
		let message = entry?.message;
		return typeof message == "string" && TRANSIENT_GRAPHQL_ERROR_PATTERN.test(message);
	});
}, fetchGitHubRepositoryConfig = async (octokit, { repository, path, ref }) => {
	let target = `${repository.owner}/${repository.name}:${path}${ref ? `@${ref}` : ""}`, canonicalRef = ref ? stripBranchRefPrefix(ref) : void 0, fetchConfig = () => octokit.request("GET /repos/{owner}/{repo}/contents/{path}", {
		owner: repository.owner,
		repo: repository.name,
		path,
		...canonicalRef ? { ref: canonicalRef } : {},
		mediaType: { format: "raw" }
	}), response;
	try {
		response = await fetchConfig();
	} catch (error) {
		throw typeof error == "object" && error && "status" in error && error.status === 404 ? Error(`Config file not found with error 404. (target: ${target})`) : Error(`Failed to fetch config from repo: ${formatErrorMessage(error)}`);
	}
	if (response.data == null) throw Error(`Fetched content is null, expected a file. (target: ${target})`);
	if (Array.isArray(response.data)) throw Error(`Fetched content is a directory (array), expected a file. (target: ${target})`);
	let contentType = response.headers?.["content-type"], isContentObject = typeof response.data == "object" && response.data !== null && !Array.isArray(response.data) && "content" in response.data;
	if (contentType && !contentType.startsWith("application/vnd.github.v3.raw") && !contentType.startsWith("text/plain") && !isContentObject) throw Error(`Fetched content has wrong content-type (${contentType}), expected a raw file. (target: ${target})`);
	if (typeof response.data == "string") return response.data;
	if ("type" in response.data && response.data.type !== "file") throw Error(`Fetched content has wrong type (${response.data.type}), expected a file. (target: ${target})`);
	if ("content" in response.data && typeof response.data.content == "string") return response.data.encoding === "base64" ? decodeBase64Content(response.data.content) : response.data.content;
	throw Error(`Fetched content is not a string. (target: ${target})`);
};
// node_modules/universal-user-agent/index.js
function getUserAgent() {
	return typeof navigator == "object" && "userAgent" in navigator ? navigator.userAgent : typeof process == "object" && process.version !== void 0 ? `Node.js/${process.version.substr(1)} (${process.platform}; ${process.arch})` : "<environment undetectable>";
}
// node_modules/before-after-hook/lib/register.js
function register(state, name, method, options) {
	if (typeof method != "function") throw Error("method for before hook must be a function");
	return options ||= {}, Array.isArray(name) ? name.reverse().reduce((callback, name) => register.bind(null, state, name, callback, options), method)() : Promise.resolve().then(() => state.registry[name] ? state.registry[name].reduce((method, registered) => registered.hook.bind(null, method, options), method)() : method(options));
}
// node_modules/before-after-hook/lib/add.js
function addHook(state, kind, name, hook) {
	let orig = hook;
	state.registry[name] || (state.registry[name] = []), kind === "before" && (hook = (method, options) => Promise.resolve().then(orig.bind(null, options)).then(method.bind(null, options))), kind === "after" && (hook = (method, options) => {
		let result;
		return Promise.resolve().then(method.bind(null, options)).then((result_) => (result = result_, orig(result, options))).then(() => result);
	}), kind === "error" && (hook = (method, options) => Promise.resolve().then(method.bind(null, options)).catch((error) => orig(error, options))), state.registry[name].push({
		hook,
		orig
	});
}
// node_modules/before-after-hook/lib/remove.js
function removeHook(state, name, method) {
	if (!state.registry[name]) return;
	let index = state.registry[name].map((registered) => registered.orig).indexOf(method);
	index !== -1 && state.registry[name].splice(index, 1);
}
// node_modules/before-after-hook/index.js
var bind = Function.bind, bindable = bind.bind(bind);
function bindApi(hook, state, name) {
	let removeHookRef = bindable(removeHook, null).apply(null, name ? [state, name] : [state]);
	hook.api = { remove: removeHookRef }, hook.remove = removeHookRef, [
		"before",
		"error",
		"after",
		"wrap"
	].forEach((kind) => {
		let args = name ? [
			state,
			kind,
			name
		] : [state, kind];
		hook[kind] = hook.api[kind] = bindable(addHook, null).apply(null, args);
	});
}
var before_after_hook_default = {
	Singular: function() {
		let singularHookName = Symbol("Singular"), singularHookState = { registry: {} }, singularHook = register.bind(null, singularHookState, singularHookName);
		return bindApi(singularHook, singularHookState, singularHookName), singularHook;
	},
	Collection: function() {
		let state = { registry: {} }, hook = register.bind(null, state);
		return bindApi(hook, state), hook;
	}
}, DEFAULTS = {
	method: "GET",
	baseUrl: "https://api.github.com",
	headers: {
		accept: "application/vnd.github.v3+json",
		"user-agent": `octokit-endpoint.js/0.0.0-development ${getUserAgent()}`
	},
	mediaType: { format: "" }
};
function isPlainObject$1(value) {
	if (typeof value != "object" || !value || Object.prototype.toString.call(value) !== "[object Object]") return !1;
	let proto = Object.getPrototypeOf(value);
	if (proto === null) return !0;
	let Ctor = Object.prototype.hasOwnProperty.call(proto, "constructor") && proto.constructor;
	return typeof Ctor == "function" && Ctor instanceof Ctor && Function.prototype.call(Ctor) === Function.prototype.call(value);
}
function mergeDeep(defaults, options) {
	let result = Object.assign({}, defaults);
	return Object.keys(options).forEach((key) => {
		isPlainObject$1(options[key]) && key in defaults ? result[key] = mergeDeep(defaults[key], options[key]) : Object.assign(result, { [key]: options[key] });
	}), result;
}
function removeUndefinedProperties(obj) {
	for (let key in obj) obj[key] === void 0 && delete obj[key];
	return obj;
}
function merge(defaults, route, options) {
	if (typeof route == "string") {
		let [method, url] = route.split(" ");
		options = Object.assign(url ? {
			method,
			url
		} : { url: method }, options);
	} else options = Object.assign({}, route);
	options.headers = function(object) {
		return object ? Object.keys(object).reduce((newObj, key) => (newObj[key.toLowerCase()] = object[key], newObj), {}) : {};
	}(options.headers), removeUndefinedProperties(options), removeUndefinedProperties(options.headers);
	let mergedOptions = mergeDeep(defaults || {}, options);
	return options.url === "/graphql" && (defaults && defaults.mediaType.previews?.length && (mergedOptions.mediaType.previews = defaults.mediaType.previews.filter((preview) => !mergedOptions.mediaType.previews.includes(preview)).concat(mergedOptions.mediaType.previews)), mergedOptions.mediaType.previews = (mergedOptions.mediaType.previews || []).map((preview) => preview.replace(/-preview/, ""))), mergedOptions;
}
function addQueryParameters(url, parameters) {
	let separator = /\?/.test(url) ? "&" : "?", names = Object.keys(parameters);
	return names.length === 0 ? url : url + separator + names.map((name) => name === "q" ? "q=" + parameters.q.split("+").map(encodeURIComponent).join("+") : `${name}=${encodeURIComponent(parameters[name])}`).join("&");
}
var urlVariableRegex = /\{[^{}}]+\}/g;
function removeNonChars(variableName) {
	return variableName.replace(/(?:^\W+)|(?:(?<!\W)\W+$)/g, "").split(/,/);
}
function omit(object, keysToOmit) {
	let result = { __proto__: null };
	for (let key of Object.keys(object)) keysToOmit.indexOf(key) === -1 && (result[key] = object[key]);
	return result;
}
function encodeReserved(str) {
	return str.split(/(%[0-9A-Fa-f]{2})/g).map(function(part) {
		return /%[0-9A-Fa-f]/.test(part) || (part = encodeURI(part).replace(/%5B/g, "[").replace(/%5D/g, "]")), part;
	}).join("");
}
function encodeUnreserved(str) {
	return encodeURIComponent(str).replace(/[!'()*]/g, function(c) {
		return "%" + c.charCodeAt(0).toString(16).toUpperCase();
	});
}
function encodeValue(operator, value, key) {
	return value = operator === "+" || operator === "#" ? encodeReserved(value) : encodeUnreserved(value), key ? encodeUnreserved(key) + "=" + value : value;
}
function isDefined(value) {
	return value != null;
}
function isKeyOperator(operator) {
	return operator === ";" || operator === "&" || operator === "?";
}
function getValues(context, operator, key, modifier) {
	var value = context[key], result = [];
	if (isDefined(value) && value !== "") {
		if (typeof value == "string" || typeof value == "number" || typeof value == "bigint" || typeof value == "boolean") value = value.toString(), modifier && modifier !== "*" && (value = value.substring(0, parseInt(modifier, 10))), result.push(encodeValue(operator, value, isKeyOperator(operator) ? key : ""));
		else if (modifier === "*") Array.isArray(value) ? value.filter(isDefined).forEach(function(value2) {
			result.push(encodeValue(operator, value2, isKeyOperator(operator) ? key : ""));
		}) : Object.keys(value).forEach(function(k) {
			isDefined(value[k]) && result.push(encodeValue(operator, value[k], k));
		});
		else {
			let tmp = [];
			Array.isArray(value) ? value.filter(isDefined).forEach(function(value2) {
				tmp.push(encodeValue(operator, value2));
			}) : Object.keys(value).forEach(function(k) {
				isDefined(value[k]) && (tmp.push(encodeUnreserved(k)), tmp.push(encodeValue(operator, value[k].toString())));
			}), isKeyOperator(operator) ? result.push(encodeUnreserved(key) + "=" + tmp.join(",")) : tmp.length !== 0 && result.push(tmp.join(","));
		}
	} else operator === ";" ? isDefined(value) && result.push(encodeUnreserved(key)) : value === "" && (operator === "&" || operator === "?") ? result.push(encodeUnreserved(key) + "=") : value === "" && result.push("");
	return result;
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
	return (template = template.replace(/\{([^\{\}]+)\}|([^\{\}]+)/g, function(_, expression, literal) {
		if (expression) {
			let operator = "", values = [];
			if (operators.indexOf(expression.charAt(0)) !== -1 && (operator = expression.charAt(0), expression = expression.substr(1)), expression.split(/,/g).forEach(function(variable) {
				var tmp = /([^:\*]*)(?::(\d+)|(\*))?/.exec(variable);
				values.push(getValues(context, operator, tmp[1], tmp[2] || tmp[3]));
			}), operator && operator !== "+") {
				var separator = ",";
				return operator === "?" ? separator = "&" : operator !== "#" && (separator = operator), (values.length === 0 ? "" : operator) + values.join(separator);
			}
			return values.join(",");
		}
		return encodeReserved(literal);
	})) === "/" ? template : template.replace(/\/$/, "");
}
function parse$1(options) {
	let method = options.method.toUpperCase(), url = (options.url || "/").replace(/:([a-z]\w+)/g, "{$1}"), headers = Object.assign({}, options.headers), body, parameters = omit(options, [
		"method",
		"baseUrl",
		"url",
		"headers",
		"request",
		"mediaType"
	]), urlVariableNames = function(url) {
		let matches = url.match(urlVariableRegex);
		return matches ? matches.map(removeNonChars).reduce((a, b) => a.concat(b), []) : [];
	}(url);
	url = function(template) {
		return { expand: expand.bind(null, template) };
	}(url).expand(parameters), /^http/.test(url) || (url = options.baseUrl + url);
	let remainingParameters = omit(parameters, Object.keys(options).filter((option) => urlVariableNames.includes(option)).concat("baseUrl"));
	return /application\/octet-stream/i.test(headers.accept) || (options.mediaType.format && (headers.accept = headers.accept.split(/,/).map((format) => format.replace(/application\/vnd(\.\w+)(\.v3)?(\.\w+)?(\+json)?$/, `application/vnd$1$2.${options.mediaType.format}`)).join(",")), url.endsWith("/graphql") && options.mediaType.previews?.length && (headers.accept = (headers.accept.match(/(?<![\w-])[\w-]+(?=-preview)/g) || []).concat(options.mediaType.previews).map((preview) => `application/vnd.github.${preview}-preview${options.mediaType.format ? `.${options.mediaType.format}` : "+json"}`).join(","))), ["GET", "HEAD"].includes(method) ? url = addQueryParameters(url, remainingParameters) : "data" in remainingParameters ? body = remainingParameters.data : Object.keys(remainingParameters).length && (body = remainingParameters), !headers["content-type"] && body !== void 0 && (headers["content-type"] = "application/json; charset=utf-8"), ["PATCH", "PUT"].includes(method) && body === void 0 && (body = ""), Object.assign({
		method,
		url,
		headers
	}, body === void 0 ? null : { body }, options.request ? { request: options.request } : null);
}
function endpointWithDefaults(defaults, route, options) {
	return parse$1(merge(defaults, route, options));
}
function withDefaults$2(oldDefaults, newDefaults) {
	let DEFAULTS2 = merge(oldDefaults, newDefaults), endpoint2 = endpointWithDefaults.bind(null, DEFAULTS2);
	return Object.assign(endpoint2, {
		DEFAULTS: DEFAULTS2,
		defaults: withDefaults$2.bind(null, DEFAULTS2),
		merge: merge.bind(null, DEFAULTS2),
		parse: parse$1
	});
}
var endpoint = withDefaults$2(null, DEFAULTS), EQ = 61, DQUOTE = 34, BSLASH = 92, OWS = 2, SEMI_FLAG = 4, COMMA_FLAG = 8, NON_ASCII = 65280, CASE_FLAGS = 65281, CHAR_MAP = new Uint8Array(256);
CHAR_MAP[9] |= OWS, CHAR_MAP[32] |= OWS, CHAR_MAP[59] |= SEMI_FLAG, CHAR_MAP[44] |= COMMA_FLAG;
for (let code = 128; code <= 255; code++) CHAR_MAP[code] |= 1;
for (let char of "!#$%&'*+-.^_`|~") CHAR_MAP[char.charCodeAt(0)] |= 16;
for (let code = 48; code <= 57; code++) CHAR_MAP[code] |= 16;
for (let code = 65; code <= 90; code++) CHAR_MAP[code] |= 17;
for (let code = 97; code <= 122; code++) CHAR_MAP[code] |= 16;
var NullObject = (() => {
	let C = function() {};
	return C.prototype = Object.create(null), C;
})();
function parse(header, options) {
	let stopFlags = SEMI_FLAG | (options?.comma === !0 ? COMMA_FLAG : 0), len = header.length, valueStart = options?.start ?? 0;
	for (; (CHAR_MAP[header.charCodeAt(valueStart)] & OWS) !== 0;) valueStart++;
	let index = valueStart, typeFlags = 0, whitespace = -1, stop = options?.parameters === !1 ? COMMA_FLAG : 0;
	for (; index < len;) {
		let code = header.charCodeAt(index), flags = CHAR_MAP[code];
		if ((flags & stopFlags) !== 0) {
			stop |= flags & COMMA_FLAG;
			break;
		}
		(flags & OWS) === 0 ? whitespace = -1 : whitespace === -1 && (whitespace = index), typeFlags |= code & NON_ASCII | flags, index++;
	}
	let valueEnd = whitespace === -1 ? index : whitespace, value = header.slice(valueStart, valueEnd), type = (typeFlags & CASE_FLAGS) === 0 ? value : value.toLowerCase();
	return index === len || stop !== 0 ? {
		type,
		index,
		parameters: new NullObject()
	} : parseParameters(header, type, index, len, stopFlags);
}
function parseParameters(header, type, index, len, stopFlags) {
	let parameters = new NullObject();
	parameter: for (; index < len;) {
		for (index++; (CHAR_MAP[header.charCodeAt(index)] & OWS) !== 0;) index++;
		let keyStart = index, keyFlags = 0, keyWhitespace = -1;
		for (; index < len;) {
			let code = header.charCodeAt(index), flags = CHAR_MAP[code];
			if ((flags & stopFlags) !== 0) {
				if ((flags & COMMA_FLAG) !== 0) break parameter;
				continue parameter;
			}
			if (code === EQ) {
				let keyEnd = keyWhitespace === -1 ? index : keyWhitespace, value = header.slice(keyStart, keyEnd), key = (keyFlags & CASE_FLAGS) === 0 ? value : value.toLowerCase();
				for (index++; (CHAR_MAP[header.charCodeAt(index)] & OWS) !== 0;) index++;
				if (index < len && header.charCodeAt(index) === DQUOTE) {
					let quotedStart = ++index, escaped = !1;
					for (; index < len;) {
						let code = header.charCodeAt(index);
						if (code === DQUOTE) {
							parameters[key] === void 0 && (parameters[key] = escaped ? unescapeQuotedPairs(header, quotedStart, index) : header.slice(quotedStart, index)), index++;
							let stop = 0;
							for (; index < len;) {
								let flags = CHAR_MAP[header.charCodeAt(index)];
								if ((flags & stopFlags) !== 0) {
									stop = flags & COMMA_FLAG;
									break;
								}
								index++;
							}
							if (stop !== 0) break parameter;
							continue parameter;
						}
						code === BSLASH && index + 1 < len ? (escaped = !0, index += 2) : index++;
					}
					continue parameter;
				}
				let valueStart = index, stop = 0, valueWhitespace = -1;
				for (; index < len;) {
					let flags = CHAR_MAP[header.charCodeAt(index)];
					if ((flags & stopFlags) !== 0) {
						stop = flags & COMMA_FLAG;
						break;
					}
					(flags & OWS) === 0 ? valueWhitespace = -1 : valueWhitespace === -1 && (valueWhitespace = index), index++;
				}
				if (parameters[key] === void 0) {
					let valueEnd = valueWhitespace === -1 ? index : valueWhitespace;
					parameters[key] = header.slice(valueStart, valueEnd);
				}
				if (stop !== 0) break parameter;
				continue parameter;
			}
			(flags & OWS) === 0 ? keyWhitespace = -1 : keyWhitespace === -1 && (keyWhitespace = index), keyFlags |= code & NON_ASCII | flags, index++;
		}
	}
	return {
		type,
		index,
		parameters
	};
}
function unescapeQuotedPairs(str, start, end) {
	let result = "";
	for (let index = start; index < end; index++) str.charCodeAt(index) === BSLASH && (result += str.slice(start, index), start = ++index);
	return result + str.slice(start, end);
}
// node_modules/json-with-bigint/json-with-bigint.js
var intRegex = /^-?\d+$/, noiseValue = /^-?\d+n+$/, originalStringify = JSON.stringify, originalParse = JSON.parse, customFormat = /^-?\d+n$/, bigIntsStringify = /([\[:])?"(-?\d+)n"($|\s*[,\}\]])/g, noiseStringify = /([\[:])?("-?\d+n+)n("$|"\s*[,\}\]])/g, isUnstringifiable = (val) => val === void 0 || typeof val == "function" || typeof val == "symbol", isRawJSON = (val) => typeof val == "object" && !!val && val.constructor && val.constructor.name === "RawJSON", stringifyIteratively = (rootValue, replacer, spaceParam) => {
	let space = "";
	typeof spaceParam == "number" ? space = " ".repeat(Math.min(10, Math.max(0, Math.floor(spaceParam)))) : typeof spaceParam == "string" && (space = spaceParam.slice(0, 10));
	let isFunctionReplacer = typeof replacer == "function", propertyList = Array.isArray(replacer) ? new Set(replacer.map(String)) : null, prepareVal = (parent, key, val) => (typeof val == "object" && val && typeof val.toJSON == "function" && (val = val.toJSON(key)), typeof val == "string" && noiseValue.test(val) ? val + "n" : typeof val == "bigint" ? "rawJSON" in JSON ? JSON.rawJSON(val.toString()) : val.toString() + "n" : (isFunctionReplacer && (val = replacer.call(parent, key, val)), typeof val == "object" && val && (val instanceof Number || val instanceof String || val instanceof Boolean) && (val = val.valueOf()), val)), rootProcessed = prepareVal({ "": rootValue }, "", rootValue);
	if (isUnstringifiable(rootProcessed)) return;
	let isRootPrimitive = typeof rootProcessed != "object" || !rootProcessed, isRootNativeRawJSON = isRawJSON(rootProcessed);
	if (isRootPrimitive || isRootNativeRawJSON) return originalStringify(rootProcessed);
	let chunks = [], level = 0, stack = [{
		parent: { "": rootProcessed },
		key: "",
		val: rootProcessed,
		isArray: Array.isArray(rootProcessed),
		keys: Array.isArray(rootProcessed) ? null : Object.keys(rootProcessed),
		index: 0,
		first: !0
	}], visited = new WeakSet([rootProcessed]);
	for (; stack.length > 0;) {
		let node = stack[stack.length - 1];
		node.index === 0 && (chunks.push(node.isArray ? "[" : "{"), level++);
		let isDone = !1;
		if (node.isArray) {
			if (node.index < node.val.length) {
				node.first || chunks.push(","), space && chunks.push("\n" + space.repeat(level));
				let childRaw = node.val[node.index], childVal = prepareVal(node.val, String(node.index), childRaw);
				if (isUnstringifiable(childVal)) chunks.push("null"), node.first = !1, node.index++;
				else {
					let isComplexObject = typeof childVal == "object" && !!childVal, isNativeRaw = isRawJSON(childVal);
					if (isComplexObject && !isNativeRaw) {
						if (visited.has(childVal)) throw TypeError("Converting circular structure to JSON");
						visited.add(childVal), stack.push({
							parent: node.val,
							key: String(node.index),
							val: childVal,
							isArray: Array.isArray(childVal),
							keys: Array.isArray(childVal) ? null : Object.keys(childVal),
							index: 0,
							first: !0
						}), node.first = !1, node.index++;
					} else chunks.push(originalStringify(childVal)), node.first = !1, node.index++;
				}
			} else isDone = !0;
		} else {
			for (; node.index < node.keys.length;) {
				let k = node.keys[node.index++];
				if (propertyList && !propertyList.has(k)) continue;
				let childRaw = node.val[k], childVal = prepareVal(node.val, k, childRaw);
				if (isUnstringifiable(childVal)) continue;
				node.first || chunks.push(","), space ? chunks.push("\n" + space.repeat(level) + originalStringify(k) + ": ") : chunks.push(originalStringify(k) + ":");
				let isComplexObject = typeof childVal == "object" && !!childVal, isNativeRaw = isRawJSON(childVal);
				if (isComplexObject && !isNativeRaw) {
					if (visited.has(childVal)) throw TypeError("Converting circular structure to JSON");
					visited.add(childVal), stack.push({
						parent: node.val,
						key: k,
						val: childVal,
						isArray: Array.isArray(childVal),
						keys: Array.isArray(childVal) ? null : Object.keys(childVal),
						index: 0,
						first: !0
					}), node.first = !1;
					break;
				}
				chunks.push(originalStringify(childVal)), node.first = !1;
			}
			node.index >= node.keys.length && stack[stack.length - 1] === node && (isDone = !0);
		}
		isDone && (level--, !node.first && space && chunks.push("\n" + space.repeat(level)), chunks.push(node.isArray ? "]" : "}"), visited.delete(node.val), stack.pop());
	}
	return chunks.join("");
}, JSONStringify = (value, replacer, space) => {
	try {
		return "rawJSON" in JSON ? originalStringify(value, (key, val) => typeof val == "bigint" ? JSON.rawJSON(val.toString()) : typeof replacer == "function" ? replacer(key, val) : (Array.isArray(replacer) && replacer.includes(key), val), space) : value ? originalStringify(value, (key, val) => typeof val == "string" && noiseValue.test(val) || typeof val == "bigint" ? val.toString() + "n" : typeof replacer == "function" ? replacer(key, val) : (Array.isArray(replacer) && replacer.includes(key), val), space).replace(bigIntsStringify, "$1$2$3").replace(noiseStringify, "$1$2$3") : originalStringify(value, replacer, space);
	} catch (error) {
		if (error instanceof RangeError) {
			let convertedJSON = stringifyIteratively(value, replacer, space);
			return convertedJSON === void 0 ? void 0 : "rawJSON" in JSON ? convertedJSON : convertedJSON.replace(bigIntsStringify, "$1$2$3").replace(noiseStringify, "$1$2$3");
		}
		throw error;
	}
}, featureCache = new Map(), isContextSourceSupported = () => {
	let parseFingerprint = JSON.parse.toString();
	if (featureCache.has(parseFingerprint)) return featureCache.get(parseFingerprint);
	try {
		let result = JSON.parse("1", (_, __, context) => !!context?.source && context.source === "1");
		return featureCache.set(parseFingerprint, result), result;
	} catch {
		return featureCache.set(parseFingerprint, !1), !1;
	}
}, convertMarkedBigIntsReviver = (key, value, context, userReviver) => typeof value == "string" && customFormat.test(value) ? BigInt(value.slice(0, -1)) : typeof value == "string" && noiseValue.test(value) ? value.slice(0, -1) : typeof userReviver == "function" ? userReviver(key, value, context) : value, JSONParseV2 = (text, reviver) => JSON.parse(text, (key, value, context) => {
	let isBigNumber = typeof value == "number" && (value > 2 ** 53 - 1 || value < -(2 ** 53 - 1)), isInt = context && intRegex.test(context.source);
	return isBigNumber && isInt ? BigInt(context.source) : typeof reviver == "function" ? reviver(key, value, context) : value;
}), MAX_INT = (2 ** 53 - 1).toString(), MAX_DIGITS = MAX_INT.length, stringsOrLargeNumbers = /"(?:[^"\\]|\\.)*"|-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/g, noiseValueWithQuotes = /^"-?\d+n+"$/, applyReviverIteratively = (parsed, userReviver) => {
	let rootHolder = { "": parsed }, stack = [{
		parent: rootHolder,
		key: "",
		visited: !1
	}];
	for (; stack.length > 0;) {
		let node = stack[stack.length - 1];
		if (node.visited) {
			let { parent, key } = node, value = parent[key];
			typeof value == "string" && (customFormat.test(value) ? value = BigInt(value.slice(0, -1)) : noiseValue.test(value) && (value = value.slice(0, -1))), typeof userReviver == "function" && (value = userReviver.call(parent, key, value)), value === void 0 ? delete parent[key] : parent[key] = value, stack.pop();
		} else {
			node.visited = !0;
			let value = node.parent[node.key];
			if (typeof value == "object" && value) {
				let keys = Object.keys(value);
				for (let i = keys.length - 1; i >= 0; i--) stack.push({
					parent: value,
					key: keys[i],
					visited: !1
				});
			}
		}
	}
	return rootHolder[""];
}, serializeBigInts = (text) => text.replace(stringsOrLargeNumbers, (match, digits, fractional, exponential) => {
	let isString = match[0] === "\"";
	if (isString && noiseValueWithQuotes.test(match)) return match.substring(0, match.length - 1) + "n\"";
	let hasFractionalOrExponential = fractional || exponential, isLessThanMaxSafeInt = digits && (digits.length < MAX_DIGITS || digits.length === MAX_DIGITS && digits <= MAX_INT);
	return isString || hasFractionalOrExponential || isLessThanMaxSafeInt ? match : "\"" + match + "n\"";
}), JSONParse = (text, reviver) => {
	if (!text) return originalParse(text, reviver);
	try {
		return isContextSourceSupported() ? JSONParseV2(text, reviver) : originalParse(serializeBigInts(text), (key, value, context) => convertMarkedBigIntsReviver(key, value, context, reviver));
	} catch (error) {
		if (error instanceof RangeError) return applyReviverIteratively(originalParse(serializeBigInts(text)), reviver);
		throw error;
	}
}, RequestError = class extends Error {
	name;
	status;
	request;
	response;
	constructor(message, statusCode, options) {
		super(message, { cause: options.cause }), this.name = "HttpError", this.status = Number.parseInt(statusCode), Number.isNaN(this.status) && (this.status = 0), "response" in options && (this.response = options.response);
		let requestCopy = Object.assign({}, options.request);
		options.request.headers.authorization && (requestCopy.headers = Object.assign({}, options.request.headers, { authorization: options.request.headers.authorization.replace(/(?<! ) .*$/, " [REDACTED]") })), requestCopy.url = requestCopy.url.replace(/\bclient_secret=\w+/g, "client_secret=[REDACTED]").replace(/\baccess_token=\w+/g, "access_token=[REDACTED]"), this.request = requestCopy;
	}
}, defaults_default = { headers: { "user-agent": `octokit-request.js/10.0.16 ${getUserAgent()}` } };
function isPlainObject(value) {
	if (typeof value != "object" || !value || Object.prototype.toString.call(value) !== "[object Object]") return !1;
	let proto = Object.getPrototypeOf(value);
	if (proto === null) return !0;
	let Ctor = Object.prototype.hasOwnProperty.call(proto, "constructor") && proto.constructor;
	return typeof Ctor == "function" && Ctor instanceof Ctor && Function.prototype.call(Ctor) === Function.prototype.call(value);
}
var noop$1 = () => "";
async function fetchWrapper(requestOptions) {
	let fetch = requestOptions.request?.fetch || globalThis.fetch;
	if (!fetch) throw Error("fetch is not set. Please pass a fetch implementation as new Octokit({ request: { fetch }}). Learn more at https://github.com/octokit/octokit.js/#fetch-missing");
	let log = requestOptions.request?.log || console, parseSuccessResponseBody = requestOptions.request?.parseSuccessResponseBody !== !1, body = isPlainObject(requestOptions.body) || Array.isArray(requestOptions.body) ? JSONStringify(requestOptions.body) : requestOptions.body, requestHeaders = Object.fromEntries(Object.entries(requestOptions.headers).map(([name, value]) => [name, String(value)])), fetchResponse;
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
			if (error.name === "AbortError") throw error.status = 500, error;
			message = error.message, error.name === "TypeError" && "cause" in error && (error.cause instanceof Error ? message = error.cause.message : typeof error.cause == "string" && (message = error.cause));
		}
		let requestError = new RequestError(message, 500, { request: requestOptions });
		throw requestError.cause = error, requestError;
	}
	let status = fetchResponse.status, url = fetchResponse.url, responseHeaders = {};
	for (let [key, value] of fetchResponse.headers) responseHeaders[key] = value;
	let octokitResponse = {
		url,
		status,
		headers: responseHeaders,
		data: ""
	};
	if ("deprecation" in responseHeaders) {
		let matches = responseHeaders.link && responseHeaders.link.match(/<([^<>]+)>; rel="deprecation"/), deprecationLink = matches && matches.pop();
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
	if (status === 304) throw octokitResponse.data = await getResponseData(fetchResponse), new RequestError("Not modified", status, {
		response: octokitResponse,
		request: requestOptions
	});
	if (status >= 400) throw octokitResponse.data = await getResponseData(fetchResponse), new RequestError(toErrorMessage(octokitResponse.data), status, {
		response: octokitResponse,
		request: requestOptions
	});
	return octokitResponse.data = parseSuccessResponseBody ? await getResponseData(fetchResponse) : fetchResponse.body, octokitResponse;
}
async function getResponseData(response) {
	let contentType = response.headers.get("content-type");
	if (!contentType) return response.text().catch(noop$1);
	let mimetype = parse(contentType);
	if (mimetype.type === "application/json" || mimetype.type === "application/scim+json") {
		let text = "";
		try {
			return text = await response.text(), JSONParse(text);
		} catch {
			return text;
		}
	}
	return mimetype.type.startsWith("text/") || mimetype.parameters.charset?.toLowerCase() === "utf-8" && mimetype.type !== "application/octet-stream" ? response.text().catch(noop$1) : response.arrayBuffer().catch(() => new ArrayBuffer(0));
}
function toErrorMessage(data) {
	if (typeof data == "string") return data;
	if (data instanceof ArrayBuffer) return "Unknown error";
	if (typeof data == "object" && data && "message" in data) {
		let objectData = data, suffix = "documentation_url" in objectData ? ` - ${objectData.documentation_url}` : "";
		return Array.isArray(objectData.errors) ? `${objectData.message}: ${objectData.errors.map((v) => JSON.stringify(v)).join(", ")}${suffix}` : `${objectData.message}${suffix}`;
	}
	return `Unknown error: ${JSON.stringify(data)}`;
}
function withDefaults$1(oldEndpoint, newDefaults) {
	let endpoint2 = oldEndpoint.defaults(newDefaults);
	return Object.assign(function(route, parameters) {
		let endpointOptions = endpoint2.merge(route, parameters);
		if (!endpointOptions.request || !endpointOptions.request.hook) return fetchWrapper(endpoint2.parse(endpointOptions));
		let request2 = (route2, parameters2) => fetchWrapper(endpoint2.parse(endpoint2.merge(route2, parameters2)));
		return Object.assign(request2, {
			endpoint: endpoint2,
			defaults: withDefaults$1.bind(null, endpoint2)
		}), endpointOptions.request.hook(request2, endpointOptions);
	}, {
		endpoint: endpoint2,
		defaults: withDefaults$1.bind(null, endpoint2)
	});
}
var request = withDefaults$1(endpoint, defaults_default);
function _buildMessageForResponseErrors(data) {
	return "Request failed due to following response errors:\n" + data.errors.map((e) => ` - ${e.message}`).join("\n");
}
var GraphqlResponseError = class extends Error {
	constructor(request2, headers, response) {
		super(_buildMessageForResponseErrors(response)), this.request = request2, this.headers = headers, this.response = response, this.errors = response.errors, this.data = response.data, Error.captureStackTrace && Error.captureStackTrace(this, this.constructor);
	}
	request;
	headers;
	response;
	name = "GraphqlResponseError";
	errors;
	data;
}, NON_VARIABLE_OPTIONS = [
	"method",
	"baseUrl",
	"url",
	"headers",
	"request",
	"query",
	"mediaType",
	"operationName"
], FORBIDDEN_VARIABLE_OPTIONS = [
	"query",
	"method",
	"url"
], GHES_V3_SUFFIX_REGEX = /\/api\/v3\/?$/;
function graphql(request2, query, options) {
	if (options) {
		if (typeof query == "string" && "query" in options) return Promise.reject(Error("[@octokit/graphql] \"query\" cannot be used as variable name"));
		for (let key in options) if (FORBIDDEN_VARIABLE_OPTIONS.includes(key)) return Promise.reject(Error(`[@octokit/graphql] "${key}" cannot be used as variable name`));
	}
	let parsedOptions = typeof query == "string" ? Object.assign({ query }, options) : query, requestOptions = Object.keys(parsedOptions).reduce((result, key) => NON_VARIABLE_OPTIONS.includes(key) ? (result[key] = parsedOptions[key], result) : (result.variables ||= {}, result.variables[key] = parsedOptions[key], result), {}), baseUrl = parsedOptions.baseUrl || request2.endpoint.DEFAULTS.baseUrl;
	return GHES_V3_SUFFIX_REGEX.test(baseUrl) && (requestOptions.url = baseUrl.replace(GHES_V3_SUFFIX_REGEX, "/api/graphql")), request2(requestOptions).then((response) => {
		if (response.data.errors) {
			let headers = {};
			for (let key of Object.keys(response.headers)) headers[key] = response.headers[key];
			throw new GraphqlResponseError(requestOptions, headers, response.data);
		}
		return response.data.data;
	});
}
function withDefaults(request2, newDefaults) {
	let newRequest = request2.defaults(newDefaults);
	return Object.assign((query, options) => graphql(newRequest, query, options), {
		defaults: withDefaults.bind(null, newRequest),
		endpoint: newRequest.endpoint
	});
}
withDefaults(request, {
	headers: { "user-agent": `octokit-graphql.js/0.0.0-development ${getUserAgent()}` },
	method: "POST",
	url: "/graphql"
});
function withCustomRequest(customRequest) {
	return withDefaults(customRequest, {
		method: "POST",
		url: "/graphql"
	});
}
// node_modules/@octokit/auth-token/dist-bundle/index.js
var b64url = "(?:[a-zA-Z0-9_-]+)", jwtRE = RegExp(`^${b64url}\\.${b64url}\\.${b64url}$`), isJWT = jwtRE.test.bind(jwtRE);
async function auth(token) {
	let isApp = isJWT(token), isInstallation = token.startsWith("v1.") || token.startsWith("ghs_"), isUserToServer = token.startsWith("ghu_");
	return {
		type: "token",
		token,
		tokenType: isApp ? "app" : isInstallation ? "installation" : isUserToServer ? "user-to-server" : "oauth"
	};
}
async function hook(token, request, route, parameters) {
	let endpoint = request.endpoint.merge(route, parameters);
	return endpoint.headers.authorization = token.split(/\./).length === 3 ? `bearer ${token}` : `token ${token}`, request(endpoint);
}
var createTokenAuth = function(token) {
	if (!token) throw Error("[@octokit/auth-token] No token passed to createTokenAuth");
	if (typeof token != "string") throw Error("[@octokit/auth-token] Token passed to createTokenAuth is not a string");
	return token = token.replace(/^(token|bearer) +/i, ""), Object.assign(auth.bind(null, token), { hook: hook.bind(null, token) });
}, VERSION$1 = "7.0.8", noop = () => {}, consoleWarn = console.warn.bind(console), consoleError = console.error.bind(console);
function createLogger(logger = {}) {
	return typeof logger.debug != "function" && (logger.debug = noop), typeof logger.info != "function" && (logger.info = noop), typeof logger.warn != "function" && (logger.warn = consoleWarn), typeof logger.error != "function" && (logger.error = consoleError), logger;
}
var userAgentTrail = `octokit-core.js/${VERSION$1} ${getUserAgent()}`, Octokit = class {
	static VERSION = VERSION$1;
	static defaults(defaults) {
		return class extends this {
			constructor(...args) {
				let options = args[0] || {};
				super(typeof defaults == "function" ? defaults(options) : Object.assign({}, defaults, options, options.userAgent && defaults.userAgent ? { userAgent: `${options.userAgent} ${defaults.userAgent}` } : null));
			}
		};
	}
	static plugins = [];
	static plugin(...newPlugins) {
		let currentPlugins = this.plugins;
		return class extends this {
			static plugins = currentPlugins.concat(newPlugins.filter((plugin) => !currentPlugins.includes(plugin)));
		};
	}
	constructor(options = {}) {
		let hook = new before_after_hook_default.Collection(), requestDefaults = {
			baseUrl: request.endpoint.DEFAULTS.baseUrl,
			headers: {},
			request: Object.assign({}, options.request, { hook: hook.bind(null, "request") }),
			mediaType: {
				previews: [],
				format: ""
			}
		};
		if (requestDefaults.headers["user-agent"] = options.userAgent ? `${options.userAgent} ${userAgentTrail}` : userAgentTrail, options.baseUrl && (requestDefaults.baseUrl = options.baseUrl), options.previews && (requestDefaults.mediaType.previews = options.previews), options.timeZone && (requestDefaults.headers["time-zone"] = options.timeZone), this.request = request.defaults(requestDefaults), this.graphql = withCustomRequest(this.request).defaults(requestDefaults), this.log = createLogger(options.log), this.hook = hook, options.authStrategy) {
			let { authStrategy, ...otherOptions } = options, auth = authStrategy(Object.assign({
				request: this.request,
				log: this.log,
				octokit: this,
				octokitOptions: otherOptions
			}, options.auth));
			hook.wrap("request", auth.hook), this.auth = auth;
		} else if (!options.auth) this.auth = async () => ({ type: "unauthenticated" });
		else {
			let auth = createTokenAuth(options.auth);
			hook.wrap("request", auth.hook), this.auth = auth;
		}
		let classConstructor = this.constructor;
		for (let i = 0; i < classConstructor.plugins.length; ++i) Object.assign(this, classConstructor.plugins[i](this, options));
	}
	request;
	graphql;
	log;
	hook;
	auth;
};
function normalizePaginatedListResponse(response) {
	if (!response.data) return {
		...response,
		data: []
	};
	if (!(("total_count" in response.data || "total_commits" in response.data) && !("url" in response.data))) return response;
	let incompleteResults = response.data.incomplete_results, repositorySelection = response.data.repository_selection, totalCount = response.data.total_count, totalCommits = response.data.total_commits;
	delete response.data.incomplete_results, delete response.data.repository_selection, delete response.data.total_count, delete response.data.total_commits;
	let namespaceKey = Object.keys(response.data)[0];
	return response.data = response.data[namespaceKey], incompleteResults !== void 0 && (response.data.incomplete_results = incompleteResults), repositorySelection !== void 0 && (response.data.repository_selection = repositorySelection), response.data.total_count = totalCount, response.data.total_commits = totalCommits, response;
}
function iterator(octokit, route, parameters) {
	let options = typeof route == "function" ? route.endpoint(parameters) : octokit.request.endpoint(route, parameters), requestMethod = typeof route == "function" ? route : octokit.request, method = options.method, headers = options.headers, url = options.url;
	return { [Symbol.asyncIterator]: () => ({ async next() {
		if (!url) return { done: !0 };
		try {
			let normalizedResponse = normalizePaginatedListResponse(await requestMethod({
				method,
				url,
				headers
			}));
			if (!(url = ((normalizedResponse.headers.link || "").match(/<([^<>]+)>;\s*rel="next"/) || [])[1]) && "total_commits" in normalizedResponse.data) {
				let parsedUrl = new URL(normalizedResponse.url), params = parsedUrl.searchParams, page = parseInt(params.get("page") || "1", 10);
				page * parseInt(params.get("per_page") || "250", 10) < normalizedResponse.data.total_commits && (params.set("page", String(page + 1)), url = parsedUrl.toString());
			}
			return { value: normalizedResponse };
		} catch (error) {
			if (error.status !== 409) throw error;
			return url = "", { value: {
				status: 200,
				headers: {},
				data: []
			} };
		}
	} }) };
}
function paginate(octokit, route, parameters, mapFn) {
	return typeof parameters == "function" && (mapFn = parameters, parameters = void 0), gather(octokit, [], iterator(octokit, route, parameters)[Symbol.asyncIterator](), mapFn);
}
function gather(octokit, results, iterator2, mapFn) {
	return iterator2.next().then((result) => {
		if (result.done) return results;
		let earlyExit = !1;
		return results = results.concat(mapFn ? mapFn(result.value, function() {
			earlyExit = !0;
		}) : result.value.data), earlyExit ? results : gather(octokit, results, iterator2, mapFn);
	});
}
Object.assign(paginate, { iterator });
function paginateRest(octokit) {
	return { paginate: Object.assign(paginate.bind(null, octokit), { iterator: iterator.bind(null, octokit) }) };
}
paginateRest.VERSION = "0.0.0-development";
// packages/github-adapter/src/utils/octokit.ts
var GitHubOctokitClient = Octokit.plugin(paginateRest, function(octokit, octokitOptions) {
	let retryOptions = octokitOptions.retry;
	if (retryOptions?.enabled === !1) return;
	let defaultRetries = normalizeRetries(retryOptions?.retries, DEFAULT_REQUEST_RETRIES), allowRateLimited403 = retryOptions?.doNotRetry === void 0, doNotRetry = new Set(retryOptions?.doNotRetry ?? DEFAULT_DO_NOT_RETRY), baseDelayMs = normalizeDelayMs(retryOptions?.retryAfterBaseValue, DEFAULT_RETRY_AFTER_BASE_MS), maxDelayMs = normalizeDelayMs(retryOptions?.maxRetryDelayMs, DEFAULT_MAX_RETRY_DELAY_MS);
	octokit.hook.wrap("request", async (request, options) => {
		let retries = normalizeRetries(options.request?.retries, defaultRetries), signal = options.request?.signal, graphqlRequest = isGraphqlRequest(options);
		for (let attempt = 0;; attempt += 1) try {
			let response = await request(options);
			if (graphqlRequest && isTransientGraphqlResponse(response) && !signal?.aborted && attempt < retries) {
				let retryAfterMs = parseRetryAfterMs(getHeaderValue(response.headers, "retry-after")), delayMs = computeRetryDelayMs({
					attempt,
					retryAfterMs,
					baseDelayMs,
					maxDelayMs
				});
				octokit.log.debug(`GitHub GraphQL transient error; retrying in ${delayMs}ms (attempt ${attempt + 1}/${retries}).`), await waitWithAbort(delayMs, signal);
				continue;
			}
			return response;
		} catch (error) {
			if (signal?.aborted || isAbortError(error)) throw error;
			let status = getErrorStatus(error), rateLimitDelayMs = parseRateLimitDelayMs(getErrorHeaders(error), status), isRetryable403RateLimit = allowRateLimited403 && status === 403 && rateLimitDelayMs !== void 0;
			if (status === void 0 || status < 400 || doNotRetry.has(status) && !isRetryable403RateLimit || attempt >= retries) throw error;
			let delayMs = computeRetryDelayMs({
				attempt,
				retryAfterMs: rateLimitDelayMs,
				baseDelayMs,
				maxDelayMs
			});
			octokit.log.debug(`GitHub request failed with status ${status}; retrying in ${delayMs}ms (attempt ${attempt + 1}/${retries}).`), await waitWithAbort(delayMs, signal);
		}
	});
}), deriveEndpoints = (options) => {
	let serverUrl = trimTrailingSlashes(options.serverUrl ?? "https://github.com"), githubDotCom = serverUrl === "https://github.com";
	return {
		serverUrl,
		apiUrl: trimTrailingSlashes(options.apiUrl ?? (githubDotCom ? "https://api.github.com" : `${serverUrl}/api/v3`)),
		graphqlUrl: trimTrailingSlashes(options.graphqlUrl ?? (githubDotCom ? "https://api.github.com/graphql" : `${serverUrl}/api/graphql`))
	};
}, createGitHubOctokit = (options) => {
	if (!options.token?.trim()) throw Error("GitHub authentication token is required");
	if (options.octokit) return options.octokit;
	let endpoints = deriveEndpoints(options), logger = options.logger ?? noopLogger;
	return new GitHubOctokitClient({
		auth: options.token,
		baseUrl: endpoints.apiUrl,
		log: {
			...logger,
			warn: logger.warning.bind(logger)
		},
		request: {
			fetch: options.fetch ?? globalThis.fetch,
			...options.requestAgent ? { agent: options.requestAgent } : {},
			...options.requestRetries === void 0 ? {} : { retries: options.requestRetries }
		},
		graphql: { baseUrl: endpoints.graphqlUrl }
	});
}, createGitHubGraphql = (octokit, graphqlUrl) => {
	let graphqlEndpoint = new URL(graphqlUrl);
	return octokit.graphql.defaults ? octokit.graphql.defaults({
		baseUrl: graphqlEndpoint.origin,
		url: `${graphqlEndpoint.pathname}${graphqlEndpoint.search}`
	}) : octokit.graphql;
}, PROXY_ENV_VARS = [
	"HTTP_PROXY",
	"http_proxy",
	"HTTPS_PROXY",
	"https_proxy"
], hasProxyEnvVar = (env) => PROXY_ENV_VARS.some((name) => !!env[name]?.trim()), hasNodeEnvProxyEnabled = (env, execArgv) => env.NODE_USE_ENV_PROXY === "1" || execArgv.includes("--use-env-proxy") || /(?:^|\s)--use-env-proxy(?:\s|$)/.test(env.NODE_OPTIONS ?? ""), hasWarnedAboutProxy = !1, warnIfEnvProxyDisabled = (env = process$1.env, execArgv = process$1.execArgv) => {
	hasWarnedAboutProxy || hasProxyEnvVar(env) && !hasNodeEnvProxyEnabled(env, execArgv) && (hasWarnedAboutProxy = !0, warning("Proxy environment variables (HTTP_PROXY/HTTPS_PROXY) are set, but NODE_USE_ENV_PROXY is not enabled. Set NODE_USE_ENV_PROXY=1 in your workflow env or self-hosted runner .env file so Node.js routes GitHub API requests through the proxy."));
}, actionLogger = {
	debug,
	info,
	warning,
	error
}, getRepository = () => ({
	owner: context.repo.owner,
	name: context.repo.repo,
	serverUrl: process$1.env.GITHUB_SERVER_URL ?? "https://github.com"
}), getGitHubAdapterOptions = (token, octokit, graphql) => (octokit || warnIfEnvProxyDisabled(process$1.env), {
	token,
	serverUrl: process$1.env.GITHUB_SERVER_URL,
	apiUrl: process$1.env.GITHUB_API_URL,
	graphqlUrl: process$1.env.GITHUB_GRAPHQL_URL,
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
}, getConfigFileFromRepo = async (configTarget, token = process$1.env.GITHUB_TOKEN ?? "") => fetchGitHubRepositoryConfig(getGitHubOctokit(token), {
	repository: {
		owner: configTarget.repo.owner,
		name: configTarget.repo.repo,
		serverUrl: process$1.env.GITHUB_SERVER_URL ?? "https://github.com"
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
	let serverUrl = process$1.env.GITHUB_SERVER_URL ?? "https://github.com";
	try {
		let { config, files } = await loadConfigChain({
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
		let remotePath = `${repo.owner}/${repo.repo}/${filepath}${ref ? `@${ref}` : ""}`;
		info(`Config fetched ${scheme === "file" ? `locally from "${filepath}"` : `from "${remotePath}"${ref ? "" : " on the default branch"}`}.`);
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
export { intersectionovbqhc0t5nbksAllows as $, actionLatestSchema as A, copyOf as At, union70lvwf156dqqyAllows as B, throwOnDefault as Bt, waitWithAbort as C, unreadErrors as Ct, parseActionInputs as D, addErrors as Dt, defineActionInputNames as E, Traversal as Et, union1m1vc7z0yvd7npApply as F, pipeApplied as Ft, mergeSingularAndPlural as G, stringToRegex as Gt, union70lvwf156dqqyNode as H, transformsValid as Ht, union1m1vc7z0yvd7npTransform as I, runtimeConfig as It, stripTagRefPrefix as J, error as Jt, parseCategories as K, stringToStatelessRegex as Kt, union1k1fv9g0ordwelAllows as L, setOwnValue as Lt, sharedActionInputDefinition as M, failsVal as Mt, intersectionva77sf1b4nkweAllows as N, keepOwn as Nt, writeActionOutputs as O, addMorphErrs as Ot, union1m1vc7z0yvd7npAllows as P, missingTextOf as Pt, intersectionjwoce80uu70f1Allows as Q, union1k1fv9g0ordwelApply as R, setPrototypeOf as Rt, parseRateLimitDelayMs as S, unfrozenMeta as St, context as T, ThrownIssues as Tt, union70lvwf156dqqyTransform as U, createPathMatcher as Ut, union70lvwf156dqqyApply as V, transformedInApply as Vt, noopLogger as W, createLabelMatcher as Wt, create1qlp00v14uo0jp as X, setFailed as Xt, trimTrailingSlashes as Y, info as Yt, domainahiy0c0rn7cmrAllows as Z, computeRetryDelayMs as _, failsKeyWith as _t, actionLogger as a, create1vh395w0jelxgl as at, normalizeDelayMs as b, siteOf as bt, getGitHubGraphql as c, lowercaseString as ct, createGitHubGraphql as d, checkFacts as dt, intersection5et56k08qt8isAllows as et, createGitHubOctokit as f, checkInput as ft, getErrorStatus as g, failsIn as gt, getErrorHeaders as h, failsAt as ht, ConfigError as i, held as it, actionPositiveIntegerSchema as j, describePredicate as jt, actionBooleanSchema as k, computeDefaultValueMorph as kt, getGitHubOctokit as l, applyNodeErrors as lt, fetchGitHubRepositoryConfig as m, describeShape as mt, logFetchedConfigs as n, commonConfigDefinition as nt, getCachedGitHubAdapter as o, unionmzsp1a11bklzeAllows as ot, deriveEndpoints as p, contextualValidatorPrototype as pt, stripBranchRefPrefix as q, formatErrorMessage as qt, composeConfigGet as r, plainObject as rt, getGitHubAdapterOptions as s, hole1rmk9hu1qbyv9h as st, getReleaseDrafterConfig as t, applyConfigDefaults as tt, getRepository as u, checkDigest as ut, createAbortError as v, failsWith as vt, getNextLinkUrl as w, Issues as wt, normalizeRetries as x, type as xt, isAbortError as y, freeze as yt, union1k1fv9g0ordwelTransform as z, silentCtx as zt };
