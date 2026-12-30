// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's layout rule (src/android-layout.ts): the workbench or the phone layout, how the side
// panel meets the stage, and the phone each draws; android.css and bench.css drawing with the rule's numbers (the
// frame's grid, the stage, the pill and the legal line); the files portal's place, and android.css timing its move with
// files-flow.ts's MOVE; the settings' Phone card and Internet choices; the root terminal's sheet and panel (the keyboard,
// the theme's palettes, the panel hidden only by visibility); the rail; the start block, the badge, the cards, the portal
// and the HUD inside #left; Install APK's fill line; and the AI's badge (its strip, kept from the mode on to off).
//
//   node --test web/test/android-layout.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { badgeStrip } from "../src/agent-badge.ts";
import type { LinkUi } from "../src/agent-link.ts";
import { AGENT_NONE, type AgentUi } from "../src/android-ui.ts";
import {
	BADGE_BESIDE, BADGE_PAD_STACK, BADGE_PAD_TOP, badgeBand, stageTop, EDGE_PAD_Y, EDGE_ROW_H, FLOOR_ROOM, GAP, GUTTER, LANDING_PEEK, ROW_H, RUN_GUTTER, RUN_PAD_TOP, RUN_PAD_X, RUN_PAD_Y, STACK_BELOW, STAGE_FLOOR, STAGE_PAD_TOP, STAGE_PAD_Y, landingStage, nativeSize,
	phoneHeight, portalPlace, stackedPhoneHeight, stagePadX,
	LEGAL_H, NAV_H, PANEL_W, RAIL_W, STAGE_PAD, STATUS_H, TABS_H, TOP_H, WIDE_MIN_H, WIDE_MIN_W, chooseBench,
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
	// The phone layout draws the stacked page's phone.
	const phone = at(390, 844).phone;
	assert.deepEqual([phone.h, phone.w], [stackedPhoneHeight({ w: 390, h: 844 }, S), (stackedPhoneHeight({ w: 390, h: 844 }, S) * 9) / 16]);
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
	assert.equal(page["--gutter"], `${GUTTER}px`);
	assert.equal(page["--gap"], `${GAP}px`);
	assert.equal(page["--stage-py"], `${STAGE_PAD_Y}px`);
	assert.equal(page["--stage-px"], "clamp(40px, 5vw, 88px)");
	assert.deepEqual([stagePadX(0), stagePadX(1000), stagePadX(1e5)], [40, 50, 88]);
	// #android is fixed to the window: its box is the window the rule takes.
	assert.deepEqual([page.position, page.inset], ["fixed", "0"]);
	// Below 640 px the running phone is edge to edge: no gutters, no bezel.
	const narrow = css.lastIndexOf(`@media (max-width: ${STACK_BELOW - 0.02}px)`);
	assert.ok(narrow > 0, "the 640 px block");
	const edge = decls('#android[data-layout="stack"][data-phase="phone"]', narrow);
	assert.equal(edge["--gutter"], "0px");
	assert.equal(edge["--stage-px"], "0px");
	assert.equal(edge["--stage-py"], `${EDGE_PAD_Y}px`);
	assert.equal(decls('#android[data-layout="stack"][data-phase="phone"] .android-frame', narrow)["--bezel-w"], "0px");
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
	for (const [k, v] of Object.entries(want)) assert.equal(wide[k], `${v}px`, k);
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
	assert.deepEqual([left.flex, left.padding, left["min-height"]], ["1 1 0", "0", "0"]);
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
	assert.match(bench, /\n#android\[data-layout="stack"\] \.b-stage \.android-legal \{ height: auto;/, "in the phone layout under the phone, as long as it needs");
	const narrow = css.lastIndexOf(`@media (max-width: ${STACK_BELOW - 0.02}px)`);
	assert.equal(decls('#android[data-layout="stack"] .android-legal', narrow)["padding-inline"], "8px");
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
	// The phone layout's sheets (a panel, a pane) lie under it.
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	assert.match(bench, /#android\[data-layout="stack"\] \.b-side \{\n\tposition: fixed; z-index: 40;/);
	assert.match(bench, /#android\[data-layout="stack"\] \.b-pane \{\n\tposition: fixed; z-index: 39;/);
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

test("the starfield: a --color-ok fill, its stars still under reduced motion, and a busy Save my phone not dimmed; a busy Install APK fills a green line", () => {
	assert.match(decls(".cc-starfill").background ?? "", /var\(--color-ok\)/);
	const at = css.indexOf("@media (prefers-reduced-motion: reduce) {\n", css.indexOf(".cc-starfill {"));
	assert.ok(at > 0, "the starfield's reduced-motion block");
	assert.equal(decls(".cc-star, .cc-star::before, .cc-staredge", at).animation, "none", "the stars stop");
	const block = css.slice(at, css.indexOf("\n}", at));
	assert.ok(!/\.cc-starfill[^{]*\{[^}]*(width|display|opacity)/.test(block), "the fill stays");
	// Over .android-key:disabled's dim and .btn-primary's white or black while it saves.
	const busy = decls('#android #row-save[aria-busy="true"]');
	assert.equal(busy.opacity, "1");
	assert.match(busy.background ?? "", /var\(--color-ok\)/);
	assert.equal(busy.color, "var(--color-fg)");
	assert.ok(!css.includes("#row-apk, #row-save"), "Install APK has no starfield's look");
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
	assert.ok(!source("TopBar.tsx").includes("<Starfield"), "no starfield on Install APK");
	assert.match(source("ThisPhone.tsx"), /id="row-save"[^>]*disabled=\{ended\} aria-disabled=\{saving \|\| undefined\} aria-busy=\{saving \|\| undefined\}/);
});

test("a11y: Save my phone keeps its focus while it saves (aria-disabled, its clicks ignored); the dialog's starfields are progressbars, the stars hidden", () => {
	const source = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
	assert.doesNotMatch(source("components/android/ThisPhone.tsx"), /id="row-save"[^>]*disabled=\{ended \|\| saving\}/, "not disabled while saving");
	assert.match(source("android.ts"), /\$<HTMLButtonElement>\("row-save"\)\.onclick = pageAction\("save", \(\) => \{\n\t\tconst tab = androidUi\.get\(\)\.tab;\n\t\tif \(androidUi\.get\(\)\.saving \|\| !tab\) return;/);
	const star = source("components/android/Starfield.tsx");
	assert.match(star, /const aria = label === undefined \? \{ "aria-hidden": true \} : barAria\(label, value, done\);/);
	assert.match(star, /<span className="cc-starfield" \{\.\.\.aria\}/);
	for (const part of ["cc-starfill", "cc-stars", "cc-staredge"]) assert.match(star, new RegExp(`<span className="${part}" aria-hidden="true"`), part);
	assert.match(source("components/android/AndroidQuestion.tsx"), /<Starfield value=\{row\.bar\.value\} done=\{row\.bar\.done\} label=\{row\.name\} \/>/);
	// A busy tile's starfield stays hidden: the tile's words give the share.
	assert.match(source("components/android/ThisPhone.tsx"), /<Starfield value=\{saveProgress\} \/>/);
});

// A component's source.
const tsx = (name: string) => readFileSync(new URL(`../src/components/android/${name}`, import.meta.url), "utf8");

test("Recent's Continue is the bench's small button: green means a running phone, never a button's decoration", () => {
	assert.ok(!css.includes("#continue-saved"), "no rule of its own in android.css");
	assert.match(tsx("SaveCards.tsx"), /<button id="continue-saved" type="button" className="b-btn small" disabled=\{!ready\}>\{CONTINUE_LABEL\}<\/button>/);
	assert.ok(!tsx("SaveCards.tsx").includes("StarSky"));
});

test("starlight: reduced motion stops the stars, keeps the fills and lets the turning ring breathe", () => {
	const at = css.indexOf("@media (prefers-reduced-motion: reduce) {\n", css.indexOf(".cc-ring-arc {"));
	assert.ok(at > 0, "the circle's reduced-motion block");
	assert.equal(decls('.android-ring[data-tone="ok"], .cc-ring .cc-sky, .cc-ring-edge::before', at).animation, "none");
	// Every star stops by the starfield's rule.
	const stars = css.indexOf("@media (prefers-reduced-motion: reduce) {\n", css.indexOf(".cc-starfill {"));
	assert.equal(decls(".cc-star, .cc-star::before, .cc-staredge", stars).animation, "none");
	const block = css.slice(at, css.indexOf("\n}", at));
	assert.ok(!/\b(background|mask|display|opacity|filter|--p)\s*:/.test(block), "the fills stay");
	// style.css stops every animation with !important; the breathing outranks it with its own and a class.
	const style = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
	assert.match(style, /@media \(prefers-reduced-motion: reduce\) \{ \*, \*::before, \*::after, ::backdrop \{ animation: none !important;/);
	assert.equal(decls(".android-ring[data-spin] > .cc-ring", at).animation, "cc-ring-breathe 2.6s ease-in-out infinite !important");
	assert.match(css, /\n@keyframes cc-ring-breathe \{ 50% \{ opacity: \.4; \} \}/);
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
	const stacked = decls('#android[data-layout="stack"] .dbg-log');
	assert.deepEqual([stacked.flex, stacked.height], ["none", "300px"], "stacked: a fixed box in the sheet's scroll");
	assert.ok(!css.includes('.dbg-pane[data-pane="log"]'), "no rule for the old Debug pane's log");
	// LogPane keeps that box at its newest line.
	const log2 = tsxSrc("LogPane.tsx");
	assert.match(log2, /className="dbg-log"/);
	assert.match(log2, /el\.scrollTop = el\.scrollHeight/);
});

test("debug: Device's rows fit the side panel, and the old Debug sheet's rules are gone", () => {
	const row = '.dbg-pane[data-pane="device"] .cc-card-row';
	// A select gives up width to its label; a part too wide for the row (Network's five speeds) goes under it, at the right.
	assert.equal(decls(`${row} select.field`)["max-width"], "62%");
	assert.equal(decls(row)["flex-wrap"], "wrap");
	assert.equal(decls(`${row} > :not(:first-child)`)["margin-left"], "auto");
	// The five speeds fit the card's width on their own line, touch included (this rule outranks the coarse one).
	assert.equal(decls('.dbg-pane[data-pane="device"] .android-seg-item')["padding-inline"], "6px");
	// The sheet's root, head and tabs have no element left.
	assert.doesNotMatch(css, /\.dbg[\s{,]|\.dbg-head|\.dbg-tabs|\.dbg-tab-n/);
});

test("crashes: stacked, the pane has a height and the list sits over the text, each scrolling itself", () => {
	// The rules' anchor: the bottom panel's Crashes pane.
	assert.match(tsxSrc("BottomPanel.tsx"), /<div id="pane-crashes" className="b-pane" data-pane="crashes" /);
	assert.equal(benchRule('#android[data-layout="stack"] .b-pane[data-pane="crashes"]').height, "50dvh");
	const grid = benchRule('#android[data-layout="stack"] .dbg-crashes');
	assert.deepEqual([grid["grid-template-columns"], grid["grid-template-rows"]], ["minmax(0, 1fr)", "minmax(0, 2fr) minmax(0, 3fr)"]);
	assert.equal(benchRule('#android[data-layout="stack"] .dbg-clist')["border-right"], "0");
	assert.equal(benchRule("#android .dbg-crashes").height, "100%");
	assert.equal(benchRule("#android .dbg-clist")["overflow-y"], "auto");
	assert.equal(benchRule("#android .dbg-ctext .dbg-trace").overflow, "auto");
});

test("layout: before Start a short stacked window keeps a stage for Start, never above the running phone's room", () => {
	// The rows: LANDING_PEEK under a tall stage; STAGE_FLOOR on a short window; FLOOR_ROOM under it on a tiny one.
	assert.equal(landingStage(800), 800 - LANDING_PEEK);
	assert.equal(landingStage(328), STAGE_FLOOR);
	assert.equal(landingStage(200), 200 - FLOOR_ROOM);
	// FLOOR_ROOM is what the running page keeps beyond the stage's own padding, so the phone before Start never outgrows it.
	assert.equal(FLOOR_ROOM, 2 * RUN_GUTTER + RUN_PAD_TOP + RUN_PAD_Y + ROW_H - 2 * GUTTER - 2 * STAGE_PAD_Y);
	// 640 x 360 (16 px gutters, 20 px padding) and 568 x 320 (8 px and 12 px below 640 px) stack: the phone with Start is at
	// least the old peek's (151 px), and Start's ring at least 44 px; 844 x 390 stacks too.
	const ring = (phone: number) => Math.min(0.52 * (phone * 9) / 16, 120);
	for (const [w, h, gutter, pad] of [[640, 360, 16, 20], [568, 320, 8, 12]] as const) {
		assert.equal(chooseBench({ w, h }, S, { panel: false, bottomOpen: false }).layout, "stack");
		const phone = landingStage(h - 2 * gutter) - 2 * pad, old = h - 2 * gutter - 151 - 2 * pad;
		assert.ok(phone >= old && ring(phone) >= 44, `${w}x${h}: ${phone} px, was ${old}`);
	}
	assert.equal(chooseBench({ w: 844, h: 390 }, S, { panel: false, bottomOpen: false }).layout, "stack");
	for (let h = 0; h <= 3000; h++) assert.ok(landingStage(h - 2 * GUTTER) - 2 * STAGE_PAD_Y <= h - 2 * RUN_GUTTER - RUN_PAD_TOP - RUN_PAD_Y - ROW_H, `${h}`);
});

test("layout: the phone and what is around it fit the window's height: wide the bars, the keys and the legal line; stacked the label and the slim row", () => {
	assert.equal(stackedPhoneHeight({ w: 390, h: 844 }, S), phoneHeight({ w: 390, h: 844 - RUN_PAD_TOP - EDGE_PAD_Y - EDGE_ROW_H }, S));
	assert.equal(stackedPhoneHeight({ w: 900, h: 800 }, S), Math.max(
		phoneHeight({ w: 900 - 2 * GUTTER - 2 * stagePadX(900), h: landingStage(800 - 2 * GUTTER) - 2 * STAGE_PAD_Y }, S),
		phoneHeight({ w: 900 - 2 * RUN_GUTTER - 2 * RUN_PAD_X, h: 800 - 2 * RUN_GUTTER - RUN_PAD_TOP - RUN_PAD_Y - ROW_H }, S),
	));
	// Every window: the chosen phone and its stage's paddings fit the window's height.
	for (const screen of [S, S2, nativeSize(S, 2)]) {
		for (let w = 320; w <= 2400; w += 20) {
			for (let h = 400; h <= 1500; h += 20) {
				for (const bottomOpen of [false, true]) {
					const { layout, phone } = chooseBench({ w, h }, screen, { panel: true, bottomOpen });
					const under = bottomOpen ? (h - TOP_H - STATUS_H) / 3 : TABS_H;
					if (layout === "wide") assert.ok(TOP_H + 2 * STAGE_PAD + phone.h + NAV_H + LEGAL_H + under + STATUS_H <= h + 1e-9, `${w}x${h}`);
				}
				if (w < STACK_BELOW) assert.ok(phoneHeight({ w, h: h - RUN_PAD_TOP - EDGE_PAD_Y - EDGE_ROW_H }, screen) + RUN_PAD_TOP + EDGE_PAD_Y + EDGE_ROW_H <= h + 1e-9, `${w}x${h}`);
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
	const top = (layout: "wide" | "stack", stageW: number, a: Partial<AgentUi>) => stageTop(layout, "phone", badgeBand(stageW, badgeStrip({ ...AGENT_NONE, ...a }, o)));
	// 1440 x 900: the stage beside the column (940 px: the badge beside the name), with the side column open (508 px:
	// under it), and stacked at 390 px.
	const stages: Array<["wide" | "stack", number, number, number]> = [
		["wide", 940, STAGE_PAD_TOP, STAGE_PAD_TOP], ["wide", 508, STAGE_PAD_TOP, BADGE_PAD_TOP], ["stack", 390, RUN_PAD_TOP, BADGE_PAD_STACK],
	];
	for (const [layout, w, off, kept] of stages) {
		assert.equal(top(layout, w, {}), off, `${layout} ${w}: before the mode on`);
		for (const a of walk) assert.equal(top(layout, w, a), kept, `${layout} ${w}: ${a.state ?? "off"} ${a.link?.state}`);
		assert.equal(top(layout, w, { link: l("off"), linked: true }), off, `${layout} ${w}: after the mode off`);
	}
	assert.deepEqual([badgeBand(BADGE_BESIDE, true), badgeBand(BADGE_BESIDE - 1, true), badgeBand(2000, false)], ["beside", "under", null]);
	assert.deepEqual([BADGE_BESIDE, BADGE_PAD_TOP, BADGE_PAD_STACK], [928, 104, 96]);
	// A phone the AI opened keeps it always, also before its AI connects.
	assert.equal(top("stack", 390, { by: "agent" }), BADGE_PAD_STACK);
	// android.css draws the strip, and Phone.tsx sets the band on #left from its own width.
	assert.equal(decls('#left[data-band="under"]')["--stage-pt"], `${BADGE_PAD_TOP}px`);
	assert.equal(decls('#android[data-layout="stack"] #left[data-band="under"]')["--stage-pt"], `${BADGE_PAD_STACK}px`);
	assert.equal(stageTop("stack", "landing", null), STAGE_PAD_Y);
	assert.match(tsxSrc("Phone.tsx"), /data-band=\{badgeBand\(stageW, strip\) \?\? undefined\}/);
});

test("layout: at 390 px an 80-character step takes two lines and Stop stays in view", () => {
	// At 390 px the stage is edge to edge, the strip 8 px in from each side; the strip (or the float) is the container,
	// the pill as wide as its words up to the whole strip.
	assert.deepEqual([decls(".ai-top").left, decls(".ai-top").right], ["8px", "8px"]);
	assert.equal(decls(".ai-top, .ai-float")["container-type"], "inline-size");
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
	assert.match(readFileSync(new URL("../src/components/android/ThisPhone.tsx", import.meta.url), "utf8"), /<button id="row-full" type="button" className="b-link" onClick=\{toggleFullScreen\}>/);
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
