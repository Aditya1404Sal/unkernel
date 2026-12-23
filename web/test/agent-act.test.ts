// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the agent's acting (src/agent-act.ts) on a fake phone that records every touch and key call, and a
// fake clock. Every text is made up.
//
//   node --test web/test/agent-act.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { ACTION_WAIT_MS, LONG_PRESS_MS, SETTLE_MAX_MS, SETTLE_QUIET_MS, TREE_EVERY_MS, agentAct, type ActPhone } from "../src/agent-act.ts";
import type { AgentClock } from "../src/agent-clock.ts";
import { AgentError, type AgentCode } from "../src/agent-error.ts";
import { Refs, parseTree, type UiTree } from "../src/agent-tree.ts";
import { SWIPE_MARGIN } from "../src/android-input.ts";
import { F, LOGIN_TREE, ON, PERMISSION_TREE, TAP, treeLine, type Box, type LineNode } from "./agent-trees.ts";

const W = "android.widget.";
const SHIFT = 42, ENTER = 28, SPACE = 57;
const KEY_A = 30, KEY_B = 48, DIGIT_2 = 3;

/** A clock whose time moves only when every task waits on it; its sleeps wake in time order. */
function fakeClock() {
	let now = 0;
	const sleeping = new Set<{ at: number; wake(): void }>();
	const clock: AgentClock = {
		now: () => now,
		sleep: (ms, s) => new Promise<void>((resolve, reject) => {
			if (s?.aborted) return reject(s.reason);
			const z = { at: now + ms, wake: () => { s?.removeEventListener("abort", onAbort); resolve(); } };
			const onAbort = () => { sleeping.delete(z); reject(s!.reason); };
			s?.addEventListener("abort", onAbort, { once: true });
			sleeping.add(z);
		}),
	};
	const flush = async () => { for (let i = 0; i < 20; i++) await new Promise<void>((r) => setImmediate(r)); };
	/** Wakes the first sleeper due by end; false when none is. */
	const wake = (end: number) => {
		const next = [...sleeping].sort((a, b) => a.at - b.at)[0];
		if (!next || next.at > end) return false;
		sleeping.delete(next);
		now = Math.max(now, next.at);
		next.wake();
		return true;
	};
	return {
		clock,
		get now() { return now; },
		async advance(ms: number) {
			const end = now + ms;
			for (;;) {
				await flush();
				if (!wake(end)) break;
			}
			now = end;
			await flush();
		},
		/** Runs the clock until p settles. */
		async run<T>(p: Promise<T>): Promise<T> {
			let done = false;
			p.then(() => (done = true), () => (done = true));
			for (;;) {
				await flush();
				if (done || !wake(Infinity)) break;
			}
			assert.ok(done, "never settled");
			return p;
		},
	};
}

type Call = { e: "move"; x: number; y: number } | { e: "down" | "up" | "back" | "apps" } | { e: "key"; code: number; down: boolean };
type Ev = Call & { at: number };

/** A phone whose tree is the line `line()` gives now; every touch, key, tree read and setText is recorded. */
function fakePhone(c: ReturnType<typeof fakeClock>, line: () => string) {
	const h = {
		line,
		events: [] as Ev[],
		reads: [] as number[],
		texts: [] as Array<{ gen: number; index: number; text: string }>,
		/** setText's answers in turn; "set" after them. */
		answers: [] as Array<"set" | "stale" | "refused">,
		/** draw()'s answer at a time. */
		picture: (_at: number): boolean | null => false,
		shotSize: null as { w: number; h: number } | null,
		gen: 0,
		/** The events as words, in order: move, down, up, key 42 down. */
		get log() { return h.events.map((v) => (v.e === "key" ? `key ${v.code} ${v.down ? "down" : "up"}` : v.e)); },
		get moves() { return h.events.flatMap((v) => (v.e === "move" ? [[v.x, v.y] as [number, number]] : [])); },
	};
	const rec = (v: Call) => h.events.push({ at: c.now, ...v });
	const phone: ActPhone = {
		async tree(s) {
			s.throwIfAborted();
			h.reads.push(c.now);
			const raw = JSON.parse(h.line()) as Record<string, unknown>;
			return parseTree(JSON.stringify({ ...raw, gen: ++h.gen }));
		},
		async setText(t, n, text, s) {
			s.throwIfAborted();
			h.texts.push({ gen: t.gen, index: n.index, text });
			return h.answers.shift() ?? "set";
		},
		touch: {
			tablet: (x, y) => rec({ e: "move", x, y }),
			finger: (down) => rec({ e: down ? "down" : "up" }),
			back: () => rec({ e: "back" }),
		},
		key: (code, down) => rec({ e: "key", code, down }),
		draw: () => h.picture(c.now),
		shot: () => h.shotSize,
		async allApps(s) {
			s.throwIfAborted();
			rec({ e: "apps" });
		},
	};
	return Object.assign(h, { phone });
}

