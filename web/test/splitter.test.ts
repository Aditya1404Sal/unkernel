// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The handles that resize the side panel and the bottom panel (Splitter.tsx, on SidePanel.tsx's right edge and
// BottomPanel.tsx's top edge): a drag writes at most once a frame and ends on a release, a cancel, a lost capture or
// a mouse move with no button held; the arrow keys, Home, End, Enter and a double-click; the store's values they
// show; the phone layout has none.
//
//   node --test web/test/splitter.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { BOTTOM_MIN_H, PANEL_W_MIN } from "../src/android-layout.ts";
import { androidUi, setLayout } from "../src/android-ui.ts";
import { RESIZE_BOTTOM_LABEL, RESIZE_SIDE_LABEL } from "../src/wasmdroid-text.ts";
import { loadTsx } from "./load-tsx.ts";
import { find, runHooks } from "./run-hooks.ts";

type Props = { axis: "x" | "y"; value: number; min: number; max: number; label: string; hidden?: boolean; onChange(v: number): void; onReset(): void };
type Handlers = Record<string, (e: object) => void>;
const S = { w: 1080, h: 1920 };
const tsx = (name: string) => new URL(`../src/components/android/${name}`, import.meta.url);

/** A global for one test, set back after it. */
function stubGlobal(t: { after(f: () => void): void }, name: string, value: unknown) {
	const was = Object.getOwnPropertyDescriptor(globalThis, name);
	Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
	t.after(() => (was ? Object.defineProperty(globalThis, name, was) : void delete (globalThis as Record<string, unknown>)[name]));
}

/** Animation frames that run only when the test says (run()); cancelled ones never. */
function frames(t: { after(f: () => void): void }) {
	const queue = new Map<number, () => void>();
	let next = 0;
	stubGlobal(t, "requestAnimationFrame", (f: () => void) => (queue.set(++next, f), next));
	stubGlobal(t, "cancelAnimationFrame", (id: number) => void queue.delete(id));
	return {
		get pending() { return queue.size; },
		run() {
			const due = [...queue.values()];
			queue.clear();
			for (const f of due) f();
		},
	};
}

/** A handle on a wide page, drawn with no DOM: its element's handlers, its stand-in element (marks, capture) and #android's. */
async function handle(t: { after(f: () => void): void }, props: Partial<Props> = {}) {
	const { Splitter } = await loadTsx(tsx("Splitter.tsx")) as { Splitter: (p: Props) => ReactNode };
	const was = androidUi.get().layout;
	androidUi.set({ layout: "wide" });
	t.after(() => androidUi.set({ layout: was }));
	const changes: number[] = [];
	let resets = 0;
	const run = runHooks(Splitter, {
		axis: "x", value: 280, min: 240, max: 476, label: RESIZE_SIDE_LABEL,
		onChange: (v: number) => void changes.push(v), onReset: () => void resets++, ...props,
	});
	t.after(() => run.unmount());
	const page = { dataset: {} as Record<string, string> };
	const el = {
		dataset: {} as Record<string, string>, captured: [] as number[], released: [] as number[],
		setPointerCapture(id: number) { this.captured.push(id); },
		hasPointerCapture(id: number) { return this.captured.includes(id) && !this.released.includes(id); },
		releasePointerCapture(id: number) { this.released.push(id); },
		closest: (sel: string) => (sel === "#android" ? page : null),
	};
	const h = () => find(run.render(), (e) => e.props.role === "separator").props as unknown as Handlers & Record<string, unknown>;
	const ev = (x: number, y = 0, pointerId = 1) => ({ pointerId, button: 0, clientX: x, clientY: y, currentTarget: el, target: el });
	const key = (k: string, shiftKey = false) => {
		const e = { key: k, shiftKey, prevented: false, preventDefault() { e.prevented = true; } };
		h().onKeyDown!(e);
		return e;
	};
	return { h, ev, key, el, page, changes, resets: () => resets };
}

