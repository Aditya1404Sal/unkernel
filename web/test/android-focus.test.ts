// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the wide running panel's Tab order (src/android-focus.ts): rows from the top, left to right, page
// order within one grid item, from the panel's geometry at 1440x900; and the AI's cards (src/agent-badge.ts): the
// focus on the card, its keys, and the phone's focus after a choice.
//
//   node --test web/test/android-focus.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cardKey, cardLeaves, cardTakesFocus, focusAfter, leaveFull, panelFocus } from "../src/agent-badge.ts";
import { readingOrder, rovingStep, tabStep, type Box } from "../src/android-focus.ts";

const L = 1004, R = 1218, OFF = 1348;
const box = (top: number, bottom: number, left = L): Box => ({ top, bottom, left });
// In page order: the slim row's buttons (#android-row), then the rest of the panel (#android-settings); each focusable
// with its grid item's box (Source and About share the brand row's, the links share theirs, 1080p and 1440p Screen's).
const PAGE: Array<[string, Box]> = [
	["Back", box(312, 344)], ["Home", box(344, 376)], ["Apps", box(376, 408)],
	["Install APK", box(152, 216)], ["Look tile", box(224, 288)], ["Full screen", box(152, 216, R)], ["Off", box(561.75, 586.25, OFF)],
	["Source", box(100, 122.5)], ["About", box(100, 122.5)], ["Restart", box(224, 288, R)], ["CPUs", box(437, 465)],
	["1080p", box(475, 500)], ["1440p", box(475, 500)], ["Look Auto", box(510, 535)],
	["Will my app work?", box(560, 588)], ["Details", box(560, 588)], ["Report a problem", box(560, 588)], ["Advanced", box(560, 588)],
];
const names = (page: Array<[string, Box]>) => readingOrder(page.map(([, b]) => b)).map((i) => page[i]![0]);

test("readingOrder: the wide panel's rows from the top, left to right, page order within a grid item", () => {
	assert.deepEqual(names(PAGE), [
		"Source", "About", "Install APK", "Full screen", "Look tile", "Restart", "Back", "Home", "Apps", "CPUs", "1080p", "1440p",
		"Look Auto", "Will my app work?", "Details", "Report a problem", "Advanced", "Off",
	]);
});

test("readingOrder: Off, centred beside links that wrap onto two lines, comes after all of them", () => {
	const page: Array<[string, Box]> = [["Off", box(575.75, 600.25, OFF)], ["Will my app work?", box(560, 616)], ["Advanced", box(560, 616)]];
	assert.deepEqual(names(page), ["Will my app work?", "Advanced", "Off"]);
});

test("readingOrder: open parts under the links (the report, Advanced) are rows of their own", () => {
	const page: Array<[string, Box]> = [["Off", box(561.75, 586.25, OFF)], ["Advanced", box(560, 588)], ["Stop", box(640, 700)], ["Email us the report", box(596, 630)]];
	assert.deepEqual(names(page), ["Advanced", "Off", "Email us the report", "Stop"]);
});

test("tabStep: the next or previous one, or out past either end", () => {
	assert.equal(tabStep(0, 3, false), 1);
	assert.equal(tabStep(2, 3, true), 1);
	assert.equal(tabStep(2, 3, false), "out");
	assert.equal(tabStep(0, 3, true), "out");
});

test("focus: each card takes the focus, cardKey makes Enter choose nothing, and the focus returns to the phone after Hand back, Accept or Refuse", () => {
	// A card that comes up takes the focus once; the same card drawn again, or none, does not.
	assert.equal(cardTakesFocus(null, "ask"), true);
	assert.equal(cardTakesFocus(null, "accept"), true);
	assert.equal(cardTakesFocus("accept", "ask"), true);
	assert.equal(cardTakesFocus("ask", "ask"), false);
	assert.equal(cardTakesFocus("ask", null), false);
	// Enter or Space on the card itself chooses nothing; on a choice it presses it; other keys go their way.
	assert.equal(cardKey("Enter", false), "nothing");
	assert.equal(cardKey(" ", false), "nothing");
	assert.equal(cardKey("Enter", true), "press");
	assert.equal(cardKey(" ", true), "press");
	assert.equal(cardKey("Tab", false), "press");
	// After a card's choice and Hand back the phone has the focus; Show the switch gives it to the switch.
	for (const b of ["accept", "refuse", "back", "mine", "ai", "dismiss"] as const) assert.equal(focusAfter(b), "phone", b);
	assert.equal(focusAfter("show_switch"), "switch");
	for (const b of ["stop", "resume", "go_on"] as const) assert.equal(focusAfter(b), "badge", b);
	// The badge does so: the card's section takes the focus, its keys go through cardKey, the phone is the canvas.
	const badge = readFileSync(new URL("../src/components/android/AgentBadge.tsx", import.meta.url), "utf8");
	assert.match(badge, /const card = b\?\.card \?\? null;\n\t\tif \(cardTakesFocus\(was\.current, card\)\) bar\.current\?\.focus\(\{ preventScroll: true \}\);/);
	assert.match(badge, /if \(cardKey\(e\.key, onButton\) === "nothing"\) e\.preventDefault\(\);/);
	assert.match(badge, /document\.getElementById\("fb"\)\?\.focus\(\{ preventScroll: true \}\)/);
});

