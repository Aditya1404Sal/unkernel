// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Android's element tree as the ui helper sends it, read for an agent after Playwright's model: a role and a name per
// node, locators, and a snapshot text whose refs later calls act on. Pure: nothing here touches the phone.
import { AgentError } from "./agent-error.ts";

/** "group" is every container and decoration that has no other role. */
export type Role = "button" | "textbox" | "checkbox" | "switch" | "radio" | "image" | "text" | "list" | "web" | "slider" | "combobox" | "tab" | "group";
export interface NodeFlags { clickable: boolean; longClickable: boolean; enabled: boolean; focused: boolean; checkable: boolean; checked: boolean; selected: boolean; scrollable: boolean; password: boolean; editable: boolean }
/**
 * One node; index is its place in the tree's nodes, parent -1 for a window's root, o its window's place by z-order (0
 * for the window drawn on top). name: a textbox's hint, desc, short id or text (so it stays when the text changes); any
 * other node's text, desc, hint or short id. A password's text is "".
 */
export interface UiNode { index: number; parent: number; depth: number; o: number; role: Role; name: string; text: string; desc: string; hint: string; id: string; bounds: [number, number, number, number]; visible: boolean; flags: NodeFlags }
/** w and h are the space of the nodes' bounds (Android's logical display). */
export interface UiTree { gen: number; w: number; h: number; pkg: string; nodes: UiNode[] }
/** Every field given must hold. name, text and desc: a part of it, case ignored, or all of it with exact. */
export interface Locator { role?: Role; name?: string; exact?: boolean; text?: string; desc?: string; id?: string; within?: Locator; nth?: number }
export type Target = { ref: string } | { locator: Locator } | { x: number; y: number; space?: "screenshot" | "screen" };
/** A node as a snapshot shows it; flags holds only those that are set, and enabled only when false. */
export interface ShownNode { ref: string; role: Role; name: string; id: string; bounds: [number, number, number, number]; flags: Partial<NodeFlags> }

/** A snapshot shows at most this many nodes, then a note. */
export const SHOWN_MAX = 400;
/** An error lists at most this many nodes. */
const LISTED_MAX = 5;

const BITS: Array<[keyof NodeFlags, number]> = [
	["clickable", 1], ["enabled", 2], ["focused", 4], ["checkable", 8], ["checked", 16], ["selected", 32], ["scrollable", 64], ["password", 128],
	["editable", 512], ["longClickable", 1024],
];
const VISIBLE_BIT = 256;

/** Roles by the class's own name, without its package or outer class. */
const CLASS_ROLES = new Map<string, Role>([
	["Button", "button"], ["ImageButton", "button"], ["EditText", "textbox"], ["CheckBox", "checkbox"], ["Switch", "switch"], ["ToggleButton", "switch"],
	["RadioButton", "radio"], ["TextView", "text"], ["WebView", "web"], ["SeekBar", "slider"], ["Spinner", "combobox"], ["Tab", "tab"],
	["TabView", "tab"],
]);
/** Roles that take no action of their own. */
const PLAIN = new Set<Role>(["text", "image", "group"]);

/** The helper's one JSON line as a tree; throws on anything else. */
export function parseTree(line: string): UiTree {
	let raw: unknown;
	try {
		raw = JSON.parse(line);
	} catch {
		throw notTree("not JSON");
	}
	if (!isRecord(raw)) throw notTree("not an object");
	const { gen, w, h, pkg, nodes } = raw;
	if (!whole(gen) || !whole(w) || !whole(h) || w === 0 || h === 0 || typeof pkg !== "string" || !Array.isArray(nodes)) throw notTree("no gen, size, pkg or nodes");
	const out: UiNode[] = [];
	const open: number[] = []; // open[d]: the last node at depth d
	for (const [index, n] of nodes.entries()) {
		if (!isRecord(n) || !whole(n.d) || !whole(n.o) || typeof n.c !== "string" || !whole(n.f) || !isBox(n.b)) throw notTree(`node ${index} is not a node`);
		if (n.d > open.length) throw notTree(`node ${index} skips a depth`);
		open.length = n.d;
		const parent = open[n.d - 1] ?? -1;
		open.push(index);
		const bits = n.f;
		const flags = Object.fromEntries(BITS.map(([k, bit]) => [k, (bits & bit) !== 0])) as unknown as NodeFlags;
		const sent = str(n.t, index), desc = str(n.e, index), hint = str(n.n, index), id = str(n.i, index);
		const text = flags.password ? "" : sent;
		const [l, t, r, b] = n.b;
		const visible = (bits & VISIBLE_BIT) !== 0 && Math.min(r, w) > Math.max(l, 0) && Math.min(b, h) > Math.max(t, 0);
		const role = roleOf(n.c, flags, text, desc);
		const name = role === "textbox" ? hint || desc || shortId(id) || text : text || desc || hint || shortId(id);
		out.push({ index, parent, depth: n.d, o: n.o, role, name, text, desc, hint, id, bounds: [l, t, r, b], visible, flags });
	}
	return { gen, w, h, pkg, nodes: out };
}