/** A fake phone and clock, and the acting on them; line may read the clock. */
function setup(line: string | ((c: ReturnType<typeof fakeClock>) => string)) {
	const c = fakeClock();
	const h = fakePhone(c, typeof line === "string" ? () => line : () => line(c));
	const refs = new Refs();
	const act = agentAct(h.phone, refs, c.clock);
	return { c, h, refs, act };
}

const signal = () => new AbortController().signal;
const frame: LineNode = { d: 0, c: W + "FrameLayout", b: [0, 0, 1080, 1920], f: ON };
const button = (t: string, b: Box, f: number = TAP, d = 1): LineNode => ({ d, c: W + "Button", t, b, f });
const screen = (kids: LineNode[], o: { w?: number; h?: number } = {}) => treeLine([{ ...frame, b: [0, 0, o.w ?? 1080, o.h ?? 1920] }, ...kids], o);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const close = (got: [number, number], want: [number, number]) => assert.ok(near(got[0], want[0]) && near(got[1], want[1]), `${got} is not ${want}`);

/** p must reject with this code; its error is returned for more checks. */
async function fails(c: ReturnType<typeof fakeClock>, p: Promise<unknown>, code: AgentCode): Promise<AgentError> {
	try {
		await c.run(p);
	} catch (e) {
		assert.ok(e instanceof AgentError, String(e));
		assert.equal(e.code, code, e.message);
		return e;
	}
	assert.fail(`no ${code}`);
}

test("act: a tap waits until the target is visible and enabled, reading the tree every 250 ms, up to 10 s", async () => {
	// Disabled until 1 s, then enabled.
	let { c, h, refs, act } = setup((k) => screen([button("Send", [100, 1500, 500, 1600], k.now < 1000 ? F.visible | F.click : TAP)]));
	const r = await c.run(act.tap({ locator: { role: "button", name: "Send" } }, {}, signal()));
	assert.deepEqual(h.reads.slice(0, 5), [0, 250, 500, 750, 1000]);
	assert.deepEqual(h.log, ["move", "down", "up"]);
	assert.equal(h.events[1]!.at, 1000);
	assert.deepEqual(r.at, [300, 1550]);

	// Off the screen until 500 ms, then scrolled into view.
	({ c, h, refs, act } = setup((k) => screen([button("Send", k.now < 500 ? [100, 2000, 500, 2100] : [100, 1500, 500, 1600])])));
	const send = refs.snapshot(parseTree(screen([button("Send", [100, 1500, 500, 1600])])), "interactive").nodes[0]!;
	await c.run(act.tap({ ref: send.ref }, {}, signal()));
	assert.equal(h.events.find((v) => v.e === "down")!.at, 500);

	// Never enabled: not_actionable at 10 s, after a read every 250 ms, and no finger.
	({ c, h, act } = setup(screen([button("Send", [100, 1500, 500, 1600], F.visible | F.click)])));
	const e = await fails(c, act.tap({ locator: { name: "Send" } }, {}, signal()), "not_actionable");
	assert.match(e.message, /disabled/);
	assert.equal(c.now, ACTION_WAIT_MS);
	assert.deepEqual(h.reads, Array.from({ length: ACTION_WAIT_MS / TREE_EVERY_MS + 1 }, (_, k) => k * TREE_EVERY_MS));
	assert.deepEqual(h.events, []);

	// Never there: not_found after the wait.
	({ c, h, act } = setup(screen([button("Send", [100, 1500, 500, 1600])])));
	await fails(c, act.tap({ locator: { name: "Cancel" } }, {}, signal()), "not_found");
	assert.equal(c.now, ACTION_WAIT_MS);
	assert.deepEqual(h.events, []);
});

