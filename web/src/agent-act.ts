// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The agent's actions on the phone after Playwright's: taps at an element's centre, fill, type, keys, swipes and
// scrolls through the page's touch device and keyboard, with the waits before and after each. No DOM: phone and clock
// come in, and each tap's place goes out to onTap's listeners (the page's tap mark), the module's one state.
import { domCodeToLinux } from "../../js/core/input.ts";
import type { AgentClock } from "./agent-clock.ts";
import { AgentError } from "./agent-error.ts";
import { matches, type Locator, type Refs, type Target, type UiNode, type UiTree } from "./agent-tree.ts";
import { SWIPE_HOLD_MS, SWIPE_MARGIN, SWIPE_MIN_STEPS, SWIPE_MOVE_MS, WHEEL_SWIPE, type TouchDevice } from "./android-input.ts";

/** The phone as the agent acts on it; the session gives it. */
export interface ActPhone {
	tree(signal: AbortSignal): Promise<UiTree>;
	setText(t: UiTree, n: UiNode, text: string, signal: AbortSignal): Promise<"set" | "stale" | "refused">;
	touch: TouchDevice;
	key(code: number, down: boolean): void;
	/** Android's app list, as the page's Apps button opens it: no key of kwinput's keyboard does. */
	allApps(signal: AbortSignal): Promise<void>;
	draw(): boolean | null; // scanoutPainter's answer: true for a new picture
	shot(): { w: number; h: number } | null; // the last screenshot's size, for space "screenshot"
}
export type AgentKey = "BACK" | "HOME" | "APPS" | "ENTER" | "TAB" | "DEL" | "ESCAPE" | "DPAD_UP" | "DPAD_DOWN" | "DPAD_LEFT" | "DPAD_RIGHT";
export type Direction = "up" | "down" | "left" | "right";
export const ACTION_WAIT_MS = 10_000, TREE_EVERY_MS = 250, SETTLE_QUIET_MS = 300, SETTLE_MAX_MS = 3_000, LONG_PRESS_MS = 600;

// An element waits until it is visible, enabled and on top (ACTION_WAIT_MS); a gone ref is stale_ref at once.
// A point is the last screenshot's pixels, or the tree's with space "screen"; every action ends with settle().
export interface AgentAct {
	/** tapped: the element's ref, or "point"; at: the point in the tree's pixels, or the point as given. */
	tap(t: Target, o: { long?: boolean }, s: AbortSignal): Promise<{ tapped: string; at: [number, number]; settled_ms: number }>;
	/** Replaces the field's text; with submit, a field without the focus is tapped first, then Enter goes once. */
	fill(t: Target, text: string, o: { submit?: boolean; secretOk: boolean }, s: AbortSignal): Promise<{ filled: number }>;
	/** Key presses into the focused field: printable ASCII only, as a US keyboard types it. */
	type(text: string, o: { secretOk: boolean }, s: AbortSignal): Promise<{ typed: number }>;
	press(k: AgentKey, s: AbortSignal): Promise<{ pressed: AgentKey }>;
	/** direction is the finger's; distance a share of the screen. clamped: the start or the end was moved inside SWIPE_MARGIN. */
	swipe(o: { from: Target; to?: Target; direction?: Direction; distance?: number; duration_ms?: number }, s: AbortSignal): Promise<{ swiped: true; clamped: boolean }>;
	/** down shows what is below; max: 10 with until, else 1. found: the ref of until's first match. */
	scroll(o: { direction: Direction; within?: Target; until?: Locator; max?: number }, s: AbortSignal): Promise<{ found: string | null; swipes: number }>;
	/** met: false when timeout_ms (ACTION_WAIT_MS) ran out. idle: settle()'s check, up to timeout_ms. */
	waitFor(o: { target?: Target; state?: "visible" | "hidden" | "enabled"; idle?: boolean; timeout_ms?: number }, s: AbortSignal): Promise<{ met: boolean; ms: number }>;
	/** Until no new picture for SETTLE_QUIET_MS, or SETTLE_MAX_MS at most; the ms it took. */
	settle(s: AbortSignal): Promise<number>;
	release(): void; // finger up, every held key up; safe at any time
}

