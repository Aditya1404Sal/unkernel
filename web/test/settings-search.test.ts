// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Settings (SettingsPanel.tsx) drawn with React's server renderer: its search (settings-search.ts), its one amber line,
// This browser's deletes, and what Esc does in its field and on its radios.
//
//   node --test web/test/settings-search.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { settingsMatch } from "../src/settings-search.ts";
import { androidUi, uiDeletes, uiDownloads, uiPhones, uiTheme, restartAsKind } from "../src/android-ui.ts";
import { NEXT_KEY } from "../src/wasmdroid-delete.ts";
import { DELETE_EVERYTHING_LABEL, PHONE_RESTART_NOTE, deleteAsk, deleteSavesLine, settingsNone } from "../src/wasmdroid-text.ts";
import { fakeAt, fakeEl } from "./fake-element.ts";
import { loadTsx } from "./load-tsx.ts";

const panel = await loadTsx(new URL("../src/components/android/SettingsPanel.tsx", import.meta.url)) as {
	SettingsPanel: (p: { query?: string }) => null;
	searchKey: (e: { key: string; preventDefault(): void }, q: string, clear: () => void) => void;
};
// android-main.tsx's part.
uiTheme({ pref: () => "auto", shown: () => "light", set: () => {} } as never);
const draw = (query = "") => renderToStaticMarkup(createElement(panel.SettingsPanel, { query }));

const RUNS = {
	phase: "phone" as const, android: "17" as const, versions: ["15", "17"] as const, kind: "full" as const, has1440: true,
	circle: { kind: "running" as const }, kept: { bytes: 412e6 }, confirmDelete: null, receive: null,
};
const LANDS = { ...RUNS, phase: "landing" as const, circle: { kind: "ready" as const } };
const reset = () => {
	androidUi.set({ ...LANDS, kept: null, circle: { kind: "checking" }, deletes: null });
	uiDownloads({});
	uiPhones([]);
};

/** The rows in view: each data-row whose element is not hidden. */
const shown = (html: string) => [...html.matchAll(/<\w+[^>]*\bdata-row="([\w-]+)"[^>]*>/g)].filter((m) => !/\shidden=""/.test(m[0])).map((m) => m[1]);

test("settingsMatch: case and accents are ignored, every word of the query starts a word, an empty query matches", () => {
	assert.ok(settingsMatch("", "CPUs") && settingsMatch("   ", "CPUs"));
	assert.ok(settingsMatch("CPU", "cpus processors"));
	assert.ok(settingsMatch("theme da", "Theme Auto Dark Light"));
	assert.ok(settingsMatch("resolution", "Résolution") && settingsMatch("résol", "resolution"));
	assert.ok(settingsMatch("what's", "What's new"));
	assert.ok(!settingsMatch("ark", "Dark"), "not from a word's middle");
	assert.ok(!settingsMatch("theme xyz", "Theme Dark"), "every word");
});

test('search: "cpu" finds CPUs, "dark" finds Theme, "delete" finds both deletes, "xyz" finds nothing and says so', (t) => {
	t.after(reset);
	androidUi.set(RUNS);
	assert.deepEqual(shown(draw("cpu")), ["cpus"]);
	assert.deepEqual(shown(draw("dark")), ["theme"]);
	assert.deepEqual(shown(draw("delete")), ["download-17"], "while a phone runs, its download's delete");
	androidUi.set(LANDS);
	assert.deepEqual(shown(draw("delete")), ["everything"], "before Start, Delete everything");
	const none = draw("xyz");
	assert.deepEqual(shown(none), []);
	assert.ok(none.includes(settingsNone("xyz")));
	// Every group's title goes with its rows, and nothing says so while a row shows.
	assert.equal(none.match(/<div class="cc-settings[^"]*" hidden=""/g)?.length, 3);
	assert.ok(!draw("cpu").includes("No setting matches"));
	// A search hides rows and never unmounts them: android.ts wires #cpus, and #delete's question stays.
	for (const id of ['id="cpus"', 'id="delete"', 'id="android-report-open"', 'id="android-report"']) assert.ok(none.includes(id), id);
});

/** The rules of a sheet that paint with an amber token. */
const amber = (path: string) => [...readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
	.filter((m) => /var\(--(color-)?warn/.test(m[2]!)).map((m) => m[1]!.trim());

test("settings: the restart line is amber and the only amber in the panel", (t) => {
	t.after(reset);
	androidUi.set(RUNS);
	assert.equal(PHONE_RESTART_NOTE, "Changing CPUs, Screen or Kind restarts Android. Save first to keep this phone.");
	const html = draw();
	assert.equal(html.split(PHONE_RESTART_NOTE).length, 2);
	assert.match(html, /<p class="b-warn-line">Changing CPUs, Screen or Kind/);
	const classes = new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1]!.split(" ")));
	const painted = [...amber("../src/android.css"), ...amber("../src/bench.css")]
		.filter((sel) => sel.split(",").some((one) => [...one.matchAll(/\.([\w-]+)/g)].every((c) => classes.has(c[1]!)) && one.includes(".")));
	assert.deepEqual(painted, ["#android #android-settings .b-warn-line"]);
	// It goes with CPUs, Screen and Kind.
	assert.match(draw("dark"), /<p class="b-warn-line" hidden="">/);
	assert.match(draw("kind"), /<p class="b-warn-line">/);
	// Before Start nothing restarts: CPUs shows, and no amber does.
	androidUi.set(LANDS);
	const landing = draw();
	assert.ok(shown(landing).includes("cpus"));
	assert.match(landing, /<p class="b-warn-line" hidden="">/);
	assert.match(draw("cpu"), /<p class="b-warn-line" hidden="">/, "nor when the search finds CPUs");
});