test("act: a tap goes to the centre of the bounds over the tree's size, also when the tree's size is not the screen's", async () => {
	for (const [w, ht] of [[1080, 1920], [480, 854]] as const) {
		const { c, h, act } = setup(screen([button("Send", [40, 100, 200, 160]), button("Edge", [400, 800, 600, 900])], { w, h: ht }));
		const r = await c.run(act.tap({ locator: { name: "Send" } }, {}, signal()));
		close(h.moves[0]!, [120 / w, 130 / ht]);
		assert.deepEqual(r.at, [120, 130]);
		assert.deepEqual(h.log, ["move", "down", "up"]);
		// A node partly off the screen: the centre of its part on it.
		const edge = await c.run(act.tap({ locator: { name: "Edge" } }, {}, signal()));
		const x = (400 + Math.min(600, w)) / 2, y = (800 + Math.min(900, ht)) / 2;
		close(h.moves[1]!, [x / w, y / ht]);
		assert.deepEqual(edge.at, [Math.round(x), Math.round(y)]);
	}
	// A long press holds the finger LONG_PRESS_MS.
	const { c, h, act } = setup(screen([button("Send", [40, 100, 200, 160])]));
	const r = await c.run(act.tap({ locator: { name: "Send" } }, { long: true }, signal()));
	const [down, up] = [h.events.find((v) => v.e === "down")!, h.events.find((v) => v.e === "up")!];
	assert.equal(up.at - down.at, LONG_PRESS_MS);
	assert.match(r.tapped, /^e\d+$/);
});

test("act: a ref whose node moved is tapped where it is now; one that is gone answers stale_ref and no finger goes down", async () => {
	const rows = (names: string[], top = 200) => screen(names.map((t, k) => button(t, [0, top + 100 * k, 1080, top + 100 * k + 100])));
	let line = rows(["Wi-Fi", "Bluetooth", "VPN"]);
	const { c, h, refs, act } = setup(() => line);
	const snap = refs.snapshot(parseTree(line), "interactive");
	const vpn = snap.nodes.find((n) => n.name === "VPN")!;
	// A row came in above it and the list moved down.
	line = rows(["Mobile network", "Wi-Fi", "Bluetooth", "VPN"], 250);
	const r = await c.run(act.tap({ ref: vpn.ref }, {}, signal()));
	close(h.moves[0]!, [540 / 1080, 600 / 1920]);
	assert.equal(r.tapped, vpn.ref);
	// Gone, and another row took its place: stale_ref at once, no finger.
	h.events.length = 0;
	line = rows(["Wi-Fi", "Bluetooth", "Hotspot"]);
	const t0 = c.now;
	const e = await fails(c, act.tap({ ref: vpn.ref }, {}, signal()), "stale_ref");
	assert.deepEqual(e.data, { ref: vpn.ref });
	assert.equal(c.now, t0);
	assert.deepEqual(h.events, []);
});

