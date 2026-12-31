// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The notices (notices.ts, Notices.tsx) and the status bar's bell.
//
//   node --test web/test/notices.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RANGES_NONE, androidUi, uiError, uiFresh, uiLastStopped, uiPhonesWarn, uiRelay, uiSaved, setNet, type BenchUi, type NoticeId } from "../src/android-ui.ts";
import { noticesOf } from "../src/notices.ts";
import { CLOSE_LABEL, GMAIL_LABEL, REPORT_LABEL, USE_OURS_LABEL, bellLabel, lastStoppedText, lowMemoryText, relayDownText } from "../src/wasmdroid-text.ts";
import { loadTsx } from "./load-tsx.ts";
import { byId, find, findAll, runHooks } from "./run-hooks.ts";

const LINKS = { mailto: "mailto:made-up@example.com", gmail: "https://mail.google.com/made-up" };
const FILES = [{ name: "manifest.json", url: "blob:m", mib: 0.02 }, { name: "disk.img", url: "blob:d", mib: 512 }, { name: "memory.bin", url: "blob:r", mib: 100.5 }];
const AT = { param: null, builtIn: ["wss://wasmdroid.dev/wisp/"], pageHost: "wasmdroid.dev", open: false, local: false };
const BENCH: BenchUi = { panel: null, bottom: "logcat", bottomOpen: false, side: "overlay", panelW: null, bottomH: null, ranges: RANGES_NONE, bell: [], closed: [], palette: null, power: false };
const reset = () => androidUi.set({ bench: BENCH, layout: "wide", phase: "landing", circle: { kind: "ready" } as never, error: null, fresh: null, saved: null, lastStopped: null,
	lastStoppedPending: false, phonesWarn: null, relay: null, net: null, report: null });
const own = () => uiRelay({ kind: "own", url: "wss://relay.example.com/", host: "relay.example.com", loopback: false, typed: true }, { kind: "own", url: "wss://relay.example.com/" }, AT);
/** Every cause but the low-memory one (the browser's). */
function all() {
	own();
	setNet("off");
	uiError("Android cannot start", "made-up reason");
	uiFresh("dark screen", "?fresh=1");
	uiSaved(FILES);
	uiPhonesWarn("These phones outgrow this computer");
}
const ids = (low: string | null = null) => noticesOf(androidUi.get(), low).map((n) => n.id);
const component = async (name: string) => (await loadTsx(new URL(`../src/components/android/${name}.tsx`, import.meta.url)))[name] as () => ReactNode;
const words = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&#x27;/g, "'");
/** The card's markup in `page`: its section, by id. */
const card = (page: string, id: string) => new RegExp(`<section id="${id}"[\\s\\S]*?</section>`).exec(page)?.[0] ?? "";

