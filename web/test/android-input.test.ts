// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's touch input (src/android-input.ts) without a DOM or a kernel: what a press, a
// drag, a release, a cancel, a right click and the wheel on the screen become for Android's one-finger touchscreen
// (kwinput.touch=1), the wheel's step as a short swipe (wheelSwipe), and the finger that follows them (TouchScreen).
//
//   node --test web/test/android-input.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
	KEY_CAPSLOCK, SWIPE_HOLD_MS, SWIPE_MARGIN, SWIPE_MAX_STEPS, SWIPE_MIN_STEPS, ScreenKeys, TouchScreen, WHEEL_PIXELS, WHEEL_SWIPE, keyEvents, screenPoint, touchActions, wheelSwipe,
	type SwipeTimers, type TouchAction,
} from "../src/android-input.ts";
import { nativeSize, phoneHeight } from "../src/android-layout.ts";
import { RES, RES_ORDER } from "../src/wasmdroid-visit.ts";

/** The finger after the actions, as the page keeps it. */
function after(fingerDown: boolean, actions: TouchAction[]): boolean {
	for (const a of actions) if ("finger" in a) fingerDown = a.finger;
	return fingerDown;
}

test("a press, a move and a release are finger down, a position and finger up", () => {
	const down = touchActions({ kind: "down", x: 0.25, y: 0.5 }, { fingerDown: false });
	assert.deepEqual(down, [{ tablet: [0.25, 0.5] }, { finger: true }], "the position before the finger");
	assert.equal(after(false, down), true);
	assert.deepEqual(touchActions({ kind: "move", x: 0.3, y: 0.75 }, { fingerDown: true }), [{ tablet: [0.3, 0.75] }]);
	const up = touchActions({ kind: "up", x: 0.3, y: 0.75 }, { fingerDown: true });
	assert.deepEqual(up, [{ finger: false }]);
	assert.equal(after(true, up), false);
	// No finger, no hover: a touchscreen has no position without a finger, and a release then is nothing.
	assert.deepEqual(touchActions({ kind: "move", x: 0.4, y: 0.4 }, { fingerDown: false }), []);
	assert.deepEqual(touchActions({ kind: "up", x: 0.4, y: 0.4 }, { fingerDown: false }), []);
});

test("a cancel or a release outside the screen ends a held finger", () => {
	assert.deepEqual(touchActions({ kind: "cancel", x: 0.5, y: 0.5 }, { fingerDown: true }), [{ finger: false }]);
	assert.deepEqual(touchActions({ kind: "cancel", x: 0.5, y: 0.5 }, { fingerDown: false }), [], "nothing held, nothing to end");
	// Captured, a drag goes on past the edge: the finger stays on the edge, and the release out there lifts it.
	assert.deepEqual(touchActions({ kind: "move", x: 1.4, y: -0.2 }, { fingerDown: true }), [{ tablet: [1, 0] }]);
	assert.deepEqual(touchActions({ kind: "up", x: 1.4, y: -0.2 }, { fingerDown: true }), [{ finger: false }]);
	assert.deepEqual(touchActions({ kind: "up", x: -3, y: 2 }, { fingerDown: true }), [{ finger: false }]);
});

test("touch: a press at the drawn middle is 0.5, 0.5 at every size", () => {
	for (const r of RES_ORDER) {
		for (const dpr of [1, 2]) {
			// The canvas as the page draws it: the stage's largest rectangle of the size's ratio, at most its native size.
			const own = { w: RES[r].width, h: RES[r].height };
			const h = phoneHeight({ w: 900, h: 1400 }, nativeSize(own, dpr)), w = (h * own.w) / own.h;
			const box = { left: 37.5, top: 64, clientLeft: 0, clientTop: 0, clientWidth: w, clientHeight: h };
			const at = `${r}p at ${dpr}x (${w.toFixed(1)}x${h.toFixed(1)} CSS px)`;
			const mid = screenPoint({ clientX: box.left + w / 2, clientY: box.top + h / 2 }, box);
			assert.ok(Math.abs(mid.x - 0.5) < 1e-9 && Math.abs(mid.y - 0.5) < 1e-9, `${at}: ${JSON.stringify(mid)}`);
			assert.deepEqual(screenPoint({ clientX: box.left, clientY: box.top }, box), { x: 0, y: 0 }, at);
			const end = screenPoint({ clientX: box.left + w, clientY: box.top + h }, box);
			assert.ok(Math.abs(end.x - 1) < 1e-9 && Math.abs(end.y - 1) < 1e-9, at);
			assert.deepEqual(touchActions({ kind: "down", ...mid }, { fingerDown: false })[0], { tablet: [mid.x, mid.y] });
		}
	}
	// The border is left out, and a box of no size divides by 1.
	assert.deepEqual(screenPoint({ clientX: 12, clientY: 22 }, { left: 10, top: 20, clientLeft: 2, clientTop: 2, clientWidth: 100, clientHeight: 200 }), { x: 0, y: 0 });
	assert.deepEqual(screenPoint({ clientX: 5, clientY: 5 }, { left: 0, top: 0, clientLeft: 0, clientTop: 0, clientWidth: 0, clientHeight: 0 }), { x: 5, y: 5 });
});

