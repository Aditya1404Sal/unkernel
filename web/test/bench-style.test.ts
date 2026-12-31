// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The workbench's look (src/bench.css): its tokens, controls, signal colours, wordmark and type, read as text; the styles
// load nothing from another origin; the icons' stroke. Run: node --test web/test/bench-style.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithOxc } from "vite";
import { compareSpecificity, fakeAt, fakeEl, matches, pseudoOf, specificity, type FakeEl } from "./fake-element.ts";

const web = new URL("..", import.meta.url);
const text = (path: string): string => readFileSync(new URL(path, web), "utf8");
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");
const bench = strip(text("src/bench.css"));

type Rule = { sel: string; decls: Record<string, string> };
/** A style sheet's rules (the innermost blocks): each selector, spaces collapsed, and its declarations. */
const rules = (css: string): Rule[] =>
	[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
		sel: (m[1] as string).trim().replace(/\s+/g, " "),
		decls: Object.fromEntries((m[2] as string).split(";").map((d) => d.trim()).filter(Boolean)
			.map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()])),
	}));
const all = rules(bench);
/** The declarations of bench.css's one rule with exactly the selector `sel`. */
function decls(sel: string): Record<string, string> {
	const found = all.filter((r) => r.sel === sel);
	assert.equal(found.length, 1, `bench.css has one rule ${sel}`);
	return (found[0] as Rule).decls;
}

const LIGHT_SCOPE = "#android", DARK_SCOPE = ':root[data-theme="dark"] #android';
const LIGHT: Record<string, string> = {
	"--paper": "#ffffff", "--panel": "#ffffff", "--rail": "#fafafa",
	"--stage": "#f6f8fb", "--stage-dots": "radial-gradient(circle,#c4cfe0 .8px,transparent 1.1px) 0 0/9px 9px",
	"--line": "#e5e5e5", "--line-soft": "#f0f0f0",
	"--ink": "#171717", "--muted": "#525252", "--dim": "#6b6b6b", "--faint": "#a3a3a3",
	"--sub": "#fafafa", "--sub-2": "#f4f4f5", "--bezel": "#111111",
	"--ok": "#22c55e", "--ok-text": "#15803d", "--ai": "#2563eb", "--err": "#ef4444", "--warn": "#f59e0b", "--warn-text": "#b45309",
	"--ai-fill": "#2563eb", "--err-fill": "#dc2626",
};
const DARK: Record<string, string> = {
	...LIGHT,
	"--paper": "#0a0a0a", "--panel": "#0f0f0f", "--rail": "#0c0c0c",
	"--stage": "#0d0d0d", "--stage-dots": "radial-gradient(circle,#262a30 .8px,transparent 1.1px) 0 0/9px 9px",
	"--line": "#262626", "--line-soft": "#1c1c1c",
	"--ink": "#ededed", "--muted": "#a3a3a3", "--dim": "#8f8f8f", "--faint": "#5a5a5a",
	"--sub": "#171717", "--sub-2": "#171717", "--bezel": "#2a2a2a",
	"--ai": "#3b82f6", "--ok-text": "#22c55e", "--warn-text": "#f59e0b",
};

test("tokens: each theme's values: the design's, --dim a step further from the backgrounds for 4.5:1, and the added text and fill tokens", () => {
	const light = decls(LIGHT_SCOPE), dark = decls(DARK_SCOPE);
	assert.deepEqual(light, LIGHT);
	// The dark rule sits on the same element, so what it does not name stays light's.
	assert.deepEqual({ ...light, ...dark }, DARK);
	assert.ok(Object.keys(dark).every((k) => k in LIGHT), "the dark rule names only light's tokens");
});

/** WCAG's contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
	const lum = (hex: string) => {
		const [r, g, b2] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
		return 0.2126 * r! + 0.7152 * g! + 0.0722 * b2!;
	};
	const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
	return (hi! + 0.05) / (lo! + 0.05);
}

test("contrast: every text token is at least 4.5:1 on every background, in both themes; --faint is never a text's colour", () => {
	for (const [name, t] of [["light", LIGHT], ["dark", DARK]] as const) {
		for (const fg of ["--ink", "--muted", "--dim", "--ok-text", "--warn-text", "--ai"]) {
			for (const bg of ["--paper", "--panel", "--rail", "--stage", "--sub", "--sub-2"]) {
				const r = contrast(t[fg]!, t[bg]!);
				assert.ok(r >= 4.5, `${name}: ${fg} ${t[fg]} on ${bg} ${t[bg]}: ${r.toFixed(2)}`);
			}
		}
	}
	// --faint is for icons (the pen, the tree's chevron), the LED's off dot, the check words' hidden separator and a
	// disabled command's name, never for words to read.
	const texts = [...SHEETS].flatMap(([, css]) => rules(css)).filter((r) => r.decls.color === "var(--faint)").map((r) => r.sel);
	for (const sel of texts) assert.match(sel, /b-pen|b-tree-chev|aria-disabled|\.ai-words i|\.b-led$/, `${sel}: --faint as a text's colour`);
});

/** `a` mixed into `b` by the share `p` (CSS color-mix in srgb blends each channel straight), as #rrggbb. */
const mix = (a: string, b: string, p: number): string =>
	"#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * p + parseInt(b.slice(i, i + 2), 16) * (1 - p)).toString(16).padStart(2, "0")).join("");

test("contrast: white words on a signal's fill, and words on a tinted line, keep 4.5:1 in both themes", () => {
	// The counts and "AI driving" sit on a fill made for white words, not on the signal's own colour.
	for (const sel of ["#android .b-rail-count", "#android .b-tab-n"]) {
		assert.equal(decls(sel).background, "var(--err-fill)", sel);
		assert.equal(decls(sel).color, "#fff", sel);
	}
	assert.equal(decls("#android .b-status-ai").background, "var(--ai-fill)");
	// Settings' amber line and Phones' "This tab" chip: their words on their tint mixed into the paper.
	const warn = decls("#android #android-settings .b-warn-line"), chip = decls('#android .b-panel .ph-chip[data-run="this"]');
	assert.equal(warn.background, "color-mix(in srgb, var(--warn) 6%, var(--paper))");
	assert.equal(warn.color, "var(--warn-text)");
	assert.equal(chip.background, "color-mix(in srgb, var(--ok) 8%, var(--paper))");
	assert.equal(chip.color, "var(--ok-text)");
	for (const [name, t] of [["light", LIGHT], ["dark", DARK]] as const) {
		for (const fill of ["--err-fill", "--ai-fill"]) assert.ok(contrast("#ffffff", t[fill]!) >= 4.5, `${name}: white on ${fill} ${t[fill]}`);
		for (const [fg, tint, p] of [["--warn-text", "--warn", 0.06], ["--ok-text", "--ok", 0.08]] as const) {
			const bg = mix(t[tint]!, t["--paper"]!, p), r = contrast(t[fg]!, bg);
			assert.ok(r >= 4.5, `${name}: ${fg} on ${tint} ${p * 100}% in the paper (${bg}): ${r.toFixed(2)}`);
		}
	}
	// A crash's Download names its file kind in the dim words' colour: the site's faint is under 4.5:1 on dark's buttons.
	assert.match(text("src/android.css"), /\n\.dbg-ext \{[^}]*color: var\(--dim\);/);
});

/** The opaque colours `v` (a background) paints, as #rrggbb: each hex and each rgb() (over black and over white if it lets the page through). */
function painted(v: string): string[] {
	const hex = (h: string) => (h.length === 4 ? "#" + [...h.slice(1)].map((c) => c + c).join("") : h).toLowerCase();
	const out = [...v.matchAll(/#[0-9a-f]{3}(?:[0-9a-f]{3})?\b/gi)].map((m) => hex(m[0]));
	for (const m of v.matchAll(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:\s*[,/]\s*([\d.]+))?\s*\)/g)) {
		const c = "#" + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join(""), a = m[4] === undefined ? 1 : Number(m[4]);
		out.push(...(a >= 1 ? [c] : [mix(c, "#000000", a), mix(c, "#ffffff", a)]));
	}
	return out;
}

