// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which Wisp relay the phone's internet goes through, and how a typed one is checked, kept and hidden
// (src/wasmdroid-relay.ts), android.ts's use of it (read as text), and the Internet panel that shows it: its cards, the
// route line, the relay guide and its back link, the local network.
//
//   node --test web/test/wasmdroid-relay.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	OURS, RELAY_KEY, cardOf, checkOwnRelay, choiceRow, chooseOurRelay, chooseOwnRelay, hideRelay, readRelay, relayDown, relayFact, relayFor, relayLabel,
	relayReport, relayRow, withoutWisp, type RelayAt, type RelayChoice, type RelayUse,
} from "../src/wasmdroid-relay.ts";
import { netOfLog } from "../src/android-view.ts";
import {
	LAN_NONE, LAN_OTHER, LAN_THIS, RELAY_AI, RELAY_AI_TITLE, RELAY_CHECK, RELAY_EMPTY, RELAY_GUIDE_LEAD, RELAY_HAND, RELAY_HAND_TITLE, RELAY_IN_USE, RELAY_NEEDS_WSS,
	RELAY_NO_HASH, RELAY_NO_LOGIN, RELAY_NOT_ADDRESS, RELAY_NOT_KEPT, RELAY_OS_LABEL, RELAY_OURS, RELAY_OURS_LINE, RELAY_OURS_TAG, RELAY_OWN, RELAY_OWN_LINE, RELAY_OWN_TAG,
	RELAY_PLACEHOLDER, RELAY_RUN_NOTE, RELAY_SCHEME, RELAY_SEES, RELAY_SEES_TITLE, RELAY_SERVER, RELAY_SERVER_EXAMPLE, RELAY_SERVER_LINE, RELAY_SERVER_NAME, RELAY_SERVER_TITLE,
	RELAY_SOURCE_LINK, RELAY_STEP_CHECK, RELAY_STEP_RUN, RELAY_STEP_TERMINAL, RELAY_STEP_USE, RELAY_STOP, RELAY_STOP_LOCAL, RELAY_TERMINAL, RELAY_URL_LABEL, RELAY_USE_MINE,
	RELAY_USE_NOTE, lanTitle, relayCommand, relayLink, relayScriptUrl, routeOf, statusRelay,
} from "../src/wasmdroid-text.ts";
import {
	RANGES_NONE, TERM_NONE, androidUi, panelShown, relayBackShown, uiAgent, uiAgentRelay, uiDebugOpen, uiLan, uiPanel, uiPanelToggle, uiPhoneDebug, uiPhoneNumber, uiRelay, uiRelayChosen,
} from "../src/android-ui.ts";
import { lanPhones, runningPhones } from "../src/phone-locks.ts";
import { SITE } from "../src/wasmdroid.ts";
import { fakeAt, fakeEl } from "./fake-element.ts";
import { loadTsx } from "./load-tsx.ts";
import { byId, findAll, runHooks } from "./run-hooks.ts";

const BUILT = ["wss://wasmdroid.dev/wisp/"];
const HOST = "wasmdroid.dev";
const own: RelayChoice = { kind: "own", url: "wss://relay.example.com/" };
const AT: RelayAt = { param: null, builtIn: BUILT, pageHost: HOST, open: false, local: false };
const use = (o: Partial<Parameters<typeof relayFor>[0]>) => relayFor({ ...AT, choice: OURS, ...o });
const LINK: RelayUse = { kind: "own", url: "ws://127.0.0.1:8479/", host: "127.0.0.1:8479", loopback: true, typed: false };
/** The address the local relay script's link names (RELAY_LOCAL). */
const RELAY_LOCAL_URL = "ws://127.0.0.1:6001/";

/** A storage that records every write, and the global localStorage swapped for one while `f` runs. */
function watchedStorage(start: Record<string, string> = {}) {
	const m = new Map(Object.entries(start));
	const writes: string[] = [];
	const store = {
		m, writes,
		getItem: (k: string) => m.get(k) ?? null,
		setItem: (k: string, v: string) => { writes.push(`set ${k}`); m.set(k, v); },
		removeItem: (k: string) => { writes.push(`remove ${k}`); m.delete(k); },
	};
	const during = <T>(f: () => T): T => {
		const was = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
		Object.defineProperty(globalThis, "localStorage", { value: store, configurable: true });
		try {
			return f();
		} finally {
			if (was) Object.defineProperty(globalThis, "localStorage", was);
			else delete (globalThis as { localStorage?: unknown }).localStorage;
		}
	};
	return { store, during };
}

test("checkOwnRelay: this computer's ws:// addresses and any wss:// address, normalized", () => {
	assert.deepEqual(checkOwnRelay(" ws://127.0.0.1:6001 "), { url: "ws://127.0.0.1:6001/", host: "127.0.0.1:6001", loopback: true });
	assert.deepEqual(checkOwnRelay("ws://127.1:6001/"), { url: "ws://127.0.0.1:6001/", host: "127.0.0.1:6001", loopback: true });
	assert.equal((checkOwnRelay("ws://[::1]:6001/") as { loopback: boolean }).loopback, true);
	assert.deepEqual(checkOwnRelay("WSS://Relay.Example.com/wisp/"), { url: "wss://relay.example.com/wisp/", host: "relay.example.com", loopback: false });
});

test("checkOwnRelay: each refusal and its reason", () => {
	const r = (t: string) => (checkOwnRelay(t) as { refused?: string }).refused;
	assert.equal(r("  "), RELAY_EMPTY);
	assert.equal(r("relay.example.com"), RELAY_NOT_ADDRESS);
	for (const t of ["https://relay.example.com/", "javascript:alert(1)"]) assert.equal(r(t), RELAY_SCHEME, t);
	for (const t of ["wss://wasmdroid.dev@evil.example/", "wss://u:p@relay.example.com/"]) assert.equal(r(t), RELAY_NO_LOGIN, t);
	assert.equal(r("wss://relay.example.com/#x"), RELAY_NO_HASH);
	// An empty fragment is a fragment too: a browser's WebSocket refuses the address.
	assert.equal(r("wss://relay.example.com/#"), RELAY_NO_HASH);
	for (const t of ["ws://relay.example.com/", "ws://192.168.1.5:6001/", "ws://0.0.0.0:6001/", "ws://localhost.:6001/", "ws://127.0.0.1.evil.example/"])
		assert.equal(r(t), RELAY_NEEDS_WSS, t);
});

test("checkOwnRelay: a look-alike is taken under its real host", () => {
	assert.equal((checkOwnRelay("wss://wasmdroid.dev.evil.example/") as { host: string }).host, "wasmdroid.dev.evil.example");
	assert.match((checkOwnRelay("wss://wаsmdroid.dev/") as { host: string }).host, /^xn--/); // a Cyrillic а
});

test("readRelay: no key is ours; a stored address is checked again", () => {
	assert.deepEqual(readRelay(null), OURS);
	assert.deepEqual(readRelay("wss://relay.example.com/"), own);
	for (const raw of ["ws://relay.example.com/", "garbage", ""]) assert.deepEqual(readRelay(raw), OURS, raw);
});

