// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the side and bottom panels' sizes in the android page's store (src/android-ui.ts): the sizes kept in
// localStorage, read once at load and clamped to the window at each layout pass (setLayout), set by uiPanelW and
// uiBottomH, forgotten by resetPanelSizes, and a browser that refuses storage. Each test loads its own store (the
// module at its own URL), with the storage it stubs in place first.
//
//   node --test web/test/panel-size.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { BOTTOM_H_KEY, LEGAL_H, NAV_H, PANEL_W_KEY, RAIL_W, STAGE_MIN_W, STAGE_PAD, STATUS_H, TOP_H, chooseBench } from "../src/android-layout.ts";

type Ui = typeof import("../src/android-ui.ts");
const S = { w: 1080, h: 1920 };

/** A Storage over a Map, with the calls it got. */
function mapStorage(init: Record<string, string> = {}) {
	const m = new Map(Object.entries(init)), calls: string[] = [];
	return {
		m, calls,
		getItem: (k: string) => m.get(k) ?? null,
		setItem: (k: string, v: string) => void (calls.push(`set ${k}=${v}`), m.set(k, v)),
		removeItem: (k: string) => void (calls.push(`remove ${k}`), m.delete(k)),
	};
}

/** `localStorage` as `desc` while the test runs, then as it was. */
function stubStorage(t: { after(f: () => void): void }, desc: PropertyDescriptor) {
	const was = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
	Object.defineProperty(globalThis, "localStorage", { configurable: true, ...desc });
	t.after(() => (was ? Object.defineProperty(globalThis, "localStorage", was) : void delete (globalThis as Record<string, unknown>).localStorage));
}

/** A store of its own: android-ui.ts loaded again at its own URL, so it reads the stubbed storage at its load. */
const freshUi = (name: string): Promise<Ui> => import(new URL(`../src/android-ui.ts?${name}`, import.meta.url).href) as Promise<Ui>;
const sizes = (ui: Ui) => [ui.androidUi.get().bench.panelW, ui.androidUi.get().bench.bottomH];
const open = (ui: Ui) => ui.androidUi.set((s) => ({ bench: { ...s.bench, panel: "phones", bottomOpen: true } }));

test("clamps a remembered size to a small window", async (t) => {
	const local = mapStorage({ [PANEL_W_KEY]: "480", [BOTTOM_H_KEY]: "800" });
	stubStorage(t, { writable: true, value: local });
	const ui = await freshUi("small-window");
	assert.deepEqual(sizes(ui), [null, null], "no window before the first layout pass");
	open(ui);
	// 1024 x 700: 480 px leaves the stage 480 (at least 360); 632 px between the bars, 70 % of it 442.
	ui.setLayout({ w: 1024, h: 700 }, S);
	assert.equal(ui.androidUi.get().layout, "wide");
	assert.deepEqual(sizes(ui), [480, 442]);
	// The phone still fits: the bars, the stage's padding, the keys, the legal line and the bottom panel round it.
	const { phone } = chooseBench({ w: 1024, h: 700 }, S, { panel: true, bottomOpen: true, panelW: 480, bottomH: 442 });
	assert.ok(phone.h > 0 && TOP_H + 2 * STAGE_PAD + phone.h + NAV_H + LEGAL_H + 442 + STATUS_H <= 700, `${phone.h}`);
	// 900 px wide: the panel gives way to the stage's 360 px.
	ui.setLayout({ w: 900, h: 700 }, S);
	assert.deepEqual(sizes(ui), [900 - RAIL_W - STAGE_MIN_W, 442]);
	// A kept value that is not a size is none.
	local.m.set(PANEL_W_KEY, "wide");
	local.m.set(BOTTOM_H_KEY, "");
	const odd = await freshUi("odd-values");
	odd.setLayout({ w: 1440, h: 900 }, S);
	assert.deepEqual(sizes(odd), [null, null]);
});

test("re-clamps on a smaller window", async (t) => {
	const local = mapStorage();
	stubStorage(t, { writable: true, value: local });
	const ui = await freshUi("smaller-window");
	open(ui);
	ui.setLayout({ w: 1440, h: 900 }, S);
	ui.uiPanelW(480);
	ui.uiBottomH(800);
	assert.deepEqual(sizes(ui), [480, 582], "clamped to the window it was set in");
	assert.deepEqual([local.m.get(PANEL_W_KEY), local.m.get(BOTTOM_H_KEY)], ["480", "582"], "kept");
	// The window shrinks: the stage keeps its 360 px, the bottom panel at most 70 % of 632.
	ui.setLayout({ w: 800, h: 700 }, S);
	assert.deepEqual(sizes(ui), [800 - 64 - 360, 442]);
	assert.equal(sizes(ui)[0], 376);
	ui.setLayout({ w: 900, h: 700 }, S);
	assert.equal(ui.androidUi.get().layout, "wide");
	assert.deepEqual(sizes(ui), [900 - RAIL_W - STAGE_MIN_W, 442]);
	// The kept sizes stay as set; a window that grows back gets them again.
	assert.deepEqual([local.m.get(PANEL_W_KEY), local.m.get(BOTTOM_H_KEY)], ["480", "582"]);
	ui.setLayout({ w: 1440, h: 900 }, S);
	assert.deepEqual(sizes(ui), [480, 582]);
});