test("settings: Delete download shows only on the version this tab runs", (t) => {
	t.after(reset);
	androidUi.set(RUNS);
	uiDownloads({ "15": 388e6, "17": 100e6 });
	const html = draw();
	assert.equal(html.match(/id="settings-delete-download"/g)?.length, 1);
	const row = (v: string) => new RegExp(`data-row="download-${v}"[\\s\\S]*?</div>`).exec(html)?.[0] ?? "";
	assert.ok(row("17").includes('id="settings-delete-download"') && row("17").includes("Android 17 download") && row("17").includes("412 MB"), "this tab's: what Delete download says");
	assert.ok(row("15").includes("388 MB") && !row("15").includes("<button"));
	// A trash icon at the row's end, its name for screen readers and the pointer's tip.
	assert.match(row("17"), /<button id="settings-delete-download" type="button" class="b-btn small b-set-trash" aria-label="Delete download" title="Delete download"><svg [^>]*>[\s\S]*?<\/svg><\/button>/);
	// The search field has its magnifier before it, in one box.
	assert.match(html, /<span class="b-search-box"><svg [^>]*>[\s\S]*?<\/svg><input type="search" class="field b-search"/);
	assert.ok(!html.includes('id="delete-download"'), "This phone's Advanced keeps the id");
	androidUi.set(LANDS);
	assert.ok(!draw().includes("settings-delete-download"), "no phone runs");
	androidUi.set({ ...RUNS, kept: { bytes: 412e6, memory: true } });
	assert.ok(!draw().includes("settings-delete-download"), "nothing kept in storage");
	const src = readFileSync(new URL("../src/components/android/SettingsPanel.tsx", import.meta.url), "utf8");
	// Phones opens on This phone's Advanced, then #delete-download's own action asks.
	assert.match(src, /flushSync\(\(\) => \{ uiPanel\("phones"\); androidUi\.set\(\{ advanced: true \}\); \}\);\s*flushSync\(\(\) => document\.getElementById\("delete-download"\)\?\.click\(\)\);/);
});

test("settings: Delete everything's question names the saved phones it deletes", (t) => {
	t.after(reset);
	androidUi.set(LANDS);
	assert.ok(draw().includes(`>${DELETE_EVERYTHING_LABEL}</button>`));
	assert.equal(DELETE_EVERYTHING_LABEL, "Delete everything wasmdroid keeps");
	const deletes = { count: 2, bytes: 1.1e9, made: null, readable: true };
	androidUi.set({ confirmDelete: "everything" });
	uiDeletes(deletes);
	const html = draw();
	assert.ok(html.includes(`${deleteAsk(412e6)} ${deleteSavesLine(deletes, "17", new Date())}`));
	assert.match(html, /id="delete-yes"/);
});

test("settings: the saved phones' total", (t) => {
	t.after(reset);
	androidUi.set(RUNS);
	assert.match(draw(), /data-row="saved"[^>]*><span>Saved phones<\/span><span class="b-mono">None</);
	uiPhones([{ v: "17", rows: [{ bytes: 600e6 }, { bytes: 500e6 }] as never }]);
	assert.match(draw(), /<span class="b-mono">2 · 1\.1 GB</);
});