test("chooseOwnRelay stores only a checked address; chooseOurRelay removes it; a refusing browser is told", () => {
	const kept = new Map<string, string>();
	const store = { setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
	assert.deepEqual(chooseOwnRelay("ws://relay.example.com/", store), { refused: RELAY_NEEDS_WSS });
	assert.equal(kept.size, 0);
	assert.deepEqual(chooseOwnRelay("wss://relay.example.com", store), { choice: own });
	assert.equal(kept.get(RELAY_KEY), "wss://relay.example.com/");
	assert.equal(chooseOurRelay(store), true);
	assert.equal(kept.has(RELAY_KEY), false);
	const no = { setItem: () => { throw new Error("quota"); }, removeItem: () => { throw new Error("no"); } };
	assert.deepEqual(chooseOwnRelay("wss://relay.example.com/", no), { refused: RELAY_NOT_KEPT });
	assert.equal(chooseOurRelay(no), false);
});

test("relayFor: ours by default; ?wisp=0 is none; a link keeps today's rule", () => {
	assert.deepEqual(use({}), { servers: BUILT, use: { kind: "ours" }, linkIgnored: false });
	assert.deepEqual(use({ param: "0" }).use, { kind: "none" });
	assert.deepEqual(use({ param: "0" }).servers, []);
	assert.deepEqual(use({ param: "wss://evil.example/" }).servers, BUILT);
	assert.deepEqual(use({ param: "wss://wasmdroid.dev/wisp/" }).use, { kind: "ours" });
	assert.deepEqual(use({ param: "ws://127.0.0.1:8479/" }).use, LINK);
});

test("relayFor: a build with no relay of its own and no link has none", () => {
	assert.deepEqual(use({ builtIn: [] }), { servers: [], use: { kind: "none" }, linkIgnored: false });
});

test("relayFor: a typed relay is the only server, and no link but this computer's replaces it", () => {
	for (const param of [null, "wss://wasmdroid.dev/wisp/", "wss://evil.example/", "ws://127.0.0.1:8479/,wss://wasmdroid.dev/wisp/"]) {
		const r = use({ choice: own, param, open: true });
		assert.deepEqual(r.servers, ["wss://relay.example.com/"], String(param));
		assert.deepEqual(r.use, { kind: "own", url: "wss://relay.example.com/", host: "relay.example.com", loopback: false, typed: true }, String(param));
		assert.equal(r.linkIgnored, param !== null);
	}
	assert.deepEqual(use({ choice: own, param: "0" }), { servers: [], use: { kind: "none" }, linkIgnored: false });
});

test("relayFor: a local build uses its own relay and never a typed one", () => {
	const r = use({ choice: own, local: true, builtIn: ["ws://127.0.0.1:8497/wisp/"], pageHost: "127.0.0.1:8497" });
	assert.deepEqual(r, { servers: ["ws://127.0.0.1:8497/wisp/"], use: { kind: "local", host: "127.0.0.1:8497" }, linkIgnored: false });
	const linked = use({ choice: own, local: true, builtIn: ["ws://127.0.0.1:8497/wisp/"], pageHost: "127.0.0.1:8497", param: "ws://127.0.0.1:6001/" });
	assert.deepEqual(linked, { servers: ["ws://127.0.0.1:6001/"], use: { kind: "local", host: "127.0.0.1:6001" }, linkIgnored: false });
	assert.deepEqual(use({ local: true, builtIn: ["ws://127.0.0.1:8497/wisp/"], pageHost: "127.0.0.1:8497", param: "0" }).use, { kind: "none" });
});

test("a loopback ?wisp= link with no saved choice is the person's own relay for this visit, and nothing is written", () => {
	const { store, during } = watchedStorage();
	const r = during(() => use({ choice: readRelay(store.getItem(RELAY_KEY)), param: "ws://127.0.0.1:8479/" }));
	assert.deepEqual(r, { servers: ["ws://127.0.0.1:8479/"], use: LINK, linkIgnored: false });
	assert.deepEqual(store.writes, []);
	// The next plain visit is back on wasmdroid's relay.
	assert.deepEqual(use({ choice: readRelay(store.getItem(RELAY_KEY)) }).use, { kind: "ours" });
});

test("a ?wisp= link off this computer and off the page's host is refused on the live site, as today", () => {
	for (const param of ["wss://evil.example/", "ws://192.168.1.5:6001/", "wss://wasmdroid.dev.evil.example/", "ws://127.0.0.1:8479/,wss://evil.example/"])
		assert.deepEqual(use({ param }), { servers: BUILT, use: { kind: "ours" }, linkIgnored: false }, param);
});

test("a link that names the page's own relay is wasmdroid's, whatever else it names", () => {
	for (const param of ["wss://wasmdroid.dev/wisp/,ws://127.0.0.1:6001/", "ws://127.0.0.1:6001/,wss://wasmdroid.dev/wisp/"]) {
		const r = use({ param });
		assert.deepEqual(r.use, { kind: "ours" }, param);
		assert.equal(r.servers.length, 2, `${param}: the SDK still gets both servers`);
	}
	assert.deepEqual(use({ param: "wss://wasmdroid.dev/wisp/,wss://test-relay.example/", open: true }).use, { kind: "ours" });
	// Servers all on this computer are the person's own; all off the page's host on a test build, a link's own.
	assert.deepEqual(use({ param: "ws://127.0.0.1:6001/,ws://[::1]:6001/" }).use, { kind: "own", url: "ws://127.0.0.1:6001/", host: "127.0.0.1:6001", loopback: true, typed: false });
	assert.deepEqual(use({ param: "wss://test-relay.example/", open: true }).use, { kind: "own", url: "wss://test-relay.example/", host: "test-relay.example", loopback: false, typed: false });
});

test("a saved own relay and a loopback ?wisp= link: the link wins for this visit, the saved choice is unchanged", () => {
	const { store, during } = watchedStorage({ [RELAY_KEY]: "wss://relay.example.com/" });
	const r = during(() => use({ choice: readRelay(store.getItem(RELAY_KEY)), param: "ws://127.0.0.1:8479/" }));
	assert.deepEqual(r, { servers: ["ws://127.0.0.1:8479/"], use: LINK, linkIgnored: false });
	assert.deepEqual(store.writes, []);
	assert.deepEqual([...store.m], [[RELAY_KEY, "wss://relay.example.com/"]]);
	assert.deepEqual(use({ choice: readRelay(store.getItem(RELAY_KEY)) }).servers, ["wss://relay.example.com/"]);
});

const LINK6001 = use({ param: RELAY_LOCAL_URL }).use;
const LINK_AT: RelayAt = { ...AT, param: RELAY_LOCAL_URL };

test("relayRow: on the script's link the row shows Private relay with the link's address, saved choice or not, and nothing is pending", () => {
	assert.deepEqual(LINK6001, { kind: "own", url: RELAY_LOCAL_URL, host: "127.0.0.1:6001", loopback: true, typed: false });
	assert.deepEqual(relayRow(LINK6001, OURS, LINK_AT), { value: "own", text: RELAY_LOCAL_URL, pending: false });
	assert.deepEqual(relayRow(LINK6001, own, LINK_AT), { value: "own", text: RELAY_LOCAL_URL, pending: false });
	// Another tab's choice leaves this visit's link in the address: a restart here runs the link again.
	assert.deepEqual(relayRow(LINK6001, { kind: "own", url: "wss://my.server/" }, LINK_AT), { value: "own", text: RELAY_LOCAL_URL, pending: false });
});

test("relayRow: a choice made on a link visit takes ?wisp= off the address and is what Restart runs, pending unless it already runs", () => {
	// Use on the link's address keeps it: the same relay runs now, so nothing waits for a restart.
	const kept: RelayChoice = { kind: "own", url: RELAY_LOCAL_URL };
	assert.deepEqual(relayRow(LINK6001, kept, AT), { value: "own", text: RELAY_LOCAL_URL, pending: false });
	assert.deepEqual(relayFor({ ...AT, choice: kept }).use, { kind: "own", url: RELAY_LOCAL_URL, host: "127.0.0.1:6001", loopback: true, typed: true });
	// A server relay typed on the link visit.
	const server: RelayChoice = { kind: "own", url: "wss://my.server/" };
	assert.deepEqual(relayRow(LINK6001, server, AT), { value: "own", text: "wss://my.server/", pending: true });
	assert.deepEqual(relayFor({ ...AT, choice: server }).servers, ["wss://my.server/"]);
	// wasmdroid's relay, with or without a saved typed relay before.
	assert.deepEqual(relayRow(LINK6001, OURS, AT), { value: "ours", text: "", pending: true });
	assert.deepEqual(relayFor({ ...AT, choice: OURS }).use, { kind: "ours" });
});

test("relayRow: a plain visit shows the stored choice, pending while it is not the relay in use", () => {
	const typed = use({ choice: own }).use;
	assert.deepEqual(relayRow({ kind: "ours" }, OURS, AT), { value: "ours", text: "", pending: false });
	assert.deepEqual(relayRow({ kind: "ours" }, own, AT), { value: "own", text: own.url, pending: true });
	assert.deepEqual(relayRow(typed, own, AT), { value: "own", text: own.url, pending: false });
	assert.deepEqual(relayRow(typed, { kind: "own", url: "wss://relay.example.com/wisp/" }, AT), { value: "own", text: "wss://relay.example.com/wisp/", pending: true });
	// "Use wasmdroid's relay" (the no-answer notice), then Cancel: the row shows ours, still pending.
	assert.deepEqual(relayRow(typed, OURS, AT), { value: "ours", text: "", pending: true });
	// ?wisp=0 keeps none for the visit and shows the stored choice.
	assert.deepEqual(relayRow({ kind: "none" }, own, { ...AT, param: "0" }), { value: "own", text: own.url, pending: false });
	// A test build's link off the page's host loses to a typed relay at Restart, so the row shows the typed one.
	const testLink = use({ param: "wss://test-relay.example/", open: true }).use;
	assert.deepEqual(relayRow(testLink, own, { ...AT, param: "wss://test-relay.example/", open: true }), { value: "own", text: own.url, pending: true });
	assert.deepEqual(relayRow(testLink, OURS, { ...AT, param: "wss://test-relay.example/", open: true }), { value: "own", text: "wss://test-relay.example/", pending: false });
});

test("relayRow: a local build's row never has a choice pending; choiceRow is the stored choice before the page read the relay", () => {
	const at: RelayAt = { ...AT, builtIn: ["ws://127.0.0.1:8497/wisp/"], pageHost: "127.0.0.1:8497", local: true };
	assert.equal(relayRow({ kind: "local", host: "127.0.0.1:8497" }, own, at).pending, false);
	assert.deepEqual(choiceRow(OURS), { value: "ours", text: "", pending: false });
	assert.deepEqual(choiceRow(own), { value: "own", text: own.url, pending: false });
});

test("relayLabel: a typed relay is named by where it runs; any other by its address", () => {
	const typed = use({ choice: own }).use;
	const typedHere = use({ choice: { kind: "own", url: "ws://127.0.0.1:6001/" } }).use;
	assert.equal(relayLabel(typed, "wss://relay.example.com/"), "your private relay on a server");
	assert.equal(relayLabel(typedHere, "ws://127.0.0.1:6001/"), "your private relay on this computer");
	assert.equal(relayLabel(LINK, "ws://127.0.0.1:8479/"), "ws://127.0.0.1:8479/");
	assert.equal(relayLabel({ kind: "ours" }, "wss://wasmdroid.dev/wisp/"), "wss://wasmdroid.dev/wisp/");
});

test("hideRelay, relayFact, relayReport: a typed relay is own and loopback-or-not, never its address", () => {
	const typed = use({ choice: own }).use;
	assert.equal(hideRelay("[net] wisp connected: wss://relay.example.com/ (handshake 12 ms)", typed), "[net] wisp connected: your private relay on a server (handshake 12 ms)");
	assert.equal(hideRelay("connect to relay.example.com failed", typed), "connect to your private relay on a server failed");
	assert.ok(!JSON.stringify(relayFact(typed)).includes("relay.example.com"));
	assert.deepEqual(relayFact(typed), { kind: "own", loopback: false, typed: true });
	assert.equal(relayReport(typed), "own (a server)");
	const link = use({ param: "ws://127.0.0.1:8479/" }).use;
	assert.equal(hideRelay("[net] wisp connected: ws://127.0.0.1:8479/", link), "[net] wisp connected: ws://127.0.0.1:8479/", "a link's relay stays as written");
	assert.equal(relayReport({ kind: "ours" }), "wasmdroid's");
});

test("hideRelay: a host's bare name, any case, and a one-word host are hidden once", () => {
	const ported = use({ choice: { kind: "own", url: "wss://relay.example.com:8443/tok/" } }).use;
	assert.equal(hideRelay("WebSocket to 'wss://relay.example.com:8443/tok/' failed; relay.example.com:8443 and RELAY.example.com refused", ported),
		"WebSocket to 'your private relay on a server' failed; your private relay on a server and your private relay on a server refused");
	assert.equal(hideRelay("nothing of it", { kind: "ours" }), "nothing of it");
});

test("hideRelay: a one-word host that is a word of the label is hidden only as an address, and a second pass changes nothing", () => {
	const word = use({ choice: { kind: "own", url: "wss://relay/" } }).use;
	const once = hideRelay("[net] wisp connected: wss://relay/ via relay; relayed", word, HOST);
	assert.equal(once, "[net] wisp connected: your private relay on a server via relay; relayed");
	assert.equal(hideRelay(once, word, HOST), once);
	// The network line: log() hides it, then status() hides it again.
	const typed = use({ choice: own }).use;
	const line = hideRelay("Wisp wss://relay.example.com/ up via relay.example.com", typed, HOST);
	assert.equal(hideRelay(line, typed, HOST), line);
	const here = use({ choice: { kind: "own", url: "ws://127.0.0.1:6001/" } }).use;
	const local = hideRelay("[net] wisp connected: ws://127.0.0.1:6001/", here, HOST);
	assert.equal(local, "[net] wisp connected: your private relay on this computer");
	assert.equal(hideRelay(local, here, HOST), local);
});

test("hideRelay: the whole address around the host goes, its path and query too", () => {
	const r = use({ choice: { kind: "own", url: "wss://relay.example.com:8443/secret/path/?k=v" } }).use;
	assert.equal(hideRelay("failed: wss://relay.example.com:8443/secret/path/ (closed)", r, HOST), "failed: your private relay on a server (closed)");
	assert.equal(hideRelay("to 'relay.example.com:8443/secret/x?k=v' and RELAY.example.com/other#f refused", r, HOST), "to 'your private relay on a server' and your private relay on a server refused");
	assert.equal(hideRelay('"wss://relay.example.com/secret/path/?k=v"', r, HOST), '"your private relay on a server"');
	assert.ok(!hideRelay("x wss://relay.example.com:8443/secret/path/?k=v&more y", r, HOST).includes("secret"));
	// A look-alike is not the relay's host.
	assert.equal(hideRelay("notrelay.example.com and relay.example.community", r, HOST), "notrelay.example.com and relay.example.community");
});

test("hideRelay: a typed relay on the page's own host leaves the page's other addresses alone", () => {
	const ours = use({ choice: { kind: "own", url: "wss://wasmdroid.dev/wisp/" } }).use;
	assert.deepEqual(ours, { kind: "own", url: "wss://wasmdroid.dev/wisp/", host: "wasmdroid.dev", loopback: false, typed: true });
	assert.equal(hideRelay("download https://wasmdroid.dev/v7/unkernel.wasm failed (wasmdroid.dev)", ours, HOST), "download https://wasmdroid.dev/v7/unkernel.wasm failed (wasmdroid.dev)");
	assert.equal(hideRelay("[net] wisp connected: wss://wasmdroid.dev/wisp/ and wss://wasmdroid.dev/other/", ours, HOST),
		"[net] wisp connected: your private relay on a server and your private relay on a server");
	// On a dev page on this computer, the bare loopback name stays; the relay's host and port go.
	const here = use({ choice: { kind: "own", url: "ws://127.0.0.1:6001/" } }).use;
	assert.equal(hideRelay("page http://127.0.0.1:8470/ relay 127.0.0.1:6001", here, "127.0.0.1:8470"), "page http://127.0.0.1:8470/ relay your private relay on this computer");
});

test("relayFact and relayReport: every kind, never an address", () => {
	const typedHere = use({ choice: { kind: "own", url: "ws://127.0.0.1:6001/" } }).use;
	const linkServer: RelayUse = { kind: "own", url: "wss://test-relay.example/", host: "test-relay.example", loopback: false, typed: false };
	const local: RelayUse = { kind: "local", host: "127.0.0.1:8497" };
	assert.deepEqual(
		[{ kind: "ours" } as RelayUse, { kind: "none" } as RelayUse, local, typedHere, use({ choice: own }).use, LINK, linkServer].map(relayReport),
		["wasmdroid's", "none", "local", "own (this computer)", "own (a server)", "a link's (this computer)", "a link's (a server)"],
	);
	assert.deepEqual(relayFact({ kind: "ours" }), { kind: "ours" });
	assert.deepEqual(relayFact({ kind: "none" }), { kind: "none" });
	assert.deepEqual(relayFact(local), { kind: "local" });
	assert.deepEqual(relayFact(LINK), { kind: "own", loopback: true, typed: false });
});

test("relayDown: the person's own relay (typed, or a loopback link's for this visit) that is off", () => {
	const typed = use({ choice: own }).use, link = use({ param: "ws://127.0.0.1:8479/" }).use;
	assert.deepEqual([relayDown(typed, "off"), relayDown(typed, null), relayDown(typed, "on"), relayDown({ kind: "ours" }, "off"), relayDown(link, "off"), relayDown(link, "on")],
		[true, false, false, false, true, false]);
	assert.equal(relayDown({ kind: "local", host: "127.0.0.1:8497" }, "off"), false);
	assert.equal(relayDown({ kind: "none" }, "off"), false);
});

test("android.ts takes its servers from relayFor and hides a typed relay in its log and report", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(src, /const wispServers = relay\.servers;/);
	assert.match(src, /const log = \(raw: string\) => \{\s*const m = hideRelay\(raw, relay\.use, location\.host\);/);
	assert.match(src, /what: hideRelay\(what, relay\.use, location\.host\)/);
	assert.match(src, /relay: relayReport\(relay\.use\)/);
});

test("android.ts at load: the stored choice (ours on a local build or where storage throws), relayFor, its fact and the ignored link's line", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const load = src.slice(src.indexOf("const wispParam = "), src.indexOf("const wispServers = "));
	assert.match(load, /if \(LOCAL_RUN\) return OURS;/);
	assert.match(load, /return readRelay\(localStorage\.getItem\(RELAY_KEY\)\);\s*\} catch \{\s*return OURS;/);
	assert.match(load, /const relayAt: RelayAt = \{ param: wispParam, builtIn: __KW_WISP__, pageHost: location\.host, open: TEST_SITE \|\| import\.meta\.env\.DEV, local: LOCAL_RUN \};/);
	assert.match(load, /relayFor\(\{ \.\.\.relayAt, choice: relayChoice \}\)/);
	assert.ok(!src.includes("wispServersFor("), "the servers come from relayFor alone");
	assert.match(src, /uiRelay\(relay\.use, relayChoice, relayAt\);/);
	assert.match(src, /facts\.relay = relayFact\(relay\.use\);/);
	assert.match(src, /if \(relay\.linkIgnored\) status\("relay", "the link's \?wisp= is not used: your private relay is chosen in the settings"\);/);
});

