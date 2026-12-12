// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which Wisp relay the phone's internet goes through, and how a typed one is checked, kept and hidden
// (src/wasmdroid-relay.ts), and android.ts's use of it (read as text).
//
//   node --test web/test/wasmdroid-relay.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
	OURS, RELAY_KEY, checkOwnRelay, choiceRow, chooseOurRelay, chooseOwnRelay, hideRelay, readRelay, relayDown, relayFact, relayFor, relayLabel,
	relayReport, relayRow, withoutWisp, type RelayAt, type RelayChoice, type RelayUse,
} from "../src/wasmdroid-relay.ts";
import { netOfLog } from "../src/android-view.ts";
import { RELAY_EMPTY, RELAY_NEEDS_WSS, RELAY_NO_HASH, RELAY_NO_LOGIN, RELAY_NOT_ADDRESS, RELAY_NOT_KEPT, RELAY_SCHEME } from "../src/wasmdroid-text.ts";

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