test("act: an abort in mid swipe lifts the finger and sends no later move", async () => {
	const { c, h, act } = setup(screen([]));
	const ac = new AbortController(), why = new Error("stopped by the person");
	const swiping = act.swipe({ from: { x: 540, y: 1200, space: "screen" }, direction: "up", duration_ms: 300 }, ac.signal);
	await c.advance(100);
	assert.deepEqual(h.log.slice(0, 2), ["move", "down"]);
	const moved = h.moves.length;
	assert.ok(moved > 2 && !h.log.includes("up"), `${moved} moves`);
	ac.abort(why);
	await assert.rejects(c.run(swiping), (e) => e === why);
	assert.equal(h.log.at(-1), "up");
	assert.equal(h.log.filter((x) => x === "up").length, 1);
	await c.advance(1000);
	assert.equal(h.moves.length, moved);

	// release() lifts the finger at once; the abort after it sends nothing more.
	const ac2 = new AbortController();
	const again = act.swipe({ from: { x: 540, y: 1200, space: "screen" }, direction: "up" }, ac2.signal);
	await c.advance(50);
	const n = h.events.length;
	act.release();
	assert.equal(h.log.at(-1), "up");
	ac2.abort(why);
	await assert.rejects(c.run(again), (e) => e === why);
	assert.equal(h.events.length, n + 1);
	act.release();
	assert.equal(h.events.length, n + 1);
});

test("act: an abort in mid type lifts Shift and the key", async () => {
	const { c, h, act } = setup(screen([]));
	const ac = new AbortController(), why = new Error("stopped by the person");
	const typing = act.type("aB", { secretOk: true }, ac.signal);
	for (let i = 0; i < 100 && !h.log.includes(`key ${KEY_B} down`); i++) await c.advance(5);
	assert.deepEqual(h.log, [`key ${KEY_A} down`, `key ${KEY_A} up`, `key ${SHIFT} down`, `key ${KEY_B} down`]);
	ac.abort(why);
	await assert.rejects(c.run(typing), (e) => e === why);
	assert.deepEqual(h.log.slice(4), [`key ${KEY_B} up`, `key ${SHIFT} up`]);
	await c.advance(1000);
	assert.equal(h.events.length, 6);
	act.release();
	assert.equal(h.events.length, 6);
});

test("act: fill replaces the text, and submit presses Enter once", async () => {
	const { c, h, act } = setup(LOGIN_TREE);
	const email = parseTree(LOGIN_TREE).nodes.find((n) => n.name === "Email")!;
	assert.ok(email.flags.focused);
	const text = "mira.holt@lumen.example";
	const r = await c.run(act.fill({ locator: { role: "textbox", name: "Email" } }, text, { submit: true, secretOk: false }, signal()));
	assert.deepEqual(r, { filled: text.length });
	assert.deepEqual(h.texts, [{ gen: h.gen, index: email.index, text }]);
	assert.deepEqual(h.log, [`key ${ENTER} down`, `key ${ENTER} up`]);

	// A tree that changed since its read: the text goes again on a fresh one; no submit, no key.
	h.events.length = 0;
	h.texts.length = 0;
	h.answers = ["stale"];
	await c.run(act.fill({ locator: { role: "textbox", name: "Email" } }, "x", { secretOk: false }, signal()));
	assert.equal(h.texts.length, 2);
	assert.ok(h.texts[1]!.gen > h.texts[0]!.gen);
	assert.deepEqual(h.events, []);

	// A field without the focus is tapped first, so Enter reaches it.
	const unfocused = screen([{ d: 1, c: W + "EditText", n: "Search", b: [0, 100, 1080, 200], f: TAP | F.editable }]);
	const s2 = setup(unfocused);
	await s2.c.run(s2.act.fill({ locator: { name: "Search" } }, "maps", { submit: true, secretOk: false }, signal()));
	assert.deepEqual(s2.h.log, ["move", "down", "up", `key ${ENTER} down`, `key ${ENTER} up`]);
	assert.equal(s2.h.texts.length, 1);

	// Not a text field, or one that refuses the text: bad_target.
	await fails(c, act.fill({ locator: { role: "button", name: "Sign in", exact: true } }, "x", { secretOk: false }, signal()), "bad_target");
	h.answers = ["refused"];
	await fails(c, act.fill({ locator: { role: "textbox", name: "Email" } }, "x", { secretOk: false }, signal()), "bad_target");

	// A point on a field fills that field.
	h.texts.length = 0;
	h.shotSize = { w: 540, h: 960 };
	await c.run(act.fill({ x: 270, y: 462 }, "y", { secretOk: false }, signal()));
	assert.equal(h.texts[0]!.index, email.index);
	await fails(c, act.fill({ x: 270, y: 30 }, "y", { secretOk: false }, signal()), "bad_target");
});