test("android.ts: every status line hides a typed relay, the network line names it by its label, and its fact holds no address", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(src, /function status\(k: string, v: string \| null\) \{\s*const line = v === null \? null : hideRelay\(v, relay\.use, location\.host\);/);
	assert.match(src, /if \(net\) probeWisp\(wispServers\[0\]!, relayLabel\(relay\.use, wispServers\[0\]!\)\);/);
	const probe = src.slice(src.indexOf("function probeWisp("), src.indexOf("async function androidNet("));
	assert.ok(probe.length > 0 && !probe.includes("${url}"), "the probe's lines name the relay by its label");
	assert.match(probe, /facts\.wisp = relay\.use\.kind === "own" && relay\.use\.typed \? \{ \.\.\.relayFact\(relay\.use\), handshakeMs \} : \{ url, handshakeMs \};/);
	assert.match(src, /page\.error = hideRelay\(String\(\(e as Error\)\?\.stack \?\? e\), relay\.use, location\.host\);/);
	assert.equal(src.match(/hideRelay\(/g)?.length, 4, "status, log, the report's what and window.android.error");
});

test("the SDK's wisp lines, hidden as log() hides them, still tell the phone's internet (netOfLog)", () => {
	const typed = use({ choice: own }).use;
	const hidden = [
		"[net] wisp connected: wss://relay.example.com/ (handshake 12 ms, buffer 128 packets)",
		"[net] wisp server wss://relay.example.com/ unavailable; guest network offline",
		"[net] wisp connection closed",
	].map((l) => hideRelay(l, typed));
	assert.ok(hidden.every((l) => !l.includes("relay.example.com")), hidden.join("\n"));
	assert.deepEqual(hidden.map(netOfLog), ["on", "off", null]);
});

/** Every .ts and .tsx under web/src, as [path relative to web/src, text]. */
function srcFiles(): Array<[string, string]> {
	const root = new URL("../src/", import.meta.url);
	const out: Array<[string, string]> = [];
	const walk = (dir: string) => {
		for (const e of readdirSync(new URL(dir, root), { withFileTypes: true })) {
			const rel = dir + e.name;
			if (e.isDirectory()) walk(`${rel}/`);
			else if (/\.tsx?$/.test(e.name)) out.push([rel, readFileSync(new URL(rel, root), "utf8")]);
		}
	};
	walk("");
	return out;
}

test("only the Internet group stores a typed relay, the guide only the script's, and only wasmdroid-relay.ts writes its key", () => {
	const files = srcFiles();
	assert.deepEqual(files.filter(([, t]) => t.includes("chooseOwnRelay(")).map(([p]) => p).sort(),
		["components/android/RelayRow.tsx", "components/android/RelaySheet.tsx", "wasmdroid-relay.ts"]);
	const guide = files.find(([p]) => p === "components/android/RelaySheet.tsx")![1];
	assert.deepEqual(guide.match(/chooseOwnRelay\([^)]*\)/g), ["chooseOwnRelay(RELAY_LOCAL, localStorage)"], "the guide stores the script's address only");
	assert.deepEqual(files.filter(([, t]) => t.includes('"wasmdroid.relay"')).map(([p]) => p), ["wasmdroid-relay.ts"]);
	assert.deepEqual(files.filter(([, t]) => /setItem\(RELAY_KEY/.test(t)).map(([p]) => p), ["wasmdroid-relay.ts"]);
});

test("withoutWisp: the page's address without ?wisp=, everything else kept", () => {
	assert.equal(withoutWisp("https://wasmdroid.dev/?wisp=ws://127.0.0.1:6001/"), "https://wasmdroid.dev/");
	assert.equal(withoutWisp("https://wasmdroid.dev/android.html?cpus=4&wisp=ws%3A%2F%2F127.0.0.1%3A6001%2F&dark=1#x"), "https://wasmdroid.dev/android.html?cpus=4&dark=1#x");
	assert.equal(withoutWisp("https://wasmdroid.dev/?cpus=4"), "https://wasmdroid.dev/?cpus=4");
	assert.equal(withoutWisp("https://wasmdroid.dev/?wisp=0"), "https://wasmdroid.dev/");
});

// ---- The Internet panel (NetPanel.tsx, RelayRow.tsx, RelaySheet.tsx), drawn with the page's store ----

const RUNS = { phase: "phone", runningSince: 1, ended: false, term: { ...TERM_NONE, ready: true }, receive: null } as const;
const LANDING = { phase: "landing", runningSince: null, ended: false, term: TERM_NONE, receive: null } as const;
const SERVER: RelayChoice = { kind: "own", url: "wss://relay.example.com/" };
const MINE: RelayChoice = { kind: "own", url: RELAY_LOCAL_URL };
const SERVER_USE: RelayUse = { kind: "own", url: "wss://relay.example.com/", host: "relay.example.com", loopback: false, typed: true };
const MINE_USE: RelayUse = { kind: "own", url: RELAY_LOCAL_URL, host: "127.0.0.1:6001", loopback: true, typed: true };
const BENCH = { panel: null, bottom: "logcat", bottomOpen: false, side: "overlay", panelW: null, bottomH: null, ranges: RANGES_NONE, bell: [], closed: [], palette: null, power: false } as const;
const resetNet = () => androidUi.set({ ...LANDING, relay: null, relayPick: null, relayBack: null, sheet: null, aboutAt: null, restartAsk: null, lan: null,
	bench: { ...BENCH, closed: [] }, layout: "wide", agent: { ...androidUi.get().agent, phone: 0, phones: {}, relay: "unknown" }, debug: { phone: 0, phones: {} }, numbered: false });

async function drawn(file: string, name = file, props: Record<string, unknown> = {}): Promise<string> {
	const m = await loadTsx(new URL(`../src/components/android/${file}.tsx`, import.meta.url));
	return renderToStaticMarkup(createElement(m[name] as (p: Record<string, unknown>) => null, props));
}
/** Text as React writes it into the markup. */
const html = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
/** The opening tag of the element with id `id`. */
const tagOf = (page: string, id: string) => new RegExp(`<[a-z]+ [^>]*\\bid="${id}"[^>]*>`).exec(page)?.[0] ?? "";
/** The route line's markup. */
const routeIn = (page: string) => page.slice(page.indexOf('id="net-route"'), page.indexOf("</ol>", page.indexOf('id="net-route"')));
/** The page's address, history, session store and reload while `f` runs (Node has none of them); `reloads` gets the session's writes and each reload. */
function onPage<T>(f: () => T, reloads: string[] = []): T {
	const g = globalThis as Record<string, unknown>;
	const keys = ["location", "history", "sessionStorage"];
	const was = keys.map((k) => Object.getOwnPropertyDescriptor(g, k));
	const set = (k: string, value: unknown) => Object.defineProperty(g, k, { value, configurable: true, writable: true });
	set("location", { href: "https://wasmdroid.dev/", reload: () => void reloads.push("reload") });
	set("history", { state: null, replaceState: () => {} });
	set("sessionStorage", { setItem: (k: string, v: string) => void reloads.push(`${k}=${v}`) });
	try {
		return f();
	} finally {
		keys.forEach((k, i) => {
			const d = was[i];
			if (d) Object.defineProperty(g, k, d);
			else delete g[k];
		});
	}
}
const inOrder = (page: string, parts: readonly string[]) => {
	const at = parts.map((x) => page.indexOf(x));
	assert.ok(at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1]!)), parts.map((x, i) => `${x} ${at[i]}`).join(", "));
};

