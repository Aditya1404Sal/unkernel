// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's UI store (src/android-ui.ts) without a DOM: the CPU question (askCpus: one at a
// time; answerCpus), the toast (uiToast: how long each kind shows, a newer one replacing it; uiPhonePress), the theme's
// listener (onTheme: only on a change), the status lines (uiStatus: one copy into the store a frame), the layout
// (setLayout: wide or stacked, set only on a change; the load opens Phones on a wide page) and the running panel's state
// (setNet, setRunningSince), what holds a reload (reloadWith: a save, a loaded file, a share that sends; the tab's own
// start mark), the tab's phone (uiTab, uiPhoneNumber), what the circle's Delete removes (uiDeletes), a file
// drag's targets over the stage (uiDrop: only while a phone runs; the portal is never opened by one), the
// Files fields (uiFiles: opening Files closes More), the relay (uiRelay, uiRelayStored, uiRelayChosen,
// relayPending, relayUseOf), About at an element (openAboutAt) and the busy tiles' progress and labels (uiApkBusy,
// uiSaveProgress, apkLabel, saveLabel, barAria), Save and switch (switchFlow, cancelSwitch, switchNow, switchView), the Debug panel's
// state (uiDebugOpen, uiCrashes and the badge, uiPhoneDebug per phone, debugOff, crashGroups), the AI state per
// phone (uiAgent, uiAgentStep: the last steps, newest first; agentOf), the AI panel (uiAgentPanel, agentOff, the tile's
// marks, the switch, the link's field and Copy, the panel and the steps drawn), the saved-phones drawer's (uiPhonesOpen: it, Debug and the AI panel
// take turns in the side column; its rows and toast), the workbench's one record of what is open (bench: uiPanel, uiBottom,
// a crossing, the load, the notices' closes), with Node's mock timers for the clock (and the frame: a timer where there
// are no frames).
//
//   node --test web/test/android-ui.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
	STAY_MS, TOAST_MS, androidUi, answerCpus, answerReceiveRunning, answerShare, askCpus, askReceiveRunning, askShare, filesApi, filesOff, filesPicked, openRelayGuide, relayGuideBack, relayBackShown,
	relayPending, relayUseOf, setFilesApi, shareRuns,
	uiDrop, uiFiles, uiHumanAsks, uiOldSave, uiPortal, uiReceive, uiUnreadable, uiRelay, uiRelayChosen, uiRelayStored, uiShare, onTheme, setCircle, setHas1440, setLayout, setNet, setPhase, setDownloadTotal, setRes, setRunningSince, reloadWith, uiLoad,
	uiPhonePress, uiPhonesWarn, uiSaving, uiStatus, uiToast, writesSaved, type FilesApi, type PortalUi,
} from "../src/android-ui.ts";
import { answerSaveName, checkSaveName, newSaveName, openSaveName, saveNameOk, typeSaveName, uiSaveName, uiTabName } from "../src/android-ui.ts";
import { adbPortShown } from "../src/android-adb.ts";
import { noticesOf, uiBell } from "../src/notices.ts";
import { adbConnectCommand } from "../src/wasmdroid-text.ts";
import { OURS, relayFor, relayRow, type RelayAt, type RelayChoice, type RelayUse } from "../src/wasmdroid-relay.ts";
import { SAVE_HOLDS, SHARE_HOLDS } from "../src/wasmdroid-text.ts";
import type { TermApi } from "../src/android-term.ts";
import { TERM_NONE, hideTerm, setTermApi, showTerm, termOff, termStartNeeded, uiTerm } from "../src/android-ui.ts";
import { openMore, panelShown } from "../src/android-ui.ts";
import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadTsx } from "./load-tsx.ts";
import { byId, runHooks } from "./run-hooks.ts";
import { AI_COPY_REFUSED, COPIED_LABEL, COPY_LABEL } from "../src/wasmdroid-text.ts";
import { SWITCH_DROPS, chooseAndroid, pickAndroid, switchOff, uiAndroid } from "../src/android-ui.ts";
import { apkLabel, barAria, saveLabel, uiApkBusy, uiSaveProgress } from "../src/android-ui.ts";
import { cancelSwitch, switchFlow, switchNow, switchView, type SwitchProgress, type SwitchSeams } from "../src/android-ui.ts";
import type { PrefetchOutcome } from "../src/android-prefetch-version.ts";
import { ANDROID_KEY, type AndroidVersion } from "../src/android-versions.ts";
import { CPUS_KEY } from "../src/android-manifest.ts";
import { RES_KEY } from "../src/wasmdroid.ts";
import {
	CRASH_ROWS_MAX, PHONE_DEBUG_NONE, crashGroups, debugOff, debugShown, phoneDebugOf, uiCrashes, uiDebugOpen, uiPhoneDebug, type AndroidUi, type CrashKind,
	type CrashRow, type DebugUi,
} from "../src/android-ui.ts";
import { uiDeletes, uiPhoneNumber, uiTab } from "../src/android-ui.ts";
import { AGENT_NONE, AGENT_STEPS_MAX, REASON_CHARS, STEP_CHARS, agentOf, uiAgent, uiAgentStep, type AgentPanelUi } from "../src/android-ui.ts";
import { lanShown, uiLan } from "../src/android-ui.ts";
import { NEW_PICK_KEY, phonesAtPhone, pickCpus, pickNewPhone, renameTabPhone, stageContinues, takeNewPick, uiCpus } from "../src/android-ui.ts";
import { KIND_KEY } from "../src/wasmdroid-kind.ts";
import { startLabel } from "../src/wasmdroid-text.ts";
import { PHONES_TOAST_MS, answerOpenAsk, phonesApi, phonesShown, setPhonesApi, uiOpenAsk, uiPhones, uiPhonesOpen, uiPhonesToast, type PhonesApi } from "../src/android-ui.ts";
import {
	agentCopy, agentDot, agentOff, agentSwitch, agentTile, linkField, linkShown, setAgentApi, setAgentLinkApi, uiAgentHuman, uiAgentLink, uiAgentPanel, firstOpen, panelLink, uiAgentRelay, type AgentUi,
} from "../src/android-ui.ts";
import { AI_LINK_NOTE, AI_MARKS, AI_NET, AI_SEES_TEXT, LINK_ROWS, SESSION_ROWS, agentTileLabel } from "../src/wasmdroid-text.ts";
import type { AgentLink, LinkUi } from "../src/agent-link.ts";

/** A side panel shows. */
const sideOpen = (s: AndroidUi) => panelShown(s) !== null;
/** The AI panel shows. */
const agentShown = (s: AndroidUi) => s.bench.panel === "ai" && !agentOff(s);

import {
	crashTabShown, filesShown, noticeCause, termShown, uiBottom, uiBottomToggle, uiError, uiFresh, uiLastStopped, uiNoticeClose, uiPalette, uiPanel, uiPanelToggle,
	RANGES_NONE, type BenchUi, type NoticeId,
} from "../src/android-ui.ts";

/** The workbench as the store makes it: nothing open, the bottom panel closed on Logcat. */
const BENCH_START: BenchUi = { panel: null, bottom: "logcat", bottomOpen: false, side: "overlay", panelW: null, bottomH: null, ranges: RANGES_NONE, bell: [], closed: [], palette: null, power: false };
const resetBench = () => {
	setTermApi(null);
	androidUi.set({ bench: BENCH_START, layout: "stack", runningSince: null, ended: false, term: TERM_NONE, receive: null, phase: "landing", debug: DEBUG_START, agent: AGENT_START });
};
const panelOf = () => androidUi.get().bench.panel;

test("askCpus: the question opens in the store; answerCpus answers it and closes it; a second question answers the first no", async () => {
	const first = askCpus("Android restarts from its home screen with 8 CPUs.", 8);
	assert.deepEqual([androidUi.get().cpuAsk?.n, androidUi.get().cpuAsk?.text], [8, "Android restarts from its home screen with 8 CPUs."]);
	const second = askCpus("Android restarts from its home screen with 4 CPUs.", 4);
	assert.equal(await first, false, "the first one: no");
	assert.equal(androidUi.get().cpuAsk?.n, 4, "the second one is open");
	answerCpus(true);
	assert.equal(await second, true);
	assert.equal(androidUi.get().cpuAsk, null, "closed");
	answerCpus(false);
	assert.equal(androidUi.get().cpuAsk, null, "an answer with no question open does nothing");
	const third = askCpus("x", 8);
	answerCpus(false);
	assert.equal(await third, false, "Cancel");
});

test("uiToast: a toast goes after TOAST_MS, one that stays after STAY_MS, a stage (progress) only with the next toast", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	uiToast({ msg: "Disk synced" });
	assert.deepEqual(androidUi.get().toast, { msg: "Disk synced" });
	t.mock.timers.tick(TOAST_MS - 1);
	assert.equal(androidUi.get().toast?.msg, "Disk synced");
	t.mock.timers.tick(1);
	assert.equal(androidUi.get().toast, null, "gone after TOAST_MS");
	uiToast({ msg: "Installed and opened: ws.xsoh.etar", stay: true });
	t.mock.timers.tick(TOAST_MS);
	assert.equal(androidUi.get().toast?.msg, "Installed and opened: ws.xsoh.etar", "stays past TOAST_MS");
	t.mock.timers.tick(STAY_MS - TOAST_MS);
	assert.equal(androidUi.get().toast, null, "gone after STAY_MS");
	uiToast({ msg: "Saving: hashing 267.0 MiB", progress: true });
	t.mock.timers.tick(10 * STAY_MS);
	assert.equal(androidUi.get().toast?.msg, "Saving: hashing 267.0 MiB", "a stage stays");
	uiToast({ msg: "Saved: the three files are in your downloads", stay: true });
	assert.equal(androidUi.get().toast?.msg, "Saved: the three files are in your downloads", "the next toast replaces it");
	t.mock.timers.tick(STAY_MS);
	assert.equal(androidUi.get().toast, null);
});

test("uiToast: a toast's timer never takes away a newer toast", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	uiToast({ msg: "a" });
	t.mock.timers.tick(TOAST_MS - 100);
	uiToast({ msg: "b", stay: true });
	t.mock.timers.tick(200);
	assert.equal(androidUi.get().toast?.msg, "b", "a's time is up, b stays");
	uiToast({ msg: "b", stay: true });
	t.mock.timers.tick(STAY_MS - 1);
	assert.equal(androidUi.get().toast?.msg, "b", "the same text again starts its time again");
	t.mock.timers.tick(1);
	assert.equal(androidUi.get().toast, null);
});

test("uiPhonePress: a press on the phone takes a toast away, but not a stage of a Save", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	uiToast({ msg: "Installed and opened: ws.xsoh.etar", stay: true });
	uiPhonePress();
	assert.equal(androidUi.get().toast, null);
	uiToast({ msg: "Android is not ready yet" });
	uiPhonePress();
	assert.equal(androidUi.get().toast, null);
	uiToast({ msg: "Saving: compressing the data disk", progress: true });
	uiPhonePress();
	assert.equal(androidUi.get().toast?.msg, "Saving: compressing the data disk");
	uiPhonePress();
	uiToast({ msg: "x" });
	t.mock.timers.tick(TOAST_MS);
	assert.equal(androidUi.get().toast, null, "no press, no toast: nothing breaks");
	uiPhonePress();
});

test("onTheme: called on a change of the theme the page shows, not on other changes of the store", () => {
	androidUi.set({ theme: "dark" });
	const seen: string[] = [];
	onTheme((shown) => seen.push(shown));
	androidUi.set({ advanced: true });
	androidUi.set({ theme: "dark" });
	assert.deepEqual(seen, [], "no change of the theme");
	androidUi.set({ theme: "light" });
	androidUi.set({ advanced: false });
	androidUi.set({ theme: "light" });
	androidUi.set({ theme: "dark" });
	assert.deepEqual(seen, ["light", "dark"]);
});

test("onTheme: called on a change of the Look choice too, with the same theme shown (the look line names the choice)", () => {
	androidUi.set({ theme: "dark", look: "auto" });
	const seen: string[] = [];
	onTheme((shown) => seen.push(shown));
	androidUi.set({ look: "dark" });
	androidUi.set({ look: "dark" });
	androidUi.set({ look: "auto" });
	assert.deepEqual(seen, ["dark", "dark"]);
});

test("uiStatus: lines written in a row reach the store once, at the next frame, as a copy of the last state", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const sets: Array<Record<string, string>> = [];
	const off = androidUi.subscribe(() => {
		const s = androidUi.get().status;
		if (sets.at(-1) !== s) sets.push(s);
	});
	const state: Record<string, string> = { stage: "restoring: 4 CPUs" };
	uiStatus(state);
	for (let i = 1; i <= 54; i++) {
		state.snapshot = `${i * 32}.0 MiB decoded`;
		uiStatus(state);
	}
	assert.deepEqual(sets, [], "nothing before the frame");
	t.mock.timers.tick(16);
	assert.equal(sets.length, 1, "one copy");
	assert.deepEqual(sets[0], { stage: "restoring: 4 CPUs", snapshot: "1728.0 MiB decoded" });
	assert.notEqual(sets[0], state, "a copy, not android.ts's record");
	state.stage = "restored";
	assert.equal(androidUi.get().status.stage, "restoring: 4 CPUs", "the copy does not change with the record");
	uiStatus(state);
	t.mock.timers.tick(16);
	assert.equal(sets.length, 2);
	assert.equal(androidUi.get().status.stage, "restored");
	off();
});

test("the landing's state: circle, resolution and phase; has1440 is false until set", () => {
	assert.deepEqual([androidUi.get().phase, androidUi.get().res, androidUi.get().has1440, androidUi.get().circle], ["landing", "1080", false, { kind: "checking" }]);
	setCircle({ kind: "downloading", got: 1, total: 2 });
	assert.deepEqual(androidUi.get().circle, { kind: "downloading", got: 1, total: 2 });
	setRes("1440");
	assert.equal(androidUi.get().res, "1440");
	setHas1440(true);
	assert.equal(androidUi.get().has1440, true);
	setPhase("phone");
	assert.equal(androidUi.get().phase, "phone", "the landing words are shown only in the landing phase");
});

test("setLayout: the layout rule's choice in the store; a call with the same choice notifies no one", (t) => {
	t.after(resetBench);
	const S = { w: 1080, h: 1920 };
	assert.deepEqual([androidUi.get().layout, androidUi.get().bench.side], ["stack", "overlay"], "stacked until the page is measured");
	setLayout({ w: 1440, h: 900 }, S);
	assert.deepEqual([androidUi.get().layout, androidUi.get().bench.side], ["wide", "push"]);
	let calls = 0;
	const off = androidUi.subscribe(() => calls++);
	setLayout({ w: 1440, h: 900 }, S);
	setLayout({ w: 1600, h: 900 }, S);
	assert.equal(calls, 0, "the same choice from the same or another window");
	setLayout({ w: 1000, h: 1400 }, S);
	assert.deepEqual([androidUi.get().layout, androidUi.get().bench.side, calls], ["wide", "overlay", 1], "a tall, narrow window: the side panel lays over");
	setLayout({ w: 880, h: 800 }, S);
	assert.deepEqual(androidUi.get().layout, "stack");
	assert.equal(calls, 2);
	setLayout({ w: 880, h: 800 }, S);
	assert.equal(calls, 2);
	off();
});

const goneCard = () => ({ choice: { kind: "gone" as const, old: "v1" }, here: false, note: null });
/** The landing with no cards and nothing open, on `layout`. */
const landing = (layout: "wide" | "stack") => {
	resetBench();
	androidUi.set({ layout, oldSave: null, unreadableSave: null, humanAsks: false });
};

test("the phone layout: a landing card that appears opens Phones, once", (t) => {
	t.after(() => landing("stack"));
	const cards: Array<[string, () => void]> = [
		["joining", () => uiReceive({ stage: "joining" })],
		["words", () => uiReceive({ stage: "words", words: ["a", "b"] })],
		["ended link", () => uiReceive({ stage: "ended", text: "x" })],
		["old save", () => uiOldSave(goneCard())],
		["unreadable save", () => uiUnreadable({ release: null, made: null })],
	];
	for (const [name, appear] of cards) {
		landing("stack");
		appear();
		assert.equal(panelOf(), "phones", name);
	}
	// The same card's next states leave a closed sheet closed.
	landing("stack");
	uiReceive({ stage: "joining" });
	uiPhonesOpen(false);
	uiReceive({ stage: "words", words: ["a", "b"] });
	uiReceive({ stage: "ended", text: "x" });
	assert.equal(panelOf(), null, "a later stage of the receive");
	const old = goneCard();
	uiOldSave(old);
	uiPhonesOpen(false);
	uiOldSave({ ...old, note: "why" });
	assert.equal(panelOf(), null, "the old save's note");
	// A receive hides the old-save card and puts it back.
	const back = androidUi.get().oldSave;
	uiOldSave(null);
	uiOldSave(back);
	assert.equal(panelOf(), null, "the card put back");
	// The next new card opens it again.
	uiReceive(null);
	uiReceive({ stage: "joining" });
	assert.equal(panelOf(), "phones", "a new receive");
});

test("the phone layout: a card that comes while the human check asks opens Phones after it", (t) => {
	t.after(() => landing("stack"));
	landing("stack");
	androidUi.set({ humanAsks: true });
	uiOldSave(goneCard());
	assert.equal(panelOf(), null, "the check keeps the screen");
	uiHumanAsks(false);
	assert.equal(panelOf(), "phones");
});

test("the wide layout, and the running phone: a card leaves the panel as it was", (t) => {
	t.after(() => landing("stack"));
	for (const panel of [null, "settings"] as const) {
		landing("wide");
		androidUi.set({ bench: { ...BENCH_START, panel } });
		uiReceive({ stage: "joining" });
		uiOldSave(goneCard());
		uiUnreadable({ release: null, made: null });
		assert.equal(panelOf(), panel);
	}
	landing("stack");
	androidUi.set({ phase: "phone" });
	uiOldSave(goneCard());
	assert.equal(panelOf(), null, "no card after Start");
});

