// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's layout rule (src/android-layout.ts): wide or stacked, and the column width; the
// running phone never smaller than the page before this layout drew it; android.css drawing with the rule's numbers;
// the files portal's place, and android.css timing its move with files-flow.ts's MOVE; the settings' Phone card and
// Internet choices; the root terminal's sheet and panel (the keyboard, the theme's palettes); and the side column with
// the Debug panel (its track, gaps and motion; the Debug tile and its badge); the saved-phones drawer and the AI panel,
// which take turns with Debug there (the AI tile in the controls row and the slim row), and the phone's name label in
// the stage's top edge (its band in the phone's height), and the AI's badge (its strip, kept from the mode on to off).
//
//   node --test web/test/android-layout.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { badgeStrip } from "../src/agent-badge.ts";
import type { LinkUi } from "../src/agent-link.ts";
import { AGENT_NONE, type AgentUi } from "../src/android-ui.ts";
import {
	BADGE_BESIDE, BADGE_PAD_STACK, BADGE_PAD_TOP, badgeBand, stageTop, EDGE_PAD_Y, EDGE_ROW_H, FLOOR_ROOM, GAP, GUTTER, LANDING_PEEK, ROW_H, RUN_GUTTER, RUN_PAD_TOP, RUN_PAD_X, RUN_PAD_Y, SIDE_GAP, SIDE_KEEP, SIDE_STAGE_PX, SIDE_W, STACK_BELOW, STAGE_FLOOR, STAGE_PAD_TOP, STAGE_PAD_Y, chooseLayout, landingStage, nativeSize,
	phoneHeight, portalPlace, stackedPhoneHeight, stagePadX, wideStageWidth, widePhoneHeight,
} from "../src/android-layout.ts";
import { MOVE } from "../src/files-flow.ts";
import { RES, RES_ORDER, resOfDisplay } from "../src/wasmdroid-visit.ts";

const S = { w: 1080, h: 1920 };
const S2 = { w: 1440, h: 2560 };

test("a roomy landscape window is wide with the widest column", () => {
	assert.deepEqual(chooseLayout({ w: 1440, h: 900 }, S), { layout: "wide", column: 420 });
});

test("common laptop windows are wide", () => {
	assert.equal(chooseLayout({ w: 1280, h: 720 }, S).layout, "wide");
	assert.equal(chooseLayout({ w: 1366, h: 768 }, S).layout, "wide");
});

test("a narrow or portrait window stacks", () => {
	assert.deepEqual(chooseLayout({ w: 880, h: 800 }, S), { layout: "stack", column: 0 });
	// The name label's band takes as much height from a stacked phone as from a wide one: at 901x800 the wide phone, held
	// by the window's width, is the larger now.
	assert.deepEqual(chooseLayout({ w: 901, h: 800 }, S), { layout: "wide", column: 342 });
	assert.equal(chooseLayout({ w: 800, h: 1200 }, S).layout, "stack");
});

test("the 1440x2560 screen gets the same layouts", () => {
	for (const win of [{ w: 1440, h: 900 }, { w: 1280, h: 720 }, { w: 1366, h: 768 }, { w: 901, h: 800 }, { w: 800, h: 1200 }]) {
		assert.equal(chooseLayout(win, S2).layout, chooseLayout(win, S).layout, JSON.stringify(win));
	}
});

test("the chosen column is the widest that keeps the phone as large as stacked", () => {
	for (let w = 640; w <= 2000; w += 10) {
		for (let h = 500; h <= 1200; h += 50) {
			const win = { w, h };
			const stacked = stackedPhoneHeight(win, S);
			const { layout, column } = chooseLayout(win, S);
			const at = JSON.stringify(win);
			if (layout === "wide") {
				assert.ok(column >= 340 && column <= 420, at);
				assert.ok(widePhoneHeight(win, S, column) >= stacked, at);
				if (column < 420) assert.ok(widePhoneHeight(win, S, column + 1) < stacked, at);
			} else {
				assert.equal(column, 0, at);
				assert.ok(widePhoneHeight(win, S, 340) < stacked, at);
			}
		}
	}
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
		const at = `${win.w}x${win.h}@${dpr}`;
		const small = screen(got, dpr), full = screen("1080", dpr);
		const l = chooseLayout(win, small);
		assert.deepEqual(l, chooseLayout(win, full), at);
		const drawn = (s: { w: number; h: number }) => (l.layout === "wide" ? widePhoneHeight(win, s, l.column) : stackedPhoneHeight(win, s));
		assert.ok(Math.abs(drawn(small) - drawn(full)) <= 1, `${at}: ${drawn(small)} and ${drawn(full)} px high`);
	}
	for (const r of RES_ORDER) assert.ok(screen(r, 2).w >= screen("1080", 2).w, `${r}p is never drawn smaller than 1080p's cap`);
});

test("on a tall 2x window the native cap lets the column beside the phone (the stacked phone is no larger)", () => {
	const win = { w: 1200, h: 1400 };
	assert.equal(chooseLayout(win, S).layout, "stack", "in device px the stacked phone looks larger");
	assert.deepEqual(chooseLayout(win, nativeSize(S, 2)), { layout: "wide", column: 420 });
});

test("below 640 px the page always stacks", () => {
	for (let w = 320; w < 640; w += 7) {
		for (let h = 300; h <= 2000; h += 50) assert.deepEqual(chooseLayout({ w, h }, S), { layout: "stack", column: 0 }, JSON.stringify({ w, h }));
	}
});

// The running phone of the v6 page before the stage: at most the window's height less 84.5 px (24 px above it, the
// button row under it; measured in Chrome, 2026-12-09), and the window's width less 32 px (the window's width below
// 640 px, edge to edge).
const TODAY_OVERHEAD = 84.5;
/** The name label's band (the owner's pick, layout B: the phone about 19 px narrower): the stage's top padding over its bottom one. */
const labelBand = (win: { w: number; h: number }, screen: { w: number; h: number }) => {
	if (chooseLayout(win, screen).layout === "wide") return STAGE_PAD_TOP - STAGE_PAD_Y;
	return win.w < STACK_BELOW ? RUN_PAD_TOP - EDGE_PAD_Y : RUN_PAD_TOP - RUN_PAD_Y;
};
const today = (win: { w: number; h: number }, screen: { w: number; h: number }) =>
	Math.min(screen.h, win.h - TODAY_OVERHEAD, ((win.w < STACK_BELOW ? win.w : win.w - 32) * screen.h) / screen.w);
const chosenHeight = (win: { w: number; h: number }, screen: { w: number; h: number }) => {
	const { layout, column } = chooseLayout(win, screen);
	return layout === "wide" ? widePhoneHeight(win, screen, column) : stackedPhoneHeight(win, screen);
};

test("not smaller than today: the chosen layout's running phone is at least what the page before it drew, less the name label's band", () => {
	for (const screen of [S, S2, nativeSize(S, 2), nativeSize(S2, 2)]) {
		for (let w = 320; w <= 2400; w += 10) {
			for (let h = 400; h <= 1500; h += 10) {
				const win = { w, h };
				assert.ok(chosenHeight(win, screen) >= today(win, screen) - labelBand(win, screen) - 1e-9, `${JSON.stringify(win)} ${JSON.stringify(screen)}`);
			}
		}
	}
});