test("act: fill and type into a password field without the person's choice answer password_field and send nothing", async () => {
	const { c, h, act } = setup(LOGIN_TREE);
	const secret = "made-up-pass-4";
	await fails(c, act.fill({ locator: { role: "textbox", name: "Password" } }, secret, { submit: true, secretOk: false }, signal()), "password_field");
	assert.deepEqual(h.texts, []);
	assert.deepEqual(h.events, []);

	// The password field has the focus: type answers password_field before a key.
	const focused = LOGIN_TREE.replace(`"f":${TAP | F.editable | F.focused}`, `"f":${TAP | F.editable}`).replace(`"f":${TAP | F.editable | F.password}`, `"f":${TAP | F.editable | F.password | F.focused}`);
	const s2 = setup(focused);
	const e = await fails(s2.c, s2.act.type(secret, { secretOk: false }, signal()), "password_field");
	assert.ok(!e.message.includes(secret));
	assert.deepEqual(s2.h.events, []);

	// With the person's choice both go.
	await c.run(act.fill({ locator: { role: "textbox", name: "Password" } }, secret, { secretOk: true }, signal()));
	assert.equal(h.texts.length, 1);
	const r = await s2.c.run(s2.act.type("ab", { secretOk: true }, signal()));
	assert.deepEqual(r, { typed: 2 });
});

test("act: type sends Shift for A and @, types a space, and refuses é with bad_target before the first key", async () => {
	const { c, h, act } = setup(screen([]));
	const r = await c.run(act.type("aA @", { secretOk: false }, signal()));
	assert.deepEqual(r, { typed: 4 });
	assert.deepEqual(h.log, [
		`key ${KEY_A} down`, `key ${KEY_A} up`,
		`key ${SHIFT} down`, `key ${KEY_A} down`, `key ${KEY_A} up`, `key ${SHIFT} up`,
		`key ${SPACE} down`, `key ${SPACE} up`,
		`key ${SHIFT} down`, `key ${DIGIT_2} down`, `key ${DIGIT_2} up`, `key ${SHIFT} up`,
	]);

	h.events.length = 0;
	const reads = h.reads.length;
	const e = await fails(c, act.type("abé", { secretOk: false }, signal()), "bad_target");
	assert.match(e.message, /fill/);
	assert.ok(!e.message.includes("é"));
	assert.equal(h.events.length, 0);
	assert.equal(h.reads.length, reads);
	for (const bad of ["\n", "\t", "€", "😀"]) await fails(c, act.type(bad, { secretOk: true }, signal()), "bad_target");

	// Every printable ASCII character is a key, each a press and a release.
	const all = Array.from({ length: 95 }, (_, k) => String.fromCharCode(32 + k)).join("");
	h.events.length = 0;
	assert.deepEqual(await c.run(act.type(all, { secretOk: true }, signal())), { typed: 95 });
	const shifted = '~!@#$%^&*()_+QWERTYUIOPASDFGHJKLZXCVBNM{}|:"<>?';
	assert.equal(h.log.filter((x) => x === `key ${SHIFT} down`).length, shifted.length);
	assert.equal(h.events.filter((v) => v.e === "key" && v.down).length, 95 + shifted.length);
});

test("act: settle ends 300 ms after the last new picture and after 3 s at most", async () => {
	const { c, h, act } = setup(screen([]));
	assert.equal(await c.run(act.settle(signal())), SETTLE_QUIET_MS);
	let t0 = c.now;
	h.picture = (at) => at - t0 <= 500;
	assert.equal(await c.run(act.settle(signal())), 500 + SETTLE_QUIET_MS);
	t0 = c.now;
	h.picture = () => true;
	assert.equal(await c.run(act.settle(signal())), SETTLE_MAX_MS);
	h.picture = () => null;
	assert.equal(await c.run(act.settle(signal())), SETTLE_QUIET_MS);
	// The answer after a tap is the settle's time.
	t0 = c.now;
	h.picture = (at) => at - t0 <= 200;
	const tapped = await c.run(act.tap({ x: 10, y: 10, space: "screen" }, {}, signal()));
	assert.ok(tapped.settled_ms >= SETTLE_QUIET_MS && tapped.settled_ms <= 200 + SETTLE_QUIET_MS, `${tapped.settled_ms}`);
	// wait_for idle is the settle check on its own, up to timeout_ms.
	h.picture = () => true;
	assert.deepEqual(await c.run(act.waitFor({ idle: true, timeout_ms: 5000 }, signal())), { met: false, ms: 5000 });
	h.picture = () => false;
	assert.deepEqual(await c.run(act.waitFor({ idle: true }, signal())), { met: true, ms: SETTLE_QUIET_MS });
});

