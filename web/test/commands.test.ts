// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The page's keys and its two lists (src/commands.ts, CommandList.tsx, Shortcuts.tsx): which key is the page's for
// which focus and phase (pageKey, keyFocus, pageKeyDown), the command list's actions (commandsOf: each takes a press
// now or says why not; matchCommands; runCommand runs the function the action's own control runs), and the shortcuts
// list with the platform's modifier.
//
//   node --test web/test/commands.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	commandsOf, dialogKeyDown, keyFocus, listKey, matchCommands, modKey, pageAction, pageKey, pageKeyDown, runCommand, shortcutRows, type Command,
} from "../src/commands.ts";
import {
	AGENT_NONE, RANGES_NONE, TERM_NONE, androidUi, answerSaveName, openSaveName, typeSaveName, uiTheme, type AndroidUi, type BenchUi,
} from "../src/android-ui.ts";
import {
	APK_RUNS, KEYS_LABEL, NOT_RUNNING, RESET_SIZES_LABEL, SAVE_PHONE_LABEL, SAVE_RUNNING, SESSION_ENDED, STILL_STARTING, checkingText, gettingReady,
} from "../src/wasmdroid-text.ts";
import { LOCAL_RUN } from "../src/wasmdroid.ts";
import { fakeAt, fakeEl } from "./fake-element.ts";
import { loadTsx } from "./load-tsx.ts";
import { byId, find, findAll, runHooks } from "./run-hooks.ts";

const BENCH: BenchUi = { panel: null, bottom: "logcat", bottomOpen: false, side: "overlay", panelW: null, bottomH: null, ranges: RANGES_NONE, bell: [], closed: [], palette: null, power: false };
/** Before Start, Start ready (the human check passed, Android kept here). */
const LANDING: Partial<AndroidUi> = {
	phase: "landing", circle: { kind: "ready" }, loading: false, receive: null, runningSince: null, ended: false, saving: false, canSave: false,
	apkBusy: null, term: TERM_NONE, layout: "wide", bench: BENCH, welcome: null, savedPhone: null, newPick: false, android: "17", tab: null,
};
/** A phone that runs and takes a press: touchable, its shell's path ready, a save possible. */
const RUNNING: Partial<AndroidUi> = { ...LANDING, phase: "phone", circle: { kind: "running" }, runningSince: 1, canSave: true, term: { ...TERM_NONE, ready: true } };
const reset = () => androidUi.set({ ...LANDING, agent: { phone: 0, phones: { 0: AGENT_NONE }, human: false, relay: "unknown", setUp: false } });
const now = () => androidUi.get();
const byIdOf = (list: readonly Command[], id: string) => list.find((c) => c.id === id);

// Where the focus can be (fake-element.ts: closest() as a browser answers it), as a key event's target.
const target = (...specs: string[]) => fakeAt(...specs) as unknown as EventTarget;
const page = (...parts: string[]) => target("html", "body", "div#root", "div#android", ...parts);
const BODY = target("html", "body");
const FB = page("div#android-stage.b-stage", "main#left", "div.android-screen", "canvas#fb");
const FIELD = page("aside#android-side.b-side", "section#android-settings.b-panel", "div.b-panel-body", "input.field.b-search[type=search]");
const IN_DIALOG = page("dialog#restart-ask.alert", "div.alert-actions", "button#restart-ask-ok.btn");
const STAGE_BUTTON = page("div#android-stage.b-stage", "main#left", "div.b-startblock", "div.b-start-foot", "button#start.b-start");
const PHONES_DRAWER = page("aside#android-side.b-side", "section#phones-panel.b-panel", "div.b-panel-body", "section#phones-drawer.ph.b-drawer[role=region]");
const PHONES_BUTTON = page("aside#android-side.b-side", "section#phones-panel.b-panel", "div.b-panel-body", "button#continue-saved.b-btn");
const RAIL_BUTTON = page("nav#android-rail.b-rail", "button#settings.b-rail-item");
const NAME_FIELD = page("aside#android-side.b-side", "section#phones-panel.b-panel", "div.b-panel-body", "section#save-name.android-note", "div.ph-namefield", "input#save-name-field.field.ph-input[type=text]");
const TERMINAL = page("section#android-bottom.b-bottom", "div#pane-terminal.b-pane", "section#term-panel", "div#term-host.wterm", "textarea");