test("contrast: android.css writes a text colour by value only on a background it knows, at 4.5:1 there", () => {
	const css = rules(strip(text("src/android.css")));
	const byValue = (v: string) => /#[0-9a-f]{3,8}\b|rgba?\(/i.test(v) || (/^[a-z]+$/i.test(v) && !["inherit", "currentColor", "transparent"].includes(v));
	// The parts whose words sit on a fill the test knows, dark in both themes or their own: the files portal's label (on
	// the dark stage or Full screen's black; light's colours on the light stage, or on the sheet a stacked Save plays
	// over, never in Full screen), its move's card, the HUD's fill (rgba(2, 6, 23, .86) over anything), and the words of
	// a phone the AI opened that ended, in the screen's place.
	const hud = painted("rgba(2, 6, 23, .86)");
	const KNOWN: Array<[string, string[]]> = [
		[".files-lab", ["#0d0d0d", "#000000"]], [".files-lab small", ["#0d0d0d", "#000000"]],
		[':root[data-theme="light"] #left:not(:fullscreen) .files-lab', ["#f6f8fb", "#ffffff"]],
		[':root[data-theme="light"] #left:not(:fullscreen) .files-lab small', ["#f6f8fb", "#ffffff"]],
		[".files-card small", ["#ffffff"]],
		[".files-hud small", hud], [".files-tap", hud], ['.files-hud[data-tone="warn"]', hud],
		[".android-circle-words", ["#0b0d10"]],
	];
	// No words of its own: the portal's colour is its art's, its label has its own.
	const ART = [".files-portal"];
	const seen: string[] = [];
	for (const r of css.filter((x) => x.decls.color && byValue(x.decls.color))) {
		if (ART.includes(r.sel)) continue;
		const own = painted(r.decls.background ?? r.decls["background-color"] ?? ""), known = KNOWN.find(([sel]) => sel === r.sel)?.[1];
		const on = own.length ? own : known;
		assert.ok(on, `${r.sel} { color: ${r.decls.color} } on a background the page does not set with it`);
		for (const bg of on) {
			const c = contrast(painted(r.decls.color!)[0]!, bg);
			assert.ok(c >= 4.5, `${r.sel}: ${r.decls.color} on ${bg}: ${c.toFixed(2)}`);
		}
		seen.push(r.sel);
	}
	for (const [sel] of KNOWN) assert.ok(seen.includes(sel), `${sel}: a known part with no colour of its own now`);
	// Settings' Delete everything question: the muted words of the panel (4.5:1 on --panel in both themes, above), from
	// the panel's left like its rows.
	const del = css.find((r) => r.sel === ".android-delete")!.decls;
	assert.equal(del.color, "var(--muted)");
	assert.ok(!("justify-content" in del), `.android-delete { justify-content: ${del["justify-content"]} }`);
});

test("look: Recent's facts run across the row under its name and buttons; a list of facts breaks only after a dot", async () => {
	// The row is a grid: the icon, the name, Continue and Delete on the first line; the facts on the second, to the row's end.
	const row = decls("#android .b-rec");
	assert.deepEqual([row.display, row["grid-template-columns"]], ["grid", "auto minmax(0, 1fr) auto auto"]);
	assert.equal(decls("#android .b-rec-t").display, "contents");
	assert.deepEqual([decls("#android .b-rec-m")["grid-column"], decls("#android .b-rec-m")["grid-row"]], ["2 / -1", "2"]);
	// Each fact keeps its words together and its dot at its end ("Android 17 ·"), so no line starts with "·".
	const { wrapAtDots } = await import("../src/wasmdroid-text.ts") as { wrapAtDots?: (line: string) => string };
	assert.equal(typeof wrapAtDots, "function");
	assert.equal(wrapAtDots!("Android 17 · today 14:02 · 1.2 GB"), "Android\u00a017\u00a0· today\u00a014:02\u00a0· 1.2\u00a0GB");
	assert.equal(wrapAtDots!("Kept in your browser for your next visit (384 MB)"), "Kept in your browser for your next visit (384 MB)", "a sentence breaks as before");
	assert.match(text("src/components/android/SaveCards.tsx"), /<span className="b-rec-m">\{wrapAtDots\(recentFacts\(/);
	// The start block's version line and its mono line under Start (the download's "Getting your phone · 182 of 384 MB").
	const start = text("src/components/android/StartBlock.tsx");
	assert.match(start, /<p className="b-mono b-start-line">\{wrapAtDots\(startLine\(android, width, height\)\)\}<\/p>/);
	assert.match(start, /className=\{says \? "b-start-says" : "b-mono b-start-sub"\}>\{says \|\| shared \? line : wrapAtDots\(line\)\}<\/p>/);
});

test("look: Settings' groups are the panel's own rows, as the design draws them: no card, a soft line between rows in view", () => {
	const card = decls("#android #android-settings .cc-card");
	assert.deepEqual([card.padding, card.border, card.background], ["0", "0", "none"]);
	assert.equal(decls("#android #android-settings .cc-card-row:not([hidden]) ~ .cc-card-row")["border-top"], "1px solid var(--line-soft)");
});

test("look: the dark hatch has two colours; the power menu's items are the text's size in the ink; the command list's focus is not its hover", () => {
	// Before Start: light's stripes are its two subs; dark's two subs are one colour, so its second stripe is the inner line's.
	assert.equal(decls('#android[data-phase="landing"] .android-frame').background, "repeating-linear-gradient(-45deg, var(--sub-2) 0 6px, var(--sub) 6px 12px)");
	const hatch = decls(':root[data-theme="dark"] #android[data-phase="landing"] .android-frame').background ?? "";
	const [a, b] = [...hatch.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]!);
	assert.ok(a && b && DARK[a] !== DARK[b], `${hatch}: two colours`);
	// The menu's items: 12.5 px in the ink, the icon dim.
	assert.match(decls("#android .b-menu-item").font ?? "", /^500 12\.5px\/1 /);
	assert.equal(decls("#android .b-menu-item").color, "var(--ink)");
	// A resting pointer and the keyboard's row each show apart: the focus adds an ink bar the hover has not.
	const hover = decls("#android .b-cmd:hover"), focus = decls("#android .b-cmd:focus-visible");
	assert.notEqual(hover.background, focus.background);
	assert.equal(focus["box-shadow"], "inset 2px 0 0 var(--ink)");
	assert.ok(!all.some((r) => /\.b-cmd:is\(:hover, :focus-visible\)/.test(r.sel)), "no shared rule");
});

test("buttons: normal, primary and Start shadows and radii are the design's; the dark primary is white", () => {
	const btn = decls("#android .b-btn");
	assert.equal(btn.background, "linear-gradient(#fff,#f4f4f5)");
	assert.equal(btn.border, "1px solid #e4e4e7");
	assert.equal(btn["border-radius"], "9px");
	assert.equal(btn["box-shadow"], "inset 0 1px 0 #fff, 0 1px 2px rgba(23,33,58,.08)");
	assert.equal(decls("#android .b-btn.small")["border-radius"], "7px");
	assert.equal(decls("#android .b-btn.large")["border-radius"], "12px");
	const dark = decls(`${DARK_SCOPE} .b-btn`);
	assert.equal(dark.background, "linear-gradient(#1c1c1c,#141414)");
	assert.equal(dark["border-color"], "#2e2e2e");

	const primary = "inset 0 1px 0 rgba(255,255,255,.18), inset 0 -2px 0 rgba(0,0,0,.35), 0 2px 5px rgba(23,33,58,.22)";
	const pri = decls("#android .b-btn.primary");
	assert.deepEqual([pri.background, pri.color, pri["box-shadow"]], ["#18181b", "#fff", primary]);
	const darkPri = decls(`${DARK_SCOPE} .b-btn.primary`);
	assert.deepEqual([darkPri.background, darkPri.color], ["linear-gradient(#fafafa,#e5e5e5)", "#0a0a0a"]);

	const start = decls("#android .b-start");
	assert.equal(start.height, "46px");
	assert.equal(start["border-radius"], "12px");
	assert.equal(start["box-shadow"], "inset 0 2px 1px rgba(255,255,255,.2), inset 0 -3px 1px rgba(0,0,0,.4), 0 0 0 4px rgba(35,35,35,.05), 0 5px 10px rgba(23,33,58,.2)");
	assert.deepEqual([start.background, start.color], ["#18181b", "#fff"], "Start is the large primary");
	// The Enter key cap at its right end.
	assert.equal(start["justify-content"], "space-between");
	assert.match(decls("#android .b-kbd").font ?? "", /var\(--font-mono\)/);
	assert.equal(decls("#android .b-start .b-kbd").color, "inherit");
	const darkStart = decls(`${DARK_SCOPE} .b-start`);
	assert.deepEqual([darkStart.background, darkStart.color], ["linear-gradient(#fafafa,#e5e5e5)", "#0a0a0a"]);

	// Segmented: the chosen part raised (paper, a small shadow) in a #f4f4f5 track.
	assert.equal(decls("#android .b-seg").background, "var(--sub-2)");
	assert.equal(LIGHT["--sub-2"], "#f4f4f5");
	const chosen = decls('#android .b-seg > [aria-checked="true"]');
	assert.deepEqual([chosen.background, chosen["box-shadow"]], ["var(--paper)", "0 1px 2px rgba(0,0,0,.15)"]);
	assert.equal(decls("#android .b-seg > [aria-checked]").background, "none");
	assert.equal(decls(`${DARK_SCOPE} .b-seg > [aria-checked="true"]`).background, "#262626", "raised over dark's #171717 track");
});

// The one rule each signal token may paint in; a later part that shows a signal adds its rule here.
const SIGNALS: Record<string, string[]> = {
	"--ok": ["#android .b-led.ok", "#android .b-fill > i", '#android .b-panel .ph-chip[data-run="this"]'],
	"--ok-text": ['#android .b-steps li[data-by="person"]', '#android .b-xfer[data-state="done"] .b-xfer-line', '#android .b-panel .ph-chip[data-run="this"]'],
	"--ai": [
		"#android .b-led.ai", "#android .b-rail-dot", "#android .b-steps li[data-new]", ".net-node[data-ai] > i", ".ai-opened", ".ai-tap",
		'#android[data-layout="wide"] #left[data-ring]:not(:fullscreen) .android-frame',
		':is(#android[data-layout="stack"] #left[data-ring], #android #left[data-ring]:fullscreen) .android-screen::after',
	],
	"--ai-fill": ["#android .b-status-ai"],
	"--err": ["#android .b-led.err", '#android .b-xfer[data-state="failed"] .b-xfer-line', '#android .b-xfer[data-state="failed"] .b-fill > i', '#android .b-notice[data-tone="error"] > .b-notice-icon'],
	"--warn": ["#android .b-led.warn", '#android .b-rail-dot[data-tone="warn"]', "#android #android-settings .b-warn-line", '#android .b-notice[data-tone="warn"] > .b-notice-icon'],
	"--warn-text": ["#android #android-settings .b-warn-line", '#android .b-xfer[data-state="done"][data-cut] .b-xfer-line'],
	"--err-fill": ["#android .b-rail-count", "#android .b-tab-n"],
};

/** The sheets in the order the page loads them (android-main.tsx), comments out; a rule's place is [sheet, index]. */
const SHEETS: Array<[string, string]> = [["android.css", strip(text("src/android.css"))], ["bench.css", bench]];
type Placed = Rule & { sheet: number; at: number; coarse: boolean };
/** Every rule of both sheets with its place, and whether it sits in a (pointer: coarse) block. */
const placed: Placed[] = SHEETS.flatMap(([, css], sheet) => {
	const coarse = new Set<number>();
	for (const m of css.matchAll(/@media \(pointer: coarse\) \{/g)) {
		let depth = 0, i = m.index! + m[0].length - 1;
		for (; i < css.length; i++) if (css[i] === "{") depth++; else if (css[i] === "}" && --depth === 0) break;
		for (let k = m.index!; k <= i; k++) coarse.add(k);
	}
	return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m, at) => ({ ...rules(m[0])[0]!, sheet, at, coarse: coarse.has(m.index! + m[0].length - 1) }));
});
/** The rule's alternatives that select `el` (no pseudo-element, or `pseudo`), and the most specific of them; null for none. */
function reach(r: Rule, el: FakeEl, pseudo: string | null = null): [number, number, number] | null {
	const alts = r.sel.split(/,(?![^()]*\))/).map((x) => x.trim()).filter((x) => pseudoOf(x) === pseudo && matches(el, x));
	return alts.length ? alts.map(specificity).sort(compareSpecificity).at(-1)! : null;
}
/** a wins over b: more specific, or as specific and later in the page. */
const wins = (a: { w: number[]; r: Placed }, b: { w: number[]; r: Placed }) =>
	compareSpecificity(a.w, b.w) > 0 || (compareSpecificity(a.w, b.w) === 0 && (a.r.sheet - b.r.sheet || a.r.at - b.r.at) > 0);
