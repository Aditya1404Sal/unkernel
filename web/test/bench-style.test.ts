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
	"--ink": "#171717", "--muted": "#525252", "--dim": "#737373", "--faint": "#a3a3a3",
	"--sub": "#fafafa", "--sub-2": "#f4f4f5", "--bezel": "#111111",
	"--ok": "#22c55e", "--ok-text": "#16a34a", "--ai": "#2563eb", "--err": "#ef4444", "--warn": "#f59e0b", "--warn-text": "#b45309",
};
const DARK: Record<string, string> = {
	...LIGHT,
	"--paper": "#0a0a0a", "--panel": "#0f0f0f", "--rail": "#0c0c0c",
	"--stage": "#0d0d0d", "--stage-dots": "radial-gradient(circle,#262a30 .8px,transparent 1.1px) 0 0/9px 9px",
	"--line": "#262626", "--line-soft": "#1c1c1c",
	"--ink": "#ededed", "--muted": "#a3a3a3", "--dim": "#737373", "--faint": "#5a5a5a",
	"--sub": "#171717", "--sub-2": "#171717", "--bezel": "#2a2a2a",
	"--ai": "#3b82f6", "--ok-text": "#22c55e", "--warn-text": "#f59e0b",
};

test("tokens: light and dark values are the design's", () => {
	const light = decls(LIGHT_SCOPE), dark = decls(DARK_SCOPE);
	assert.deepEqual(light, LIGHT);
	// The dark rule sits on the same element, so what it does not name stays light's.
	assert.deepEqual({ ...light, ...dark }, DARK);
	assert.ok(Object.keys(dark).every((k) => k in LIGHT), "the dark rule names only light's tokens");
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
	"--ok": ["#android .b-led.ok", "#android .b-fill > i"],
	"--ok-text": ['#android .b-steps li[data-by="person"]', '#android .b-xfer[data-state="done"] .b-xfer-line'],
	"--ai": ["#android .b-led.ai", "#android .b-rail-dot", "#android .b-steps li[data-new]", ".net-node[data-ai] > i"],
	"--err": ["#android .b-led.err", "#android .b-rail-count", "#android .b-tab-n", '#android .b-xfer[data-state="failed"] .b-xfer-line', '#android .b-xfer[data-state="failed"] .b-fill > i'],
	"--warn": ["#android .b-led.warn", '#android .b-rail-dot[data-tone="warn"]', "#android #android-settings .b-warn-line"],
};

test("touch: the AI link's Copy and fold titles keep their target size", () => {
	const media = /@media \(pointer: coarse\) \{([\s\S]*?)\n\}/.exec(bench)?.[1] ?? "";
	const coarse = rules(media);
	/** A selector's ids and classes (with attributes and pseudo-classes), as one number. */
	const weight = (sel: string) => (sel.match(/#[\w-]+/g)?.length ?? 0) * 100 + (sel.match(/\.[\w-]+|\[[^\]]*\]/g)?.length ?? 0) * 10;
	const copy = coarse.find((r) => r.sel.includes(".ai-link .b-btn"));
	assert.equal(copy?.decls.height, "var(--hit)");
	assert.ok(weight(copy.sel) > weight("#android .b-btn.small"), `${copy.sel} out-ranks the small button`);
	assert.equal(coarse.find((r) => r.sel === "#android .ai-fold > summary")?.decls["min-height"], "var(--hit)");
});

test("touch: the Internet panel's buttons, its field, its back link and its folds keep their target size", () => {
	const media = /@media \(pointer: coarse\) \{([\s\S]*?)\n\}/.exec(bench)?.[1] ?? "";
	const coarse = rules(media);
	const weight = (sel: string) => (sel.match(/#[\w-]+/g)?.length ?? 0) * 100 + (sel.match(/\.[\w-]+|\[[^\]]*\]/g)?.length ?? 0) * 10;
	const tall = coarse.find((r) => r.sel === "#android #net-panel :is(.b-btn, .btn, .relay-os button, .field)");
	assert.equal(tall?.decls.height, "var(--hit)");
	assert.ok(weight("#android #net-panel .b-btn") > weight("#android .b-btn.small"), "out-ranks the small button");
	assert.equal(coarse.find((r) => r.sel === "#android #net-panel :is(.net-back, .relay-more summary)")?.decls["min-height"], "var(--hit)");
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
	const signal = ["--ok", "--ok-text", "--ai", "--err", "--warn", "--warn-text"].flatMap((k) => [LIGHT[k], DARK[k]]) as string[];
	for (const r of all.filter((r) => r.sel !== LIGHT_SCOPE && r.sel !== DARK_SCOPE))
		for (const v of Object.values(r.decls)) assert.ok(!signal.some((hex) => v.toLowerCase().includes(hex)), `${r.sel}: ${v}`);
	// The LED: 7 px with a 3 px soft ring of its own colour; without a meaning it is off (faint).
	const led = decls("#android .b-led");
	assert.deepEqual([led.width, led.height, led["border-radius"], led.background], ["7px", "7px", "50%", "currentColor"]);
	assert.equal(led["box-shadow"], "0 0 0 3px color-mix(in srgb, currentColor 18%, transparent)");
	assert.equal(led.color, "var(--faint)");
	// The files portal keeps its own colours in android.css.
	assert.ok(!/files-(portal|ring|move|hud)/.test(bench), "no portal rule in bench.css");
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
	assert.match(phone, /\{save \? <StarLabel label=\{save\} \/> : SAVE_LABEL\}<\/button>/);
	assert.ok(phone.indexOf('id="row-save"') < phone.indexOf('id="row-download"') && phone.indexOf('id="row-download"') < phone.indexOf('id="row-share"'));
});

test("phones: the saved phones' list keeps its height in the scrolling panel, so the panel's foot never lies over its rows", () => {
	// The panel's body scrolls (a flex column); v12's drawer (.ph) may shrink to nothing in it (min-height: 0).
	assert.equal(decls("#android .b-panel-body")["overflow-y"], "auto");
	assert.equal(decls("#android .b-panel .ph").flex, "none");
});

test("touch: Settings' search, rows and segmented controls keep their target size", () => {
	const media = /@media \(pointer: coarse\) \{\n\t#android #android-settings ([\s\S]*?)\n\}/.exec(bench)?.[0] ?? "";
	const coarse = rules(media.slice(media.indexOf("{") + 1));
	assert.equal(coarse.find((r) => r.sel === "#android #android-settings :is(.b-search, .b-set-row, .android-textbtn)")?.decls["min-height"], "var(--hit)");
	assert.equal(coarse.find((r) => r.sel === "#android #android-settings .b-seg > *")?.decls.height, "calc(var(--hit) - 4px)");
});

test("touch: the Transfers tab's Cancel keeps its target size", () => {
	const media = /@media \(pointer: coarse\) \{\n\t#android \.b-xfer([\s\S]*?)\n\}/.exec(bench)?.[0] ?? "";
	const coarse = rules(media.slice(media.indexOf("{") + 1));
	const cancel = coarse.find((r) => r.sel === "#android .b-xfer .b-btn.b-xfer-cancel");
	assert.equal(cancel?.decls.height, "var(--hit)");
	// An id and three classes: it out-ranks the small button's 24 px (#android .b-btn.small) by its own weight.
	const weight = (sel: string) => (sel.match(/#[\w-]+/g)?.length ?? 0) * 100 + (sel.match(/\.[\w-]+|\[[^\]]*\]/g)?.length ?? 0) * 10;
	assert.ok(weight(cancel!.sel) > weight("#android .b-btn.small"));
});