test("right-click is BACK, never a finger", () => {
	for (const fingerDown of [false, true]) {
		const a = touchActions({ kind: "context", x: 0.5, y: 0.5 }, { fingerDown });
		assert.deepEqual(a, [{ key: "BACK" }]);
		assert.equal(after(fingerDown, a), fingerDown, "the finger is as it was");
	}
});

test("the wheel is a wheel step, not a finger", () => {
	assert.deepEqual(touchActions({ kind: "wheel", x: 0.5, y: 0.5, deltaY: -WHEEL_PIXELS }, { fingerDown: false }), [{ wheel: 1 }], "one notch towards the top: a step up");
	assert.deepEqual(touchActions({ kind: "wheel", x: 0.5, y: 0.5, deltaY: 4 }, { fingerDown: false }), [{ wheel: -4 / WHEEL_PIXELS }], "a trackpad's few pixels: that share of a step");
	assert.deepEqual(touchActions({ kind: "wheel", x: 0.5, y: 0.5, deltaY: 0 }, { fingerDown: false }), [], "sideways only: nothing");
	assert.deepEqual(touchActions({ kind: "wheel", x: 0.5, y: 0.5 }, { fingerDown: false }), []);
	const held = touchActions({ kind: "wheel", x: 0.5, y: 0.5, deltaY: 2 * WHEEL_PIXELS }, { fingerDown: true });
	assert.deepEqual(held, [{ wheel: -2 }]);
	assert.equal(after(true, held), true, "a held finger stays down");
});

test("a second down while a finger is down moves it, no second finger", () => {
	assert.deepEqual(touchActions({ kind: "down", x: 0.75, y: 0.125 }, { fingerDown: true }), [{ tablet: [0.75, 0.125] }]);
	assert.deepEqual(touchActions({ kind: "down", x: 2, y: -1 }, { fingerDown: false }), [{ tablet: [1, 0] }, { finger: true }], "clamped to the screen");
});

/** The finger's path in a swipe plan: [x, y] of each position, and whether the finger goes down first and up last. */
function path(plan: Array<{ ms: number; action: TouchAction }>) {
	const at = plan.filter((p) => "tablet" in p.action).map((p) => (p.action as { tablet: [number, number] }).tablet);
	const fingers = plan.filter((p) => "finger" in p.action).map((p) => (p.action as { finger: boolean }).finger);
	return { at, fingers, dy: at.at(-1)![1] - at[0]![1], dx: at.at(-1)![0] - at[0]![0] };
}

test("wheelSwipe: a wheel step is a short swipe the wheel's way, held still before the lift (no fling, no tap)", () => {
	const up = wheelSwipe(0.4, 0.5, 1);
	const p = path(up);
	assert.deepEqual(up.slice(0, 2), [{ ms: 0, action: { tablet: [0.4, 0.5] } }, { ms: 0, action: { finger: true } }], "down where the pointer is");
	assert.deepEqual(p.fingers, [true, false], "one finger, down then up");
	assert.ok(Math.abs(p.dy - WHEEL_SWIPE) < 1e-9 && p.dx === 0, `wheel up drags the content down: dy ${p.dy}`);
	assert.ok(Math.abs(path(wheelSwipe(0.4, 0.5, -1)).dy + WHEEL_SWIPE) < 1e-9, "wheel down drags it up");
	const times = up.map((x) => x.ms);
	assert.deepEqual(times, [...times].sort((a, b) => a - b), "in time order");
	const lastMove = up.filter((x) => "tablet" in x.action).at(-1)!.ms;
	assert.ok(up.at(-1)!.ms - lastMove >= SWIPE_HOLD_MS && SWIPE_HOLD_MS > 40, "held still past Android's 40 ms before the lift");
});