/** The rule that wins `prop` for `el` (its `pseudo`: before, after) among both sheets' rules, the coarse blocks' included; null for none. */
function winner(el: FakeEl, prop: string, pseudo: string | null = null): Placed | null {
	const set = placed.flatMap((r) => {
		// A keyframe's step is no selector.
		if (!(prop in r.decls) || /^(from|to|\d)/.test(r.sel)) return [];
		const w = reach(r, el, pseudo);
		return w ? [{ w, r }] : [];
	});
	return set.reduce<(typeof set)[number] | null>((best, x) => (!best || wins(x, best) ? x : best), null)?.r ?? null;
}
/** winner(), past the rules fake-element cannot read (:has, :hover, :fullscreen): each must not name `el` in its last part. */
const winnerOf = (el: FakeEl, prop: string) => {
	const set = placed.flatMap((r) => {
		if (!(prop in r.decls) || /^(from|to|\d)/.test(r.sel)) return [];
		try {
			const w = reach(r, el);
			return w ? [{ w, r }] : [];
		} catch {
			const last = r.sel.split(/,(?![^()]*\))/).map((x) => x.trim().split(/\s+|>/).filter(Boolean).at(-1) ?? "");
			const names = last.some((x) => (el.id && x.includes(`#${el.id}`)) || el.classes.some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(x)));
			assert.ok(!names, `${r.sel} may set ${prop} on ${el.id || el.classes.join(".")}`);
			return [];
		}
	});
	return set.reduce<(typeof set)[number] | null>((best, x) => (!best || wins(x, best) ? x : best), null)?.r ?? null;
};
/**
 * Under a coarse pointer, `el`'s `prop` (its `pseudo`'s) is the touch size: the rule that wins `prop` for it (of both
 * sheets' rules that set it, the coarse blocks' included) is a coarse one whose value is built on var(--hit).
 */
function touchSized(el: FakeEl, prop: string, pseudo: string | null = null): string {
	const top = winner(el, prop, pseudo);
	assert.ok(top, `no rule sets ${prop}`);
	assert.ok(top.coarse && top.decls[prop]!.includes("var(--hit)"), `${prop}: ${top.sel} { ${prop}: ${top.decls[prop]} } wins`);
	return top.sel;
}
/** Wide (a tablet can be), in the side panel `panel`, under `parts`. */
const inPanel = (panel: string, ...parts: string[]) => fakeAt("html", "div#android[data-layout=wide]", "aside#android-side.b-side", `section#${panel}.b-panel`, "div.b-panel-body", ...parts);

test("touch: the AI link's Copy and fold titles keep their target size", () => {
	touchSized(inPanel("ai-panel", "div.ai-pane", "div.ai-link", "button#ai-copy.b-btn.small"), "height");
	touchSized(inPanel("ai-panel", "div.ai-pane", "details.ai-fold.ai-fold-top", "summary"), "min-height");
});

test("touch: the strip's pill keeps its size, its buttons' press areas reach var(--hit); the cards' buttons are var(--hit) high", () => {
	// On the stage (#left in the stage).
	const strip = (...parts: string[]) => fakeAt("html", "div#android[data-layout=wide]", "div#android-stage.b-stage", "main#left", "div.ai-top", ...parts);
	const acts = ["button.ai-act.ai-stop", "button.ai-act.ai-go", "button.ai-act.ai-x", "button.ai-act"];
	const at = strip;
	for (const act of acts) {
		const btn = at("section.ai-bar.ai-pill", "span.ai-acts", act);
		const area = placed.filter((r) => r.coarse && reach(r, btn, "before"));
		assert.equal(area.length, 1, act);
		assert.deepEqual([area[0]!.decls.content, area[0]!.decls.position], ['""', "absolute"], act);
		assert.match(area[0]!.decls.inset ?? "", /^calc\(\(100% - var\(--hit\)\) \/ 2\)/, act);
		assert.ok(placed.some((r) => r.coarse && reach(r, btn) && r.decls.position === "relative"), `${act}: the area is the button's`);
	}
	assert.ok(!placed.some((r) => r.coarse && ["height", "min-height"].some((p) => p in r.decls) && reach(r, at("section.ai-bar.ai-pill"))), "the pill keeps its height");
	touchSized(at("section.ai-bar.ai-card", "div.ai-btns", "button.b-btn.primary.ai-choice"), "height");
	touchSized(at("section.ai-bar.ai-card", "div.ai-btns", "button.b-btn.ai-choice"), "height");
	touchSized(at("section.ai-bar.ai-card", "div.ai-btns.ai-btns3", "button.b-btn.ai-stop"), "height");
	// The pill's words open the AI panel: their press area too.
	const say = strip("section.ai-bar.ai-pill", "button.ai-say");
	assert.equal(placed.filter((r) => r.coarse && reach(r, say, "before")).length, 1, "the words' press area");
});

test("touch: the Internet panel's buttons, its field, its back link and its folds keep their target size", () => {
	const net = (...parts: string[]) => inPanel("net-panel", "div.net-pane", ...parts);
	touchSized(net("div.cc-relay", "div#relay.cc-choices", "div.cc-choice", "div#relay-server-more.cc-choice-more", "button#relay-use.b-btn.small"), "height");
	touchSized(net("div.cc-relay", "div#relay.cc-choices", "div.cc-choice", "div#relay-server-more.cc-choice-more", "input#relay-url.field.h-7.px-2"), "height");
	touchSized(net("div.cc-relay", "div#relay-guide.net-guide.relay-guide", "div.relay-os", "button#relay-os-unix"), "height");
	touchSized(net("button#net-back.net-back"), "min-height");
	touchSized(net("div.relay-guide.net-more", "div.relay-more", "details", "summary"), "min-height");
});