test("a drag on the x handle from 280 by 40 px sets 320; the pointer is captured on the press", async (t) => {
	const f = frames(t);
	const { h, ev, el, page, changes } = await handle(t);
	h().onPointerDown!(ev(100));
	assert.deepEqual(el.captured, [1]);
	assert.deepEqual([el.dataset.drag, page.dataset.drag], ["", "x"], "the handle and #android carry the drag's mark");
	h().onPointerMove!(ev(140));
	h().onPointerUp!(ev(140));
	assert.deepEqual(changes, [320], "the release writes the frame still pending");
	assert.equal(f.pending, 0);
	assert.deepEqual([el.dataset.drag, page.dataset.drag], [undefined, undefined]);
});

test("a drag writes at most once a frame, the latest place, and once more at its end", async (t) => {
	const f = frames(t);
	const { h, ev, changes } = await handle(t);
	h().onPointerDown!(ev(100));
	h().onPointerMove!(ev(110));
	h().onPointerMove!(ev(125));
	assert.deepEqual([changes, f.pending], [[], 1], "nothing before the frame, one frame asked");
	f.run();
	assert.deepEqual(changes, [305]);
	f.run();
	assert.deepEqual(changes, [305], "no move, no write");
	h().onPointerMove!(ev(130));
	f.run();
	h().onPointerMove!(ev(40));
	h().onPointerUp!(ev(40));
	assert.deepEqual(changes, [305, 310, 240], "from the press's value; a place past the limit gives the limit");
	f.run();
	assert.equal(changes.length, 3, "the release took the pending frame");
	// Another pointer (a second finger) is not the drag's; a press with another button starts none.
	h().onPointerDown!({ ...ev(100), button: 2 });
	h().onPointerMove!(ev(200));
	f.run();
	assert.equal(changes.length, 3);
	h().onPointerDown!(ev(100));
	h().onPointerMove!(ev(500, 0, 2));
	h().onPointerUp!(ev(500, 0, 2));
	f.run();
	assert.equal(changes.length, 3, "a second pointer moves nothing");
	h().onPointerUp!(ev(100));
});

test("a cancelled drag ends cleanly", async (t) => {
	const f = frames(t);
	for (const end of ["onPointerCancel", "onLostPointerCapture"]) {
		const { h, ev, el, page, changes } = await handle(t);
		h().onPointerDown!(ev(100));
		h().onPointerMove!(ev(140));
		f.run();
		assert.deepEqual(changes, [320], end);
		// A frame still pending at the cancel is dropped: the size stays where it was last set.
		h().onPointerMove!(ev(160));
		h()[end]!(ev(160));
		assert.equal(f.pending, 0, `${end}: no frame left`);
		h().onPointerMove!(ev(200));
		h().onPointerUp!(ev(200));
		f.run();
		assert.deepEqual(changes, [320], `${end}: a later move changes nothing`);
		assert.deepEqual([el.dataset.drag, page.dataset.drag], [undefined, undefined], `${end}: no drag mark left`);
	}
	// The release after a cancel (its capture lost) is no second end.
	const { h, ev, changes } = await handle(t);
	h().onPointerDown!(ev(100));
	h().onPointerUp!(ev(100));
	h().onLostPointerCapture!(ev(100));
	assert.deepEqual(changes, [], "a press that does not move writes nothing");
});

test("a mouse move with no button held ends the drag as a cancel does (its release went to another window)", async (t) => {
	const f = frames(t);
	const { h, ev, el, page, changes } = await handle(t);
	const mouse = (x: number, buttons: number) => ({ ...ev(x), pointerType: "mouse", buttons });
	h().onPointerDown!(mouse(100, 1));
	h().onPointerMove!(mouse(140, 1));
	f.run();
	assert.deepEqual(changes, [320]);
	h().onPointerMove!(mouse(160, 1));
	h().onPointerMove!(mouse(200, 0));
	assert.equal(f.pending, 0, "the pending frame is dropped");
	assert.deepEqual([el.dataset.drag, page.dataset.drag], [undefined, undefined], "no drag mark left");
	assert.deepEqual(el.released, [1], "the capture is let go, so no resize cursor sticks");
	h().onPointerMove!(mouse(240, 1));
	f.run();
	assert.deepEqual(changes, [320], "the size stays where it was last set");
	// The next press starts a drag of its own; a touch's move (a button held) keeps one going.
	h().onPointerDown!({ ...ev(100), pointerType: "touch", buttons: 1 });
	h().onPointerMove!({ ...ev(116), pointerType: "touch", buttons: 1 });
	h().onPointerUp!({ ...ev(116), pointerType: "touch", buttons: 0 });
	assert.deepEqual(changes, [320, 296]);
});