test("wheelSwipe: near an edge the swipe starts inside the margins and keeps its length; at most SWIPE_MAX_STEPS steps", () => {
	for (const [x, y, steps] of [[0.5, 0.97, 3], [0.01, 0.02, -2], [1, 0.5, 1], [0.5, 0.1, 2], [0.5, 0.9, -3]] as const) {
		const p = path(wheelSwipe(x, y, steps));
		for (const [px, py] of p.at) assert.ok(px >= SWIPE_MARGIN && px <= 1 - SWIPE_MARGIN && py >= SWIPE_MARGIN - 1e-9 && py <= 1 - SWIPE_MARGIN + 1e-9, `(${x}, ${y}, ${steps}): ${px}, ${py}`);
		assert.ok(Math.abs(p.dy - steps * WHEEL_SWIPE) < 1e-9, `(${x}, ${y}, ${steps}): length ${p.dy}`);
	}
	assert.ok(Math.abs(path(wheelSwipe(0.5, 0.5, 10)).dy - SWIPE_MAX_STEPS * WHEEL_SWIPE) < 1e-9);
	assert.ok(Math.abs(path(wheelSwipe(0.5, 0.5, -10)).dy + SWIPE_MAX_STEPS * WHEEL_SWIPE) < 1e-9);
	assert.ok(Math.abs(path(wheelSwipe(0.5, 0.5, 0.4)).dy - 0.4 * WHEEL_SWIPE) < 1e-9, "a share of a step: that share of the drag");
});

test("wheelSwipe: less than SWIPE_MIN_STEPS is no swipe at all, as a shorter one would be a tap", () => {
	assert.deepEqual(wheelSwipe(0.5, 0.5, SWIPE_MIN_STEPS / 2), []);
	assert.deepEqual(wheelSwipe(0.5, 0.5, -SWIPE_MIN_STEPS / 2), []);
	assert.ok(SWIPE_MIN_STEPS * WHEEL_SWIPE * 1280 > 16, "the shortest swipe is longer than Android's touch slop (16 px at 320 dpi)");
	assert.equal(path(wheelSwipe(0.5, 0.5, SWIPE_MIN_STEPS)).fingers.length, 2);
});


/** Timers on a clock of their own: run(ms) fires what is due within the next `ms`, in time order. */
function clock() {
	let now = 0, n = 0;
	const due: Array<{ at: number; id: number; f: () => void }> = [];
	const timers: SwipeTimers = {
		set: (f, ms) => {
			due.push({ at: now + ms, id: ++n, f });
			return n;
		},
		clear: (id) => {
			const i = due.findIndex((t) => t.id === id);
			if (i >= 0) due.splice(i, 1);
		},
	};
	const run = (ms: number) => {
		const end = now + ms;
		for (;;) {
			due.sort((a, b) => a.at - b.at || a.id - b.id);
			if (!due.length || due[0]!.at > end) break;
			const t = due.shift()!;
			now = t.at;
			t.f();
		}
		now = end;
	};
	return { timers, run };
}

/** A TouchScreen whose device writes what it gets into `sent`: "at X Y" (two decimals), "down", "up", "BACK". */
function screen() {
	const sent: string[] = [];
	const { timers, run } = clock();
	const s = new TouchScreen({ tablet: (x, y) => sent.push(`at ${x.toFixed(2)} ${y.toFixed(2)}`), finger: (d) => sent.push(d ? "down" : "up"), back: () => sent.push("BACK") }, timers);
	const take = () => sent.splice(0);
	return { s, run, take };
}