test("net: the route line names the chosen relay, and the AI's computer while a link carries the internet", async (t) => {
	t.after(resetNet);
	assert.deepEqual(routeOf({ kind: "ours" }, false), { kind: "ours", name: "wasmdroid's relay", where: "Finland", cap: "3 MB/s" });
	assert.deepEqual(routeOf(MINE_USE, false), { kind: "relay", name: "your relay", where: "this computer", cap: "no cap" });
	assert.deepEqual(routeOf({ kind: "local", host: "127.0.0.1:8497" }, false), routeOf(MINE_USE, false), "a local build's relay is on this computer");
	assert.deepEqual(routeOf(SERVER_USE, false), { kind: "server", name: "your server", where: "relay.example.com", cap: "no cap" });
	assert.deepEqual(routeOf({ kind: "none" }, false), { kind: "none", name: "no relay", where: "", cap: "off" });
	for (const u of [{ kind: "ours" }, MINE_USE, SERVER_USE] as RelayUse[]) assert.equal(routeOf(u, true).name, "the AI's computer");
	assert.equal(routeOf({ kind: "ours" }, true).kind, "ai");
	// One rule names an own relay in the cards, the route and the status bar: the script's address is Your relay, any
	// other is Your server, one on this computer too (another port, a link's relay).
	for (const [url, card] of [[RELAY_LOCAL_URL, "relay"], ["ws://127.0.0.1:6001", "relay"], ["ws://127.0.0.1:7001/", "server"], [LINK.url, "server"], [SERVER.url, "server"]] as const) {
		const c = checkOwnRelay(url);
		assert.ok(!("refused" in c), url);
		const u: RelayUse = { kind: "own", ...c, typed: true };
		assert.deepEqual([cardOf(choiceRow({ kind: "own", url: c.url })), routeOf(u, false).kind, statusRelay(u)], [card, card, card === "relay" ? "your relay · this computer" : "your server"], url);
	}
	assert.deepEqual(routeOf(LINK, false), { kind: "server", name: "your server", where: "127.0.0.1:8479", cap: "no cap" });

	resetNet();
	uiRelay({ kind: "ours" }, OURS, AT);
	let route = routeIn(await drawn("NetPanel"));
	inOrder(route, [">phone<", ">10.0.2.15<", ">Wisp<", `>${html("wasmdroid's relay")}<`, ">Finland<", ">internet<", ">3 MB/s<"]);
	assert.match(route, /<li class="net-node net-node-relay" data-on="true">/, "the relay that carries it is marked");
	assert.ok(!route.includes("data-ai"));
	// The relay in use is what the line names (a choice that waits for a restart does not move it), and the tab's own address.
	uiRelay(SERVER_USE, SERVER, AT);
	androidUi.set((s) => ({ debug: { ...s.debug, phone: 2 } }));
	route = routeIn(await drawn("NetPanel"));
	inOrder(route, [">10.0.2.17<", ">your server<", ">relay.example.com<", ">no cap<"]);
	onPage(() => uiRelayChosen(OURS));
	assert.ok(routeIn(await drawn("NetPanel")).includes("relay.example.com"), "still the relay in use");
	// An AI's link carries the phone's internet: the AI's computer in the relay's place, in the AI's blue.
	androidUi.set((s) => ({ agent: { ...s.agent, phone: 2 } }));
	uiAgent(2, () => ({ net: "program" }));
	route = routeIn(await drawn("NetPanel"));
	assert.match(route, /<li class="net-node net-node-relay" data-ai="true">/);
	assert.ok(route.includes(html("the AI's computer")) && !route.includes("relay.example.com"));
	uiAgent(2, () => ({ net: "own" }));
	assert.ok(!routeIn(await drawn("NetPanel")).includes("data-ai"));
});