/** A keydown on `target`; `prevented` says whether the page took it from the browser. */
function keydown(at: EventTarget | null, key: string, mods: { meta?: boolean; ctrl?: boolean; repeat?: boolean } = {}) {
	const e = { key, metaKey: !!mods.meta, ctrlKey: !!mods.ctrl, repeat: !!mods.repeat, isComposing: false, target: at, prevented: false, preventDefault() { e.prevented = true; } };
	return e;
}
/** Counts the presses of the page's own actions android.ts gives (Start's, Save my phone's, Install APK's). */
function actions() {
	const n = { start: 0, save: 0, apk: 0 };
	pageAction("start", () => void n.start++);
	pageAction("save", () => void n.save++);
	pageAction("apk", () => void n.apk++);
	return n;
}

test("keys: Enter on #fb, in a field or in a dialog does not press Start", (t) => {
	t.after(reset);
	androidUi.set(LANDING);
	const n = actions();
	assert.deepEqual([keyFocus(FB), keyFocus(FIELD), keyFocus(IN_DIALOG)], ["fb", "field", "dialog"]);
	for (const focus of ["fb", "field", "dialog"] as const) assert.equal(pageKey({ key: "Enter", meta: false, ctrl: false }, focus, "landing"), null, focus);
	for (const at of [FB, FIELD, IN_DIALOG]) {
		const e = keydown(at, "Enter");
		pageKeyDown(e);
		assert.equal(e.prevented, false, "Enter stays the field's, the dialog's or Android's");
	}
	// A control's own Enter is its press (the browser clicks it): Start's own button, a Phones button, the rail's.
	for (const at of [STAGE_BUTTON, PHONES_BUTTON, RAIL_BUTTON, TERMINAL]) {
		assert.equal(keyFocus(at), "field");
		pageKeyDown(keydown(at, "Enter"));
	}
	assert.equal(n.start, 0);
});

test("keys: Enter on the page in the landing phase presses Start", (t) => {
	t.after(reset);
	androidUi.set(LANDING);
	const n = actions();
	// The body, the stage or the Phones panel (its drawer's region takes the focus from Choose another phone).
	assert.deepEqual([keyFocus(BODY), keyFocus(null), keyFocus(PHONES_DRAWER), keyFocus(page("div#android-stage.b-stage"))], ["page", "page", "page", "page"]);
	assert.equal(pageKey({ key: "Enter", meta: false, ctrl: false }, "page", "landing"), "start");
	for (const at of [BODY, PHONES_DRAWER]) {
		const e = keydown(at, "Enter");
		pageKeyDown(e);
		assert.equal(e.prevented, true);
	}
	assert.equal(n.start, 2, "Start's own press, each time");
	// A held Enter's repeats press it once; with ⌘ or Ctrl it is no Start.
	pageKeyDown(keydown(BODY, "Enter", { repeat: true }));
	pageKeyDown(keydown(BODY, "Enter", { ctrl: true }));
	assert.equal(n.start, 2);
	// Not while Start waits (its button is disabled then), and never once Android runs.
	androidUi.set({ circle: { kind: "checking" } });
	pageKeyDown(keydown(BODY, "Enter"));
	androidUi.set(RUNNING);
	assert.equal(pageKey({ key: "Enter", meta: false, ctrl: false }, "page", "phone"), null);
	pageKeyDown(keydown(BODY, "Enter"));
	assert.equal(n.start, 2);
});