/** A list of 40 rows, ten on the screen; each swipe moves it five rows, until its end. */
function list(c: ReturnType<typeof fakeClock>) {
	const h = { offset: 0, lastUp: -1 };
	const line = () => {
		const rows: LineNode[] = [];
		for (let k = 0; k < 40; k++) {
			const top = 200 + 150 * (k - h.offset);
			rows.push({ d: 2, c: W + "TextView", t: `Row ${k + 1}`, b: [0, top, 1080, top + 150], f: top >= 200 && top < 1700 ? ON | F.click : F.enabled });
		}
		return screen([{ d: 1, c: "androidx.recyclerview.widget.RecyclerView", b: [0, 200, 1080, 1700], f: ON | F.scroll, i: "com.example.app:id/rows" }, ...rows]);
	};
	return { h, line, c };
}

test("act: scroll stops at the locator, at an unmoved tree, or after max swipes", async () => {
	const make = () => {
		const c0 = fakeClock();
		const l = list(c0);
		const h = fakePhone(c0, l.line);
		const finger = h.phone.touch.finger;
		// Each lift that ends a drag moves the list five rows, up to its end (offset 30).
		h.phone.touch.finger = (down) => {
			finger(down);
			if (!down && h.moves.length > 1) l.h.offset = Math.min(30, l.h.offset + 5);
		};
		const refs = new Refs();
		return { c: c0, h, refs, act: agentAct(h.phone, refs, c0.clock), l };
	};

	// At the locator: Row 17 is on the screen after two swipes.
	let s = make();
	const r = await s.c.run(s.act.scroll({ direction: "down", within: { locator: { role: "list" } }, until: { name: "Row 17", exact: true } }, signal()));
	assert.equal(r.swipes, 2);
	assert.equal(s.refs.find(parseTree(s.l.line()), { ref: r.found! }).name, "Row 17");
	// Down shows what is below: the finger goes up, and stays inside the list's part of the screen.
	const ys = s.h.moves.map(([, y]) => y);
	assert.ok(ys[0]! > ys.at(-1)!);
	assert.ok(ys.every((y) => y >= 200 / 1920 && y <= 1700 / 1920), ys.join());
	// Already there: no swipe.
	assert.deepEqual(await s.c.run(s.act.scroll({ direction: "down", until: { name: "Row 17", exact: true } }, signal())), { found: r.found, swipes: 0 });

	// At an unmoved tree: the list ends after six swipes; the seventh moves nothing.
	s = make();
	assert.deepEqual(await s.c.run(s.act.scroll({ direction: "down", until: { name: "Row 99" }, max: 10 }, signal())), { found: null, swipes: 7 });

	// After max swipes; without until one swipe by default.
	s = make();
	assert.deepEqual(await s.c.run(s.act.scroll({ direction: "down", until: { name: "Row 40" }, max: 2 }, signal())), { found: null, swipes: 2 });
	s = make();
	assert.deepEqual(await s.c.run(s.act.scroll({ direction: "down" }, signal())), { found: null, swipes: 1 });
	assert.equal(s.l.h.offset, 5);
});