test("net: the three cards, and Your server's address field with Use", async (t) => {
	t.after(resetNet);
	assert.deepEqual([RELAY_OURS, RELAY_OURS_TAG, RELAY_OURS_LINE], ["wasmdroid's relay", "Finland", "web ports · 3 MB/s · no UDP"]);
	assert.deepEqual([RELAY_OWN, RELAY_OWN_TAG, RELAY_OWN_LINE], ["Your relay", "this computer", "no cap · UDP · adb"]);
	assert.deepEqual([RELAY_SERVER_NAME, RELAY_SERVER_LINE, RELAY_URL_LABEL, RELAY_PLACEHOLDER], ["Your server", "wss://… behind HTTPS", "Your server's address", "wss://relay.example.com/"]);
	// A row's card: wasmdroid's, the script's address on this computer, or any other address.
	assert.deepEqual([choiceRow(OURS), choiceRow(MINE), choiceRow(SERVER), choiceRow({ kind: "own", url: "ws://127.0.0.1:7001/" })].map(cardOf), ["ours", "relay", "server", "server"]);

	resetNet();
	uiRelay({ kind: "ours" }, OURS, AT);
	let page = await drawn("NetPanel");
	const radios = [...page.matchAll(/<button [^>]*role="radio"[^>]*>/g)].map((m) => m[0]);
	assert.deepEqual(radios.map((r) => [/id="([\w-]+)"/.exec(r)?.[1], /aria-checked="(\w+)"/.exec(r)?.[1], /tabindex="(-?\d)"/.exec(r)?.[1]]),
		[["relay-tile-ours", "true", "0"], ["relay-tile-own", "false", "-1"], ["relay-tile-server", "false", "-1"]]);
	assert.match(page, /<div id="relay" role="radiogroup" aria-labelledby="relay-label"/);
	inOrder(page, [html(RELAY_OURS), RELAY_OURS_TAG, RELAY_OURS_LINE, RELAY_OWN, RELAY_OWN_TAG, RELAY_OWN_LINE, RELAY_SERVER_NAME, RELAY_SERVER_LINE]);
	assert.match(tagOf(page, "relay-server-more"), /hidden=""/, "no field while wasmdroid's relay is chosen");
	// Your server picked: its field and Use, nothing stored yet.
	androidUi.set({ relayPick: "server" });
	page = await drawn("NetPanel");
	assert.match(tagOf(page, "relay-tile-server"), /aria-checked="true"/);
	assert.ok(!/hidden=""/.test(tagOf(page, "relay-server-more")));
	inOrder(page, ['id="relay-tile-server"', `<label for="relay-url" class="sr-only">${html(RELAY_URL_LABEL)}</label>`, '<input id="relay-url" type="text"', '<button id="relay-use"']);
	assert.match(tagOf(page, "relay-url"), /placeholder="wss:\/\/relay\.example\.com\/"/);
	assert.match(page, /<button id="relay-use" [^>]*>Use<\/button>/);
	// A stored server: its card, its address in the field, and the banner while it waits for a restart.
	androidUi.set({ relayPick: null });
	uiRelay({ kind: "ours" }, SERVER, AT);
	page = await drawn("NetPanel");
	assert.match(tagOf(page, "relay-tile-server"), /aria-checked="true"/);
	assert.match(tagOf(page, "relay-url"), /value="wss:\/\/relay\.example\.com\/"/);
	assert.ok(page.includes('id="relay-restart"'));
	// The field is an input: Esc there stays the field's (SidePanel's escCloses), Internet stays open.
	const { escCloses } = await loadTsx(new URL("../src/components/android/SidePanel.tsx", import.meta.url)) as { escCloses: (e: unknown) => boolean };
	const field = fakeEl("input#relay-url.field.h-7.px-2[type=text]", fakeAt("section#net-panel.b-panel", "div#relay-server-more.cc-choice-more"));
	assert.equal(escCloses({ key: "Escape", defaultPrevented: false, target: field }), false);
});