test("setNet and setRunningSince: unknown (null) until set; each set stores its value and notifies once", () => {
	assert.deepEqual([androidUi.get().net, androidUi.get().runningSince], [null, null]);
	let calls = 0;
	const off = androidUi.subscribe(() => calls++);
	setNet("on");
	assert.equal(androidUi.get().net, "on");
	assert.equal(calls, 1);
	setRunningSince(5);
	assert.equal(androidUi.get().runningSince, 5);
	assert.equal(calls, 2);
	setNet(null);
	setRunningSince(null);
	assert.deepEqual([androidUi.get().net, androidUi.get().runningSince], [null, null], "unknown again, stopped");
	off();
});

test("setDownloadTotal: unknown (null) until set; stores its value", () => {
	assert.equal(androidUi.get().downloadTotal, null);
	setDownloadTotal(5);
	assert.equal(androidUi.get().downloadTotal, 5);
	setDownloadTotal(null);
	assert.equal(androidUi.get().downloadTotal, null);
});

test("reloadWith: while a save runs or a file loads, it reloads nothing and says to wait", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const reloads: string[] = [];
	Object.defineProperty(globalThis, "sessionStorage", { configurable: true, get: () => (reloads.push("touched"), undefined) });
	t.after(() => void delete (globalThis as { sessionStorage?: unknown }).sessionStorage);
	for (const busy of [() => uiSaving(true), () => uiLoad({ loading: true })]) {
		androidUi.set({ saving: false, loading: false, noStorage: false, toast: null });
		busy();
		assert.equal(writesSaved(), true);
		reloadWith("restart");
		assert.deepEqual(androidUi.get().toast, { msg: SAVE_HOLDS, stay: true });
		assert.equal(androidUi.get().noStorage, false);
		assert.deepEqual(reloads, [], "the flags' storage is not touched");
	}
	androidUi.set({ saving: false, loading: false, toast: null });
	assert.equal(writesSaved(), false);
});

/** `globalThis[name]` as `value` for one test; the property as it was afterwards. */
function stubGlobal(t: { after(f: () => void): void }, name: string, value: unknown) {
	const was = Object.getOwnPropertyDescriptor(globalThis, name);
	Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
	t.after(() => (was ? Object.defineProperty(globalThis, name, was) : void delete (globalThis as Record<string, unknown>)[name]));
}

test("reloadWith toasts SHARE_HOLDS and does not reload while a share sends; it reloads after `sent`", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const flags: string[] = [], reloads: string[] = [];
	stubGlobal(t, "sessionStorage", { setItem: (k: string, v: string) => flags.push(`${k}=${v}`) });
	stubGlobal(t, "localStorage", { removeItem: () => {} });
	stubGlobal(t, "location", { reload: () => reloads.push("reload") });
	t.after(() => androidUi.set({ share: null, toast: null, noStorage: false }));
	androidUi.set({ saving: false, loading: false, receive: null, noStorage: false });
	const sends: Parameters<typeof uiShare>[0][] = [
		{ stage: "saving" }, { stage: "waiting", link: "l", until: 1 }, { stage: "joined" }, { stage: "words", words: ["a", "b"], ready: true },
		{ stage: "sending", n: 1, total: 2, via: "direct" },
	];
	for (const s of sends) {
		androidUi.set({ toast: null });
		uiShare(s);
		assert.equal(writesSaved(), false, "a share writes no saved phone");
		reloadWith("restart");
		assert.deepEqual(androidUi.get().toast, { msg: SHARE_HOLDS, stay: true }, s?.stage);
		assert.deepEqual([flags, reloads], [[], []], "no flag kept, no reload");
	}
	// A save that runs beside it says SAVE_HOLDS.
	uiSaving(true);
	reloadWith("restart");
	assert.equal(androidUi.get().toast?.msg, SAVE_HOLDS);
	uiSaving(false);
	androidUi.set({ toast: null });
	uiShare({ stage: "sent", bytes: 2, ms: 1 });
	reloadWith("restart");
	assert.equal(androidUi.get().toast, null);
	assert.deepEqual([flags, reloads], [["wasmdroid.next=restart"], ["reload"]], "the flag, then the reload");
	assert.equal(androidUi.get().noStorage, false);
});

test("askShare: answerShare resolves and closes it; a second question answers the first no", async () => {
	const first = askShare();
	assert.ok(androidUi.get().shareAsk);
	const second = askShare();
	assert.equal(await first, false);
	answerShare(true);
	assert.equal(await second, true);
	assert.equal(androidUi.get().shareAsk, null);
	answerShare(false);
	assert.equal(androidUi.get().shareAsk, null, "an answer with no question open does nothing");
});

test("askReceiveRunning: download, nosave and null; a second question answers the first null", async () => {
	for (const a of ["download", "nosave", null] as const) {
		const p = askReceiveRunning();
		answerReceiveRunning(a);
		assert.equal(await p, a);
		assert.equal(androidUi.get().receiveAsk, null);
	}
	const first = askReceiveRunning();
	const second = askReceiveRunning();
	assert.equal(await first, null);
	answerReceiveRunning("nosave");
	assert.equal(await second, "nosave");
});

test("writesSaved: a receive in joining, words or receiving holds the saved phone; an ended one and a share do not", (t) => {
	t.after(() => androidUi.set({ share: null, receive: null, saving: false, loading: false }));
	androidUi.set({ saving: false, loading: false, share: null });
	const live: Parameters<typeof uiReceive>[0][] = [{ stage: "joining" }, { stage: "words", words: ["a", "b"] }, { stage: "receiving", n: 1, total: 2, via: "direct" }];
	for (const r of live) {
		uiReceive(r);
		assert.equal(writesSaved(), true, r?.stage);
	}
	uiReceive({ stage: "ended", text: "x" });
	assert.equal(writesSaved(), false);
	uiReceive(null);
	uiShare({ stage: "sending", n: 1, total: 2, via: "relay" });
	assert.equal(writesSaved(), false, "Off is never held by a share");
});

test("shareRuns: true while a share saves, waits, shows words or sends; false once sent or ended", () => {
	const runs: Array<[Parameters<typeof uiShare>[0], boolean]> = [
		[null, false],
		[{ stage: "saving" }, true],
		[{ stage: "waiting", link: "l", until: 1 }, true],
		[{ stage: "joined" }, true],
		[{ stage: "words", words: ["a", "b"], ready: false }, true],
		[{ stage: "sending", n: 1, total: 2, via: "direct" }, true],
		[{ stage: "sent", bytes: 1, ms: 1 }, false],
		[{ stage: "ended", text: "x" }, false],
	];
	for (const [s, want] of runs) {
		uiShare(s);
		assert.equal(shareRuns(), want, String(s?.stage));
	}
	uiShare(null);
});

test("the files fields: the portal closed, no HUD, Files shut with Download open in it and DCIM closed, no list or folders read, no tile label, no Save or zip running, no files API", () => {
	const s = androidUi.get();
	assert.deepEqual(
		[s.portal, s.hud, filesShown(s), s.filesTab, s.filesDcimOpen, s.filesList, s.filesFolders, s.filesTile, s.filesSaving, s.filesZip, filesApi()],
		[{ kind: "closed" }, null, false, "Download", false, null, null, null, null, null, null],
	);
	const api: FilesApi = { take() {}, cancel() {}, list() {}, refresh() {}, save() {}, saveAll() {}, openDownloads() {} };
	setFilesApi(api);
	assert.equal(filesApi(), api);
});

test("filesOff: Files' controls (the tiles, the tabs, Save and Save all) are off with no phone running, after the session ended and while a save runs", () => {
	const base = androidUi.get();
	const on = { ...base, runningSince: 1, ended: false, saving: false };
	assert.equal(filesOff(on), false);
	assert.equal(filesOff({ ...on, runningSince: null }), true);
	assert.equal(filesOff({ ...on, ended: true }), true);
	assert.equal(filesOff({ ...on, saving: true }), true);
});

test("filesPicked: the chosen files go in; the stacked page's Files sheet closes, the wide page's Get files panel stays", () => {
	const took: Array<[string[], number, string]> = [];
	const was = filesApi();
	setFilesApi({ take: (fs, folders, via) => void took.push([fs.map((f) => f.name), folders, via]), cancel() {}, list() {}, refresh() {}, save() {}, saveAll() {}, openDownloads() {} });
	try {
		const S = { w: 1080, h: 1920 };
		setLayout({ w: 1440, h: 900 }, S);
		assert.equal(androidUi.get().layout, "wide");
		uiFiles({ filesOpen: true });
		filesPicked([new File(["a"], "a.txt")]);
		assert.equal(filesShown(androidUi.get()), true, "the wide panel stays open");
		setLayout({ w: 500, h: 900 }, S);
		assert.equal(androidUi.get().layout, "stack");
		uiFiles({ filesOpen: true });
		filesPicked([new File(["b"], "b.txt")]);
		assert.equal(filesShown(androidUi.get()), false, "the sheet closes");
		filesPicked([]);
		assert.deepEqual(took, [[["a.txt"], 0, "pick"], [["b.txt"], 0, "pick"]], "no take for an empty pick");
	} finally {
		if (was) setFilesApi(was);
		uiFiles({ filesOpen: false });
	}
});

test("uiDrop: a file drag shows the stage's targets only while a phone runs, its session goes on and no save runs; the portal stays closed", () => {
	const was = androidUi.get();
	const both = { targets: ["install", "download"], at: null } as const;
	try {
		androidUi.set({ runningSince: null, ended: false, saving: false, portal: { kind: "closed" }, drop: null });
		uiDrop(both);
		assert.equal(androidUi.get().drop, null, "before Start: none, so a drop goes to today's default");
		androidUi.set({ runningSince: 1 });
		uiDrop(both);
		assert.deepEqual(androidUi.get().drop, both);
		uiDrop({ ...both, at: "install" });
		assert.deepEqual(androidUi.get().drop, { ...both, at: "install" }, "the target under the pointer");
		let calls = 0;
		const off = androidUi.subscribe(() => calls++);
		uiDrop({ targets: ["install", "download"], at: "install" });
		assert.equal(calls, 0, "the same drag notifies no one");
		off();
		uiDrop(null);
		assert.equal(androidUi.get().drop, null, "the drag left or ended");
		for (const layout of ["wide", "stack"] as const) {
			androidUi.set({ layout });
			uiDrop(both);
			assert.deepEqual(androidUi.get().drop, both, `${layout}: the stage is there in both layouts`);
			uiDrop(null);
		}
		for (const s of [{ ended: true }, { saving: true }]) {
			androidUi.set({ ended: false, saving: false, ...s });
			uiDrop(both);
			assert.equal(androidUi.get().drop, null, `${JSON.stringify(s)}: a drop would be refused`);
		}
		assert.deepEqual(androidUi.get().portal, { kind: "closed" }, "no drag opens the portal");
	} finally {
		androidUi.set({ runningSince: was.runningSince, ended: was.ended, saving: was.saving, layout: was.layout, drop: null });
	}
});

test("setLayout: a crossing leaves a transfer's portal as it is", () => {
	const S = { w: 1080, h: 1920 };
	setLayout({ w: 1440, h: 900 }, S);
	const t: PortalUi = { kind: "in", step: "beam", name: "a.pdf", size: 10, i: 1, n: 1, got: 10, ring: false };
	uiPortal(t);
	setLayout({ w: 880, h: 800 }, S);
	assert.equal(androidUi.get().portal, t, "turned stacked: a transfer's portal stays");
	setLayout({ w: 1440, h: 900 }, S);
	assert.equal(androidUi.get().portal, t, "turned wide: it stays");
	uiPortal({ kind: "closed" });
});

test("uiFiles: opening Files closes More; its other fields leave More as it is", (t) => {
	t.after(resetBench);
	androidUi.set({ layout: "stack" });
	uiPanel("more");
	uiFiles({ filesTab: "Music", filesTile: "Sending 4%" });
	assert.deepEqual([panelOf(), androidUi.get().filesTab, androidUi.get().filesTile], ["more", "Music", "Sending 4%"]);
	uiFiles({ filesOpen: true });
	assert.deepEqual([panelOf(), filesShown(androidUi.get())], ["files", true]);
	uiPanel("more");
	uiFiles({ filesOpen: false });
	assert.deepEqual([panelOf(), filesShown(androidUi.get())], ["more", false], "closing Files leaves More");
	uiFiles({ filesTab: "Download", filesTile: null, filesList: { tab: "Download", state: "reading" }, filesSaving: "/storage/emulated/0/Download/a.pdf" });
	assert.deepEqual(androidUi.get().filesList, { tab: "Download", state: "reading" });
	assert.equal(androidUi.get().filesSaving, "/storage/emulated/0/Download/a.pdf");
	uiFiles({ filesList: null, filesSaving: null });
});

const AT: RelayAt = { param: null, builtIn: ["wss://wasmdroid.dev/wisp/"], pageHost: "wasmdroid.dev", open: false, local: false };
const OWN: RelayChoice = { kind: "own", url: "wss://relay.example.com/" };
const TYPED: RelayUse = { kind: "own", url: "wss://relay.example.com/", host: "relay.example.com", loopback: false, typed: true };
const SCRIPT_LINK = "ws://127.0.0.1:6001/";
const LINK_USE: RelayUse = { kind: "own", url: SCRIPT_LINK, host: "127.0.0.1:6001", loopback: true, typed: false };

/** The page's address and history while `f` runs (Node has neither): replaceState changes the address. */
function fakePage(href: string) {
	const page = { href, replaced: 0 };
	const during = (f: () => void) => {
		const g = globalThis as { location?: unknown; history?: unknown };
		const was = [g.location, g.history];
		g.location = { get href() { return page.href; } };
		g.history = { state: null, replaceState: (_s: unknown, _t: string, url: string) => { page.href = url; page.replaced++; } };
		try {
			f();
		} finally {
			[g.location, g.history] = was;
		}
	};
	return { page, during };
}

test("uiRelay and uiRelayStored: a stored choice that is not the relay in use is pending", () => {
	uiRelay({ kind: "ours" }, OURS, AT);
	assert.equal(relayPending(androidUi.get()), false);
	uiRelayStored(OWN);
	assert.equal(relayPending(androidUi.get()), true);
	uiRelayStored(OURS);
	assert.equal(relayPending(androidUi.get()), false);
});

test("relayPending: an own relay is the same choice only at the same address", () => {
	uiRelay(TYPED, OWN, AT);
	uiRelayStored({ kind: "own", url: "wss://relay.example.com/" });
	assert.equal(relayPending(androidUi.get()), false);
	uiRelayStored({ kind: "own", url: SCRIPT_LINK });
	assert.equal(relayPending(androidUi.get()), true);
	uiRelayStored(OURS);
	assert.equal(relayPending(androidUi.get()), true);
	assert.deepEqual(androidUi.get().relay?.use, TYPED, "the relay in use stays");
});

test("uiRelayChosen on the script's link: ?wisp= leaves the address, the choice is pending, and the reload runs it", () => {
	const { page, during } = fakePage(`https://wasmdroid.dev/?cpus=4&wisp=${SCRIPT_LINK}`);
	during(() => {
		uiRelay(LINK_USE, OURS, { ...AT, param: SCRIPT_LINK });
		assert.equal(relayPending(androidUi.get()), false);
		uiRelayChosen({ kind: "own", url: "wss://my.server/" });
	});
	assert.deepEqual([page.href, page.replaced], ["https://wasmdroid.dev/?cpus=4", 1]);
	const r = androidUi.get().relay!;
	assert.equal(r.at.param, null);
	assert.equal(relayPending(androidUi.get()), true);
	assert.deepEqual(relayRow(r.use, r.stored, r.at), { value: "own", text: "wss://my.server/", pending: true });
	// Restart reloads this address: relayFor with its ?wisp= (none now) and the stored choice.
	const next = relayFor({ ...r.at, param: new URL(page.href).searchParams.get("wisp"), choice: r.stored });
	assert.deepEqual(next.servers, ["wss://my.server/"]);
});

test("uiRelayChosen: wasmdroid's relay on a link visit with a saved relay before is pending too", () => {
	const { page, during } = fakePage(`https://wasmdroid.dev/?wisp=${SCRIPT_LINK}`);
	during(() => {
		uiRelay(LINK_USE, OWN, { ...AT, param: SCRIPT_LINK });
		uiRelayChosen(OURS);
	});
	assert.equal(page.href, "https://wasmdroid.dev/");
	const r = androidUi.get().relay!;
	assert.deepEqual(relayRow(r.use, r.stored, r.at), { value: "ours", text: "", pending: true });
});

test("uiRelayChosen on a plain visit (the notice's Use wasmdroid's relay, then Cancel): the address stays, the row shows ours", () => {
	const { page, during } = fakePage("https://wasmdroid.dev/?cpus=4");
	during(() => {
		uiRelay(TYPED, OWN, AT);
		uiRelayChosen(OURS);
	});
	assert.deepEqual([page.href, page.replaced], ["https://wasmdroid.dev/?cpus=4", 0]);
	const r = androidUi.get().relay!;
	assert.deepEqual(relayRow(r.use, r.stored, r.at), { value: "ours", text: "", pending: true });
});

test("uiRelayStored (another tab) leaves this visit's link in place: the row keeps the link's relay, nothing pending", () => {
	uiRelay(LINK_USE, OURS, { ...AT, param: SCRIPT_LINK });
	uiRelayStored(OWN);
	const r = androidUi.get().relay!;
	assert.equal(r.at.param, SCRIPT_LINK);
	assert.deepEqual(relayRow(r.use, r.stored, r.at), { value: "own", text: SCRIPT_LINK, pending: false });
});

test("relayUseOf: the relay android.ts set, whatever is stored after; before that, ours on a build that is no local run", () => {
	assert.deepEqual(relayUseOf({ ...androidUi.get(), relay: null }), { kind: "ours" });
	uiRelay(LINK_USE, OURS, { ...AT, param: SCRIPT_LINK });
	assert.deepEqual(relayUseOf(androidUi.get()), LINK_USE);
	uiRelayStored(OWN);
	assert.deepEqual(relayUseOf(androidUi.get()), LINK_USE, "a new choice applies at the next start");
});

test("uiRelayStored and uiRelayChosen before android.ts set the relay change nothing in the store, and nothing is pending", () => {
	androidUi.set({ relay: null });
	uiRelayStored(OWN);
	const { page, during } = fakePage(`https://wasmdroid.dev/?wisp=${SCRIPT_LINK}`);
	during(() => uiRelayChosen(OWN));
	assert.equal(androidUi.get().relay, null);
	assert.equal(relayPending(androidUi.get()), false);
	assert.equal(page.href, "https://wasmdroid.dev/", "the link still leaves the address");
});