test("the five windows of the plan draw the measured old sizes or more, less the name label's band", () => {
	// [window, layout, old #fb height] (Task 6's old running page); 901x800 stacked until the label came.
	const rows: Array<[number, number, "wide" | "stack", number]> = [[1440, 900, "wide", 815.5], [1280, 720, "wide", 635.5], [1366, 768, "wide", 683.5], [901, 800, "wide", 715.5], [390, 844, "stack", 693.3]];
	for (const [w, h, layout, old] of rows) {
		assert.equal(chooseLayout({ w, h }, S).layout, layout, `${w}x${h}`);
		assert.ok(chosenHeight({ w, h }, S) >= old - labelBand({ w, h }, S), `${w}x${h}: ${chosenHeight({ w, h }, S)} < ${old} - ${labelBand({ w, h }, S)}`);
	}
	assert.equal(chosenHeight({ w: 390, h: 844 }, S).toFixed(1), "693.3", "a phone-sized window keeps its phone: its width holds it");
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

/** The wide panel's grid areas, one space between the names and between the rows. */
const areas = () => (decls('#android[data-layout="wide"] .android-cc')["grid-template-areas"] ?? "").replace(/\s+/g, " ");

test("android.css draws with the rule's numbers", () => {
	const page = decls("#android");
	assert.equal(page["--gutter"], `${GUTTER}px`);
	assert.equal(page["--gap"], `${GAP}px`);
	assert.equal(page["--stage-py"], `${STAGE_PAD_Y}px`);
	assert.equal(page["--stage-px"], "clamp(40px, 5vw, 88px)");
	assert.deepEqual([stagePadX(0), stagePadX(1000), stagePadX(1e5)], [40, 50, 88]);
	// A stacked page before Start: the stage leaves LANDING_PEEK of the window for the brand row and the headline, but keeps
	// STAGE_FLOOR and leaves FLOOR_ROOM (landingStage).
	assert.match(decls('#android[data-layout="stack"]')["grid-template-rows"] ?? "",
		new RegExp(`^auto max\\(100% - ${LANDING_PEEK}px, min\\(100% - ${FLOOR_ROOM}px, ${STAGE_FLOOR}px\\)\\) auto$`));
	const running = decls('#android[data-layout="stack"][data-phase="phone"]');
	assert.equal(running["--gutter"], `${RUN_GUTTER}px`);
	assert.equal(running["--stage-py"], `${RUN_PAD_Y}px`);
	assert.equal(running["--stage-px"], `${RUN_PAD_X}px`);
	// The slim row: its padding and one line of .btn-sm (24.5 px, measured), rounded down.
	const row = decls('#android[data-layout="stack"] .android-cc');
	assert.equal(row["padding-top"], "12px");
	assert.equal(ROW_H, Math.floor(12 + 24.5));
	const narrow = css.lastIndexOf(`@media (max-width: ${STACK_BELOW - 0.02}px)`);
	assert.ok(narrow > 0, "the 640 px block");
	const edge = decls('#android[data-layout="stack"][data-phase="phone"]', narrow);
	assert.equal(edge["--gutter"], "0px", "below 640 px the running phone is edge to edge");
	assert.equal(edge["--stage-px"], "0px");
	assert.equal(edge["--stage-py"], `${EDGE_PAD_Y}px`);
	assert.equal(decls('#android[data-layout="stack"][data-phase="phone"] .android-frame', narrow)["--bezel"], "0px");
	assert.equal(decls('#android[data-layout="stack"][data-phase="phone"] .android-cc', narrow).padding, "6px 8px 10px");
	assert.equal(EDGE_ROW_H, Math.floor(6 + 24.5 + 10));
});

test("the state dot: at the stage's corner, but at the slim row's left end while a narrow phone runs edge to edge", () => {
	assert.equal(decls(".stage-dot-corner").position, "absolute");
	assert.equal(decls(".stage-dot-row").display, "none", "the row's dot shows only on a narrow running page");
	const narrow = css.lastIndexOf(`@media (max-width: ${STACK_BELOW - 0.02}px)`);
	assert.equal(decls('#android[data-layout="stack"][data-phase="phone"] .stage-dot-corner', narrow).display, "none", "the disc stays off the screen");
	assert.equal(decls('#android[data-layout="stack"][data-phase="phone"] .stage-dot-row', narrow).display, "grid");
	// No taller than one line of .btn-sm, so the row keeps EDGE_ROW_H.
	assert.ok(Number.parseFloat(decls(".stage-dot-row").height ?? "") <= 24.5);
	const source = (name: string) => readFileSync(new URL(`../src/components/android/${name}`, import.meta.url), "utf8");
	assert.match(source("PhoneRow.tsx"), /<nav id="android-row"[^>]*>\s*<StageDot where="row" \/>/, "the row's first item");
	assert.match(source("Phone.tsx"), /<StageDot where="corner" \/>/);
});

test("the bezel: dark in the light theme, a thinner soft silver in the dark theme, none in full screen", () => {
	assert.equal(decls(".android-frame").background, "#161616");
	const dark = decls(':root[data-theme="dark"] .android-frame');
	assert.equal(dark["--bezel"], "4px");
	assert.match(dark.background ?? "", /^linear-gradient\(145deg, #c3c8ce 0%/);
	// Full screen's rule has two ids, so it wins over the dark theme's.
	assert.equal(decls("#android #left:fullscreen .android-frame").background, "none");
});

test("the landing starts at the top when a card shows above it (wide)", () => {
	assert.equal(decls('#android[data-layout="wide"] .android-col-landing:has(> .android-welcome)')["margin-top"], "0");
	assert.equal(decls('#android[data-layout="wide"] :is(.android-col-landing, .android-col-panel)')["margin-block"], "auto");
});

test("the legal footer: in the column's flow, but under the column and out of the flow on a stacked page while the phone runs", () => {
	// The running stage keeps what the slim row alone leaves (ROW_H, EDGE_ROW_H); the page scrolls down to the footer.
	assert.equal(decls('#android[data-layout="stack"][data-phase="phone"] #android-column').position, "relative");
	const hung = decls('#android[data-layout="stack"][data-phase="phone"] .android-legal');
	assert.equal(hung.position, "absolute");
	assert.equal(hung.top, "calc(100% + var(--side-h, 0px))", "under the side column, which hangs under the column");
	assert.equal(decls(".android-legal").position, undefined, "in the flow everywhere else");
	// The landing words' edges: none on a wide page, 8 px below 640 px.
	assert.equal(decls(".android-legal")["padding-bottom"], "12px");
	assert.equal(decls(".android-legal").padding, undefined);
	const narrow = css.lastIndexOf(`@media (max-width: ${STACK_BELOW - 0.02}px)`);
	assert.equal(decls('#android[data-layout="stack"] :is(.android-col-landing, .android-notes, .android-legal)', narrow)["padding-inline"], "8px");
});

test("Get files scrolls the wide column to its top before its panel covers it, as Terminal does", () => {
	const row = readFileSync(new URL("../src/components/android/PhoneRow.tsx", import.meta.url), "utf8");
	assert.match(row, /const toggleFiles = \(\) => \{\n\tconst s = androidUi\.get\(\);\n\tif \(!s\.filesOpen && s\.layout === "wide"\) document\.getElementById\("android-column"\)\?\.scrollTo\(0, 0\);\n\tuiFiles/);
	assert.match(row, /if \(layout === "wide"\) document\.getElementById\("android-column"\)\?\.scrollTo\(0, 0\);\n\tflushSync/);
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

test("android.css: the files tiles sit after Install APK in the wide grid; each layout hides the other's buttons", () => {
	assert.ok(areas().includes('"apk apk apk addfiles addfiles addfiles" "getfiles getfiles getfiles full full full" "look look look restart restart restart"'), areas());
	assert.equal(decls('#android[data-layout="wide"] #row-addfiles')["grid-area"], "addfiles");
	assert.equal(decls('#android[data-layout="wide"] #row-getfiles')["grid-area"], "getfiles");
	assert.match(css, /#android\[data-layout="stack"\] :is\(#row-addfiles, #row-getfiles\) \{ display: none; \}/);
	assert.match(css, /#android\[data-layout="wide"\] :is\([^)]*#row-files[^)]*\)/);
	assert.match(css, /\.android-cc\[data-ended\] :is\([^)]*#row-addfiles, #row-getfiles, #row-files/);
	// The Get files panel covers the column, opaque, with its own scroll.
	const panel = decls("#files-panel");
	assert.equal(panel.position, "absolute");
	assert.equal(panel["overflow-y"], "auto");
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

test("android.css: on a stacked page a Save's move plays over the Files sheet, and its portal lets taps through to the sheet", () => {
	assert.equal(decls('#android[data-layout="stack"] :is(#android-settings, #files-sheet)')["z-index"], "var(--z-menu)");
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

test("the settings are one item of the wide grid: the Phone card's rows, then Internet's choices as tiles", () => {
	const row = readFileSync(new URL("../src/components/android/RelayRow.tsx", import.meta.url), "utf8");
	assert.match(row, /<div className="cc-relay">/);
	assert.ok(areas().includes('"rule2 rule2 rule2 rule2 rule2 rule2" "settings settings settings settings settings settings" "rule3 rule3 rule3 rule3 rule3 rule3"'), areas());
	assert.equal(decls('#android[data-layout="wide"] .cc-settings')["grid-area"], "settings");
	// A card row: the label at the start, the control at the end, 12 px between them at least; a hairline between rows.
	const cardRow = decls(".cc-card-row");
	assert.equal(cardRow.display, "flex");
	assert.equal(cardRow["justify-content"], "space-between");
	assert.equal(cardRow.gap, "12px");
	assert.equal(decls(".cc-card-row + .cc-card-row")["border-top"], "1px solid var(--color-line)");
	// A tile: its name shrinks before its tag; the address field shrinks so Use stays in a 340 px sheet.
	assert.equal(decls(".cc-choice")["grid-template-columns"], "minmax(0, 1fr) auto");
	assert.equal(decls(".cc-choice-more")["grid-template-columns"], "minmax(0, 1fr) auto");
	// A press anywhere on a tile is its radio's (stretched over the tile), Set up and the field above it.
	assert.equal(decls(".cc-choice").position, "relative");
	assert.equal(decls(".cc-choice-radio::after").position, "absolute");
	assert.equal(decls(".cc-choice-radio::after").inset, "0");
	assert.equal(decls(".cc-choice-setup .btn")["z-index"], "1");
	assert.equal(decls(".cc-choice-more")["z-index"], "1");
	// The pending banner in the warning tint, in both themes' tokens.
	const banner = decls(".cc-relay-banner");
	assert.match(banner.border ?? "", /var\(--color-warn\)/);
	assert.match(banner.background ?? "", /var\(--color-warn\)/);
});

test("the Terminal tile is its own row under the tiles, and the column holds the overlay", () => {
	// Under the last tile row (the files tiles sit between Install APK and Full screen).
	assert.ok(areas().includes('"look look look restart restart restart" "term term debug debug ai ai" "nostore nostore nostore nostore nostore nostore"'), areas());
	assert.match(css, /#android\[data-layout="wide"\] #row-term \{[^}]*grid-area: term/);
	assert.match(css, /#android\[data-layout="wide"\] #android-column \{[^}]*position: relative/);
	assert.match(css, /\.android-cc\[data-ended\] :is\([^)]*#row-term/);
	// While the panel shows, the column does not scroll: the overlay (inset 0) stays on the column's box.
	assert.match(css, /#android-column:has\(#term-panel:not\(\[data-hidden\]\)\) \{[^}]*overflow: hidden/);
	assert.equal(decls('#android[data-layout="wide"] #row-term')["margin-top"], "8px");
});

test("below 640 px the Terminal tile shows its icon only, so the slim row keeps its two lines at 390 px (F4)", () => {
	const narrow = css.lastIndexOf(`@media (max-width: ${STACK_BELOW - 0.02}px)`);
	assert.equal(decls('#android[data-layout="stack"] #row-term .cc-term-name', narrow).display, "none");
	assert.ok(!css.slice(0, narrow).includes("#row-term .cc-term-name"), "the name hides only below 640 px");
	const row = readFileSync(new URL("../src/components/android/PhoneRow.tsx", import.meta.url), "utf8");
	assert.match(row, /id="row-term"[^>]*aria-label=\{TERM_LABEL\}/);
	assert.match(row, /<PromptIcon size=\{16\} \/><span className="cc-term-name">\{TERM_LABEL\}<\/span><\/button>/);
});

test("below 640 px Files and Theme show their icons only too, so the phone-width row keeps two lines at 390 px (I7)", () => {
	const narrow = css.lastIndexOf(`@media (max-width: ${STACK_BELOW - 0.02}px)`);
	for (const [id, name] of [["row-files", "cc-files-name"], ["row-look", "cc-look-name"]]) {
		assert.equal(decls(`#android[data-layout="stack"] #${id} .${name}`, narrow).display, "none", id);
		assert.ok(!css.slice(0, narrow).includes(`#${id} .${name}`), `${id}'s name hides only below 640 px`);
	}
	const row = readFileSync(new URL("../src/components/android/PhoneRow.tsx", import.meta.url), "utf8");
	assert.match(row, /id="row-files"[^>]*aria-label=\{FILES_LABEL\}/);
	assert.match(row, /<PortalIcon size=\{16\} \/><span className="cc-files-name">\{FILES_LABEL\}<\/span><\/button>/);
	assert.match(row, /id="row-look"[^>]*aria-label=\{THEME_LABEL\}/);
	assert.match(row, /<SunIcon size=\{16\} \/>\}<span className="cc-look-name">\{THEME_LABEL\}<\/span><\/button>/);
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

test("the starfield: a --color-ok fill, its stars still under reduced motion, and a busy Install APK or Save my phone not dimmed", () => {
	assert.match(decls(".cc-starfill").background ?? "", /var\(--color-ok\)/);
	const at = css.indexOf("@media (prefers-reduced-motion: reduce) {\n", css.indexOf(".cc-starfill {"));
	assert.ok(at > 0, "the starfield's reduced-motion block");
	assert.equal(decls(".cc-star, .cc-star::before, .cc-staredge", at).animation, "none", "the stars stop");
	const block = css.slice(at, css.indexOf("\n}", at));
	assert.ok(!/\.cc-starfill[^{]*\{[^}]*(width|display|opacity)/.test(block), "the fill stays");
	// Over .android-key:disabled's dim and .btn-primary's white or black: one look for both tiles while busy.
	const busy = decls('#android :is(#row-apk, #row-save)[aria-busy="true"]');
	assert.equal(busy.opacity, "1");
	assert.match(busy.background ?? "", /var\(--color-ok\)/);
	assert.equal(busy.color, "var(--color-fg)");
	const source = (name: string) => readFileSync(new URL(`../src/components/android/${name}`, import.meta.url), "utf8");
	assert.match(source("PhoneRow.tsx"), /id="row-apk"[^>]*aria-busy=\{apkBusy \? true : undefined\}/);
	assert.match(source("SettingsPopover.tsx"), /id="row-save"[^>]*disabled=\{ended\} aria-disabled=\{saving \|\| undefined\} aria-busy=\{saving \|\| undefined\}/);
});

test("a11y: Save my phone keeps its focus while it saves (aria-disabled, its clicks ignored); the dialog's starfields are progressbars, the stars hidden", () => {
	const source = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
	assert.doesNotMatch(source("components/android/SettingsPopover.tsx"), /id="row-save"[^>]*disabled=\{ended \|\| saving\}/, "not disabled while saving");
	assert.match(source("android.ts"), /\$<HTMLButtonElement>\("row-save"\)\.onclick = \(\) => \{\n\t\tconst tab = androidUi\.get\(\)\.tab;\n\t\tif \(androidUi\.get\(\)\.saving \|\| !tab\) return;/);
	const star = source("components/android/Starfield.tsx");
	assert.match(star, /const aria = label === undefined \? \{ "aria-hidden": true \} : barAria\(label, value, done\);/);
	assert.match(star, /<span className="cc-starfield" \{\.\.\.aria\}/);
	for (const part of ["cc-starfill", "cc-stars", "cc-staredge"]) assert.match(star, new RegExp(`<span className="${part}" aria-hidden="true"`), part);
	assert.match(source("components/android/AndroidQuestion.tsx"), /<Starfield value=\{row\.bar\.value\} done=\{row\.bar\.done\} label=\{row\.name\} \/>/);
	// A busy tile's starfield stays hidden: the tile's words give the share.
	assert.match(source("components/android/PhoneRow.tsx"), /<Starfield value=\{apkBusy\.progress\} \/>/);
	assert.match(source("components/android/SettingsPopover.tsx"), /<Starfield value=\{saveProgress\} \/>/);
	assert.match(source("components/android/StageDot.tsx"), /aria-label=\{dot\.label \?\? dot\.text\} data-help=\{dot\.text\}/);
});

// The starlight: a component's source, and a word's contrast on style.css's --color-ok (dark, light) under brightness `k`.
const tsx = (name: string) => readFileSync(new URL(`../src/components/android/${name}`, import.meta.url), "utf8");
const GREEN = { dark: "#45d483", light: "#107d32" };
function contrast(a: string, b: string, k = 1): number {
	const lum = (hex: string) => {
		const [r, g, b] = [1, 3, 5].map((i) => {
			const c = Math.min(255, parseInt(hex.slice(i, i + 2), 16) * k) / 255;
			return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
	};
	const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
	return (hi! + 0.05) / (lo! + 0.05);
}
const brightness = (filter: string | undefined) => Number(/^brightness\(([\d.]+)\)/.exec(filter ?? "")?.[1]);

test("starlight: the Start disc is a starfield", () => {
	const style = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
	for (const g of Object.values(GREEN)) assert.ok(style.includes(`--color-ok: ${g};`), g);
	const disc = decls('.android-ring[data-tone="ok"]');
	assert.match(disc.background ?? "", /^radial-gradient\(circle at 50% 44%, var\(--color-ok\) 0 46%, /, "full green where the word sits");
	assert.equal(disc.overflow, "hidden");
	assert.match(disc.animation ?? "", /^android-disc-glow [\d.]+s ease-in-out infinite$/);
	// The word as today: 10:1 on the dark look's green, 5.3:1 on the light look's, 4.5:1 or more under its hover.
	assert.equal(disc.color, "#04130a");
	assert.equal(decls(':root[data-theme="light"] .android-ring[data-tone="ok"]').color, "#fff");
	const hover = brightness(decls('.android-ring[data-tone="ok"]:hover').filter);
	const lightHover = brightness(decls(':root[data-theme="light"] .android-ring[data-tone="ok"]:hover').filter);
	assert.deepEqual([hover, lightHover], [1.1, 1.06]);
	assert.ok(contrast(GREEN.dark, "#04130a") >= 9.9 && contrast(GREEN.dark, "#04130a", hover) >= 9.9);
	assert.ok(contrast(GREEN.light, "#ffffff") >= 5.2);
	assert.ok(contrast(GREEN.light, "#ffffff", lightHover) >= 4.5);
	// The stars: decoration under the word, still on a disabled Start, whose glow stops too.
	assert.equal(decls(".cc-sky")["pointer-events"], "none");
	assert.equal(decls(".android-ring > span")["z-index"], "1");
	assert.equal(decls('.android-ring[data-tone="ok"]:disabled').animation, "none");
	assert.equal(decls(":disabled > .cc-sky .cc-star, :disabled > .cc-sky .cc-star::before").animation, "none");
	assert.match(tsx("Starfield.tsx"), /<i className="cc-sky" data-sky=\{sky\} aria-hidden="true">/);
	assert.match(tsx("Circle.tsx"),
		/<button id="start" type="button" className="android-ring" data-tone="ok" style=\{style\} disabled=\{loading \|\| receiving\}><StarSky sky="disc" \/><span>\{title\}<\/span><\/button>/);
});

test("starlight: Continue my phone is a starfield button", () => {
	const btn = decls("#continue-saved");
	assert.match(btn.background ?? "", /^linear-gradient\(180deg, var\(--color-ok\) 0 45%, /);
	assert.equal(btn.overflow, "hidden");
	// Dark words on the dark look's green, white on the light look's; the hovers keep them readable.
	assert.equal(btn.color, "#04130a");
	assert.equal(decls(':root[data-theme="light"] #continue-saved').color, "#fff");
	assert.equal(brightness(decls("#continue-saved:hover").filter), 1.08);
	const lightHover = brightness(decls(':root[data-theme="light"] #continue-saved:hover').filter);
	assert.ok(contrast(GREEN.light, "#ffffff", lightHover) >= 4.5);
	assert.equal(decls("#continue-saved > span")["z-index"], "1");
	// Disabled until the circle's Start: .btn:disabled's dim (style.css) applies, the stars stand still.
	assert.equal(btn.opacity, undefined);
	assert.equal(decls(":disabled > .cc-sky .cc-star, :disabled > .cc-sky .cc-star::before").animation, "none");
	assert.match(tsx("SaveCards.tsx"),
		/<button id="continue-saved" type="button" className="btn btn-sm btn-primary" disabled=\{!ready\}><StarSky sky="button" \/><span>\{CONTINUE_LABEL\}<\/span><\/button>/);
});

test("starlight: the loading ring's arc is a starfield and its turning arc has a tail", () => {
	assert.equal(decls(".android-ring").background, "#1f2933", "the track; StarArc draws the arc");
	assert.equal(decls(".cc-ring-arc").background, "conic-gradient(color-mix(in srgb, var(--color-ok) 40%, #1f2933) 0, var(--color-ok) calc(var(--p) * 1%), transparent 0)");
	assert.equal(decls(".cc-ring-band").mask, "radial-gradient(circle closest-side, transparent 83.6%, #000 84.4%)", "the ring's band (inset 8%)");
	assert.equal(decls(".cc-ring-lit").mask, "conic-gradient(#000 calc(var(--p) * 1%), transparent 0)", "the stars kept to the arc");
	assert.equal(decls(".cc-ring-edge").rotate, "calc(var(--p) * 3.6deg)", "the glowing edge leads");
	assert.match(decls(".cc-ring .cc-sky").animation ?? "", /^android-turn 40s linear infinite$/, "the stars drift along the arc");
	// Turning: a 30% arc with a fading tail turns; the ring and its words no longer turn.
	const turn = decls(".android-ring[data-spin] > .cc-ring");
	assert.equal(turn["--p"], "30");
	assert.match(turn.animation ?? "", /^android-turn [\d.]+s linear infinite$/);
	assert.match(decls(".android-ring[data-spin] .cc-ring-arc").background ?? "", /^conic-gradient\(transparent 0, /);
	assert.match(decls(".android-ring[data-spin] .cc-ring-lit").mask ?? "", /^conic-gradient\(transparent 0, #000 12%, /);
	assert.ok(!/\n\.android-ring\[data-spin\](?: > span)? \{/.test(css), "no turning ring or counter-turning words");
	const circle = tsx("Circle.tsx");
	assert.match(circle, /\{!resting && <StarArc \/>\}/);
	assert.match(circle, /<i className="cc-ring" aria-hidden="true">/);
	assert.match(circle, /<i className="cc-ring-band"><i className="cc-ring-lit"><StarSky sky="ring" \/><\/i><\/i>/);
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

test("starlight: the resting ring stays plain grey", () => {
	assert.equal(decls('.android-ring[data-tone="off"]').background, "#3a424c");
	assert.deepEqual([...css.matchAll(/^[^{}\n]*\[data-tone="off"\][^{}\n]*\{/gm)].map((m) => m[0]), ['.android-ring[data-tone="off"] {']);
	const circle = tsx("Circle.tsx");
	assert.match(circle, /const resting = !shared && c\.kind === "resting";/);
	assert.match(circle, /data-tone=\{resting \? "off" : undefined\}/);
	assert.match(circle, /\{!resting && <StarArc \/>\}/);
});

const tsxSrc = (name: string) => readFileSync(new URL(`../src/components/android/${name}`, import.meta.url), "utf8");
const narrowAt = () => css.lastIndexOf(`@media (max-width: ${STACK_BELOW - 0.02}px)`);

test("side: closed the side track is 0 px with 24 px gaps (48 px between stage and controls, as v10.1)", () => {
	const wide = decls('#android[data-layout="wide"]');
	assert.equal(wide["grid-template-columns"], "minmax(0, 1fr) 0px var(--col)");
	assert.equal(wide["grid-template-areas"], '"stage side notes" "stage side column"');
	assert.equal(wide["column-gap"], "var(--gap)");
	assert.equal(decls("#android")["--gap"], `${GAP}px`);
	assert.equal(2 * GAP, 48);
	assert.equal(decls("#side")["grid-area"], "side");
	assert.equal(decls("#side").overflow, "hidden", "the column's clip");
});

test("debug: the open panel is the 440 px column with 20 px gaps and 24 px stage sides", () => {
	const open = decls('#android[data-layout="wide"][data-side="open"]');
	assert.equal(open["grid-template-columns"], `minmax(0, 1fr) ${SIDE_W}px var(--col)`);
	assert.equal(open["--gap"], `${SIDE_GAP}px`);
	assert.equal(open["--stage-px"], `${SIDE_STAGE_PX}px`);
	assert.deepEqual([SIDE_W, SIDE_GAP, SIDE_STAGE_PX], [440, 20, 24]);
	// The column opens with the Debug panel (sideOpen); data-debug says the panel is Debug's.
	const page = tsxSrc("Page.tsx");
	assert.match(page, /const side = useAndroidUi\(sideOpen\);/);
	assert.match(page, /data-side=\{side \? "open" : undefined\}/);
	assert.match(page, /data-debug=\{debug \? "open" : undefined\}/);
	assert.match(tsxSrc("DebugPanel.tsx"), /id="debug-panel"[^>]*data-on=\{shown \|\| undefined\}/);
});

test("side: opening runs 240 ms cubic-bezier(0, 0, .2, 1) on grid-template-columns, column-gap and the stage's padding; closing cubic-bezier(.4, 0, 1, 1)", () => {
	const out = "cubic-bezier(0, 0, .2, 1)", back = "cubic-bezier(.4, 0, 1, 1)";
	assert.equal(decls('#android[data-layout="wide"][data-side="open"][data-moving]').transition, `grid-template-columns .24s ${out}, column-gap .24s ${out}`);
	assert.equal(decls('#android[data-layout="wide"][data-moving]').transition, `grid-template-columns .24s ${back}, column-gap .24s ${back}`);
	assert.equal(decls('#android[data-layout="wide"][data-side="open"][data-moving] #left').transition, `padding .24s ${out}`);
	assert.equal(decls('#android[data-layout="wide"][data-moving] #left').transition, `padding .24s ${back}`);
	// Stacked, the column's height (growSide) on the same timing.
	assert.equal(decls('#android[data-layout="stack"] #side').transition, `height .24s ${back}`);
	assert.equal(decls('#android[data-layout="stack"][data-side="open"] #side')["transition-timing-function"], out);
});

test("badge: on a wide page the stage's top eases 240 ms cubic-bezier(0, 0, .2, 1) as the strip comes and goes, not in full screen", () => {
	assert.equal(decls('#android[data-layout="wide"] #left[data-strip-moving]:not(:fullscreen)').transition, "padding .24s cubic-bezier(0, 0, .2, 1)");
	// Phone.tsx marks the stage while the strip comes or goes (the mode on or off), for the side column's 260 ms.
	const phone = tsxSrc("Phone.tsx");
	assert.match(phone, /data-strip-moving=\{stripMoving \|\| undefined\}/);
	assert.match(phone, /if \(wasStrip !== strip\) \{\n\t\tsetWasStrip\(strip\);\n\t\tsetStripMoving\(true\);\n\t\}/);
	assert.match(phone, /setTimeout\(\(\) => setStripMoving\(false\), MOVE_MS\)/);
	assert.match(phone, /const MOVE_MS = 260;/);
	// Reduced motion: style.css's rule stops it (it is not !important).
	assert.ok(!decls('#android[data-layout="wide"] #left[data-strip-moving]:not(:fullscreen)').transition!.includes("!important"));
});

test("side: the shown panel is 440 px wide, right-aligned, fades in 200 ms 40 ms late and moves 12 px left; the one going fades out in 140 ms", () => {
	const panel = decls('#android[data-layout="wide"] #side > *');
	assert.deepEqual([panel.position, panel.top, panel.right, panel.bottom, panel.width], ["absolute", "0", "0", "0", `${SIDE_W}px`]);
	assert.equal(decls('#android[data-layout="wide"] #side > :not([data-on])').translate, "12px 0");
	const going = decls("#side > *");
	assert.deepEqual([going.opacity, going.visibility], ["0", "hidden"]);
	assert.equal(going.transition, "opacity .14s ease-in, translate .24s cubic-bezier(.4, 0, 1, 1), visibility 0s linear .24s");
	const shown = decls("#side > [data-on]");
	assert.deepEqual([shown.opacity, shown.visibility], ["1", "visible"]);
	assert.equal(shown.transition, "opacity .2s ease-out .04s, translate .24s cubic-bezier(0, 0, .2, 1)");
	// The column's edge: 12 px corners and a 1 px line, over the panel.
	assert.equal(decls('#android[data-layout="wide"] #side')["border-radius"], "12px");
	assert.equal(decls('#android[data-layout="wide"] #side::after').border, "1px solid var(--color-line)");
});

test("side: with reduced motion nothing moves and the content fades in 120 ms", () => {
	const at = css.indexOf("@media (prefers-reduced-motion: reduce) {\n", css.indexOf("#side > [data-on] {"));
	assert.ok(at > 0, "the side column's reduced-motion block");
	const fade = decls("#side > *", at);
	assert.equal(fade.translate, "none !important");
	assert.equal(fade.transition, "opacity .12s linear !important", "an id rule with !important outranks style.css's `transition: none !important`");
	// The track, the gaps, the stage's padding and the height stop by style.css's rule (theirs are not !important).
	const style = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
	assert.match(style, /@media \(prefers-reduced-motion: reduce\) \{ \*, \*::before, \*::after, ::backdrop \{ animation: none !important; transition: none !important; \} \}/);
	for (const sel of ['#android[data-layout="wide"][data-moving]', '#android[data-layout="wide"][data-side="open"][data-moving]', '#android[data-layout="wide"][data-moving] #left', '#android[data-layout="stack"] #side'])
		assert.ok(!decls(sel).transition?.includes("!important"), sel);
	// And the stacked growth is at once (growSide's reduced), with no smooth scroll.
	const page = tsxSrc("Page.tsx");
	assert.match(page, /const reduced = reducedMotion\(\);/);
	assert.match(page, /growSide\(el, open, reduced, /);
	assert.match(page, /behavior: reduced \? "auto" : "smooth"/);
});

test("debug: the tile shares the Terminal row with AI on a wide page", () => {
	assert.ok(areas().includes('"look look look restart restart restart" "term term debug debug ai ai" "nostore nostore nostore nostore nostore nostore"'), areas());
	const tile = decls('#android[data-layout="wide"] #row-debug');
	assert.deepEqual([tile["grid-area"], tile["margin-top"]], ["debug", "8px"]);
	const row = tsxSrc("PhoneRow.tsx");
	assert.ok(row.indexOf('id="row-term"') > 0 && row.indexOf('id="row-term"') < row.indexOf('id="row-debug"'), "after Terminal");
	assert.match(row, /id="row-debug"[^>]*data-help=\{DEBUG_TIP\}[^>]*aria-label=\{debugTileLabel\(unseen\)\}[^>]*aria-expanded=\{debugIsShown\}[^>]*disabled=\{debugIsOff\}/);
	assert.match(css, /\.android-cc\[data-ended\] :is\([^)]*#row-term, #row-debug/);
});

test("debug: below 640 px Debug and Full screen are icons and the badge sits on the icon", () => {
	const narrow = narrowAt();
	assert.equal(decls('#android[data-layout="stack"] #row-debug .cc-debug-name', narrow).display, "none");
	assert.equal(decls('#android[data-layout="stack"] #row-full .cc-full-name', narrow).display, "none");
	for (const name of ["#row-debug .cc-debug-name", "#row-full .cc-full-name"]) assert.ok(!css.slice(0, narrow).includes(name), `${name} hides only below 640 px`);
	const row = tsxSrc("PhoneRow.tsx");
	assert.match(row, /<BugIcon size=\{16\} \/><span className="cc-debug-name">\{DEBUG_LABEL\}<\/span>\{unseen > 0 && <span className="dbg-count" aria-hidden="true">\{unseen\}<\/span>\}<\/button>/);
	assert.match(row, /id="row-full"[^>]*aria-label=\{FULL_SCREEN_LABEL\}/);
	assert.match(row, /<span className="cc-full-name">\{FULL_SCREEN_LABEL\}<\/span><\/button>/);
	// On the slim row the badge sits on the button's corner, ringed in the page's colour.
	assert.equal(decls("#row-debug").position, "relative");
	const badge = decls('#android[data-layout="stack"] .dbg-count');
	assert.deepEqual([badge.top, badge.right, badge["box-shadow"]], ["-7px", "-7px", "0 0 0 2px var(--color-bg)"]);
});

test("debug: the badge uses --color-err", () => {
	const badge = decls(".dbg-count");
	assert.equal(badge.background, "var(--color-err)");
	assert.equal(badge.color, "var(--color-bg)");
	assert.equal(badge.position, "absolute");
});

test("side: three tiles share the controls row wide, and the slim row keeps two lines at 390 px", () => {
	const cc = decls('#android[data-layout="wide"] .android-cc');
	assert.equal(cc["grid-template-columns"], "repeat(6, minmax(0, 1fr))");
	const rows = [...areas().matchAll(/"([^"]+)"/g)].map((m) => m[1]!.split(" "));
	assert.ok(rows.length > 20 && rows.every((r) => r.length === 6), "six columns in every row");
	assert.ok(rows.some((r) => r.join(" ") === "term term debug debug ai ai"), "Terminal, Debug and AI, a third each");
	const tile = decls('#android[data-layout="wide"] #row-ai');
	assert.deepEqual([tile["grid-area"], tile["margin-top"]], ["ai", "8px"]);
	// With no AI tile (a share arrives), Terminal and Debug take the row's halves.
	assert.equal(decls('#android[data-layout="wide"] .android-cc:not(:has(#row-ai)) #row-term')["grid-column"], "1 / 4");
	assert.equal(decls('#android[data-layout="wide"] .android-cc:not(:has(#row-ai)) #row-debug')["grid-column"], "4 / 7");
	const row = tsxSrc("PhoneRow.tsx");
	assert.ok(row.indexOf('id="row-debug"') < row.indexOf('id="row-ai"') && row.indexOf('id="row-ai"') < row.indexOf('id="row-look"'), "AI after Debug, before Theme");
	assert.match(row, /id="row-ai"[^>]*aria-label=\{agentTileLabel\(tile\.mark\)\}[^>]*aria-expanded=\{agentIsShown\}[^>]*aria-controls="ai-panel"/);
	assert.match(row, /<BotIcon size=\{16\} \/><span className="ai-tile-name"><span className="cc-ai-name">\{AI_LABEL\}<\/span>/);
	assert.match(row, /id="row-off"[^>]*aria-label=\{OFF_LABEL\}[^>]*><PowerIcon size=\{16\} \/><span className="cc-off-name">\{OFF_LABEL\}<\/span><\/button>/);
	// Below 640 px AI and Off are icons too (Terminal, Files, Debug, Theme and Full screen are already), 4 px apart.
	const narrow = narrowAt();
	assert.equal(decls('#android[data-layout="stack"] #row-ai .cc-ai-name', narrow).display, "none");
	assert.equal(decls('#android[data-layout="stack"] #row-off .cc-off-name', narrow).display, "none");
	for (const name of ["#row-ai .cc-ai-name", "#row-off .cc-off-name"]) assert.ok(!css.slice(0, narrow).includes(name), `${name} hides only below 640 px`);
	assert.equal(decls('#android[data-layout="stack"] .android-cc-keys', narrow)["column-gap"], "4px");
	// The second line at 390 px: "?" and eight icon buttons (Files, Terminal, Debug, AI, Theme, Full screen, Off, More),
	// each .btn-sm's 10 px sides round a 16 px icon, in 390 px less the row's 8 px sides. Measured in Chrome at 390 px:
	// an icon button 36 px, "?" 27 px, Off with its name 60 px.
	assert.match(readFileSync(new URL("../src/style.css", import.meta.url), "utf8"), /\.btn-sm \{ @apply h-7 rounded-md px-2\.5 /);
	const icon = 16 + 2 * 10, q = 27, offNamed = 60, line = 390 - 2 * 8;
	assert.ok(q + 8 * icon + 8 * 4 <= line, `${q + 8 * icon + 8 * 4} px`);
	assert.ok(q + 7 * icon + offNamed + 8 * 6 > line, "Off with its name and v11's 6 px would wrap it to a third line");
	// The tile's pressed look and its mark: words beside the name wide, a dot on the slim row's corner ("!" for a card).
	assert.equal(decls("#row-ai").position, "relative");
	assert.equal(decls('#android[data-layout="stack"] .ai-tile-name').display, "contents");
	const dot = decls('#android[data-layout="stack"] .ai-pip');
	assert.deepEqual([dot.position, dot.top, dot.right, dot["box-shadow"]], ["absolute", "-4px", "-4px", "0 0 0 2px var(--color-bg)"]);
	assert.equal(decls('.ai-pip[data-state="wait"]')["--pip"], "var(--color-warn)");
	assert.equal(decls('.ai-pip[data-state="off"]')["--pip"], "var(--color-muted)");
	assert.equal(decls('.ai-pip[data-state="ok"]')["--pip"], "var(--color-ok)", "the person's turn: green");
});

test("layout: the stage's width leaves the side track and two gaps (0 + 2 × 24 closed, 440 + 2 × 20 open)", () => {
	assert.equal(wideStageWidth(1440, 420, false), 1440 - 2 * GUTTER - 420 - (0 + 2 * 24));
	assert.equal(wideStageWidth(1440, 420, true), 1440 - 2 * GUTTER - 420 - (440 + 2 * 20));
	const win = { w: 1440, h: 900 };
	// Closed, as v10.1 drew it (one 48 px gap); open, the side track and the 24 px stage sides.
	assert.equal(widePhoneHeight(win, S, 420), phoneHeight({ w: 1440 - 2 * GUTTER - 48 - 420 - 2 * stagePadX(1440), h: 900 - 2 * GUTTER - STAGE_PAD_TOP - STAGE_PAD_Y }, S));
	assert.equal(widePhoneHeight(win, S, 420, true), phoneHeight({ w: wideStageWidth(1440, 420, true) - 2 * SIDE_STAGE_PX, h: 900 - 2 * GUTTER - STAGE_PAD_TOP - STAGE_PAD_Y }, S));
	// At 1440x900 the window's height holds the phone either way; at 1280x800 the panel's track narrows it.
	assert.ok(widePhoneHeight(win, S, 420, true) <= widePhoneHeight(win, S, 420));
	assert.ok(widePhoneHeight({ w: 1280, h: 800 }, S, 420, true) < widePhoneHeight({ w: 1280, h: 800 }, S, 420), "a smaller phone while the panel shows");
	assert.deepEqual(chooseLayout(win, S), { layout: "wide", column: 420 });
});

test("layout: with the side column open, the page stays wide while the phone keeps SIDE_KEEP (2/3) of its closed height; else it stacks", () => {
	assert.equal(SIDE_KEEP, 2 / 3);
	const at = (w: number, h: number) => {
		const win = { w, h }, closed = chooseLayout(win, S), open = chooseLayout(win, S, true);
		return { closed, open, kept: widePhoneHeight(win, S, closed.column, true) / widePhoneHeight(win, S, closed.column) };
	};
	for (const [w, h] of [[1024, 768], [1100, 700], [1180, 820]] as const) {
		const x = at(w, h);
		assert.deepEqual(x.closed, { layout: "wide", column: 420 }, `${w}x${h} closed: wide, as v10.1`);
		assert.ok(x.kept < SIDE_KEEP, `${w}x${h}: ${x.kept}`);
		assert.deepEqual(x.open, { layout: "stack", column: 0 }, `${w}x${h} open: the panel goes under the phone`);
	}
	for (const [w, h] of [[1280, 800], [1366, 768], [1440, 900], [1920, 1080]] as const) {
		const x = at(w, h);
		assert.deepEqual(x.open, x.closed, `${w}x${h} open: wide with the same column`);
		assert.equal(x.open.layout, "wide");
	}
	assert.equal(Math.round(widePhoneHeight({ w: 1280, h: 800 }, S, 420, true)), 533, "1280x800: 533 of 694 px");
	assert.equal(Math.round(widePhoneHeight({ w: 1280, h: 800 }, S, 420)), 694);
	// Every window: open, the closed layout when wide and the phone keeps SIDE_KEEP of its height; else stacked.
	for (let w = 640; w <= 2600; w += 40) {
		for (let h = 400; h <= 1600; h += 40) {
			const win = { w, h }, closed = chooseLayout(win, S), open = chooseLayout(win, S, true);
			const keeps = closed.layout === "wide" && widePhoneHeight(win, S, closed.column, true) >= SIDE_KEEP * widePhoneHeight(win, S, closed.column);
			assert.deepEqual(open, keeps ? closed : { layout: "stack", column: 0 }, JSON.stringify(win));
		}
	}
});

test("debug: on a wide page the Live log pane fills the panel and its box scrolls itself", () => {
	assert.equal(decls('#android[data-layout="wide"] .dbg-pane[data-pane="log"]').height, "100%", "a definite height for the box to flex in");
	const log = decls(".dbg-log");
	assert.deepEqual([log.flex, log["min-height"], log["overflow-y"]], ["1 1 0", "140px", "auto"]);
	assert.deepEqual([decls(".dbg-body").flex, decls(".dbg-body")["min-height"]], ["1", "0"]);
	const stacked = decls('#android[data-layout="stack"] .dbg-log');
	assert.deepEqual([stacked.flex, stacked.height], ["none", "300px"], "stacked: a fixed box in the page's scroll");
	// LogPane keeps that box at its newest line.
	const pane = tsxSrc("LogPane.tsx");
	assert.match(pane, /className="dbg-log"/);
	assert.match(pane, /el\.scrollTop = el\.scrollHeight/);
});

test("debug: the wide column moves only while it opens or closes, so a resize or full screen does not ease", () => {
	const easing = [...css.matchAll(/^(#android\[data-layout="wide"\][^{]*)\{([^}]*)\}/gm)].filter((m) => /transition:[^;]*(grid-template-columns|padding)/.test(m[2]!));
	assert.equal(easing.length, 5, "the track's and the stage's, opening and closing; the stage's as the badge's strip comes or goes");
	for (const m of easing) assert.match(m[1]!, /\[data-moving\]|\[data-strip-moving\]:not\(:fullscreen\)/, m[1]);
	assert.equal(decls('#android[data-layout="wide"]').transition, undefined);
	const page = tsxSrc("Page.tsx");
	assert.match(page, /data-moving=\{moving \|\| undefined\}/);
	assert.match(page, /setTimeout\(\(\) => setMoving\(false\), MOVE_MS\)/);
	assert.match(page, /const MOVE_MS = 260;/);
});

test("debug: on touch the panel's tabs are touch-sized", () => {
	const at = css.indexOf("@media (pointer: coarse) {\n", css.indexOf(".dbg-tabs .android-seg-item {"));
	assert.ok(at > 0, "a coarse-pointer block after the tabs' rule");
	assert.equal(decls(".dbg-tabs .android-seg-item", at).height, "calc(var(--hit) - 6px)");
});

test("phones: the drawer and Debug share #side; switching cross-fades, one out in 140 ms while the other comes in", () => {
	const page = tsxSrc("Page.tsx");
	assert.match(page, /<div id="side" ref=\{ref\}><DebugPanel \/><PhonesDrawer \/><AgentPanel \/><\/div>/, "the drawer is the column's second panel, the AI panel its third");
	assert.match(page, /data-phones=\{phones \? "open" : undefined\}/);
	assert.match(tsxSrc("PhonesDrawer.tsx"), /<section id="phones-drawer" className="ph"[^>]*data-on=\{shown \|\| undefined\} inert=\{!shown\}/);
	// The one going fades out in 140 ms while the shown one fades in (200 ms, 40 ms late) in the same 440 px box.
	assert.equal(decls("#side > *").transition, "opacity .14s ease-in, translate .24s cubic-bezier(.4, 0, 1, 1), visibility 0s linear .24s");
	assert.equal(decls("#side > [data-on]").transition, "opacity .2s ease-out .04s, translate .24s cubic-bezier(0, 0, .2, 1)");
	assert.equal(decls('#android[data-layout="wide"] #side > *').width, `${SIDE_W}px`);
	// The column stays open while they switch (either one opens it), so its track does not move; stacked, its height goes
	// from the going panel's to the shown one's.
	assert.match(readFileSync(new URL("../src/android-ui.ts", import.meta.url), "utf8"), /export const sideOpen = \(s: AndroidUi\) => debugShown\(s\) \|\| phonesShown\(s\) \|\| agentShown\(s\);/);
	assert.match(tsxSrc("AgentPanel.tsx"), /<section id="ai-panel" className="dbg ai-panel"[^>]*data-on=\{shown \|\| undefined\} inert=\{!shown\}/);
	assert.match(page, /growSide\(el, true, reduced, undefined, lastH\.current\)/);
	// Wide, the list scrolls in the column; stacked, the page scrolls.
	assert.equal(decls(".ph-body")["overflow-y"], "auto");
	assert.equal(decls('#android[data-layout="stack"] .ph-body').overflow, "visible");
});

test("phones: the label sits centred in the stage's top edge, the stage's top padding 54 px (46 px stacked)", () => {
	const label = decls("#phone-name");
	assert.deepEqual([label.position, label.top, label.left, label.translate, label.height], ["absolute", "12px", "50%", "-50% 0", "32px"]);
	assert.match(label["max-width"] ?? "", /^calc\(100% - 120px\)$/, "clear of the state dot");
	assert.equal(decls("#android")["--stage-pt"], `${STAGE_PAD_TOP}px`);
	assert.equal(decls("#left").padding, "var(--stage-pt) var(--stage-px) var(--stage-py)");
	assert.equal(decls('#android[data-layout="stack"]')["--stage-pt"], `${STAGE_PAD_Y}px`, "a stacked page before Start has no label");
	assert.equal(decls('#android[data-layout="stack"][data-phase="phone"]')["--stage-pt"], `${RUN_PAD_TOP}px`);
	assert.deepEqual([STAGE_PAD_TOP, RUN_PAD_TOP], [54, 46]);
	const stacked = decls('#android[data-layout="stack"][data-phase="phone"] #phone-name');
	assert.deepEqual([stacked.top, stacked.height], ["8px", "30px"]);
	assert.equal(decls('#android[data-layout="stack"][data-phase="phone"] #phone-name', narrowAt())["max-width"], "calc(100% - 24px)", "below 640 px the state dot is in the slim row");
	assert.equal(decls("#android #left:fullscreen #phone-name").display, "none", "full screen shows the phone alone");
	assert.match(tsxSrc("Phone.tsx"), /<StageDot where="corner" \/>\s*<PhoneName \/>/);
});

test("layout: before Start a short stacked window keeps a stage for Start, never above the running phone's room", () => {
	// The rows: LANDING_PEEK under a tall stage; STAGE_FLOOR on a short window; FLOOR_ROOM under it on a tiny one.
	assert.equal(landingStage(800), 800 - LANDING_PEEK);
	assert.equal(landingStage(328), STAGE_FLOOR);
	assert.equal(landingStage(200), 200 - FLOOR_ROOM);
	// FLOOR_ROOM is what the running page keeps beyond the stage's own padding, so the phone before Start never outgrows it.
	assert.equal(FLOOR_ROOM, 2 * RUN_GUTTER + RUN_PAD_TOP + RUN_PAD_Y + ROW_H - 2 * GUTTER - 2 * STAGE_PAD_Y);
	// 640 x 360 (16 px gutters, 20 px padding) and 568 x 320 (8 px and 12 px below 640 px) stack: the phone with Start is at
	// least the old peek's (151 px), and Start's ring at least 44 px; 844 x 390 is wide.
	const ring = (phone: number) => Math.min(0.52 * (phone * 9) / 16, 120);
	for (const [w, h, gutter, pad] of [[640, 360, 16, 20], [568, 320, 8, 12]] as const) {
		assert.equal(chooseLayout({ w, h }, S).layout, "stack");
		const phone = landingStage(h - 2 * gutter) - 2 * pad, old = h - 2 * gutter - 151 - 2 * pad;
		assert.ok(phone >= old && ring(phone) >= 44, `${w}x${h}: ${phone} px, was ${old}`);
	}
	assert.equal(chooseLayout({ w: 844, h: 390 }, S).layout, "wide");
	for (let h = 0; h <= 3000; h++) assert.ok(landingStage(h - 2 * GUTTER) - 2 * STAGE_PAD_Y <= h - 2 * RUN_GUTTER - RUN_PAD_TOP - RUN_PAD_Y - ROW_H, `${h}`);
});

test("layout: the label's band is in the stage's height (54 px over a wide stage, 46 px over a running stacked one), so the phone never overflows its stage", () => {
	const win = { w: 1440, h: 900 };
	assert.equal(widePhoneHeight(win, S, 420), phoneHeight({ w: wideStageWidth(1440, 420, false) - 2 * stagePadX(1440), h: 900 - 2 * GUTTER - STAGE_PAD_TOP - STAGE_PAD_Y }, S));
	assert.equal(stackedPhoneHeight({ w: 390, h: 844 }, S), phoneHeight({ w: 390, h: 844 - RUN_PAD_TOP - EDGE_PAD_Y - EDGE_ROW_H }, S));
	assert.equal(stackedPhoneHeight({ w: 900, h: 800 }, S), Math.max(
		phoneHeight({ w: 900 - 2 * GUTTER - 2 * stagePadX(900), h: landingStage(800 - 2 * GUTTER) - 2 * STAGE_PAD_Y }, S),
		phoneHeight({ w: 900 - 2 * RUN_GUTTER - 2 * RUN_PAD_X, h: 800 - 2 * RUN_GUTTER - RUN_PAD_TOP - RUN_PAD_Y - ROW_H }, S),
	));
	// Every window: the chosen phone and its stage's paddings fit the window's height.
	for (const screen of [S, S2, nativeSize(S, 2)]) {
		for (let w = 320; w <= 2400; w += 20) {
			for (let h = 400; h <= 1500; h += 20) {
				const { layout, column } = chooseLayout({ w, h }, screen);
				if (layout === "wide") assert.ok(widePhoneHeight({ w, h }, screen, column) + STAGE_PAD_TOP + STAGE_PAD_Y + 2 * GUTTER <= h + 1e-9, `${w}x${h}`);
				else if (w < STACK_BELOW) assert.ok(phoneHeight({ w, h: h - RUN_PAD_TOP - EDGE_PAD_Y - EDGE_ROW_H }, screen) + RUN_PAD_TOP + EDGE_PAD_Y + EDGE_ROW_H <= h + 1e-9, `${w}x${h}`);
			}
		}
	}
});

test("the Save card has its own row of the wide grid, above the saved card's, so the two never lie on each other", () => {
	assert.ok(areas().includes('"namecard namecard namecard namecard namecard namecard" "savecard savecard savecard savecard savecard savecard"'), areas());
	assert.equal(decls('#android[data-layout="wide"] .cc-namecard')["grid-area"], "namecard");
	assert.equal(decls('#android[data-layout="wide"] .cc-savecard')["grid-area"], "savecard");
	assert.equal(decls(".cc-namecard").display, "flex");
	const cards = tsxSrc("SaveCards.tsx");
	assert.match(cards, /<section id="save-name" aria-labelledby="save-name-title" className="android-note cc-namecard ph-savecard">/);
	// The cards of the savecard area (the saved card, the room line, the copy link, a share's) show one at a time.
	assert.ok(!/id="save-name"[^\n]*cc-savecard/.test(cards), "the Save card is not one of them");
});

test("a stacked landing opens the drawer below the welcome card: the card makes room for the side column, which hangs from its foot", () => {
	const at = css.indexOf("@supports (anchor-name: --a) {");
	assert.ok(at > 0, "where anchors work; elsewhere the column opens below the landing");
	assert.deepEqual(decls('#android[data-layout="stack"][data-phase="landing"] #welcome', at), { "anchor-name": "--welcome", "margin-bottom": "var(--side-h, 0px)" });
	assert.deepEqual(decls('#android[data-layout="stack"][data-phase="landing"] #side', at), { "position-anchor": "--welcome", top: "anchor(bottom, 100%)" });
	assert.deepEqual(decls(".android-welcome-choose"), { "align-self": "flex-start" });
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
		["wide", wideStageWidth(1440, 420, false), STAGE_PAD_TOP, STAGE_PAD_TOP], ["wide", wideStageWidth(1440, 420, true), STAGE_PAD_TOP, BADGE_PAD_TOP], ["stack", 390, RUN_PAD_TOP, BADGE_PAD_STACK],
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
	// At 390 px the stage is edge to edge, the badge 8 px in from each side, under its 400 px container's narrow rules.
	assert.deepEqual([decls(".ai-top").left, decls(".ai-top").right], ["8px", "8px"]);
	assert.equal(decls(".ai-top .ai-bar").width, "min(440px, 100%)");
	assert.equal(decls(".ai-bar")["container-type"], "inline-size");
	const narrow = css.indexOf("@container (max-width: 399.98px) {");
	assert.ok(narrow > 0, "the badge's narrow rules");
	assert.equal(decls(".ai-say", narrow)["font-size"], "12.5px");
	assert.equal(decls(".ai-stop svg", narrow).display, "none");
	assert.equal(decls(".ai-act", narrow).padding, "0 11px");
	// The words wrap; Stop keeps its width, on the bar's own right end.
	assert.equal(decls(".ai-text")["min-width"], "0");
	assert.equal(decls(".ai-text")["overflow-wrap"], "anywhere");
	assert.equal(decls(".ai-acts").flex, "none");
	assert.equal(decls(".ai-act")["white-space"], "nowrap");
	// Measured in Chrome at 390 px (12.5 px Geist): the word "Stop" and its button, the step's text box beside it, and
	// "AI · " with the 80-character step on one line. Chrome drew the step in two lines, Stop's right end at 372 px.
	const STOP_WORD = 29.5, STOP_W = 52.5, TEXT_W = 255.5, LINE_W = 491.6, STOP_RIGHT = 372;
	assert.equal(2 * 11 + 1 + STOP_WORD, STOP_W, "Stop: 2 × 11 px, its 1 px edge and the word");
	assert.ok(LINE_W > TEXT_W, "one line does not hold the step");
	assert.ok(LINE_W <= 2 * TEXT_W, "two lines do");
	assert.ok(STOP_RIGHT <= 390 - 8, "Stop's right end in the window");
});