test("signals: one colour per meaning", () => {
	const sheets: Array<[string, Rule[]]> = [["bench.css", all], ["android.css", rules(strip(text("src/android.css")))]];
	for (const [token, allowed] of Object.entries(SIGNALS)) {
		for (const [file, list] of sheets)
			for (const r of list.filter((r) => Object.values(r.decls).some((v) => v.includes(`var(${token})`))))
				assert.ok(allowed.includes(r.sel), `${file}: ${r.sel} paints with ${token}`);
		for (const sel of allowed)
			assert.ok(sheets.some(([, list]) => list.some((r) => r.sel === sel && Object.values(r.decls).some((v) => v.includes(`var(${token})`)))), `${sel} shows ${token}`);
	}
	// The signals' colours are written only in the token rules: no rule paints with them by value.
	const signal = ["--ok", "--ok-text", "--ai", "--err", "--warn", "--warn-text", "--ai-fill", "--err-fill"].flatMap((k) => [LIGHT[k], DARK[k]]) as string[];
	for (const r of all.filter((r) => r.sel !== LIGHT_SCOPE && r.sel !== DARK_SCOPE))
		for (const v of Object.values(r.decls)) assert.ok(!signal.some((hex) => v.toLowerCase().includes(hex)), `${r.sel}: ${v}`);
	// The LED: 7 px with a 3 px soft ring of its own colour; without a meaning it is off (faint).
	const led = decls("#android .b-led");
	assert.deepEqual([led.width, led.height, led["border-radius"], led.background], ["7px", "7px", "50%", "currentColor"]);
	assert.equal(led["box-shadow"], "0 0 0 3px color-mix(in srgb, currentColor 18%, transparent)");
	assert.equal(led.color, "var(--faint)");
	// The files portal keeps its own colours in android.css.
	assert.ok(!/files-(portal|ring|move|hud)/.test(bench), "no portal rule in bench.css");
	// No second blue: Share's Beta pill is in the greys, the save and share cards' links are the ink with their underline
	// (the notices' links), the drawer toast's icon is the ink.
	const one = (sel: string) => sheets[1]![1].find((r) => r.sel === sel)?.decls ?? {};
	for (const sel of [".cc-beta", ".android-note a", ".ph-toast svg"]) assert.ok(!Object.values(one(sel)).join(";").includes("--color-accent"), `${sel}: no accent`);
	assert.deepEqual([one(".cc-beta").border, one(".cc-beta").background, one(".cc-beta").color], ["1px solid var(--line)", "var(--sub-2)", "var(--muted)"]);
	assert.deepEqual(one(".android-note a"), { color: "var(--ink)", "text-decoration": "underline", "text-underline-offset": "2px" });
	assert.deepEqual(decls("#android .b-notice-body a:not(.btn)"), one(".android-note a"));
	assert.equal(one(".ph-toast svg").color, "var(--ink)");
});

test("wordmark: droid is #14b394 light and #2ee6c0 dark; the four drop-shadows are on light only; E is 1px up to 28 px and .045em above", () => {
	const droid = decls("#android .wm-droid");
	assert.equal(droid.color, "#14b394");
	assert.equal(droid.filter, "drop-shadow(var(--wm-e) 0 0 #0b3f3b) drop-shadow(calc(-1 * var(--wm-e)) 0 0 #0b3f3b) drop-shadow(0 var(--wm-e) 0 #0b3f3b) drop-shadow(0 calc(-1 * var(--wm-e)) 0 #0b3f3b)");
	const dark = decls(`${DARK_SCOPE} .wm-droid`);
	assert.deepEqual([dark.color, dark.filter], ["#2ee6c0", "none"]);
	assert.deepEqual(all.filter((r) => Object.values(r.decls).some((v) => v.includes("drop-shadow"))).map((r) => r.sel), ["#android .wm-droid"]);
	// E per size: 1 px at 20 and 28 (the default), .045em at 84.
	const wm = decls("#android .wm");
	assert.deepEqual([wm["--wm-e"], wm["font-size"]], ["1px", "28px"]);
	assert.deepEqual(decls('#android .wm[data-size="20"]'), { "font-size": "20px" });
	const large = decls('#android .wm[data-size="84"]');
	assert.deepEqual([large["--wm-e"], large["font-size"]], [".045em", "84px"]);
	// "wasm" in ink, in Jersey 10 (the page's kw-wordmark face, android.css).
	assert.equal(wm.color, "var(--ink)");
	assert.match(wm["font-family"] ?? "", /^"kw-wordmark",/);
	const mascot = decls("#android .wm > img");
	assert.deepEqual([mascot.width, mascot.height], ["1em", "1em"], "the mascot at the word's size");

	// Wordmark.tsx: the mascot at the word's size, then "wasm" and "droid".
	const src = text("src/components/android/Wordmark.tsx");
	assert.match(src, /export function Wordmark\(\{ size \}: \{ size: 20 \| 28 \| 84 \}\)/);
	assert.match(src, /<span className="wm" data-size=\{size\}>\s*<img src=\{MASCOT_URL\} width=\{size\} height=\{size\} alt="" \/>\s*<span className="wm-wasm">wasm<\/span><span className="wm-droid">droid<\/span>\s*<\/span>/);
});

test("wordmark: one word, no gap between wasm and droid; the space is the mascot's, 7 px up to 28 px and 18 px at 84", () => {
	assert.equal(decls("#android .wm").gap, "0");
	assert.equal(decls('#android .wm[data-size="84"]').gap, undefined, "the large one keeps no gap of its own");
	assert.equal(decls("#android .wm > img")["margin-inline-end"], "7px");
	assert.equal(decls('#android .wm[data-size="84"] > img')["margin-inline-end"], "18px");
	// Nothing else spaces the two words: neither span has a margin, and only droid's edge pads it.
	for (const sel of ["#android .wm-wasm", "#android .wm-droid"]) {
		const r = all.filter((x) => x.sel === sel);
		assert.ok(r.every((x) => !Object.keys(x.decls).some((k) => k.startsWith("margin"))), sel);
	}
	assert.equal(decls("#android .wm-droid").padding, "0 .06em", "the outline's room only");
});

test("type: Geist Mono 11 px for numbers and ids; labels upper case at .05em", () => {
	assert.equal(decls("#android .b-mono").font, "400 11px/1.4 var(--font-mono)");
	const label = decls("#android .b-label");
	assert.match(label.font ?? "", /11px\/[\d.]+ var\(--font-mono\)$/);
	assert.deepEqual([label["text-transform"], label["letter-spacing"]], ["uppercase", ".05em"]);
});