test("notices: each v12 note becomes a notice with its tone, its words and its actions", async (t) => {
	t.after(reset);
	reset();
	assert.deepEqual(ids(), [], "nothing to say");
	all();
	assert.deepEqual(noticesOf(androidUi.get(), "low").map((n) => `${n.id} ${n.tone}`), [
		"relay-down warn", "android-error error", "fresh error", "saved info", "phones-warn warn", "low-memory warn",
	]);
	uiLastStopped(LINKS);
	assert.deepEqual(noticesOf(androidUi.get(), "low").map((n) => `${n.id} ${n.tone}`), [
		"relay-down warn", "android-error error", "fresh error", "saved info", "last-stopped info", "phones-warn warn",
	], "the last visit's stop takes the low-memory warning's place");
	androidUi.set({ report: LINKS });
	const Notices = await component("Notices");
	const page = renderToStaticMarkup(createElement(Notices));
	for (const [id, tone] of [["relay-down", "warn"], ["android-error", "error"], ["fresh", "error"], ["saved", "info"], ["last-stopped", "info"], ["phones-warn", "warn"]]) {
		const c = card(page, id!);
		assert.match(c, new RegExp(`data-tone="${tone}"`), id);
		assert.ok(!/ hidden=""/.test(c.slice(0, c.indexOf(">"))), `${id} shows`);
		assert.match(c, /class="b-notice-icon"[^>]*><svg/, `${id} has its icon`);
		const close = new RegExp(`<button type="button" class="b-notice-close" aria-label="${CLOSE_LABEL}"`);
		// An error stays: the phone under it is empty, and nothing would bring the card back.
		if (tone === "error") assert.doesNotMatch(c, /b-notice-close/, `${id} has no Close`);
		else assert.match(c, close, `${id} has Close`);
	}
	assert.equal(words(card(page, "relay-down")), relayDownText("relay.example.com", false) + USE_OURS_LABEL);
	assert.match(card(page, "relay-down"), /<button id="relay-ours" type="button"/);
	const error = card(page, "android-error");
	assert.ok(words(error).includes("Android cannot startmade-up reason"));
	assert.match(error, new RegExp(`href="${LINKS.mailto}"[^>]*>${REPORT_LABEL}<`));
	assert.match(error, new RegExp(`href="${LINKS.gmail}"[^>]*>${GMAIL_LABEL}<`));
	// The text a check reads: the card holds these words and nothing else.
	assert.equal(words(card(page, "fresh")), "This restore's screen failed its check (dark screen): boot LineageOS fresh");
	assert.match(card(page, "fresh"), /<a href="\?fresh=1">boot LineageOS fresh<\/a>/);
	const saved = card(page, "saved");
	assert.ok(words(saved).includes("Saved: this session has endedYour browser downloads the three files. If it held one back, take it here:"));
	for (const f of FILES) assert.match(saved, new RegExp(`<a href="${f.url}" download="${f.name}">${f.name}</a>`));
	assert.ok(words(saved).includes("manifest.json 20 KiB") && words(saved).includes("disk.img 512.0 MiB"));
	assert.ok(words(saved).includes("To restore it, put the three files in one folder on a site that serves this page, then open this page with ?restore= and the URL of manifest.json."));
	assert.ok(words(card(page, "last-stopped")).startsWith(lastStoppedText(false)));
	assert.match(card(page, "last-stopped"), new RegExp(`href="${LINKS.mailto}"`));
	assert.equal(words(card(page, "phones-warn")), "These phones outgrow this computer");
	assert.match(card(page, "low-memory"), / hidden=""/);
});

test("notices: the low-memory warning is a browser's of 2 GB or less", (t) => {
	t.after(reset);
	reset();
	const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator")!;
	t.after(() => Object.defineProperty(globalThis, "navigator", nav));
	const as = (value: object) => Object.defineProperty(globalThis, "navigator", { configurable: true, value });
	as({ deviceMemory: 2, userAgent: "made-up" });
	assert.deepEqual(noticesOf(androidUi.get()), [{ id: "low-memory", tone: "warn" }]);
	as({ deviceMemory: 8, userAgent: "made-up" });
	assert.deepEqual(noticesOf(androidUi.get()), []);
	assert.ok(lowMemoryText(2, false));
});

test("notices: Close hides one until its cause comes again", async (t) => {
	t.after(reset);
	reset();
	all();
	const Notices = await component("Notices");
	const stack = runHooks(Notices, {});
	t.after(() => stack.unmount());
	// A part the focus can go to: shown or not (a hidden bell, the phone layout's status bar, has no boxes).
	const focused: string[] = [];
	class El { name: string; shown: boolean; constructor(name: string, shown = true) { this.name = name; this.shown = shown; } isConnected = true; getClientRects() { return this.shown ? [{}] : []; } focus() { focused.push(this.name); } }
	let nextClose: El | null = new El("the next notice's Close"), hiddenBell = false;
	const g = globalThis as { document?: unknown; HTMLElement?: unknown };
	const was = { document: g.document, HTMLElement: g.HTMLElement };
	t.after(() => Object.assign(g, was));
	g.HTMLElement = El;
	g.document = {
		querySelector: (sel: string) => (sel === ".b-notices > .b-notice:not([hidden]) > .b-notice-close" ? nextClose : null),
		getElementById: (id: string) => (id === "chip-bell" ? new El(id, false) : new El(id, id !== "status-bell" || !hiddenBell)),
	};
	/** The card `id` as the component draws it: its own component's element. */
	const press = (id: NoticeId) => {
		const c = find(stack.render(), (e) => e.props.id === id);
		const drawn = (c.type as (p: unknown) => ReactNode)(c.props);
		(find(drawn, (e) => e.props["aria-label"] === CLOSE_LABEL).props.onClick as () => void)();
	};
	const open = (id: NoticeId) => find(stack.render(), (e) => e.props.id === id).props.open;
	press("phones-warn");
	assert.deepEqual([open("phones-warn"), ids().includes("phones-warn"), open("saved")], [false, false, true]);
	assert.deepEqual(focused, ["the next notice's Close"], "the focus goes to the next open notice's Close");
	// The last one: the bell; in the phone layout, where the status bar's bell does not show and the chip's count went with
	// the last notice, the stage.
	nextClose = null;
	press("relay-down");
	assert.deepEqual(focused.at(-1), "status-bell");
	hiddenBell = true;
	press("saved");
	assert.deepEqual(focused.at(-1), "android-stage");
	assert.match(readFileSync(new URL("../src/components/android/Stage.tsx", import.meta.url), "utf8"), /<div id="android-stage" className="b-stage" tabIndex=\{-1\}>/, "the stage takes the focus (not by Tab)");
	uiPhonesWarn("These phones outgrow this computer");
	assert.equal(open("phones-warn"), false, "the same cause stays closed");
	uiPhonesWarn(null);
	uiPhonesWarn("These phones outgrow this computer");
	assert.equal(open("phones-warn"), true);
});