test("a drag the phone layout takes over ends, writing nothing; a press there starts none", async (t) => {
	const f = frames(t);
	const { h, ev, el, page, changes } = await handle(t);
	h().onPointerDown!(ev(100));
	h().onPointerMove!(ev(140));
	androidUi.set({ layout: "stack" });
	h().onPointerMove!(ev(160));
	f.run();
	assert.deepEqual([changes, f.pending, el.dataset.drag, page.dataset.drag], [[], 0, undefined, undefined]);
	h().onPointerUp!(ev(160));
	h().onPointerDown!(ev(100));
	h().onPointerMove!(ev(140));
	f.run();
	assert.deepEqual([changes, el.captured], [[], [1]], "no drag and no capture in the phone layout");
});

test("keys: the arrows by 16 px (Shift: 64), Home and End the limits, Enter the default; up grows the bottom panel", async (t) => {
	const x = await handle(t);
	for (const [k, shift, v] of [["ArrowRight", false, 296], ["ArrowRight", true, 344], ["ArrowLeft", false, 264], ["ArrowLeft", true, 240], ["Home", false, 240], ["End", false, 476]] as const) {
		x.changes.length = 0;
		x.key(k, shift);
		assert.deepEqual(x.changes, [v], `${shift ? "Shift+" : ""}${k}`);
	}
	x.changes.length = 0;
	x.key("Enter");
	assert.deepEqual([x.changes, x.resets()], [[], 1], "Enter resets");
	for (const k of ["ArrowUp", "ArrowDown"]) x.key(k);
	assert.deepEqual(x.changes, [], "the x handle has no up and down");
	// The bottom panel's handle is on its top edge: up makes it taller.
	const y = await handle(t, { axis: "y", value: 200, min: 120, max: 582, label: RESIZE_BOTTOM_LABEL });
	for (const [k, shift, v] of [["ArrowUp", false, 216], ["ArrowUp", true, 264], ["ArrowDown", false, 184], ["ArrowDown", true, 136], ["Home", false, 120], ["End", false, 582]] as const) {
		y.changes.length = 0;
		y.key(k, shift);
		assert.deepEqual(y.changes, [v], `y: ${shift ? "Shift+" : ""}${k}`);
	}
	y.changes.length = 0;
	for (const k of ["ArrowLeft", "ArrowRight"]) y.key(k);
	assert.deepEqual(y.changes, [], "the y handle has no left and right");
});

test("arrow keys do not scroll", async (t) => {
	const x = await handle(t), y = await handle(t, { axis: "y", value: 200, min: 120, max: 582 });
	for (const k of ["ArrowRight", "ArrowLeft", "Home", "End", "Enter"]) assert.equal(x.key(k).prevented, true, k);
	assert.equal(x.key("ArrowRight", true).prevented, true, "Shift+ArrowRight");
	for (const k of ["ArrowUp", "ArrowDown"]) assert.equal(y.key(k).prevented, true, `y: ${k}`);
	// A key the handle does not take goes on: Tab moves the focus, the x handle's up and down scroll.
	for (const k of ["Tab", "a", "ArrowUp", "Escape"]) assert.equal(x.key(k).prevented, false, k);
});

test("a double-click resets", async (t) => {
	const x = await handle(t);
	x.h().onDoubleClick!({});
	assert.deepEqual([x.resets(), x.changes], [1, []]);
});