/** The visible nodes a locator finds, in document order. */
export function matches(t: UiTree, l: Locator): UiNode[] {
	const inside = l.within ? new Set(matches(t, l.within).map((n) => n.index)) : null;
	const all = t.nodes.filter((n) => n.visible && fits(n, l) && (!inside || under(t, n, inside)));
	if (l.nth === undefined) return all;
	const one = all[l.nth];
	return one ? [one] : [];
}

/** What a ref keeps: nth is its place among the tree's nodes of the same role, name and id. */
interface RefKey { role: Role; name: string; id: string; nth: number }

/** A phone's refs: a snapshot makes new ones; they, and those an error names, stay known until the next snapshot. */
export class Refs {
	#next = 1;
	#known = new Map<string, RefKey>();
	#refOf = new Map<string, string>();

	snapshot(t: UiTree, filter: "interactive" | "all"): { text: string; nodes: ShownNode[] } {
		this.#known.clear();
		this.#refOf.clear();
		const show = shown(t, filter);
		const nth = equalsBefore(t);
		const level: number[] = [];
		const lines: string[] = [];
		const nodes: ShownNode[] = [];
		let rest = 0;
		for (const n of t.nodes) {
			const up = n.parent < 0 ? 0 : level[n.parent]! + (show[n.parent] ? 1 : 0);
			level.push(up);
			if (!show[n.index]) continue;
			if (nodes.length === SHOWN_MAX) {
				rest++;
				continue;
			}
			const s = this.#give(n, nth[n.index]!);
			nodes.push(s);
			lines.push("  ".repeat(up) + lineOf(s, n.text));
		}
		if (rest) lines.push(`(${rest} more not shown: a snapshot stops at ${SHOWN_MAX} nodes; scroll, or find them with a locator)`);
		return { text: lines.join("\n"), nodes };
	}

	/** The node a ref or a locator names in this tree; a ref's node may be off screen or disabled. */
	find(t: UiTree, target: { ref: string } | { locator: Locator }): UiNode {
		if ("ref" in target) {
			const k = this.#known.get(target.ref);
			const n = k && t.nodes.filter((x) => same(x, k))[k.nth];
			if (n) return n;
			throw new AgentError("stale_ref", `${target.ref} is not on the screen any more; take a new snapshot`, { ref: target.ref });
		}
		const l = target.locator;
		const all = matches(t, l);
		if (all.length === 1) return all[0]!;
		const nth = equalsBefore(t);
		const listed = (ns: UiNode[]) => {
			const picked = ns.slice(0, LISTED_MAX);
			const shown = picked.map((n) => this.#give(n, nth[n.index]!));
			return { shown, lines: picked.map((n, k) => lineOf(shown[k]!, n.text)).join("\n") };
		};
		const what = JSON.stringify(l);
		if (all.length === 0) {
			const near = listed(nearTo(t, l));
			throw new AgentError("not_found", `nothing on the screen matches ${what}${near.shown.length ? `. Near ones:\n${near.lines}` : ""}`, { near: near.shown });
		}
		const first = listed(all);
		throw new AgentError("ambiguous", `${all.length} nodes match ${what}; add nth (from 0) or narrow it. The first ${first.shown.length}:\n${first.lines}`, { count: all.length, matches: first.shown });
	}

	/** The node's ref, the one it has or a new one; it stays known until the next snapshot. */
	ref(t: UiTree, n: UiNode): string {
		return this.#give(n, equalsBefore(t)[n.index]!).ref;
	}

	/** The node's ref, a new one unless this node already has one. */
	#give(n: UiNode, nth: number): ShownNode {
		const key = JSON.stringify([n.role, n.name, n.id, nth]);
		let ref = this.#refOf.get(key);
		if (!ref) {
			ref = `e${this.#next++}`;
			this.#refOf.set(key, ref);
			this.#known.set(ref, { role: n.role, name: n.name, id: n.id, nth });
		}
		const flags: Partial<NodeFlags> = {};
		for (const [k] of BITS) if (k === "enabled" ? !n.flags.enabled : n.flags[k]) flags[k] = n.flags[k];
		return { ref, role: n.role, name: n.name, id: n.id, bounds: n.bounds, flags };
	}
}

function roleOf(c: string, f: NodeFlags, text: string, desc: string): Role {
	if (f.editable || f.password) return "textbox";
	const own = c.slice(Math.max(c.lastIndexOf("."), c.lastIndexOf("$")) + 1);
	const byClass = CLASS_ROLES.get(own);
	if (byClass) return byClass;
	if (own === "ImageView" && desc) return "image";
	if (f.checkable) return "checkbox";
	if (f.scrollable) return "list";
	if (f.clickable) return "button";
	// A plain View with text, as web pages have them, reads as text.
	return text ? "text" : "group";
}