test("bell: the count is the notices open; a press shows or hides the stack", async (t) => {
	t.after(reset);
	reset();
	const StatusBar = await component("StatusBar"), Notices = await component("Notices");
	const bar = runHooks(StatusBar, {}), stack = runHooks(Notices, {});
	t.after(() => (bar.unmount(), stack.unmount()));
	const bell = () => byId(bar.render(), "status-bell");
	const count = () => findAll(bell(), (e) => e.props.className === "b-bell-n").map((e) => e.props.children);
	const hidden = () => find(stack.render(), (e) => e.props.className === "b-notices").props.hidden;
	assert.deepEqual([bell().props["aria-label"], count()], [bellLabel(0), []]);
	all();
	assert.deepEqual([bell().props["aria-label"], count()], [bellLabel(5), [5]]);
	assert.match(bellLabel(5), /5/);
	assert.deepEqual([bell().props["aria-pressed"], hidden()], [true, false]);
	(bell().props.onClick as () => void)();
	assert.deepEqual([bell().props["aria-pressed"], hidden(), count()], [false, true, [5]]);
	// The phone layout has no status bar: the chip's count is its bell (TopBar.tsx), so the hold stays across a crossing.
	androidUi.set({ layout: "stack" });
	assert.equal(hidden(), true);
	androidUi.set({ layout: "wide" });
	(bell().props.onClick as () => void)();
	assert.equal(hidden(), false);
	uiSaved(null);
	assert.deepEqual(count(), [4]);
});

test("bell: a notice whose cause comes after a press shows; the ones open at the press stay behind the bell", async (t) => {
	t.after(reset);
	reset();
	const StatusBar = await component("StatusBar"), Notices = await component("Notices");
	const bar = runHooks(StatusBar, {}), stack = runHooks(Notices, {});
	t.after(() => (bar.unmount(), stack.unmount()));
	const ring = () => (byId(bar.render(), "status-bell").props.onClick as () => void)();
	const pressed = () => byId(bar.render(), "status-bell").props["aria-pressed"];
	const hidden = () => find(stack.render(), (e) => e.props.className === "b-notices").props.hidden;
	const open = (id: NoticeId) => find(stack.render(), (e) => e.props.id === id).props.open;
	// A press with nothing open hides nothing: a failed start's card shows.
	ring();
	uiError("Android did not start", "made-up reason");
	assert.deepEqual([hidden(), open("android-error")], [false, true], "nothing to hold at the press");
	// Open at the press: behind the bell. A failed start after it shows the stack with its card alone.
	androidUi.set({ error: null });
	uiPhonesWarn("These phones outgrow this computer");
	ring();
	assert.deepEqual([pressed(), hidden(), open("phones-warn")], [false, true, false]);
	uiError("Android did not start", "made-up reason");
	assert.deepEqual([hidden(), open("android-error"), open("phones-warn")], [false, true, false], "the new one shows, the one open at the press stays behind the bell");
	// Its cause changed: it comes again, as after Close.
	uiPhonesWarn("These phones outgrow this computer, made-up other words");
	assert.equal(open("phones-warn"), true);
	// A press holds every open one; the next shows them.
	ring();
	assert.deepEqual([pressed(), hidden(), open("android-error"), open("phones-warn")], [false, true, false, false]);
	ring();
	assert.deepEqual([pressed(), hidden(), open("android-error"), open("phones-warn")], [true, false, true, true]);
});