test("net: Your relay shows this system's command with Copy, then Use my relay, which asks before it restarts Android", async (t) => {
	t.after(resetNet);
	resetNet();
	androidUi.set({ ...RUNS, relayPick: "relay" });
	uiRelay({ kind: "ours" }, OURS, AT);
	let page = await drawn("NetPanel");
	assert.match(tagOf(page, "relay-tile-own"), /aria-checked="true"/);
	assert.ok(!/hidden=""/.test(tagOf(page, "relay-guide")), "the guide's steps show under Your relay");
	assert.match(tagOf(page, "relay-os-unix"), /aria-pressed="true"/, "this system's (macOS or Linux here)");
	inOrder(page, ['id="relay-tile-own"', 'id="relay-guide"', `<code id="relay-run">${html(relayCommand("unix", "wasmdroid.dev"))}</code>`, ">Copy</button>",
		'<button id="relay-use-mine"', RELAY_USE_MINE, html(RELAY_USE_NOTE), 'id="relay-tile-server"']);
	// The state line under the steps: not looked for yet, then running with Check again (the AI panel's look, shared).
	assert.ok(page.includes("Your relay: not looked for yet") && page.includes(">Look for it</button>"));
	uiAgentRelay("running");
	page = await drawn("NetPanel");
	assert.match(page, /<p class="dbg-status net-state" data-state="ok" role="status">[\s\S]*?Your relay: running[\s\S]*?>Check again<\/button>/);

	// Use my relay while a phone runs: the script's address is stored, then Restart's question; nothing reloads.
	const { chooseMyRelay } = await loadTsx(new URL("../src/components/android/RelaySheet.tsx", import.meta.url)) as { chooseMyRelay: () => string | null };
	const { store, during } = watchedStorage();
	assert.equal(during(() => onPage(chooseMyRelay)), null);
	assert.equal(store.m.get(RELAY_KEY), RELAY_LOCAL_URL);
	assert.deepEqual(androidUi.get().restartAsk, {}, "asks first");
	assert.deepEqual(androidUi.get().relay?.stored, MINE);
	// Before a phone runs nothing is lost: it reloads at once, as v12 did.
	androidUi.set({ ...LANDING, restartAsk: null });
	const reloads: string[] = [];
	during(() => onPage(chooseMyRelay, reloads));
	assert.equal(androidUi.get().restartAsk, null);
	assert.equal(reloads.at(-1), "reload");
	// In use: the button gives way to the line that says so.
	uiRelay(MINE_USE, MINE, AT);
	page = await drawn("NetPanel");
	assert.match(tagOf(page, "relay-use-mine"), /hidden=""/);
	assert.ok(page.includes(RELAY_IN_USE));
});

/** The browser's locks (navigator.locks.query, the names in `held`) and the page's visibilitychange listeners, until the test ends. */
function tabLocks(t: { after: (f: () => void) => void }) {
	const held: string[] = [];
	const shown = new Set<() => void>();
	const was = { locks: Object.getOwnPropertyDescriptor(globalThis.navigator, "locks"), document: Object.getOwnPropertyDescriptor(globalThis, "document") };
	Object.defineProperty(globalThis.navigator, "locks", { value: { query: async () => ({ held: held.map((name) => ({ name })) }) }, configurable: true });
	const on = (add: boolean) => (k: string, f: () => void) => { if (k === "visibilitychange") void (add ? shown.add(f) : shown.delete(f)); };
	Object.defineProperty(globalThis, "document", { value: { addEventListener: on(true), removeEventListener: on(false) }, configurable: true });
	t.after(() => {
		if (was.locks) Object.defineProperty(globalThis.navigator, "locks", was.locks);
		else delete (globalThis.navigator as { locks?: unknown }).locks;
		if (was.document) Object.defineProperty(globalThis, "document", was.document);
		else delete (globalThis as { document?: unknown }).document;
	});
	return { held, shown };
}
type Rendered = { props: { children?: unknown } };
/** The rows the Internet panel's local network rendered: each one's address and whose phone it is. */
const lanRowsOf = (out: ReturnType<typeof runHooks>["out"]) =>
	findAll(out, (e) => e.type === "li").map((li) => (li.props.children as Rendered[]).map((c) => c.props.children));