test("the handle: a separator with its values, its name and the focus; off, hidden and inert", async (t) => {
	const { createElement } = await import("react");
	const { renderToStaticMarkup } = await import("react-dom/server");
	const { Splitter } = await loadTsx(tsx("Splitter.tsx")) as { Splitter: (p: Props) => null };
	const was = androidUi.get().layout;
	t.after(() => androidUi.set({ layout: was }));
	const draw = (p: Partial<Props> = {}) => renderToStaticMarkup(createElement(Splitter, { axis: "x", value: 280, min: 240, max: 476, label: RESIZE_SIDE_LABEL, onChange() {}, onReset() {}, ...p }));
	androidUi.set({ layout: "wide" });
	assert.equal(draw(), '<div class="b-split" role="separator" aria-orientation="vertical" aria-valuenow="280" aria-valuemin="240" aria-valuemax="476" aria-label="Resize the side panel" tabindex="0"></div>');
	assert.match(draw({ axis: "y" }), / aria-orientation="horizontal"/);
	assert.match(draw({ hidden: true }), / hidden="" inert=""/);
	androidUi.set({ layout: "stack" });
	assert.match(draw(), / hidden="" inert=""/);
});

/** The panels drawn as the page draws them, with what they read of the document and the location. */
async function drawPanel(t: { after(f: () => void): void }, file: string, name: string): Promise<string> {
	stubGlobal(t, "document", { fullscreenElement: null, activeElement: null, getElementById: () => null, querySelector: () => null });
	stubGlobal(t, "location", { pathname: "/", origin: "http://127.0.0.1", href: "http://127.0.0.1/", search: "", hash: "" });
	const { createElement } = await import("react");
	const { renderToStaticMarkup } = await import("react-dom/server");
	const m = await loadTsx(tsx(file));
	return renderToStaticMarkup(createElement(m[name] as () => null));
}
const handlesIn = (html: string) => [...html.matchAll(/<div class="b-split"[^>]*>/g)].map((m) => m[0]);

test("the side panel's right edge and the open bottom panel's top edge each have a handle with the layout pass's values", async (t) => {
	const was = androidUi.get();
	t.after(() => androidUi.set(was));
	androidUi.set((s) => ({ bench: { ...s.bench, panel: "phones", bottomOpen: true } }));
	setLayout({ w: 1440, h: 900 }, S);
	assert.equal(androidUi.get().layout, "wide");
	const side = await drawPanel(t, "SidePanel.tsx", "SidePanel");
	const [x] = handlesIn(side);
	assert.equal(handlesIn(side).length, 1);
	// The default sizes: 280 px, and the 2 : 1 split's bottom row of the 832 px between the bars.
	assert.match(x!, / aria-orientation="vertical" aria-valuenow="280" aria-valuemin="240" aria-valuemax="480" aria-label="Resize the side panel" tabindex="0">$/);
	assert.ok(side.trimEnd().endsWith(`${x}</div></aside>`), "the side panel's last part, after its panels");
	const bottom = await drawPanel(t, "BottomPanel.tsx", "BottomPanel");
	assert.equal(handlesIn(bottom).length, 1);
	assert.match(bottom, /^<div class="b-split" role="separator" aria-orientation="horizontal" aria-valuenow="277" aria-valuemin="120" aria-valuemax="582" aria-label="Resize the bottom panel" tabindex="0"><\/div><section id="android-bottom" /);
	// Closed, the bottom panel's handle is hidden and inert: there is no panel to size.
	androidUi.set((s) => ({ bench: { ...s.bench, bottomOpen: false } }));
	assert.match(handlesIn(await drawPanel(t, "BottomPanel.tsx", "BottomPanel"))[0]!, / hidden="" inert=""/);
	assert.deepEqual([PANEL_W_MIN, BOTTOM_MIN_H], [240, 120]);
	// Each host wires its own size: the drag and the keys set it, Enter and a double-click forget it.
	const src = (f: string) => readFileSync(tsx(f), "utf8");
	assert.match(src("SidePanel.tsx"), /<Splitter axis="x" value=\{range\.now\} min=\{PANEL_W_MIN\} max=\{range\.max\} label=\{RESIZE_SIDE_LABEL\} onChange=\{uiPanelW\} onReset=\{\(\) => uiPanelW\(null\)\} \/>/);
	assert.match(src("BottomPanel.tsx"), /<Splitter axis="y" value=\{range\.now\} min=\{BOTTOM_MIN_H\} max=\{range\.max\} label=\{RESIZE_BOTTOM_LABEL\} hidden=\{!open\} onChange=\{uiBottomH\} onReset=\{\(\) => uiBottomH\(null\)\} \/>/);
});