/** `pkg:id/x` and `x` are both x. */
function shortId(id: string): string {
	const at = id.indexOf(":id/");
	return at >= 0 ? id.slice(at + 4) : id.slice(id.lastIndexOf("/") + 1);
}

const actionable = (n: UiNode) => !PLAIN.has(n.role) || n.flags.clickable || n.flags.longClickable || n.flags.editable || n.flags.checkable || n.flags.scrollable;
const labelled = (n: UiNode) => n.text !== "" || n.desc !== "" || n.hint !== "";

/** Shown: visible nodes with an action or words of their own; groups only with "all". */
function shown(t: UiTree, filter: "interactive" | "all"): boolean[] {
	return t.nodes.map((n) => n.visible && (actionable(n) || labelled(n)) && (filter === "all" || n.role !== "group"));
}

/** For each node, how many nodes before it have its role, name and id. */
function equalsBefore(t: UiTree): number[] {
	const seen = new Map<string, number>();
	return t.nodes.map((n) => {
		const k = JSON.stringify([n.role, n.name, n.id]);
		const i = seen.get(k) ?? 0;
		seen.set(k, i + 1);
		return i;
	});
}

const same = (n: UiNode, k: RefKey) => n.role === k.role && n.name === k.name && n.id === k.id;

function fits(n: UiNode, l: Locator): boolean {
	const has = (have: string, want: string | undefined) => want === undefined || (l.exact ? have === want : have.toLowerCase().includes(want.toLowerCase()));
	return (l.role === undefined || n.role === l.role) && has(n.name, l.name) && has(n.text, l.text) && has(n.desc, l.desc) && (l.id === undefined || idIs(n.id, l.id));
}

const idIs = (have: string, want: string) => (want.includes("/") ? have === want : shortId(have) === want);

function under(t: UiTree, n: UiNode, ancestors: Set<number>): boolean {
	for (let p = n.parent; p >= 0; p = t.nodes[p]!.parent) if (ancestors.has(p)) return true;
	return false;
}

/** Visible nodes that meet some of the locator's fields, those that meet the most first. */
function nearTo(t: UiTree, l: Locator): UiNode[] {
	const inside = l.within ? new Set(matches(t, l.within).map((n) => n.index)) : null;
	const scored: Array<[number, UiNode]> = [];
	for (const n of t.nodes) {
		if (!n.visible || !(actionable(n) || labelled(n))) continue;
		const score = Number(l.role !== undefined && n.role === l.role) + Number(alike(n.name, l.name)) + Number(alike(n.text, l.text)) +
			Number(alike(n.desc, l.desc)) + Number(l.id !== undefined && idIs(n.id, l.id)) + Number(inside !== null && under(t, n, inside));
		if (score > 0) scored.push([score, n]);
	}
	return scored.sort((a, b) => b[0] - a[0] || a[1].index - b[1].index).map(([, n]) => n);
}

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);

/** A part of it, case ignored, or a word in common. */
function alike(have: string, want: string | undefined): boolean {
	if (!want || !have) return false;
	if (have.toLowerCase().includes(want.toLowerCase())) return true;
	const ws = new Set(words(want));
	return words(have).some((w) => ws.has(w));
}

/** `- role "name" [ref] states`, and a textbox's value after a colon, on one line whatever they hold. */
function lineOf(s: ShownNode, text: string): string {
	const f = s.flags;
	const states = [f.checked && "checked", f.selected && "selected", f.focused && "focused", f.password && "password", f.enabled === false && "disabled"].filter(Boolean);
	const value = s.role === "textbox" && text && text !== s.name ? `: ${plainOrQuoted(text)}` : "";
	return `- ${s.role}${s.name ? ` ${quote(s.name)}` : ""} [${s.ref}]${states.map((x) => ` ${x}`).join("")}${value}`;
}

/** JSON's quotes, with the line breaks that JSON leaves alone escaped too. */
const quote = (v: string) => JSON.stringify(v).replace(/[\u0085\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
/** As it is, unless it would break the line, or read as quoted or padded. */
const plainOrQuoted = (v: string) => (v.trim() === v && !v.startsWith('"') && !/[\p{Cc}\u2028\u2029]/u.test(v) ? v : quote(v));

const notTree = (why: string) => new Error(`the ui helper's line is not a tree: ${why}`);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isBox = (v: unknown): v is [number, number, number, number] => Array.isArray(v) && v.length === 4 && v.every((x) => Number.isFinite(x));

function str(v: unknown, index: number): string {
	if (v === undefined) return "";
	if (typeof v !== "string") throw notTree(`node ${index} has a field that is not a string`);
	return v;
}