test("focus: Show the switch focuses the switch though the panel's Close comes first, and Close when the switch is off limits", () => {
	// A panel as querySelector sees it: the first element in document order that matches any of the list's selectors.
	const panel = (switchUsable: boolean) => {
		const order = [{ name: "close", is: [".ai-close"] }, { name: "switch", is: switchUsable ? [".ai-switch", ".ai-switch:not(:disabled)"] : [".ai-switch"] }];
		return { querySelector: (sel: string) => order.find((e) => sel.split(",").some((s) => e.is.includes(s.trim()))) ?? null };
	};
	assert.equal((panelFocus(panel(true)) as { name: string } | null)?.name, "switch");
	assert.equal((panelFocus(panel(false)) as { name: string } | null)?.name, "close");
	assert.equal(panelFocus(null), null);
	const badge = readFileSync(new URL("../src/components/android/AgentBadge.tsx", import.meta.url), "utf8");
	assert.match(badge, /panelFocus<HTMLElement>\(document\.getElementById\("ai-panel"\)\)\?\.focus\(\{ preventScroll: true \}\)/);
});

test("focus: Show the switch in full screen leaves full screen first, as the panel is outside the stage", async () => {
	const doc = (full: boolean, refuse = false) => {
		const calls: string[] = [];
		return {
			calls,
			fullscreenElement: full ? {} : null,
			exitFullscreen: () => (calls.push("exit"), refuse ? Promise.reject(new Error("refused")) : Promise.resolve()),
		};
	};
	const full = doc(true);
	leaveFull(full);
	assert.deepEqual(full.calls, ["exit"]);
	const page = doc(false);
	leaveFull(page);
	assert.deepEqual(page.calls, [], "outside full screen: nothing to leave");
	const refused = doc(true, true);
	leaveFull(refused);
	await new Promise((r) => setTimeout(r, 0));
	assert.deepEqual(refused.calls, ["exit"], "a refusal is caught");
	const badge = readFileSync(new URL("../src/components/android/AgentBadge.tsx", import.meta.url), "utf8");
	assert.match(badge, /function openPanel\(\) \{\n\tconst left = leaveFull\(document\);\n\tflushSync\(\(\) => uiAgentPanel\(true\)\);/, "before the panel opens");
});

test("focus: Show the switch in full screen focuses the panel only once full screen has ended", async () => {
	let end!: () => void;
	const order: string[] = [];
	const d = { fullscreenElement: {} as unknown, exitFullscreen: () => (order.push("exit"), new Promise<void>((r) => (end = () => { d.fullscreenElement = null; r(); }))) };
	const left = leaveFull(d);
	void left.then(() => order.push("focus"));
	await new Promise((r) => setTimeout(r, 0));
	assert.deepEqual(order, ["exit"], "still in full screen: nothing outside #left takes the focus");
	end();
	await left;
	assert.deepEqual(order, ["exit", "focus"]);
	// Outside full screen: nothing to leave, and it settles at once.
	const page = leaveFull({ fullscreenElement: null, exitFullscreen: () => Promise.reject(new Error("not in full screen")) });
	assert.ok(page instanceof Promise);
	await page;
	const badge = readFileSync(new URL("../src/components/android/AgentBadge.tsx", import.meta.url), "utf8");
	assert.match(badge, /void left\.then\(\(\) => panelFocus<HTMLElement>\(document\.getElementById\("ai-panel"\)\)\?\.focus\(\{ preventScroll: true \}\)\);/);
});

test("focus: a card that goes by itself (the AI left, its time passed, the ask's wait ended) gives the phone the focus it had", () => {
	assert.equal(cardLeaves("accept", null, true), true);
	assert.equal(cardLeaves("ask", null, true), true);
	assert.equal(cardLeaves("ask", null, false), false, "the focus was elsewhere: it stays there");
	assert.equal(cardLeaves("ask", "ask", true), false, "the same card");
	assert.equal(cardLeaves("accept", "ask", true), false, "another card takes it (cardTakesFocus)");
	assert.equal(cardLeaves(null, null, true), false);
	const badge = readFileSync(new URL("../src/components/android/AgentBadge.tsx", import.meta.url), "utf8");
	// Stop on the hand-over card keeps the focus in the badge (refocus), not the phone.
	assert.match(badge, /else if \(!refocus\.current && cardLeaves\(was\.current, card, inCard\.current\)\) document\.getElementById\("fb"\)\?\.focus\(\{ preventScroll: true \}\);/);
	assert.match(badge, /onFocus=\{\(\) => void \(inCard\.current = !!b\.card\)\}/);
	assert.match(badge, /onBlur=\{\(e\) => void \(inCard\.current = !!b\.card && !!bar\.current\?\.contains\(e\.relatedTarget as Node \| null\)\)\}/);
});


test("rovingStep: arrows move along a row of tabs and wrap; Home and End go to the ends; other keys do nothing", () => {
	assert.deepEqual(["ArrowRight", "ArrowLeft", "Home", "End"].map((k) => rovingStep(0, 4, k)), [1, 3, 0, 3]);
	assert.deepEqual(["ArrowRight", "ArrowLeft"].map((k) => rovingStep(3, 4, k)), [0, 2]);
	assert.deepEqual([rovingStep(1, 4, "Enter"), rovingStep(1, 4, "Tab"), rovingStep(0, 0, "ArrowRight")], [null, null, null]);
	assert.equal(rovingStep(-1, 3, "ArrowRight"), 0, "from no tab, the first");
	// The bottom panel's tabs: one in the Tab order (the shown one, else the first that is on); the arrows move the focus
	// along those that are on and show the reached tab while the panel is open.
	const bottom = readFileSync(new URL("../src/components/android/BottomPanel.tsx", import.meta.url), "utf8");
	assert.match(bottom, /<div className="b-tabs" role="toolbar" aria-label=\{BOTTOM_TABS_LABEL\} onKeyDown=\{keys\}>/);
	assert.match(bottom, /tabIndex=\{rover \? 0 : -1\}/);
	assert.match(bottom, /const to = rovingStep\(at, on\.length, e\.key\);/);
	assert.match(bottom, /if \(androidUi\.get\(\)\.bench\.bottomOpen\) showTab\(t\);/);
});