test("openRelayGuide opens Internet at Your relay's steps (About and More close); its way back goes to About or Debug until another panel opens or Internet closes", (t) => {
	t.after(() => {
		resetBench();
		androidUi.set({ sheet: null, aboutAt: null, relayBack: null, relayPick: null, runningSince: null, term: TERM_NONE, layout: "stack" });
	});
	const at = () => { const s = androidUi.get(); return [s.sheet, s.aboutAt, s.bench.panel, s.relayBack, s.relayPick]; };
	androidUi.set({ layout: "stack", sheet: null, aboutAt: null });
	uiPanel("more");
	openRelayGuide();
	assert.deepEqual(at(), [null, null, "net", null, "relay"]);
	relayGuideBack();
	assert.deepEqual(at(), [null, null, "net", null, "relay"], "no way back: Internet stays");
	androidUi.set({ sheet: "about" });
	openRelayGuide();
	assert.deepEqual(at(), [null, null, "net", "about", "relay"], "About closes: the guide is the panel's");
	assert.equal(relayBackShown(androidUi.get()), "about");
	relayGuideBack();
	assert.deepEqual(at(), ["about", "about-relay", "net", null, "relay"], "back to About at its relay line");
	// From Debug's adb part: back to Debug (its link takes the focus, sheet-focus.ts).
	for (const layout of ["wide", "stack"] as const) {
		androidUi.set({ runningSince: 1, ended: false, term: { ...TERM_NONE, ready: true }, receive: null, bench: BENCH_START, layout, sheet: null, aboutAt: null });
		uiDebugOpen(true);
		openRelayGuide();
		assert.deepEqual(at(), [null, null, "net", "debug", "relay"], layout);
		relayGuideBack();
		assert.deepEqual(at(), [null, null, "debug", null, "relay"], `${layout}: back to Debug`);
	}
	// Another panel, Close, or a bottom tab's sheet in the phone layout end the way back.
	for (const away of [() => uiPanel("phones"), () => uiPanel(null), () => uiPanelToggle("net"), () => uiBottom("logcat")]) {
		uiDebugOpen(true);
		openRelayGuide();
		away();
		assert.equal(androidUi.get().relayBack, null, String(away));
	}
	// The rail's Internet on a closed panel has no way back either.
	uiPanelToggle("net");
	assert.deepEqual([androidUi.get().bench.panel, androidUi.get().relayBack], ["net", null]);
	// Android ended while the guide showed: Debug cannot show, so no way back, and Internet stays.
	uiDebugOpen(true);
	openRelayGuide();
	androidUi.set({ ended: true });
	assert.equal(relayBackShown(androidUi.get()), null);
	relayGuideBack();
	assert.equal(androidUi.get().bench.panel, "net");
	androidUi.set({ ended: false });
});

test("termOff: no exec path, no phone, an ended session, a running save", () => {
	const on = { ...androidUi.get(), term: { ...TERM_NONE, ready: true }, runningSince: 5, ended: false, saving: false };
	assert.equal(termOff(on), false);
	for (const off of [{ term: TERM_NONE }, { runningSince: null }, { ended: true }, { saving: true }]) assert.equal(termOff({ ...on, ...off }), true, JSON.stringify(off));
});

test("termStartNeeded: none yet, or the other layout's shape still opens or runs; after any end the tile shows that end and New shell", () => {
	assert.equal(termStartNeeded({ ...TERM_NONE }, "wide"), true);
	assert.equal(termStartNeeded({ ...TERM_NONE, state: "open", shape: "pty" }, "wide"), false);
	assert.equal(termStartNeeded({ ...TERM_NONE, state: "open", shape: "pty" }, "stack"), true);
	assert.equal(termStartNeeded({ ...TERM_NONE, state: "opening", shape: "line" }, "stack"), false);
	// A save, a share or a layout change ends the shell while the terminal is hidden: the next press shows why.
	for (const shape of ["line", "pty"] as const) {
		for (const layout of ["stack", "wide"] as const) {
			assert.equal(termStartNeeded({ ...TERM_NONE, state: "ended", shape, note: "The shell ended before the save." }, layout), false, `${shape} on ${layout}`);
		}
	}
	assert.deepEqual(androidUi.get().term, TERM_NONE, "the store starts with no terminal");
});

test("Files and the terminal: one at a time in the phone layout, side by side on a wide page; the terminal's session goes on", (t) => {
	t.after(() => {
		resetBench();
		uiFiles({ filesTab: "Download" });
	});
	androidUi.set({ layout: "stack", term: TERM_NONE, bench: BENCH_START });
	uiFiles({ filesOpen: true });
	uiTerm({ state: "open", shape: "line" });
	showTerm();
	assert.deepEqual([filesShown(androidUi.get()), termShown(androidUi.get())], [false, true], "Terminal closes Files");
	uiFiles({ filesOpen: true });
	assert.deepEqual([filesShown(androidUi.get()), termShown(androidUi.get()), androidUi.get().term.state], [true, false, "open"], "Files hides the terminal");
	uiFiles({ filesTab: "Music" });
	assert.equal(filesShown(androidUi.get()), true, "Files' other fields leave it open");
	androidUi.set({ layout: "wide" });
	showTerm();
	assert.deepEqual([filesShown(androidUi.get()), termShown(androidUi.get())], [true, true], "wide: Files beside the terminal's tab");
	uiFiles({ filesOpen: false });
	assert.equal(termShown(androidUi.get()), true);
});

test("openMore opens More as More's button does: Files closes and the terminal hides, its session going on", (t) => {
	t.after(resetBench);
	androidUi.set({ layout: "stack", term: TERM_NONE, bench: BENCH_START });
	uiFiles({ filesOpen: true });
	uiTerm({ state: "open", shape: "line" });
	openMore();
	assert.deepEqual([panelOf(), filesShown(androidUi.get()), termShown(androidUi.get()), androidUi.get().term.state], ["more", false, false, "open"]);
	showTerm();
	openMore();
	assert.deepEqual([panelOf(), termShown(androidUi.get())], ["more", false], "the terminal's sheet hides");
	// The rail's Settings opens Settings, which is More's place in both layouts; a share's "joined" shows its card in This
	// phone. Only the tab bar's More opens More by that name.
	const src = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
	const page = src("../src/android.ts"), rail = src("../src/components/android/Rail.tsx");
	assert.match(rail, /settings: \(\) => uiPanelToggle\("settings"\),/);
	assert.match(page, /SHARE_JOINED, stay: true \}\);\n\s*uiPhonesOpen\(true\);/);
	const dir = new URL("../src/components/android/", import.meta.url);
	const parts = readdirSync(dir).filter((n) => n.endsWith(".tsx")).map((n) => [n, readFileSync(new URL(n, dir), "utf8")] as const);
	assert.match(src("../src/components/android/TabBar.tsx"), /\tmore: openMore,\n/);
	for (const [name, s] of [...parts, ["android.ts", page] as const])
		assert.ok(!/uiPanel(Toggle)?\("more"\)|openMore\(\)/.test(s), `${name} opens More`);
});

/** pickAndroid's seams, recording what is stored and reloaded; `writing`: a write of the saved phone runs; `has`: what the browser had stored. */
function pickSeams(href: string, writing = false, has: Record<string, string> = {}) {
	const stored: string[] = [], reloads: string[] = [];
	const local = { setItem: (k: string, v: string) => void stored.push(`${k}=${v}`), getItem: (k: string) => has[k] ?? null };
	return { stored, reloads, seams: { local, reload: (h: string) => void reloads.push(h), href, writing: () => writing } };
}
const ALL: AndroidVersion[] = ["15", "16", "17"];

test("pickAndroid(\"16\") stores 16, 1440 and 4 and reloads with android=16, without cpus, fresh, start and restore, the other parameters kept", (t) => {
	t.after(() => uiAndroid({ android: "17", versions: ["17"], freshNote: null }));
	uiAndroid({ android: "17", versions: ALL, freshNote: null });
	const base = "https://wasmdroid.dev/v10/?wisp=wss://relay.example/w&cpus=8&android=17&start=1&gpu=0&fresh=1&restore=/lineage/v9/1080/set.json&sound=0";
	const p = pickSeams(base);
	assert.equal(pickAndroid("16", p.seams), true);
	assert.deepEqual(p.stored, [`${ANDROID_KEY}=16`, `${RES_KEY}=1440`, `${CPUS_KEY}=4`]);
	assert.equal(p.reloads.length, 1);
	const to = new URL(p.reloads[0]!, base);
	assert.equal(to.pathname, "/v10/");
	assert.equal(to.search, "?wisp=wss://relay.example/w&gpu=0&sound=0&android=16");
	for (const k of SWITCH_DROPS) assert.equal(to.searchParams.has(k), false, k);
	// A plain address gets the one parameter.
	const plain = pickSeams("https://wasmdroid.dev/v10/");
	assert.equal(pickAndroid("15", plain.seams), true);
	assert.equal(new URL(plain.reloads[0]!, base).search, "?android=15");
});

test("pickAndroid(\"17\") stores 17 and leaves Screen and CPUs", (t) => {
	t.after(() => uiAndroid({ android: "17", versions: ["17"], freshNote: null }));
	uiAndroid({ android: "16", versions: ALL, freshNote: null });
	const p = pickSeams("https://wasmdroid.dev/v10/?android=16");
	assert.equal(pickAndroid("17", p.seams), true);
	assert.deepEqual(p.stored, [`${ANDROID_KEY}=17`]);
	assert.equal(new URL(p.reloads[0]!, "https://wasmdroid.dev/").search, "?android=17");
});

test("pickAndroid: a stored screen and CPU count the version has a set of stand; others go to its default set", (t) => {
	t.after(() => uiAndroid({ android: "17", versions: ["17"], freshNote: null }));
	uiAndroid({ android: "17", versions: ALL, freshNote: null });
	const at = (has: Record<string, string>) => {
		const p = pickSeams("https://wasmdroid.dev/v10/", false, has);
		pickAndroid("16", p.seams);
		return p.stored;
	};
	assert.deepEqual(at({ [RES_KEY]: "1440", [CPUS_KEY]: "4" }), [`${ANDROID_KEY}=16`], "16's set: nothing to change");
	assert.deepEqual(at({ [RES_KEY]: "720" }), [`${ANDROID_KEY}=16`], "720p is a set of 16's");
	assert.deepEqual(at({ [RES_KEY]: "1080" }), [`${ANDROID_KEY}=16`, `${RES_KEY}=1440`, `${CPUS_KEY}=4`], "1080p is not");
	assert.deepEqual(at({ [RES_KEY]: "1440", [CPUS_KEY]: "8" }), [`${ANDROID_KEY}=16`, `${RES_KEY}=1440`, `${CPUS_KEY}=4`]);
	uiAndroid({ android: "16", versions: ALL, freshNote: null });
	const p = pickSeams("https://wasmdroid.dev/v10/?android=16", false, { [RES_KEY]: "480", [CPUS_KEY]: "4" });
	pickAndroid("17", p.seams);
	assert.deepEqual(p.stored, [`${ANDROID_KEY}=17`], "17's 480p is a set: the choices stand");
});

test("a pick while a save writes stores and reloads nothing", (t) => {
	t.after(() => uiAndroid({ android: "17", versions: ["17"], freshNote: null }));
	uiAndroid({ android: "17", versions: ALL, freshNote: null });
	const p = pickSeams("https://wasmdroid.dev/v10/", true);
	assert.equal(pickAndroid("16", p.seams), false);
	assert.deepEqual([p.stored, p.reloads], [[], []]);
});

test("picking the current version does nothing", (t) => {
	t.after(() => uiAndroid({ android: "17", versions: ["17"], freshNote: null }));
	uiAndroid({ android: "16", versions: ALL, freshNote: null });
	const p = pickSeams("https://wasmdroid.dev/v10/?android=16");
	assert.equal(pickAndroid("16", p.seams), false);
	assert.deepEqual([p.stored, p.reloads], [[], []]);
});

test("chooseAndroid: while a phone runs it asks first; on the landing, or once the session ended, it switches; a write or a share holds it", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const stored: string[] = [], went: string[] = [];
	stubGlobal(t, "localStorage", { setItem: (k: string, v: string) => stored.push(`${k}=${v}`), getItem: () => null });
	stubGlobal(t, "location", { href: "https://wasmdroid.dev/v10/?cpus=4", assign: (h: string) => went.push(h) });
	t.after(() => {
		uiAndroid({ android: "17", versions: ["17"], freshNote: null });
		androidUi.set({ phase: "landing", ended: false, androidAsk: null, saving: false, share: null, toast: null });
	});
	uiAndroid({ android: "17", versions: ALL, freshNote: null });
	androidUi.set({ phase: "phone", ended: false, androidAsk: null });
	chooseAndroid("17");
	assert.equal(androidUi.get().androidAsk, null, "the version that runs asks nothing");
	chooseAndroid("16");
	assert.equal(androidUi.get().androidAsk, "16");
	assert.deepEqual([stored, went], [[], []], "the question first: nothing stored, nothing reloaded");
	androidUi.set({ androidAsk: null, saving: true });
	androidUi.set({ phase: "landing" });
	chooseAndroid("16");
	assert.deepEqual(androidUi.get().toast, { msg: SAVE_HOLDS, stay: true });
	androidUi.set({ saving: false, toast: null });
	uiShare({ stage: "sending", n: 1, total: 2, via: "direct" });
	chooseAndroid("16");
	assert.deepEqual(androidUi.get().toast, { msg: SHARE_HOLDS, stay: true });
	assert.deepEqual([stored, went], [[], []], "held: nothing stored, nothing reloaded");
	uiShare(null);
	chooseAndroid("16");
	assert.deepEqual(stored, [`${ANDROID_KEY}=16`, `${RES_KEY}=1440`, `${CPUS_KEY}=4`]);
	assert.equal(new URL(went[0]!, "https://wasmdroid.dev/").search, "?android=16", "the visit's ?cpus= is left out");
	androidUi.set({ phase: "phone", ended: true });
	chooseAndroid("15");
	assert.equal(androidUi.get().androidAsk, null, "an ended session has no phone to lose");
	assert.equal(went.length, 2);
});

test("switchOff: the switch is off while a share is pending or arriving, on while one has ended", () => {
	const s = androidUi.get();
	assert.equal(switchOff({ ...s, share: null, receive: null }), false);
	for (const share of [{ stage: "saving" }, { stage: "waiting", link: "l", until: 1 }, { stage: "sending", n: 1, total: 2, via: "direct" }] as const)
		assert.equal(switchOff({ ...s, share, receive: null }), true, share.stage);
	assert.equal(switchOff({ ...s, share: { stage: "sent", bytes: 1, ms: 1 }, receive: null }), false);
	assert.equal(switchOff({ ...s, share: { stage: "ended", text: "x" }, receive: null }), false);
	for (const receive of [{ stage: "joining" }, { stage: "receiving", n: 1, total: 2, via: "relay" }] as const)
		assert.equal(switchOff({ ...s, share: null, receive }), true, receive.stage);
	assert.equal(switchOff({ ...s, share: null, receive: { stage: "ended", text: "x" } }), false);
});

test("apkProgress: bytes sent give the fraction; null while Android installs, the fill line kept; reset on failure", () => {
	uiApkBusy(true, "Installing…");
	assert.deepEqual(androidUi.get().apkBusy, { label: "Installing…", progress: null, sent: 0 }, "no bytes sent yet");
	uiApkBusy(true, "Installing…", 0.4);
	assert.deepEqual(androidUi.get().apkBusy, { label: "Installing…", progress: 0.4, sent: 0.4 });
	uiApkBusy(true, "Installing…", 1);
	uiApkBusy(true, "Installing…", null);
	assert.deepEqual(androidUi.get().apkBusy, { label: "Installing…", progress: null, sent: 1 }, "sent: Android installs, the line stays full");
	uiApkBusy(false, "Install APK");
	assert.equal(androidUi.get().apkBusy, null, "a failed (or ended) install puts the tile back");
	uiApkBusy(true, "Installing…");
	assert.equal(androidUi.get().apkBusy?.sent, 0, "the next install's line starts empty");
	uiApkBusy(false, "Install APK");
	// A save's progress starts at 0 (the fill grows from the left from the press) and goes with the save.
	uiSaving(true);
	assert.equal(androidUi.get().saveProgress, 0);
	uiSaveProgress(0.6);
	assert.equal(androidUi.get().saveProgress, 0.6);
	uiSaving(false);
	assert.equal(androidUi.get().saveProgress, null);
});

test('the tile label reads "Installing… 40%" and "Saving… 60%"', () => {
	const words = (l: ReturnType<typeof apkLabel>) => l && [l.text, l.pct].filter(Boolean).join(" ");
	assert.equal(words(apkLabel({ label: "Installing…", progress: 0.4 })), "Installing… 40%");
	assert.equal(words(apkLabel({ label: "Installing…", progress: null })), "Installing…", "no number while Android installs");
	assert.equal(words(apkLabel({ label: "Installing…", progress: 0.29 })), "Installing… 29%", "whole percents, rounded down");
	assert.equal(words(apkLabel({ label: "Installing…", progress: 1 })), "Installing… 100%");
	assert.equal(apkLabel(null), null, "idle: the tile's own label");
	assert.equal(words(saveLabel(true, 0.6)), "Saving… 60%");
	assert.equal(words(saveLabel(true, null)), "Saving…");
	assert.equal(saveLabel(false, 0.6), null);
});

test("barAria: a progressbar named by its words, its value 0 to 100 rounded down, none while it has no number, 100 once done", () => {
	const base = { role: "progressbar", "aria-label": "Getting Android 16 ready…", "aria-valuemin": 0, "aria-valuemax": 100 };
	assert.deepEqual(barAria("Getting Android 16 ready…", 0.426), { ...base, "aria-valuenow": 42 });
	assert.deepEqual(barAria("Getting Android 16 ready…", 0), { ...base, "aria-valuenow": 0 });
	assert.deepEqual(barAria("Getting Android 16 ready…", 0.999), { ...base, "aria-valuenow": 99 });
	assert.deepEqual(barAria("Getting Android 16 ready…", 1.2), { ...base, "aria-valuenow": 100 });
	assert.deepEqual(barAria("Getting Android 16 ready…", null), base, "no number: no aria-valuenow");
	assert.deepEqual(barAria("Getting Android 16 ready…", null, true), { ...base, "aria-valuenow": 100 });
	assert.deepEqual(barAria("Getting Android 16 ready…", 0.4, true), { ...base, "aria-valuenow": 100 });
});