test("bell: a press while any notice shows holds every open one; pressed while the stack shows, the chip's count too", async (t) => {
	t.after(reset);
	reset();
	const StatusBar = await component("StatusBar"), TopBar = await component("TopBar"), Notices = await component("Notices");
	const bar = runHooks(StatusBar, {}), top = runHooks(TopBar, {}), stack = runHooks(Notices, {});
	t.after(() => (bar.unmount(), top.unmount(), stack.unmount()));
	const ring = () => (byId(bar.render(), "status-bell").props.onClick as () => void)();
	const pressed = () => [byId(bar.render(), "status-bell").props["aria-pressed"], byId(top.render(), "chip-bell").props["aria-pressed"]];
	const hidden = () => find(stack.render(), (e) => e.props.className === "b-notices").props.hidden;
	const open = (id: NoticeId) => find(stack.render(), (e) => e.props.id === id).props.open;
	uiPhonesWarn("These phones outgrow this computer");
	ring();
	assert.deepEqual([pressed(), hidden()], [[false, false], true]);
	// A newer one shows while the first stays behind the bell: the stack shows, so the bell is pressed.
	uiError("Android did not start", "made-up reason");
	assert.deepEqual([pressed(), hidden(), open("android-error"), open("phones-warn")], [[true, true], false, true, false]);
	// A press then hides all, not the held one too.
	ring();
	assert.deepEqual([pressed(), hidden(), open("android-error"), open("phones-warn")], [[false, false], true, false, false]);
	ring();
	assert.deepEqual([pressed(), hidden(), open("android-error"), open("phones-warn")], [[true, true], false, true, true]);
});

const read = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const rule = (sel: string) => new RegExp(`\\n${sel.replace(/[.[\]()]/g, "\\$&")} \\{([^}]*)\\}`).exec(read("bench.css"))?.[1] ?? "";

test("notices: the wide layout's stack is at the stage's bottom right, over the key pill and the legal line", () => {
	assert.match(read("components/android/Stage.tsx"), /<Notices \/>/);
	assert.ok(!read("components/android/Page.tsx").includes("<Notes"));
	const wide = rule("#android .b-notices");
	for (const d of ["position: absolute;", "right: 12px;", "bottom: calc(var(--nav-h) + var(--legal-h) + var(--stage-pad));",
		"max-height: calc(100% - 12px - var(--nav-h) - var(--legal-h) - var(--stage-pad));"]) assert.ok(wide.includes(d), d);
	// While a file drag shows the drop targets, a notice lets the drag through to the target under it.
	assert.ok(rule("#android .b-stage:has(> .b-drops) .b-notice").includes("pointer-events: none;"));
	// Before Start the key pill is not drawn, so the stack keeps to the stage's foot and never rises over Start.
	assert.equal(read("bench.css").match(/#android \.b-nav\[data-landing\] \{ visibility: hidden; \}/)?.length, 1);
	const landing = rule('#android[data-layout="wide"][data-phase="landing"] .b-notices');
	for (const d of ["bottom: 12px;", "max-height: calc(100% - 24px);"]) assert.ok(landing.includes(d), d);
});

test("notices: the stacked layout's stack is in the flow before the phone and Start, never over the stage", () => {
	const stacked = rule('#android[data-layout="stack"] .b-notices');
	// In the flow: no position of its own, so its offsets do nothing; a bounded height leaves the phone its room, half the
	// stage, so a card shows whole over an open sheet too (the stage is then the window less the sheet's half).
	for (const d of ["position: static;", "order: -1;", "flex: none;", "max-height: 50%;"]) assert.ok(stacked.includes(d), d);
	// Drawn first (order -1) but after the phone in the document, so Tab reaches the AI's Stop before the notices.
	const stage = read("components/android/Stage.tsx");
	assert.ok(stage.indexOf("<Notices />") > stage.indexOf("<Phone />") && stage.indexOf("<Notices />") < stage.indexOf('<nav className="b-nav"'), "after the phone, before the keys");
	// Start is the phone's part (StartBlock.tsx, in its screen), so what comes before the phone comes before Start.
	assert.match(read("components/android/Phone.tsx"), /<StartBlock\b/);
});

test("notices: the toast is below the top bar", () => {
	// Placed in the stage's row, which starts where the top bar ends.
	for (const d of ["position: absolute;", "grid-area: stage;", "top: 8px;"]) assert.ok(rule("#android .toast").includes(d), d);
	// While the AI's strip has its band over the phone, under it (the band is 56 px from #left's top), clear of Stop.
	assert.ok(rule("#android:has(#left[data-band]:not(:fullscreen)) .toast").includes("top: calc(var(--stage-pad) + 64px);"));
});