test("fonts: no url() and no @import to another origin in bench.css, android.css or android.html", () => {
	assert.ok(!/url\(|@import/.test(bench), "bench.css loads nothing");
	const elsewhere = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;
	for (const [name, src] of [["android.css", strip(text("src/android.css"))], ["android.html", text("android.html")]] as const) {
		const urls = [...src.matchAll(/url\(\s*["']?([^"')\s]*)/g)].map((m) => m[1] as string);
		for (const u of urls) assert.ok(u.startsWith("data:") || !elsewhere.test(u), `${name}: url(${u})`);
		for (const m of src.matchAll(/@import\s+(?:url\(\s*)?["']?([^"');\s]*)/g)) assert.ok(!elsewhere.test(m[1] as string), `${name}: @import ${m[1]}`);
	}
	assert.ok(strip(text("src/android.css")).includes('url("./assets/fonts/jersey10-latin.woff2")'), "the wordmark's face is the page's own file");
});

test("icons: stroke defaults to 2 and a passed stroke (the rail's 1.8) reaches the SVG", async () => {
	const { code } = await transformWithOxc(text("src/components/icons.tsx"), "icons.tsx", { lang: "tsx", jsx: { runtime: "automatic" } });
	const runtime = JSON.stringify(import.meta.resolve("react/jsx-runtime"));
	const icons = await import(`data:text/javascript,${encodeURIComponent(code.replace('"react/jsx-runtime"', runtime))}`);
	const width = (type: unknown, props: Record<string, unknown> = {}): string | undefined =>
		renderToStaticMarkup(createElement(type as "svg", props)).match(/<svg [^>]*stroke-width="([^"]+)"/)?.[1];
	assert.equal(width(icons.BugIcon), "2");
	assert.equal(width(icons.BugIcon, { stroke: 1.8 }), "1.8");
	// An icon with its own default size, and one with its own props, pass it on too.
	assert.equal(width(icons.LayersIcon, { stroke: 1.8 }), "1.8");
	assert.equal(width(icons.NetIcon, { stroke: 1.8, off: true }), "1.8");
	assert.equal(width(icons.SettingsIcon, { stroke: 1.8 }), "1.8");
});

test("icons: the rail passes 1.8", () => {
	const rail = text("src/components/android/Rail.tsx");
	const icons = [...rail.matchAll(/<(\w+Icon) ([^/]*)\/>/g)];
	assert.deepEqual(icons.map((m) => m[1]), ["PhonesIcon", "FolderIcon", "BugIcon", "BotIcon", "GlobeIcon", "SettingsIcon"]);
	for (const m of icons) assert.match(m[2]!, /\bstroke=\{1\.8\}/, m[1]);
});

test("phones: New phone's Screen and CPUs rows keep the label clear of their switch in the 280 px panel; the versions are a list, their numbers in Jersey 10", () => {
	// A row is the label, then the switch at the end; one that does not fit wraps under it, never over the label.
	const opt = decls("#android .b-opt");
	assert.deepEqual([opt.display, opt["flex-wrap"], opt["justify-content"]], ["flex", "wrap", "space-between"]);
	assert.match(opt.gap ?? "", /\d+px \d+px/);
	assert.equal(decls("#android .b-opt-k").flex, "none");
	// The switches are the bench's segmented control (no v12 seg rule widens their items here).
	assert.equal(decls("#android .b-seg").background, "var(--sub-2)");
	const panel = text("src/components/android/PhonesPanel.tsx");
	for (const [label, sw] of [["SCREEN_LABEL", "<ResSwitch />"], ["CPUS_LABEL", "<CpuSeg />"]])
		assert.ok(panel.includes(`<div className="b-opt"><span className="b-opt-k">{${label}}</span>${sw}`), label);
	// The version list: a raised item per phone, the chosen one edged in ink; its number in the wordmark's face.
	const item = decls("#android .b-vitem");
	assert.equal(item.border, "1px solid var(--line)");
	assert.deepEqual(decls('#android .b-vitem[aria-checked="true"]'), { "border-color": "var(--ink)", "box-shadow": "0 0 0 1px var(--ink)" });
	assert.match(decls("#android .b-vitem-n").font ?? "", /"kw-wordmark"/);
});

test("this phone: Save has the card's full width (its progress label too), Download and Share half each; the words are Save, Download, Share", () => {
	assert.equal(decls("#android .b-row3")["grid-template-columns"], "repeat(2, minmax(0, 1fr))");
	assert.equal(decls("#android .b-row3 > :first-child")["grid-column"], "1 / -1");
	const phone = text("src/components/android/ThisPhone.tsx");
	const save = /<button id="row-save" [^>]*>/.exec(phone)?.[0] ?? "";
	assert.ok(save.includes("aria-label={SAVE_PHONE_LABEL}"), "Save my phone stays its name");
	assert.match(phone, /\{save \? <BusyWords label=\{save\} \/> : SAVE_LABEL\}<\/button>/);
	assert.ok(phone.indexOf('id="row-save"') < phone.indexOf('id="row-download"') && phone.indexOf('id="row-download"') < phone.indexOf('id="row-share"'));
});

test("phones: the saved phones' list keeps its height in the scrolling panel, so the panel's foot never lies over its rows", () => {
	// The panel's body scrolls (a flex column), and nothing lets the list (.ph) shrink to nothing in it.
	assert.equal(decls("#android .b-panel-body")["overflow-y"], "auto");
	const android = text("src/android.css");
	assert.ok(!/\n\.ph \{[^}]*min-height/.test(android), "no min-height: 0 on the list");
});

test("touch: Settings' search, rows and segmented controls keep their target size", () => {
	const media = /@media \(pointer: coarse\) \{\n\t#android #android-settings ([\s\S]*?)\n\}/.exec(bench)?.[0] ?? "";
	const coarse = rules(media.slice(media.indexOf("{") + 1));
	assert.equal(coarse.find((r) => r.sel === "#android #android-settings :is(.b-search, .b-set-row, .android-textbtn)")?.decls["min-height"], "var(--hit)");
	// Delete download's icon button: var(--hit) high (the side panel's small buttons') and as wide.
	const trash = inPanel("android-settings", "div.cc-settings", "div.cc-card", "div.cc-card-row", "button#settings-delete-download.b-btn.small.b-set-trash");
	for (const prop of ["height", "width"]) touchSized(trash, prop);
	// The search's text is the sans, as the rows' (the page's fields are mono).
	assert.equal(winner(inPanel("android-settings", "span.b-search-box", "input.field.b-search[type=search]"), "font")?.decls.font, "400 12px/1 var(--font-sans)");
	assert.equal(coarse.find((r) => r.sel === "#android #android-settings .b-seg > *")?.decls.height, "calc(var(--hit) - 4px)");
});

test("touch: the notices' buttons, links and Close, and the bell's width", () => {
	const note = (id: string, ...parts: string[]) => fakeAt("html", "div#android[data-layout=wide]", "div#android-stage.b-stage", "div.b-notices", `section#${id}.b-notice`, ...parts);
	for (const prop of ["height", "width"]) touchSized(note("fresh", "button.b-notice-close"), prop);
	touchSized(note("relay-down", "div.b-notice-body", "button#relay-ours.b-btn.small"), "height");
	touchSized(note("android-error", "div.b-notice-body", "span.android-report", "a.btn.btn-sm"), "height");
	touchSized(note("saved", "div.b-notice-body", "ul.android-note-files", "li", "a"), "min-height");
	touchSized(note("last-stopped", "div.b-notice-body", "span.android-report", "a"), "min-height");
	// #fresh's link in its sentence: its press area var(--hit) high (the line keeps its height).
	touchSized(note("fresh", "div.b-notice-body", "p", "a"), "inset", "before");
	assert.equal(winner(note("fresh", "div.b-notice-body", "p", "a"), "position")?.decls.position, "relative");
	touchSized(fakeAt("html", "div#android[data-layout=wide]", "footer.b-status", "span.b-status-end", "button#status-bell.b-status-item"), "min-width");
});

/** The status bar's controls (StatusBar.tsx): the phone's box, the relay, the save's age, the bell and the command list's key. */
const statusBar = (...parts: string[]) => fakeAt("html", "div#android[data-layout=wide]", "footer.b-status", ...parts);
const STATUS_CONTROLS = [
	statusBar("button#status-box.b-status-box"), statusBar("button#status-relay.b-status-item"), statusBar("span.b-status-end", "button#status-save.b-status-item"),
	statusBar("span.b-status-end", "button#status-bell.b-status-item"), statusBar("span.b-status-end", "button#status-keys.b-status-item"),
];

test("touch: the status bar is var(--hit) high on a coarse pointer and its controls fill it; no press area reaches past it", () => {
	// The bar's height is --status-h, which android-layout.ts counts (Page.tsx reads it): a touch target's height.
	const page = fakeAt("html", "div#android[data-layout=wide]");
	const h = winner(page, "--status-h");
	assert.ok(h?.coarse && h.decls["--status-h"] === "var(--hit)", `${h?.sel} { --status-h: ${h?.decls["--status-h"]} } wins`);
	assert.equal(decls("#android .b-status").height, "var(--status-h)");
	for (const el of STATUS_CONTROLS) {
		assert.equal(winner(el, "height")?.decls.height, "100%", `${el.id}: the bar's height`);
	}
	// No area of its own past the bar: over the bottom tabs, the rail's Settings or a pane's foot.
	assert.deepEqual(placed.filter((r) => /::before/.test(r.sel) && /\.b-status|#status-/.test(r.sel)).map((r) => r.sel), [], "no ::before on the status bar's controls");
	assert.equal(winner(statusBar(), "overflow")?.decls.overflow, "hidden", "the bar clips what is in it");
	// The bell is as wide as high.
	touchSized(STATUS_CONTROLS[3]!, "min-width");
});

test("touch: the Transfers tab's Cancel keeps its target size", () => {
	touchSized(fakeAt("html", "div#android[data-layout=wide]", "section#android-bottom.b-bottom", "div#pane-transfers.b-pane", "ol.b-xfers", "li.b-xfer", "button.b-btn.small.b-xfer-cancel"), "height");
});

test("touch: every side panel's head, Close, small buttons and fields, and Files', Phones', Debug's and Settings' own controls", () => {
	const head = (panel: string, ...parts: string[]) => fakeAt("html", "div#android[data-layout=wide]", "aside#android-side.b-side", `section#${panel}.b-panel`, "div.b-panel-head", ...parts);
	touchSized(head("files-panel"), "height");
	touchSized(head("files-panel", "button.b-btn.small.b-panel-close"), "height");
	// Files: Add files and Refresh (icons, as wide as high), a tree row and its fold, Get and Get as .zip, "choose files".
	for (const prop of ["height", "width"]) touchSized(head("files-panel", "span.b-tools", "button#files-add.b-tool"), prop);
	const row = (...parts: string[]) => inPanel("files-panel", "ul.b-tree", "li", "div.b-tree-row", ...parts);
	touchSized(row(), "min-height");
	assert.equal(placed.find((r) => r.coarse && r.sel === "#android .b-tree-row > .b-tree-fold")?.decls["align-self"], "stretch", "a folder's fold is its row's height");
	touchSized(row("button.b-btn.small.b-tree-get"), "height");
	// Beside a folder, Get as .zip is its icon, a touch target square, its words for screen readers only.
	const folder = inPanel("files-panel", "ul.b-tree", "li", "div.b-tree-row[data-kind=folder]", "button.b-btn.small.b-tree-get");
	touchSized(folder, "width");
	assert.equal(winner(fakeAt("html", "div#android", "aside#android-side.b-side", "section#files-panel.b-panel", "div.b-panel-body", "ul.b-tree", "li", "div.b-tree-row[data-kind=folder]", "button.b-btn.small.b-tree-get", "span.b-tree-get-t"), "clip-path")?.decls["clip-path"], "inset(50%)");
	assert.equal(winner(inPanel("files-panel", "ul.b-tree", "li", "div.b-tree-row[data-kind=file]", "button.b-btn.small.b-tree-get", "span.b-tree-get-t"), "clip-path"), null, "a file's Get keeps its word");
	// A running one says so in view: "Getting…" beside its icon, at its words' width.
	const zipping = inPanel("files-panel", "ul.b-tree", "li", "div.b-tree-row[data-kind=folder]", 'button.b-btn.small.b-tree-get[aria-busy="true"]');
	assert.equal(winner(fakeEl("span.b-tree-get-t", zipping), "clip-path"), null, "a running zip's words show");
	assert.ok(!winner(zipping, "width")?.decls.width?.includes("var(--hit)"), "a running zip is its words' width");
	touchSized(zipping, "height");
	touchSized(inPanel("files-panel", "div#files-drop.b-files-drop", "span", "button.b-files-choose"), "min-height");
	// Phones before Start: Recent's Continue and Delete (an icon), the version list, New phone's switches, the drawer's fold.
	const rec = (...parts: string[]) => inPanel("phones-panel", "section#welcome.b-sec", "div.b-rec", ...parts);
	touchSized(rec("button#continue-saved.b-btn.small"), "height");
	for (const prop of ["min-height", "min-width"]) touchSized(rec("button#delete-saved.b-rec-del"), prop);
	touchSized(inPanel("phones-panel", "section.b-sec", "div.b-vlist", "button#android-17.b-vitem"), "min-height");
	for (const prop of ["height", "min-width"]) touchSized(inPanel("phones-panel", "section.b-sec", "div.b-opts", "div.b-opt", "div.b-seg", "button[aria-checked=true]"), prop);
	touchSized(inPanel("phones-panel", "section#phones-drawer.ph.b-drawer", "button.b-fold"), "min-height");
	// This phone: the pen (an icon), the name edit's field and buttons, Save, Download and Share (its rows: their own test).
	const card = (...parts: string[]) => inPanel("phones-panel", "section.b-card.b-this", ...parts);
	for (const prop of ["min-height", "min-width"]) touchSized(card("div.b-name", "p#phone-name.b-phone-name", "button.b-pen"), prop);
	touchSized(card("div.b-name", "div.b-name-edit", "input.field.ph-input.b-name-input"), "height");
	touchSized(card("div.b-name", "div.b-name-edit", "div.b-name-bar", "button.b-btn.small.primary"), "height");
	touchSized(card("div.b-row3", "button#row-save.b-btn.primary"), "height");
	touchSized(card("div.b-row3", "button#row-share.b-btn"), "height");
	touchSized(inPanel("phones-panel", "div.b-panel-foot", "a#new-tab-phone.b-btn.small"), "height");
	// Debug: the app picker, Device's segmented parts (as wide as high), the foot's buttons.
	touchSized(inPanel("debug-panel", "div.dbg-body", "section.b-sec.dbg-part", "select.field.h-7.px-2.dbg-pick"), "height");
	const seg = inPanel("debug-panel", "div.dbg-body", "section.b-sec.dbg-part", "div.dbg-pane[data-pane=device]", "div.cc-card-row", "div.android-res", "div.android-seg", "button.android-seg-item");
	for (const prop of ["height", "min-width"]) touchSized(seg, prop);
	touchSized(inPanel("debug-panel", "div.b-panel-foot.dbg-foot", "button.b-btn.small.dbg-statusfile"), "height");
	// Settings' segmented parts: as wide as high.
	for (const part of ["label", "button[aria-checked=true]"]) for (const prop of ["height", "min-width"]) touchSized(inPanel("android-settings", "div.cc-settings", "div.cc-card", "div.cc-card-row", "div.b-seg", part), prop);
});

test("touch: a wide page's bottom tabs and top bar links, a segmented control's rim, Use and the terminal's Close", () => {
	// The tabs' row is --tabs-h, which android-layout.ts counts (Page.tsx reads it): a touch target's height.
	const t = winner(fakeAt("html", "div#android[data-layout=wide]"), "--tabs-h");
	assert.ok(t?.coarse && t.decls["--tabs-h"] === "var(--hit)", `${t?.sel} { --tabs-h: ${t?.decls["--tabs-h"]} } wins`);
	assert.equal(decls("#android .b-tabs").height, "calc(var(--tabs-h) - 1px)");
	// The bars' top line is drawn inside them, so the tabs and the status bar's controls get the whole touch height.
	const bottom = fakeAt("html", "div#android[data-layout=wide]", "section#android-bottom.b-bottom");
	const inside = placed.filter((r) => r.coarse && r.decls["border-top"] === "0" && r.decls["box-shadow"] === "inset 0 1px 0 var(--line)");
	for (const bar of [statusBar(), bottom]) assert.ok(inside.some((r) => reach(r, bar)), `${bar.tagName}: its line inside it`);
	const tabs = fakeAt("html", "div#android[data-layout=wide]", "section#android-bottom.b-bottom", "div.b-tabs");
	assert.ok(winner(tabs, "height")?.coarse && winner(tabs, "height")!.decls.height === "var(--tabs-h)");
	const pane = fakeAt("html", "div#android[data-layout=wide]", "section#android-bottom.b-bottom", "div#pane-logcat.b-pane");
	assert.ok(winner(pane, "top")?.coarse && winner(pane, "top")!.decls.top === "var(--tabs-h)");
	// The legal line has 3 px more room (chooseBench counts --legal-h), so each link's area of the touch height fits under
	// a sentence of one line or two: it ends 11 px under the link.
	const lh = winner(fakeAt("html", "div#android[data-layout=wide]"), "--legal-h");
	assert.ok(lh?.coarse && lh.decls["--legal-h"] === "31px", `${lh?.sel} { --legal-h: ${lh?.decls["--legal-h"]} } wins`);
	const legal = fakeAt("html", "div#android[data-layout=wide]", "div#android-stage.b-stage", "footer.android-legal", "nav", "a");
	const legalArea = winner(legal, "inset", "before");
	assert.ok(legalArea?.coarse && legalArea.decls.inset === "auto 0 -11px" && legalArea.decls.height === "var(--hit)", `${legalArea?.sel}`);
	// About, Source and What's new in the wide top bar: each keeps its 26 px (the news sign stands on it), with an area of
	// the touch height centred on it (android.css makes the tile its area's box).
	const link = fakeAt("html", "div#android[data-layout=wide]", "header.b-top", "div.android-brand-box", "span.android-landing-links", "button#android-about.android-link-tile");
	const linkArea = placed.filter((r) => r.coarse && reach(r, link, "before"));
	assert.equal(linkArea.length, 1);
	assert.deepEqual([linkArea[0]!.decls.content, linkArea[0]!.decls.position, linkArea[0]!.decls.inset], ['""', "absolute", "calc((100% - var(--hit)) / 2) 0"]);
	assert.equal(winner(link, "position")?.decls.position, "relative");
	assert.equal(winner(link, "height")?.decls.height, "26px");
	// A segmented control's item takes the track's rim too, so its press area is the track's height, not the item's.
	const items = [
		inPanel("android-settings", "div.cc-settings", "div.cc-card", "div.cc-card-row", "div.b-seg", "button[aria-checked=true]"),
		inPanel("android-settings", "div.cc-settings", "div.cc-card", "div.cc-card-row", "span.b-seg", "label"),
		inPanel("phones-panel", "section.b-sec", "div.b-res", "div.b-seg", "button#res-480"),
		inPanel("debug-panel", "div.dbg-body", "section.b-sec.dbg-part", "div.dbg-pane[data-pane=device]", "div.cc-card-row", "div.android-res", "div.android-seg", "button.android-seg-item"),
	];
	for (const item of items) {
		const area = placed.filter((r) => r.coarse && reach(r, item, "before"));
		assert.equal(area.length, 1, `${item.tagName}: one area`);
		assert.deepEqual([area[0]!.decls.content, area[0]!.decls.position, area[0]!.decls.inset], ['""', "absolute", "calc((100% - var(--hit)) / 2) 0"]);
		assert.ok(placed.some((r) => r.coarse && reach(r, item) && r.decls.position === "relative"), `${item.tagName}: the area is its own`);
	}
	// Your server's Use and the terminal's Close are as wide as high.
	touchSized(inPanel("net-panel", "div.cc-choice", "div#relay-server-more.cc-choice-more", "button#relay-use.b-btn.small"), "min-width");
	touchSized(fakeAt("html", "div#android[data-layout=wide]", "section#android-bottom.b-bottom", "div#pane-terminal.b-pane", "section#term-panel", "div.term-head", "button.cc-link"), "min-width");
});

test("touch: the bottom panel's handle leaves the bottom tabs their whole height and lies under the stage's legal links", () => {
	const wide = ["html", "div#android[data-layout=wide][data-bottom=open]"];
	const handle = fakeAt(...wide, "div.b-split[role=separator][aria-orientation=horizontal]");
	// A touch target high, all of it above the bottom row's top (the panel's top edge), so no tab lies under it.
	assert.equal(winner(handle, "grid-area")?.decls["grid-area"], "bottom");
	for (const [prop, value] of [["top", "calc(var(--hit) * -1)"], ["height", "var(--hit)"]] as const) {
		const w = winner(handle, prop);
		assert.ok(w?.coarse && w.decls[prop] === value, `${prop}: ${w?.sel} { ${prop}: ${w?.decls[prop]} } wins`);
	}
	// Its line stays on the edge, just under the zone, and takes no tap there.
	const line = winner(handle, "top", "before");
	assert.ok(line?.coarse && line.decls.top === "100%", `${line?.sel} { top: ${line?.decls.top} } wins`);
	assert.equal(winner(handle, "pointer-events", "before")?.decls["pointer-events"], "none");
	// The legal links in the zone's reach lie over it: positioned, on a higher layer, so each keeps its whole press area.
	const link = fakeAt(...wide, "div#android-stage.b-stage", "footer.android-legal", "nav", "a");
	const layer = (el: FakeEl) => Number(winner(el, "z-index")?.decls["z-index"]);
	assert.ok(winner(link, "z-index")?.coarse && layer(link) > layer(handle), `the links (${layer(link)}) over the handle (${layer(handle)})`);
	assert.ok(winner(link, "position")?.coarse && winner(link, "position")!.decls.position === "relative");
	assert.ok(winner(link, "height", "before")?.decls.height === "var(--hit)", "the press area the links keep");
	// Both layers are #android's (position: fixed): nothing between the links and it makes a stacking context.
	const makers = ["z-index", "transform", "translate", "scale", "rotate", "filter", "backdrop-filter", "opacity", "isolation", "contain", "container-type", "will-change", "mix-blend-mode", "clip-path", "mask", "perspective"];
	for (const parts of [["div#android-stage.b-stage"], ["div#android-stage.b-stage", "footer.android-legal"], ["div#android-stage.b-stage", "footer.android-legal", "nav"]]) {
		const el = fakeAt(...wide, ...parts);
		for (const prop of makers) assert.equal(winnerOf(el, prop), null, `${parts.at(-1)}: ${prop}`);
	}
	assert.equal(winnerOf(fakeAt(...wide), "position")?.decls.position, "fixed");
});

test("touch: the side panel's handle ends at the bottom row's top while it pushes, so each bottom tab keeps its whole height", () => {
	const handle = (attrs: string) => fakeAt("html", `div#android[data-layout=wide][data-panel=phones]${attrs}`, "aside#android-side.b-side", "div.b-split[role=separator][aria-orientation=vertical]");
	// Pushing, the side column spans the bottom row too (the grid's areas), and the zone reaches half a touch target over
	// the stage's side: it stops at that row's top, the row's height as the grid gives it.
	const wide = all.filter((r) => r.sel === '#android[data-layout="wide"]' && "grid-template-rows" in r.decls);
	assert.equal(wide.length, 1);
	assert.equal(wide[0]!.decls["grid-template-areas"], '"top top top" "rail side stage" "rail side bottom" "status status status"');
	assert.equal(wide[0]!.decls["grid-template-rows"], "var(--top-h) minmax(0, 1fr) var(--tabs-h) var(--status-h)");
	assert.equal(wide[0]!.decls.padding, "var(--st) var(--sr) var(--sb) var(--sl)");
	assert.equal(decls('#android[data-layout="wide"][data-bottom="open"]')["grid-template-rows"], "var(--top-h) minmax(0, 2fr) minmax(0, 1fr) var(--status-h)");
	assert.equal(decls('#android[data-layout="wide"][data-bottom="open"][data-bottom-h]')["grid-template-rows"], "var(--top-h) minmax(0, 1fr) var(--bottom-h) var(--status-h)");
	const rows: Array<[string, string]> = [
		["[data-side=push]", "var(--tabs-h)"],
		["[data-side=push][data-bottom=open]", "calc((100dvh - var(--st) - var(--sb) - var(--top-h) - var(--status-h)) / 3)"],
		["[data-side=push][data-bottom=open][data-bottom-h]", "var(--bottom-h)"],
	];
	for (const [attrs, bottom] of rows) {
		const w = winner(handle(attrs), "bottom");
		assert.ok(w?.coarse && w.decls.bottom === bottom, `${attrs}: ${w?.sel} { bottom: ${w?.decls.bottom} } wins`);
		assert.equal(winner(handle(attrs), "width")?.decls.width, "var(--hit)");
	}
	// Over the stage the side panel ends above the bottom panel already: its handle runs its whole height.
	for (const attrs of ["[data-side=overlay]", "[data-side=overlay][data-bottom=open][data-bottom-h]"]) assert.equal(winner(handle(attrs), "bottom")?.decls.bottom, "0", attrs);
	assert.equal(decls('#android[data-layout="wide"][data-side="overlay"] .b-side').bottom, "calc(var(--status-h) + var(--tabs-h))");
});

test("touch: the power menu's items, and the key pill's keys whose press area reaches past them; the pill keeps its height", () => {
	const pill = (...parts: string[]) => fakeAt("html", "div#android[data-layout=wide]", "div#android-stage.b-stage", "nav.b-nav", ...parts);
	touchSized(pill("div.b-power", "div#power-menu.b-menu", "button#row-off.b-menu-item"), "height");
	// A key keeps its 26 px; an ::before of the press area's height (var(--hit)) is centred on it.
	for (const key of [pill("button#row-back.b-nav-key"), pill("div.b-power", "button#row-power.b-nav-key")]) {
		const area = placed.filter((r) => r.coarse && reach(r, key, "before"));
		assert.equal(area.length, 1);
		assert.deepEqual([area[0]!.decls.content, area[0]!.decls.position, area[0]!.decls.inset], ['""', "absolute", "calc((100% - var(--hit)) / 2) 0"]);
		assert.ok(placed.some((r) => r.coarse && reach(r, key) && r.decls.position === "relative"), "the area is the key's");
	}
	assert.equal(decls("#android .b-nav-key").height, "26px");
	assert.ok(!placed.some((r) => r.coarse && ["height", "min-height"].some((p) => p in r.decls) && reach(r, pill())), "the pill's height is chooseBench's");
});

test("touch: the command list's field and rows and the shortcuts list's rows are var(--hit) high", () => {
	// The lists are dialogs in #android (Page.tsx), in the top layer over either layout.
	const list = (...parts: string[]) => fakeAt("html", "div#android[data-layout=wide]", "dialog#command-list.alert.alert-sheet.alert-top.b-cmds", ...parts);
	touchSized(list("input#command-search.field.b-search[type=search]"), "height");
	touchSized(list("ul.b-cmd-list", "li", "button.b-cmd"), "min-height");
	touchSized(fakeAt("html", "div#android[data-layout=stack]", "dialog#shortcuts.alert.alert-wide.b-keys", "dl.b-keys-list", "div.b-key-row"), "min-height");
	// No colour of their own: the page's ink, lines and greys.
	const own = all.filter((r) => /\.b-(cmd|cmds|keys|key-row)\b/.test(r.sel));
	assert.ok(own.length > 0);
	for (const r of own) for (const [k, v] of Object.entries(r.decls)) if (/color|background|border/.test(k)) assert.ok(!/#[0-9a-f]{3,8}\b|rgb/i.test(v), `${r.sel} { ${k}: ${v} }`);
});

test("layers: the open power menu is over the notices, the drop targets and the toast, all in #android's stacking context", () => {
	const style = strip(text("src/style.css"));
	const token = (name: string) => Number(new RegExp(`\\n\\s*${name}: (-?\\d+);`).exec(style)?.[1]);
	/** A z-index value: a number, var(--z-…) from style.css's tokens, or calc() of one and a number. */
	const z = (v: string): number => {
		const c = /^calc\((.+) ([+-]) (\d+)\)$/.exec(v);
		if (c) return z(c[1]!) + (c[2] === "+" ? 1 : -1) * Number(c[3]);
		const t = /^var\((--z-[\w-]+)\)$/.exec(v);
		return t ? token(t[1]!) : Number(v);
	};
	const android = ["html", "body", "div#root", "div#android[data-layout=wide][data-phase=phone]"];
	const stage = [...android, "div#android-stage.b-stage"];
	const at = (...parts: string[]) => fakeAt(...parts);
	const menu = at(...stage, "nav.b-nav", "div.b-power", "div#power-menu.b-menu[role=menu]");
	const layerOf = (el: FakeEl) => {
		const w = winnerOf(el, "z-index");
		assert.ok(w && !w.coarse, `${el.classes.join(".")}: its z-index`);
		return z(w.decls["z-index"]!);
	};
	// The toast's layer is style.css's (its rule nests), and the android page's sheets leave it.
	const toast = at(...android, "div#toast.toast[data-show]");
	assert.equal(winnerOf(toast, "z-index"), null);
	assert.match(/\n\t\.toast \{([^{}]*)/.exec(style)?.[1] ?? "", /\bz-index: var\(--z-toast\);/);
	const under = { notices: layerOf(at(...stage, "div.b-notices")), drops: layerOf(at(...stage, "div.b-drops")), toast: token("--z-toast") };
	for (const [name, n] of Object.entries(under)) assert.ok(layerOf(menu) > n, `the menu (${layerOf(menu)}) over ${name} (${n})`);
	// Nothing between them and #android (position: fixed, a stacking context) makes a stacking context of its own.
	const makers = ["z-index", "transform", "translate", "scale", "rotate", "filter", "backdrop-filter", "opacity", "isolation", "contain", "container-type", "will-change", "mix-blend-mode", "clip-path", "mask", "perspective"];
	for (const parts of [stage, [...stage, "nav.b-nav"], [...stage, "nav.b-nav", "div.b-power"]]) {
		const el = at(...parts);
		for (const prop of makers) assert.equal(winnerOf(el, prop), null, `${parts.at(-1)}: ${prop}`);
	}
	assert.equal(winnerOf(at(...android), "position")?.decls.position, "fixed");
});

test("tabs: press areas at least 40 × 40 px at 390 px", () => {
	const stack = (...parts: string[]) => fakeAt("html", "div#android[data-layout=stack]", ...parts);
	// The tab bar: five items across the bar (390 px less its 4 px sides), each the bar's 56 px high, on every pointer.
	const bar = all.filter((r) => r.sel === '#android[data-layout="stack"]' && "--bar-h" in r.decls);
	assert.equal(bar.length, 1);
	assert.equal(bar[0]!.decls["--bar-h"], "56px");
	assert.equal(decls('#android[data-layout="stack"] .b-tabbar').padding, "0 4px var(--sb)");
	const item = decls("#android .b-tabbar-item");
	assert.deepEqual([item.flex, item.height, item["min-width"]], ["1", "var(--bar-h)", "0"]);
	assert.ok((390 - 2 * 4) / 5 >= 40 && 56 >= 40);
	for (const id of ["tabbar-phones", "tabbar-more"]) assert.equal(winner(stack("nav#android-tabbar.b-tabbar", `button#${id}.b-tabbar-item`), "height")?.decls.height, "var(--bar-h)", id);
	// The top bar's chip: the save and the notices' count, each a press area var(--hit) high, the count as wide.
	for (const part of ["button#chip-save.b-chip-save", "button#chip-bell.b-chip-n"]) {
		const el = stack("header.b-top", "div.b-top-end", "span.b-chip", part);
		const area = placed.filter((r) => r.coarse && reach(r, el, "before"));
		assert.equal(area.length, 1, part);
		assert.deepEqual([area[0]!.decls.content, area[0]!.decls.position], ['""', "absolute"], part);
		assert.match(area[0]!.decls.inset ?? "", /^calc\(\(100% - var\(--hit\)\) \/ 2\)/, part);
		assert.ok(placed.some((r) => r.coarse && reach(r, el) && r.decls.position === "relative"), `${part}: the area is its own`);
	}
	assert.match(placed.find((r) => r.coarse && reach(r, stack("header.b-top", "div.b-top-end", "span.b-chip", "button#chip-bell.b-chip-n"), "before"))!.decls.inset!,
		/^calc\(\(100% - var\(--hit\)\) \/ 2\) min\(0px, calc\(\(100% - var\(--hit\)\) \/ 2\)\)$/, "the narrow count's area is var(--hit) wide too");
	// The top bar's "?" and Install APK (its icon in the phone layout).
	for (const b of ["button.b-btn.small.cc-apk-q", "button#row-apk.b-btn.primary"]) for (const prop of ["height", "min-width"]) touchSized(stack("header.b-top", "div.b-top-apk", b), prop);
	// A side panel's sheet: its head (the drag's, under the grab), Close and the bottom tabs it opens; More's rows; New
	// phone's versions; Start in it is Start's own 46 px.
	const sheet = (panel: string, ...parts: string[]) => stack("aside#android-side.b-side.b-sheet", `section#${panel}.b-panel`, ...parts);
	touchSized(sheet("debug-panel", "div.b-panel-head"), "height");
	touchSized(sheet("debug-panel", "div.b-panel-head", "button.b-btn.small.b-panel-close"), "height");
	touchSized(sheet("debug-panel", "div.b-panel-head", "span.b-sheet-tabs", "button.b-btn.small.b-sheet-tab"), "height");
	for (const row of ["button.b-more-row", "a.b-more-row"]) touchSized(sheet("android-settings", "div.b-panel-body", "nav.b-more", row), "min-height");
	touchSized(sheet("phones-panel", "div.b-panel-body", "div.b-group", "section.b-sec.b-newphone", "div.b-vlist", "button#android-17.b-vitem"), "min-height");
	assert.equal(decls("#android .b-start").height, "46px");
	// A bottom tab's sheet: its head and Close.
	const pane = (...parts: string[]) => stack("section#android-bottom.b-bottom.b-sheet", "div.b-sheet-top", "div.b-panel-head.b-sheet-head", ...parts);
	touchSized(pane(), "height");
	touchSized(pane("button.b-btn.small.b-panel-close.b-sheet-close"), "height");
	// The grab's strip, over the head, is the drag's too (its height is the head's to count).
	assert.ok(!placed.some((r) => r.coarse && "height" in r.decls && reach(r, stack("aside#android-side.b-side.b-sheet", "div.b-grab"))), "the grab keeps its strip");
});

test("top bar: the chip's words end in an ellipsis inside it; on touch the count's press area meets neither the chip nor \"?\"", () => {
	const words = decls("#android .b-chip-t");
	assert.deepEqual([words["min-width"], words.overflow, words["text-overflow"], words["white-space"]], ["0", "hidden", "ellipsis", "nowrap"]);
	assert.match(text("src/components/android/TopBar.tsx"), /<span className="b-chip-t">\{text\}<\/span><\/button>/);
	const top = (...parts: string[]) => fakeAt("html", "div#android[data-layout=stack]", "header.b-top", "div.b-top-end", ...parts);
	// On a coarse pointer the save lets its press area out of its box (so its own words clip themselves).
	assert.equal(winner(top("span.b-chip", "button#chip-save.b-chip-save"), "overflow")?.decls.overflow, "visible");
	// The count's area reaches (var(--hit) less its 20 px) / 2 = 10 px past each side: the gaps round it are 10 px.
	const g = winner(top("span.b-chip"), "gap");
	assert.ok(g?.coarse && g.decls.gap === "10px", `${g?.sel} { gap: ${g?.decls.gap} } wins`);
	// To "?": the bar's 8 px and the group's 2.
	assert.equal(decls('#android[data-layout="stack"] .b-top').gap, "8px");
	const group = placed.filter((r) => r.coarse && r.sel === '#android[data-layout="stack"] .b-top-apk');
	assert.deepEqual(group.map((r) => r.decls["margin-left"]), ["2px"]);
	assert.equal(decls("#android .b-chip-n")["min-width"], "20px");
});

test("touch: the specificity the touch checks use", () => {
	assert.deepEqual(specificity("#android #net-panel :is(.b-btn, .btn, .relay-os button, .field)"), [2, 1, 1]);
	assert.deepEqual(specificity("#android .b-side :is(.b-btn.small, .btn-sm, .field)"), [1, 3, 0]);
	assert.deepEqual(specificity(".a:where(#b, .c) > span::before"), [0, 1, 2]);
	assert.deepEqual(specificity(":is(.b-rec > .b-rec-del, .b-phone-name > .b-pen)"), [0, 2, 0]);
	assert.ok(compareSpecificity(specificity("#android .b-tree-row .b-btn.b-tree-get"), specificity("#android .b-btn.small")) > 0);
	// An alternative that selects nothing here counts for nothing.
	const get = fakeAt("html", "div#android", "div.b-tree-row", "button.b-btn.small.b-tree-get");
	assert.equal(reach({ sel: "#android .b-rec .b-btn, #android .b-tree-row .b-btn", decls: {} }, get)!.join(), "1,2,0");
	assert.equal(reach({ sel: "#android .b-rec .b-btn", decls: {} }, get), null);
	// :has() is read, and throws only where an element's match comes to it (a fake element has no children).
	assert.equal(reach({ sel: "#android .android-screen:has(> #fb)::before", decls: {} }, get, "before"), null);
	assert.throws(() => matches(fakeAt("div#android", "div.android-screen"), "#android .android-screen:has(> #fb)"), /:has\(> #fb\)/);
	assert.deepEqual(specificity(".a:has(> .b, #c)"), [1, 1, 0]);
});

test("This phone's list: rows 40 px high with an ink focus ring inside the frame, split by hairlines; the text links are gone", () => {
	const list = decls("#android .b-list"), item = decls("#android .b-item");
	assert.deepEqual([list.border, list["border-radius"], list.flex], ["1px solid var(--line)", "10px", "none"]);
	assert.equal(item["min-height"], "40px");
	assert.equal(item["border-top"], "1px solid var(--line)");
	assert.equal(decls("#android .b-rows > .b-item:first-child")["border-top"], "0");
	assert.equal(decls("#android .b-item:hover").background, "var(--sub)");
	const ring = decls("#android .b-item:focus-visible");
	assert.deepEqual([ring.outline, ring["outline-offset"]], ["2px solid var(--ink)", "-2px"]);
	assert.equal(decls('#android .b-item[aria-expanded="true"] > .b-item-chev').transform, "rotate(90deg)");
	for (const row of ["button#row-full.b-item", "button#restart.b-item", "button#advanced.b-item"])
		assert.equal(winner(inPanel("phones-panel", "div.b-list", "div.b-rows", row), "min-height")?.decls["min-height"], "40px", row);
	assert.deepEqual(all.filter((r) => /\.b-links?(?![\w-])/.test(r.sel)).map((r) => r.sel), []);
});

test("Install APK is the top bar's large button: 34 px, bold 14 px words", () => {
	const rule = decls("#android #row-apk");
	assert.deepEqual(["height", "padding", "border-radius", "font-weight", "font-size", "gap"].map((p) => rule[p]), ["34px", "0 16px 0 13px", "9px", "700", "14px", "8px"]);
});