/** A save, an early download and a switch that the test ends by hand, for switchFlow; `goes`: the switch reloads. */
function switchSeams(goes = true) {
	const f = {
		calls: [] as string[],
		signal: null as AbortSignal | null,
		saveProgress: (_: number | null) => {},
		getProgress: (_: number, __: number) => {},
		saveEnd: (_: string) => {},
		getEnd: (_: PrefetchOutcome) => {},
	};
	const seams: SwitchSeams = {
		save: (onProgress) => {
			f.saveProgress = onProgress;
			return new Promise((r) => (f.saveEnd = r));
		},
		prefetch: (signal, onProgress) => {
			f.signal = signal;
			f.getProgress = onProgress;
			return new Promise((r) => {
				f.getEnd = r;
				signal.addEventListener("abort", () => r("stopped"), { once: true });
			});
		},
		go: () => (f.calls.push("go"), goes),
	};
	return { f, seams };
}
const settled = () => new Promise((r) => setImmediate(r));
const progressNow = () => androidUi.get().switchProgress;
const rowText = (r: { name: string; fig: string }) => [r.name, r.fig].filter(Boolean).join(" ");

test("switchFlow: switches when the save and the download are done", async (t) => {
	t.after(() => cancelSwitch());
	const { f, seams } = switchSeams();
	const run = switchFlow("17", "16", seams);
	assert.deepEqual(progressNow(), { from: "17", to: "16", save: { fraction: 0, done: false }, get: { got: 0, total: 0, state: "running" } }, "both start at once");
	let v = switchView(progressNow()!);
	assert.equal(v.title, "Switching to Android 16");
	assert.equal(rowText(v.save), "Saving your Android 17 phone… 0%");
	assert.equal(rowText(v.get), "Getting Android 16 ready…", "no figure before the total is known");
	f.getProgress(0, 300e6);
	f.getProgress(150e6, 300e6);
	f.saveProgress(0.42);
	v = switchView(progressNow()!);
	assert.equal(rowText(v.save), "Saving your Android 17 phone… 42%");
	assert.equal(rowText(v.get), "Getting Android 16 ready… 150 of 300 MB");
	assert.deepEqual(v.get.bar, { value: 0.5, done: false });
	f.saveEnd("saved");
	await settled();
	assert.deepEqual(f.calls, [], "the download still runs: no switch yet");
	v = switchView(progressNow()!);
	assert.equal(v.title, "Switching to Android 16");
	assert.deepEqual([rowText(v.save), v.save.bar], ["Your Android 17 phone is saved 100%", { value: 1, done: true }], "a done row: full and still");
	f.getProgress(300e6, 300e6);
	f.getEnd("done");
	assert.equal(await run, "switched");
	assert.deepEqual(f.calls, ["go"]);
	v = switchView(progressNow()!);
	assert.equal(v.title, "Opening Android 16…");
	assert.deepEqual([rowText(v.get), v.get.bar], ["Android 16 is ready 300 of 300 MB", { value: 1, done: true }]);
});

test("switchFlow: a failed download still switches after the save (the new page fetches the rest)", async (t) => {
	t.after(() => cancelSwitch());
	const { f, seams } = switchSeams();
	const run = switchFlow("16", "17", seams);
	f.getProgress(40e6, 900e6);
	f.getEnd("failed");
	await settled();
	assert.deepEqual(f.calls, [], "the save still runs");
	let v = switchView(progressNow()!);
	assert.deepEqual([rowText(v.get), v.get.bar], ["Getting Android 17 ready… after the switch", null], "an empty bar, nothing moving");
	f.saveEnd("saved");
	assert.equal(await run, "switched");
	assert.deepEqual(f.calls, ["go"]);
	v = switchView(progressNow()!);
	assert.equal(v.title, "Opening Android 17…");
	// A download another tab's lock skipped reads the same.
	const skipped: SwitchProgress = { ...progressNow()!, get: { got: 0, total: 0, state: "skipped" } };
	assert.equal(rowText(switchView(skipped).get), "Getting Android 17 ready… after the switch");
	// A download that throws counts as failed.
	cancelSwitch();
	const thrown = switchSeams();
	const again = switchFlow("16", "17", { ...thrown.seams, prefetch: () => Promise.reject(new Error("offline")) });
	thrown.f.saveEnd("saved");
	assert.equal(await again, "switched");
	assert.equal(progressNow()?.get.state, "failed");
});

test("switchFlow: cancel lets the save finish and does not switch", async (t) => {
	t.after(() => cancelSwitch());
	const { f, seams } = switchSeams();
	const run = switchFlow("17", "15", seams);
	f.getProgress(10e6, 300e6);
	f.saveProgress(0.3);
	cancelSwitch();
	assert.equal(progressNow(), null, "the dialog closes");
	assert.equal(f.signal?.aborted, true, "the early download stops");
	f.saveProgress(0.8);
	assert.equal(progressNow(), null, "the save's progress does not open it again");
	f.saveEnd("saved");
	assert.equal(await run, "cancelled", "the save ran to its end");
	assert.deepEqual(f.calls, [], "no switch");
	assert.equal(progressNow(), null);
});

test("switchFlow: Switch now, once the phone is saved, stops the early download and switches", async (t) => {
	t.after(() => cancelSwitch());
	const { f, seams } = switchSeams();
	const run = switchFlow("17", "16", seams);
	f.getProgress(40e6, 300e6);
	f.saveProgress(0.5);
	assert.equal(switchView(progressNow()!).now, false, "only Cancel while the save runs");
	switchNow();
	assert.equal(f.signal?.aborted, false, "Switch now does nothing before the save is done");
	f.saveEnd("saved");
	await settled();
	let v = switchView(progressNow()!);
	assert.equal(v.now, true, "the save is done and the download still runs");
	assert.deepEqual(f.calls, []);
	switchNow();
	assert.equal(f.signal?.aborted, true, "the early download stops (what it stored stays)");
	assert.equal(await run, "switched");
	assert.deepEqual(f.calls, ["go"]);
	v = switchView(progressNow()!);
	assert.equal(v.now, false);
	assert.equal(v.title, "Opening Android 16…");
	assert.deepEqual([rowText(v.get), v.get.bar], ["Getting Android 16 ready… after the switch", null]);
	// A download that ended before the save leaves only Cancel to the end.
	cancelSwitch();
	const done = switchSeams();
	const quick = switchFlow("17", "16", done.seams);
	done.f.getEnd("done");
	await settled();
	assert.equal(switchView(progressNow()!).now, false, "the save still runs");
	done.f.saveEnd("saved");
	assert.equal(await quick, "switched");
	assert.equal(switchView(progressNow()!).now, false);
});

test("switchFlow: Cancel after the save is done still switches nothing", async (t) => {
	t.after(() => cancelSwitch());
	const { f, seams } = switchSeams();
	const run = switchFlow("17", "16", seams);
	f.saveEnd("saved");
	await settled();
	assert.equal(switchView(progressNow()!).now, true);
	cancelSwitch();
	assert.equal(progressNow(), null, "the dialog closes");
	assert.equal(f.signal?.aborted, true, "the early download stops");
	assert.equal(await run, "cancelled");
	assert.deepEqual(f.calls, [], "no switch");
	switchNow();
	assert.deepEqual(f.calls, [], "Switch now after Cancel does nothing");
});

test("switchFlow: a refused save does not switch", async (t) => {
	t.after(() => cancelSwitch());
	const { f, seams } = switchSeams();
	const run = switchFlow("17", "16", seams);
	f.getProgress(10e6, 300e6);
	f.saveEnd("refused");
	assert.equal(await run, "unsaved");
	assert.equal(f.signal?.aborted, true, "the early download stops");
	assert.deepEqual(f.calls, []);
	assert.equal(progressNow(), null, "the dialog closes; the save's status line says why");
});

test("switchFlow: a switch that is held (a write of the saved phone, a share) closes the dialog", async (t) => {
	t.after(() => cancelSwitch());
	const { f, seams } = switchSeams(false);
	const run = switchFlow("17", "16", seams);
	f.getEnd("done");
	f.saveEnd("saved");
	assert.equal(await run, "held");
	assert.deepEqual(f.calls, ["go"]);
	assert.equal(progressNow(), null);
});

// The Debug panel's state: a running phone whose exec path serves (debugOff false), and the store's first `debug`.
const DEBUG_START: DebugUi = { phone: 0, phones: { 0: PHONE_DEBUG_NONE } };
const RUNNING = { runningSince: 1, ended: false, term: { ...TERM_NONE, ready: true }, receive: null, bench: BENCH_START };
const MY_APP = "com.example.myapp";
const crash = (id: number, at: number, pkg = MY_APP, kind: CrashKind = "crash"): CrashRow =>
	({ id, at, pkg, label: null, kind, head: "java.lang.RuntimeException: boom", text: `FATAL EXCEPTION: main\nProcess: ${pkg}, PID: ${id}`, pid: id, note: "" });
const unseen = (phone?: number) => phoneDebugOf(androidUi.get(), phone).unseen;

test("debug: the store starts with phone 0 and no rows", () => {
	assert.deepEqual(androidUi.get().debug, DEBUG_START);
	const d = PHONE_DEBUG_NONE;
	assert.deepEqual([d.crashes, d.unseen, d.app, d.apps, d.log], [[], 0, null, [], { app: null, lines: [], paused: false, filter: "" }]);
	assert.deepEqual(d.adb, { allow: false, relay: "unknown", link: "off", port: null, note: null });
	assert.deepEqual(d.device, { screen: { preset: "this" }, lang: "en-US", tz: "auto", loc: { kind: "off" }, net: "fast", read: false, note: null });
});

test("debug: the badge counts new rows and clears when the Crashes tab shows", (t) => {
	t.after(() => androidUi.set({ debug: DEBUG_START, runningSince: null, term: TERM_NONE, bench: BENCH_START }));
	androidUi.set({ ...RUNNING, debug: DEBUG_START, bench: BENCH_START });
	uiCrashes(0, [crash(1, 1000), crash(2, 2000)]);
	assert.equal(unseen(), 2);
	uiBottom("crashes");
	assert.deepEqual([crashTabShown(androidUi.get()), unseen()], [true, 0], "the Crashes tab shows: seen");
	uiCrashes(0, [crash(3, 3000)]);
	assert.equal(unseen(), 0, "a row while the Crashes tab shows");
	uiBottom("logcat");
	uiCrashes(0, [crash(4, 4000)]);
	assert.equal(unseen(), 1, "on Logcat a row counts");
	uiBottom("crashes");
	assert.equal(unseen(), 0, "the Crashes tab shown again");
	uiBottom("crashes", false);
	uiCrashes(0, [crash(5, 5000)]);
	assert.equal(unseen(), 1, "closed, a row counts");
	// The rail's Debug opens its panel and leaves the count and the bottom panel as they are: Crashes is a bottom tab.
	uiDebugOpen(true);
	assert.deepEqual([panelOf(), unseen(), androidUi.get().bench.bottomOpen], ["debug", 1, false]);
	uiBottom("crashes");
	assert.equal(unseen(), 0, "the Crashes tab clears it");
	assert.deepEqual(phoneDebugOf(androidUi.get()).crashes.map((r) => r.id), [1, 2, 3, 4, 5], "rows append");
	uiCrashes(0, []);
	assert.equal(phoneDebugOf(androidUi.get()).crashes.length, 5);
});

test("debug: the newest CRASH_ROWS_MAX rows are kept, and the badge never counts more than are kept", (t) => {
	t.after(() => androidUi.set({ debug: DEBUG_START, runningSince: null, term: TERM_NONE }));
	androidUi.set({ ...RUNNING, debug: DEBUG_START });
	uiCrashes(0, Array.from({ length: 150 }, (_, i) => crash(i + 1, i)));
	uiCrashes(0, Array.from({ length: 100 }, (_, i) => crash(i + 151, 150 + i)));
	const rows = phoneDebugOf(androidUi.get()).crashes;
	assert.equal(CRASH_ROWS_MAX, 200);
	assert.deepEqual([rows.length, rows[0]?.id, rows.at(-1)?.id, unseen()], [200, 51, 250, 200]);
});

test("debug: two phones keep their own rows, badge and device values", (t) => {
	t.after(() => androidUi.set({ debug: DEBUG_START, runningSince: null, term: TERM_NONE, bench: BENCH_START }));
	androidUi.set({ ...RUNNING, debug: DEBUG_START, bench: BENCH_START });
	uiCrashes(0, [crash(1, 100)]);
	uiCrashes(1, [crash(2, 200, "org.fossify.notes"), crash(3, 300, "org.fossify.notes", "anr")]);
	uiPhoneDebug(1, (d) => ({ device: { ...d.device, lang: "de-DE" } }));
	const s = androidUi.get();
	assert.deepEqual([phoneDebugOf(s, 0).crashes.map((r) => r.id), unseen(0), phoneDebugOf(s, 0).device.lang], [[1], 1, "en-US"]);
	assert.deepEqual([phoneDebugOf(s, 1).crashes.map((r) => r.id), unseen(1), phoneDebugOf(s, 1).device.lang], [[2, 3], 2, "de-DE"]);
	assert.equal(phoneDebugOf(s), phoneDebugOf(s, 0), "the tab's phone (debug.phone) by default");
	assert.equal(phoneDebugOf(s, 5), PHONE_DEBUG_NONE, "a phone with no state yet");
	// The Crashes tab shows the tab's phone: phone 0's badge clears, phone 1's rows still count.
	uiBottom("crashes");
	uiCrashes(1, [crash(4, 400, "org.fossify.notes")]);
	assert.deepEqual([unseen(0), unseen(1)], [0, 3]);
	uiBottom("crashes", false);
	androidUi.set((x) => ({ debug: { ...x.debug, phone: 1 } }));
	assert.equal(phoneDebugOf(androidUi.get()).crashes.length, 3, "a tab whose number is 1 reads phone 1's state");
	uiBottom("crashes");
	assert.deepEqual([unseen(0), unseen(1)], [0, 0]);
});

test("debugOff: off before the phone runs, after it ended, before the exec path serves and while a share is received", (t) => {
	t.after(() => androidUi.set({ debug: DEBUG_START, runningSince: null, term: TERM_NONE, ended: false, receive: null }));
	const on = { ...androidUi.get(), ...RUNNING };
	assert.equal(debugOff(on), false);
	const offs: Partial<AndroidUi>[] = [
		{ runningSince: null }, { ended: true }, { term: TERM_NONE }, { receive: { stage: "joining" } }, { receive: { stage: "words", words: ["a", "b"] } },
		{ receive: { stage: "receiving", n: 1, total: 2, via: "direct" } },
	];
	for (const off of offs) assert.equal(debugOff({ ...on, ...off }), true, JSON.stringify(off));
	assert.equal(debugOff({ ...on, receive: { stage: "ended", text: "x" } }), false, "a receive that ended");
	// The tile cannot open it then, and an open panel stops showing.
	androidUi.set({ ...RUNNING, debug: DEBUG_START, term: TERM_NONE });
	uiDebugOpen(true);
	assert.equal(panelOf(), null, "not opened while off");
	androidUi.set({ ...RUNNING });
	uiDebugOpen(true);
	assert.equal(debugShown(androidUi.get()), true);
	androidUi.set({ ended: true });
	assert.deepEqual([panelOf(), debugShown(androidUi.get())], ["debug", false], "the session's end hides it");
});

test("debug: opening the panel closes More; closing closes it", (t) => {
	t.after(resetBench);
	androidUi.set({ ...RUNNING, debug: DEBUG_START, layout: "stack" });
	uiPanel("more");
	uiDebugOpen(true);
	assert.equal(panelOf(), "debug");
	uiDebugOpen(false);
	assert.equal(panelOf(), null);
});

test("debug: rows that came while the Crashes tab was hidden are seen once it shows again", (t) => {
	t.after(() => androidUi.set({ debug: DEBUG_START, runningSince: null, term: TERM_NONE, receive: null, bench: BENCH_START }));
	androidUi.set({ ...RUNNING, debug: DEBUG_START, bench: BENCH_START });
	uiBottom("crashes");
	androidUi.set({ receive: { stage: "joining" } });
	uiCrashes(0, [crash(1, 1000)]);
	assert.deepEqual([crashTabShown(androidUi.get()), unseen()], [false, 1], "hidden by a share: the row counts");
	androidUi.set({ receive: null });
	assert.deepEqual([crashTabShown(androidUi.get()), unseen()], [true, 0], "shown again: seen");
	uiBottom("logcat");
	androidUi.set({ receive: { stage: "joining" } });
	uiCrashes(0, [crash(2, 2000)]);
	androidUi.set({ receive: null });
	assert.equal(unseen(), 1, "shown again on Logcat: still new");
	uiBottom("crashes");
	assert.equal(unseen(), 0);
});

test("setLayout: the Debug panel open or closed, a wide window stays wide with the same side", (t) => {
	t.after(resetBench);
	const S = { w: 1080, h: 1920 }, win = { w: 1024, h: 768 };
	androidUi.set({ ...RUNNING, debug: DEBUG_START });
	setLayout(win, S);
	const wide = [androidUi.get().layout, androidUi.get().bench.side];
	assert.deepEqual(wide, ["wide", "push"]);
	uiDebugOpen(true);
	setLayout(win, S);
	assert.deepEqual([androidUi.get().layout, androidUi.get().bench.side], wide, "the panel beside the phone");
	uiDebugOpen(false);
	setLayout(win, S);
	assert.deepEqual([androidUi.get().layout, androidUi.get().bench.side], wide);
});