test("net: the local network lists this phone and the other tabs' phones", async (t) => {
	t.after(resetNet);
	// The phones whose machine runs, from the locks the tabs hold (cpuLock), each once.
	assert.deepEqual(runningPhones(["wasmdroid.phone:0", "wasmdroid.cpus:0:4", "wasmdroid.mem:0:4096", "wasmdroid.cpus:3:8", "wasmdroid.phone:1", "wasmdroid.store:17", "wasmdroid.cpus:3:8", "other"]), [0, 3]);
	assert.deepEqual(lanPhones(0, true, [0, 3]), [{ address: "10.0.2.15", here: true }, { address: "10.0.2.18", here: false }]);
	assert.deepEqual(lanPhones(3, true, [0]), [{ address: "10.0.2.15", here: false }, { address: "10.0.2.18", here: true }]);
	assert.deepEqual(lanPhones(0, false, [0]), [], "alone and off the LAN: no row");
	assert.deepEqual(lanPhones(null, false, [0, 3]), [{ address: "10.0.2.15", here: false }, { address: "10.0.2.18", here: false }], "no number yet: none is this tab's");
	assert.deepEqual([lanTitle(0), lanTitle(1), lanTitle(2)], ["Local network", "Local network · 1 phone", "Local network · 2 phones"]);
	assert.deepEqual([LAN_THIS, LAN_OTHER, LAN_NONE], ["this phone", "another tab", "No phone runs in this browser yet."]);

	// The panel's foot as the page runs it: the other tabs' phones read from the browser's locks while Internet shows,
	// again when the tab shows again.
	const { held, shown } = tabLocks(t);
	const { Lan } = await loadTsx(new URL("../src/components/android/NetPanel.tsx", import.meta.url));
	resetNet();
	held.push("wasmdroid.phone:0", "wasmdroid.cpus:0:4", "wasmdroid.mem:0:4096", "wasmdroid.store:17", "wasmdroid.phone:3", "wasmdroid.cpus:3:8");
	const lan = runHooks(Lan as () => null, {});
	t.after(() => lan.unmount());
	const rows = async () => {
		lan.render();
		await new Promise((r) => setImmediate(r));
		lan.render();
		return lanRowsOf(lan.out);
	};
	assert.deepEqual(await rows(), [], "Internet closed: no lock read");
	assert.equal(shown.size, 0);
	uiPanel("net");
	// A tab that holds no phone number yet (its page still loading): every running phone is another tab's.
	assert.deepEqual(await rows(), [["10.0.2.15", LAN_OTHER], ["10.0.2.18", LAN_OTHER]]);
	uiPhoneNumber(1);
	assert.deepEqual(await rows(), [["10.0.2.15", LAN_OTHER], ["10.0.2.18", LAN_OTHER]], "this tab's phone 1 not started");
	// This tab's phone runs on the LAN; the tab holds its lock too, which is never another tab's.
	held.push("wasmdroid.phone:1", "wasmdroid.cpus:1:4");
	androidUi.set({ ...RUNS });
	uiLan("10.0.2.16");
	for (const f of shown) f();
	assert.deepEqual(await rows(), [["10.0.2.15", LAN_OTHER], ["10.0.2.16", LAN_THIS], ["10.0.2.18", LAN_OTHER]]);
	// Off the LAN (no network, or Debug's offline preset), its phone is in no row, least of all as another tab's.
	uiLan(null);
	assert.deepEqual(await rows(), [["10.0.2.15", LAN_OTHER], ["10.0.2.18", LAN_OTHER]], "started without the network");
	uiLan("10.0.2.16");
	uiPhoneDebug(1, (d) => ({ device: { ...d.device, net: "offline" } }));
	assert.deepEqual(await rows(), [["10.0.2.15", LAN_OTHER], ["10.0.2.18", LAN_OTHER]], "Debug's offline preset");
	// Another tab's phone stops: the next read leaves it out.
	held.splice(held.indexOf("wasmdroid.cpus:3:8"), 1);
	for (const f of shown) f();
	assert.deepEqual(await rows(), [["10.0.2.15", LAN_OTHER]]);
	// Internet closed: the reads stop.
	uiPanel(null);
	lan.render();
	assert.equal(shown.size, 0);

	resetNet();
	let page = await drawn("NetPanel");
	let foot = page.slice(page.indexOf('id="net-lan"'));
	assert.ok(foot.includes(lanTitle(0)) && foot.includes(LAN_NONE));
	androidUi.set({ ...RUNS });
	uiPhoneNumber(0);
	uiLan("10.0.2.15");
	page = await drawn("NetPanel");
	foot = page.slice(page.indexOf('id="net-lan"'));
	inOrder(foot, [html(lanTitle(1)), ">10.0.2.15<", LAN_THIS]);
	assert.ok(page.indexOf('id="net-lan"') > page.indexOf('id="relay-note"'), "at the panel's foot");
});

test("relay: every v12 guide part is in the panel", async (t) => {
	t.after(resetNet);
	resetNet();
	// From the first paint, with wasmdroid's relay chosen: the guide is there, hidden.
	let page = await drawn("NetPanel");
	assert.match(tagOf(page, "relay-guide"), /hidden=""/);
	for (const id of ["relay-os-unix", "relay-os-windows", "relay-run", "relay-use-mine", "relay-link"]) assert.equal(page.split(`id="${id}"`).length, 2, id);
	androidUi.set({ relayPick: "relay" });
	page = await drawn("NetPanel");
	const parts = [
		RELAY_GUIDE_LEAD, RELAY_OS_LABEL.unix, RELAY_OS_LABEL.windows, RELAY_STEP_TERMINAL, RELAY_TERMINAL.unix, RELAY_STEP_RUN, RELAY_RUN_NOTE,
		relayScriptUrl("unix", "wasmdroid.dev").replace("https://", ""), RELAY_SOURCE_LINK, RELAY_STEP_USE, RELAY_USE_MINE, RELAY_USE_NOTE, RELAY_STEP_CHECK, RELAY_CHECK, RELAY_STOP,
		RELAY_HAND_TITLE, ...RELAY_HAND, relayLink("wasmdroid.dev"), RELAY_SERVER_TITLE, RELAY_SERVER, RELAY_SERVER_EXAMPLE, RELAY_AI_TITLE, ...RELAY_AI, RELAY_SEES_TITLE, ...RELAY_SEES,
	];
	for (const p of parts) assert.ok(page.includes(html(p)), p);
	assert.match(page, new RegExp(`<code id="relay-link">${html(relayLink("wasmdroid.dev")).replace(/[.?]/g, "\\$&")}</code>`));
	assert.match(page, /<div id="relay-guide" class="net-guide relay-guide" role="group" aria-label="Run a private relay">/);
	// Four steps, in order; the folds start closed.
	inOrder(page, [RELAY_STEP_TERMINAL, RELAY_STEP_RUN, html(RELAY_STEP_USE), RELAY_STEP_CHECK, html(RELAY_STOP), RELAY_HAND_TITLE, RELAY_SERVER_TITLE, RELAY_AI_TITLE, RELAY_SEES_TITLE]);
	assert.equal(page.match(/<details>/g)?.length, 4);
	assert.match(page, new RegExp(`href="${SITE.relaySource.replace(/[.]/g, "\\.")}"`));
	// The guide is the panel's: no dialog, and the page has no sheet for it.
	assert.ok(!page.includes("<dialog"));
	const sheet = readFileSync(new URL("../src/components/android/RelaySheet.tsx", import.meta.url), "utf8");
	assert.ok(!sheet.includes("Dialog") && !sheet.includes("useFocusBack"));
	assert.ok(!readFileSync(new URL("../src/components/android/Page.tsx", import.meta.url), "utf8").includes("RelaySheet"));
});

/** A page of a few elements (by id) for the guide's way back, until the test ends: what got the focus, what scrolled. */
function guidePage(t: { after: (f: () => void) => void }, ids: string[]) {
	const focused: string[] = [];
	const scrolled: string[] = [];
	class El { id: string; isConnected = true; constructor(id: string) { this.id = id; } getClientRects() { return [{}]; } focus() { focused.push(this.id); } scrollIntoView() { scrolled.push(this.id); } closest() { return null; } }
	const els = new Map(ids.map((id) => [id, new El(id)]));
	const was = { d: Object.getOwnPropertyDescriptor(globalThis, "document"), h: Object.getOwnPropertyDescriptor(globalThis, "HTMLElement") };
	Object.defineProperty(globalThis, "document", { value: { getElementById: (id: string) => els.get(id) ?? null, querySelector: () => null, activeElement: null }, configurable: true });
	Object.defineProperty(globalThis, "HTMLElement", { value: El, configurable: true });
	t.after(() => {
		for (const [k, d] of [["document", was.d], ["HTMLElement", was.h]] as const) {
			if (d) Object.defineProperty(globalThis, k, d);
			else delete (globalThis as Record<string, unknown>)[k];
		}
		resetNet();
	});
	return { els, focused, scrolled };
}