test("keys: ⌘S and Ctrl+S save, also while the phone has focus, and do nothing while Save cannot run", (t) => {
	t.after(reset);
	androidUi.set(RUNNING);
	const n = actions();
	for (const focus of ["fb", "field", "page"] as const) {
		assert.equal(pageKey({ key: "s", meta: true, ctrl: false }, focus, "phone"), "save", focus);
		assert.equal(pageKey({ key: "s", meta: false, ctrl: true }, focus, "phone"), "save", focus);
	}
	assert.equal(pageKey({ key: "S", meta: true, ctrl: false }, "fb", "phone"), "save", "with Shift or Caps Lock");
	assert.equal(pageKey({ key: "s", meta: true, ctrl: false }, "dialog", "phone"), null, "a dialog's keys are its own");
	const meta = keydown(FB, "s", { meta: true }), ctrl = keydown(FB, "s", { ctrl: true });
	pageKeyDown(meta);
	pageKeyDown(ctrl);
	assert.deepEqual([n.save, meta.prevented, ctrl.prevented], [2, true, true], "Save my phone's own press; the browser saves no page");
	// The press opens Phones first, as the status bar's does: the name card is in a shown panel.
	assert.equal(now().bench.panel, "phones");
	// While a save runs, once the session ended, or before Android runs: no save, and no browser save either.
	for (const [why, patch] of [["saving", { saving: true }], ["ended", { ended: true }], ["landing", LANDING]] as const) {
		androidUi.set({ ...RUNNING, ...patch });
		const e = keydown(FB, "s", { meta: true });
		pageKeyDown(e);
		assert.deepEqual([n.save, e.prevented], [2, true], why);
	}
	// A held ⌘S saves once.
	androidUi.set(RUNNING);
	pageKeyDown(keydown(FB, "s", { meta: true, repeat: true }));
	assert.equal(n.save, 2);
});