test("crashGroups: your app's rows first, then other apps, newest first in each", () => {
	const rows = [crash(1, 100), crash(2, 300, "org.fossify.notes"), crash(3, 200), crash(4, 400, MY_APP, "anr"), crash(5, 50, "system_server", "native"), crash(6, 200)];
	const app = { pkg: MY_APP, uid: 10123, label: "My App" };
	const g = crashGroups({ ...PHONE_DEBUG_NONE, app, crashes: rows });
	assert.deepEqual([g.mine.map((r) => r.id), g.other.map((r) => r.id)], [[4, 6, 3, 1], [2, 5]], "a tie in time: the later row first");
	const none = crashGroups({ ...PHONE_DEBUG_NONE, crashes: rows });
	assert.deepEqual([none.mine, none.other.map((r) => r.id)], [[], [4, 2, 6, 3, 1, 5]], "no app under test: all are other apps'");
	assert.deepEqual(rows.map((r) => r.id), [1, 2, 3, 4, 5, 6], "the rows are not sorted in place");
});

test("uiTab: sets the tab and debug.phone to its number", (t) => {
	t.after(() => androidUi.set({ debug: DEBUG_START, tab: null }));
	androidUi.set({ debug: DEBUG_START, tab: null });
	const tab = { n: 3, v: "17" as const, id: "0123456789abcdef", name: "hallowing-woods-23", saved: false };
	uiTab(tab);
	assert.deepEqual(androidUi.get().tab, tab);
	assert.equal(androidUi.get().debug.phone, 3);
	// The tab's phone that is saved now; null keeps the number.
	uiTab({ ...tab, saved: true });
	assert.equal(androidUi.get().tab?.saved, true);
	uiTab(null);
	assert.deepEqual([androidUi.get().tab, androidUi.get().debug.phone], [null, 3]);
	// The number alone, known before the tab's phone is (main takes it first).
	uiPhoneNumber(5);
	assert.equal(androidUi.get().debug.phone, 5);
});

test("reloadWith: removes the tab's own start mark, startMarkOf its number, never /v10/'s", (t) => {
	const removed: string[] = [];
	stubGlobal(t, "sessionStorage", { setItem: () => {} });
	stubGlobal(t, "localStorage", { removeItem: (k: string) => removed.push(k) });
	stubGlobal(t, "location", { reload: () => {} });
	t.after(() => androidUi.set({ debug: DEBUG_START, share: null, toast: null }));
	androidUi.set({ saving: false, loading: false, receive: null, share: null, noStorage: false });
	uiPhoneNumber(2);
	reloadWith("restart");
	assert.deepEqual(removed, ["wasmdroid.starting:2"]);
});

test("adb: the pane's command names 127.0.0.1:15557 for phone 1 before the relay answers", () => {
	const ui = androidUi.get();
	assert.equal(ui.debug.phone === undefined, false);
	assert.equal(adbConnectCommand(adbPortShown({ ...phoneDebugOf(ui, 1).adb, port: null }, 1)), "adb connect 127.0.0.1:15557");
	assert.match(readFileSync(new URL("../src/components/android/AdbPane.tsx", import.meta.url), "utf8"), /adbConnectCommand\(adbPortShown\(adb, phone\)\)/);
});

test("phonesWarn: shown and cleared", (t) => {
	t.after(() => uiPhonesWarn(null));
	assert.equal(androidUi.get().phonesWarn, null);
	uiPhonesWarn("These 3 phones use 20 CPUs, and this computer has 18: each runs slower.");
	assert.match(androidUi.get().phonesWarn ?? "", /^These 3 phones/);
	uiPhonesWarn(null);
	assert.equal(androidUi.get().phonesWarn, null);
});

test("uiDeletes: what the circle's Delete removes, for its question, set and cleared", (t) => {
	t.after(() => uiDeletes(null));
	assert.equal(androidUi.get().deletes, null);
	uiDeletes({ count: 3, bytes: 2_900_000_000, made: null, readable: false });
	assert.deepEqual(androidUi.get().deletes, { count: 3, bytes: 2_900_000_000, made: null, readable: false });
	uiDeletes(null);
	assert.equal(androidUi.get().deletes, null);
});

const SAVE_TAKEN = ["quiet-river-07", "game host"];

test("saveName: the card opens with the tab's name; a rule-breaking value sets rule, a taken one the sentence, and Save is refused for both", (t) => {
	t.after(() => androidUi.set({ saveName: null }));
	const answers: Array<string | null> = [];
	const say = (n: string | null): void => { answers.push(n); };
	openSaveName({ name: "hallowing-woods-23", v: "17", taken: SAVE_TAKEN, answer: say });
	assert.deepEqual(androidUi.get().saveName, { value: "hallowing-woods-23", rule: false, taken: null });
	typeSaveName("bad/name");
	assert.deepEqual(androidUi.get().saveName, { value: "bad/name", rule: true, taken: null });
	assert.equal(saveNameOk(androidUi.get().saveName), false);
	answerSaveName(true);
	assert.deepEqual(answers, [], "refused: the card stays");
	assert.equal(androidUi.get().saveName?.value, "bad/name");
	typeSaveName(" Game Host ");
	assert.deepEqual(androidUi.get().saveName, { value: " Game Host ", rule: false, taken: "Another saved phone of Android 17 has this name." });
	answerSaveName(true);
	assert.deepEqual(answers, []);
	assert.deepEqual(checkSaveName("", "17", []), { value: "", rule: true, taken: null });
	typeSaveName(" my phone ");
	assert.equal(saveNameOk(androidUi.get().saveName), true);
	answerSaveName(true);
	assert.deepEqual(answers, ["my phone"], "the trimmed name");
	assert.equal(androidUi.get().saveName, null);
	// Cancel answers null and closes.
	openSaveName({ name: "a", v: "17", taken: [], answer: say });
	answerSaveName(false);
	assert.deepEqual([answers.at(-1), androidUi.get().saveName], [null, null]);
	uiSaveName({ value: "x", rule: false, taken: null });
	assert.equal(androidUi.get().saveName?.value, "x");
});

test("saveName: a save that cannot run now keeps the card and its name, and says why in it; typing clears it", (t) => {
	t.after(() => androidUi.set({ saveName: null }));
	const answers: Array<string | null> = [];
	let why: string | null = "Wait until Android's home screen shows, then save.";
	openSaveName({ name: "my phone", v: "17", taken: [], answer: (n) => void answers.push(n), blocked: () => why });
	answerSaveName(true);
	assert.equal(answers.length, 0, "not answered");
	assert.deepEqual(androidUi.get().saveName, { value: "my phone", rule: false, taken: null, refused: why });
	typeSaveName("my phone 2");
	assert.deepEqual(androidUi.get().saveName, { value: "my phone 2", rule: false, taken: null });
	why = null;
	answerSaveName(true);
	assert.deepEqual([answers, androidUi.get().saveName], [["my phone 2"], null]);
	// Cancel is never refused.
	why = "busy";
	openSaveName({ name: "a", v: "17", taken: [], answer: (n) => void answers.push(n), blocked: () => why });
	answerSaveName(false);
	assert.deepEqual([answers.at(-1), androidUi.get().saveName], [null, null]);
});

test("saveName: New name gives a made-up name none of the version's phones has", (t) => {
	t.after(() => androidUi.set({ saveName: null }));
	openSaveName({ name: "hallowing-woods-23", v: "17", taken: ["hallowing-woods-24", "quiet-river-07"], answer: () => {} });
	// The first made-up name is the field's own value: skipped; the second is taken: skipped; the third is new.
	const seq = [[0, 0, 22], [0, 0, 23], [1, 1, 5]];
	let at = 0;
	newSaveName((a) => { a.set(seq[at++]!); return a; });
	assert.equal(at, 3, "tried until a name the field and the others do not have");
	assert.deepEqual(androidUi.get().saveName, { value: "quiet-river-06", rule: false, taken: null });
	newSaveName();
	assert.match(androidUi.get().saveName!.value, /^[a-z]+-[a-z]+-\d\d$/);
	assert.equal(saveNameOk(androidUi.get().saveName), true);
});

test("uiTabName: renames the tab's phone, nothing without one", (t) => {
	t.after(() => androidUi.set({ tab: null }));
	androidUi.set({ tab: null });
	uiTabName("x");
	assert.equal(androidUi.get().tab, null);
	uiTab({ n: 0, v: "17", id: "0123456789abcdef", name: "hallowing-woods-23", saved: false });
	uiTabName("game host");
	assert.deepEqual(androidUi.get().tab, { n: 0, v: "17", id: "0123456789abcdef", name: "game host", saved: false });
});

test("phones: opening the drawer closes Debug and opening Debug closes the drawer", (t) => {
	t.after(() => {
		resetBench();
		androidUi.set({ phones: { ...androidUi.get().phones, toast: null } });
	});
	androidUi.set({ ...RUNNING, debug: DEBUG_START, phase: "phone", layout: "stack" });
	uiPanel("more");
	assert.deepEqual([phonesShown(androidUi.get()), sideOpen(androidUi.get())], [false, true], "More is the Settings panel");
	uiPhonesOpen(true);
	assert.deepEqual([panelOf(), phonesShown(androidUi.get()), sideOpen(androidUi.get())], ["phones", true, true], "More closes");
	uiDebugOpen(true);
	assert.deepEqual([phonesShown(androidUi.get()), debugShown(androidUi.get()), sideOpen(androidUi.get())], [false, true, true], "Debug takes the side panel");
	uiPhonesOpen(true);
	assert.deepEqual([phonesShown(androidUi.get()), debugShown(androidUi.get()), sideOpen(androidUi.get())], [true, false, true], "and gives it back");
	uiPhonesOpen(false);
	assert.deepEqual([panelOf(), sideOpen(androidUi.get())], [null, false]);
	uiPhonesOpen(true);
	androidUi.set({ phase: "phone", ended: true });
	assert.equal(phonesShown(androidUi.get()), true, "after Off its phones still open in other tabs");
});

test("phones: the drawer shows before Start too (the landing's Choose another phone, the reload of Open here), and while the phone runs", (t) => {
	t.after(resetBench);
	androidUi.set({ phase: "landing", debug: DEBUG_START, bench: BENCH_START });
	uiPhonesOpen(true);
	assert.deepEqual([phonesShown(androidUi.get()), sideOpen(androidUi.get())], [true, true]);
	uiPhonesOpen(false);
	assert.deepEqual([panelOf(), phonesShown(androidUi.get())], [null, false]);
	uiPhonesOpen(true);
	androidUi.set({ phase: "phone" });
	assert.equal(phonesShown(androidUi.get()), true, "it stays open as the phone starts");
});

test("phones: the rows, the drawer's toast for a while, and its actions' session", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	t.after(() => {
		androidUi.set({ phones: { ...androidUi.get().phones, groups: [], toast: null } });
		setPhonesApi(null);
	});
	const rows = [{ v: "17" as const, rows: [] }];
	uiPhones(rows);
	assert.equal(androidUi.get().phones.groups, rows);
	uiPhonesToast("Runs in another tab: switch to it there");
	assert.equal(androidUi.get().phones.toast, "Runs in another tab: switch to it there");
	t.mock.timers.tick(PHONES_TOAST_MS - 1);
	assert.notEqual(androidUi.get().phones.toast, null);
	t.mock.timers.tick(1);
	assert.equal(androidUi.get().phones.toast, null);
	assert.equal(phonesApi(), null);
	const api: PhonesApi = { refresh: async () => {}, runs: async () => "", open: async () => {}, openHere: async () => {}, rename: async () => null, download: async () => null, remove: async () => null, start: async () => null };
	setPhonesApi(api);
	assert.equal(phonesApi(), api);
});

test("phones: Open here's question: Save and open saves, then opens; Open opens; Cancel keeps the phone", (t) => {
	const opened: Array<[string, boolean]> = [];
	const api: PhonesApi = { refresh: async () => {}, runs: async () => "", open: async () => {}, openHere: async (k, save) => void opened.push([k.id, save]), rename: async () => null, download: async () => null, remove: async () => null, start: async () => null };
	setPhonesApi(api);
	t.after(() => {
		setPhonesApi(null);
		androidUi.set({ openAsk: null });
	});
	const ask = { key: { v: "17" as const, id: "00000000000000a0" }, title: "Open game host here?", note: "x ends in this tab. What changed since its save at 16:52 is gone." };
	uiOpenAsk(ask);
	assert.equal(androidUi.get().openAsk, ask);
	answerOpenAsk("save");
	assert.deepEqual([opened, androidUi.get().openAsk], [[["00000000000000a0", true]], null]);
	uiOpenAsk(ask);
	answerOpenAsk("open");
	assert.deepEqual(opened.at(-1), ["00000000000000a0", false]);
	uiOpenAsk(ask);
	answerOpenAsk(null);
	assert.deepEqual([opened.length, androidUi.get().openAsk], [2, null], "Cancel: nothing opens");
	answerOpenAsk("open");
	assert.equal(opened.length, 2, "no question, no answer");
});

test("lanShown: the tab's LAN address while its machine has one and the Network preset is not Offline, whatever the relay says", (t) => {
	const phone = androidUi.get().debug.phone;
	t.after(() => {
		uiLan(null);
		setNet(null);
		uiPhoneDebug(phone, (d) => ({ device: { ...d.device, net: "fast" } }));
	});
	assert.equal(androidUi.get().lan, null);
	assert.equal(lanShown(androidUi.get()), null, "no machine on the LAN");
	uiLan("10.0.2.16");
	assert.equal(androidUi.get().lan, "10.0.2.16");
	for (const net of ["on", "off", null] as const) {
		setNet(net);
		assert.equal(lanShown(androidUi.get()), "10.0.2.16", `relay ${net}`);
	}
	uiPhoneDebug(phone, (d) => ({ device: { ...d.device, net: "offline" } }));
	assert.equal(lanShown(androidUi.get()), null, "Offline takes the phone off the LAN too");
	uiPhoneDebug(phone, (d) => ({ device: { ...d.device, net: "3g" } }));
	assert.equal(lanShown(androidUi.get()), "10.0.2.16");
	uiLan(null);
	assert.equal(lanShown(androidUi.get()), null, "the machine ended");
});

const AGENT_START: AgentPanelUi = { phone: 0, phones: {}, human: false, relay: "unknown", setUp: false };

test("ui: the last 50 steps, newest first", (t) => {
	t.after(() => androidUi.set({ agent: AGENT_START }));
	assert.deepEqual(androidUi.get().agent, AGENT_START);
	assert.deepEqual(AGENT_NONE, { by: "person", state: "off", step: null, ask: null, steps: [], note: null, link: null, net: "none", linked: false });
	assert.deepEqual([AGENT_STEPS_MAX, STEP_CHARS, REASON_CHARS], [50, 80, 120]);
	const t0 = Date.now();
	for (let i = 1; i <= 60; i++) uiAgentStep(2, `made-up step ${i}`, i % 3 === 0 ? "person" : "ai");
	uiAgentStep(2, "An AI asked to connect", "link");
	const steps = agentOf(androidUi.get(), 2).steps;
	assert.equal(steps.length, 50);
	assert.deepEqual(steps.slice(0, 3).map((x) => [x.text, x.by]), [["An AI asked to connect", "link"], ["made-up step 60", "person"], ["made-up step 59", "ai"]]);
	assert.equal(steps.at(-1)!.text, "made-up step 12", "the oldest kept");
	assert.ok(steps.every((x, i) => i === 0 || x.id < steps[i - 1]!.id), "newest first");
	assert.ok(steps.every((x) => x.at >= t0 && x.at <= Date.now()), "each with its time");
});

test("ui: each phone number keeps its own agent state", (t) => {
	t.after(() => androidUi.set({ agent: AGENT_START, debug: DEBUG_START, tab: null }));
	uiAgent(0, () => ({ state: "driving", step: 'Tap "Next"' }));
	uiAgent(1, () => ({ state: "asking", ask: { kind: "password", reason: "made-up reason" }, by: "agent" }));
	uiAgentStep(1, "Needs you: made-up reason", "ai");
	const s = androidUi.get();
	assert.deepEqual([agentOf(s, 0).state, agentOf(s, 0).step, agentOf(s, 0).ask, agentOf(s, 0).steps.length, agentOf(s, 0).by], ["driving", 'Tap "Next"', null, 0, "person"]);
	assert.deepEqual([agentOf(s, 1).state, agentOf(s, 1).step, agentOf(s, 1).ask, agentOf(s, 1).steps.length, agentOf(s, 1).by], ["asking", null, { kind: "password", reason: "made-up reason" }, 1, "agent"]);
	assert.equal(agentOf(s), agentOf(s, 0), "the tab's phone (agent.phone) by default");
	assert.equal(agentOf(s, 5), AGENT_NONE, "a phone with no state yet");
	// The tab's number moves the default, as it does the Debug panel's.
	uiPhoneNumber(1);
	assert.deepEqual([androidUi.get().agent.phone, agentOf(androidUi.get()).state], [1, "asking"]);
	uiTab({ n: 3, v: "17", id: "made-up-id", name: "made-up", saved: false });
	assert.deepEqual([androidUi.get().agent.phone, androidUi.get().debug.phone, agentOf(androidUi.get())], [3, 3, AGENT_NONE]);
	// A change of one phone leaves the others as they were.
	uiAgent(3, (a) => ({ state: "accepted", steps: [...a.steps] }));
	assert.deepEqual([agentOf(androidUi.get(), 0).state, agentOf(androidUi.get(), 1).state, agentOf(androidUi.get(), 3).state], ["driving", "asking", "accepted"]);
});

// --- The AI tile and panel ---------------------------------------------------------------------------------------

const LINK_START = "https://wasmdroid.dev/ai#ai=";
/** A link's view as agent-link.ts gives it: the link's start and four characters of its made-up secret. */
const linkUi = (state: LinkUi["state"], o: Partial<LinkUi> = {}): LinkUi =>
	({ on: state !== "off" && state !== "ended", state, shown: state === "off" || state === "ended" ? null : `${LINK_START}AbCd`, words: null, who: null, path: null, ...o });
/** A fake link: what the panel asked of it, in order. */
function fakeLink(asked: string[], o: { copy?: () => Promise<void> } = {}): AgentLink {
	return {
		on: async () => void asked.push("on"), off: (why) => void asked.push(`off ${why}`), accept: () => void asked.push("accept"), refuse: () => void asked.push("refuse"),
		copy: o.copy ?? (async () => void asked.push("copy")), pagehide: () => void asked.push("pagehide"), ran: () => void asked.push("ran"),
	};
}
const resetAgent = () => {
	androidUi.set({ agent: AGENT_START, debug: DEBUG_START, runningSince: null, term: TERM_NONE, receive: null, bench: BENCH_START, ended: false, phase: "landing" });
	setAgentLinkApi(null);
	setAgentApi(null);
};