test("net: the guide opened from Debug's adb link shows with a back link, which goes back to Debug with the focus on the link; from the rail, no back link", async (t) => {
	// The adb pane's link, About's, the back link, the guide and Your relay's radio.
	const { els, focused } = guidePage(t, ["adb-link", "about-link", "net-back", "relay-guide", "relay-tile-own"]);
	const { openGuideFrom, backFromGuide } = await import("../src/components/android/guide-focus.ts");
	resetNet();
	androidUi.set({ ...RUNS });
	uiRelay({ kind: "ours" }, OURS, AT);
	uiDebugOpen(true);
	assert.equal(panelShown(androidUi.get()), "debug");
	openGuideFrom(els.get("adb-link") as unknown as HTMLElement);
	const s = androidUi.get();
	assert.deepEqual([panelShown(s), s.relayPick, s.relayBack, relayBackShown(s)], ["net", "relay", "debug", "debug"]);
	assert.equal(focused.at(-1), "net-back");
	let page = await drawn("NetPanel");
	assert.match(page, /<button id="net-back" type="button" class="net-back">[\s\S]*?Back to Debug<\/button>/);
	assert.ok(!/hidden=""/.test(tagOf(page, "relay-guide")), "the guide is in view");
	assert.ok(page.indexOf('id="net-back"') < page.indexOf('id="net-route"'), "the back link at the panel's top");
	backFromGuide();
	assert.deepEqual([panelShown(androidUi.get()), androidUi.get().relayBack], ["debug", null]);
	assert.equal(focused.at(-1), "adb-link", "the focus is back on the link that opened the guide");
	// Going to another panel, or closing Internet, ends the way back.
	openGuideFrom(els.get("adb-link") as unknown as HTMLElement);
	uiPanel("phones");
	assert.equal(androidUi.get().relayBack, null);
	uiDebugOpen(true);
	openGuideFrom(els.get("adb-link") as unknown as HTMLElement);
	uiPanel(null);
	assert.equal(androidUi.get().relayBack, null);
	// From About: back to About at its relay part, the focus on its link.
	androidUi.set({ sheet: "about", aboutAt: null });
	openGuideFrom(els.get("about-link") as unknown as HTMLElement);
	assert.deepEqual([androidUi.get().sheet, androidUi.get().relayBack, panelShown(androidUi.get())], [null, "about", "net"]);
	assert.match(await drawn("NetPanel"), /Back to About<\/button>/);
	backFromGuide();
	assert.deepEqual([androidUi.get().sheet, androidUi.get().aboutAt, androidUi.get().relayBack], ["about", "about-relay", null]);
	assert.equal(focused.at(-1), "about-link");
	// From the rail (and the status bar's relay): no back link.
	androidUi.set({ sheet: null });
	uiPanel(null);
	uiPanelToggle("net");
	assert.deepEqual([panelShown(androidUi.get()), relayBackShown(androidUi.get())], ["net", null]);
	assert.match(tagOf(await drawn("NetPanel"), "net-back"), /hidden=""/);
	// Debug off by now: no way back to it.
	uiDebugOpen(true);
	openGuideFrom(els.get("adb-link") as unknown as HTMLElement);
	androidUi.set({ ended: true });
	assert.equal(relayBackShown(androidUi.get()), null);
});

test("net: on a local build, the adb link opens Internet with Your relay's steps in view and the back link", async (t) => {
	// A local build has no cards: no radio, the steps are the guide's own.
	const { els, focused, scrolled } = guidePage(t, ["adb-link", "net-back", "relay-guide"]);
	const { openGuideFrom, backFromGuide } = await import("../src/components/android/guide-focus.ts");
	resetNet();
	androidUi.set({ ...RUNS });
	uiRelay({ kind: "local", host: "127.0.0.1:8479" }, OURS, { ...AT, local: true });
	const local = { local: true };
	let page = await drawn("NetPanel", "NetPanel", local);
	assert.match(tagOf(page, "relay-guide"), /hidden=""/, "drawn from the start, hidden until asked for");
	for (const id of ["relay", "relay-tile-own", "relay-link"]) assert.ok(!page.includes(`id="${id}"`), `the local build has no ${id}`);
	uiDebugOpen(true);
	openGuideFrom(els.get("adb-link") as unknown as HTMLElement);
	assert.deepEqual([panelShown(androidUi.get()), relayBackShown(androidUi.get())], ["net", "debug"]);
	page = await drawn("NetPanel", "NetPanel", local);
	assert.ok(!/hidden=""/.test(tagOf(page, "relay-guide")), "Your relay's steps show");
	inOrder(page, ['id="net-back"', "Back to Debug", 'id="net-route"', 'id="relay-guide"', 'id="relay-os-unix"', 'id="relay-run"', 'id="relay-use-mine"', 'id="relay-note"']);
	for (const id of ["relay", "relay-tile-own", "relay-link"]) assert.ok(!page.includes(`id="${id}"`), `still no ${id}`);
	assert.equal(focused.at(-1), "net-back");
	assert.deepEqual(scrolled, ["relay-guide"], "the steps scrolled into view");
	// How to stop it, in the local build's words: nothing on its page chose the relay.
	assert.ok(page.includes(html(RELAY_STOP_LOCAL)) && !page.includes(html(RELAY_STOP)));
	backFromGuide();
	assert.equal(panelShown(androidUi.get()), "debug");
	assert.equal(focused.at(-1), "adb-link");
});

test("net: on a local build Use my relay leaves Your relay's steps open; with the cards, the stored relay's card takes the pick's place", async (t) => {
	t.after(resetNet);
	// The window's storage listener (another tab's choice), which Node has no window for.
	const g = globalThis as Record<string, unknown>;
	const was = (["addEventListener", "removeEventListener"] as const).map((k) => [k, Object.getOwnPropertyDescriptor(g, k)] as const);
	for (const [k] of was) Object.defineProperty(g, k, { value: () => {}, configurable: true, writable: true });
	t.after(() => {
		for (const [k, d] of was) {
			if (d) Object.defineProperty(g, k, d);
			else delete g[k];
		}
	});
	const { RelayRow } = await loadTsx(new URL("../src/components/android/RelayRow.tsx", import.meta.url));
	const { chooseMyRelay } = await loadTsx(new URL("../src/components/android/RelaySheet.tsx", import.meta.url));
	for (const local of [true, false]) {
		resetNet();
		androidUi.set({ ...RUNS });
		uiRelay(local ? { kind: "local", host: "127.0.0.1:8479" } : { kind: "ours" }, OURS, { ...AT, local });
		const row = runHooks(RelayRow as (p: { local: boolean }) => null, { local });
		row.render();
		// The guide asked for (a local build's adb link), or Your relay's card pressed.
		androidUi.set({ relayPick: "relay" });
		row.render();
		const { during } = watchedStorage();
		assert.equal(during(() => onPage(chooseMyRelay as () => string | null)), null);
		assert.deepEqual(androidUi.get().relay?.stored, MINE);
		row.render();
		assert.equal(androidUi.get().relayPick, local ? "relay" : null, local ? "the steps stay open" : "Your relay's card shows from the stored choice");
		row.unmount();
	}
});

test("net: the status bar's relay opens Internet, and Internet opened again ends the guide's way back", async (t) => {
	const { els } = guidePage(t, ["about-link", "net-back", "relay-guide", "relay-tile-own"]);
	const { openGuideFrom } = await import("../src/components/android/guide-focus.ts");
	resetNet();
	androidUi.set({ ...RUNS, sheet: "about", aboutAt: null });
	uiRelay({ kind: "ours" }, OURS, AT);
	openGuideFrom(els.get("about-link") as unknown as HTMLElement);
	assert.deepEqual([panelShown(androidUi.get()), relayBackShown(androidUi.get())], ["net", "about"]);
	// Internet asked for again (its rail key, the command list): the way back ends.
	uiPanel("net");
	assert.deepEqual([panelShown(androidUi.get()), androidUi.get().relayBack], ["net", null]);
	uiPanel(null);
	const { StatusBar } = await loadTsx(new URL("../src/components/android/StatusBar.tsx", import.meta.url));
	const bar = runHooks(StatusBar as () => null, {});
	t.after(() => bar.unmount());
	bar.render();
	(byId(bar.out, "status-relay").props.onClick as () => void)();
	assert.deepEqual([panelShown(androidUi.get()), relayBackShown(androidUi.get())], ["net", null]);
});
