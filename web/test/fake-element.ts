// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A stand-in element for tests without a DOM (focus.ts's closest() questions, which rules of a style sheet reach a
// control): its tag, id, classes and attributes, and its parent. Selectors are matched as a browser does for the parts
// the page's sheets and focus.ts write: lists, tags, #ids, .classes, [attr] and [attr=value], :is(), :where() and
// :not(), the descendant and child combinators. Anything else (a state such as :hover) throws, so a test never
// passes on a selector it cannot read; :has() throws only where an element's match comes to it (an element has no
// children here). specificity() is the CSS one.

export interface FakeEl {
	tagName: string;
	id: string;
	classes: readonly string[];
	attrs: Readonly<Record<string, string>>;
	parent: FakeEl | null;
	value?: string;
	matches(sel: string): boolean;
	closest(sel: string): FakeEl | null;
}

/** An element from `spec` ("button#id.a.b[type=radio]"), under `parent`. */
export function fakeEl(spec: string, parent: FakeEl | null = null, value?: string): FakeEl {
	const m = /^([a-z][\w-]*)?((?:[#.][\w-]+|\[[^\]]+\])*)$/i.exec(spec);
	if (!m) throw new Error(`fakeEl: ${spec}`);
	const parts = [...(m[2] ?? "").matchAll(/([#.])([\w-]+)|\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]/g)];
	const attrs: Record<string, string> = {};
	for (const p of parts) if (p[3]) attrs[p[3]] = p[4] ?? "";
	const el: FakeEl = {
		tagName: (m[1] ?? "div").toUpperCase(),
		id: parts.find((p) => p[1] === "#")?.[2] ?? "",
		classes: parts.filter((p) => p[1] === ".").map((p) => p[2]!),
		attrs,
		parent,
		...(value === undefined ? {} : { value }),
		matches: (sel) => matches(el, sel),
		closest: (sel) => {
			for (let e: FakeEl | null = el; e; e = e.parent) if (matches(e, sel)) return e;
			return null;
		},
	};
	return el;
}
/** A chain of elements, each inside the one before; the last. */
export const fakeAt = (...specs: string[]): FakeEl => specs.reduce<FakeEl | null>((parent, spec) => fakeEl(spec, parent), null)!;

/** `s` split at its top-level commas (none inside parentheses or brackets). */
function splitList(s: string): string[] {
	const out: string[] = [];
	let depth = 0, from = 0;
	for (let i = 0; i < s.length; i++) {
		const c = s[i];
		if (c === "(" || c === "[") depth++;
		else if (c === ")" || c === "]") depth--;
		else if (c === "," && depth === 0) {
			out.push(s.slice(from, i).trim());
			from = i + 1;
		}
	}
	out.push(s.slice(from).trim());
	return out.filter(Boolean);
}

type Simple = { kind: "tag" | "id" | "class"; name: string } | { kind: "attr"; name: string; value: string | null } | { kind: "is" | "where" | "not" | "has"; list: string[] };
/** One compound selector's simple parts, in order; its pseudo-element (::before) apart. */
function compound(s: string): { parts: Simple[]; pseudo: string | null } {
	const parts: Simple[] = [];
	let i = 0, pseudo: string | null = null;
	const name = () => {
		const m = /^-?[\w-]+/.exec(s.slice(i));
		if (!m) throw new Error(`selector: ${s}`);
		i += m[0].length;
		return m[0];
	};
	if (s[0] === "*") i = 1;
	else if (/[a-z]/i.test(s[0] ?? "")) parts.push({ kind: "tag", name: name().toLowerCase() });
	while (i < s.length) {
		const c = s[i];
		if (c === "#" || c === ".") {
			i++;
			parts.push({ kind: c === "#" ? "id" : "class", name: name() });
		} else if (c === "[") {
			const end = s.indexOf("]", i);
			const m = /^([\w-]+)(?:=(["']?)(.*)\2)?$/.exec(s.slice(i + 1, end).trim());
			if (!m) throw new Error(`selector: ${s}`);
			parts.push({ kind: "attr", name: m[1]!, value: m[3] ?? null });
			i = end + 1;
		} else if (c === ":" && s[i + 1] === ":") {
			i += 2;
			pseudo = name();
		} else if (c === ":") {
			i++;
			const fn = name();
			if (s[i] !== "(" || !["is", "where", "not", "has"].includes(fn)) throw new Error(`selector: :${fn} in ${s}`);
			let depth = 0, j = i;
			for (; j < s.length; j++) {
				if (s[j] === "(") depth++;
				else if (s[j] === ")" && --depth === 0) break;
			}
			parts.push({ kind: fn as "is" | "where" | "not" | "has", list: splitList(s.slice(i + 1, j)) });
			i = j + 1;
		} else throw new Error(`selector: ${s}`);
	}
	return { parts, pseudo };
}

/** A complex selector: its compounds from the left and the combinator before each (" " or ">"). */
function complex(sel: string): Array<{ comb: " " | ">"; c: string }> {
	const out: Array<{ comb: " " | ">"; c: string }> = [];
	let depth = 0, cur = "", comb: " " | ">" = " ";
	const t = sel.trim().replace(/\s*>\s*/g, " > ").replace(/\s+/g, " ");
	for (let i = 0; i < t.length; i++) {
		const ch = t[i]!;
		if (ch === "(" || ch === "[") depth++;
		if (ch === ")" || ch === "]") depth--;
		if (depth === 0 && ch === " ") {
			if (cur) out.push({ comb, c: cur });
			cur = "";
			comb = " ";
			if (t[i + 1] === ">") {
				comb = ">";
				i += 2;
			}
			continue;
		}
		cur += ch;
	}
	if (cur) out.push({ comb, c: cur });
	return out;
}

function matchesCompound(el: FakeEl, c: string): boolean {
	return compound(c).parts.every((p) => {
		switch (p.kind) {
			case "tag": return el.tagName.toLowerCase() === p.name;
			case "id": return el.id === p.name;
			case "class": return el.classes.includes(p.name);
			case "attr": return p.name in el.attrs && (p.value === null || el.attrs[p.name] === p.value);
			case "is": case "where": return p.list.some((x) => matches(el, x));
			case "not": return !p.list.some((x) => matches(el, x));
			case "has": throw new Error(`selector: :has(${p.list.join(", ")}) in ${c}`);
		}
	});
}

function matchesComplex(el: FakeEl | null, parts: Array<{ comb: " " | ">"; c: string }>, at: number): boolean {
	if (!el || !matchesCompound(el, parts[at]!.c)) return false;
	if (at === 0) return true;
	if (parts[at]!.comb === ">") return matchesComplex(el.parent, parts, at - 1);
	for (let up = el.parent; up; up = up.parent) if (matchesComplex(up, parts, at - 1)) return true;
	return false;
}

/** Whether `el` is what `sel` (a list) selects; a pseudo-element's selector selects its element. */
export function matches(el: FakeEl, sel: string): boolean {
	return splitList(sel).some((one) => {
		const parts = complex(one);
		return matchesComplex(el, parts, parts.length - 1);
	});
}

/** A selector's pseudo-element (before, after), null for none. */
export const pseudoOf = (sel: string): string | null => {
	const parts = complex(sel);
	return compound(parts[parts.length - 1]!.c).pseudo;
};

/** CSS specificity [ids, classes, types] of one complex selector: :is(), :not() and :has() count their most specific argument, :where() none. */
export function specificity(sel: string): [number, number, number] {
	const out: [number, number, number] = [0, 0, 0];
	for (const { c } of complex(sel)) {
		const { parts, pseudo } = compound(c);
		if (pseudo) out[2]++;
		for (const p of parts) {
			if (p.kind === "id") out[0]++;
			else if (p.kind === "class" || p.kind === "attr") out[1]++;
			else if (p.kind === "tag") out[2]++;
			else if (p.kind === "is" || p.kind === "not" || p.kind === "has") {
				const most = p.list.map(specificity).sort(compareSpecificity).at(-1)!;
				for (let k = 0; k < 3; k++) out[k]! += most[k]!;
			}
		}
	}
	return out;
}
export const compareSpecificity = (a: readonly number[], b: readonly number[]) => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!;