test("agent: opening AI closes Debug and the drawer, and each of them closes AI", (t) => {
	t.after(resetAgent);
	androidUi.set({ ...RUNNING, debug: DEBUG_START, phase: "phone", layout: "stack" });
	uiPanel("more");
	assert.deepEqual([agentShown(androidUi.get()), sideOpen(androidUi.get())], [false, true], "More is the Settings panel");
	uiAgentPanel(true);
	assert.deepEqual([panelOf(), agentShown(androidUi.get()), sideOpen(androidUi.get())], ["ai", true, true], "More closes");
	uiDebugOpen(true);
	assert.deepEqual([agentShown(androidUi.get()), debugShown(androidUi.get()), sideOpen(androidUi.get())], [false, true, true], "Debug takes the side panel");
	uiAgentPanel(true);
	assert.deepEqual([debugShown(androidUi.get()), agentShown(androidUi.get())], [false, true], "AI takes it back");
	uiPhonesOpen(true);
	assert.deepEqual([agentShown(androidUi.get()), phonesShown(androidUi.get())], [false, true], "the drawer takes it");
	uiAgentPanel(true);
	assert.deepEqual([phonesShown(androidUi.get()), debugShown(androidUi.get()), agentShown(androidUi.get())], [false, false, true], "one at a time");
	uiAgentPanel(false);
	assert.deepEqual([panelOf(), sideOpen(androidUi.get())], [null, false]);
});

test("agent: no tile while a share is received, none before the phone runs", (t) => {
	t.after(resetAgent);
	const on = { ...androidUi.get(), ...RUNNING, phase: "phone" as const };
	assert.equal(agentOff(on), false);
	const offs: Partial<AndroidUi>[] = [
		{ runningSince: null }, { ended: true }, { receive: { stage: "joining" } }, { receive: { stage: "words", words: ["a", "b"] } },
		{ receive: { stage: "receiving", n: 1, total: 2, via: "direct" } },
	];
	for (const off of offs) assert.equal(agentOff({ ...on, ...off }), true, JSON.stringify(off));
	assert.equal(agentOff({ ...on, receive: { stage: "ended", text: "x" } }), false, "a receive that ended");
	assert.equal(agentOff({ ...on, term: TERM_NONE }), false, "the tile comes with the running phone, before the exec path serves");
	// The tile cannot open the panel then, and an open panel stops showing.
	androidUi.set({ runningSince: null, phase: "landing" });
	uiAgentPanel(true);
	assert.equal(panelOf(), null, "not opened before the phone runs");
	androidUi.set({ ...RUNNING, phase: "phone" });
	uiAgentPanel(true);
	assert.equal(agentShown(androidUi.get()), true);
	androidUi.set({ receive: { stage: "joining" } });
	assert.deepEqual([panelOf(), agentShown(androidUi.get()), sideOpen(androidUi.get())], ["ai", false, false], "a share that arrives hides it");
	const rail = readFileSync(new URL("../src/components/android/Rail.tsx", import.meta.url), "utf8");
	assert.match(rail, /<Item id="row-ai" p="ai" controls="ai-panel"[^\n]*off=\{agentIsOff\}/, "the rail's AI is off while agentOff");
});

test("agent: each phone number keeps its own state", (t) => {
	t.after(resetAgent);
	androidUi.set({ ...RUNNING, phase: "phone", agent: AGENT_START, debug: DEBUG_START });
	uiAgentLink(0, linkUi("waiting"), "own");
	uiAgentLink(1, linkUi("connected", { who: "made-up-ai", path: "direct" }), "program");
	uiAgent(1, () => ({ state: "driving", by: "agent" }));
	const s = androidUi.get();
	assert.deepEqual([agentOf(s, 0).link?.state, agentOf(s, 0).net, agentOf(s, 0).linked, agentTile(agentOf(s, 0)).mark], ["waiting", "own", true, "link on"]);
	assert.deepEqual([agentOf(s, 1).link?.state, agentOf(s, 1).net, agentOf(s, 1).by, agentTile(agentOf(s, 1)).mark], ["connected", "program", "agent", "on"]);
	assert.deepEqual([agentOf(s, 2).linked, agentTile(agentOf(s, 2))], [false, { mark: null, tone: "off" }], "a phone with no state");
	// The tile and the panel read the tab's phone.
	uiPhoneNumber(1);
	assert.equal(agentTile(agentOf(androidUi.get())).mark, "on");
	// Phone 0's link goes off: it reads ended there, phone 1's stays connected; the relay's look is this computer's.
	uiAgentLink(0, linkUi("off"), "own");
	assert.deepEqual([linkShown(agentOf(androidUi.get(), 0))?.state, linkShown(agentOf(androidUi.get(), 1))?.state], ["ended", "connected"]);
	uiAgentRelay("running");
	assert.deepEqual([androidUi.get().agent.relay, androidUi.get().agent.phone], ["running", 1]);
});

test("ai panel: an ended link that is still on reads waiting; when step 1 shows open", () => {
	const l = (state: LinkUi["state"], on = true): LinkUi => ({ on, state, shown: null, words: null, who: null, path: null });
	// An ended link that is still on takes a new AI: the panel reads it as waiting; the rest is as linkShown gives it.
	const ag = (state: LinkUi["state"], on: boolean): AgentUi => ({ ...AGENT_NONE, link: l(state, on), linked: true });
	assert.equal(panelLink(ag("ended", true))?.state, "waiting");
	assert.equal(panelLink(ag("ended", true))?.on, true);
	assert.equal(panelLink(ag("off", false))?.state, "ended", "an off link that was on stays ended");
	for (const s of ["off", "waiting", "old", "asking", "connecting", "no_path", "connected", "lost"] as const) assert.equal(panelLink(ag(s, true))?.state, s, s);
	assert.equal(panelLink(AGENT_NONE), null);
	assert.equal(firstOpen(l("waiting"), false), true);
	assert.equal(firstOpen(l("waiting"), true), false);
	assert.equal(firstOpen(l("old"), true), true, "the older program's hint sends the person to step 1");
});

test("ai panel: the first connection marks the set-up, once", (t) => {
	t.after(() => androidUi.set({ agent: AGENT_START }));
	const stored: string[] = [];
	stubGlobal(t, "localStorage", { setItem: (k: string, v: string) => stored.push(`${k}=${v}`), getItem: () => null });
	androidUi.set({ agent: AGENT_START });
	uiAgentLink(0, linkUi("waiting"), "own");
	assert.deepEqual([androidUi.get().agent.setUp, stored], [false, []]);
	uiAgentLink(0, linkUi("connected", { who: "made-up-ai" }), "program");
	assert.equal(androidUi.get().agent.setUp, true);
	assert.deepEqual(stored, ["wasmdroid.ai-set-up=1"]);
	uiAgentLink(0, linkUi("connected", { who: "made-up-ai" }), "program");
	uiAgentLink(0, linkUi("off"), "own");
	assert.deepEqual([androidUi.get().agent.setUp, stored], [true, ["wasmdroid.ai-set-up=1"]], "written once; turning the link off keeps it");
});

test("agent: the mode is off on every load and cannot go on before the human check", async (t) => {
	t.after(resetAgent);
	assert.deepEqual(androidUi.get().agent, AGENT_START, "a fresh page: no link, no human check, no look for the relay");
	assert.deepEqual([AGENT_NONE.link, AGENT_NONE.linked, linkShown(AGENT_NONE)], [null, false, null], "the mode off, no state line");
	const asked: string[] = [];
	await agentSwitch(true);
	assert.deepEqual(asked, [], "no link yet: nothing to turn on");
	setAgentLinkApi(fakeLink(asked));
	await agentSwitch(true);
	assert.deepEqual(asked, [], "before the human check the switch does nothing");
	uiAgentHuman();
	assert.equal(androidUi.get().agent.human, true);
	await agentSwitch(true);
	await agentSwitch(false);
	assert.deepEqual(asked, ["on", "off off"]);
	// Off on every load: nothing of the mode or the link is kept anywhere.
	for (const f of ["../src/agent-link.ts", "../src/components/android/AgentPanel.tsx"]) {
		const src = readFileSync(new URL(f, import.meta.url), "utf8");
		assert.ok(!/localStorage|sessionStorage|indexedDB/.test(src), f);
	}
	const panel = readFileSync(new URL("../src/components/android/AgentPanel.tsx", import.meta.url), "utf8");
	assert.match(panel, /role="switch" aria-checked=\{on\}[^>]*disabled=\{!on && !human\}/, "the switch is off until the human check");
	const main = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(main, /humanChecked = true;\n\t\tuiAgentHuman\(\);/, "the store hears of the human check where android.ts does");
});

test("agent: the link field shows only its start, and Copy asks the link for the whole", async (t) => {
	t.after(resetAgent);
	const secret = "AbCdEfGhIjKlMnOpQrStUv";
	const l = linkUi("waiting", { shown: `${LINK_START}${secret.slice(0, 4)}` });
	assert.equal(linkField(l), LINK_START, "up to #ai= and nothing of the secret: the field's … stands for all of it");
	assert.equal(linkField(linkUi("waiting", { shown: "https://wasmdroid.dev/ai" })), null, "no #ai=: no field");
	assert.equal(linkField(linkUi("off")), null, "none while the mode is off");
	assert.equal(linkField(linkUi("waiting", { on: false })), null);
	uiAgentLink(0, l, "own");
	assert.ok(!JSON.stringify(androidUi.get()).includes(secret.slice(4)), "the store has the link's start only");
	// Copy: the link puts its whole self on the clipboard; a refusal says so.
	const asked: string[] = [];
	assert.equal(await agentCopy(), false, "no link");
	setAgentLinkApi(fakeLink(asked));
	assert.equal(await agentCopy(), true);
	assert.deepEqual(asked, ["copy"]);
	setAgentLinkApi(fakeLink(asked, { copy: async () => { throw new Error("refused"); } }));
	assert.equal(await agentCopy(), false);
	const panel = readFileSync(new URL("../src/components/android/AgentPanel.tsx", import.meta.url), "utf8");
	assert.match(panel, /<span className="ai-link-field" id="ai-link"[^>]*>\{field\.replace\([^\n]*\)\}<i/, "the field shows linkField's start");
	assert.match(panel, /id="ai-copy"[^>]*onClick=\{copy\}/);
	assert.match(panel, /const copy = \(\) => void agentCopy\(\)/);
});

test("tile: the marks of each state", () => {
	const a = (o: Partial<AgentUi>): AgentUi => ({ ...AGENT_NONE, ...o });
	const rows: Array<[string, AgentUi, string | null, "off" | "on" | "wait" | "ok"]> = [
		["off", a({}), null, "off"],
		["link on, waiting", a({ link: linkUi("waiting") }), "link on", "off"],
		["no path", a({ link: linkUi("no_path") }), "link on", "off"],
		["an older program", a({ link: linkUi("old") }), "link on", "off"],
		["the accept card", a({ link: linkUi("asking") }), "needs you", "wait"],
		["connecting", a({ link: linkUi("connecting") }), "connecting", "on"],
		["connected", a({ state: "accepted", link: linkUi("connected") }), "on", "on"],
		["driving", a({ state: "driving", link: linkUi("connected") }), "on", "on"],
		["saving", a({ state: "saving", link: linkUi("connected") }), "on", "on"],
		["connection lost", a({ state: "driving", link: linkUi("lost") }), "lost", "wait"],
		["paused", a({ state: "paused", link: linkUi("connected") }), "paused", "wait"],
		["asks for the person", a({ state: "asking", link: linkUi("connected") }), "needs you", "wait"],
		["the person's turn", a({ state: "person", link: linkUi("connected") }), "your turn", "ok"],
		["stopped, the link off", a({ state: "stopped", link: linkUi("off"), linked: true }), null, "off"],
		["stopped, the link on again", a({ state: "stopped", link: linkUi("waiting") }), "link on", "off"],
		["the link ended by itself", a({ link: linkUi("ended") }), null, "off"],
		// A phone the AI opened: the tab waits for its program, with no mark, until it connects; its Stop keeps the link.
		["agent phone, waiting", a({ by: "agent", link: linkUi("waiting") }), null, "off"],
		["agent phone, connecting", a({ by: "agent", link: linkUi("connecting") }), "connecting", "on"],
		["agent phone, driving", a({ by: "agent", state: "driving", link: linkUi("connected") }), "on", "on"],
		["agent phone, stopped", a({ by: "agent", state: "stopped", link: linkUi("connected") }), null, "off"],
	];
	for (const [what, ui, mark, tone] of rows) assert.deepEqual(agentTile(ui), { mark, tone }, what);
	assert.deepEqual(Object.values(AI_MARKS).sort(), ["connecting", "link on", "lost", "needs you", "on", "paused", "your turn"]);
	// The rail's name for screen readers names every mark. The dot: blue while an AI acts or connects; amber only while
	// it needs the person or lost its link; none while paused, on the person's turn or with the link only on.
	assert.deepEqual([agentTileLabel(null), agentTileLabel("needs you")], ["AI", "AI, AI needs you"]);
	const dotOf = (ui: AgentUi) => agentDot(agentTile(ui));
	assert.deepEqual([
		dotOf(a({ state: "driving", link: linkUi("connected") })), dotOf(a({ link: linkUi("connecting") })), dotOf(a({ state: "asking", link: linkUi("connected") })),
		dotOf(a({ link: linkUi("asking") })), dotOf(a({ state: "driving", link: linkUi("lost") })), dotOf(a({ state: "paused", link: linkUi("connected") })),
		dotOf(a({ state: "person", link: linkUi("connected") })), dotOf(a({ link: linkUi("waiting") })), dotOf(a({})),
	], ["ai", "ai", "warn", "warn", "warn", null, null, null, null]);
	const rail = readFileSync(new URL("../src/components/android/Rail.tsx", import.meta.url), "utf8");
	assert.match(rail, /const dot = useAndroidUi\(\(s\) => agentDot\(agentTile\(agentOf\(s\)\)\)\);/);
	assert.match(rail, /label=\{agentTileLabel\(mark\)\}\n\t+mark=\{dot && <i className="b-rail-dot" data-tone=\{dot\} aria-hidden="true" \/>\}/);
});

/** A part of the frame drawn from the store, as the page's first paint does. */
async function drawn(file: string, name = file): Promise<string> {
	const m = await loadTsx(new URL(`../src/components/android/${file}.tsx`, import.meta.url));
	return renderToStaticMarkup(createElement(m[name] as () => null));
}
/** A made-up secret: the page shows none of it. */
const TOKEN = "Zz9yXw8vUt7sRq6pOn5mLk";
const bigRun = () => androidUi.set({ ...RUNNING, phase: "phone", layout: "wide", debug: DEBUG_START, agent: AGENT_START });

test("ai: the panel holds the switch, the masked link, Copy, the state line, the internet line and two folds; the steps are not in it", async (t) => {
	t.after(resetAgent);
	bigRun();
	uiAgentLink(0, linkUi("waiting", { shown: `${LINK_START}${TOKEN.slice(0, 4)}` }), "own");
	uiAgentStep(0, "made-up step here", "ai");
	const html = await drawn("AgentPanel");
	const order = ['role="switch" aria-checked="true"', 'id="ai-link"', 'id="ai-copy"', AI_LINK_NOTE.slice(0, 20), 'role="status"', "Set up your agent", "What your agent sees", "goes through the AI&#x27;s computer"];
	const at = order.map((x) => html.indexOf(x));
	assert.ok(at.every((i, n) => i >= 0 && (n === 0 || i > at[n - 1]!)), `${at}`);
	assert.match(html, />wasmdroid\.dev\/ai#ai=<i [^>]*>••••••••<\/i></);
	assert.ok(!html.includes(TOKEN.slice(0, 4)) && !html.includes("https://wasmdroid.dev/ai"), "the link's start only, no scheme");
	assert.equal(html.match(/<details class="ai-fold ai-fold-top"(?! open)[^>]*>/g)?.length, 2, "two folds, both closed");
	// Copy has its icon before its word; the internet line its globe, the line's subject.
	assert.match(html, /<button id="ai-copy" type="button" class="b-btn small"><svg [^>]*>[\s\S]*?<\/svg>Copy<\/button>/);
	assert.match(html, /<p class="b-note ai-net"><svg [^>]*>[\s\S]*?<\/svg>[^<]+<\/p>/);
	// Every fold's chevron leads its title, nested folds' too.
	const aiCss = readFileSync(new URL("../src/android.css", import.meta.url), "utf8");
	assert.match(aiCss, /\n\.ai-fold-chev \{ order: -1; transition: transform \.15s; \}/);
	assert.ok(!/ai-fold-top > summary \.ai-fold-chev/.test(aiCss), "one rule for both");
	assert.ok(html.includes("Waiting for your AI"));
	assert.equal(html.split("The link ends when you turn this off").length, 2, "said once");
	assert.ok(html.includes(AI_SEES_TEXT.slice(0, 20).replace(/'/g, "&#x27;")));
	assert.ok(!html.includes("made-up step here") && !html.includes("b-steps"), "the steps are the bottom panel's");
	assert.ok(!html.includes("dbg-body"), "Debug's body rule does not reach this panel");
	// Off: the switch and its note, the folds and the internet line; no link and no state line.
	androidUi.set({ agent: AGENT_START });
	const off = await drawn("AgentPanel");
	assert.ok(!off.includes('id="ai-link"') && !off.includes('id="ai-copy"') && !off.includes('class="ai-line"'));
	assert.match(off, /role="switch" aria-checked="false"[^>]*disabled=""/);
	assert.equal(off.match(/ai-fold-top/g)?.length, 2);
	assert.ok(off.includes(AI_NET.slice(0, 30)));
	// The old program's hint points at the set-up: that fold starts open.
	uiAgentLink(0, linkUi("old"), "own");
	assert.match(await drawn("AgentPanel"), /<details class="ai-fold ai-fold-top" open="">/);
});

test("ai: the panel's state LED is the link's red for no path and amber for an older program, else the rail's dot", async (t) => {
	t.after(resetAgent);
	bigRun();
	const led = async () => /<div class="ai-line" role="status"><span class="(b-led[^"]*)"/.exec(await drawn("AgentPanel"))?.[1] ?? null;
	// The link's own error and warning: the person sees that it failed.
	uiAgentLink(0, linkUi("no_path"), "own");
	assert.equal(await led(), "b-led err", "no path");
	uiAgentLink(0, linkUi("old"), "own");
	assert.equal(await led(), "b-led warn", "an older program");
	// Every other state: the rail's dot (agentDot), blue while the AI is connected, none while it waits for one.
	uiAgentLink(0, linkUi("connected"), "own");
	assert.equal(agentDot(agentTile(agentOf(androidUi.get()))), "ai");
	assert.equal(await led(), "b-led ai", "connected");
	uiAgentLink(0, linkUi("waiting"), "own");
	assert.equal(await led(), "b-led", "waiting");
});

test("ai: step 2 says how to turn the link on while the switch is off, and that the secret is hidden while it is on", async (t) => {
	t.after(resetAgent);
	bigRun();
	const step2 = async () => /<li><h3>Copy the link<\/h3><p class="relay-small">([^<]*)<\/p><\/li>/.exec(await drawn("AgentPanel"))?.[1] ?? null;
	const OFF = "Turn on Let an AI use this phone: the link and Copy show above.", ON = "The secret is hidden. Copy copies all of it.";
	assert.equal(await step2(), OFF, "a fresh page: no link yet");
	uiAgentLink(0, linkUi("waiting"), "own");
	assert.equal(await step2(), ON, "the switch on");
	assert.match(await drawn("AgentPanel"), /id="ai-link" title="The secret is hidden\. Copy copies all of it\."/, "the field's tip");
	uiAgentLink(0, linkUi("connected"), "own");
	assert.equal(await step2(), ON, "an AI connected");
	uiAgentLink(0, linkUi("off"), "own");
	assert.equal(await step2(), OFF, "the switch off again");
});

/** The AI panel's state line as drawn: its title, its hint and its LED's classes, the tags taken out. */
async function stateLine() {
	const m = /<span class="(b-led[^"]*)" aria-hidden="true"><\/span><div class="ai-line-text"><b>([\s\S]*?)<\/b>(?:<small>([\s\S]*?)<\/small>)?/.exec(await drawn("AgentPanel"));
	return m ? [m[2]!.replace(/<[^>]+>/g, ""), m[3]?.replace(/<[^>]+>/g, "") ?? null, m[1]] : null;
}