test("TouchScreen: a press during a wheel step's swipe lifts the swipe's finger, then puts its own down", () => {
	const { s, run, take } = screen();
	s.input({ kind: "wheel", x: 0.5, y: 0.6, deltaY: WHEEL_PIXELS });
	run(40);
	assert.deepEqual(take(), ["at 0.50 0.60", "down", "at 0.50 0.57", "at 0.50 0.55"], "the swipe's finger is down and moving");
	s.input({ kind: "move", x: 0.9, y: 0.9 });
	assert.deepEqual(take(), [], "a move without a press does not drag the swipe's finger");
	s.input({ kind: "down", x: 0.3, y: 0.45 });
	assert.deepEqual(take(), ["up", "at 0.30 0.45", "down"], "the press is a finger of its own, not a drag of the swipe's");
	run(500);
	assert.deepEqual(take(), [], "the rest of the swipe is gone");
	s.input({ kind: "up", x: 0.3, y: 0.45 });
	assert.deepEqual(take(), ["up"]);
	assert.equal(s.fingerDown, false);
});

test("TouchScreen: wheel steps during a held press wait for no swipe, and its release drops them", () => {
	const { s, run, take } = screen();
	s.input({ kind: "down", x: 0.5, y: 0.5 });
	s.input({ kind: "wheel", x: 0.5, y: 0.5, deltaY: WHEEL_PIXELS });
	s.input({ kind: "wheel", x: 0.5, y: 0.5, deltaY: WHEEL_PIXELS });
	run(500);
	assert.deepEqual(take(), ["at 0.50 0.50", "down"], "no swipe while the finger is down");
	s.input({ kind: "up", x: 0.5, y: 0.5 });
	s.input({ kind: "wheel", x: 0.5, y: 0.5, deltaY: WHEEL_PIXELS / 10 });
	run(500);
	assert.deepEqual(take(), ["up"], "a tenth of a step after the release is no swipe: the two held steps are gone");
	s.input({ kind: "wheel", x: 0.5, y: 0.5, deltaY: WHEEL_PIXELS / 5 });
	run(500);
	assert.equal(take().filter((x) => x === "down").length, 1, "a quarter of a step in all is a swipe again");
});

test("TouchScreen: a Save ends a running swipe, and while it runs no press, right click or wheel step reaches Android", () => {
	const { s, run, take } = screen();
	s.input({ kind: "wheel", x: 0.5, y: 0.5, deltaY: WHEEL_PIXELS });
	s.saving = true;
	s.end();
	run(500);
	assert.deepEqual(take(), [], "a swipe still scheduled at the click never starts");
	s.saving = false;
	s.input({ kind: "wheel", x: 0.5, y: 0.5, deltaY: WHEEL_PIXELS });
	run(20);
	assert.equal(take().includes("down"), true);
	s.saving = true;
	s.end();
	assert.deepEqual(take(), ["up"], "a swipe running at the click is lifted at once");
	for (const kind of ["down", "move", "context", "wheel"] as const) s.input({ kind, x: 0.4, y: 0.4, deltaY: WHEEL_PIXELS });
	run(500);
	assert.deepEqual(take(), [], "nothing new while the Save runs");
	assert.equal(s.fingerDown, false);
	s.saving = false;
	s.input({ kind: "context", x: 0.4, y: 0.4 });
	assert.deepEqual(take(), ["BACK"], "after a refused save the screen works again");
});

// Caps Lock (keyEvents): Android's Caps Lock follows the computer's lock state, not the Caps Lock key's events.
const KEY_A = 30;
test("keyEvents: the Mac's Caps Lock on then off leaves Android's Caps Lock off", () => {
	const s = { guestCaps: false };
	assert.deepEqual(keyEvents(KEY_CAPSLOCK, true, true, s), [[KEY_CAPSLOCK, true], [KEY_CAPSLOCK, false]], "on: one press and release");
	assert.deepEqual(keyEvents(KEY_A, true, true, s), [[KEY_A, true]]);
	assert.deepEqual(keyEvents(KEY_A, false, true, s), [[KEY_A, false]]);
	assert.deepEqual(keyEvents(KEY_CAPSLOCK, false, false, s), [[KEY_CAPSLOCK, true], [KEY_CAPSLOCK, false]], "off (a keyup only): one press and release");
	assert.deepEqual(keyEvents(KEY_A, true, false, s), [[KEY_A, true]]);
	assert.equal(s.guestCaps, false);
});
test("keyEvents: a Caps Lock key's own press and release (Windows, Linux) toggle Android once", () => {
	const s = { guestCaps: false };
	assert.deepEqual(keyEvents(KEY_CAPSLOCK, true, true, s), [[KEY_CAPSLOCK, true], [KEY_CAPSLOCK, false]]);
	assert.deepEqual(keyEvents(KEY_CAPSLOCK, false, true, s), [], "its release sends nothing");
	assert.equal(s.guestCaps, true);
});
test("keyEvents: Caps Lock already on when the page opened turns Android's on before the first letter", () => {
	const s = { guestCaps: false };
	assert.deepEqual(keyEvents(KEY_A, true, true, s), [[KEY_CAPSLOCK, true], [KEY_CAPSLOCK, false], [KEY_A, true]]);
	assert.equal(s.guestCaps, true);
});
test("keyEvents: typing with Caps Lock off sends only the keys", () => {
	const s = { guestCaps: false };
	assert.deepEqual(keyEvents(KEY_A, true, false, s), [[KEY_A, true]]);
	assert.deepEqual(keyEvents(KEY_A, false, false, s), [[KEY_A, false]]);
});