test("a size set lays the page out again: the side panel's width picks push or overlay", async (t) => {
	stubStorage(t, { writable: true, value: mapStorage() });
	const ui = await freshUi("relayout");
	ui.androidUi.set((s) => ({ bench: { ...s.bench, panel: "phones" } }));
	ui.setLayout({ w: 950, h: 1000 }, S);
	assert.equal(ui.androidUi.get().bench.side, "push");
	ui.uiPanelW(400);
	assert.deepEqual([ui.androidUi.get().bench.panelW, ui.androidUi.get().bench.side], [400, "overlay"]);
	ui.uiPanelW(null);
	assert.deepEqual([ui.androidUi.get().bench.panelW, ui.androidUi.get().bench.side], [null, "push"]);
	// Set past a limit, it stops at the limit; the infinities are the limits (Home and End).
	ui.uiPanelW(100);
	ui.uiBottomH(10);
	assert.deepEqual(sizes(ui), [240, 120]);
	ui.uiPanelW(Infinity);
	ui.uiBottomH(Infinity);
	assert.deepEqual(sizes(ui), [480, Math.floor((1000 - 44 - 24) * 0.7)]);
	ui.uiPanelW(-Infinity);
	ui.uiBottomH(-Infinity);
	assert.deepEqual(sizes(ui), [240, 120]);
});

/** A browser that refuses storage: each call throws, or reading localStorage itself does. */
const refused = () => {
	throw new DOMException("refused", "SecurityError");
};

test("storage refused gives defaults", async (t) => {
	stubStorage(t, { writable: true, value: { getItem: refused, setItem: refused, removeItem: refused } });
	const ui = await freshUi("refused-calls");
	ui.setLayout({ w: 1440, h: 900 }, S);
	assert.deepEqual(sizes(ui), [null, null]);
	assert.doesNotThrow(() => ui.uiPanelW(400));
	assert.doesNotThrow(() => ui.uiBottomH(300));
	assert.deepEqual(sizes(ui), [400, 300], "the sizes hold for this visit");
	assert.doesNotThrow(() => ui.resetPanelSizes());
	assert.deepEqual(sizes(ui), [null, null]);
	assert.equal(ui.androidUi.get().noStorage, false, "no NO_STORAGE card for a size");
});

test("storage refused gives defaults: even its getter throws", async (t) => {
	stubStorage(t, { get: refused });
	const none = await freshUi("refused-getter");
	none.setLayout({ w: 1440, h: 900 }, S);
	assert.deepEqual(sizes(none), [null, null]);
	assert.doesNotThrow(() => none.uiPanelW(400));
	assert.doesNotThrow(() => none.resetPanelSizes());
	assert.equal(none.androidUi.get().noStorage, false);
});

test("resetPanelSizes removes both keys and sets both null", async (t) => {
	const local = mapStorage({ [PANEL_W_KEY]: "400", [BOTTOM_H_KEY]: "300" });
	stubStorage(t, { writable: true, value: local });
	const ui = await freshUi("reset");
	open(ui);
	ui.setLayout({ w: 1440, h: 900 }, S);
	assert.deepEqual(sizes(ui), [400, 300]);
	local.calls.length = 0;
	ui.resetPanelSizes();
	assert.deepEqual(sizes(ui), [null, null]);
	assert.deepEqual(local.calls, [`remove ${PANEL_W_KEY}`, `remove ${BOTTOM_H_KEY}`]);
	assert.deepEqual([...local.m.keys()], []);
	// The page is laid out at today's sizes again, and the next pass keeps them.
	ui.setLayout({ w: 1440, h: 900 }, S);
	assert.deepEqual(sizes(ui), [null, null]);
	// uiPanelW(null) and uiBottomH(null) forget one each.
	ui.uiPanelW(320);
	ui.uiBottomH(200);
	ui.uiBottomH(null);
	assert.deepEqual(sizes(ui), [320, null]);
	assert.deepEqual(Object.fromEntries(local.m), { [PANEL_W_KEY]: "320" });
});

test("the keys: Delete everything forgets the sizes with the other choices", async () => {
	const { CHOICE_KEYS } = await import("../src/wasmdroid-delete.ts");
	assert.deepEqual([PANEL_W_KEY, BOTTOM_H_KEY], ["wasmdroid.panel-w", "wasmdroid.bottom-h"]);
	assert.ok(CHOICE_KEYS.includes(PANEL_W_KEY) && CHOICE_KEYS.includes(BOTTOM_H_KEY));
});