test("Esc: on a radio, a checkbox or a closed select it closes the panel, in the search field it clears the text and never closes the panel", async () => {
	const { escCloses } = await loadTsx(new URL("../src/components/android/SidePanel.tsx", import.meta.url)) as { escCloses: (e: unknown) => boolean };
	const settings = fakeAt("div#android", "aside.b-side", "section#android-settings.b-panel");
	const esc = (spec: string) => escCloses({ key: "Escape", defaultPrevented: false, target: fakeEl(spec, settings) });
	assert.equal(esc("input#look-dark.sr-only[type=radio]"), true, "Theme's radios");
	assert.equal(esc("input[type=checkbox]"), true);
	assert.equal(esc("select.field.dbg-pick"), true, "a closed select (Debug's app picker, Device's selects): its open list takes Esc itself");
	assert.equal(esc("input.field.b-search[type=search]"), false, "the search field, with text or empty");
	assert.equal(esc("input.field[type=text]"), false);
	assert.equal(esc("textarea"), false);
	assert.equal(esc("button.b-set-row"), true);
	// A terminal's input is the guest's, not a field of the page's: the panel closes as for a button.
	assert.equal(escCloses({ key: "Escape", defaultPrevented: false, target: fakeEl("textarea", fakeAt("div.term-pty")) }), true);
	let cleared = 0, prevented = 0;
	const press = (key: string, q: string) => panel.searchKey({ key, preventDefault: () => prevented++ }, q, () => cleared++);
	press("Escape", "dark");
	assert.deepEqual([cleared, prevented], [1, 1]);
	press("Escape", "");
	press("a", "dark");
	assert.deepEqual([cleared, prevented], [1, 1]);
	assert.match(draw(), /<input type="search"[^>]*aria-label="Search settings"/);
});

test("a Kind change: the next load starts at once on the other kind, as a screen change's does", (t) => {
	const kv = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
	const local = kv(), session = kv();
	const went: string[] = [];
	const names = { localStorage: local, sessionStorage: session, location: { href: "https://wasmdroid.example/?cpus=8", assign: (h: string) => went.push(h) } };
	const was = Object.keys(names).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);
	for (const [k, value] of Object.entries(names)) Object.defineProperty(globalThis, k, { value, configurable: true });
	t.after(() => {
		reset();
		for (const [k, d] of was) if (d) Object.defineProperty(globalThis, k, d);
		else delete (globalThis as Record<string, unknown>)[k];
	});
	androidUi.set({ ...RUNS, share: null });
	restartAsKind("lite");
	assert.deepEqual([local.m.get("wasmdroid.kind"), session.m.get(NEXT_KEY), went.length], ["lite", "start", 1]);
	assert.ok(!went[0]!.includes("cpus="), "the kind's own CPUs");
	// A browser that refuses the page's storage (its getters throw): no reload, and the page says why, as reloadWith does.
	for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(globalThis, k, { get: () => { throw new DOMException("refused", "SecurityError"); }, configurable: true });
	androidUi.set({ ...RUNS, kind: "full", share: null, noStorage: false });
	assert.doesNotThrow(() => restartAsKind("lite"));
	assert.deepEqual([went.length, androidUi.get().noStorage], [1, true]);
});

test("settings: CPUs is New phone's 4 | 8 view of #cpus, which stays one hidden select", (t) => {
	t.after(reset);
	androidUi.set({ ...RUNS, cpus: 4, cpusOffered: [4, 8] });
	const html = draw();
	assert.equal(html.match(/<select id="cpus"[^>]*>/g)?.length, 1);
	assert.match(/<select id="cpus"[^>]*>/.exec(html)![0], /\shidden=""/);
	const seg = /<div role="radiogroup" aria-label="CPUs" class="b-seg">(.*?)<\/div>/.exec(html)?.[1] ?? "";
	assert.deepEqual([...seg.matchAll(/aria-checked="(\w+)"[^>]*>(\d)</g)].map((m) => [m[2], m[1]]), [["4", "true"], ["8", "false"]]);
	// Before Start too: the select is outside any condition.
	androidUi.set(LANDS);
	assert.match(draw(), /<select id="cpus"/);
});

test("settings: every segmented control is the raised .b-seg", (t) => {
	t.after(reset);
	androidUi.set(RUNS);
	const html = draw();
	assert.equal(html.match(/class="b-seg"/g)?.length, 5, "Android, CPUs, Screen, Kind, Theme");
	assert.ok(!/android-seg/.test(html), "none of the old flat look");
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	assert.ok(!/#android-settings[^{]*android-seg/.test(bench), "no flat tint left for them");
	// Theme's chosen part is a label around its radio: raised as the buttons' is.
	assert.match(bench, /\n#android \.b-seg > label:has\(:checked\) \{ background: var\(--paper\); color: var\(--ink\); box-shadow: 0 1px 2px rgba\(0,0,0,\.15\); \}/);
	assert.match(bench, /\n:root\[data-theme="dark"\] #android \.b-seg > label:has\(:checked\) \{ background: #262626; \}/);
});