test("ai: while the AI waits for the person the panel's state line says so and how to go on; while it acts, that it uses the phone", async (t) => {
	t.after(resetAgent);
	bigRun();
	const line = stateLine;
	uiAgentLink(0, linkUi("connected"), "own");
	uiAgent(0, () => ({ state: "driving" }));
	assert.deepEqual(await line(), ["An AI uses this phone", "Touch the phone to pause it. Stop ends it.", "b-led ai"], "the AI acts");
	uiAgent(0, () => ({ state: "paused" }));
	assert.deepEqual(await line(), ["An AI uses this phone \u00b7 waiting for you", "Resume gives it the phone back. Stop ends it.", "b-led"], "paused");
	uiAgent(0, () => ({ state: "person", ask: { kind: "password", reason: "made-up reason" } }));
	assert.deepEqual(await line(), ["An AI uses this phone \u00b7 waiting for you", "Hand back when you are done. Stop ends it.", "b-led"], "the person's turn");
	uiAgent(0, () => ({ state: "driving", ask: null }));
	assert.deepEqual((await line())?.slice(0, 2), ["An AI uses this phone", "Touch the phone to pause it. Stop ends it."], "handed back");
});

test("ai: while the hand-over card asks, the panel's state line names the AI and sends the person to the card; once it goes, today's words", async (t) => {
	t.after(resetAgent);
	bigRun();
	const acts = ["\u201cmade-up-agent\u201d uses this phone", "Touch the phone to pause it. Stop ends it.", "b-led ai"];
	uiAgentLink(0, linkUi("connected", { who: "made-up-agent" }), "own");
	uiAgent(0, () => ({ state: "driving" }));
	assert.deepEqual(await stateLine(), acts, "the AI acts");
	uiAgent(0, () => ({ state: "asking", ask: { kind: "password", reason: "made-up reason" } }));
	assert.deepEqual(await stateLine(), ["\u201cmade-up-agent\u201d asks for you", "Answer on the card over the phone. Stop ends it.", "b-led warn"], "the card asks");
	uiAgent(0, () => ({ state: "driving", ask: null }));
	assert.deepEqual(await stateLine(), acts, "the card gone");
});

test("ai: Copy, pressed, asks the link to copy itself and says Copied, or why not; the page shows only the link's start", async (t) => {
	t.after(resetAgent);
	bigRun();
	const asked: string[] = [];
	setAgentLinkApi(fakeLink(asked));
	const link = linkUi("waiting", { shown: `${LINK_START}${TOKEN.slice(0, 4)}` });
	uiAgentLink(0, link, "own");
	const html = await drawn("AgentPanel");
	assert.ok(!html.includes(TOKEN.slice(0, 4)));
	assert.ok(html.includes(">wasmdroid.dev/ai#ai=<i"));
	// The panel's own Copy: the link writes its whole self (agent-link.test.ts checks what), then the button says Copied.
	const { LinkField } = await loadTsx(new URL("../src/components/android/AgentPanel.tsx", import.meta.url));
	const press = async (field: ReturnType<typeof runHooks>) => {
		(byId(field.render(), "ai-copy").props.onClick as () => void)();
		await new Promise((r) => setImmediate(r));
		return said(byId(field.render(), "ai-copy"));
	};
	// Its words after its icon (a copy icon, then a check once copied).
	const said = (b: { props: { children?: unknown } }) => [b.props.children].flat().at(-1);
	const field = runHooks(LinkField as (p: { link: typeof link }) => null, { link });
	t.after(() => field.unmount());
	assert.equal(said(byId(field.render(), "ai-copy")), COPY_LABEL);
	assert.equal(await press(field), COPIED_LABEL);
	assert.deepEqual(asked, ["copy"]);
	// A clipboard that refuses: a toast says so, and Copy stays.
	setAgentLinkApi(fakeLink(asked, { copy: async () => { throw new Error("refused"); } }));
	const refused = runHooks(LinkField as (p: { link: typeof link }) => null, { link });
	t.after(() => refused.unmount());
	assert.equal(await press(refused), COPY_LABEL);
	assert.equal(androidUi.get().toast?.msg, AI_COPY_REFUSED);
	uiPhonePress();
});

