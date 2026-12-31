// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's layout rule (src/android-layout.ts): the workbench or the phone layout, how the side
// panel meets the stage, and the phone each draws; android.css and bench.css drawing with the rule's numbers (the
// frame's grid, the stage, the pill and the legal line); the files portal's place, and android.css timing its move with
// files-flow.ts's MOVE; the settings' Phone card and Internet choices; the root terminal's sheet and panel (the keyboard,
// the theme's palettes, the panel hidden only by visibility); the rail; the start block, the badge, the cards, the portal
// and the HUD inside #left; Install APK's fill line; the AI's badge (its strip, kept from the mode on to off); and the
// side and bottom panels' sizes (clampPanelW, clampBottomH, chooseBench's panelW and bottomH, --panel-w and --bottom-h).
//
//   node --test web/test/android-layout.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ReactElement, ReactNode } from "react";
import { badgeStrip } from "../src/agent-badge.ts";
import type { LinkUi } from "../src/agent-link.ts";
import { AGENT_NONE, type AgentUi } from "../src/android-ui.ts";
import {
	BAR_H, STACK_LEGAL_H, STACK_PAD, nativeSize,
	phoneHeight, portalPlace,
	LEGAL_H, NAV_H, PANEL_W, RAIL_W, STAGE_MIN_W, STAGE_PAD, STATUS_H, TABS_H, TOP_H, WIDE_MIN_H, WIDE_MIN_W, chooseBench,
} from "../src/android-layout.ts";
import { MOVE } from "../src/files-flow.ts";
import { RES, RES_ORDER, resOfDisplay } from "../src/wasmdroid-visit.ts";

const S = { w: 1080, h: 1920 };
const S2 = { w: 1440, h: 2560 };

test("bench: the rule's table of windows", () => {
	assert.deepEqual([WIDE_MIN_W, WIDE_MIN_H, RAIL_W, PANEL_W, TOP_H, STATUS_H, TABS_H, NAV_H, LEGAL_H, STAGE_PAD], [900, 560, 64, 280, 44, 24, 32, 44, 28, 24]);
	const open = { panel: true, bottomOpen: false }, shut = { panel: false, bottomOpen: false };
	const at = (w: number, h: number, o = open, screen = S) => chooseBench({ w, h }, screen, o);
	assert.equal(at(899, 900).layout, "stack");
	assert.equal(at(900, 900).layout, "wide");
	assert.equal(at(900, 559).layout, "stack");
	for (const [w, h] of [[1280, 720], [1440, 900], [1920, 1080]] as const) assert.deepEqual([at(w, h).layout, at(w, h).side], ["wide", "push"], `${w}x${h}`);
	// The window alone picks the layout: wide from 900 x 560, whatever the screen, the side panel or the bottom panel.
	for (let w = 320; w <= 2600; w += 20) {
		for (let h = 300; h <= 1600; h += 20) {
			const want = w >= WIDE_MIN_W && h >= WIDE_MIN_H ? "wide" : "stack";
			for (const screen of [S, S2, nativeSize(S, 2)]) {
				for (const o of [open, shut, { panel: true, bottomOpen: true }]) assert.equal(chooseBench({ w, h }, screen, o).layout, want, `${w}x${h}`);
			}
		}
	}
	// Wide, the side panel pushes the stage while the stage beside it is still wider than the phone at the stage's height
	// plus 2 × 24 px, else it lays over the stage's left edge. Worked out by hand: the room is the window's height less
	// 44 + 24 (the bars), 32 (the tab row), 2 × 24 (the stage's padding), 44 (the pill) and 28 (the legal line).
	const table: Array<[w: number, h: number, screen: typeof S, side: "push" | "overlay", phoneH: number]> = [
		[900, 560, S, "push", 340], [900, 900, S, "push", 680], [1024, 768, S, "push", 548], [1280, 720, S, "push", 500], [1440, 900, S, "push", 680],
		[1920, 1080, S, "push", 860], [1000, 1400, S, "overlay", 1180],
		// 900 x 1800: 1580 px of room, but the 788 px the stage leaves beside the rail is the bound (788 × 16 / 9).
		[900, 1800, S, "overlay", 1400.888888888889],
		// A 2x screen's cap (960 px high, 540 wide): the phone stops there, and beside the panel it fits.
		[1920, 1080, nativeSize(S, 2), "push", 860], [1000, 1400, nativeSize(S, 2), "push", 960],
	];
	for (const [w, h, screen, side, phoneH] of table) {
		const b = at(w, h, open, screen);
		assert.equal(b.side, side, `${w}x${h}`);
		assert.ok(Math.abs(b.phone.h - phoneH) < 1e-9, `${w}x${h}: ${b.phone.h} px high, not ${phoneH}`);
	}
	// Either way the phone keeps the size it has without the panel.
	for (const screen of [S, nativeSize(S, 2)]) {
		for (let w = 900; w <= 2600; w += 20) {
			for (let h = 560; h <= 1600; h += 20) {
				const b = at(w, h, open, screen);
				assert.deepEqual([b.side, b.phone], [at(w, h, shut, screen).side, at(w, h, shut, screen).phone], `${w}x${h}: the panel takes nothing from the phone`);
			}
		}
	}
	const narrow = at(1000, 1400);
	assert.equal(narrow.side, "overlay", "a tall, narrow window: the stage beside the panel is narrower than the phone and 48 px");
	assert.ok(1000 - RAIL_W - PANEL_W < narrow.phone.w + 2 * STAGE_PAD);
	// A 1080x1920 screen at 1440x900, the bottom panel closed: at least 640 px high, at 9:16.
	for (const screen of [S, nativeSize(S, 2)]) {
		const { phone } = at(1440, 900, open, screen);
		assert.ok(phone.h >= 640, `${phone.h}`);
		assert.equal(phone.h, 680);
		assert.ok(Math.abs(phone.w / phone.h - 9 / 16) < 1e-12);
	}
	// The bottom panel open takes a third of the stage; the phone shrinks to the two thirds left, at its ratio.
	const closed = at(1440, 900), low = at(1440, 900, { panel: true, bottomOpen: true });
	assert.ok(Math.abs(low.phone.h - (832 * 2 / 3 - 120)) < 1e-9, `${low.phone.h}`);
	assert.ok(low.phone.h < closed.phone.h);
	assert.ok(Math.abs(low.phone.w / low.phone.h - 9 / 16) < 1e-12);
	// Never under nativeSize's floor: a 480p or 720p screen is drawn as large as 1080p's, the bottom panel open or not.
	const px = (r: keyof typeof RES) => ({ w: RES[r].width, h: RES[r].height });
	for (const dpr of [1, 2]) {
		for (const o of [open, { panel: true, bottomOpen: true }]) {
			for (const [w, h] of [[1280, 720], [1440, 900], [2560, 1440]] as const) {
				const full = chooseBench({ w, h }, nativeSize(px("1080"), dpr), o).phone.h;
				for (const r of ["480", "720"] as const) assert.ok(Math.abs(chooseBench({ w, h }, nativeSize(px(r), dpr), o).phone.h - full) <= 1.5, `${r}p at ${w}x${h}@${dpr}`);
			}
		}
	}
	// nativeSize caps the phone: a 2x screen's 960 px on a window with room for more.
	assert.equal(at(2560, 1440, open, nativeSize(S, 2)).phone.h, 960);
	// The phone layout draws the phone its stage holds with no sheet open: the window less the top bar, the stage's padding,
	// the key pill, the legal line and the tab bar, at the screen's ratio.
	const phone = at(390, 844).phone;
	const stackH = phoneHeight({ w: 390 - 2 * STACK_PAD, h: 844 - TOP_H - STACK_PAD - NAV_H - STACK_LEGAL_H - BAR_H }, S);
	assert.deepEqual([phone.h, phone.w], [stackH, (stackH * 9) / 16]);
});

test("bench: a coarse pointer's status bar (var(--hit), 40 px) takes its room from the phone; Page.tsx measures it", () => {
	const at = (w: number, h: number, statusH?: number) => chooseBench({ w, h }, S, { panel: true, bottomOpen: false, ...(statusH === undefined ? {} : { statusH }) });
	// 1180 x 820, a tablet: 820 less 44 + 40 (the bars), 32, 2 x 24, 44 and 28 is 584, 16 px under the 24 px bar's 600.
	assert.deepEqual([at(1180, 820).phone.h, at(1180, 820, STATUS_H).phone.h, at(1180, 820, 40).phone.h], [600, 600, 584]);
	assert.equal(at(1440, 900, 40).phone.h, 664);
	// The side panel's choice counts it too: beside the panel 656 px are left at 1000 px. At 1000 x 1310 the 24 px bar's
	// tall phone (1090 px, 613 wide) and 48 px do not fit there, the 40 px bar's (1074 px, 604 wide) do; at 1320 neither.
	assert.deepEqual([at(1000, 1310).side, at(1000, 1310, 40).side], ["overlay", "push"]);
	assert.deepEqual([at(1000, 1320).side, at(1000, 1320, 40).side], ["overlay", "overlay"]);
	// Page.tsx: each measure reads the bar's height from #android's --status-h (bench.css: var(--hit) on a coarse pointer).
	assert.match(tsxSrc("Page.tsx"), /getPropertyValue\(v\)/);
	assert.match(tsxSrc("Page.tsx"), /bar\("--status-h"\)/);
});

test("bench: a coarse pointer's bottom tabs (var(--hit)) take their room from the phone; Page.tsx measures them", () => {
	const at = (bars: { statusH?: number; tabsH?: number; legalH?: number }, bottomOpen = false) => chooseBench({ w: 1180, h: 820 }, S, { panel: true, bottomOpen, ...bars });
	// 1180 x 820 on a tablet: the 40 px bar and 40 px tabs leave 820 less 44 + 40 + 40, 2 x 24, 44 and 28: 576.
	assert.deepEqual([at({ statusH: 40 }).phone.h, at({ statusH: 40, tabsH: 40 }).phone.h, at({ tabsH: TABS_H }).phone.h], [584, 576, 600]);
	// Open, the bottom panel is a third of the room between the bars with its tab row in it: the tabs' height is in it.
	assert.equal(at({ statusH: 40, tabsH: 40 }, true).phone.h, at({ statusH: 40 }, true).phone.h);
	// And the legal line's touch room (31 px for 28): 3 px more off the phone.
	assert.equal(at({ statusH: 40, tabsH: 40, legalH: 31 }).phone.h, 573);
	assert.match(tsxSrc("Page.tsx"), /\{ statusH: bar\("--status-h"\), tabsH: bar\("--tabs-h"\), legalH: bar\("--legal-h"\) \}\);/);
});

test("nativeSize: a screen's native size in CSS px is its device pixels over the device pixel ratio", () => {
	assert.deepEqual(nativeSize({ w: 1080, h: 1920 }, 2), { w: 540, h: 960 });
	assert.deepEqual(nativeSize({ w: 1440, h: 2560 }, 1), { w: 1440, h: 2560 });
	assert.deepEqual(nativeSize({ w: 1080, h: 1920 }, 1.5), { w: 720, h: 1280 });
	for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, undefined]) assert.deepEqual(nativeSize({ w: 1080, h: 1920 }, bad), { w: 1080, h: 1920 }, `ratio ${bad}`);
});

test("nativeSize: 480p and 720p get 1080p's size at 1x and 2x, 1440p its own", () => {
	const px = (r: keyof typeof RES) => ({ w: RES[r].width, h: RES[r].height });
	for (const dpr of [1, 2]) {
		const full = nativeSize(px("1080"), dpr);
		assert.deepEqual(full, { w: 1080 / dpr, h: 1920 / dpr });
		assert.deepEqual(nativeSize(px("720"), dpr), full, `720p at ${dpr}x`);
		// 480x854 keeps its own ratio at 1080p's width: 1.5 device pixels taller.
		const small = nativeSize(px("480"), dpr);
		assert.equal(small.w, full.w, `480p at ${dpr}x`);
		assert.ok(Math.abs(small.h - full.h) <= 1.5 / dpr, `480p at ${dpr}x: ${small.h}`);
		assert.ok(Math.abs(small.h / small.w - 854 / 480) < 1e-12, "its own ratio");
		assert.deepEqual(nativeSize(px("1440"), dpr), { w: 1440 / dpr, h: 2560 / dpr });
	}
	assert.deepEqual(nativeSize(px("480"), undefined), { w: 1080, h: 1080 * 854 / 480 }, "no usable ratio: 1x");
});

test("share: a viewer draws a 480p phone at the 1080p size", () => {
	// A received phone runs at its save's display (resOfDisplay); the page draws it as it draws a 1080p one.
	const got = resOfDisplay({ width: 480, height: 854 })!;
	assert.equal(got, "480");
	const screen = (r: keyof typeof RES, dpr: number) => nativeSize({ w: RES[r].width, h: RES[r].height }, dpr);
	for (const [win, dpr] of [[{ w: 1440, h: 900 }, 2], [{ w: 1920, h: 1080 }, 1], [{ w: 2560, h: 1440 }, 2], [{ w: 390, h: 844 }, 3], [{ w: 800, h: 1200 }, 2]] as const) {
		const at = `${win.w}x${win.h}@${dpr}`, o = { panel: false, bottomOpen: false };
		const small = chooseBench(win, screen(got, dpr), o), full = chooseBench(win, screen("1080", dpr), o);
		assert.deepEqual([small.layout, small.side], [full.layout, full.side], at);
		assert.ok(Math.abs(small.phone.h - full.phone.h) <= 1, `${at}: ${small.phone.h} and ${full.phone.h} px high`);
	}
	for (const r of RES_ORDER) assert.ok(screen(r, 2).w >= screen("1080", 2).w, `${r}p is never drawn smaller than 1080p's cap`);
});

// android.css as text: the declarations of the first rule with exactly the selector `sel` at or after `from`.
const css = readFileSync(new URL("../src/android.css", import.meta.url), "utf8");
function decls(sel: string, from = 0): Record<string, string> {
	const i = css.indexOf(`\n${sel} {`, from), j = css.indexOf(`\t${sel} {`, from);
	const at = [i, j].filter((k) => k >= 0).sort((a, b) => a - b)[0];
	assert.ok(at !== undefined, `android.css has no rule ${sel}`);
	const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
	return Object.fromEntries(body.split(";").map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()]));
}