// The page's held keys (ScreenKeys): a card that takes the focus while a key is down on the phone.
const KEY_LEFTSHIFT = 42;
test("keys: a key held as the screen loses the focus goes up then, as its keyup goes elsewhere; the finger stays", () => {
	const sent: Array<[number, boolean]> = [];
	const keys = new ScreenKeys((code, down) => void sent.push([code, down]));
	keys.key(KEY_LEFTSHIFT, true);
	keys.key(KEY_A, true);
	keys.key(KEY_A, false);
	keys.key(KEY_A, true);
	// A card comes up: the screen's blur. A held key's keyup would reach the card, not the phone.
	keys.blur();
	assert.deepEqual(sent.splice(0), [[KEY_LEFTSHIFT, true], [KEY_A, true], [KEY_A, false], [KEY_A, true], [KEY_LEFTSHIFT, false], [KEY_A, false]]);
	keys.blur();
	assert.deepEqual(sent, [], "nothing held: nothing more");
	// android.ts sends the screen's keys through it, and its blur releases them; the window's blur keeps releasing all.
	const main = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(main, /const held = new ScreenKeys\(\(c, d\) => void vm\.evdev\?\.key\(c, d\)\);/);
	assert.match(main, /for \(const \[c, d\] of keyEvents\(code, down, e\.getModifierState\("CapsLock"\), keys\)\) held\.key\(c, d\);/);
	assert.match(main, /canvas\.addEventListener\("blur", \(\) => held\.blur\(\)\);/);
	assert.match(main, /window\.addEventListener\("blur", releaseAll\);/);
	assert.ok(!/vm\.evdev\?\.key\(c, d\);\n\t\};/.test(main), "no key goes past it");
});

// The screen's keys as android.ts's onKey takes them (pinned below): the page keeps its own (`page`: commands.ts
// pageKeyOf), the rest go through ScreenKeys to Android.
const KEY_LEFTCTRL = 29, KEY_S = 31, KEY_K = 37, KEY_C = 46, KEY_SLASH = 53, KEY_LEFTMETA = 125;
function screenKeys() {
	const sent: Array<[number, boolean]> = [];
	const keys = new ScreenKeys((code, down) => void sent.push([code, down]));
	const on = (code: number, down: boolean, page = false) => {
		if (!keys.kept(code, down, page)) keys.key(code, down);
	};
	return { sent, keys, on, take: () => sent.splice(0) };
}