test("no handle in the phone layout", async (t) => {
	const was = androidUi.get();
	t.after(() => androidUi.set(was));
	androidUi.set((s) => ({ bench: { ...s.bench, panel: "phones", bottomOpen: true } }));
	setLayout({ w: 390, h: 844 }, S);
	assert.equal(androidUi.get().layout, "stack");
	const all = [...handlesIn(await drawPanel(t, "SidePanel.tsx", "SidePanel")), ...handlesIn(await drawPanel(t, "BottomPanel.tsx", "BottomPanel"))];
	assert.equal(all.length, 2, "both still rendered");
	for (const h of all) assert.match(h, / hidden="" inert=""/);
});

test("bench.css: the handles over the panels' lines, an ink line on hover, focus and drag, wide only", () => {
	const css = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	const rule = (sel: string) => {
		const at = css.indexOf(`\n${sel} {`);
		assert.ok(at >= 0, sel);
		return css.slice(at + sel.length + 3, css.indexOf("}", at)).trim();
	};
	assert.match(rule("#android .b-split"), /position: absolute; z-index: 5; touch-action: none; user-select: none; -webkit-user-select: none;/);
	assert.match(rule('#android .b-split:is(:hover, :focus-visible, [data-drag])::before'), /background: var\(--ink\);/);
	assert.match(rule('#android .b-split[aria-orientation="vertical"]'), /top: 0; bottom: 0; right: -4px; width: 8px; cursor: col-resize;/);
	assert.match(rule('#android .b-split[aria-orientation="horizontal"]'), /grid-area: bottom; top: -4px; left: 0; right: 0; height: 8px; cursor: row-resize;/);
	// The line: on the side panel's border (the zone's middle), and 4 px from the bottom zone's foot (the panel's top line).
	assert.match(rule("#android .b-split::before"), /content: ""; position: absolute; pointer-events: none;/);
	assert.match(rule('#android .b-split[aria-orientation="vertical"]::before'), /top: 0; bottom: 0; left: 50%; width: 1px;/);
	assert.match(rule('#android .b-split[aria-orientation="horizontal"]::before'), /left: 0; right: 0; top: calc\(100% - 4px\); height: 1px;/);
	// The x handle rides on the side panel, which it is placed in, pushing or over the stage.
	assert.match(rule('#android[data-layout="wide"] .b-side'), /position: relative;/);
	// No text is selected while a drag runs, and its cursor holds over the whole page.
	assert.match(rule("#android[data-drag]"), /user-select: none; -webkit-user-select: none;/);
	assert.match(rule('#android[data-drag="x"] *'), /cursor: col-resize !important;/);
	assert.match(rule('#android[data-drag="y"] *'), /cursor: row-resize !important;/);
	// A touch target on a coarse pointer: the x handle as wide over its line; the y handle as high, all above the bottom
	// panel's edge, so the bottom tabs keep their whole height, and the stage's legal links over it (bench-style.test.ts).
	assert.match(css, /@media \(pointer: coarse\) \{\n\t#android \.b-split\[aria-orientation="vertical"\] \{ right: calc\(var\(--hit\) \/ -2\); width: var\(--hit\); \}\n\t#android \.b-split\[aria-orientation="horizontal"\] \{ top: calc\(var\(--hit\) \* -1\); height: var\(--hit\); \}\n/);
});