test("act: a swipe stays inside SWIPE_MARGIN of the edges, so it never pulls the shade or the app list", async () => {
	const lo = SWIPE_MARGIN, hi = 1 - SWIPE_MARGIN;
	const inside = (ps: Array<[number, number]>) => ps.every(([x, y]) => x >= lo - 1e-9 && x <= hi + 1e-9 && y >= lo - 1e-9 && y <= hi + 1e-9);
	const tree = screen([button("Top", [0, 0, 1080, 60]), button("Bottom", [0, 1860, 1080, 1920]), button("Left", [0, 900, 40, 1000]), button("Right", [1040, 900, 1080, 1000])]);
	const cases = [["Top", "down"], ["Bottom", "up"], ["Left", "right"], ["Right", "left"]] as const;
	for (const [name, direction] of cases) {
		const { c, h, act } = setup(tree);
		const r = await c.run(act.swipe({ from: { locator: { name } }, direction, distance: 0.5 }, signal()));
		assert.ok(inside(h.moves), `${name} ${direction}: ${h.moves.join(" ")}`);
		assert.equal(r.clamped, true, `${name} ${direction}`);
		assert.deepEqual([h.log[0], h.log[1], h.log.at(-1)], ["move", "down", "up"]);
	}
	// Towards the edge it starts on there is no room for a drag: bad_target, and no finger.
	for (const [name, direction] of [["Top", "up"], ["Bottom", "down"], ["Left", "left"]] as const) {
		const { c, h, act } = setup(tree);
		await fails(c, act.swipe({ from: { locator: { name } }, direction }, signal()), "bad_target");
		assert.deepEqual(h.events, []);
	}
	// A swipe to a target near an edge ends inside the margin too.
	const { c, h, act } = setup(tree);
	const r = await c.run(act.swipe({ from: { x: 540, y: 960, space: "screen" }, to: { locator: { name: "Bottom" } } }, signal()));
	assert.ok(inside(h.moves));
	assert.equal(r.clamped, true);
	close(h.moves.at(-1)!, [0.5, hi]);
	await fails(c, act.swipe({ from: { x: 540, y: 960, space: "screen" } }, signal()), "bad_target");
});

test("act: a swipe of distance 0.9 is cut to fit inside SWIPE_MARGIN and answers clamped", async () => {
	const { c, h, act } = setup(screen([]));
	const r = await c.run(act.swipe({ from: { x: 540, y: 1536, space: "screen" }, direction: "up", distance: 0.9 }, signal()));
	assert.deepEqual(r, { swiped: true, clamped: true });
	close(h.moves[0]!, [0.5, 0.8]);
	close(h.moves.at(-1)!, [0.5, SWIPE_MARGIN]);
	// One that fits is not cut.
	h.events.length = 0;
	const fits = await c.run(act.swipe({ from: { x: 540, y: 960, space: "screen" }, direction: "right", distance: 0.3 }, signal()));
	assert.deepEqual(fits, { swiped: true, clamped: false });
	close(h.moves.at(-1)!, [0.8, 0.5]);
});

test("act: coordinates in screenshot pixels map to the screen, and off the picture answer bad_target", async () => {
	const { c, h, act } = setup(screen([], { w: 480, h: 854 }));
	// No screenshot yet.
	await fails(c, act.tap({ x: 10, y: 10 }, {}, signal()), "bad_target");
	h.shotSize = { w: 540, h: 960 };
	const r = await c.run(act.tap({ x: 270, y: 240 }, {}, signal()));
	close(h.moves[0]!, [0.5, 0.25]);
	assert.deepEqual(r.at, [270, 240]);
	for (const [x, y] of [[540, 10], [10, 960], [-1, 10], [10, -0.5], [Number.NaN, 10]]) {
		h.events.length = 0;
		await fails(c, act.tap({ x: x!, y: y! }, {}, signal()), "bad_target");
		assert.deepEqual(h.events, []);
	}
	// The phone's own pixels are the tree's (the logical display's).
	h.events.length = 0;
	await c.run(act.tap({ x: 240, y: 427, space: "screen" }, {}, signal()));
	close(h.moves[0]!, [0.5, 0.5]);
	await fails(c, act.tap({ x: 480, y: 10, space: "screen" }, {}, signal()), "bad_target");
});

