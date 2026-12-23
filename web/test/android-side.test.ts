// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the side column's growth on a stacked page (src/android-side.ts growSide), on a fake element: its
// height from where it is to the shown panel's (or 0), then auto at the height's transitionend; reduced motion at once;
// and the scroll that brings the slim row (on the landing, the welcome card) to the page's top.
//
//   node --test web/test/android-side.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { FLOAT_ROOM } from "../src/android-layout.ts";
import { growSide, scrollToRow } from "../src/android-side.ts";

type Ended = { target: unknown; propertyName: string };

/** #side with its shown panel `content` px tall: the heights it is given, in order, and its transitionend listeners. */
function fakeSide(content: number) {
	const set: string[] = [];
	let height = "0px";
	const listeners = new Set<(e: Ended) => void>();
	const shown = { offsetHeight: content };
	const el = {
		style: {
			get height() { return height; },
			set height(v: string) { height = v; set.push(v); },
		},
		get offsetHeight() { return height === "auto" ? shown.offsetHeight : Number.parseFloat(height) || 0; },
		querySelector: (sel: string) => (sel === ":scope > [data-on]" ? shown : null),
		addEventListener: (type: string, f: (e: Ended) => void) => void (type === "transitionend" && listeners.add(f)),
		removeEventListener: (type: string, f: (e: Ended) => void) => void (type === "transitionend" && listeners.delete(f)),
	};
	const end = (propertyName = "height", target: unknown = el) => { for (const f of [...listeners]) f({ target, propertyName }); };
	return { el: el as unknown as HTMLElement, set, end, listeners, height: () => height };
}

test("growSide: opening goes from 0 to the content's height, then auto at transitionend; closing goes to 0; reduced motion sets the end at once", () => {
	const side = fakeSide(320);
	let done = 0;
	growSide(side.el, true, false, () => done++);
	assert.deepEqual(side.set, ["0px", "320px"], "from where it is to the shown panel's height");
	side.end("opacity");
	side.end("height", {});
	assert.deepEqual([side.height(), done], ["320px", 0], "another property's end, or a child's, changes nothing");
	side.end();
	assert.deepEqual([side.height(), done, side.listeners.size], ["auto", 1, 0], "auto at its end, so the panel can change");

	side.set.length = 0;
	growSide(side.el, false, false, () => done++);
	assert.deepEqual(side.set, ["320px", "0px"], "closing: from its height to 0");
	side.end();
	assert.deepEqual([side.height(), done, side.listeners.size], ["0px", 2, 0], "closed stays 0");

	// A second call before the first ends takes over: the first's end no longer sets auto.
	side.set.length = 0;
	growSide(side.el, true, false);
	growSide(side.el, false, false);
	assert.equal(side.listeners.size, 1);
	side.end();
	assert.equal(side.height(), "0px");

	// Reduced motion: the end at once, no transition to wait for.
	side.set.length = 0;
	growSide(side.el, true, true, () => done++);
	assert.deepEqual([side.set, done, side.listeners.size], [["auto"], 3, 0]);
	growSide(side.el, false, true, () => done++);
	assert.deepEqual([side.set, done, side.listeners.size], [["auto", "0px"], 4, 0]);
	// Nothing to grow (already there): the end at once too.
	growSide(side.el, false, false, () => done++);
	assert.deepEqual([side.height(), done, side.listeners.size], ["0px", 5, 0]);
});

test("growSide: switching panels in the open column goes from the going panel's height (`from`) to the shown one's, then auto", () => {
	const side = fakeSide(500);
	side.el.style.height = "auto";
	side.set.length = 0;
	let done = 0;
	growSide(side.el, true, false, () => done++, 320);
	assert.deepEqual(side.set, ["320px", "500px"], "from the height it had before the switch, not the new panel's");
	side.end();
	assert.deepEqual([side.height(), done], ["auto", 1]);
	// The same height, or reduced motion: auto at once.
	side.set.length = 0;
	growSide(side.el, true, false, undefined, 500);
	growSide(side.el, true, true, undefined, 320);
	assert.deepEqual(side.set, ["auto", "auto"]);
});

test("scrollToRow: the stacked page scrolls the slim row to its top; on the landing the welcome card, the drawer under it", () => {
	const at = (top: number) => ({ getBoundingClientRect: () => ({ top }) });
	const scrolled: number[] = [];
	const page = (phase: string) => ({
		dataset: { phase }, scrollTop: 100,
		getBoundingClientRect: () => ({ top: 10 }),
		querySelector: (sel: string) => (sel === ".android-cc" ? at(400) : sel === "#welcome" ? at(250) : null),
		scrollTo: (o: { top: number }) => void scrolled.push(o.top),
	}) as unknown as HTMLElement;
	scrollToRow(page("phone"), true);
	scrollToRow(page("landing"), true);
	assert.deepEqual(scrolled, [490, 340]);
});

test("scrollToRow: with the AI's badge on the stage, the row stops under the badge's float at the window's top", () => {
	const scrolled: number[] = [];
	const page = (band: boolean) => ({
		dataset: { phase: "phone" }, scrollTop: 100,
		getBoundingClientRect: () => ({ top: 10 }),
		querySelector: (sel: string) => (sel === ".android-cc" ? { getBoundingClientRect: () => ({ top: 400 }) } : sel === "#left[data-band]" && band ? {} : null),
		scrollTo: (o: { top: number }) => void scrolled.push(o.top),
	}) as unknown as HTMLElement;
	scrollToRow(page(true), true);
	scrollToRow(page(false), true);
	assert.deepEqual(scrolled, [490 - FLOAT_ROOM, 490]);
	assert.equal(FLOAT_ROOM, 54, "6 px, the 44 px badge, 4 px");
});