/** A tap's and a key's time down, a swipe's time when none is given, and how often settle looks at the picture. */
const TAP_MS = 50, KEY_MS = 30, SWIPE_MS = 300, DRAW_EVERY_MS = 50;
/** A swipe's distance when none is given; a scroll's drag as a share of its list; a scroll's most swipes. */
const SWIPE_DISTANCE = 0.5, SCROLL_SHARE = 0.6, SCROLL_MAX = 10;
/** A drag shorter than the wheel's shortest swipe (a share of the screen) would be a tap. */
const DRAG_MIN = SWIPE_MIN_STEPS * WHEEL_SWIPE;
const LO = SWIPE_MARGIN, HI = 1 - SWIPE_MARGIN;
/** fill's tries when the tree changed between its read and the text. */
const FILL_TRIES = 3;

type Point = [number, number];
type Box = [number, number, number, number];
type PointTarget = { x: number; y: number; space?: "screenshot" | "screen" };
type NodeTarget = Exclude<Target, PointTarget>;
/** A node that can be acted on, in the tree it was read in; at is its point in the tree's pixels. */
interface Found { t: UiTree; n: UiNode; at: Point }

const linux = (code: string) => domCodeToLinux(code)!;
const SHIFT = linux("ShiftLeft"), ENTER = linux("Enter");
/** press's keys as Linux key codes; Back and Home as the page's own buttons send them. */
const KEYS: Readonly<Record<Exclude<AgentKey, "APPS">, number>> = {
	BACK: 158, HOME: 172, ENTER, TAB: linux("Tab"), DEL: linux("Backspace"), ESCAPE: linux("Escape"),
	DPAD_UP: linux("ArrowUp"), DPAD_DOWN: linux("ArrowDown"), DPAD_LEFT: linux("ArrowLeft"), DPAD_RIGHT: linux("ArrowRight"),
};
/** A US keyboard's characters, printable ASCII: the key, and whether Shift is held. */
const TYPED: ReadonlyMap<string, readonly [number, boolean]> = (() => {
	const m = new Map<string, readonly [number, boolean]>([[" ", [linux("Space"), false]]]);
	const add = (code: string, plain: string, shifted: string) => {
		m.set(plain, [linux(code), false]);
		m.set(shifted, [linux(code), true]);
	};
	[...")!@#$%^&*("].forEach((shifted, d) => add(`Digit${d}`, String(d), shifted));
	for (const k of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") add(`Key${k}`, k.toLowerCase(), k);
	const punctuation = [["Backquote", "`", "~"], ["Minus", "-", "_"], ["Equal", "=", "+"], ["BracketLeft", "[", "{"], ["BracketRight", "]", "}"],
		["Backslash", "\\", "|"], ["Semicolon", ";", ":"], ["Quote", "'", '"'], ["Comma", ",", "<"], ["Period", ".", ">"], ["Slash", "/", "?"]] as const;
	for (const [code, plain, shifted] of punctuation) add(code, plain, shifted);
	return m;
})();
/** The finger's way on the screen, in shares. */
const DIRS: Readonly<Record<Direction, Point>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** A tap's place: x and y from 0 to 1 over the screen's logical size, from its left and top edges. */
export type TapPlace = { x: number; y: number };
const taps = new Set<(p: TapPlace) => void>();
/** Calls cb with the place of each tap of the agent, as its finger goes down; returns the call that stops it. */
export function onTap(cb: (p: TapPlace) => void): () => void {
	taps.add(cb);
	return () => void taps.delete(cb);
}

const isPoint = (t: Target): t is PointTarget => !("ref" in t) && !("locator" in t);
const bad = (text: string) => new AgentError("bad_target", text);
const secret = () => new AgentError("password_field", "this is a password field: call ask_person with kind password, then act on the person's choice");
const label = (n: UiNode) => (n.name ? `${n.role} ${JSON.stringify(n.name)}` : n.role);
const band = (v: number) => Math.min(HI, Math.max(LO, v));
const same = (a: Point, b: Point) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
const inside = (b: Box, [x, y]: Point) => x >= b[0] && x < b[2] && y >= b[1] && y < b[3];

/** The part of the node's bounds on the screen. */
const onScreen = (t: UiTree, n: UiNode): Box => [Math.max(n.bounds[0], 0), Math.max(n.bounds[1], 0), Math.min(n.bounds[2], t.w), Math.min(n.bounds[3], t.h)];
function centre(t: UiTree, n: UiNode): Point {
	const [l, top, r, b] = onScreen(t, n);
	return [(l + r) / 2, (top + b) / 2];
}
/** A point of the tree's pixels as a share of the screen, touch.tablet's 0..1 (the tree's size is the logical display's). */
const share = (t: UiTree, [x, y]: Point): Point => [x / t.w, y / t.h];
/** A window drawn above the node's own (a lower o) lies over its point. */
const covered = (t: UiTree, n: UiNode, at: Point) => t.nodes.some((r) => r.parent < 0 && r.o < n.o && inside(r.bounds, at));
/** Why the node cannot be acted on at its point now, or "". */
const unfit = (t: UiTree, n: UiNode, at: Point) =>
	!n.visible ? "is off the screen: scroll to it" : !n.flags.enabled ? "is disabled: wait_for it to be enabled" :
	covered(t, n, at) ? "is under another window, such as a dialog or a menu: act on that first" : "";
/** What a scroll moves: the visible nodes, their words and their places. */
const shape = (t: UiTree) => JSON.stringify(t.nodes.filter((n) => n.visible).map((n) => [n.role, n.name, n.text, n.desc, n.bounds]));

export function agentAct(p: ActPhone, refs: Refs, clock: AgentClock): AgentAct {
	let finger = false;
	const held: number[] = [];

	const fingerUp = () => {
		if (!finger) return;
		finger = false;
		p.touch.finger(false);
	};
	const keyDown = (code: number) => {
		held.push(code);
		p.key(code, true);
	};
	const keyUp = (code: number) => {
		const i = held.lastIndexOf(code);
		if (i < 0) return;
		held.splice(i, 1);
		p.key(code, false);
	};

	/** The finger down at a share of the screen for ms, then up. */
	async function touchAt(at: Point, ms: number, s: AbortSignal): Promise<void> {
		s.throwIfAborted();
		p.touch.tablet(at[0], at[1]);
		finger = true;
		p.touch.finger(true);
		try {
			for (const cb of taps) cb({ x: at[0], y: at[1] });
			await clock.sleep(ms, s);
		} finally {
			fingerUp();
		}
	}

	/** The finger down at a, moved to b in even steps over ms, still for holdMs, then up. */
	async function drag(a: Point, b: Point, ms: number, holdMs: number, s: AbortSignal): Promise<void> {
		s.throwIfAborted();
		const steps = Math.max(1, Math.round(ms / SWIPE_MOVE_MS));
		p.touch.tablet(a[0], a[1]);
		finger = true;
		p.touch.finger(true);
		try {
			for (let i = 1; i <= steps; i++) {
				await clock.sleep(ms / steps, s);
				p.touch.tablet(a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps);
			}
			if (holdMs > 0) await clock.sleep(holdMs, s);
		} finally {
			fingerUp();
		}
	}

	/** One key, with Shift held around it when asked. */
	async function key(code: number, shift: boolean, s: AbortSignal): Promise<void> {
		s.throwIfAborted();
		if (shift) keyDown(SHIFT);
		try {
			keyDown(code);
			try {
				await clock.sleep(KEY_MS, s);
			} finally {
				keyUp(code);
			}
		} finally {
			if (shift) keyUp(SHIFT);
		}
	}

	/** Until no new picture for SETTLE_QUIET_MS, or max ms: whether it got quiet, and the ms it took. */
	async function quiet(max: number, s: AbortSignal): Promise<{ met: boolean; ms: number }> {
		const t0 = clock.now();
		let last = t0;
		for (;;) {
			const now = clock.now();
			if (p.draw() === true) last = now;
			const ms = now - t0, still = now - last;
			if (still >= SETTLE_QUIET_MS) return { met: true, ms };
			if (ms >= max) return { met: false, ms };
			await clock.sleep(Math.min(DRAW_EVERY_MS, SETTLE_QUIET_MS - still, max - ms), s);
		}
	}
	const settle = async (s: AbortSignal) => (await quiet(SETTLE_MAX_MS, s)).ms;

	/** The target's node once it can be acted on, reading the tree every TREE_EVERY_MS until `until`. */
	async function actionable(target: NodeTarget, s: AbortSignal, until = clock.now() + ACTION_WAIT_MS): Promise<Found> {
		for (;;) {
			const t = await p.tree(s);
			let why: AgentError;
			try {
				const n = refs.find(t, target);
				const at = centre(t, n);
				const not = unfit(t, n, at);
				if (!not) return { t, n, at };
				why = new AgentError("not_actionable", `${label(n)} ${not}`, { ref: refs.ref(t, n) });
			} catch (e) {
				if (!(e instanceof AgentError) || e.code !== "not_found") throw e;
				why = e;
			}
			const left = until - clock.now();
			if (left <= 0) throw why;
			await clock.sleep(Math.min(TREE_EVERY_MS, left), s);
		}
	}

	/** A point target as a share of the screen; t gives the screen's size for space "screen". */
	function shareOf(pt: PointTarget, t: UiTree | null): Point {
		const screen = pt.space === "screen";
		const size = screen ? t : p.shot();
		if (!size) throw bad('x and y are the last screenshot\'s pixels, and there is none yet: take a screenshot, or give space "screen"');
		if (!(pt.x >= 0 && pt.x < size.w && pt.y >= 0 && pt.y < size.h)) throw bad(`(${pt.x}, ${pt.y}) is off the ${screen ? "screen" : "screenshot"}, which is ${size.w}x${size.h}`);
		return [pt.x / size.w, pt.y / size.h];
	}
	const screenTree = (pt: PointTarget, s: AbortSignal) => (pt.space === "screen" ? p.tree(s) : Promise.resolve(null));

	/** Where a target is, as a share of the screen: an element once it can be acted on, or a point. */
	async function place(target: Target, s: AbortSignal): Promise<Point> {
		if (isPoint(target)) return shareOf(target, await screenTree(target, s));
		const f = await actionable(target, s);
		return share(f.t, f.at);
	}

	/** The text field under a point: that of the window drawn highest there. */
	async function fieldAt(pt: PointTarget, s: AbortSignal): Promise<Found> {
		const t = await p.tree(s);
		const [x, y] = shareOf(pt, t);
		const point: Point = [x * t.w, y * t.h];
		const n = t.nodes.filter((m) => m.visible && m.role === "textbox" && inside(m.bounds, point)).sort((a, b) => a.o - b.o)[0];
		if (!n) throw bad(`there is no text field at (${pt.x}, ${pt.y})`);
		const not = unfit(t, n, point);
		if (not) throw new AgentError("not_actionable", `${label(n)} ${not}`, { ref: refs.ref(t, n) });
		return { t, n, at: centre(t, n) };
	}

	/** The text field a target names, once it can be acted on; a password field needs the person's choice. */
	async function field(target: Target, secretOk: boolean, s: AbortSignal, until: number): Promise<Found> {
		const f = isPoint(target) ? await fieldAt(target, s) : await actionable(target, s, until);
		if (f.n.role !== "textbox") throw new AgentError("bad_target", `${label(f.n)} is no text field`, { ref: refs.ref(f.t, f.n) });
		if (f.n.flags.password && !secretOk) throw secret();
		return f;
	}

	return {
		async tap(target, o, s) {
			let to: Point, at: Point, tapped: string;
			if (isPoint(target)) {
				to = shareOf(target, await screenTree(target, s));
				at = [target.x, target.y];
				tapped = "point";
			} else {
				const f = await actionable(target, s);
				to = share(f.t, f.at);
				at = [Math.round(f.at[0]), Math.round(f.at[1])];
				tapped = refs.ref(f.t, f.n);
			}
			await touchAt(to, o.long ? LONG_PRESS_MS : TAP_MS, s);
			return { tapped, at, settled_ms: await settle(s) };
		},

		async fill(target, text, o, s) {
			const until = clock.now() + ACTION_WAIT_MS;
			let f = await field(target, o.secretOk, s, until);
			if (o.submit && !f.n.flags.focused) {
				// Enter goes to the focused view: the field gets the focus as a person's tap gives it.
				await touchAt(share(f.t, f.at), TAP_MS, s);
				await settle(s);
				f = await field(target, o.secretOk, s, until);
			}
			for (let tries = 1; ; tries++) {
				const r = await p.setText(f.t, f.n, text, s);
				if (r === "set") break;
				if (r === "refused") throw new AgentError("bad_target", `${label(f.n)} did not take the text: tap it and type`, { ref: refs.ref(f.t, f.n) });
				if (tries === FILL_TRIES) throw new AgentError("timeout", "the screen kept changing under the text field; try again");
				f = await field(target, o.secretOk, s, until);
			}
			if (o.submit) await key(ENTER, false, s);
			await settle(s);
			return { filled: [...text].length };
		},

		async type(text, o, s) {
			const keys = [...text].map((c, i) => {
				const k = TYPED.get(c);
				if (!k) throw bad(`character ${i + 1} is not on a US keyboard: type takes letters, digits, spaces and US keyboard punctuation; fill takes any text`);
				return k;
			});
			if (!o.secretOk && (await p.tree(s)).nodes.some((n) => n.flags.focused && n.flags.password)) throw secret();
			for (const [code, shift] of keys) await key(code, shift, s);
			await settle(s);
			return { typed: keys.length };
		},

		async press(k, s) {
			s.throwIfAborted();
			if (k === "APPS") await p.allApps(s);
			else if (Object.hasOwn(KEYS, k)) await key(KEYS[k], false, s);
			else throw bad("there is no such key");
			await settle(s);
			return { pressed: k };
		},

		async swipe(o, s) {
			const distance = o.distance ?? SWIPE_DISTANCE, ms = o.duration_ms ?? SWIPE_MS;
			const dir = o.direction && Object.hasOwn(DIRS, o.direction) ? DIRS[o.direction] : null;
			if (!o.to === !dir) throw bad("swipe takes to or a direction (up, down, left or right), one of them");
			if (!(distance > 0 && distance <= 1)) throw bad("distance is a part of the screen's size, from 0.1 to 0.9");
			if (!(ms >= 1 && ms <= 10_000)) throw bad("duration_ms is from 1 to 10000");
			const a = await place(o.from, s);
			const b: Point = o.to ? await place(o.to, s) : [a[0] + dir![0] * distance, a[1] + dir![1] * distance];
			const from: Point = [band(a[0]), band(a[1])], to: Point = [band(b[0]), band(b[1])];
			if (Math.hypot(to[0] - from[0], to[1] - from[1]) < DRAG_MIN) throw bad("that swipe has no room inside the screen's edges: start it further from the edge");
			await drag(from, to, ms, 0, s);
			await settle(s);
			return { swiped: true, clamped: !same(from, a) || !same(to, b) };
		},

		async scroll(o, s) {
			const max = o.max ?? (o.until ? SCROLL_MAX : 1);
			const dir = Object.hasOwn(DIRS, o.direction) ? DIRS[o.direction] : null;
			if (!dir) throw bad("direction is up, down, left or right");
			if (!(Number.isInteger(max) && max >= 1 && max <= SCROLL_MAX)) throw bad(`max is from 1 to ${SCROLL_MAX} swipes`);
			// The list's part of the screen in shares: the element's, else the whole screen around a point or its middle.
			let t: UiTree, mid: Point, size: Point = [1, 1];
			if (o.within && !isPoint(o.within)) {
				const f = await actionable(o.within, s);
				const [l, top, r, b] = onScreen(f.t, f.n);
				t = f.t;
				mid = share(t, f.at);
				size = [(r - l) / t.w, (b - top) / t.h];
			} else {
				t = await p.tree(s);
				mid = o.within ? shareOf(o.within, t) : [0.5, 0.5];
			}
			// The finger moves against the scroll: down shows what is below, so it goes up.
			const half = (k: 0 | 1) => (-dir[k] * Math.max(SCROLL_SHARE * size[k], 2 * DRAG_MIN)) / 2;
			const a: Point = [band(mid[0] - half(0)), band(mid[1] - half(1))], b: Point = [band(mid[0] + half(0)), band(mid[1] + half(1))];
			// until's first match (its nth with nth) that no other window lies over.
			const look = (tree: UiTree) => (o.until ? matches(tree, o.until).find((n) => !covered(tree, n, centre(tree, n))) : undefined);
			let hit = look(t);
			if (hit) return { found: refs.ref(t, hit), swipes: 0 };
			for (let i = 1; i <= max; i++) {
				const before = shape(t);
				// Still before the lift, so the list moves by the drag and does not fling.
				await drag(a, b, SWIPE_MS, SWIPE_HOLD_MS, s);
				await settle(s);
				t = await p.tree(s);
				hit = look(t);
				if (hit) return { found: refs.ref(t, hit), swipes: i };
				if (shape(t) === before) return { found: null, swipes: i };
			}
			return { found: null, swipes: max };
		},

		async waitFor(o, s) {
			const limit = o.timeout_ms ?? ACTION_WAIT_MS;
			if (!(limit >= 0)) throw bad("timeout_ms is 0 or more");
			if (o.idle) return quiet(limit, s);
			const target = o.target;
			if (!target || isPoint(target)) throw bad("wait_for takes a ref or a locator as its target, or idle: true");
			const state = o.state ?? "visible";
			const t0 = clock.now();
			for (;;) {
				const t = await p.tree(s);
				let n: UiNode | null = null;
				try {
					n = refs.find(t, target);
				} catch (e) {
					if (!(e instanceof AgentError) || (e.code !== "not_found" && e.code !== "stale_ref")) throw e;
				}
				const shown = n !== null && n.visible;
				const met = state === "hidden" ? !shown : shown && (state === "visible" || n!.flags.enabled);
				const ms = clock.now() - t0;
				if (met || ms >= limit) return { met, ms };
				await clock.sleep(Math.min(TREE_EVERY_MS, limit - ms), s);
			}
		},

		settle,

		release() {
			fingerUp();
			for (const code of held.slice().reverse()) keyUp(code);
		},
	};
}