test("act: wait_for hidden is met when the node is gone; timeout answers met: false", async () => {
	const { c, h, act } = setup((k) => screen(k.now < 800 ? [{ d: 1, c: W + "TextView", t: "Loading", b: [0, 900, 1080, 1000], f: ON }] : []));
	assert.deepEqual(await c.run(act.waitFor({ target: { locator: { text: "Loading" } }, state: "hidden" }, signal())), { met: true, ms: 1000 });
	assert.deepEqual(h.reads, [0, 250, 500, 750, 1000]);

	const stays = setup(screen([{ d: 1, c: W + "TextView", t: "Loading", b: [0, 900, 1080, 1000], f: ON }, button("Next", [0, 1500, 1080, 1600], F.visible | F.click)]));
	const t0 = stays.c.now;
	assert.deepEqual(await stays.c.run(stays.act.waitFor({ target: { locator: { text: "Loading" } }, state: "hidden", timeout_ms: 2000 }, signal())), { met: false, ms: 2000 });
	assert.equal(stays.c.now - t0, 2000);
	// visible by default, and enabled.
	assert.deepEqual(await stays.c.run(stays.act.waitFor({ target: { locator: { text: "Loading" } } }, signal())), { met: true, ms: 0 });
	assert.deepEqual(await stays.c.run(stays.act.waitFor({ target: { locator: { name: "Next" } }, state: "enabled", timeout_ms: 500 }, signal())), { met: false, ms: 500 });
	// A ref whose node is gone is hidden.
	const refs = new Refs();
	const gone = agentAct(h.phone, refs, c.clock);
	const snap = refs.snapshot(parseTree(screen([{ d: 1, c: W + "TextView", t: "Loading", b: [0, 900, 1080, 1000], f: ON }])), "interactive");
	assert.deepEqual(await c.run(gone.waitFor({ target: { ref: snap.nodes[0]!.ref }, state: "hidden" }, signal())), { met: true, ms: 0 });
	await fails(c, act.waitFor({}, signal()), "bad_target");
});

test("act: a node whose point lies inside a higher window's bounds answers not_actionable and no finger goes down", async () => {
	const { c, h, act } = setup(PERMISSION_TREE);
	const t: UiTree = parseTree(PERMISSION_TREE);
	const photo = t.nodes.find((n) => n.desc === "Photo taken on 9 May")!;
	assert.equal(photo.o, 1);
	// Its point is inside the dialog's window, which is drawn above the app's.
	const e = await fails(c, act.tap({ locator: { desc: "Photo taken on 9 May" } }, {}, signal()), "not_actionable");
	assert.match(e.message, /window/);
	assert.match(String(e.data?.ref), /^e\d+$/);
	assert.deepEqual(h.events, []);
	await fails(c, act.swipe({ from: { locator: { desc: "Photo taken on 9 May" } }, direction: "up" }, signal()), "not_actionable");
	assert.deepEqual(h.events, []);
	// Outside the dialog the app's nodes are tapped; the dialog's own buttons too.
	await c.run(act.tap({ locator: { desc: "Take a photo" } }, {}, signal()));
	await c.run(act.tap({ locator: { name: "Don't allow" } }, {}, signal()));
	assert.deepEqual(h.log, ["move", "down", "up", "move", "down", "up"]);
});

test("act: press sends the key's press and release, and APPS opens the app list", async () => {
	const { c, h, act } = setup(screen([]));
	assert.deepEqual(await c.run(act.press("BACK", signal())), { pressed: "BACK" });
	assert.deepEqual(await c.run(act.press("ENTER", signal())), { pressed: "ENTER" });
	assert.deepEqual(await c.run(act.press("APPS", signal())), { pressed: "APPS" });
	assert.deepEqual(h.log, ["key 158 down", "key 158 up", `key ${ENTER} down`, `key ${ENTER} up`, "apps"]);
	const ac = new AbortController();
	ac.abort(new Error("stopped"));
	await assert.rejects(c.run(act.press("HOME", ac.signal)));
	await assert.rejects(c.run(act.tap({ x: 1, y: 1, space: "screen" }, {}, ac.signal)));
	assert.equal(h.events.length, 5);
});