test("steps: the newest step is tinted, the person's acts are green, text is plain", async (t) => {
	t.after(resetAgent);
	bigRun();
	/** The rows drawn: who made each, whether it is tinted, what it holds. */
	const rows = async () => [...(await drawn("BottomPanel")).matchAll(/<li ([^>]*)>(.*?)<\/li>/g)].map((r) => ({ by: /data-by="(\w+)"/.exec(r[1]!)?.[1], tinted: r[1]!.includes("data-new"), html: r[2]! }));
	const tints = async () => (await rows()).map((r) => r.tinted);
	uiAgentStep(0, "You accepted", "person");
	uiAgentStep(0, 'Tap "<b>made-up</b>"', "ai");
	const got = await rows();
	assert.deepEqual(got.map((r) => [r.by, r.tinted]), [["ai", true], ["person", false]], "the AI's newest step is tinted");
	assert.match(got[0]!.html, /^<time>\d\d:\d\d:\d\d<\/time><span>Tap &quot;&lt;b&gt;made-up&lt;\/b&gt;&quot;<\/span>$/);
	assert.match(got[1]!.html, /<span>You accepted<\/span>$/);
	// Blue means the AI: a newest row of the person's, or of a link that failed, has no tint.
	uiAgentStep(0, SESSION_ROWS.stopped, "person");
	assert.deepEqual(await tints(), [false, false, false], "a person's newest row");
	for (const failed of [LINK_ROWS.dropped, LINK_ROWS.noPath]) {
		uiAgentStep(0, failed, "link");
		assert.ok((await tints()).every((x) => !x), failed);
	}
	uiAgentStep(0, LINK_ROWS.asked, "link");
	assert.deepEqual((await tints()).slice(0, 2), [true, false], "the AI asking to connect");
	const css = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	assert.match(css, /\n#android \.b-steps li\[data-new\] \{ color: var\(--ai\); background: [^}]*var\(--ai\)/);
	assert.match(css, /\n#android \.b-steps li\[data-by="person"\] \{[^}]*var\(--ok-text\)/);
});

test("rail: the AI dot only while an AI is connected", async (t) => {
	t.after(resetAgent);
	bigRun();
	const dot = async () => /<i class="b-rail-dot" data-tone="(\w+)"/.exec(await drawn("Rail"))?.[1] ?? null;
	const set = async (a: Partial<AgentUi>) => (androidUi.set({ agent: { ...AGENT_START, phones: { 0: { ...AGENT_NONE, ...a } } } }), await dot());
	assert.equal(await set({}), null, "off");
	assert.equal(await set({ link: linkUi("waiting") }), null, "link on");
	assert.equal(await set({ state: "accepted", link: linkUi("connected") }), "ai");
	assert.equal(await set({ state: "driving", link: linkUi("connected") }), "ai");
	assert.equal(await set({ state: "paused", link: linkUi("connected") }), null, "paused");
	assert.equal(await set({ state: "person", link: linkUi("connected") }), null, "your turn");
	assert.equal(await set({ state: "asking", link: linkUi("connected") }), "warn");
	assert.equal(await set({ state: "driving", link: linkUi("lost") }), "warn");
});

test("ai: on a phone an AI opened the panel shows that phone's card", async (t) => {
	t.after(resetAgent);
	bigRun();
	uiAgent(0, () => ({ by: "agent", state: "stopped" }));
	const html = await drawn("AgentPanel");
	assert.ok(html.includes("The AI opened this phone.") && html.includes("Let the AI go on") && html.includes("What the AI sees"));
	assert.ok(!html.includes('role="switch"') && !html.includes('id="ai-link"'), "no switch or link there");
});

test("bench: opening a panel closes the open one; a press on the open one closes it", (t) => {
	t.after(resetBench);
	androidUi.set({ ...RUNNING, phase: "phone", layout: "wide", bench: BENCH_START });
	for (const p of ["phones", "files", "debug", "ai", "net", "settings"] as const) {
		uiPanel(p);
		assert.equal(panelOf(), p, "one at a time");
	}
	uiPanelToggle("settings");
	assert.equal(panelOf(), null, "a press on the open one closes it");
	uiPanelToggle("net");
	uiPanelToggle("files");
	assert.equal(panelOf(), "files", "a press on another one opens that");
	uiPanelToggle("files");
	assert.equal(panelOf(), null);
	uiPanel("debug");
	uiPanel(null);
	assert.equal(panelOf(), null);
	// More is the phone layout's: on a wide page it opens Settings, and a press on More closes that.
	uiPanel("more");
	assert.equal(panelOf(), "settings");
	uiPanelToggle("more");
	assert.equal(panelOf(), null);
	// Wide, the side panel and the bottom panel stay open side by side; a press on the shown tab closes the bottom one.
	uiPanel("debug");
	uiBottomToggle("crashes");
	assert.deepEqual([panelOf(), androidUi.get().bench.bottom, androidUi.get().bench.bottomOpen], ["debug", "crashes", true]);
	uiBottomToggle("logcat");
	assert.deepEqual([androidUi.get().bench.bottom, androidUi.get().bench.bottomOpen], ["logcat", true], "another tab: the panel stays open on it");
	uiBottomToggle("logcat");
	assert.deepEqual([androidUi.get().bench.bottom, androidUi.get().bench.bottomOpen, panelOf()], ["logcat", false, "debug"]);
	uiBottom("transfers", false);
	assert.deepEqual([androidUi.get().bench.bottom, androidUi.get().bench.bottomOpen], ["transfers", false], "a tab picked, the panel closed");
	// The command list and the shortcuts list lie over the page: the panels stay.
	uiPalette("commands");
	uiPalette("keys");
	assert.deepEqual([androidUi.get().bench.palette, panelOf()], ["keys", "debug"]);
	uiPalette(null);
	// The phone layout: each panel is a sheet, and so is a bottom tab; one sheet at a time.
	androidUi.set({ layout: "stack" });
	uiPanel("more");
	assert.equal(panelOf(), "more");
	uiBottom("logcat");
	assert.deepEqual([panelOf(), androidUi.get().bench.bottomOpen], [null, true], "the tab's sheet closes More");
	uiPanel("files");
	assert.deepEqual([panelOf(), androidUi.get().bench.bottomOpen], ["files", false], "Files closes the tab's sheet");
	// Debug and AI do not open while they are off (no phone runs).
	androidUi.set({ runningSince: null });
	uiPanel("debug");
	uiPanelToggle("ai");
	assert.equal(panelOf(), "files", "refused: the open panel stays");
});

test("bench: Debug, AI, Phones and Files openers keep their names and set bench.panel", (t) => {
	t.after(resetBench);
	androidUi.set({ ...RUNNING, phase: "phone", layout: "wide", bench: BENCH_START, debug: DEBUG_START });
	uiDebugOpen(true);
	assert.deepEqual([panelOf(), debugShown(androidUi.get())], ["debug", true]);
	uiAgentPanel(true);
	assert.deepEqual([panelOf(), agentShown(androidUi.get()), debugShown(androidUi.get())], ["ai", true, false]);
	uiPhonesOpen(true);
	assert.deepEqual([panelOf(), phonesShown(androidUi.get()), agentShown(androidUi.get())], ["phones", true, false]);
	uiFiles({ filesOpen: true });
	assert.deepEqual([panelOf(), filesShown(androidUi.get()), phonesShown(androidUi.get())], ["files", true, false]);
	uiDebugOpen(false);
	uiAgentPanel(false);
	uiPhonesOpen(false);
	assert.equal(panelOf(), "files", "closing a panel that is not open leaves the open one");
	uiFiles({ filesTab: "Music" });
	assert.equal(panelOf(), "files", "Files' other fields leave it open");
	uiFiles({ filesOpen: false, filesTab: "Download" });
	assert.equal(panelOf(), null);
	// bench.panel is the one record of what is open: the old flags are gone.
	const s = androidUi.get();
	for (const [part, key] of [[s, "popover"], [s, "filesOpen"], [s.debug, "open"], [s.agent, "open"], [s.phones, "open"], [s.phones, "landing"], [s.term, "shown"]] as const) {
		assert.ok(!(key in part), key);
	}
});

test("bench: showTerm opens the terminal tab in wide and the sheet in the phone layout", (t) => {
	t.after(resetBench);
	androidUi.set({ ...RUNNING, phase: "phone", layout: "wide", bench: BENCH_START });
	uiPanel("files");
	showTerm();
	assert.deepEqual([androidUi.get().bench.bottom, androidUi.get().bench.bottomOpen, termShown(androidUi.get()), panelOf()], ["terminal", true, true, "files"], "wide: its tab, Files beside it");
	uiTerm({ state: "open", shape: "pty" });
	hideTerm();
	assert.deepEqual([termShown(androidUi.get()), androidUi.get().bench.bottomOpen, androidUi.get().term.state], [false, false, "open"], "hidden, the shell runs on");
	// The phone layout: the sheet, one at a time with More and Files.
	androidUi.set({ layout: "stack", bench: BENCH_START });
	openMore();
	showTerm();
	assert.deepEqual([termShown(androidUi.get()), panelOf()], [true, null], "the sheet: More closes");
	uiFiles({ filesOpen: true });
	assert.deepEqual([termShown(androidUi.get()), panelOf(), androidUi.get().term.state], [false, "files", "open"], "Files hides the sheet");
	showTerm();
	openMore();
	assert.deepEqual([termShown(androidUi.get()), panelOf()], [false, "more"], "More hides it");
	// The Terminal tab toggles the terminal (commands.ts toggleTerm, which the command list runs too).
	const tabs = readFileSync(new URL("../src/components/android/BottomPanel.tsx", import.meta.url), "utf8");
	assert.match(readFileSync(new URL("../src/commands.ts", import.meta.url), "utf8"), /export function toggleTerm\(\) \{\n\tconst s = androidUi\.get\(\), \{ term, layout \} = s;\n\tif \(termShown\(s\)\) return hideTerm\(\);/);
	assert.match(tabs, /import \{ showTab, toggleTerm \} from "\.\.\/\.\.\/commands\.ts";/);
	assert.match(tabs, /onClick=\{t === "terminal" \? toggleTerm : \(\) => uiBottomToggle\(t\)\}/);
});

test("bench: a crossing keeps the open panel and ends only the other layout's shell", (t) => {
	t.after(resetBench);
	const S = { w: 1080, h: 1920 }, calls: string[] = [];
	// The session ends a shell of the other layout's shape (android-term.test.ts); the store tells it of each crossing.
	setTermApi({ layoutChanged: (l: string) => void calls.push(l) } as unknown as TermApi);
	androidUi.set({ ...RUNNING, phase: "phone", bench: BENCH_START });
	setLayout({ w: 1440, h: 900 }, S);
	calls.length = 0;
	uiPanel("debug");
	showTerm();
	let sets = 0;
	const off = androidUi.subscribe(() => sets++);
	setLayout({ w: 880, h: 800 }, S);
	off();
	assert.deepEqual([androidUi.get().layout, panelOf(), termShown(androidUi.get()), calls, sets], ["stack", null, true, ["stack"], 1], "one sheet: the open terminal's");
	setLayout({ w: 1440, h: 900 }, S);
	assert.deepEqual([androidUi.get().layout, termShown(androidUi.get()), calls], ["wide", true, ["stack", "wide"]], "back on a wide page too");
	calls.length = 0;
	setLayout({ w: 880, h: 800 }, S);
	hideTerm();
	setLayout({ w: 880, h: 800 }, S);
	assert.deepEqual(calls, ["stack"], "no crossing: no call");
	// More turns into Settings on a wide page, and back into More on a phone (it holds Settings there).
	uiPanel("more");
	assert.equal(panelOf(), "more");
	setLayout({ w: 1440, h: 900 }, S);
	assert.deepEqual([androidUi.get().layout, panelOf(), calls], ["wide", "settings", ["stack", "wide"]]);
	setLayout({ w: 1600, h: 900 }, S);
	setLayout({ w: 880, h: 800 }, S);
	assert.deepEqual([panelOf(), calls], ["more", ["stack", "wide", "stack"]]);
	// The bottom panel on another tab stays as it is.
	uiBottom("logcat");
	setLayout({ w: 1440, h: 900 }, S);
	assert.deepEqual([androidUi.get().bench.bottom, androidUi.get().bench.bottomOpen], ["logcat", true]);
});

test("bench: on load Phones is open in wide and nothing in the phone layout", async (t) => {
	const S = { w: 1080, h: 1920 };
	const writes: string[] = [];
	const store = { getItem: () => null, setItem: (k: string) => void writes.push(k), removeItem: (k: string) => void writes.push(k) };
	stubGlobal(t, "localStorage", store);
	stubGlobal(t, "sessionStorage", store);
	// Each load is a fresh copy of the store's module.
	const load = async (tag: string): Promise<typeof import("../src/android-ui.ts")> => await import(`../src/android-ui.ts?load=${tag}`);
	const wide = await load("wide");
	assert.deepEqual(wide.androidUi.get().bench, BENCH_START, "nothing open before the page is measured");
	wide.setLayout({ w: 1440, h: 900 }, S);
	assert.deepEqual([wide.androidUi.get().layout, wide.androidUi.get().bench.panel], ["wide", "phones"]);
	wide.uiPanel(null);
	wide.setLayout({ w: 880, h: 800 }, S);
	wide.setLayout({ w: 1440, h: 900 }, S);
	assert.equal(wide.androidUi.get().bench.panel, null, "only the load opens it");
	const stack = await load("stack");
	stack.setLayout({ w: 390, h: 844 }, S);
	assert.deepEqual([stack.androidUi.get().layout, stack.androidUi.get().bench], ["stack", BENCH_START], "no sheet");
	stack.setLayout({ w: 1440, h: 900 }, S);
	assert.equal(stack.androidUi.get().bench.panel, null, "a later crossing opens nothing");
	// The page does not remember the last panel.
	wide.uiPanel("debug");
	wide.uiPanelToggle("net");
	assert.deepEqual(writes, []);
});

test("bench: closed notices come back when their cause comes again", (t) => {
	t.after(() => {
		resetBench();
		androidUi.set({ phonesWarn: null, error: null, fresh: null, relay: null, net: null, lastStopped: null });
	});
	const closed = () => androidUi.get().bench.closed;
	const shows = (id: NoticeId) => noticeCause(androidUi.get(), id) !== null && !closed().includes(id);
	androidUi.set({ bench: BENCH_START, phonesWarn: null });
	uiPhonesWarn("These phones outgrow this computer");
	uiNoticeClose("phones-warn");
	assert.deepEqual([closed(), shows("phones-warn")], [["phones-warn"], false]);
	uiPhonesWarn("These phones outgrow this computer");
	assert.equal(shows("phones-warn"), false, "the same cause, still there: it stays closed");
	uiPhonesWarn(null);
	assert.deepEqual(closed(), [], "its cause went");
	uiPhonesWarn("These phones outgrow this computer");
	assert.equal(shows("phones-warn"), true, "and came again");
	// A new cause in the old one's place comes again too: another error.
	uiError("Android cannot start", "first");
	uiNoticeClose("android-error");
	assert.equal(shows("android-error"), false);
	uiError("Android cannot start", "second");
	assert.equal(shows("android-error"), true);
	// One closed while its cause is away waits for it, and shows when it comes.
	uiNoticeClose("fresh");
	uiFresh("dark screen", "?fresh=1");
	assert.equal(shows("fresh"), true);
	// The relay that does not answer: the internet back, then off again.
	uiRelay({ kind: "own", url: "wss://relay.example.com/", host: "relay.example.com", loopback: false, typed: true }, { kind: "own", url: "wss://relay.example.com/" }, AT);
	setNet("off");
	uiNoticeClose("relay-down");
	assert.equal(shows("relay-down"), false);
	setNet("on");
	setNet("off");
	assert.equal(shows("relay-down"), true);
	// The last visit's stop is the landing's: a phone running takes its cause away.
	androidUi.set({ phase: "landing" });
	uiLastStopped({ mailto: "mailto:x", gmail: "https://mail.google.com/x" });
	uiNoticeClose("last-stopped");
	androidUi.set({ phase: "phone" });
	androidUi.set({ phase: "landing" });
	assert.equal(shows("last-stopped"), true);
	// The bell holds the open notices and shows them again; closed notices stay closed meanwhile.
	uiNoticeClose("phones-warn");
	uiBell();
	const open = noticesOf(androidUi.get()).map((n) => n.id);
	assert.ok(open.length > 0 && !open.includes("phones-warn"));
	assert.deepEqual([androidUi.get().bench.bell, closed()], [open, ["phones-warn"]]);
	uiBell();
	assert.deepEqual(androidUi.get().bench.bell, []);
});

// The Phones panel: New phone's pick, the stage's Continue, Save from the status bar, the CPUs control, Open here's reload.
const SAVED_17 = { id: "0123456789abcdef", made: "2026-12-29T10:00:00Z", bytes: 1.2e9, cpus: 4, memoryMiB: 2048, width: 1080, height: 1920, android: "17" as const, mine: true, slower: null };
const TAB_17 = { n: 1, v: "17" as const, id: "0123456789abcdef", name: "Your phone", saved: true };
const part = (f: string) => readFileSync(new URL(`../src/components/android/${f}`, import.meta.url), "utf8");
const androidTs = () => readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
/** A landing on 17 that offers its saved phone. */
const offering = () => androidUi.set({ phase: "landing", welcome: { note: null }, savedPhone: SAVED_17, tab: TAB_17, newPick: false, kind: "full", saving: false, share: null, receive: null, toast: null });
const landingReset = () => {
	uiAndroid({ android: "17", versions: ["17"], freshNote: null, kind: "full" });
	androidUi.set({ phase: "landing", welcome: null, savedPhone: null, tab: null, newPick: false, saving: false, share: null, toast: null });
};

test("phones: a version pick sets the stage to Start Android N (#start-new's choice)", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const session = new Map<string, string>(), local: string[] = [], went: string[] = [];
	stubGlobal(t, "sessionStorage", { setItem: (k: string, v: string) => void session.set(k, v), getItem: (k: string) => session.get(k) ?? null, removeItem: (k: string) => void session.delete(k) });
	stubGlobal(t, "localStorage", { setItem: (k: string, v: string) => void local.push(`${k}=${v}`), getItem: () => null });
	stubGlobal(t, "location", { href: "https://wasmdroid.dev/?wisp=0", assign: (h: string) => void went.push(h) });
	t.after(landingReset);
	uiAndroid({ android: "17", versions: ALL, freshNote: null, kind: "full" });
	offering();
	assert.equal(stageContinues(androidUi.get()), true, "the saved phone first");
	// The version this page runs: the stage starts a new phone of it, nothing reloads.
	pickNewPhone("17", "full");
	assert.equal(stageContinues(androidUi.get()), false);
	assert.equal(startLabel("17", stageContinues(androidUi.get()), "Your phone"), "Start Android 17");
	assert.deepEqual([went, local, [...session.keys()]], [[], [], []]);
	// Another version reloads on it, and its load's stage starts New phone too, even where it keeps a saved phone.
	offering();
	pickNewPhone("16", "full");
	assert.equal(went.length, 1);
	assert.equal(new URL(went[0]!, "https://wasmdroid.dev/").searchParams.get("android"), "16");
	assert.equal(takeNewPick(sessionStorage), true);
	assert.equal(takeNewPick(sessionStorage), false, "read once");
	// 17 L on 17 is the kind's reload; 17 from 15 stores the full kind before the switch.
	pickNewPhone("17", "lite");
	assert.ok(local.includes(`${KIND_KEY}=lite`) && session.has(NEW_PICK_KEY));
	assert.equal(went.length, 2);
	session.clear();
	uiAndroid({ android: "15", versions: ALL, freshNote: null, kind: "full" });
	pickNewPhone("17", "full");
	assert.ok(local.includes(`${KIND_KEY}=full`) && local.indexOf(`${KIND_KEY}=full`) < local.indexOf(`${ANDROID_KEY}=17`), local.join(" "));
	assert.equal(new URL(went[2]!, "https://wasmdroid.dev/").searchParams.get("android"), "17");
	// A save that writes holds a pick of another version: nothing reloads and no pick is kept.
	session.clear();
	androidUi.set({ saving: true });
	pickNewPhone("16", "full");
	assert.deepEqual([went.length, session.size, androidUi.get().toast], [3, 0, { msg: SAVE_HOLDS, stay: true }]);
	// The stage reads it, and Start then makes #start-new's choice; the load takes a kept pick.
	assert.match(part("StartBlock.tsx"), /const continues = useAndroidUi\(stageContinues\);/);
	const page = androidTs();
	assert.match(page, /const ringContinues = \(\) => !!androidUi\.get\(\)\.welcome && !!offered && !androidUi\.get\(\)\.newPick;/);
	assert.match(page, /const pressStart = pageAction\("start", \(\) => choose\(ringContinues\(\) \? "continue" : "new"\)\);/);
	assert.match(page, /else if \(t\?\.closest\("#start"\)\) pressStart\(\);\n\telse if \(t\?\.closest\("#continue-saved"\)\) choose\("continue"\);\n\telse if \(t\?\.closest\("#start-new"\)\) choose\("new"\);/);
	assert.match(page, /if \(takeNewPick\(sessionStorage\)\) uiNewPick\(true\);/);
	// Each item of the list picks through pickNewPhone; it shows checked once picked, none while the stage continues.
	const list = part("AndroidSwitch.tsx");
	assert.match(list, /onClick=\{\(\) => \(running \? chooseAndroid\(v\) : pickNewPhone\(v, kind\)\)\}/);
	assert.match(list, /const picked = useAndroidUi\(\(s\) => \(running \? s\.android === v : s\.android === v && s\.kind === kind && !stageContinues\(s\)\)\);/);
});

test("phones: Continue <name> on the stage for a saved phone", (t) => {
	t.after(landingReset);
	offering();
	assert.equal(stageContinues(androidUi.get()), true);
	assert.equal(startLabel("17", true, "Your phone"), "Continue Your phone");
	// Only a saved phone this page continues, while its card offers it.
	androidUi.set({ savedPhone: { ...SAVED_17, mine: false } });
	assert.equal(stageContinues(androidUi.get()), false, "another build's save: the update card's");
	androidUi.set({ savedPhone: SAVED_17, welcome: null });
	assert.equal(stageContinues(androidUi.get()), false, "no card offers it");
	// The stage's label is it; Recent's Continue (#continue-saved) continues the same phone.
	const block = part("StartBlock.tsx");
	assert.match(block, /: startLabel\(android, continues, name\);/);
	assert.match(part("SaveCards.tsx"), /<button id="continue-saved" type="button" className="b-btn small" disabled=\{!ready\}>\{CONTINUE_LABEL\}<\/button>/);
});

test("status: #status-save runs Save my phone, and is disabled while Save is", (t) => {
	t.after(resetBench);
	const bar = part("StatusBar.tsx");
	// Save my phone's command (commands.ts, as ⌘S): Phones opens first, so the first save's name card is in a shown
	// panel; then #row-save's own action, or with that card open the card's own Save (commands.test.ts).
	const commands = readFileSync(new URL("../src/commands.ts", import.meta.url), "utf8");
	assert.match(commands, /function saveMyPhone\(\) \{\n\tflushSync\(\(\) => uiPanel\("phones"\)\);\n\tif \(androidUi\.get\(\)\.saveName\) answerSaveName\(true\);\n\telse kept\.save\?\.\(\);\n\}/);
	assert.match(commands, /\tsave: saveMyPhone,\n/);
	const tag = (src: string, id: string) => new RegExp(`<button id="${id}" [^>]*>`).exec(src)?.[0] ?? "";
	const save = tag(part("ThisPhone.tsx"), "row-save"), status = tag(bar, "status-save");
	for (const a of ["disabled={ended}", "aria-disabled={saving || undefined}"]) {
		assert.ok(save.includes(a), `#row-save ${a}`);
		assert.ok(status.includes(a), `#status-save ${a}`);
	}
	assert.match(status, /onClick=\{saveFromStatus\}/);
	assert.match(bar, /const saveFromStatus = \(\) => runCommand\("save"\);/);
	assert.match(bar, /const saving = useAndroidUi\(\(s\) => s\.saving\);/);
	// Its words: how long ago this phone was saved (savedAgo), the LED green while it is.
	assert.match(bar, /const savedAt = useAndroidUi\(tabSavedAt\);/);
	assert.match(bar, /<i className=\{`b-led\$\{savedAt === null \? "" : " ok"\}`\} aria-hidden="true" \/>\{savedAgo\(Date\.now\(\), savedAt\)\}/);
	// From any open panel, Phones takes its place.
	androidUi.set({ ...RUNNING, phase: "phone", layout: "wide", bench: BENCH_START });
	uiPanel("debug");
	uiPanel("phones");
	assert.equal(panelOf(), "phones");
});

test("cpus: the segmented control sets #cpus and fires its change", (t) => {
	const select = Object.assign(new EventTarget(), { value: "4", disabled: false, options: [{ value: "4" }, { value: "8" }] });
	const seen: string[] = [];
	select.addEventListener("change", (e) => void seen.push(`${select.value} ${e.bubbles}`));
	stubGlobal(t, "document", { getElementById: (id: string) => (id === "cpus" ? select : null) });
	t.after(() => androidUi.set({ cpus: null, cpusOffered: [] }));
	pickCpus(8);
	assert.deepEqual(seen, ["8 true"], "the value set, then a change as a pick of the select fires");
	pickCpus(8);
	assert.deepEqual(seen, ["8 true"], "the count it shows already: no change");
	// A count the select does not offer, or a select that is off, stays as it is.
	Object.assign(select, { value: "4", options: [{ value: "4" }] });
	pickCpus(8);
	Object.assign(select, { options: [{ value: "4" }, { value: "8" }], disabled: true });
	pickCpus(8);
	assert.deepEqual([seen, select.value], [["8 true"], "4"]);
	// The store has the count and the counts offered (android.ts's cpusShown); the control draws them.
	uiCpus(4, [4, 8]);
	assert.deepEqual([androidUi.get().cpus, androidUi.get().cpusOffered], [4, [4, 8]]);
	assert.match(androidTs(), /\tuiCpus\(c\.cpus, c\.offered\);\n\tcpusFill\(c\.offered, c\.cpus\);/);
	const seg = part("CpuSeg.tsx");
	assert.match(seg, /<button key=\{n\} type="button" role="radio" aria-checked=\{cpus === n\} disabled=\{offered\.length < 2 \|\| !offered\.includes\(n\)\} onClick=\{\(\) => pickCpus\(n\)\}>\{n\}<\/button>/);
	assert.match(seg, /\(\[4, 8\] as const\)\.map/);
	assert.match(part("PhonesPanel.tsx"), /<CpuSeg \/>/);
});

test("phones: an Open here reload opens Phones once the phone runs, never a sheet at the load, and its toast shows then", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	t.after(() => {
		resetBench();
		androidUi.set({ phones: { ...androidUi.get().phones, toast: null } });
	});
	const toast = () => androidUi.get().phones.toast;
	// Wide: Phones is open from the load or not; the phone's start opens it with the toast.
	androidUi.set({ phase: "landing", layout: "wide", bench: BENCH_START, phones: { ...androidUi.get().phones, toast: null } });
	phonesAtPhone("Opened in this tab. x stays saved.");
	assert.deepEqual([panelOf(), toast()], [null, null], "nothing before the phone runs");
	setPhase("phone");
	assert.deepEqual([panelOf(), toast()], ["phones", "Opened in this tab. x stays saved."]);
	// Once: a later start opens nothing.
	uiPanel(null);
	setPhase("landing");
	setPhase("phone");
	assert.equal(panelOf(), null);
	// The phone layout: no sheet over the phone, the toast alone.
	androidUi.set({ phase: "landing", layout: "stack", bench: BENCH_START, phones: { ...androidUi.get().phones, toast: null } });
	phonesAtPhone("Opened in this tab. y stays saved.");
	setPhase("phone");
	assert.deepEqual([panelOf(), toast()], [null, "Opened in this tab. y stays saved."]);
	// android.ts hands the load's flag to it, and opens no panel of its own at the load.
	const page = androidTs();
	assert.match(page, /const d = takeDrawerFlag\(sessionStorage\);\n\tif \(d\) phonesAtPhone\(d\.toast\);/);
	assert.ok(!/takeDrawerFlag\(sessionStorage\);\n\tif \(d\) \{\n\t\tuiPhonesOpen\(true\)/.test(page));
});

test("renameTabPhone: a saved phone's name goes through phonesApi's rename, an unsaved one's into the tab; no api: renamed", async (t) => {
	t.after(() => {
		setPhonesApi(null);
		androidUi.set({ tab: null });
	});
	const asked: Array<[string, string, string]> = [];
	const api: PhonesApi = { refresh: async () => {}, runs: async () => "", open: async () => {}, openHere: async () => {}, download: async () => null, remove: async () => null, start: async () => null,
		rename: async (k, name) => (asked.push([k.v, k.id, name]), name === "taken" ? "refused" : null) };
	setPhonesApi(api);
	androidUi.set({ tab: TAB_17 });
	assert.equal(await renameTabPhone("lake"), null);
	assert.deepEqual(asked, [["17", TAB_17.id, "lake"]]);
	assert.equal(androidUi.get().tab?.name, TAB_17.name, "the drawer's rename names the tab (android.ts), not this call");
	assert.equal(await renameTabPhone("taken"), "refused");
	// Unsaved: the tab's name, which its first save takes; the api is not asked.
	androidUi.set({ tab: { ...TAB_17, saved: false } });
	assert.equal(await renameTabPhone("pond"), null);
	assert.equal(androidUi.get().tab?.name, "pond");
	assert.equal(asked.length, 2);
	// No api yet (a saved phone): nothing to refuse it.
	setPhonesApi(null);
	androidUi.set({ tab: TAB_17 });
	assert.equal(await renameTabPhone("brook"), null);
	androidUi.set({ tab: null });
	assert.equal(await renameTabPhone("brook"), null, "no tab phone");
});