test("keys: a key Android has down goes up there when its release comes with Ctrl or ⌘ (S down, the modifier, S up)", () => {
	for (const [mod, name] of [[KEY_LEFTCTRL, "Ctrl"], [KEY_LEFTMETA, "⌘"]] as const) {
		const { keys, on, take } = screenKeys();
		on(KEY_S, true);
		on(mod, true);
		// S's keyup carries the modifier: pageKeyOf reads it as Ctrl+S or ⌘S, but Android has S down.
		on(KEY_S, false, true);
		on(mod, false);
		assert.deepEqual(take(), [[KEY_S, true], [mod, true], [KEY_S, false], [mod, false]], `${name}: Android's order as before, S not held`);
		keys.blur();
		assert.deepEqual(take(), [], `${name}: nothing left down`);
	}
	// android.ts: the page's keys are kept from Android through ScreenKeys' kept, on the keydown and the keyup.
	const main = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(main, /const onKey = \(down: boolean\) => \(e: KeyboardEvent\) => \{\n\t\tif \(document\.activeElement !== canvas\) return;\n\t\tconst code = domCodeToLinux\(e\.code\);\n(?:\t\t\/\/ .*\n)*\t\tif \(code === undefined \|\| held\.kept\(code, down, !!pageKeyOf\(e\)\)\) return;\n/);
});

test("keys: ⌘ on the screen waits for the next key that goes to Android: ⌘C a chord as before, a lone ⌘ one tap, ⌘S, ⌘K and ⌘/ no ⌘", () => {
	const { on, take } = screenKeys();
	// A lone tap: nothing at the press, down and up at the release.
	on(KEY_LEFTMETA, true);
	assert.deepEqual(take(), [], "held back");
	on(KEY_LEFTMETA, false);
	assert.deepEqual(take(), [[KEY_LEFTMETA, true], [KEY_LEFTMETA, false]], "one tap");
	// ⌘C: ⌘ goes down with C, then all as typed; a second C in the same hold sends no second ⌘.
	on(KEY_LEFTMETA, true);
	on(KEY_C, true);
	on(KEY_C, false);
	on(KEY_C, true);
	on(KEY_C, false);
	on(KEY_LEFTMETA, false);
	assert.deepEqual(take(), [[KEY_LEFTMETA, true], [KEY_C, true], [KEY_C, false], [KEY_C, true], [KEY_C, false], [KEY_LEFTMETA, false]], "⌘C");
	// ⌘S, ⌘K, ⌘/: the page's; Android gets no ⌘ (no lone tap either), nor the key.
	for (const key of [KEY_S, KEY_K, KEY_SLASH]) {
		on(KEY_LEFTMETA, true);
		on(key, true, true);
		on(key, false, true);
		on(KEY_LEFTMETA, false);
		assert.deepEqual(take(), [], `⌘ with ${key}`);
	}
	// ⌘S, then C in the same hold: ⌘ goes down with C.
	on(KEY_LEFTMETA, true);
	on(KEY_S, true, true);
	on(KEY_S, false, true);
	on(KEY_C, true);
	on(KEY_C, false);
	on(KEY_LEFTMETA, false);
	assert.deepEqual(take(), [[KEY_LEFTMETA, true], [KEY_C, true], [KEY_C, false], [KEY_LEFTMETA, false]], "⌘S then ⌘C");
	// After a page key, the next lone ⌘ is a tap again; Ctrl is not held back.
	on(KEY_LEFTMETA, true);
	on(KEY_LEFTMETA, false);
	on(KEY_LEFTCTRL, true);
	assert.deepEqual(take(), [[KEY_LEFTMETA, true], [KEY_LEFTMETA, false], [KEY_LEFTCTRL, true]]);
});

/** The keys Android holds down after `sent` (each key's last event). */
const heldIn = (sent: ReadonlyArray<[number, boolean]>) => [...new Map(sent).entries()].filter(([, down]) => down).map(([code]) => code);

test("keys: a page key on the screen lets go of every key Android has down, and a held-back ⌘ stays back", () => {
	// Shift first or ⌘ first (⌘⇧S), and Ctrl+S on any computer: Android is left holding nothing and gets no ⌘.
	const orders: Array<[string, Array<[number, boolean, boolean?]>]> = [
		["Shift, ⌘, S", [[KEY_LEFTSHIFT, true], [KEY_LEFTMETA, true], [KEY_S, true, true], [KEY_S, false, true], [KEY_LEFTSHIFT, false], [KEY_LEFTMETA, false]]],
		["⌘, Shift, S", [[KEY_LEFTMETA, true], [KEY_LEFTSHIFT, true], [KEY_S, true, true], [KEY_S, false, true], [KEY_LEFTSHIFT, false], [KEY_LEFTMETA, false]]],
		["Ctrl, S", [[KEY_LEFTCTRL, true], [KEY_S, true, true], [KEY_S, false, true], [KEY_LEFTCTRL, false]]],
	];
	for (const [name, keys] of orders) {
		const { on, sent } = screenKeys();
		let atPage: number[] | null = null;
		for (const [code, down, page] of keys) {
			on(code, down, page);
			if (page && down) atPage = heldIn(sent);
		}
		assert.deepEqual(atPage, [], `${name}: nothing held in Android once the page took S`);
		assert.deepEqual(heldIn(sent), [], `${name}: nothing held at the end`);
		assert.ok(!sent.some(([c]) => c === KEY_LEFTMETA), `${name}: no ⌘`);
	}
	// ⌘C is still a chord, and ⌘⇧C too (⌘ goes down with C, not with Shift).
	const chord = screenKeys();
	for (const [code, down] of [[KEY_LEFTMETA, true], [KEY_C, true], [KEY_C, false], [KEY_LEFTMETA, false]] as const) chord.on(code, down);
	assert.deepEqual(chord.take(), [[KEY_LEFTMETA, true], [KEY_C, true], [KEY_C, false], [KEY_LEFTMETA, false]]);
	for (const [code, down] of [[KEY_LEFTMETA, true], [KEY_LEFTSHIFT, true], [KEY_C, true], [KEY_C, false], [KEY_LEFTSHIFT, false], [KEY_LEFTMETA, false]] as const) chord.on(code, down);
	assert.deepEqual(chord.take(), [[KEY_LEFTSHIFT, true], [KEY_LEFTMETA, true], [KEY_C, true], [KEY_C, false], [KEY_LEFTSHIFT, false], [KEY_LEFTMETA, false]]);
	// ⌘ and Shift pressed and let go with no key between: no lone ⌘ tap (All apps), as Shift came in the hold.
	for (const [code, down] of [[KEY_LEFTMETA, true], [KEY_LEFTSHIFT, true], [KEY_LEFTMETA, false], [KEY_LEFTSHIFT, false]] as const) chord.on(code, down);
	assert.deepEqual(chord.take(), [[KEY_LEFTSHIFT, true], [KEY_LEFTSHIFT, false]]);
	for (const [code, down] of [[KEY_LEFTMETA, true], [KEY_LEFTSHIFT, true], [KEY_LEFTSHIFT, false], [KEY_LEFTMETA, false]] as const) chord.on(code, down);
	assert.deepEqual(chord.take(), [[KEY_LEFTSHIFT, true], [KEY_LEFTSHIFT, false]]);
	// A key held before the page key (S, then ⌘, then S's repeat): it goes up in Android at the page key.
	const held = screenKeys();
	held.on(KEY_S, true);
	held.on(KEY_LEFTMETA, true);
	held.on(KEY_S, true, true);
	assert.deepEqual(held.take(), [[KEY_S, true], [KEY_S, false]]);
	held.on(KEY_S, false, true);
	held.on(KEY_LEFTMETA, false);
	assert.deepEqual(held.take(), [], "its own release then goes nowhere, and ⌘ is no tap");
	// ⌘ that went down with C, then ⌘S in the same hold: ⌘ goes up and is held back again, so C after it is ⌘C.
	const again = screenKeys();
	for (const [code, down, page] of [[KEY_LEFTMETA, true], [KEY_C, true], [KEY_C, false], [KEY_S, true, true], [KEY_S, false, true]] as const) again.on(code, down, page);
	assert.deepEqual(again.take(), [[KEY_LEFTMETA, true], [KEY_C, true], [KEY_C, false], [KEY_LEFTMETA, false]]);
	again.on(KEY_C, true);
	again.on(KEY_C, false);
	again.on(KEY_LEFTMETA, false);
	assert.deepEqual(again.take(), [[KEY_LEFTMETA, true], [KEY_C, true], [KEY_C, false], [KEY_LEFTMETA, false]]);
});

test("keys: a blur while ⌘ is held back sends nothing for it; a ⌘ that went with a key goes up", () => {
	const { keys, on, take } = screenKeys();
	on(KEY_LEFTMETA, true);
	keys.blur();
	assert.deepEqual(take(), [], "a lone ⌘ held back: nothing");
	// ⌘K: the command list takes the focus (the screen's blur); its keyups go to the list.
	on(KEY_LEFTMETA, true);
	on(KEY_K, true, true);
	keys.blur();
	assert.deepEqual(take(), [], "⌘K");
	// Back on the screen: a lone ⌘ is one tap, as before.
	on(KEY_LEFTMETA, true);
	on(KEY_LEFTMETA, false);
	assert.deepEqual(take(), [[KEY_LEFTMETA, true], [KEY_LEFTMETA, false]]);
	// ⌘ held with C: the blur lets both go, as any key Android has down.
	on(KEY_LEFTMETA, true);
	on(KEY_C, true);
	keys.blur();
	assert.deepEqual(take(), [[KEY_LEFTMETA, true], [KEY_C, true], [KEY_LEFTMETA, false], [KEY_C, false]]);
});

test("keys: while a Save runs, a held-back ⌘'s release sends nothing and a key Android has down still goes up", () => {
	const { keys, on, take } = screenKeys();
	on(KEY_S, true);
	on(KEY_LEFTMETA, true);
	take();
	// The Save's path in onKey: releases only (pinned below).
	keys.release(KEY_LEFTMETA);
	keys.release(KEY_S);
	assert.deepEqual(take(), [[KEY_S, false]], "no ⌘ tap is a press during a Save");
	// S let go before ⌘: S goes up alone, and a held-back ⌘ goes no press with it.
	on(KEY_S, true);
	on(KEY_LEFTMETA, true);
	take();
	keys.release(KEY_S);
	keys.release(KEY_LEFTMETA);
	assert.deepEqual(take(), [[KEY_S, false]], "no ⌘ down during a Save");
	const main = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(main, /if \(touch\.saving\) \{\n\t\t\tif \(!down && code !== KEY_CAPSLOCK\) held\.release\(code\);\n\t\t\treturn;\n\t\t\}/);
});

test("keys: on #fb only the three page shortcuts are kept from Android", async () => {
	const { androidUi } = await import("../src/android-ui.ts");
	const { pageKeyOf } = await import("../src/commands.ts");
	const { fakeAt } = await import("./fake-element.ts");
	const fb = fakeAt("html", "body", "div#android", "div#android-stage.b-stage", "main#left", "div.android-screen", "canvas#fb") as unknown as EventTarget;
	const on = (key: string, m: { meta?: boolean; ctrl?: boolean } = {}) => pageKeyOf({ key, metaKey: !!m.meta, ctrlKey: !!m.ctrl, isComposing: false, target: fb });
	for (const phase of ["phone", "landing"] as const) {
		androidUi.set({ phase });
		// ⌘S/Ctrl+S, ⌘K/Ctrl+K and ⌘//Ctrl+/ are the page's on every computer.
		assert.deepEqual([on("s", { meta: true }), on("s", { ctrl: true }), on("k", { meta: true }), on("K", { ctrl: true }), on("/", { meta: true }), on("/", { ctrl: true })],
			["save", "save", "commands", "commands", "keys", "keys"], phase);
		// Everything else reaches Android as today: Esc (Back), Enter, letters, and the other ⌘ and Ctrl keys.
		const android: Array<[string, { meta?: boolean; ctrl?: boolean }?]> = [
			["Escape"], ["Enter"], ["s"], ["k"], ["/"], ["a", { ctrl: true }], ["c", { meta: true }], ["v", { ctrl: true }], ["z", { ctrl: true }],
			["Meta", { meta: true }], ["Control", { ctrl: true }], ["Enter", { meta: true }], ["Backspace"], ["ArrowLeft"], ["F5"],
		];
		for (const [key, m] of android) assert.equal(on(key, m), null, `${phase}: ${key} ${JSON.stringify(m ?? {})}`);
	}
	// A key typed while an IME composes is the IME's.
	assert.equal(pageKeyOf({ key: "s", metaKey: true, ctrlKey: false, isComposing: true, target: fb }), null);
	androidUi.set({ phase: "landing" });
	// android.ts: the page's keys from the load on (beside the forward to Android), and the forward leaves them out:
	// their keydown, and their keyup unless Android has that key down (ScreenKeys kept, the tests above).
	const main = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(main, /\ndocument\.addEventListener\("keydown", pageKeyDown\);\n/);
	assert.match(main, /\t\tif \(code === undefined \|\| held\.kept\(code, down, !!pageKeyOf\(e\)\)\) return;\n/);
	assert.ok(main.indexOf('document.addEventListener("keydown", pageKeyDown);') < main.indexOf("function inputs(vm: KernelHandle)"), "registered before any machine runs");
});