test("android.css draws with the rule's numbers", () => {
	const page = decls("#android");
	// #android is fixed to the window: its box is the window the rule takes.
	assert.deepEqual([page.position, page.inset], ["fixed", "0"]);
	// The old stacked page's rules are gone: the phone layout keeps its bezel in the stage's padding (bench.css).
	for (const sel of ['#android[data-layout="stack"][data-phase="phone"]', '#android[data-layout="stack"][data-phase="phone"] .android-frame', '#android[data-layout="stack"] .android-legal'])
		assert.ok(!css.includes(`\t${sel} {`) && !css.includes(`\n${sel} {`), sel);
	// The old frame's grid is gone: bench.css lays the page out.
	for (const sel of ['#android[data-layout="wide"]', '#android[data-layout="stack"]']) assert.ok(!css.includes(`\n${sel} {`), sel);
	assert.ok(!/grid-template-areas/.test(css.replace(/\/\*[\s\S]*?\*\//g, "")), "no grid areas left in android.css");
});
test("bench: android.css and bench.css draw with the rule's numbers", () => {
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	const ruleOf = (sel: string): Record<string, string> => {
		const found = [...bench.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.trim() === sel);
		assert.ok(found.length > 0, `bench.css has no rule ${sel}`);
		return Object.assign({}, ...found.map((m) => Object.fromEntries(m[2]!.split(";").map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()]))));
	};
	// The wide workbench's sizes, chooseBench's.
	const wide = ruleOf('#android[data-layout="wide"]');
	const want: Record<string, number> = {
		"--rail-w": RAIL_W, "--panel-w": PANEL_W, "--top-h": TOP_H, "--status-h": STATUS_H, "--tabs-h": TABS_H, "--nav-h": NAV_H, "--legal-h": LEGAL_H, "--stage-pad": STAGE_PAD,
	};
	// (A coarse pointer's block gives --status-h, --tabs-h and --legal-h their touch room after it; see the coarse pointer's tests.)
	const touch = ["--status-h", "--tabs-h", "--legal-h"];
	for (const [k, v] of Object.entries(want)) if (!touch.includes(k)) assert.equal(wide[k], `${v}px`, k);
	for (const [k, v] of [["--status-h", STATUS_H], ["--tabs-h", TABS_H], ["--legal-h", LEGAL_H]] as const) assert.match(bench, new RegExp(`\\n#android\\[data-layout="wide"\\] \\{\\n\\t[^}]*${k}: ${v}px;`), k);
	// android.css names none of them: bench.css is where they are drawn.
	for (const k of Object.keys(want)) assert.ok(!css.includes(`${k}:`), k);
	// The rules the frame draws with: the grid (the rail, the side panel, the stage; the bars; the bottom panel a third of
	// the room between the bars once open), the side panel's width, the stage's padding, the pill and the legal line.
	assert.equal(wide["grid-template-columns"], "var(--rail-w) auto minmax(0, 1fr)");
	assert.equal(wide["grid-template-rows"], "var(--top-h) minmax(0, 1fr) var(--tabs-h) var(--status-h)");
	assert.equal(ruleOf('#android[data-layout="wide"][data-bottom="open"]')["grid-template-rows"], "var(--top-h) minmax(0, 2fr) minmax(0, 1fr) var(--status-h)");
	assert.equal(ruleOf("#android .b-top").height, "var(--top-h)");
	assert.equal(ruleOf("#android .b-status").height, "var(--status-h)");
	assert.equal(ruleOf("#android .b-tabs").height, "calc(var(--tabs-h) - 1px)", "the panel's top edge is the row's other pixel");
	assert.equal(ruleOf("#android .b-side").width, "var(--panel-w)");
	assert.equal(ruleOf('#android[data-layout="wide"][data-side="overlay"] .b-side').left, "var(--rail-w)");
	assert.equal(ruleOf("#android .b-stage").padding, "var(--stage-pad) var(--stage-pad) 0");
	assert.deepEqual([ruleOf("#android .b-nav").height, ruleOf("#android .b-nav")["margin-block"]], ["calc(var(--nav-h) - 10px)", "5px"]);
	assert.equal(ruleOf("#android .b-stage .android-legal").height, "calc(var(--legal-h) + var(--stage-pad))", "the stage's bottom padding with it");
	const left = ruleOf("#android #left");
	assert.equal(left.flex, "1 1 0");
	assert.equal(decls("#left")["min-height"], "0");
	// android.css: the phone the stage's room holds at the screen's ratio, never above its native size (phoneHeight's
	// three bounds, nativeSize's cap as --native).
	assert.equal(decls(".android-frame").width, "min(100cqw, calc(100cqh * var(--pw) / var(--ph)), var(--native))");
	assert.equal(decls(".android-frame")["aspect-ratio"], "var(--pw) / var(--ph)");
});
test("the bezel: 6 px of bench.css's --bezel in both themes, the chosen phone's hatched outline before Start, none in full screen", () => {
	// Its width keeps its own name: --bezel is bench.css's colour token.
	const frame = decls(".android-frame");
	assert.equal(frame["--bezel-w"], "6px");
	assert.deepEqual([frame.margin, frame.padding], ["calc(-1 * var(--bezel-w))", "var(--bezel-w)"]);
	assert.ok(!/--bezel:/.test(css), "android.css sets no --bezel");
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	assert.match(bench, /\n\t--bezel: #111111;/);
	assert.match(bench, /\n\t--bezel: #2a2a2a;/);
	assert.match(bench, /\n#android \.android-frame \{ background: var\(--bezel\); \}/);
	assert.match(bench, /\n#android\[data-phase="landing"\] \.android-frame \{ background: repeating-linear-gradient\(-45deg, var\(--sub-2\) 0 6px, var\(--sub\) 6px 12px\);/);
	assert.match(bench, /\n#android\[data-phase="landing"\] #fb \{ visibility: hidden; \}/, "the outline, not a black screen, before Start");
	// Full screen's rule has two ids and a pseudo-class, so it wins over both.
	assert.equal(decls("#android #left:fullscreen .android-frame").background, "none");
});
test("the legal line: at the stage's foot in the room under the pill, small and dim, its text balanced", () => {
	assert.equal(decls(".android-legal").position, undefined, "in the flow");
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	assert.match(bench, /\n#android \.b-stage \.android-legal \{ flex: none; height: calc\(var\(--legal-h\) \+ var\(--stage-pad\)\); margin: 0; padding: 2px 0 0; overflow: hidden; font-size: 10px;/);
	assert.match(bench, /\n#android \.b-stage \.android-legal p \{ margin: 0 0 2px; text-wrap: balance; \}/);
	assert.match(bench, /\n#android\[data-layout="stack"\] \.b-stage \.android-legal \{ height: auto; padding-bottom: 8px; \}/, "in the phone layout under the phone, as long as it needs");
	// There a link's 40 px press area reaches up from the line's foot (its 8 px padding), as the stage clips below it.
	assert.match(bench, /\n@media \(pointer: coarse\) \{ #android\[data-layout="stack"\] \.b-stage \.android-legal nav a::before \{ inset: auto 0 -8px; height: var\(--hit\); \} \}/);
});
test("portalPlace: full size with its label in a wide room; smaller, then at the screen's edge; always at the edge when stacked", () => {
	assert.deepEqual(portalPlace(237, "wide"), { size: 104, edge: false, label: true });
	assert.deepEqual(portalPlace(100, "wide"), { size: 76, edge: false, label: false });
	assert.deepEqual(portalPlace(70, "wide"), { size: 104, edge: true, label: false });
	assert.deepEqual(portalPlace(500, "stack"), { size: 104, edge: true, label: false });
	// The bounds: the label from 120 px, the edge under 80 px, full size from 128 px.
	assert.deepEqual(portalPlace(120, "wide"), { size: 96, edge: false, label: true });
	assert.deepEqual(portalPlace(119.5, "wide"), { size: 95.5, edge: false, label: false });
	assert.deepEqual(portalPlace(80, "wide"), { size: 56, edge: false, label: false });
	assert.deepEqual(portalPlace(79.9, "wide"), { size: 104, edge: true, label: false });
	assert.deepEqual(portalPlace(128, "wide"), { size: 104, edge: false, label: true });
});

test("android.css times the move with MOVE's numbers", () => {
	const page = decls("#android");
	const times: Array<[string, number]> = [
		["--files-open", MOVE.openMs], ["--files-suck", MOVE.suckMs], ["--files-beam", MOVE.beamMs], ["--files-close", MOVE.closeMs],
		["--files-hud-open", MOVE.hudOpenMs], ["--files-hud-end", MOVE.hudEndMs], ["--files-fly", MOVE.flyMs], ["--files-fade", MOVE.fadeMs],
	];
	for (const [name, ms] of times) assert.equal(page[name], `${ms}ms`, name);
	// Every step's animation takes its time from those variables; only the endless loops (the spin, the pulse, the
	// blink of TAP TO OPEN) have their own.
	const files = [...css.matchAll(/([^{}]*\.files-[^{}]*)\{([^{}]*)\}/g)];
	assert.ok(files.length > 10, "the .files-* rules");
	for (const [, sel, body] of files) {
		for (const m of body!.matchAll(/(?:^|;)\s*animation:\s*([^;]+)/g)) {
			const a = m[1]!.trim();
			if (a === "none" || /\binfinite\b/.test(a)) continue;
			assert.match(a, /var\(--files-(open|suck|beam|close|hud-open|hud-end|fly|fade)\)/, `${sel!.trim()}: ${a}`);
		}
	}
});

test("android.css: under reduced motion the portal and the HUD fade, with no move; id rules with !important outrank style.css's global `animation: none !important`", () => {
	const page = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
	assert.match(page, /@media \(prefers-reduced-motion: reduce\) \{ \*, \*::before, \*::after, ::backdrop \{ animation: none !important;/);
	const at = css.indexOf("@media (prefers-reduced-motion: reduce) {\n", css.indexOf("@keyframes files-fade-out"));
	assert.ok(at > 0, "the files portal's reduced-motion block");
	const fade = "files-fade var(--files-fade) both !important", fadeOut = "files-fade-out var(--files-fade) both !important";
	assert.equal(decls("#files-portal", at).animation, fade);
	assert.equal(decls('#files-portal[data-step="close"]', at).animation, fadeOut);
	assert.equal(decls("#files-hud, #files-hud-stage", at).animation, fade);
	assert.equal(decls('#files-hud[data-step="end"], #files-hud-stage[data-step="end"]', at).animation, fadeOut);
	assert.equal(decls(".files-card, .files-beam, .files-bolt, .files-land, .files-ripple, .files-fly", at).display, "none");
});

test("portal: reduced motion shows no motion", () => {
	const at = css.indexOf("@media (prefers-reduced-motion: reduce) {\n", css.indexOf("@keyframes files-fade-out"));
	assert.ok(at > 0, "the files portal's reduced-motion block");
	const keyframes = (name: string) => {
		const i = css.indexOf(`\n@keyframes ${name} {`);
		assert.ok(i >= 0, name);
		return css.slice(i + 1, css.indexOf("\n", i + 1));
	};
	// With motion it opens from nothing and closes to nothing, its own scale.
	assert.match(keyframes("files-open"), /transform: scale\(0\)/);
	assert.match(keyframes("files-close"), /transform: scale\(0\)/);
	// Under reduced motion its appear and its close are id rules that outrank every step's: a change of opacity alone.
	assert.equal(decls("#files-portal", at).animation, "files-fade var(--files-fade) both !important");
	assert.equal(decls('#files-portal[data-step="close"]', at).animation, "files-fade-out var(--files-fade) both !important");
	assert.equal(keyframes("files-fade"), "@keyframes files-fade { from { opacity: 0; } }");
	assert.equal(keyframes("files-fade-out"), "@keyframes files-fade-out { to { opacity: 0; } }");
	// Nothing turns, pulses or flies: the ring stops, the card, the beam and the flying file are not drawn (files-flow.ts
	// skips the suck and the beam then, files-flow.test.ts).
	assert.equal(decls(".files-ring::before, .files-ring::after, .files-suck, .files-tap", at).animation, "none");
	assert.equal(decls(".files-card, .files-beam, .files-bolt, .files-land, .files-ripple, .files-fly", at).display, "none");
});

test("android.css: in the phone layout a Save's move plays over the Files sheet, and its portal lets taps through to the sheet", () => {
	// The phone layout's sheets (a panel, a pane) lie under it: in the flow, a layer of 1 at most.
	assert.ok(Number(benchRule('#android[data-layout="stack"] .b-side')["z-index"]) <= 1);
	assert.equal(benchRule('#android[data-layout="stack"] .b-pane').position, "static");
	assert.equal(decls('#android[data-layout="stack"] .files-move:has(> #files-portal[data-kind="out"])')["z-index"], "calc(var(--z-menu) + 1)");
	assert.equal(decls('#android[data-layout="stack"] #files-portal[data-kind="out"]')["pointer-events"], "none");
	// The move and the sheet share #android's stacking context: the stage makes none (container-type applies no layout
	// containment), so the move's z-index is compared with the sheet's.
	const stage = decls("#left");
	assert.match(stage["container-type"] ?? "", /^(size|inline-size)$/);
	for (const p of ["z-index", "isolation", "transform", "translate", "scale", "rotate", "filter", "opacity", "contain", "will-change", "backdrop-filter", "mix-blend-mode"]) {
		assert.equal(stage[p], undefined, `#left ${p}`);
		assert.equal(decls(".files-move")[p], undefined, `.files-move ${p}`);
	}
});

test("Settings has the Phone card's rows; Internet's choices are cards", () => {
	const row = readFileSync(new URL("../src/components/android/RelayRow.tsx", import.meta.url), "utf8");
	assert.match(row, /<div className="cc-relay">/);
	assert.match(readFileSync(new URL("../src/components/android/NetPanel.tsx", import.meta.url), "utf8"), /<div className="net-pane">[\s\S]*?<Route \/>\n\t+<RelayRow local=\{local\} \/>/);
	// A card row: the label at the start, the control at the end, 12 px between them at least; a hairline between rows.
	const cardRow = decls(".cc-card-row");
	assert.equal(cardRow.display, "flex");
	assert.equal(cardRow["justify-content"], "space-between");
	assert.equal(cardRow.gap, "12px");
	assert.equal(decls(".cc-card-row + .cc-card-row")["border-top"], "1px solid var(--color-line)");
	// A card: its name and tag on the radio, its line under them; the address field shrinks so Use stays in a 280 px panel.
	assert.equal(decls(".cc-choice")["grid-template-columns"], "minmax(0, 1fr)");
	assert.equal(decls(".cc-choice-tag").flex, "none");
	assert.equal(decls(".cc-choice-more")["grid-template-columns"], "minmax(0, 1fr) auto");
	// A press anywhere on a card is its radio's (stretched over the card), the field above it.
	assert.equal(decls(".cc-choice").position, "relative");
	assert.equal(decls(".cc-choice-radio::after").position, "absolute");
	assert.equal(decls(".cc-choice-radio::after").inset, "0");
	assert.equal(decls(".cc-choice-more")["z-index"], "1");
	// The chosen card edged in ink, as the version list's chosen phone.
	assert.deepEqual([decls(".cc-choice[data-on]")["border-color"], decls(".cc-choice[data-on]")["box-shadow"]], ["var(--ink)", "0 0 0 1px var(--ink)"]);
	// The back link stays at the panel's top over the guide scrolled into view, on the panel's own ground.
	assert.deepEqual([decls(".net-back").position, decls(".net-back").background], ["sticky", "var(--panel)"]);
	// The pending banner in the warning tint, in both themes' tokens.
	const banner = decls(".cc-relay-banner");
	assert.match(banner.border ?? "", /var\(--color-warn\)/);
	assert.match(banner.background ?? "", /var\(--color-warn\)/);
});
test("the console sheet sits on the keyboard and never zooms the page (Review Focus 4)", () => {
	assert.match(css, /#term-sheet \{[^}]*position: fixed;[^}]*bottom: var\(--kb-inset, 0px\)/s);
	assert.match(css, /max-height: min\(70dvh, calc\(var\(--vvh, 100dvh\) - 16px\)\)/);
	assert.match(css, /@media \(pointer: coarse\) \{[^}]*#term-input \{[^}]*font-size: 16px/s);
	// Mobile-first: the centred variant is under 640 px and up, and the last 639.98 px block is untouched by the sheet.
	assert.match(css, /@media \(min-width: 640px\) \{[^}]*#term-sheet \{[^}]*left: 50%;[^}]*translate: -50% 0;[^}]*width: min\(560px, 100vw\)/s);
	// The bottom padding clears the home bar only while no keyboard covers it.
	assert.match(css, /#term-sheet \{[^}]*padding-bottom: max\(12px, calc\(12px \+ var\(--sb\) - var\(--kb-inset, 0px\)\)\)/s);
});

test("the terminal follows the page's theme: the dark palette by default, the light one under data-theme light (Review Focus 6)", () => {
	assert.match(css, /#term-panel \.wterm \{[^}]*--term-bg: #000;[^}]*--term-color-1: #ff6166;/s);
	assert.match(css, /:root\[data-theme="light"\] #term-panel \.wterm \{[^}]*--term-bg: #ffffff;[^}]*--term-color-1: #de333f;/s);
	assert.match(css, /#term-panel\[data-hidden\] \{[^}]*visibility: hidden/);
	// wterm's own box (a padding, a radius, a shadow, no height) reset as style.css does for its terminals, so fit()
	// measures the panel's box; the palettes are style.css's two, value for value.
	assert.match(css, /#term-panel \.wterm \{[^}]*width: 100%; height: 100%; padding: 0; border-radius: 0; box-shadow: none;/s);
	const style = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
	const vars = (src: string, sel: string) => {
		const at = src.indexOf(`\n${sel} {`);
		assert.ok(at >= 0, sel);
		return src.slice(src.indexOf("{", at) + 1, src.indexOf("}", at)).match(/--term-[\w-]+: [^;]+;/g);
	};
	assert.deepEqual(vars(css, "#term-panel .wterm")?.filter((d) => d !== "--term-font-family: var(--font-mono);"), vars(style, "#workspace .wterm")?.filter((d) => !d.startsWith("--term-font-family")));
	assert.deepEqual(vars(css, ':root[data-theme="light"] #term-panel .wterm'), vars(style, ':root[data-term-theme="light"] #workspace .wterm'));
	// The panel sits on a wide touch device's keyboard; its keys are touch-sized there; iOS never zooms into wterm's input.
	assert.match(css, /#term-panel \{[^}]*position: absolute;[^}]*bottom: var\(--kb-inset, 0px\)/s);
	assert.match(css, /\n\.term-key \{[^}]*height: 32px;/);
	assert.match(css, /@media \(pointer: coarse\) \{\s*\.term-key \{ height: 40px;/);
	assert.match(css, /@supports \(-webkit-touch-callout: none\) \{ #term-panel textarea \{ font-size: 16px !important; \} \}/);
});

test("a busy Save my phone is not dimmed, and it and a busy Install APK fill a green line", () => {
	// Over the primary button's white or black while it saves.
	const busy = decls('#android #row-save[aria-busy="true"]');
	assert.equal(busy.opacity, "1");
	assert.match(busy.background ?? "", /var\(--color-ok\)/);
	assert.equal(busy.color, "var(--color-fg)");
	// Install APK stays the primary while it installs (disabled, not dimmed), with the green fill line along its foot.
	const apk = benchRule('#android #row-apk[aria-busy="true"]');
	assert.deepEqual([apk.opacity, apk.cursor], ["1", "default"]);
	const line = benchRule("#android #row-apk .b-fill");
	assert.deepEqual([line.position, line.bottom, line.height], ["absolute", "3px", "2px"]);
	assert.equal(benchRule("#android #row-apk").position, "relative");
	const source = (name: string) => readFileSync(new URL(`../src/components/android/${name}`, import.meta.url), "utf8");
	assert.match(source("TopBar.tsx"), /id="row-apk"[^>]*aria-busy=\{apkBusy \? true : undefined\}/);
	// The line shows while it is busy: its bytes sent, kept full while Android installs (apkBusy.sent).
	assert.match(source("TopBar.tsx"), /\{apkBusy && <FillLine pct=\{apkBusy\.sent \* 100\} \/>\}/);
	assert.equal(benchRule("#android #row-save .b-fill").position, "absolute");
	assert.match(source("ThisPhone.tsx"), /\{saving && <FillLine pct=/);
	assert.match(source("ThisPhone.tsx"), /id="row-save"[^>]*disabled=\{ended\} aria-disabled=\{saving \|\| undefined\} aria-busy=\{saving \|\| undefined\}/);
});

test("a11y: Save my phone keeps its focus while it saves (aria-disabled, its clicks ignored); the dialog's bars are progressbars", async () => {
	const source = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
	assert.doesNotMatch(source("components/android/ThisPhone.tsx"), /id="row-save"[^>]*disabled=\{ended \|\| saving\}/, "not disabled while saving");
	assert.match(source("android.ts"), /\$<HTMLButtonElement>\("row-save"\)\.onclick = pageAction\("save", \(\) => \{\n\t\tconst tab = androidUi\.get\(\)\.tab;\n\t\tif \(androidUi\.get\(\)\.saving \|\| !tab\) return;/);
	assert.match(source("components/android/AndroidQuestion.tsx"), /<FillLine pct=\{row\.bar\.value === null \? null : row\.bar\.value \* 100\} done=\{row\.bar\.done\} label=\{row\.name\} \/>/);
	const { loadTsx } = await import("./load-tsx.ts");
	const { createElement } = await import("react");
	const { renderToStaticMarkup } = await import("react-dom/server");
	const { FillLine } = await loadTsx(new URL("../src/components/android/FillLine.tsx", import.meta.url)) as {
		FillLine: (p: { pct: number | null; label?: string; done?: boolean }) => null;
	};
	const draw = (p: { pct: number | null; label?: string; done?: boolean }) => renderToStaticMarkup(createElement(FillLine, p));
	// With a label: a progressbar with its share, none while it has no number, 100 once done.
	assert.match(draw({ pct: 60, label: "Save" }), /role="progressbar" aria-label="Save" aria-valuemin="0" aria-valuemax="100" aria-valuenow="60"[^>]*--p:60/);
	assert.match(draw({ pct: null, label: "Save" }), /role="progressbar"(?![^>]*aria-valuenow)[^>]*data-wait="true"/);
	assert.match(draw({ pct: null, label: "Save", done: true }), /aria-valuenow="100"[^>]*--p:100/);
	// Without one (a busy button's, whose words give the share) it is hidden from screen readers.
	assert.match(draw({ pct: 60 }), /^<span class="b-fill" aria-hidden="true" style="--p:60"><i><\/i><\/span>$/);
});

// A component's source.
const tsx = (name: string) => readFileSync(new URL(`../src/components/android/${name}`, import.meta.url), "utf8");

test("Recent's Continue is the bench's small button: green means a running phone, never a button's decoration", () => {
	assert.ok(!css.includes("#continue-saved"), "no rule of its own in android.css");
	assert.match(tsx("SaveCards.tsx"), /<button id="continue-saved" type="button" className="b-btn small" disabled=\{!ready\}>\{CONTINUE_LABEL\}<\/button>/);
});

const tsxSrc = (name: string) => readFileSync(new URL(`../src/components/android/${name}`, import.meta.url), "utf8");

test("badge: on a wide page the stage's top eases 240 ms cubic-bezier(0, 0, .2, 1) as the strip comes and goes, not in full screen", () => {
	assert.equal(decls('#android[data-layout="wide"] #left[data-strip-moving]:not(:fullscreen)').transition, "padding .24s cubic-bezier(0, 0, .2, 1)");
	// Phone.tsx marks the stage while the strip comes or goes (the mode on or off), for 260 ms.
	const phone = tsxSrc("Phone.tsx");
	assert.match(phone, /data-strip-moving=\{stripMoving \|\| undefined\}/);
	assert.match(phone, /if \(wasStrip !== strip\) \{\n\t\tsetWasStrip\(strip\);\n\t\tsetStripMoving\(true\);\n\t\}/);
	assert.match(phone, /setTimeout\(\(\) => setStripMoving\(false\), MOVE_MS\)/);
	assert.match(phone, /const MOVE_MS = 260;/);
	// Reduced motion: style.css's rule stops it (it is not !important).
	assert.ok(!decls('#android[data-layout="wide"] #left[data-strip-moving]:not(:fullscreen)').transition!.includes("!important"));
});

/** bench.css's declarations for selector `sel` (every rule with that exact selector, merged). */
function benchRule(sel: string): Record<string, string> {
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	const found = [...bench.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.trim() === sel);
	assert.ok(found.length > 0, `bench.css has no rule ${sel}`);
	return Object.assign({}, ...found.map((m) => Object.fromEntries(m[2]!.split(";").map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()]))));
}

test("logcat: the Logcat pane is a column with the bottom panel's height, so its log box scrolls itself", () => {
	// The pane LogPane renders into: the bottom panel's Logcat pane, a flex column.
	const bottom = tsxSrc("BottomPanel.tsx");
	assert.match(bottom, /<div id="pane-logcat" className="b-pane" data-pane="logcat" [^>]*>\{logcat && <LogPane \/>\}<\/div>/);
	const pane = benchRule('#android .b-pane[data-pane="logcat"]');
	assert.deepEqual([pane.display, pane["flex-direction"]], ["flex", "column"]);
	// A wide page's panes have a definite height (a third of the room between the bars), for the box to flex in.
	assert.match(benchRule("#android .b-pane").height ?? "", /^calc\(/);
	const log = decls(".dbg-log");
	assert.deepEqual([log.flex, log["min-height"], log["overflow-y"]], ["1 1 0", "140px", "auto"]);
	// The phone layout's sheet gives the pane a definite height too: no rule of the old stacked page fixes the box.
	assert.ok(!css.includes('#android[data-layout="stack"] .dbg-log'));
	assert.match(benchRule('#android[data-layout="stack"] .b-pane:is([data-pane="logcat"], [data-pane="crashes"])').height ?? "", /^calc\(/);
	assert.ok(!css.includes('.dbg-pane[data-pane="log"]'), "no rule for the old Debug pane's log");
	// LogPane keeps that box at its newest line.
	const log2 = tsxSrc("LogPane.tsx");
	assert.match(log2, /className="dbg-log"/);
	assert.match(log2, /el\.scrollTop = el\.scrollHeight/);
});

test("debug: Device's rows fit the side panel, and the old Debug sheet's rules are gone", () => {
	const row = '.dbg-pane[data-pane="device"] .cc-card-row';
	// A part too wide to sit beside its label (a long select, Network's five speeds) goes under it, at the right, whole:
	// a select is never cut to its label's room, and the zone's field takes its line.
	assert.equal(decls(`${row} select.field`)["max-width"], "100%");
	assert.deepEqual([decls(`${row} input.field`).flex, decls(`${row} input.field`)["min-width"]], ["1 1 auto", "0"]);
	assert.equal(decls(row)["flex-wrap"], "wrap");
	assert.equal(decls(`${row} > :not(:first-child)`)["margin-left"], "auto");
	// Device's and adb's rows are the panel's own (no card), as the design draws them: Screen's select fits beside its label.
	const card = benchRule("#android .dbg-pane .cc-card");
	assert.deepEqual([card.padding, card.border, card.background], ["0", "0", "none"]);
	// The five speeds fit the card's width on their own line, touch included (this rule outranks the coarse one).
	assert.equal(decls('.dbg-pane[data-pane="device"] .android-seg-item')["padding-inline"], "6px");
	// The sheet's root, head and tabs have no element left.
	assert.doesNotMatch(css, /\.dbg[\s{,]|\.dbg-head|\.dbg-tabs|\.dbg-tab-n/);
});

test("crashes: stacked, the pane has a height and the list sits over the text, each scrolling itself", () => {
	// The rules' anchor: the bottom panel's Crashes pane.
	assert.match(tsxSrc("BottomPanel.tsx"), /<div id="pane-crashes" className="b-pane" data-pane="crashes" /);
	assert.equal(benchRule('#android[data-layout="stack"] .b-pane:is([data-pane="logcat"], [data-pane="crashes"])').height, "calc(var(--sheet-max) - 64px)");
	const grid = benchRule('#android[data-layout="stack"] .dbg-crashes');
	assert.deepEqual([grid["grid-template-columns"], grid["grid-template-rows"]], ["minmax(0, 1fr)", "minmax(0, 2fr) minmax(0, 3fr)"]);
	assert.equal(benchRule('#android[data-layout="stack"] .dbg-clist')["border-right"], "0");
	assert.equal(benchRule("#android .dbg-crashes").height, "100%");
	assert.equal(benchRule("#android .dbg-clist")["overflow-y"], "auto");
	assert.equal(benchRule("#android .dbg-ctext .dbg-trace").overflow, "auto");
});

test("layout: the phone and what is around it fit the window's height: wide the bars, the keys and the legal line; the phone layout's bars too", () => {
	// Every window: the chosen phone and its stage's paddings fit the window's height.
	for (const screen of [S, S2, nativeSize(S, 2)]) {
		for (let w = 320; w <= 2400; w += 20) {
			for (let h = 400; h <= 1500; h += 20) {
				for (const bottomOpen of [false, true]) {
					const { layout, phone } = chooseBench({ w, h }, screen, { panel: true, bottomOpen });
					const under = bottomOpen ? (h - TOP_H - STATUS_H) / 3 : TABS_H;
					if (layout === "wide") assert.ok(TOP_H + 2 * STAGE_PAD + phone.h + NAV_H + LEGAL_H + under + STATUS_H <= h + 1e-9, `${w}x${h}`);
				}
				const { layout: l, phone: p } = chooseBench({ w, h }, screen, { panel: false, bottomOpen: false });
				if (l === "stack") assert.ok(TOP_H + STACK_PAD + p.h + NAV_H + STACK_LEGAL_H + BAR_H <= h + 1e-9 && p.w <= w - 2 * STACK_PAD + 1e-9, `${w}x${h}`);
			}
		}
	}
});

test("layout: the stage keeps its place from the mode on to off", () => {
	// One link's walk on a person's phone: the mode on, a card, Accept, the AI's states, a drop, a save, the AI gone, Stop.
	const l = (state: LinkUi["state"]): LinkUi => ({ on: state !== "off", state, shown: null, words: state === "asking" ? ["maple", "river"] : null, who: null, path: null });
	const ask = { kind: "password" as const, reason: "Type the password" };
	const walk: Array<Partial<AgentUi>> = [
		{ link: l("waiting") }, { link: l("asking") }, { link: l("connecting") }, { state: "accepted", link: l("connected") },
		{ state: "driving", step: "Swipe up", link: l("connected") }, { state: "paused", link: l("connected") }, { state: "asking", ask, link: l("connected") },
		{ state: "person", ask, link: l("connected") }, { state: "driving", step: "Swipe up", link: l("lost") }, { state: "saving", link: l("connected") },
		{ link: l("ended") }, { state: "stopped", link: l("off"), linked: true },
	];
	const o = { hidden: false, viewer: false };
	const strip = (a: Partial<AgentUi>) => badgeStrip({ ...AGENT_NONE, ...a }, o);
	assert.equal(strip({}), false, "before the mode on");
	for (const a of walk) assert.equal(strip(a), true, `${a.state ?? "off"} ${a.link?.state}`);
	assert.equal(strip({ link: l("off"), linked: true }), false, "after the mode off");
	// A phone the AI opened keeps it always, also before its AI connects.
	assert.equal(strip({ by: "agent" }), true);
	// Phone.tsx marks #left while the strip stays, and bench.css then gives the stage's top its room.
	assert.match(tsxSrc("Phone.tsx"), /data-band=\{strip \|\| undefined\}/);
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	assert.match(bench, /\n#android #left\[data-band\]:not\(:fullscreen\) \{ padding-top: 56px; \}/);
});

test("layout: at 390 px an 80-character step takes two lines and Stop stays in view", () => {
	// At 390 px the stage is edge to edge, the strip 8 px in from each side; the pill is as wide as its words up to the
	// whole strip.
	assert.deepEqual([decls(".ai-top").left, decls(".ai-top").right], ["8px", "8px"]);
	assert.equal(decls(".ai-pill")["max-width"], "100%");
	assert.ok(!("container-type" in decls(".ai-bar")), "the pill is no container: its width is its words'");
	// The words wrap; Stop keeps its width, on the pill's own right end.
	assert.equal(decls(".ai-say")["min-width"], "0");
	assert.equal(decls(".ai-text")["min-width"], "0");
	assert.equal(decls(".ai-text")["overflow-wrap"], "anywhere");
	assert.equal(decls(".ai-acts").flex, "none");
	assert.equal(decls(".ai-pill .ai-act")["white-space"], "nowrap");
	// Measured in Chrome at 390 px (12 px Geist, Stop 11.5 px): the Stop pill, the step's text box beside it, and "AI · "
	// with the 80-character step on one line. Chrome drew the step in two lines, Stop's right end at STOP_RIGHT.
	const STOP_W = 59.4, TEXT_W = 254.6, LINE_W = 471.9, STOP_RIGHT = 367;
	assert.ok(STOP_W >= 2 * 9 + 2 + 9 + 5, "Stop: 2 × 9 px, its 1 px edges, the square, the gap and the word");
	assert.ok(LINE_W > TEXT_W, "one line does not hold the step");
	assert.ok(LINE_W <= 2 * TEXT_W, "two lines do");
	assert.ok(STOP_RIGHT <= 390 - 8, "Stop's right end in the window");
});

test("rail: the names under the icons; Files, Debug and AI are dim and off before Android runs", async () => {
	const rail = readFileSync(new URL("../src/components/android/Rail.tsx", import.meta.url), "utf8");
	const { RAIL_NAMES } = await import("../src/wasmdroid-text.ts");
	assert.deepEqual(Object.values(RAIL_NAMES), ["Phones", "Files", "Debug", "AI", "Internet", "Settings"]);
	// Each button: its icon, then its name under it (the item is a column).
	assert.match(rail, /\{icon\}<span className="b-rail-name">\{RAIL_NAMES\[p\]\}<\/span>\{mark\}/);
	const items = [...rail.matchAll(/<Item id="([\w-]+)" p="(\w+)"[^\n]*/g)];
	assert.deepEqual(items.map((m) => m[2]), ["phones", "files", "debug", "ai", "net", "settings"]);
	// The nav holds the six buttons and nothing else, so Settings is directly below Internet.
	assert.deepEqual(items.map((m) => m[1]), ["rail-phones", "row-files", "row-debug", "row-ai", "rail-net", "settings"]);
	const nav = /<nav id="android-rail" className="b-rail" aria-label="Panels">\n([\s\S]*?)\n\t+<\/nav>/.exec(rail)?.[1] ?? "";
	const parts = [...nav.matchAll(/<Item [\s\S]*? \/>(?=\n|$)/g)];
	assert.equal(parts.length, 6);
	assert.equal(nav.replace(/<Item [\s\S]*? \/>(?=\n|$)/g, "").trim(), "", "nothing in the nav but the buttons");
	assert.match(rail, /<Item id="rail-net"[^\n]*\/>\n\t+<Item id="settings"[^\n]*\/>\n\t+<\/nav>/);
	const off = Object.fromEntries(items.map((m) => [m[2], /\boff=\{(\w+)\}/.exec(m[0])?.[1] ?? null]));
	assert.deepEqual(off, { phones: null, files: "filesIsOff", debug: "debugIsOff", ai: "agentIsOff", net: null, settings: null });
	assert.match(rail, /const filesIsOff = useAndroidUi\(filesOff\), debugIsOff = useAndroidUi\(debugOff\), agentIsOff = useAndroidUi\(agentOff\);/);
	// Before Android runs (a fresh store: nothing runs yet) the three are off.
	const ui = await import("../src/android-ui.ts");
	const s = ui.androidUi.get();
	assert.equal(s.runningSince, null);
	assert.deepEqual([ui.filesOff(s), ui.debugOff(s), ui.agentOff(s)], [true, true, true]);
	// Dim, as a column with the name under the icon.
	const css = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	assert.match(css, /#android \.b-rail-item \{\n\tposition: relative; display: flex; flex-direction: column; align-items: center;/);
	assert.match(css, /#android \.b-rail-item:disabled \{ opacity: \.4; cursor: default; \}/);
	assert.ok(!css.includes("b-rail-rule"), "no spacer pins Settings to the foot");
});

test("stage: the start block is inside #left, the pill and the legal line outside", () => {
	const phone = readFileSync(new URL("../src/components/android/Phone.tsx", import.meta.url), "utf8");
	const left = phone.slice(phone.indexOf('<main id="left"'), phone.indexOf("</main>"));
	assert.ok(left.includes("<StartBlock "), "the start block in the screen, in #left");
	assert.ok(!phone.includes("b-nav") && !phone.includes("<LegalFoot"), "the pill and the legal line are not the phone's");
	const stage = readFileSync(new URL("../src/components/android/Stage.tsx", import.meta.url), "utf8");
	const at = { phone: stage.indexOf("<Phone />"), nav: stage.indexOf('<nav className="b-nav"'), legal: stage.indexOf("<LegalFoot />") };
	assert.ok(at.phone > 0 && at.phone < at.nav && at.nav < at.legal, "the phone, then the pill, then the legal line, side by side in the stage");
	for (const id of ["row-back", "row-home", "row-apps"]) assert.ok(stage.slice(at.nav, at.legal).includes(`id="${id}"`), id);
	// The pill keeps its room before Start (hidden, not gone), so the phone does not move at Start.
	assert.match(stage, /data-landing=\{landing \|\| undefined\} inert=\{landing\}/);
	const css = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	assert.match(css, /#android \.b-nav\[data-landing\] \{ visibility: hidden; \}/);
});

test("overlay: the side panel over the stage ends above the bottom panel's tabs, and above the open bottom panel", () => {
	const over = benchRule('#android[data-layout="wide"][data-side="overlay"] .b-side');
	// Out of its grid area: an absolute grid item's area is its containing block, which would move it right of the rail
	// and below the top bar by their sizes.
	assert.deepEqual([over.position, over["grid-area"], over.top, over.left], ["absolute", "auto", "var(--top-h)", "var(--rail-w)"]);
	assert.equal(over.bottom, "calc(var(--status-h) + var(--tabs-h))");
	// Open, the bottom row is a third of the room between the bars (the grid's 2fr / 1fr).
	assert.equal(benchRule('#android[data-layout="wide"][data-side="overlay"][data-bottom="open"] .b-side').bottom,
		"calc(var(--status-h) + (100dvh - var(--top-h) - var(--status-h)) / 3)");
	assert.equal(benchRule('#android[data-layout="wide"][data-bottom="open"]')["grid-template-rows"], "var(--top-h) minmax(0, 2fr) minmax(0, 1fr) var(--status-h)");
});

test("start: a long label ends in an ellipsis inside Start; the icon and the Enter cap stay whole", () => {
	const block = tsxSrc("StartBlock.tsx");
	assert.match(block, /<span className="b-start-l"><PlayIcon size=\{12\} \/><span className="b-start-t">\{label\}<\/span><\/span>/);
	const l = benchRule("#android .b-start-l");
	assert.deepEqual([l.display, l["min-width"], l["text-overflow"]], ["inline-flex", "0", undefined], "no ellipsis on a flex box");
	const t = benchRule("#android .b-start-t");
	assert.deepEqual([t["min-width"], t.overflow, t["text-overflow"], t["white-space"]], ["0", "hidden", "ellipsis", "nowrap"]);
	assert.equal(benchRule("#android .b-start .b-kbd").flex, "none");
});

test("the news sign: in the wide top bar it stands on the bar's lower edge right of What's new, whole inside the window", () => {
	const r = benchRule('#android[data-layout="wide"] .b-top .news-sign');
	assert.deepEqual([r.left, r.right, r["margin-left"]], ["100%", "auto", "4px"]);
	// The button is 26 px, centred in the bar: the sign's hands straddle the bar's lower edge as they do a button's top.
	assert.equal(r.bottom, "calc((var(--top-h) - 26px) / -2 - 2.5px)");
	assert.equal(benchRule("#android .b-top .android-link-tile").height, "26px");
});

test("Install APK: with its ? and file input it stands after the brand row, the download sign on it", () => {
	const bar = tsxSrc("TopBar.tsx");
	const at = (s: string) => { const i = bar.indexOf(s); assert.ok(i >= 0, s); return i; };
	// The chip's part comes first: a wide page draws nothing of it, the phone layout draws it before the group.
	const [brand, end, group] = [at("<BrandRow />"), at('<div className="b-top-end">'), at('<div className="b-top-apk">')];
	assert.ok(brand < end && end < group);
	// Keyed, so a change of layout moves the two buttons instead of making new ones (android.ts holds Install APK).
	assert.match(bar, /<button id="row-apk" key="apk"/);
	assert.match(bar, /<button key="ask" /);
	assert.match(bar, /<DownloadIcon size=\{18\}/);
	assert.ok(!bar.includes("PlusIcon"));
	// The "?" panel hangs from the group's right edge in both layouts, so a narrow wide window does not cut it.
	assert.equal(benchRule("#android .b-top-apk").position, "relative");
	const panel = benchRule("#android .b-top .android-apk-panel");
	assert.deepEqual([panel.left, panel.right], ["auto", "0"]);
	assert.ok(!readFileSync(new URL("../src/bench.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").includes('#android[data-layout="stack"] .b-top .android-apk-panel'));
});

test("top bar: the markup's order is the order shown, in both layouts", async (t) => {
	const ui = await phoneLayout(t, true);
	const order = async () => [...(await draw("TopBar.tsx", "TopBar")).matchAll(/id="(row-apk|chip-save|chip-bell)"|class="[^"]*\b(cc-apk-q)\b/g)].map((m) => m[1] ?? m[2]);
	assert.deepEqual(await order(), ["chip-save", "chip-bell", "cc-apk-q", "row-apk"]);
	ui.androidUi.set({ layout: "wide" });
	// The chip's part is in the markup on a wide page too, and drawn nowhere there.
	assert.deepEqual(await order(), ["chip-save", "chip-bell", "row-apk", "cc-apk-q"]);
	assert.equal(benchRule('#android[data-layout="wide"] .b-top-end').display, "none");
	for (const m of readFileSync(new URL("../src/bench.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]*(?:b-top|cc-apk-q|row-apk|b-chip)[^{}]*)\{([^{}]*)\}/g)) assert.doesNotMatch(m[2]!, /(^|;)\s*order\s*:/, m[1]);
});

test("room for the mascot: while there is news What's new keeps the sign's width clear after it", async (t) => {
	const { signWidth, bubble } = await import("../src/wasmdroid-sign.ts");
	const { newsSign } = await import("../src/wasmdroid-news.ts");
	const { WHATS_NEW } = await import("../src/wasmdroid-text.ts");
	assert.equal(signWidth(null), 55.5);
	assert.equal(signWidth("v13.1"), (bubble("v13.1").headX + 37) * 1.5);
	const ui = await phoneLayout(t, true);
	ui.androidUi.set({ layout: "wide", news: true });
	const tag = newsSign(true, WHATS_NEW[0]!)!.tag;
	const tile = async () => /<button type="button" class="android-link-tile android-news"[^>]*>/.exec(await draw("BrandRow.tsx", "BrandRow"))![0];
	assert.ok((await tile()).includes(`style="margin-right:calc(${signWidth(tag)}px + 4px)"`), await tile());
	assert.match(await draw("BrandRow.tsx", "BrandRow"), new RegExp(`<svg class="news-sign"[^>]* width="${signWidth(tag)}"`));
	ui.androidUi.set({ news: false });
	assert.ok(!(await tile()).includes("style="));
});

test("start: the human check (#ts) is under Start, in its foot, rendered always", () => {
	const block = tsxSrc("StartBlock.tsx");
	const foot = block.indexOf('<div className="b-start-foot">');
	assert.ok(foot > 0);
	assert.ok(!block.slice(0, foot).includes('id="ts"'), "not above Start");
	const start = block.indexOf('id="start"', foot), ts = block.indexOf('<div id="ts" className="android-ts" />', foot);
	assert.ok(start > foot && ts > start, "Start, then the check");
});

test("full screen: the strip, cards, tap mark, portal and HUD are inside #left", () => {
	const phone = readFileSync(new URL("../src/components/android/Phone.tsx", import.meta.url), "utf8");
	const left = phone.slice(phone.indexOf('<main id="left"'), phone.indexOf("</main>"));
	for (const part of ["<AgentBadge />", "<TapMark />", "<FilesPortal />", '<FilesHud where="stage" />', '<FilesHud where="phone" />', "<FilesLive />"]) assert.ok(left.includes(part), part);
	const badge = readFileSync(new URL("../src/components/android/AgentBadge.tsx", import.meta.url), "utf8");
	const bar = badge.slice(badge.indexOf('className={b.card ? "ai-bar ai-card" : "ai-bar ai-pill"}'));
	assert.ok(bar.length < badge.length && bar.includes("<AgentAsk ") && bar.includes("<AgentAccept "), "both cards in the strip's section");
	// Full screen shows #left (This phone's #row-full and the command list run toggleFullScreen).
	assert.match(readFileSync(new URL("../src/commands.ts", import.meta.url), "utf8"), /export const toggleFullScreen = [^\n]*document\.getElementById\("left"\)\?\.requestFullscreen\(\)/);
	assert.match(readFileSync(new URL("../src/components/android/ThisPhone.tsx", import.meta.url), "utf8"), /<button id="row-full" type="button" className="b-item" onClick=\{toggleFullScreen\}>/);
});

test("drop targets: over the stage while a file drag shows them, the one under the pointer filled as a primary control; neutral, no motion", async (t) => {
	const ui = await import("../src/android-ui.ts");
	const { DROP_TARGETS } = await import("../src/wasmdroid-text.ts");
	const { loadTsx } = await import("./load-tsx.ts");
	const { createElement } = await import("react");
	const { renderToStaticMarkup } = await import("react-dom/server");
	const was = ui.androidUi.get();
	t.after(() => ui.androidUi.set({ drop: was.drop }));
	const m = await loadTsx(new URL("../src/components/android/DropTargets.tsx", import.meta.url));
	const draw = (drop: typeof was.drop) => {
		ui.androidUi.set({ drop });
		return renderToStaticMarkup(createElement(m.DropTargets as () => null));
	};
	const shown = (html: string) => [...html.matchAll(/<div class="b-drop" data-drop="(\w+)"( data-at="true")?>[\s\S]*?<b>([^<]+)<\/b><\/div>/g)].map((x) => [x[1], !!x[2], x[3]]);
	assert.equal(draw(null), "", "no drag: nothing over the stage");
	assert.deepEqual(shown(draw({ targets: ["install", "download"], at: "install" })), [["install", true, "Install the app"], ["download", false, "Add to Download"]]);
	assert.deepEqual(shown(draw({ targets: ["install", "download"], at: null })), [["install", false, "Install the app"], ["download", false, "Add to Download"]]);
	assert.deepEqual(shown(draw({ targets: ["download"], at: "download" })), [["download", true, "Add to Download"]]);
	assert.deepEqual(DROP_TARGETS, { install: "Install the app", download: "Add to Download" });
	// Dashed in a neutral line; the one under the pointer solid, filled as a primary control (the dark theme's white one).
	const box = benchRule("#android .b-drops"), drop = benchRule("#android .b-drop"), at = benchRule("#android .b-drop[data-at]");
	const dark = benchRule(':root[data-theme="dark"] #android .b-drop[data-at]'), pri = benchRule("#android .b-btn.primary"), darkPri = benchRule(':root[data-theme="dark"] #android .b-btn.primary');
	assert.equal(drop.border, "2px dashed var(--faint)");
	assert.deepEqual([at["border-style"], at["border-color"], at.background, at.color, at["box-shadow"]], ["solid", pri["border-color"], pri.background, pri.color, pri["box-shadow"]]);
	assert.deepEqual([dark["border-color"], dark.background, dark.color, dark["box-shadow"]], [darkPri["border-color"], darkPri.background, darkPri.color, darkPri["box-shadow"]]);
	for (const r of [box, drop, at, dark]) assert.ok(!("animation" in r) && !("transition" in r), JSON.stringify(r));
	// Over the stage's phone and its parts, under the side panel that lies over the stage (z-index 20).
	assert.deepEqual([box.position, box.inset], ["absolute", "14px"]);
	assert.ok(Number(box["z-index"]) > 3 && Number(box["z-index"]) < Number(benchRule('#android[data-layout="wide"][data-side="overlay"] .b-side')["z-index"]), box["z-index"]);
	// The page's dashed outline round the phone during a drag (a blue line) is gone: the targets say where a drop goes.
	assert.ok(!css.includes("#android.drop"));
});

test("bottom: the terminal pane is hidden by visibility, never display:none or unmount", async (t) => {
	const ui = await import("../src/android-ui.ts");
	const { loadTsx } = await import("./load-tsx.ts");
	const { createElement } = await import("react");
	const { renderToStaticMarkup } = await import("react-dom/server");
	const was = ui.androidUi.get(), B = was.bench;
	t.after(() => ui.androidUi.set({ layout: was.layout, phase: was.phase, bench: was.bench }));
	const m = await loadTsx(new URL("../src/components/android/BottomPanel.tsx", import.meta.url));
	type Part = Pick<typeof was, "phase" | "layout" | "bench">;
	const at = (phase: Part["phase"], layout: Part["layout"], bottom: Part["bench"]["bottom"], bottomOpen: boolean): Part => ({ phase, layout, bench: { ...B, bottom, bottomOpen } });
	const states: Array<[string, Part]> = [
		["landing", at("landing", "wide", "logcat", false)], ["wide, closed", at("phone", "wide", "terminal", false)],
		["wide, Logcat", at("phone", "wide", "logcat", true)], ["wide, Transfers", at("phone", "wide", "transfers", true)],
		["wide, Terminal", at("phone", "wide", "terminal", true)], ["stack, Terminal", at("phone", "stack", "terminal", true)],
		["stack, Crashes", at("phone", "stack", "crashes", true)], ["stack, closed", at("phone", "stack", "terminal", false)],
	];
	// In every state the pane and its terminal host are there, once: a tab switch, a closed panel or a crossing unmounts nothing.
	for (const [name, s] of states) {
		ui.androidUi.set(s);
		const html = renderToStaticMarkup(createElement(m.BottomPanel as () => null));
		assert.equal(html.match(/id="term-host"/g)?.length, 1, name);
		const pane = /<div id="pane-terminal"[^>]*>/.exec(html)?.[0] ?? "";
		assert.ok(pane && !/\shidden=/.test(pane), `${name}: ${pane}`);
		const shown = s.phase === "phone" && s.layout === "wide" && s.bench.bottomOpen && s.bench.bottom === "terminal";
		const panel = /<section id="term-panel"[^>]*>/.exec(html)?.[0] ?? "";
		assert.deepEqual([/ data-hidden=""/.test(panel), / inert=""/.test(panel)], [!shown, !shown], `${name}: ${panel}`);
	}
	// No rule takes the terminal's parts out with display: none or sizes its box to nothing; hidden is visibility.
	const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "");
	const sheets = [strip(css), strip(readFileSync(new URL("../src/bench.css", import.meta.url), "utf8"))];
	const terminal = /term-panel|term-host|term-pty|pane-terminal|data-pane="terminal"|\.b-bottom\b|\.b-pane(?![\w-]|\[data-pane="(?!terminal))/;
	const hits = sheets.flatMap((sheet) => [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((r) => ({ sel: r[1]!.trim().replace(/\s+/g, " "), body: r[2]! })).filter((r) => terminal.test(r.sel)));
	assert.ok(hits.length > 8, String(hits.length));
	for (const r of hits) assert.ok(!/(^|;)\s*display:\s*none/.test(r.body), `${r.sel}: display none`);
	for (const r of hits.filter((x) => /term-panel|term-host|term-pty/.test(x.sel))) assert.ok(!/(^|;)\s*(height|width):\s*0(px)?\s*(;|$)/.test(r.body), `${r.sel}: no size`);
	assert.match(css, /#term-panel\[data-hidden\] \{ visibility: hidden; \}/);
	assert.equal(benchRule('#android .b-pane[data-pane="terminal"]:not([data-on])').visibility, "hidden");
	// The phone layout keeps the panel laid out off the line console's sheet: a box of its own, its height not zero.
	const stacked = benchRule('#android[data-layout="stack"] #term-panel');
	assert.deepEqual([stacked.position, stacked.height], ["fixed", "40dvh"]);
});

// The phone layout: the tab bar, the sheets and the chip (TabBar.tsx, Sheet.tsx, SidePanel.tsx, BottomPanel.tsx, TopBar.tsx).
/** A global for one test (document, location: the panels read them while they draw). */
function stubGlobal(t: { after(f: () => void): void }, name: string, value: unknown) {
	const was = Object.getOwnPropertyDescriptor(globalThis, name);
	Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
	t.after(() => (was ? Object.defineProperty(globalThis, name, was) : void delete (globalThis as Record<string, unknown>)[name]));
}
/** The store as a test found it, set back after it; and a phone layout's state to start from. */
async function phoneLayout(t: { after(f: () => void): void }, running: boolean) {
	const ui = await import("../src/android-ui.ts");
	const was = ui.androidUi.get();
	t.after(() => ui.androidUi.set(was));
	stubGlobal(t, "document", { fullscreenElement: null, activeElement: null, getElementById: () => null, querySelector: () => null });
	stubGlobal(t, "location", { pathname: "/", origin: "http://127.0.0.1", href: "http://127.0.0.1/", search: "", hash: "" });
	ui.androidUi.set({
		layout: "stack", phase: running ? "phone" : "landing", runningSince: running ? 1 : null, ended: false, saving: false, receive: null,
		term: { ...was.term, ready: running }, bench: { ...was.bench, panel: null, bottomOpen: false, bottom: "logcat", bell: [], closed: [] },
	});
	return ui;
}
const draw = async (file: string, name: string, props: object = {}) => {
	const { loadTsx } = await import("./load-tsx.ts");
	const { createElement } = await import("react");
	const { renderToStaticMarkup } = await import("react-dom/server");
	const m = await loadTsx(new URL(`../src/components/android/${file}`, import.meta.url));
	return renderToStaticMarkup(createElement(m[name] as (p: object) => null, props));
};
/** The opening tag of the element with id `id` in `html`. */
const tagOf = (html: string, id: string) => new RegExp(`<[a-z]+ id="${id}"[^>]*>`).exec(html)?.[0] ?? "";
/** The element with class `cls` (its first), its whole markup up to its own end tag (no nesting of the same tag). */
const partOf = (html: string, open: RegExp, tag: string) => {
	const m = open.exec(html);
	if (!m) return "";
	return html.slice(m.index, html.indexOf(`</${tag}>`, m.index) + tag.length + 3);
};

test("tabs: five tabs; More holds Internet, Settings, About, What's new and Source", async (t) => {
	const ui = await phoneLayout(t, false);
	const text = await import("../src/wasmdroid-text.ts");
	const bar = await draw("TabBar.tsx", "TabBar");
	assert.match(bar, /^<nav id="android-tabbar" class="b-tabbar" aria-label="Panels">/);
	const items = [...bar.matchAll(/<button id="([\w-]+)" type="button" class="b-tabbar-item"([^>]*)>[\s\S]*?<span class="b-tabbar-name">([^<]+)<\/span>/g)]
		.map((m) => [m[1], m[3], / disabled=""/.test(m[2]!)]);
	// Phones, Files, Debug, AI, More, in the rail's order; Files, Debug and AI off before Android runs.
	assert.deepEqual(items, [["tabbar-phones", "Phones", false], ["tabbar-files", "Files", true], ["tabbar-debug", "Debug", true], ["tabbar-ai", "AI", true], ["tabbar-more", "More", false]]);
	assert.deepEqual(ui.TABBAR_IDS, { phones: "tabbar-phones", files: "tabbar-files", debug: "tabbar-debug", ai: "tabbar-ai", more: "tabbar-more" });
	// More holds Internet and Settings: either one's sheet lights More, and Settings in the phone layout is More.
	ui.uiPanel("settings");
	assert.deepEqual([ui.androidUi.get().bench.panel, ui.panelShown(ui.androidUi.get()), ui.tabBarShown(ui.androidUi.get())], ["more", "settings", "more"]);
	assert.match(tagOf(await draw("TabBar.tsx", "TabBar"), "tabbar-more"), /aria-expanded="true" aria-controls="android-settings" data-on="true"/);
	ui.uiPanel("net");
	assert.equal(ui.tabBarShown(ui.androidUi.get()), "more");
	// The More sheet: the Settings panel (its search and rows), headed More, with Internet, the terminal, About, What's new
	// and Source over its rows; on a wide page that panel is Settings, without them.
	ui.uiPanel("more");
	const side = await draw("SidePanel.tsx", "SidePanel");
	const more = partOf(side, /<section id="android-settings"/, "section");
	assert.match(more, /^<section id="android-settings" class="b-panel" role="region" aria-label="More" data-on="true"/);
	assert.match(more, /<h2>More<\/h2>/);
	const rows = partOf(more, /<nav class="b-more" aria-label="More">/, "nav");
	assert.deepEqual([...rows.matchAll(/<(?:button|a) [^>]*class="b-more-row"[^>]*>[\s\S]*?<span>([^<]+)<\/span>/g)].map((m) => m[1]!.replace(/&#x27;/g, "'")),
		["Internet", "Terminal", "About", text.NEWS_LABEL, "Source"]);
	assert.match(rows, /<a href="[^"]+" target="_blank" rel="noopener" class="b-more-row">/, "Source opens in a new tab, so the phone stays");
	assert.ok(more.indexOf('<nav class="b-more"') < more.indexOf('class="field b-search"'), "More's own rows first, then Settings' search and rows");
	// While there is news, What's new carries the newest version as a tag and its name says so (the top bar's sign is hidden).
	assert.ok(!rows.includes("b-more-new"), "no tag without news");
	ui.androidUi.set({ news: true });
	const news = partOf(partOf(await draw("SidePanel.tsx", "SidePanel"), /<section id="android-settings"/, "section"), /<nav class="b-more" aria-label="More">/, "nav");
	const { newsSign } = await import("../src/wasmdroid-news.ts");
	const sign = newsSign(true, text.WHATS_NEW[0]!)!;
	assert.match(news, new RegExp(`<button type="button" class="b-more-row" aria-label="${sign.label.replace(/'/g, "&#x27;")}"><svg[^]*?</svg><span>What&#x27;s new</span><b class="b-more-new" aria-hidden="true">${sign.tag}</b><svg`));
	ui.androidUi.set({ news: false });
	ui.androidUi.set({ layout: "wide", bench: { ...ui.androidUi.get().bench, panel: "settings" } });
	const wide = partOf(await draw("SidePanel.tsx", "SidePanel"), /<section id="android-settings"/, "section");
	assert.match(wide, /<h2>Settings<\/h2>/);
	assert.match(wide, /<nav class="b-more" aria-label="More" hidden="">/);
});

test("sheets: each panel opens as a sheet and the phone stays in view", async (t) => {
	const ui = await phoneLayout(t, true);
	// The phone layout's grid: the top bar, the stage, the sheet's row, the tab bar; the rail and the status bar give way.
	const grid = benchRule('#android[data-layout="stack"]');
	assert.equal(grid["grid-template-rows"], "var(--top-h) minmax(0, 1fr) auto calc(var(--bar-h) + var(--sb))");
	assert.equal(grid["grid-template-areas"], '"top" "stage" "sheet" "tabbar"');
	// Both layouts keep clear of the safe area: the phone layout's tab bar takes the bottom inset, the wide page pads it.
	assert.equal(grid.padding, "var(--st) var(--sr) 0 var(--sl)");
	assert.equal(benchRule('#android[data-layout="wide"]').padding, "var(--st) var(--sr) var(--sb) var(--sl)");
	assert.equal(benchRule('#android[data-layout="stack"] .b-rail').display, "none");
	assert.equal(benchRule('#android[data-layout="stack"] .b-status').display, "none");
	assert.equal(benchRule("#android .b-tabbar").display, "none", "not on a wide page");
	assert.equal(benchRule('#android[data-layout="stack"] .b-tabbar')["grid-area"], "tabbar");
	// A sheet is in the flow under the stage, at most half the window high: the stage keeps the rest and the phone fits in it
	// (#left takes what the pill and the legal line leave; the frame is sized by #left's box, never covered by the sheet).
	const sheet = benchRule('#android[data-layout="stack"] .b-side');
	assert.deepEqual([sheet["grid-area"], sheet["align-self"], sheet["max-height"], sheet.position], ["sheet", "end", "var(--sheet-max)", "relative"]);
	assert.match(benchRule('#android[data-layout="stack"]')["--sheet-max"]!, /^clamp\(/, "half the window at most, less on a short one (below)");
	assert.equal(benchRule('#android[data-layout="stack"] .b-bottom')["grid-area"], "sheet");
	assert.equal(benchRule('#android[data-layout="stack"] .b-bottom')["align-self"], "end");
	assert.equal(benchRule("#android #left").flex, "1 1 0");
	assert.match(decls(".android-frame").width ?? "", /100cqh/);
	// It slides up from the tab bar (which lies over it while it moves), and not under reduced motion; a bottom tab's sheet
	// as one (its head and its pane together) while it is a sheet: the terminal's fixed panel is not one, and a switch
	// between its tabs keeps data-sheet, so it does not slide again.
	assert.match(readFileSync(new URL("../src/bench.css", import.meta.url), "utf8"), /\n#android\[data-layout="stack"\] :is\(\.b-side, \.b-bottom\[data-sheet\], \.ai-sheet\) \{ animation: b-sheet-up \.2s /);
	assert.match(tsxSrc("BottomPanel.tsx"), /const sheet = useAndroidUi\(\(s\) => s\.layout === "stack" && s\.bench\.bottomOpen && s\.bench\.bottom !== "terminal"\);/);
	assert.equal(readFileSync(new URL("../src/bench.css", import.meta.url), "utf8").match(/@keyframes b-sheet-up \{ from \{ translate: 0 100%; \} \}/)?.length, 1);
	assert.match(readFileSync(new URL("../src/bench.css", import.meta.url), "utf8"), /@media \(prefers-reduced-motion: reduce\) \{\s*#android\[data-layout="stack"\] :is\(\.b-side, \.b-bottom\[data-sheet\], \.ai-sheet\) \{ animation: none; \}/);
	assert.ok(Number(benchRule('#android[data-layout="stack"] .b-tabbar')["z-index"]) > Number(sheet["z-index"]));
	// Each panel is the side panel's own region: one sheet, its grab handle first, every panel in it (One DOM: no copy).
	const side = await draw("SidePanel.tsx", "SidePanel");
	assert.match(side, /^<aside id="android-side" class="b-side b-sheet" aria-label="Side panel"><div class="b-grab" aria-hidden="true"><i><\/i><\/div><section id="phones-panel"/);
	for (const id of ["phones-panel", "files-panel", "debug-panel", "ai-panel", "net-panel", "android-settings"]) assert.equal(side.split(`id="${id}"`).length, 2, id);
	// Each opens as the one sheet: a bottom tab's sheet closes, the stage keeps the phone.
	for (const p of ["phones", "files", "debug", "ai", "net", "more"] as const) {
		ui.uiBottom("logcat");
		ui.uiPanel(p);
		assert.deepEqual([ui.androidUi.get().bench.panel, ui.androidUi.get().bench.bottomOpen], [p, false], p);
		assert.equal(ui.tabBarShown(ui.androidUi.get()), ui.TABBAR_OF_PANEL[p === "more" ? "settings" : p], p);
	}
	// A drag down on the grab (or the head) closes it past a quarter of its height, 80 px at most; a little goes back.
	const { dragCloses } = await (await import("./load-tsx.ts")).loadTsx(new URL("../src/components/android/Sheet.tsx", import.meta.url)) as { dragCloses: (dy: number, h: number) => boolean };
	assert.deepEqual([dragCloses(79, 400), dragCloses(80, 400), dragCloses(49, 200), dragCloses(50, 200), dragCloses(0, 0), dragCloses(-30, 400)], [false, true, false, true, false, false]);
	// The grab is the phone layout's; Esc closes the sheet from the panel (escCloses), its Close gives the focus to its tab.
	assert.equal(benchRule("#android .b-grab").display, "none");
	assert.equal(benchRule('#android[data-layout="stack"] .b-grab')["touch-action"], "none");
	const src = tsxSrc("SidePanel.tsx");
	assert.match(src, /function closePanel\(back: string, item: TabBarItem\) \{\n\tflushSync\(\(\) => uiPanel\(null\)\);\n\tfocusOpener\(back, item\);/);
	assert.match(tsxSrc("Sheet.tsx"), /document\.getElementById\(androidUi\.get\(\)\.layout === "stack" \? TABBAR_IDS\[item\] : wide\)\?\.focus\(\{ preventScroll: true \}\);/);
	// The phone stays in view: chooseBench's phone at 390 x 844 is the stage's with no sheet, at the screen's ratio.
	const { phone } = chooseBench({ w: 390, h: 844 }, S, { panel: false, bottomOpen: false });
	assert.equal(phone.h, Math.min((390 - 2 * STACK_PAD) * 16 / 9, 844 - TOP_H - STACK_PAD - NAV_H - STACK_LEGAL_H - BAR_H));
	assert.deepEqual([BAR_H, STACK_PAD], [56, 8]);
	assert.equal(benchRule('#android[data-layout="stack"]')["--bar-h"], `${BAR_H}px`);
	assert.equal(benchRule('#android[data-layout="stack"]')["--stage-pad"], `${STACK_PAD}px`);
	assert.equal(benchRule('#android[data-layout="stack"]')["--top-h"], `${TOP_H}px`);
});

test("sheets: on a short window an open sheet leaves the phone its floor, and the legal line is not drawn while one shows", async (t) => {
	const L = await import("../src/android-layout.ts");
	assert.deepEqual([L.SHEET_MIN_H, L.PHONE_MIN_H], [160, 120]);
	// The room for the phone and a sheet: the window less the top bar, the tab bar, the stage's padding and the key pill.
	assert.equal(L.sheetRoom(844), 844 - TOP_H - BAR_H - STACK_PAD - NAV_H);
	// A full sheet and the phone it leaves, by window (each the phone layout): at least 120 px where the room keeps both
	// floors, never 0 where it has more than the sheet's; at 390 x 844 more than the 218 px the phone had before.
	const table: Array<[w: number, h: number, sheet: number, phone: number]> = [[844, 390, 160, 78], [360, 640, 320, 168], [390, 844, 422, 270], [1280, 500, 228, 120]];
	for (const [w, h, sheet, phoneH] of table) {
		assert.equal(chooseBench({ w, h }, S, { panel: true, bottomOpen: false }).layout, "stack", `${w}x${h}`);
		const room = L.sheetRoom(h), phone = L.sheetPhone({ w, h }, S);
		assert.deepEqual([L.sheetMax(h), phone.h], [sheet, phoneH], `${w}x${h}`);
		if (room - L.SHEET_MIN_H >= L.PHONE_MIN_H) assert.ok(phone.h >= L.PHONE_MIN_H, `${w}x${h}`);
		if (room > L.SHEET_MIN_H) assert.ok(phone.h > 0, `${w}x${h}`);
		assert.ok(Math.abs(phone.w / phone.h - 9 / 16) < 1e-12);
	}
	assert.ok(L.sheetPhone({ w: 390, h: 844 }, S).h > 218);
	// Every phone-layout window: the sheet from 160 px up to half the window (160 where half is less), the phone at least
	// 120 px whenever the window holds both floors, and below that the sheet keeps 160 px.
	for (let w = 320; w <= 2400; w += 20) {
		for (let h = 300; h <= 1600; h += 10) {
			if (chooseBench({ w, h }, S, { panel: true, bottomOpen: false }).layout !== "stack") continue;
			const m = L.sheetMax(h), room = L.sheetRoom(h);
			assert.ok(m >= L.SHEET_MIN_H && m <= Math.max(L.SHEET_MIN_H, h / 2), `${w}x${h}: ${m}`);
			if (room - L.SHEET_MIN_H >= L.PHONE_MIN_H) assert.ok(room - m >= L.PHONE_MIN_H - 1e-9, `${w}x${h}`);
			else assert.equal(m, L.SHEET_MIN_H, `${w}x${h}`);
		}
	}
	// bench.css caps the sheet with the same numbers (the safe areas too).
	const stack = benchRule('#android[data-layout="stack"]');
	assert.equal(stack["--sheet-max"], `clamp(${L.SHEET_MIN_H}px, calc(100dvh - var(--st) - var(--sb) - var(--top-h) - var(--bar-h) - var(--stage-pad) - var(--nav-h) - ${L.PHONE_MIN_H}px - var(--band-h) - var(--notes-h)), 50dvh)`);
	assert.deepEqual([stack["--top-h"], stack["--bar-h"], stack["--stage-pad"], stack["--nav-h"]], [`${TOP_H}px`, `${BAR_H}px`, `${STACK_PAD}px`, `${NAV_H}px`]);
	// The legal line under the phone is not drawn while a sheet shows in the phone layout (More's foot has it): a panel's,
	// a bottom tab's or the accept card; the line console is fixed over the keyboard, so it stays; with no sheet it stays.
	assert.equal(benchRule('#android[data-layout="stack"][data-sheet] .b-stage .android-legal').display, "none");
	const ui = await phoneLayout(t, true);
	const shows = (o: object, accept = false) => {
		ui.androidUi.set((s) => ({ bench: { ...s.bench, panel: null, bottomOpen: false, ...o } }));
		return ui.sheetShows(ui.androidUi.get(), accept);
	};
	assert.deepEqual([shows({}), shows({ panel: "debug" }), shows({ panel: "more" }), shows({ bottom: "logcat", bottomOpen: true }), shows({ bottom: "terminal", bottomOpen: true }), shows({}, true)],
		[false, true, true, true, false, true]);
	ui.androidUi.set({ layout: "wide" });
	assert.deepEqual([shows({ panel: "debug" }), shows({ bottom: "logcat", bottomOpen: true }), shows({}, true)], [false, false, false], "a wide page has no sheet");
	assert.match(tsxSrc("Page.tsx"), /const sheet = useAndroidUi\(\(s\) => sheetShows\(s, acceptSheet\(s\)\)\);/);
	assert.match(tsxSrc("Page.tsx"), /\sdata-sheet=\{sheet \|\| undefined\}/);
});

test("sheets: with the AI's strip (its 56 px band) or notices over the phone, an open sheet leaves the phone its floor", async () => {
	const L = await import("../src/android-layout.ts");
	assert.equal(L.BAND_H, 56);
	// An AI linked: its band leaves the room the phone and a sheet share. The phone keeps 120 px where the window holds
	// both floors (1280 x 500, 360 x 640); at 844 x 390 it does not, and the sheet keeps its 160 px.
	const band: Array<[w: number, h: number, sheet: number, phone: number]> = [[844, 390, 160, 22], [1280, 500, 172, 120], [360, 640, 312, 120], [390, 844, 422, 214]];
	for (const [w, h, sheet, phoneH] of band) assert.deepEqual([L.sheetMax(h, L.BAND_H), L.sheetPhone({ w, h }, S, L.BAND_H).h], [sheet, phoneH], `${w}x${h}`);
	// Before: the band was not counted, so the phone got 64 px at 1280 x 500 and 112 at 360 x 640.
	assert.deepEqual([L.sheetRoom(500) - L.BAND_H - L.sheetMax(500), L.sheetRoom(640) - L.BAND_H - L.sheetMax(640)], [64, 112]);
	// Two notices' 150 px the same way.
	assert.deepEqual([L.sheetMax(640, 150), L.sheetPhone({ w: 360, h: 640 }, S, 150).h], [218, 120]);
	// bench.css: the band's height while #left keeps it, the notices' as Notices.tsx measures them, both 0 px else.
	const stack = benchRule('#android[data-layout="stack"]');
	assert.deepEqual([stack["--band-h"], stack["--notes-h"]], ["0px", "0px"]);
	assert.equal(benchRule('#android[data-layout="stack"]:has(#left[data-band]:not(:fullscreen))')["--band-h"], `${L.BAND_H}px`);
	assert.equal(benchRule("#android #left[data-band]:not(:fullscreen)")["padding-top"], `${L.BAND_H}px`);
	assert.match(tsxSrc("Notices.tsx"), /setProperty\("--notes-h", /);
});

test("sheets: Logcat and Crashes from Debug, the terminal from More, the steps from AI, Transfers from Files", async (t) => {
	const ui = await phoneLayout(t, true);
	const { BOTTOM_TABS } = await import("../src/wasmdroid-text.ts");
	// Each panel's head holds the bottom tabs it opens, in the phone layout only (the wide page has the tab row).
	const side = await draw("SidePanel.tsx", "SidePanel");
	const head = (id: string) => partOf(partOf(side, new RegExp(`<section id="${id}"`), "section"), /<div class="b-panel-head"/, "div");
	const tabsOf = (id: string) => [...head(id).matchAll(/<button type="button" class="b-btn small b-sheet-tab" data-tab="(\w+)"[^>]*>([^<]+)/g)].map((m) => [m[1], m[2]]);
	assert.deepEqual(tabsOf("debug-panel"), [["logcat", BOTTOM_TABS.logcat], ["crashes", BOTTOM_TABS.crashes]]);
	assert.deepEqual(tabsOf("ai-panel"), [["steps", BOTTOM_TABS.steps]]);
	assert.deepEqual(tabsOf("files-panel"), [["transfers", BOTTOM_TABS.transfers]]);
	assert.deepEqual([tabsOf("phones-panel"), tabsOf("net-panel")], [[], []]);
	assert.match(head("debug-panel"), /<span class="b-sheet-tabs">/);
	// A running transfer's count is plain, as the tab row's (red is for errors: a crash's count), drawn by one element.
	const { loadTsx } = await import("./load-tsx.ts");
	const { TabCount } = await loadTsx(new URL("../src/components/android/TabCount.tsx", import.meta.url)) as { TabCount: (p: { t: string; n: number }) => null };
	const { createElement } = await import("react");
	const { renderToStaticMarkup } = await import("react-dom/server");
	const count = (tab: string, n: number) => renderToStaticMarkup(createElement(TabCount, { t: tab, n }));
	assert.deepEqual([count("transfers", 2), count("crashes", 3), count("crashes", 0)],
		['<span class="b-tab-n" data-tone="plain" aria-hidden="true">2</span>', '<span class="b-tab-n" aria-hidden="true">3</span>', ""]);
	ui.androidUi.set({ transfers: [{ id: 1, dir: "in", name: "made-up.bin", done: 0, total: 100, state: "running" }] as never });
	assert.match(partOf(partOf(await draw("SidePanel.tsx", "SidePanel"), /<section id="files-panel"/, "section"), /<div class="b-panel-head"/, "div"),
		/data-tab="transfers"[^>]*>[^<]+<span class="b-tab-n" data-tone="plain" aria-hidden="true">1<\/span>/);
	ui.androidUi.set({ transfers: [] });
	for (const f of ["SidePanel.tsx", "BottomPanel.tsx"]) assert.match(tsxSrc(f), /<TabCount t=\{t\} n=\{/, f);
	assert.ok(!/className="b-tab-n"/.test(tsxSrc("SidePanel.tsx") + tsxSrc("BottomPanel.tsx")), "the count's element is TabCount's alone");
	ui.androidUi.set({ layout: "wide" });
	assert.match(partOf(partOf(await draw("SidePanel.tsx", "SidePanel"), /<section id="debug-panel"/, "section"), /<div class="b-panel-head"/, "div"), /<span class="b-sheet-tabs" hidden="">/);
	ui.androidUi.set({ layout: "stack" });
	// The terminal is More's (its row, SidePanel.tsx MoreRows), as its sheet (TermSheet.tsx) with the keyboard inset.
	assert.match(partOf(side, /<nav class="b-more"/, "nav"), /<button type="button" class="b-more-row"><svg[^]*?<\/svg><span>Terminal<\/span>/);
	assert.match(tsxSrc("SidePanel.tsx"), /className="b-more-row" disabled=\{termIsOff\} onClick=\{toggleTerm\}>/);
	assert.match(tsxSrc("TermSheet.tsx"), /useKeyboardInset\(open\);/);
	// A press shows the tab's sheet in the panel's place, and lights the panel's tab.
	for (const [tab, item] of [["logcat", "debug"], ["crashes", "debug"], ["steps", "ai"], ["transfers", "files"], ["terminal", "more"]] as const) {
		ui.uiPanel(ui.TABBAR_OF_TAB[tab] === "more" ? "more" : ui.TABBAR_OF_TAB[tab]);
		ui.uiBottom(tab);
		const b = ui.androidUi.get().bench;
		assert.deepEqual([b.panel, b.bottomOpen, b.bottom, ui.tabBarShown(ui.androidUi.get())], [null, true, tab, item], tab);
		assert.equal(ui.TABBAR_OF_TAB[tab], item);
		const bottom = await draw("BottomPanel.tsx", "BottomPanel");
		// Its handle first, hidden in the phone layout, then the panel.
		assert.match(bottom, /^<div class="b-split" [^>]* hidden="" inert=""><\/div><section id="android-bottom" class="b-bottom b-sheet"/);
		const top = partOf(bottom, /<div class="b-sheet-top"/, "div");
		if (tab === "terminal") assert.match(top, /^<div class="b-sheet-top" hidden="">/, "the terminal's sheet has its own head");
		else {
			assert.match(bottom, /<div class="b-sheet-top"><div class="b-grab" aria-hidden="true"><i><\/i><\/div><div class="b-panel-head b-sheet-head"><h2>([^<]+)<\/h2>(?:<span class="b-sheet-tabs">[\s\S]*?<\/button><\/span>)?<button type="button" class="b-btn small b-panel-close b-sheet-close">Close<\/button><\/div><\/div>/);
			assert.equal(bottom.includes('<span class="b-sheet-tabs">'), item === "debug", `${tab}: a switch only between Debug's two tabs`);
			assert.equal(/<div class="b-sheet-top">[\s\S]*?<h2>([^<]+)<\/h2>/.exec(bottom)?.[1], BOTTOM_TABS[tab], tab);
			assert.doesNotMatch(new RegExp(`<div id="pane-${tab}"[^>]*>`).exec(bottom)?.[0] ?? "", / hidden=""/, tab);
		}
	}
	// The tab row is the wide page's: in the phone layout the sheets open from the panels.
	assert.equal(benchRule('#android[data-layout="stack"] .b-tabs').display, "none");
	// Esc in a bottom tab's sheet closes it (a field's Esc stays the field's); its Close gives the focus to its tab bar item.
	const bottomSrc = tsxSrc("BottomPanel.tsx");
	assert.match(bottomSrc, /const keysOfSheet = \(e: KeyboardEvent\) => \{\n\t\tif \(!sheet \|\| !escCloses\(e\)\) return;\n\t\te\.preventDefault\(\);\n\t\tcloseSheet\(\);/);
	assert.match(bottomSrc, /flushSync\(\(\) => uiBottom\(current, false\)\);\n\t\tfocusOpener\(TAB_IDS\[current\], TABBAR_OF_TAB\[current\]\);/);
	assert.match(tsxSrc("TermSheet.tsx"), /flushSync\(hideTerm\);\n\t+document\.getElementById\(TABBAR_IDS\.more\)\?\.focus\(\);/);
	// Its Close (a link-like button) is a press area var(--hit) high under a coarse pointer, as its buttons and field are.
	assert.match(css, /@media \(pointer: coarse\) \{\n\t#term-input \{[^}]*\}\n\t#term-sheet \.btn \{[^}]*\}\n\t#term-sheet \.cc-link \{ min-height: var\(--hit\); padding-inline: var\(--hit-pad\); \}\n\}/);
	// The field's hint in the sans at the line's size (the 16 px mono a coarse pointer types in would cut it at 390 px).
	assert.match(css, /\n#term-input::placeholder \{ font: 12\.5px\/1\.45 var\(--font-sans\); \}/);
	// Logcat's bar wraps in a sheet: the live line and its app over the filter, Pause and Clear.
	assert.equal(benchRule('#android[data-layout="stack"] .dbg-logbar')["flex-wrap"], "wrap");
	assert.equal(benchRule('#android[data-layout="stack"] .dbg-live-app')["flex-basis"], "calc(100% - 80px)");
});

test("sheets: the bottom sheet's head switches between its item's tabs: Logcat and Crashes in one press, Debug still lit", async (t) => {
	const ui = await phoneLayout(t, true);
	ui.androidUi.set((s) => ({ debug: { ...s.debug, phones: { ...s.debug.phones, [s.debug.phone]: { ...ui.phoneDebugOf(s), unseen: 3 } } } }));
	const head = async () => partOf(await draw("BottomPanel.tsx", "BottomPanel"), /<div class="b-panel-head b-sheet-head"/, "div");
	// Logcat's sheet: its name, then the tabs of Debug (the open one pressed, the crashes' count red as the tab row's), then Close.
	ui.uiBottom("logcat");
	const h = await head();
	assert.ok(h.indexOf("<h2>Logcat</h2>") < h.indexOf('<span class="b-sheet-tabs">') && h.indexOf('<span class="b-sheet-tabs">') < h.indexOf("b-sheet-close"), h);
	assert.match(h, /<button type="button" class="b-btn small b-sheet-tab" data-tab="logcat" aria-pressed="true">Logcat<\/button>/);
	assert.match(h, /<button type="button" class="b-btn small b-sheet-tab" data-tab="crashes" aria-label="[^"]+" aria-pressed="false">Crashes<span class="b-tab-n" aria-hidden="true">3<\/span><\/button>/);
	// The pressed one shows: sunk in the track's grey, a border and the ink's words, in both themes.
	const pressed = benchRule('#android .b-btn.b-sheet-tab[aria-pressed="true"], :root[data-theme="dark"] #android .b-btn.b-sheet-tab[aria-pressed="true"]');
	assert.deepEqual([pressed["border-color"], pressed.background, pressed.color], ["var(--muted)", "var(--sub-2)", "var(--ink)"]);
	assert.match(tsxSrc("BottomPanel.tsx"), /\{siblings\.length > 1 && <SheetTabs tabs=\{siblings\} current=\{current\} \/>\}/);
	// One press shows Crashes' sheet with Debug still lit, and one press back.
	const { loadTsx } = await import("./load-tsx.ts");
	const { runHooks, find } = await import("./run-hooks.ts");
	const { SheetTabs } = await loadTsx(new URL("../src/components/android/SidePanel.tsx", import.meta.url)) as { SheetTabs: (p: object) => null };
	const press = (current: string, tab: string) => {
		const r = runHooks(SheetTabs, { tabs: ["logcat", "crashes"], current });
		(find(r.render(), (e) => e.props["data-tab"] === tab).props.onClick as () => void)();
		r.unmount();
	};
	const shown = () => { const s = ui.androidUi.get(); return [s.bench.bottomOpen ? s.bench.bottom : null, ui.tabBarShown(s)]; };
	press("logcat", "crashes");
	assert.deepEqual(shown(), ["crashes", "debug"], "Crashes' sheet, Debug lit");
	press("crashes", "logcat");
	assert.deepEqual(shown(), ["logcat", "debug"], "and back");
	// Files' Transfers and AI's steps are their item's one tab: no switch.
	for (const tab of ["transfers", "steps"] as const) {
		ui.uiBottom(tab);
		assert.ok(!(await head()).includes("b-sheet-tabs"), tab);
	}
	// The lit Debug keeps its meaning: a press closes its sheet.
	ui.uiBottom("crashes");
	const { pressTab } = await loadTsx(new URL("../src/components/android/TabBar.tsx", import.meta.url)) as { pressTab: (x: string) => void };
	pressTab("debug");
	assert.deepEqual(shown(), [null, null]);
	// Touch: the switch's buttons in the bottom sheet's head are var(--hit) high, as its Close.
	assert.equal(benchRule("#android .b-bottom :is(.b-sheet-close, .b-sheet-tab)").height, "var(--hit)");
});

test("sheets: a crossing to wide shows the same panel in the side panel, and back", async (t) => {
	const ui = await phoneLayout(t, true);
	const calls: string[] = [];
	ui.setTermApi({ layoutChanged: (l: string) => void calls.push(l) } as never);
	t.after(() => ui.setTermApi(null));
	const at = (w: number, h: number) => ui.setLayout({ w, h }, S);
	const now = () => { const s = ui.androidUi.get(); return [s.layout, s.bench.panel, s.bench.bottomOpen ? s.bench.bottom : null]; };
	at(390, 844);
	for (const p of ["phones", "files", "debug", "ai", "net"] as const) {
		ui.uiPanel(p);
		at(1440, 900);
		assert.deepEqual(now(), ["wide", p, null], `${p} in the side panel`);
		at(390, 844);
		assert.deepEqual(now(), ["stack", p, null], `${p}'s sheet again`);
	}
	// More is Settings on a wide page, and More again back in the phone layout (also for Settings opened there).
	ui.uiPanel("more");
	at(1440, 900);
	assert.deepEqual(now(), ["wide", "settings", null]);
	at(390, 844);
	assert.deepEqual(now(), ["stack", "more", null]);
	at(1440, 900);
	ui.uiPanel(null);
	ui.uiPanel("settings");
	at(390, 844);
	assert.deepEqual(now(), ["stack", "more", null]);
	assert.equal(ui.tabBarShown(ui.androidUi.get()), "more");
	// A bottom tab's sheet is the bottom panel's tab on a wide page, and back.
	for (const tab of ["logcat", "crashes", "steps", "transfers", "terminal"] as const) {
		ui.uiBottom(tab);
		at(1440, 900);
		assert.deepEqual(now(), ["wide", null, tab], tab);
		at(390, 844);
		assert.deepEqual(now(), ["stack", null, tab], tab);
	}
	// A wide page with both open: one sheet in the phone layout, the bottom tab's (the side panel opened by itself at load).
	at(1440, 900);
	ui.uiPanel("debug");
	ui.uiBottom("terminal");
	assert.deepEqual(now(), ["wide", "debug", "terminal"]);
	at(390, 844);
	assert.deepEqual(now(), ["stack", null, "terminal"], "one sheet");
	assert.equal(ui.tabBarShown(ui.androidUi.get()), "more");
	at(1440, 900);
	assert.deepEqual(now(), ["wide", "debug", "terminal"], "the crossing back brings the panel the phone layout closed");
	assert.deepEqual(calls.slice(-3), ["wide", "stack", "wide"], "each crossing tells the terminal's session");
	// Not once the phone layout's sheet changed (a panel opened there, or the bottom sheet closed), nor a panel now off.
	at(390, 844);
	ui.uiPanel("files");
	at(1440, 900);
	assert.deepEqual(now(), ["wide", "files", null], "the panel opened in the phone layout");
	ui.uiPanel("debug");
	ui.uiBottom("terminal");
	at(390, 844);
	ui.uiBottom("terminal", false);
	at(1440, 900);
	assert.deepEqual(now(), ["wide", null, null], "the sheet closed in the phone layout");
	ui.uiPanel("debug");
	ui.uiBottom("logcat");
	at(390, 844);
	ui.androidUi.set({ ended: true });
	at(1440, 900);
	assert.deepEqual(now(), ["wide", null, "logcat"], "Debug is off once the session ended");
	ui.androidUi.set({ ended: false });
});

test("chip: its three texts, and a press saves while a phone runs", async (t) => {
	const ui = await phoneLayout(t, false);
	const text = await import("../src/wasmdroid-text.ts");
	const { pageAction } = await import("../src/commands.ts");
	const { runHooks, byId } = await import("./run-hooks.ts");
	assert.deepEqual([
		text.chipText({ running: false, android: "17", lite: false, saved: false, ai: false }),
		text.chipText({ running: true, android: "17", lite: false, saved: true, ai: false }),
		text.chipText({ running: true, android: "17", lite: true, saved: false, ai: false }),
		text.chipText({ running: true, android: "16", lite: false, saved: true, ai: true }),
	], ["no phone yet", "17 · saved", "17 L · not saved", "AI link on"]);
	const { loadTsx } = await import("./load-tsx.ts");
	const { TopBar } = await loadTsx(new URL("../src/components/android/TopBar.tsx", import.meta.url)) as { TopBar: () => null };
	const bar = runHooks(TopBar, {});
	t.after(() => bar.unmount());
	const chip = () => byId(bar.render(), "chip-save");
	const words = () => (chip().props.children as Array<{ props?: { className?: string; children?: unknown } }>).filter((c) => c?.props?.className === "b-chip-t").map((c) => String(c.props!.children)).join("");
	assert.deepEqual([words(), chip().props.disabled], ["no phone yet", true], "no phone: nothing to save");
	let saves = 0;
	pageAction("save", () => void saves++);
	ui.androidUi.set({ phase: "phone", runningSince: 1, android: "17", kind: "full", canSave: true, tab: { n: 1, v: "17", id: "made-up-id", name: "Maple", saved: true } });
	assert.equal(chip().props.disabled, false);
	assert.match(words(), /^17 · (saved|not saved)$/);
	(chip().props.onClick as () => void)();
	assert.deepEqual([saves, ui.androidUi.get().bench.panel], [1, "phones"], "Save my phone's command: Phones opens (This phone, its name card), then #row-save's action");
	assert.match(tsxSrc("TopBar.tsx"), /const saveFromChip = \(\) => runCommand\("save"\);/);
	// While a save runs it is aria-disabled (its presses do nothing: runCommand refuses), once the session ended disabled.
	ui.androidUi.set({ saving: true });
	assert.equal(chip().props["aria-disabled"], true);
	(chip().props.onClick as () => void)();
	assert.equal(saves, 1);
	ui.androidUi.set({ saving: false, ended: true });
	assert.equal(chip().props.disabled, true);
	ui.androidUi.set({ ended: false });
	// An AI's link on: "AI link on", its LED the AI's dot (blue only while it acts, amber while it waits for the person).
	const link = { on: true, state: "waiting", shown: null, words: null, who: null, path: null };
	ui.androidUi.set((s) => ({ agent: { ...s.agent, phones: { ...s.agent.phones, [s.agent.phone]: { ...AGENT_NONE, link } } } }) as never);
	assert.equal(words(), "AI link on");
	assert.doesNotMatch(String((chip().props.children as Array<{ props?: { className?: string } }>)[0]?.props?.className), /\bai\b/, "waiting for an AI: not blue");
	ui.androidUi.set((s) => ({ agent: { ...s.agent, phones: { ...s.agent.phones, [s.agent.phone]: { ...AGENT_NONE, link: { ...link, state: "asking" } } } } }) as never);
	assert.match(String((chip().props.children as Array<{ props?: { className?: string } }>)[0]?.props?.className), /\bwarn\b/, "its question: amber");
	// The notices' count beside it: the bell of the phone layout (no status bar), a press shows or hides the stack.
	const { uiPhonesWarn } = ui;
	const count = () => byId(bar.render(), "chip-bell");
	assert.equal(count().props.hidden, true, "no notice: no count");
	uiPhonesWarn("made-up warning");
	t.after(() => uiPhonesWarn(null));
	assert.deepEqual([count().props.hidden, count().props.children, count().props["aria-pressed"]], [false, 1, true]);
	(count().props.onClick as () => void)();
	const { heldOf } = await import("../src/notices.ts");
	assert.deepEqual([heldOf(ui.androidUi.get()), count().props["aria-pressed"]], [["phones-warn"], false], "held behind the count");
	(count().props.onClick as () => void)();
	assert.deepEqual(heldOf(ui.androidUi.get()), []);
	// The wordmark at 20 px in the phone layout (28 on a wide page); the top bar one row that fits 390 px.
	const html = await draw("TopBar.tsx", "TopBar");
	assert.match(html, /<span class="wm" data-size="20">/);
	const top = benchRule('#android[data-layout="stack"] .b-top');
	assert.deepEqual([top.height, top["flex-wrap"]], ["var(--top-h)", undefined]);
	assert.equal(benchRule('#android[data-layout="stack"] .b-top .android-landing-links').display, "none", "About, Source and What's new are More's");
	assert.equal(benchRule('#android[data-layout="stack"] #row-apk .b-apk-t').position, "absolute", "Install APK is its icon (its name kept for screen readers)");
	// The chip's part takes the free room, so it and the group after it stand at the bar's right.
	assert.equal(benchRule('#android[data-layout="stack"] .b-top-end')["margin-left"], "auto");
	const square = benchRule('#android[data-layout="stack"] #row-apk');
	assert.deepEqual([square.width, square.padding, benchRule("#android #row-apk").height], ["34px", "0", "34px"]);
	assert.equal(benchRule("#android .b-chip").display, "none", "the wide page has the status bar");
	assert.equal(benchRule('#android[data-layout="stack"] .b-chip').display, "inline-flex");
	// The name card the press opens shows whole in the Phones sheet (half the window): its field focused, its Save in view.
	const cards = tsxSrc("SaveCards.tsx");
	assert.match(cards, /<section id="save-name" ref=\{card\} /);
	assert.match(cards, /input\.current\?\.focus\(\{ preventScroll: true \}\);\n\t+input\.current\?\.select\(\);\n(?:\t+\/\/.*\n)?\t+card\.current\?\.scrollIntoView\(\{ block: "nearest" \}\);/);
});

test("legal: under the phone and at the foot of More", async (t) => {
	const ui = await phoneLayout(t, false);
	// Under the phone: the stage's legal line after the key pill (Stage.tsx), in both layouts.
	const stage = tsxSrc("Stage.tsx");
	assert.ok(stage.indexOf("<Phone />") < stage.indexOf('<nav className="b-nav"') && stage.indexOf('<nav className="b-nav"') < stage.indexOf("<LegalFoot />"));
	// At the foot of More: the same line (LegalFoot.tsx, v12's words and links), after Settings' rows; mounted in both layouts
	// (no condition), not drawn on a wide page.
	ui.uiPanel("more");
	const more = partOf(await draw("SidePanel.tsx", "SidePanel"), /<section id="android-settings"/, "section");
	const foot = partOf(more, /<footer class="android-legal">/, "footer");
	const { LEGAL_FOOT, LEGAL_LINK, LICENCES_LINK } = await import("../src/wasmdroid-text.ts");
	assert.ok(foot.includes(`<p>${LEGAL_FOOT}</p>`), foot);
	for (const w of [LEGAL_LINK, LICENCES_LINK]) assert.ok(foot.includes(`>${w}</a>`), w);
	assert.ok(more.lastIndexOf('<footer class="android-legal">') > more.lastIndexOf('data-row="legal"'), "after Settings' rows");
	assert.match(tsxSrc("SidePanel.tsx"), /<SettingsPanel \/><LegalFoot \/>/);
	ui.androidUi.set({ layout: "wide", bench: { ...ui.androidUi.get().bench, panel: "settings" } });
	assert.ok(partOf(await draw("SidePanel.tsx", "SidePanel"), /<section id="android-settings"/, "section").includes('<footer class="android-legal">'));
	assert.equal(benchRule('#android[data-layout="wide"] .b-side .android-legal').display, "none", "not drawn wide");
});

test("phones: New phone in the phone layout is a sheet with the versions as a 2 × 2 grid and Start in it", async (t) => {
	const ui = await phoneLayout(t, false);
	ui.androidUi.set({ versions: ["15", "16", "17"], android: "17", kind: "full", circle: { kind: "ready" } as never, savedPhone: null, unreadableSave: null, loading: false });
	ui.uiPanel("phones");
	const panel = await draw("PhonesPanel.tsx", "PhonesPanel");
	// Start under the grid, as the stage's #start: the same words and the same press (runCommand's start, #start's action).
	const start = /<div class="b-sheet-foot"([^>]*)><button type="button" class="b-start b-sheet-start"([^>]*)>[\s\S]*?<span class="b-start-t">([^<]+)<\/span>/.exec(panel);
	assert.ok(start, panel);
	assert.deepEqual([/ hidden=""/.test(start![1]!), / disabled=""/.test(start![2]!), start![3]], [false, false, "Start Android 17"]);
	assert.ok(panel.indexOf('class="b-vlist"') < panel.indexOf("b-sheet-start"), "the versions, then Start");
	assert.match(tsxSrc("PhonesPanel.tsx"), /onClick=\{\(\) => runCommand\("start"\)\}/);
	assert.equal(panel.split('id="start"').length, 1, "no second #start: the stage's stays the only one");
	// A wide page, or a stage that continues the saved phone (Recent's Continue is the sheet's press then): no sheet Start.
	ui.androidUi.set({ layout: "wide" });
	assert.match(/<div class="b-sheet-foot"[^>]*>/.exec(await draw("PhonesPanel.tsx", "PhonesPanel"))?.[0] ?? "", / hidden=""/);
	// The grid: two columns of the four phones; the stage's own Start and headline give way while the sheet is open.
	assert.equal(benchRule('#android[data-layout="stack"] .b-vlist')["grid-template-columns"], "repeat(2, minmax(0, 1fr))");
	assert.equal(benchRule('#android[data-layout="stack"] .b-vlist').display, "grid");
	assert.equal(benchRule('#android[data-layout="stack"][data-panel="phones"] .b-startblock :is(.b-start-head, #start)').display, "none");
	// Start stays at the sheet's foot while New phone shows (four phones push it under the half-window sheet's edge), on
	// a foot of the sheet's own background with its own padding, so no row shows through or round it (to the sheet's edge:
	// over the body's bottom padding).
	const foot = benchRule('#android[data-layout="stack"] .b-sheet-foot');
	assert.deepEqual([foot.position, foot.bottom, foot["z-index"], foot.background, foot.padding, foot.margin], ["sticky", "-16px", "1", "var(--panel)", "8px 14px 26px", "0 -14px"]);
	assert.equal(benchRule("#android .b-sheet-start")["margin-top"], undefined, "the foot's padding, not the button's margin");
	// No opacity on the stuck Start in any state: no rule that styles it (its own, .b-start's) sets one; while it waits a
	// disabled look of its own (the page's greys, its words kept), after the dark theme's Start so it holds in both.
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	for (const m of bench.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		const styles = m[1]!.split(",").map((x) => x.trim().split(/\s+/).pop()!).some((last) => /\.b-(sheet-)?start(?![-\w])/.test(last) && !last.includes(":not(.b-sheet-start)"));
		if (styles) assert.ok(!/(^|;)\s*opacity\s*:/.test(m[2]!), m[1]!.trim());
	}
	assert.match(bench, /\n#android \.b-start:disabled:not\(\.b-sheet-start\) \{ opacity: \.5; cursor: default; \}/, "the stage's Start dims as before");
	const off = benchRule('#android[data-layout="stack"] .b-sheet-start:disabled');
	assert.deepEqual([off["border-color"], off.background, off.color, off["box-shadow"], off.cursor], ["var(--line)", "var(--sub)", "var(--muted)", "none", "default"]);
	assert.ok(bench.indexOf('\n#android[data-layout="stack"] .b-sheet-start:disabled {') > bench.indexOf('\n:root[data-theme="dark"] #android .b-start {'));
	ui.androidUi.set({ layout: "stack", loading: true });
	const waiting = /<div class="b-sheet-foot"[^>]*><button type="button" class="b-start b-sheet-start" disabled=""/.exec(await draw("PhonesPanel.tsx", "PhonesPanel"));
	assert.ok(waiting, "while it waits it is disabled, its words kept");
	// While the human check asks the person (it is in the phone's screen, which the sheet covers), the foot says so.
	ui.androidUi.set({ humanAsks: true });
	const { HUMAN_ON_PHONE } = await import("../src/wasmdroid-text.ts");
	assert.match(await draw("PhonesPanel.tsx", "PhonesPanel"), new RegExp(`<div class="b-sheet-foot"><p class="b-note b-sheet-ask" role="status">${HUMAN_ON_PHONE.replace(/'/g, "&#x27;")}</p><button`));
	ui.androidUi.set({ humanAsks: false });
	// A focused row in the sheet's body scrolls clear of the foot (its height: 8 + 46 + 26 px).
	assert.equal(benchRule('#android[data-layout="stack"] #phones-panel .b-panel-body')["scroll-padding-bottom"], "80px");
});

test("phones: New phone's Start foot sticks at the sheet's own edge, its height is the scroll padding, and it does not stick on a short window", async () => {
	const L = await import("../src/android-layout.ts");
	// The body's 16 px bottom padding: the foot sticks 16 px lower (bottom -16px) and its own padding fills it, so no row
	// shows under Start and Start stays where it was.
	assert.equal(benchRule("#android .b-panel-body").padding, "12px 14px 16px");
	const foot = benchRule('#android[data-layout="stack"] .b-sheet-foot');
	assert.deepEqual([foot.position, foot.bottom, foot.padding], ["sticky", "-16px", "8px 14px 26px"]);
	// A focused row scrolls clear of the foot: its padding and Start's 46 px.
	assert.equal(benchRule("#android .b-start").height, "46px");
	assert.equal(benchRule('#android[data-layout="stack"] #phones-panel .b-panel-body')["scroll-padding-bottom"], `${8 + 46 + 26}px`);
	// Where the sheet's scroller is under about twice the foot (the sheet less its grab and head, 61 px), the foot stays in
	// the flow under the options: a window under 493 px high.
	const scroller = (h: number) => L.sheetMax(h) - 61;
	assert.ok(scroller(492) < 2 * 80 && scroller(493) >= 2 * 80);
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	assert.match(bench, /@media \(max-height: 492px\) \{\n\t#android\[data-layout="stack"\] \.b-newphone \.b-sheet-foot \{ position: static; padding-bottom: 10px; \}\n\}/);
});

test("sheets: the AI's accept card is a sheet in the phone layout, out of #left and in the sheet's row", async (t) => {
	const badge = tsxSrc("AgentBadge.tsx");
	// Decided as it draws, by Page's condition (acceptSheet: the phone layout, not full screen, the accept card); portalled
	// into #android (the page's grid).
	assert.match(badge, /const sheet = useAndroidUi\(acceptSheet\);/);
	assert.match(badge, /createPortal\(<div id="ai-accept-sheet" className="ai-sheet b-sheet"><SheetGrab \/>\{section\}<\/div>, sheetHost\)/);
	// The focus in the card goes with it when it moves (a crossing while it shows).
	assert.match(badge, /if \(whereWas\.current !== where\) \{\n\t\tmoved\.current = focusAt\(bar\.current\);\n\t\twhereWas\.current = where;\n\t\}/);
	const s = benchRule('#android[data-layout="stack"] .ai-sheet');
	assert.deepEqual([s["grid-area"], s["align-self"]], ["sheet", "end"]);
	assert.equal(benchRule("#android .ai-sheet > .ai-card").width, "auto", "the sheet's width, not the 300 px card's");
	// It is the one sheet while it shows: the open panel's and bottom tab's give way (Page.tsx data-accept), and come back.
	assert.match(tsxSrc("Page.tsx"), /data-accept=\{accept \|\| undefined\}/);
	assert.equal(benchRule('#android[data-layout="stack"][data-accept] .b-side').display, "none");
	// The bottom sheet under it keeps its state but takes no room (its row would be about half the window).
	const under = benchRule('#android[data-layout="stack"][data-accept] .b-bottom');
	assert.deepEqual([under.visibility, under.height, under.border, under["box-shadow"]], ["hidden", "0", "0", "none"]);
	// A question has no close: its grab springs back (no onClose); Accept and Refuse are its answers.
	assert.match(tsxSrc("Sheet.tsx"), /d\.sheet\.style\.translate = `0 \$\{close \? d\.dy : d\.dy \/ RESIST\}px`;/);
	// While it asks, the tab bar lights AI alone; a press on an item changes nothing behind the card, so the answer brings
	// back the sheet the person had open (More here). Page.tsx's data-accept is the same condition.
	const ui = await phoneLayout(t, true);
	const { acceptSheet } = await import("../src/agent-badge.ts");
	const { loadTsx } = await import("./load-tsx.ts");
	const { pressTab } = await loadTsx(new URL("../src/components/android/TabBar.tsx", import.meta.url)) as { pressTab: (x: string) => void };
	const link = (state: string) => ui.androidUi.set((s) => ({ agent: { ...s.agent, phones: { ...s.agent.phones, [s.agent.phone]: { ...AGENT_NONE,
		link: { on: true, state, shown: null, words: null, who: null, path: null } } } } }) as never);
	const lit = async () => [...(await draw("TabBar.tsx", "TabBar")).matchAll(/<button id="(tabbar-\w+)"([^>]*)>/g)]
		.map((m) => [m[1], / aria-expanded="true"/.test(m[2]!), / data-on="true"/.test(m[2]!)] as const).filter(([, x, on]) => x || on).map(([id, x, on]) => `${id} ${x} ${on}`);
	ui.uiPanel("more");
	link("asking");
	assert.deepEqual(await lit(), ["tabbar-ai true true"], "AI lit while it asks, nothing else expanded");
	assert.match(tagOf(await draw("TabBar.tsx", "TabBar"), "tabbar-ai"), / aria-expanded="true" aria-controls="ai-accept-sheet"/, "expanded with the card's sheet");
	const before = ui.androidUi.get().bench;
	for (const x of ["files", "ai", "more", "phones", "debug"]) pressTab(x);
	assert.deepEqual(ui.androidUi.get().bench, before, "a press during the question changes no panel");
	assert.equal(acceptSheet(ui.androidUi.get()), true);
	assert.match(tsxSrc("Page.tsx"), /const accept = useAndroidUi\(acceptSheet\);/);
	link("waiting");
	assert.equal(acceptSheet(ui.androidUi.get()), false);
	assert.deepEqual(await lit(), ["tabbar-more true true"], "the sheet from before the question comes back");
	ui.androidUi.set({ layout: "wide" });
	link("asking");
	assert.equal(acceptSheet(ui.androidUi.get()), false, "a wide page has the card in #left's strip");
});

test("sheets: one condition places the accept card for Page and the badge, also in full screen, and the AI's steps draw Page no more", async (t) => {
	const ui = await phoneLayout(t, true);
	const { acceptSheet } = await import("../src/agent-badge.ts");
	const { loadTsx } = await import("./load-tsx.ts");
	const { runHooks } = await import("./run-hooks.ts");
	const { Page } = await loadTsx(new URL("../src/components/android/Page.tsx", import.meta.url)) as { Page: () => ReactNode };
	const { AgentBadge } = await loadTsx(new URL("../src/components/android/AgentBadge.tsx", import.meta.url)) as { AgentBadge: () => ReactNode };
	// Full screen as the browser has it and as the store does (android-main.tsx follows the browser's).
	const doc = { fullscreenElement: null as object | null, activeElement: null, getElementById: (id: string) => (id === "android" ? { nodeType: 1 } : null),
		querySelector: () => null, addEventListener() {}, removeEventListener() {} };
	stubGlobal(t, "document", doc);
	const full = (on: boolean) => {
		doc.fullscreenElement = on ? {} : null;
		ui.androidUi.set({ full: on });
	};
	const phone = ui.androidUi.get().agent.phone;
	const link = (state: LinkUi["state"]) => ui.uiAgent(phone, () => ({ ...AGENT_NONE, link: { on: true, state, shown: null, words: null, who: null, path: null } }));
	// Page's store reads as React compares them: a read that answers another value draws Page again (no DOM, no effects).
	const page = runHooks(Page, {}, { effects: false });
	page.render();
	let draws = 0;
	const then = (f: () => void) => {
		f();
		if (!page.stale()) return;
		draws++;
		page.render();
	};
	const accept = () => (page.out as ReactElement<Record<string, unknown>>).props["data-accept"];
	// Where the badge draws the card: the strip in #left, or the sheet in #android.
	const badge = () => {
		const b = runHooks(AgentBadge, {});
		const [top, sheet] = (b.render() as ReactElement<{ children: [ReactElement<{ children: unknown }>, unknown] }>).props.children;
		b.unmount();
		return { strip: !!top.props.children, sheet: !!sheet };
	};
	// The AI drives a person's phone, a step at a time, in both layouts.
	for (const layout of ["wide", "stack"] as const) {
		then(() => ui.androidUi.set({ layout }));
		then(() => link("connected"));
		draws = 0;
		then(() => ui.uiAgent(phone, () => ({ state: "driving" })));
		// The count can fail: a read of the AI's whole state, as Page's once was, answers another value after one step.
		const probe = runHooks(() => { ui.useAndroidUi((s) => ui.agentOf(s)); return null; }, {}, { effects: false });
		probe.render();
		then(() => ui.uiAgent(phone, () => ({ step: "made-up step 0" })));
		assert.equal(probe.stale(), true, `${layout}: a read of agentOf draws again after one step`);
		for (let i = 1; i <= 20; i++) then(() => {
			ui.uiAgent(phone, () => ({ step: `made-up step ${i}` }));
			ui.uiAgentStep(phone, `made-up step ${i}`, "ai");
		});
		assert.equal(draws, 0, `${layout}: the AI's steps draw Page no more`);
		then(() => ui.uiAgent(phone, () => AGENT_NONE));
	}
	// The accept card in the phone layout: Page draws once as it comes, and the badge has it in the sheet.
	draws = 0;
	then(() => link("asking"));
	assert.deepEqual([draws, accept(), acceptSheet(ui.androidUi.get()), badge()], [1, true, true, { strip: false, sheet: true }]);
	// Full screen shows #left alone: the card stays in its strip, and Page (data-accept) and the tab bar say the same.
	then(() => full(true));
	assert.deepEqual([draws, accept(), acceptSheet(ui.androidUi.get()), badge()], [2, undefined, false, { strip: true, sheet: false }], "full screen: the card in #left's strip");
	then(() => full(false));
	assert.deepEqual([draws, accept(), acceptSheet(ui.androidUi.get()), badge()], [3, true, true, { strip: false, sheet: true }]);
	then(() => link("waiting"));
	assert.deepEqual([draws, accept()], [4, undefined]);
	assert.match(readFileSync(new URL("../src/android-main.tsx", import.meta.url), "utf8"), /document\.addEventListener\("fullscreenchange", \(\) => uiFull\(!!document\.fullscreenElement\)\);/);
});

test("sheets: a sheet that goes during a drag keeps no offset when it shows again", async (t) => {
	const ui = await phoneLayout(t, true);
	assert.equal(ui.androidUi.get().layout, "stack");
	const { loadTsx } = await import("./load-tsx.ts");
	const { runHooks } = await import("./run-hooks.ts");
	type Handlers = Record<string, (e: object) => void>;
	const { useSheetDrag, settleSheets } = await loadTsx(new URL("../src/components/android/Sheet.tsx", import.meta.url)) as { useSheetDrag: (close?: () => void) => Handlers; settleSheets: (root: object) => void };
	let closed = 0, h: Handlers = {};
	const run = runHooks(() => { h = useSheetDrag(() => void closed++); return null; }, {});
	run.render();
	t.after(() => run.unmount());
	const sheetOf = (translate = "") => ({ shown: true, style: { translate }, dataset: {}, offsetHeight: 400, getClientRects() { return this.shown ? [{}] : []; } });
	const sheet = sheetOf();
	const ev = (y: number) => ({ pointerId: 1, button: 0, clientY: y, target: { closest: () => null }, currentTarget: { closest: () => sheet, setPointerCapture() {} } });
	h.onPointerDown!(ev(100));
	h.onPointerMove!(ev(190));
	assert.equal(sheet.style.translate, "0 90px", "it follows the drag");
	// Capture lost (the sheet went from under the pointer): a cancel, no offset and no close.
	h.onLostPointerCapture!(ev(190));
	assert.deepEqual([sheet.style.translate, closed], ["", 0]);
	// Hidden mid-drag (a crossing, the accept card): the next move drops the drag, and the release closes nothing.
	h.onPointerDown!(ev(100));
	h.onPointerMove!(ev(190));
	sheet.shown = false;
	h.onPointerMove!(ev(260));
	assert.equal(sheet.style.translate, "");
	h.onPointerUp!(ev(300));
	assert.equal(closed, 0);
	// Hidden while the pointer holds still: the page clears the offset of a sheet that no longer shows.
	sheet.shown = true;
	h.onPointerDown!(ev(100));
	h.onPointerMove!(ev(190));
	sheet.shown = false;
	const other = sheetOf("0 5px");
	settleSheets({ querySelectorAll: () => [sheet, other] });
	assert.deepEqual([sheet.style.translate, other.style.translate], ["", "0 5px"], "only a sheet that no longer shows");
	h.onPointerUp!(ev(300));
	assert.equal(closed, 0);
	// A crossing mid-drag: on a wide page the side panel still shows (the same element), but it is no sheet there; the
	// page clears the offset, the next move drops the drag, and the release closes nothing.
	sheet.shown = true;
	h.onPointerDown!(ev(100));
	h.onPointerMove!(ev(190));
	ui.androidUi.set({ layout: "wide" });
	settleSheets({ querySelectorAll: () => [sheet] });
	assert.equal(sheet.style.translate, "", "cleared on a wide page");
	h.onPointerMove!(ev(260));
	assert.equal(sheet.style.translate, "", "the wide side panel does not follow");
	h.onPointerUp!(ev(300));
	assert.equal(closed, 0, "Phones stays open on the wide page");
	ui.androidUi.set({ layout: "stack" });
	assert.match(tsxSrc("Page.tsx"), /\n\tuseLayoutEffect\(\(\) => settleSheets\(page\.current!\), \[layout, panel, bottomOpen, accept\]\);\n/);
	assert.ok(!tsxSrc("Sheet.tsx").includes("dataset.drag"), "no mark nothing reads");
	assert.equal(sheet.dataset && Object.keys(sheet.dataset).length, 0);
});

test("more: What's new, Legal and Licences once each in the phone layout (Help's rows give way to More's)", async (t) => {
	const ui = await phoneLayout(t, true);
	const { NEWS_LABEL, LEGAL_LINK, LICENCES_LINK } = await import("../src/wasmdroid-text.ts");
	const rowTag = (html: string, row: string) => new RegExp(`<[a-z]+ [^>]*data-row="${row}"[^>]*>`).exec(html)?.[0] ?? "";
	ui.uiPanel("more");
	const more = partOf(await draw("SidePanel.tsx", "SidePanel"), /<section id="android-settings"/, "section");
	for (const row of ["news", "legal"]) assert.match(rowTag(more, row), / hidden=""/, `Help's ${row} row in More`);
	// More's own: its What's new row and the legal line at its foot.
	const news = `<span>${NEWS_LABEL.replace("'", "&#x27;")}</span>`;
	assert.equal(more.split(news).length - 1, 2, "More's row and Help's hidden one");
	assert.ok(partOf(more, /<nav class="b-more"/, "nav").includes(news));
	for (const w of [LEGAL_LINK, LICENCES_LINK]) assert.ok(partOf(more, /<footer class="android-legal">/, "footer").includes(`>${w}</a>`), w);
	// A wide page's Settings keeps Help's rows (no More rows, no foot there).
	ui.androidUi.set((s) => ({ layout: "wide", bench: { ...s.bench, panel: "settings" } }));
	const settings = partOf(await draw("SidePanel.tsx", "SidePanel"), /<section id="android-settings"/, "section");
	for (const row of ["news", "legal"]) assert.doesNotMatch(rowTag(settings, row), / hidden=""/, `Help's ${row} row on a wide page`);
});

test("touch: the sheets' switches and text links have press areas of 40 px", () => {
	// The adb switch (36 x 20, AdbPane.tsx), as the AI's switch has its own: on touch its ::before reaches 40 x 40 (::after
	// is the knob); a mouse presses the switch itself.
	assert.match(css, /\n@media \(pointer: coarse\) \{ #android \.dbg-switch::before \{ content: ""; position: absolute; inset: -10px -2px; \} \}\n/);
	assert.ok(!/\n\.dbg-switch::before/.test(css), "no press area past the switch for a mouse");
	// A text link in a sentence (Debug's adb steps, About's relay line): under a coarse pointer a press area var(--hit) high.
	assert.match(css, /@media \(pointer: coarse\) \{\n\t#android \.android-sheet-link \{ position: relative; \}\n\t#android \.android-sheet-link::before \{ content: ""; position: absolute; inset: calc\(\(100% - var\(--hit\)\) \/ 2\) 0; \}\n\}/);
	// The legal line's links (under the phone and at More's foot): on touch each is a touch target wide and its press area
	// var(--hit) high, the line keeping its height.
	assert.match(css, /@media \(pointer: coarse\) \{\n\t#android \.android-legal nav a \{ position: relative; display: inline-flex; justify-content: center; min-width: var\(--hit\); \}\n\t#android \.android-legal nav a::before \{ content: ""; position: absolute; inset: calc\(\(100% - var\(--hit\)\) \/ 2\) 0; \}\n\}/);
	// About's Licences and Legal links sit in sentences and can wrap: on touch each of their lines is at least var(--hit)
	// high from padding (an inline box's content is at least 1em), the text where it was; it outranks .sheet-body a.
	// Positioned, the link paints and takes presses over its sentence's next line, which its bottom padding reaches.
	assert.match(css, /@media \(pointer: coarse\) \{ #android #about \.sheet-body a\.about-legal \{ position: relative; padding-block: calc\(\(var\(--hit\) - 1em\) \/ 2\); \} \}/);
	const about = tsx("AboutSheet.tsx");
	for (const [label, href] of [["Licences", "SITE.licenses"], ["Legal", "SITE.legal"]] as const) {
		assert.match(about, new RegExp(`<li>${label}: <a className="about-legal" href=\\{${href.replace(".", "\\.")}\\} target="_blank" rel="noopener">`), label);
	}
});

test("focus: in the phone layout a list or a sheet whose opener went gives the focus to the tab bar's More", async (t) => {
	const { useFocusBack, useFocusReturn, openedBy } = await import("../src/components/android/sheet-focus.ts");
	const { runHooks } = await import("./run-hooks.ts");
	const focused: string[] = [];
	class El { name: string; shown: boolean; constructor(name: string, shown: boolean) { this.name = name; this.shown = shown; } isConnected = true; getClientRects() { return this.shown ? [{}] : []; } focus() { focused.push(this.name); } closest() { return null; } }
	// The phone layout: the rail's Settings does not show, the tab bar's More does; the Help row went with More's sheet.
	const row = new El("Help's row", true);
	stubGlobal(t, "HTMLElement", El);
	stubGlobal(t, "document", {
		activeElement: null, body: null, querySelector: () => null,
		getElementById: (id: string) => (id === "settings" ? new El(id, false) : id === "tabbar-more" ? new El(id, true) : null),
	});
	for (const hook of [useFocusReturn, (open: boolean) => useFocusBack(open)]) {
		let open = false;
		const run = runHooks(() => { hook(open); return null; }, {});
		run.render();
		openedBy(row as unknown as Element);
		open = true;
		run.render();
		(row as { shown: boolean }).shown = false;
		open = false;
		run.render();
		run.unmount();
		(row as { shown: boolean }).shown = true;
	}
	assert.deepEqual(focused, ["tabbar-more", "tabbar-more"], "the shortcuts list (useFocusReturn) and a sheet (useFocusBack)");
	// While its opener still shows, the focus goes back to it.
	focused.length = 0;
	let open = false;
	const run = runHooks(() => { useFocusReturn(open); return null; }, {});
	run.render();
	openedBy(row as unknown as Element);
	open = true;
	run.render();
	open = false;
	run.render();
	assert.deepEqual(focused, ["Help's row"]);
});

test("focus: after a crossing the focus goes from a control the new layout does not draw to its twin, else to the stage", async (t) => {
	const ui = await phoneLayout(t, true);
	const { crossingFocus, useCrossingFocus } = await import("../src/components/android/sheet-focus.ts");
	const { runHooks } = await import("./run-hooks.ts");
	const focused: string[] = [];
	class El {
		id: string; shown: boolean; up: string[]; tab: string | null; isConnected = true;
		constructor(id: string, shown: boolean, up: string[] = [], tab: string | null = null) { this.id = id; this.shown = shown; this.up = up; this.tab = tab; }
		getClientRects() { return this.shown ? [{}] : []; }
		focus() { focused.push(this.id); }
		getAttribute(n: string) { return n === "data-tab" ? this.tab : null; }
		// The parts it is in (a selector each); itself stands for the part it is in.
		closest(sel: string) { return sel.split(",").some((x) => this.up.includes(x.trim())) ? this : null; }
	}
	stubGlobal(t, "HTMLElement", El);
	const bench = (o: object) => ui.androidUi.set((s) => ({ bench: { ...s.bench, panel: null, bottomOpen: false, ...o } }));
	const to = (layout: "wide" | "stack", el: El) => { ui.androidUi.set({ layout }); return crossingFocus(el as unknown as Element, ui.androidUi.get()); };
	// A rail button and its tab bar item, both ways (Internet and Settings are More's; More is Settings on a wide page).
	for (const [rail, item] of [["rail-phones", "phones"], ["row-files", "files"], ["row-debug", "debug"], ["row-ai", "ai"]] as const) {
		assert.deepEqual(to("stack", new El(rail, false)), [`#tabbar-${item}`], rail);
		assert.deepEqual(to("wide", new El(`tabbar-${item}`, false)), [`#${rail}`], item);
	}
	assert.deepEqual([to("stack", new El("rail-net", false)), to("stack", new El("settings", false)), to("wide", new El("tabbar-more", false))], [["#tabbar-more"], ["#tabbar-more"], ["#settings"]]);
	// A bottom tab and the item of its sheet; back to the bottom tab while its pane shows.
	for (const [tab, id, item] of [["logcat", "tab-logcat", "debug"], ["crashes", "tab-crashes", "debug"], ["steps", "tab-steps", "ai"], ["transfers", "tab-transfers", "files"], ["terminal", "row-term", "more"]] as const) {
		bench({ bottom: tab, bottomOpen: true });
		assert.deepEqual(to("stack", new El(id, false)), [`#tabbar-${item}`], tab);
		assert.equal(to("wide", new El(`tabbar-${item}`, false))[0], `#${id}`, `${tab} open`);
	}
	bench({});
	// The status bar's save and count and the chip's.
	for (const [a, b] of [["status-save", "chip-save"], ["status-bell", "chip-bell"]]) {
		assert.deepEqual(to("stack", new El(a!, false)), [`#${b}`]);
		assert.deepEqual(to("wide", new El(b!, false)), [`#${a}`]);
	}
	// A sheet head's Logcat, Crashes or Transfers: the wide page's bottom tab of that name; a More row: Settings.
	for (const [tab, id] of [["logcat", "tab-logcat"], ["crashes", "tab-crashes"], ["transfers", "tab-transfers"]]) assert.deepEqual(to("wide", new El("", false, [".b-sheet-tab", "#android-side"], tab!)), [`#${id}`]);
	assert.deepEqual(to("wide", new El("", false, [".b-more", "#android-side"])), ["#settings"]);
	// A control in a panel the crossing closed: the shown sheet's Close, else its item.
	bench({ bottom: "logcat", bottomOpen: true });
	assert.deepEqual(to("stack", new El("", false, ["#android-side"])), ["#android-bottom .b-sheet-close", "#android-side .b-panel[data-on] .b-panel-close", "#tabbar-debug"]);
	assert.deepEqual(to("stack", new El("", false)), [], "nothing of its own: the stage");
	bench({});
	// The hook: once per crossing, only for a focus that no longer shows; the first part that shows, else the stage.
	const parts = new Map<string, El>([["#tabbar-debug", new El("tabbar-debug", true)], ["#android-stage", new El("android-stage", true)]]);
	const doc = { body: { id: "body" }, activeElement: null as unknown, querySelector: (sel: string) => parts.get(sel) ?? null, getElementById: () => null };
	stubGlobal(t, "document", doc);
	let layout: "wide" | "stack" = "wide";
	const run = runHooks(() => { useCrossingFocus(layout); return null; }, {});
	run.render();
	doc.activeElement = new El("row-debug", false);
	run.render();
	assert.deepEqual(focused, [], "no crossing, no move");
	layout = "stack";
	ui.androidUi.set({ layout });
	run.render();
	assert.deepEqual(focused, ["tabbar-debug"]);
	for (const [active, want] of [[new El("nothing-of-its-own", false), ["android-stage"]], [new El("row-debug", true), []], [doc.body, []]] as const) {
		focused.length = 0;
		doc.activeElement = active;
		layout = layout === "stack" ? "wide" : "stack";
		ui.androidUi.set({ layout });
		run.render();
		assert.deepEqual(focused, want, String((active as { id: string }).id));
	}
	run.unmount();
	// One place: the page, keyed on the layout.
	assert.match(tsxSrc("Page.tsx"), /\n\tuseCrossingFocus\(layout\);\n/);
});

test("this phone: Share's Beta badge stays on its label's line in the phone layout, inside Share (not cut by it)", () => {
	// Save, Download and Share clip their own overflow (bench.css .b-row3 .b-btn): a badge out on the button's corner is cut.
	assert.equal(benchRule("#android .b-row3 .b-btn").overflow, "hidden");
	assert.ok(!css.includes('#android[data-layout="stack"] .cc-beta'), "no corner badge in the phone layout");
	assert.ok(!css.includes('#android[data-layout="stack"] #row-share'));
	assert.equal(decls(".cc-tile-name").display, "inline-flex");
});

test("panel sizes: clampPanelW keeps the side panel within 240 to 480 px and the stage at least 360 px wide", async () => {
	const { PANEL_W_MIN, PANEL_W_MAX, clampPanelW } = await import("../src/android-layout.ts");
	assert.deepEqual([PANEL_W_MIN, PANEL_W_MAX, STAGE_MIN_W], [240, 480, 360]);
	const big = { w: 1440, h: 900 };
	assert.deepEqual([clampPanelW(200, big), clampPanelW(600, big), clampPanelW(300, big)], [240, 480, 300]);
	// At 700 px the stage keeps its 360 px beside the rail: 700 - 64 - 360.
	assert.equal(clampPanelW(480, { w: 700, h: 900 }), 276);
	// Never under 240, even where the window has no room for it and the stage.
	assert.deepEqual([clampPanelW(480, { w: 500, h: 900 }), clampPanelW(100, { w: 320, h: 600 })], [240, 240]);
	// Whole pixels.
	assert.equal(clampPanelW(300.6, big), 301);
});

test("panel sizes: clampBottomH keeps the bottom panel within 120 px and 70 % of the room between the bars", async () => {
	const { BOTTOM_MIN_H, BOTTOM_MAX_SHARE, clampBottomH } = await import("../src/android-layout.ts");
	assert.deepEqual([BOTTOM_MIN_H, BOTTOM_MAX_SHARE], [120, 0.7]);
	// 1440 x 900: 900 - 44 - 24 = 832 between the bars, 70 % of it 582.4, floored.
	const big = { w: 1440, h: 900 };
	assert.deepEqual([clampBottomH(50, big), clampBottomH(800, big), clampBottomH(300, big)], [120, 582, 300]);
	// A coarse pointer's 40 px status bar: 816 between, 571.
	assert.equal(clampBottomH(800, big, { statusH: 40 }), 571);
	// Never under 120, even on a window too short for 70 % to reach it.
	assert.equal(clampBottomH(400, { w: 1440, h: 200 }), 120);
});

test("panel sizes: chooseBench lays the stage out with the side panel's width and the bottom panel's height", () => {
	const at = (w: number, h: number, o: { panelW?: number | null; bottomH?: number | null; bottomOpen?: boolean } = {}) =>
		chooseBench({ w, h }, S, { panel: true, bottomOpen: o.bottomOpen ?? false, panelW: o.panelW, bottomH: o.bottomH });
	// Both null: today's result, pinned at 1440 x 900 with the bottom panel open (two thirds of 832 less 120).
	const today = chooseBench({ w: 1440, h: 900 }, S, { panel: true, bottomOpen: true });
	assert.deepEqual(at(1440, 900, { bottomOpen: true, panelW: null, bottomH: null }), today);
	assert.deepEqual(today, { layout: "wide", side: "push", phone: { w: 244.49999999999997, h: 434.66666666666663 } });
	// A width a person set always pushes: the stage keeps the rest (360 px at least, clampPanelW) and the phone shrinks
	// to fit it. At 960 x 940 the phone at the stage's height is 405 px wide: 448 and 480 px leave 448 and 416.
	for (const panelW of [448, 480]) {
		const b = at(960, 940, { panelW });
		assert.equal(b.side, "push", `${panelW}`);
		assert.ok(960 - RAIL_W - panelW >= STAGE_MIN_W, `${panelW}: the stage's width`);
		assert.equal(b.phone.w, 960 - RAIL_W - panelW - 2 * STAGE_PAD, `${panelW}: the phone fills the stage left`);
	}
	assert.equal(at(950, 1000, { panelW: 400 }).side, "push");
	// Set or not, the phone fits the stage beside the panel and is never larger than with the default.
	for (const panelW of [240, 280, 320, 400, 480]) {
		for (const [w, h] of [[950, 1000], [960, 940], [1440, 900], [1024, 700], [1000, 1400]] as const) {
			const b = at(w, h, { panelW }), was = at(w, h);
			assert.equal(b.side, "push", `${panelW} at ${w}x${h}`);
			assert.ok(b.phone.w <= w - RAIL_W - panelW - 2 * STAGE_PAD + 1e-9 && b.phone.h <= was.phone.h + 1e-9, `${panelW} at ${w}x${h}`);
		}
	}
	// The default (null) keeps the rule of the table above: it lies over the stage where the phone would not fit.
	assert.deepEqual([at(950, 1000).side, at(1000, 1400).side, at(1000, 1400, { panelW: null }).side], ["push", "overlay", "overlay"]);
	assert.deepEqual(at(1000, 1400, { panelW: null }), chooseBench({ w: 1000, h: 1400 }, S, { panel: true, bottomOpen: false }));
	// A 400 px bottom panel leaves a shorter phone than the 2 : 1 split: 832 - 400 - 120 = 312.
	const low = at(1440, 900, { bottomOpen: true, bottomH: 400 });
	assert.equal(low.phone.h, 312);
	assert.ok(low.phone.h < today.phone.h);
	// Closed, the bottom panel's height takes nothing.
	assert.deepEqual(at(1440, 900, { bottomH: 400 }), at(1440, 900));
	// The phone layout takes neither.
	assert.deepEqual(at(390, 844, { panelW: 480, bottomH: 500, bottomOpen: true }), at(390, 844, { bottomOpen: true }));
});

test("panel sizes: the side panel and the open bottom row draw with --panel-w and --bottom-h, which Page sets only when kept", () => {
	assert.equal(benchRule("#android .b-side").width, "var(--panel-w)");
	// Without a kept height the open row is today's 2 : 1 split; with one (data-bottom-h) the bottom row is --bottom-h.
	assert.equal(benchRule('#android[data-layout="wide"][data-bottom="open"]')["grid-template-rows"], "var(--top-h) minmax(0, 2fr) minmax(0, 1fr) var(--status-h)");
	assert.equal(benchRule('#android[data-layout="wide"][data-bottom="open"][data-bottom-h]')["grid-template-rows"], "var(--top-h) minmax(0, 1fr) var(--bottom-h) var(--status-h)");
	// The panes and the side panel over the stage follow it.
	assert.equal(benchRule('#android[data-layout="wide"][data-bottom-h] .b-pane').height, "calc(var(--bottom-h) - var(--tabs-h))");
	assert.equal(benchRule('#android[data-layout="wide"][data-side="overlay"][data-bottom="open"][data-bottom-h] .b-side').bottom, "calc(var(--status-h) + var(--bottom-h))");
	// Page.tsx: the two variables and data-bottom-h from the store's sizes, each only while it is not null (a render of
	// the whole page needs a DOM: its portals).
	const page = tsxSrc("Page.tsx");
	assert.match(page, /\n\tconst panelW = useAndroidUi\(\(s\) => s\.bench\.panelW\);\n\tconst bottomH = useAndroidUi\(\(s\) => s\.bench\.bottomH\);\n/);
	assert.match(page, /const sizes = \{ \.\.\.\(panelW === null \? \{\} : \{ "--panel-w": `\$\{panelW\}px` \}\), \.\.\.\(bottomH === null \? \{\} : \{ "--bottom-h": `\$\{bottomH\}px` \}\) \} as CSSProperties;/);
	assert.match(page, /<div id="android" [^>]* data-bottom-h=\{bottomH \?\? undefined\} style=\{sizes\}/);
});