test("keys: ⌘S with the Save card open presses its own Save with the typed name, also from the phone's screen; never a cancel", (t) => {
	t.after(() => {
		answerSaveName(false);
		reset();
	});
	androidUi.set(RUNNING);
	// Save my phone's press as android.ts wires it: a press while its card is open cancels the card.
	let pressed = 0;
	pageAction("save", () => {
		pressed++;
		if (now().saveName) answerSaveName(false);
	});
	assert.match(readFileSync(new URL("../src/android.ts", import.meta.url), "utf8"), /\.onclick = pageAction\("save", \(\) => \{\n[^]*?\tif \(androidUi\.get\(\)\.saveName\) return answerSaveName\(false\);\n/);
	const answers: Array<string | null> = [];
	const ask = (o: { taken?: string[]; blocked?: () => string | null } = {}) =>
		openSaveName({ name: "Pixel", v: "17", taken: o.taken ?? [], blocked: o.blocked, answer: (x) => void answers.push(x) });
	// In its name field, on the phone's screen (⌘ or Ctrl), from the status bar's save or the list's (runCommand).
	const ways: ReadonlyArray<[string, () => boolean]> = [
		["its field", () => { const e = keydown(NAME_FIELD, "s", { meta: true }); pageKeyDown(e); return e.prevented; }],
		["the phone, ⌘S", () => { const e = keydown(FB, "s", { meta: true }); pageKeyDown(e); return e.prevented; }],
		["the phone, Ctrl+S", () => { const e = keydown(FB, "s", { ctrl: true }); pageKeyDown(e); return e.prevented; }],
		["runCommand", () => (runCommand("save"), true)],
	];
	const got = ways.map(([way, press]) => {
		answers.length = 0;
		ask();
		typeSaveName("Work phone");
		const prevented = press(), row = [way, prevented, [...answers], now().saveName, pressed];
		answerSaveName(false);
		pressed = 0;
		return row;
	});
	assert.deepEqual(got, ways.map(([way]) => [way, true, ["Work phone"], null, 0]), "saved under the typed name; the card closed by its Save");
	// A name the card refuses, or a save it says cannot run now: the card stays with the typed name, as Enter keeps it.
	answers.length = 0;
	ask({ taken: ["Home"] });
	typeSaveName("Home");
	pageKeyDown(keydown(FB, "s", { meta: true }));
	assert.deepEqual([answers, now().saveName?.value, pressed], [[], "Home", 0], "a taken name");
	answerSaveName(false);
	answers.length = 0;
	ask({ blocked: () => "a finger is still down" });
	typeSaveName("Work phone");
	pageKeyDown(keydown(FB, "s", { meta: true }));
	assert.deepEqual([answers, now().saveName?.value, now().saveName?.refused, pressed], [[], "Work phone", "a finger is still down", 0], "a blocked save");
	answerSaveName(false);
	// While Save cannot run (a save runs, the session ended): nothing, and the card stays as it is.
	for (const [why, patch] of [["saving", { saving: true }], ["ended", { ended: true }]] as const) {
		answers.length = 0;
		androidUi.set({ ...RUNNING, ...patch });
		ask();
		typeSaveName("Work phone");
		const e = keydown(FB, "s", { meta: true });
		pageKeyDown(e);
		assert.deepEqual([e.prevented, answers, now().saveName?.value, pressed], [true, [], "Work phone", 0], why);
		answerSaveName(false);
	}
});

test("keys: ⌘K opens the command list and ⌘/ the shortcuts list, from the phone's screen too", (t) => {
	t.after(reset);
	androidUi.set(RUNNING);
	for (const [key, palette] of [["k", "commands"], ["/", "keys"]] as const) {
		androidUi.set({ bench: BENCH });
		const e = keydown(FB, key, { meta: true });
		pageKeyDown(e);
		assert.deepEqual([now().bench.palette, e.prevented], [palette, true], key);
		androidUi.set({ bench: BENCH });
		pageKeyDown(keydown(FIELD, key, { ctrl: true }));
		assert.equal(now().bench.palette, palette, `Ctrl ${key}`);
	}
	// In the lists (dialogs, whose keys the document never sees) the page's shortcuts still work: the list's own closes
	// it, another closes it and runs.
	const n = actions();
	const closeList = () => androidUi.set((s) => ({ bench: { ...s.bench, palette: null } }));
	const inList = (palette: "commands" | "keys", key: string, own: "commands" | "keys") => {
		androidUi.set({ bench: { ...BENCH, palette } });
		const e = keydown(null, key, { meta: true });
		return [listKey(e, own, closeList), e.prevented, now().bench.palette];
	};
	assert.deepEqual(inList("commands", "k", "commands"), [true, true, null], "⌘K closes the command list");
	assert.deepEqual(inList("commands", "/", "commands"), [true, true, "keys"], "⌘/ goes to the shortcuts list");
	assert.deepEqual(inList("keys", "/", "keys"), [true, true, null], "⌘/ closes the shortcuts list");
	assert.deepEqual(inList("keys", "k", "keys"), [true, true, "commands"], "⌘K goes to the command list");
	assert.deepEqual(inList("commands", "s", "commands"), [true, true, null], "⌘S closes the list");
	assert.deepEqual([n.save, now().bench.panel], [1, "phones"], "and saves");
	assert.equal(listKey(keydown(null, "Enter"), "commands", closeList), false, "other keys are the list's");
});

test("keys: in a dialog, the AI's cards and the power menu, ⌘S, ⌘K and ⌘/ do nothing, the browser's own action neither; the dialog keeps Esc, Enter and Tab", (t) => {
	t.after(reset);
	androidUi.set(RUNNING);
	const n = actions();
	// The AI's accept card takes the focus as it comes (AgentBadge.tsx: an alertdialog), a press can leave it on its button.
	const card = (...parts: string[]) => page("div#android-stage.b-stage", "main#left", "div.ai-top", "section.ai-bar.ai-card[role=alertdialog]", ...parts);
	const MENU_ITEM = page("div#android-stage.b-stage", "nav.b-nav", "div.b-power", "div#power-menu.b-menu[role=menu]", "button#power-lock.b-menu-item[role=menuitem]");
	const shortcuts = [["s", { meta: true }], ["s", { ctrl: true }], ["k", { meta: true }], ["K", { ctrl: true }], ["/", { meta: true }], ["/", { ctrl: true }]] as const;
	const theirs = [["Escape", {}], ["Enter", {}], ["Tab", {}], ["c", { meta: true }], ["a", { ctrl: true }]] as const;
	/** The document's two keydown listeners as android.ts adds them: the capture phase's, then (unless a dialog stopped it) pageKeyDown. */
	const both = (e: ReturnType<typeof keydown>) => (dialogKeyDown(e), pageKeyDown(e), e.prevented);
	for (const [name, at] of [["a Dialog", IN_DIALOG], ["the accept card", card()], ["its Accept", card("div.ai-btns", "button.b-btn.primary.ai-choice")], ["the power menu", MENU_ITEM]] as const) {
		assert.equal(keyFocus(at), "dialog", name);
		for (const [key, m] of shortcuts) assert.equal(both(keydown(at, key, m)), true, `${name}: ${key} ${JSON.stringify(m)}`);
		for (const [key, m] of theirs) assert.equal(both(keydown(at, key, m)), false, `${name}: ${key} stays its own`);
	}
	assert.deepEqual([n.save, now().bench.palette, now().bench.panel], [0, null, null], "nothing ran");
	// Elsewhere the capture phase's listener takes nothing: pageKeyDown's are the page's.
	for (const at of [FB, FIELD, BODY]) {
		const e = keydown(at, "s", { meta: true });
		dialogKeyDown(e);
		assert.equal(e.prevented, false);
	}
	// android.ts: in the capture phase, before a dialog's own listener stops the key (Dialog.tsx) and after none.
	assert.match(readFileSync(new URL("../src/android.ts", import.meta.url), "utf8"), /\ndocument\.addEventListener\("keydown", dialogKeyDown, true\);\n/);
});

test("commands: a disabled action is listed and says why it cannot run", (t) => {
	t.after(reset);
	const n = actions();
	// Before Android runs: Start, and the panels and tabs that need a phone, dim with why.
	const landing = commandsOf({ ...now(), ...LANDING } as AndroidUi);
	assert.deepEqual(byIdOf(landing, "start"), { id: "start", label: "Start Android 17", keys: "Enter", enabled: true });
	for (const id of ["panel-files", "panel-debug", "panel-ai", "tab-logcat", "tab-crashes", "tab-terminal", "tab-steps"])
		assert.deepEqual([byIdOf(landing, id)?.enabled, byIdOf(landing, id)?.why], [false, NOT_RUNNING], id);
	for (const id of ["panel-phones", "panel-net", "panel-settings", "tab-transfers", "theme-auto", "theme-dark", "theme-light", "keys", "news", "about"])
		assert.equal(byIdOf(landing, id)?.enabled, true, id);
	// Save, Install APK, Add files, Full screen and Restart are the running phone's; Start is the landing's.
	for (const id of ["save", "apk", "files-add", "full", "restart"]) assert.equal(byIdOf(landing, id), undefined, id);
	const at = (patch: Partial<AndroidUi>) => commandsOf({ ...now(), ...RUNNING, ...patch } as AndroidUi);
	assert.equal(byIdOf(at({}), "start"), undefined);
	// Start that waits says what its button says.
	assert.equal(commandsOf({ ...now(), ...LANDING, circle: { kind: "checking" } } as AndroidUi).find((c) => c.id === "start")?.why, checkingText(LOCAL_RUN));
	const dl = commandsOf({ ...now(), ...LANDING, circle: { kind: "downloading", got: 120e6, total: 400e6 } } as AndroidUi).find((c) => c.id === "start")!;
	assert.deepEqual([dl.enabled, dl.why], [false, gettingReady("17", 120e6, 400e6)]);
	// While a save runs, once the session ended, while an install runs, while Android still starts.
	assert.deepEqual(byIdOf(at({ saving: true }), "save"), { id: "save", label: SAVE_PHONE_LABEL, keys: modKey("S"), enabled: false, why: SAVE_RUNNING });
	for (const id of ["apk", "files-add", "panel-files", "tab-terminal"]) assert.equal(byIdOf(at({ saving: true }), id)?.why, SAVE_RUNNING, id);
	for (const id of ["save", "apk", "files-add", "panel-debug"]) assert.equal(byIdOf(at({ ended: true }), id)?.why, SESSION_ENDED, id);
	assert.equal(byIdOf(at({ apkBusy: { label: "Installing…", progress: 0.4, sent: 0.4 } }), "apk")?.why, APK_RUNS);
	assert.equal(byIdOf(at({ runningSince: null }), "panel-files")?.why, STILL_STARTING);
	assert.ok(at({}).every((c) => c.enabled && c.why === undefined), "a phone that runs takes every press");
	// A disabled action does not run, from the list, a key or the status bar.
	androidUi.set({ ...RUNNING, saving: true });
	runCommand("save");
	assert.equal(n.save, 0);
	androidUi.set(RUNNING);
	runCommand("save");
	assert.equal(n.save, 1);
});

test("commands: Reset panel sizes in the wide layout only, after the Themes; it sets both panels back", (t) => {
	t.after(reset);
	for (const [name, state] of [["landing", LANDING], ["running", RUNNING]] as const) {
		const wide = commandsOf({ ...now(), ...state } as AndroidUi), ids = wide.map((c) => c.id);
		assert.deepEqual(byIdOf(wide, "reset-sizes"), { id: "reset-sizes", label: RESET_SIZES_LABEL, enabled: true }, name);
		assert.equal(ids.indexOf("reset-sizes"), ids.indexOf("theme-light") + 1, `${name}: after the Themes`);
		assert.equal(byIdOf(commandsOf({ ...now(), ...state, layout: "stack" } as AndroidUi), "reset-sizes"), undefined, `${name}: the phone layout has no handles`);
	}
	assert.equal(RESET_SIZES_LABEL, "Reset panel sizes");
	// It runs resetPanelSizes, the function that sets both sizes back; the phone layout runs nothing.
	androidUi.set({ ...RUNNING, bench: { ...BENCH, panelW: 400, bottomH: 300 } });
	runCommand("reset-sizes");
	assert.deepEqual([now().bench.panelW, now().bench.bottomH], [null, null]);
	androidUi.set({ ...RUNNING, layout: "stack", bench: { ...BENCH, panelW: 400, bottomH: 300 } });
	runCommand("reset-sizes");
	assert.deepEqual([now().bench.panelW, now().bench.bottomH], [400, 300]);
	assert.match(readFileSync(new URL("../src/commands.ts", import.meta.url), "utf8"), /\n\t"reset-sizes": resetPanelSizes,\n/);
});

test('commands: "save" finds Save my phone, "term" finds Terminal', (t) => {
	t.after(reset);
	const list = commandsOf({ ...now(), ...RUNNING } as AndroidUi);
	assert.deepEqual(matchCommands(list, "save").map((c) => c.label), ["Save my phone"]);
	assert.deepEqual(matchCommands(list, "term").map((c) => c.label), ["Terminal"]);
	// Settings' rule: case and accents ignored, each word starts a word; an empty search lists every action.
	assert.deepEqual(matchCommands(list, "THEME da").map((c) => c.id), ["theme-dark"]);
	assert.deepEqual(matchCommands(list, "files").map((c) => c.id), ["files-add", "panel-files"]);
	assert.equal(matchCommands(list, "").length, list.length);
	assert.deepEqual(matchCommands(list, "erm"), [], "not from a word's middle");
});

test("commands: each runs the function its own control runs", (t) => {
	t.after(reset);
	const n = actions();
	androidUi.set(RUNNING);
	runCommand("apk");
	assert.equal(n.apk, 1, "Install APK's press: the picker");
	for (const [id, panel] of [["panel-net", "net"], ["panel-debug", "debug"], ["panel-ai", "ai"], ["panel-settings", "settings"], ["panel-phones", "phones"]] as const) {
		runCommand(id);
		assert.equal(now().bench.panel, panel, id);
		runCommand(id);
		assert.equal(now().bench.panel, panel, `${id} again: a list opens, it does not close`);
	}
	runCommand("tab-crashes");
	assert.deepEqual([now().bench.bottom, now().bench.bottomOpen], ["crashes", true]);
	runCommand("restart");
	assert.deepEqual(now().restartAsk, {}, "Restart Android asks first");
	runCommand("keys");
	assert.equal(now().bench.palette, "keys");
	runCommand("about");
	assert.equal(now().sheet, "about");
	const set: string[] = [];
	uiTheme({ pref: () => "auto", shown: () => "light", set: (p: string) => void set.push(p) } as never);
	runCommand("theme-dark");
	assert.deepEqual(set, ["dark"], "Settings' Theme");
	// A command the page does not have runs nothing.
	runCommand("nothing");
	// The status bar's save and ⌘S are Save my phone's one path; the source has no click by id.
	const src = readFileSync(new URL("../src/commands.ts", import.meta.url), "utf8");
	assert.ok(!/getElementById\("(row-save|start|row-apk)"\)/.test(src));
	const bar = readFileSync(new URL("../src/components/android/StatusBar.tsx", import.meta.url), "utf8");
	assert.match(bar, /const saveFromStatus = \(\) => runCommand\("save"\);/);
	assert.match(bar, /<button id="status-save" [^\n]*\n\t+onClick=\{saveFromStatus\}>/);
});

const LIST = new URL("../src/components/android/CommandList.tsx", import.meta.url);
const KEYS = new URL("../src/components/android/Shortcuts.tsx", import.meta.url);

test("commands: the list draws each action, a disabled one dimmed with why; Enter in its field runs the first match and the focus goes back", async (t) => {
	t.after(reset);
	const { CommandList } = await loadTsx(LIST) as { CommandList: () => null };
	androidUi.set({ ...RUNNING, saving: true, bench: { ...BENCH, palette: "commands" } });
	const html = renderToStaticMarkup(createElement(CommandList));
	assert.match(html, /<dialog id="command-list" aria-label="Every action"/);
	assert.match(html, /<input id="command-search" type="search"[^>]*aria-label="Search actions"/);
	assert.ok(html.includes(`<button type="button" class="b-cmd" aria-disabled="true"><span class="b-cmd-name">Save my phone</span><span class="b-cmd-why">A save runs; try again when it is done</span><kbd class="b-kbd">${modKey("S")}</kbd></button>`), html);
	assert.ok(!html.includes('<dialog id="shortcuts"'));
	// Run with its hooks, mounted closed as on the page: opened, the search, then Enter in the field.
	androidUi.set({ ...RUNNING, bench: BENCH });
	const g = globalThis as { document?: unknown; HTMLElement?: unknown };
	class El { isConnected = true; focused = 0; getClientRects() { return [{}]; } focus() { this.focused++; } closest() { return null; } }
	const opener = new El();
	g.HTMLElement = El;
	g.document = { activeElement: opener, querySelector: () => null };
	t.after(() => { delete g.document; delete g.HTMLElement; });
	const list = runHooks(CommandList, {});
	let out = list.render();
	assert.deepEqual(findAll(out, (e) => e.props.id === "command-search"), [], "closed: no field");
	androidUi.set({ bench: { ...BENCH, palette: "commands" } });
	out = list.render();
	const field = () => byId(out, "command-search");
	(field().props.onChange as (e: unknown) => void)({ currentTarget: { value: "term" } });
	out = list.render();
	assert.deepEqual(findAll(out, (e) => e.props.className === "b-cmd-name").map((e) => e.props.children), ["Terminal"]);
	const enter = { key: "Enter", prevented: false, preventDefault() { enter.prevented = true; } };
	(field().props.onKeyDown as (e: unknown) => void)(enter);
	out = list.render();
	assert.deepEqual([enter.prevented, now().bench.palette, now().bench.bottom, now().bench.bottomOpen], [true, null, "terminal", true], "the list closed, Terminal shows");
	assert.equal(opener.focused, 1, "the focus went back where it was");
	assert.equal(find(out, (e) => e.props.id === "command-list").props.open, false);
	list.unmount();
});

test("shortcuts: the list names Esc = Back, Enter, ⌘S, ⌘K, ⌘/ and the platform's modifier", async (t) => {
	t.after(reset);
	// ⌘ on macOS and iPadOS (and iOS), Ctrl elsewhere: core/commands.ts isApple().
	assert.deepEqual(shortcutRows(true).map((r) => r.keys), ["Esc", "Enter", "⌘S", "⌘K", "⌘/"]);
	assert.deepEqual(shortcutRows(false).map((r) => r.keys), ["Esc", "Enter", "Ctrl+S", "Ctrl+K", "Ctrl+/"]);
	const [esc, enter, save, all, keys] = shortcutRows(true).map((r) => r.what);
	assert.match(esc!, /^Back\b/);
	assert.match(enter!, /^Start or Continue/);
	assert.equal(save, SAVE_PHONE_LABEL);
	assert.match(all!, /^Every action/);
	assert.equal(keys, KEYS_LABEL);
	// The list draws them, each key as a key cap; a command's keys are the platform's too.
	assert.equal(byIdOf(commandsOf({ ...now(), ...RUNNING } as AndroidUi, false), "save")?.keys, "Ctrl+S");
	const { Shortcuts } = await loadTsx(KEYS) as { Shortcuts: () => null };
	androidUi.set({ bench: { ...BENCH, palette: "keys" } });
	const html = renderToStaticMarkup(createElement(Shortcuts));
	assert.match(html, /<dialog id="shortcuts" aria-labelledby="shortcuts-title"/);
	assert.deepEqual([...html.matchAll(/<dt><kbd class="b-kbd">([^<]+)<\/kbd><\/dt>/g)].map((m) => m[1]), ["Esc", "Enter", modKey("S"), modKey("K"), modKey("/")], "this computer's");
	androidUi.set({ bench: BENCH });
	assert.ok(!renderToStaticMarkup(createElement(Shortcuts)).includes("<dt>"), "closed, it draws no rows");
});

test("status: the status bar's ⌘K every action opens the command list", async (t) => {
	t.after(reset);
	const bar = readFileSync(new URL("../src/components/android/StatusBar.tsx", import.meta.url), "utf8");
	assert.match(bar, /<button id="status-keys" type="button" className="b-status-item" onClick=\{\(e\) => \{ openedBy\(e\.currentTarget\); uiPalette\("commands"\); \}\}><kbd className="b-kbd">\{modKey\("K"\)\}<\/kbd> \{EVERY_ACTION\}<\/button>/);
	assert.ok(!/id="status-keys"[^>]*hidden/.test(bar), "shown");
	// android.ts does not wire it (React's onClick would undo a property handler).
	assert.ok(!readFileSync(new URL("../src/android.ts", import.meta.url), "utf8").includes("status-keys"));
	const html = renderToStaticMarkup(createElement((await loadTsx(new URL("../src/components/android/StatusBar.tsx", import.meta.url)) as { StatusBar: () => null }).StatusBar));
	assert.ok(html.includes(`<button id="status-keys" type="button" class="b-status-item"><kbd class="b-kbd">${modKey("K")}</kbd> every action</button>`), html);
});

test("settings: Help's first row is Keyboard shortcuts with its key, and opens the shortcuts list", async (t) => {
	t.after(reset);
	const panel = await loadTsx(new URL("../src/components/android/SettingsPanel.tsx", import.meta.url)) as { SettingsPanel: (p: { query?: string }) => null };
	uiTheme({ pref: () => "auto", shown: () => "light", set: () => {} } as never);
	const html = renderToStaticMarkup(createElement(panel.SettingsPanel, {}));
	const help = html.slice(html.indexOf('<nav class="b-set-list" aria-label="Help">'));
	assert.ok(help.startsWith(`<nav class="b-set-list" aria-label="Help"><button type="button" class="b-set-row" data-row="keys"><span>Keyboard shortcuts</span><kbd class="b-kbd">${modKey("/")}</kbd></button><button type="button" class="b-set-row" data-row="news">`), help);
	// Found by its words; a press opens the list (the phone layout's Settings sheet closes first).
	const keys = (q: string) => /data-row="keys" hidden=""/.test(renderToStaticMarkup(createElement(panel.SettingsPanel, { query: q })));
	assert.deepEqual([keys("keyboard"), keys("shortcuts"), keys("cpu")], [false, false, true]);
	const g = globalThis as { document?: unknown };
	g.document = { activeElement: null, getElementById: () => null, querySelector: () => null };
	t.after(() => void delete g.document);
	androidUi.set({ layout: "stack", bench: { ...BENCH, panel: "more" } });
	const run = runHooks(panel.SettingsPanel, {});
	const row = find(run.render(), (e) => e.props["data-row"] === "keys");
	(row.props.onClick as (e: unknown) => void)({ currentTarget: fakeEl("button.b-set-row") });
	assert.deepEqual([now().bench.palette, now().bench.panel], ["keys", null]);
	run.unmount();
});
