// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A tab the relay on this computer opened for an AI agent (src/agent-open.ts): android.html's first script takes the
// link's secret and the open id out of the address bar, the tab checks in on the relay's /agent/ and claims its phone
// before the human check, and the wire of that check-in against the relay's fixture (agent-open.json, byte for byte
// R12's relay/testdata/agent-open.json). Every secret, id and name is made up.
//
//   node --test web/test/agent-open.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInContext, runInNewContext } from "node:vm";
import {
	AGENT_OPEN_KEY, AGENT_PATH, AGENT_PROTOCOL, AGENT_TAKE, BUSY_WHYS, LITE_SCREEN_RULE, OPEN_ID_LIFE_MS, OPEN_SCREENS, OPEN_V, agentPortOf, decodeToTab, encodeFromTab, openRefusal, openTab,
	agentMark, saveAgain, takeAgentOpen, type FromTab, type OpenFacts,
} from "../src/agent-open.ts";
import { OPEN_TEXT } from "../src/wasmdroid-text.ts";
import { AgentError } from "../src/agent-error.ts";
import { ANDROID_VERSIONS } from "../src/android-versions.ts";
import { NAME_OK, cleanName } from "../src/phone-names.ts";
import { PHONE_N_KEY } from "../src/phone-locks.ts";
import { FP_RE, LINK_NAMES, SECRET_RE, shareKeys } from "../src/share-key.ts";
import { AGENT_TABS_MAX, OPEN_KEY, TAB_PHONE_KEY, claimAgentPhone, takeNewTab } from "../src/tab-phone.ts";
import { fakeClock } from "./fake-clock.ts";
import { fakeLocks } from "./fake-locks.ts";

const S = "bWFkZS11cCBsaW5rIGtleQ", I = "bWFkZS11cCBvcGVuIGlkIQ";
const FP = "00:01:02:03:04:05:06:07:08:09:0A:0B:0C:0D:0E:0F:10:11:12:13:14:15:16:17:18:19:1A:1B:1C:1D:1E:1F";
const SEARCH = "?android=17&new=1&agent=1&screen=480&lite=1&wisp=ws://127.0.0.1:6002/";
const WISP = "ws://127.0.0.1:6002/";
const HTML = readFileSync(new URL("../android.html", import.meta.url), "utf8");
const flush = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise<void>((r) => setImmediate(r)); };
/** The check-in's socket, once openTab made it (after the room's keys, which WebCrypto makes in real time). */
async function socketOf<T>(made: T[]): Promise<T> {
	const from = performance.now();
	while (!made.length && performance.now() - from < 10_000) await flush(1);
	assert.ok(made.length, "no check-in socket");
	return made[0]!;
}
const storageOf = (m: Map<string, string>, calls: string[][]) => ({
	getItem: (k: string) => (calls.push(["getItem", k]), m.get(k) ?? null),
	setItem: (k: string, v: string) => (calls.push(["setItem", k, v]), void m.set(k, v)),
	removeItem: (k: string) => (calls.push(["removeItem", k]), void m.delete(k)),
});

/**
 * android.html's first script run in a vm context at https://wasmdroid.dev/ with `search` and `hash`, over a
 * sessionStorage of `session` (`refused`: each call throws): its history and storage calls, its window.stop() and
 * location.replace() calls (`nav`), RegExp's legacy statics after it, and the context.
 */
function firstScript(hash: string, session: Map<string, string>, o: { search?: string; refused?: boolean } = {}) {
	const at = HTML.indexOf("<script>");
	const code = HTML.slice(at + "<script>".length, HTML.indexOf("</script>", at));
	const replaced: unknown[][] = [], pushed: unknown[][] = [], calls: string[][] = [], nav: string[][] = [], state = { page: 1 };
	const no = () => { throw new DOMException("denied", "SecurityError"); };
	const sessionStorage = o.refused ? { getItem: no, setItem: no, removeItem: no } : storageOf(session, calls);
	const location = {
		hash, origin: "https://wasmdroid.dev", pathname: "/", search: o.search ?? SEARCH,
		replace: (u: string) => void nav.push(["replace", u]), assign: (u: string) => void nav.push(["assign", u]),
	};
	const history = { state, length: 1, replaceState: (...a: unknown[]) => void replaced.push(a), pushState: (...a: unknown[]) => void pushed.push(a) };
	const ctx: Record<string, unknown> = { location, sessionStorage, history, stop: () => void nav.push(["stop"]) };
	ctx.window = ctx;
	runInNewContext(code, ctx);
	const statics = runInContext("[RegExp.input, RegExp.lastMatch, RegExp.$1, RegExp.$2].join(' ')", ctx) as string;
	return { ctx, replaced, pushed, calls, nav, state, statics };
}
const agentCalls = (calls: string[][]) => calls.filter((c) => c[1] === AGENT_OPEN_KEY);

test("open: the first script takes #ai= and open= out of the address bar, keeps the history at one entry, and a reload has neither", () => {
	assert.equal(AGENT_OPEN_KEY, "wasmdroid.agent-open");
	assert.equal(AGENT_TAKE, "__wasmdroidTakeAgent");
	// The relay's tab: the fragment leaves the address bar at once (replaceState, no new entry), goes to sessionStorage,
	// and this load stops and loads the same address without it (location.replace: still one entry, so that the
	// page's window.close() works).
	const session = new Map<string, string>();
	const a = firstScript(`#ai=${S}&open=${I}`, session);
	assert.deepEqual(a.replaced, [[a.state, "", `/${SEARCH}`]]);
	assert.deepEqual(a.pushed, []);
	assert.deepEqual(agentCalls(a.calls), [["setItem", AGENT_OPEN_KEY, `${S}&${I}`]]);
	assert.deepEqual(a.nav, [["stop"], ["replace", `https://wasmdroid.dev/${SEARCH}`]]);
	assert.equal(AGENT_TAKE in a.ctx, false, "this load hands nothing over");
	assert.ok(!a.statics.includes(S) && !a.statics.includes(I), "RegExp's legacy statics keep neither");
	assert.equal(Object.values(a.ctx).includes(S), false);
	// The load after the hop: taken from sessionStorage and removed; handed over once; no hop, no entry.
	const b = firstScript("", session);
	assert.deepEqual([b.replaced, b.pushed, b.nav], [[], [], []]);
	assert.deepEqual(agentCalls(b.calls), [["getItem", AGENT_OPEN_KEY], ["removeItem", AGENT_OPEN_KEY]]);
	assert.equal(session.has(AGENT_OPEN_KEY), false);
	assert.deepEqual(takeAgentOpen(b.ctx), { secret: S, open: I });
	assert.equal(takeAgentOpen(b.ctx), null, "once");
	assert.equal(AGENT_TAKE in b.ctx, false);
	assert.ok(!b.statics.includes(S) && !b.statics.includes(I));
	// A reload: neither in the address nor in sessionStorage.
	const c = firstScript("", session);
	assert.equal(takeAgentOpen(c.ctx), null);
	assert.deepEqual([c.replaced, c.nav], [[], []]);
	// sessionStorage refused: no hop; the fragment still leaves the address bar and this load hands it over.
	const d = firstScript(`#ai=${S}&open=${I}`, new Map(), { refused: true });
	assert.deepEqual([d.replaced, d.nav], [[[d.state, "", `/${SEARCH}`]], []]);
	assert.deepEqual(takeAgentOpen(d.ctx), { secret: S, open: I });
	assert.equal(Object.values(Object.getOwnPropertyDescriptors(d.ctx)).some((x) => x.value === S), false);
	// Anything else in an agent tab's fragment leaves the address bar too, and nothing is taken.
	for (const hash of [`#ai=${S}`, `#ai=${S}&open=${I}x`, `#ai=${S.slice(1)}&open=${I}`, `#open=${I}&ai=${S}`, `#ai=${S}&open=${I}&x=1`]) {
		const e = firstScript(hash, new Map());
		assert.deepEqual(e.replaced, [[e.state, "", `/${SEARCH}`]], hash);
		assert.deepEqual([e.nav, agentCalls(e.calls).filter((x) => x[0] === "setItem")], [[], []], hash);
		assert.equal(takeAgentOpen(e.ctx), null, hash);
	}
	// A person's page with an ai link's fragment: it leaves the address bar, and nothing is kept or taken.
	const f = firstScript(`#ai=${S}&open=${I}`, new Map(), { search: "?android=17" });
	assert.deepEqual([f.replaced, f.nav, agentCalls(f.calls)], [[[f.state, "", "/?android=17"]], [], []]);
	assert.equal(takeAgentOpen(f.ctx), null);
	// A person's plain load touches none of it.
	const g = firstScript("", new Map([[AGENT_OPEN_KEY, `${S}&${I}`]]), { search: "?android=17" });
	assert.deepEqual([g.replaced, g.nav, agentCalls(g.calls)], [[], [], []]);
	assert.equal(takeAgentOpen(g.ctx), null);
	// What the closure hands over is checked again.
	assert.equal(takeAgentOpen({ [AGENT_TAKE]: () => `${S}&x` }), null);
	assert.equal(takeAgentOpen({ [AGENT_TAKE]: () => { throw new Error("gone"); } }), null);
	assert.equal(takeAgentOpen({}), null);
});

test("open: takeNewTab on an agent tab's new=1 leaves what the first script took", () => {
	// The other tab's keys a new tab may have copied, and the hop's: the first script takes the hop's first.
	const session = new Map<string, string>([[PHONE_N_KEY, "1"], [TAB_PHONE_KEY, "0123456789abcdef"], [OPEN_KEY, "fedcba9876543210"]]);
	firstScript(`#ai=${S}&open=${I}`, session);
	const b = firstScript("", session);
	const replaced: string[] = [];
	const calls: string[][] = [];
	const history = { state: null, replaceState: (_s: unknown, _t: string, url: string) => void replaced.push(url) };
	assert.deepEqual(takeNewTab({ location: { href: `https://wasmdroid.dev/${SEARCH}` }, history, sessionStorage: storageOf(session, calls) }), { res: "480", variant: "lite" });
	assert.deepEqual(replaced, ["/?android=17&agent=1&lite=1&wisp=ws%3A%2F%2F127.0.0.1%3A6002%2F"], "its screen is the visit's from here; lite=1 stays for its reloads");
	assert.deepEqual([...session], [], "the copied keys go");
	assert.deepEqual(takeAgentOpen(b.ctx), { secret: S, open: I }, "the closure keeps the agent's open");
});

/** A WebSocket for agentOpen: each made socket is kept; the test plays the relay. */
function fakeWs() {
	const made: FakeWs[] = [];
	class FakeWs {
		readyState = 0;
		readonly sent: string[] = [];
		closed = false;
		onopen: ((ev: unknown) => void) | null = null;
		onmessage: ((ev: { data: unknown }) => void) | null = null;
		onclose: ((ev: { code: number }) => void) | null = null;
		onerror: ((ev: unknown) => void) | null = null;
		readonly url: string;
		readonly protocol: string | string[] | undefined;
		constructor(url: string, protocol?: string | string[]) {
			this.url = url;
			this.protocol = protocol;
			made.push(this);
		}
		send(text: string) {
			if (this.readyState !== 1) throw new Error("not open");
			this.sent.push(text);
		}
		close() {
			if (this.closed) return;
			this.closed = true;
			this.readyState = 3;
			queueMicrotask(() => this.onclose?.({ code: 1000 }));
		}
		/** The relay's side. */
		open() {
			this.readyState = 1;
			this.onopen?.({});
		}
		tell(m: unknown) {
			this.onmessage?.({ data: typeof m === "string" ? m : JSON.stringify(m) });
		}
		drop() {
			this.readyState = 3;
			this.onerror?.({});
			this.onclose?.({ code: 1006 });
		}
	}
	return { WS: FakeWs as unknown as typeof WebSocket, made };
}
const OPENED = { t: "opened", name: "shopping", fresh: false, android: "17", lite: true, screen: "480", fp: FP };

test("open: opened, then claimAgentPhone, then claimed, all before the human check, and the room after it", async () => {
	const { WS, made } = fakeWs();
	const locks = fakeLocks();
	const order: string[] = [], notes: Array<string | null> = [];
	const run = openTab({
		took: { secret: S, open: I }, wisp: WISP, WebSocket: WS, clock: fakeClock().clock, note: (t) => void notes.push(t),
		claim: async (f) => {
			order.push(`claim ${f.name}`);
			const r = await claimAgentPhone({ v: f.android, locks, list: async () => [], fits: () => true, name: f.name || null, fresh: f.fresh, n: 1 });
			return { name: r.name, continued: r.kind === "continue" };
		},
		stop: (t) => void order.push(`stop ${t}`), close: () => void order.push("close"),
	});
	const ws = await socketOf(made);
	assert.equal(made.length, 1);
	assert.deepEqual([ws.url, ws.protocol], [`ws://127.0.0.1:6002${AGENT_PATH}`, AGENT_PROTOCOL]);
	assert.deepEqual([AGENT_PATH, AGENT_PROTOCOL], ["/agent/", "wasmdroid-agent.1"]);
	// While the socket waits, Chrome may ask about the local network: the badge says what to press, and no more once it opened.
	assert.deepEqual(notes, [OPEN_TEXT.allow]);
	ws.open();
	assert.deepEqual(notes, [OPEN_TEXT.allow, null]);
	const { room } = await shareKeys(S, LINK_NAMES);
	assert.deepEqual(ws.sent.map((x) => JSON.parse(x)), [{ t: "open", v: 1, id: I, room }], "the room the secret gives, never the secret");
	assert.ok(!ws.sent.join().includes(S));
	assert.deepEqual(order, [], "no claim before the relay's facts");
	ws.tell(OPENED);
	const r = await run;
	assert.deepEqual(order, ["claim shopping"]);
	assert.deepEqual(ws.sent.slice(1).map((x) => JSON.parse(x)), [{ t: "claimed", name: "shopping", continued: false }]);
	assert.ok(ws.closed, "the tab closes the socket after its answer");
	assert.deepEqual(r, { facts: { name: "shopping", fresh: false, android: "17", lite: true, screen: "480", fp: FP }, secret: S, name: "shopping", continued: false });
	// A refusal: refused {why}, and the tab closes itself.
	const second = fakeWs();
	const order2: string[] = [];
	const run2 = openTab({
		took: { secret: S, open: I }, wisp: WISP, WebSocket: second.WS, clock: fakeClock().clock,
		claim: async () => { throw new AgentError("name_taken", "made-up"); },
		stop: (t) => void order2.push(`stop ${t}`), close: () => void order2.push("close"),
	});
	await socketOf(second.made);
	second.made[0]!.open();
	second.made[0]!.tell({ ...OPENED, name: "groceries" });
	assert.equal(await run2, null);
	assert.deepEqual(JSON.parse(second.made[0]!.sent[1]!), { t: "refused", why: "name_taken" });
	assert.deepEqual(order2, ["close", `stop ${OPEN_TEXT.refused}`]);
	// The page's own order: the check-in and the claim in main() before its human check, the opened tab's link (its room)
	// only once a phone starts (enterPhone), and that link opens its room only after the human check.
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const main = page.slice(page.indexOf("async function main()"), page.indexOf("/** Load from file is offered no more"));
	assert.ok(main.indexOf("agentClaim(") > 0 && main.indexOf("agentClaim(") < main.indexOf("captcha = sessionTokens("), "the claim before the human check");
	assert.ok(!main.includes("startOpenedLink("), "no link in main() itself");
	const enter = page.slice(page.indexOf("function enterPhone("), page.indexOf("async function newPhone("));
	assert.match(enter, /startOpenedLink\(\)/, "the link as the restore or boot starts");
	const block = page.slice(page.indexOf("function startOpenedLink("), page.indexOf("// The Debug panel's network speed"));
	assert.match(block, /human: \(\) => humanChecked/, "its room only after the human check");
	assert.match(page.slice(page.indexOf("async function agentClaim("), page.indexOf("async function agentClaim(") + 2000), /openTab\(/);
});

test("open: a busy answer shows \"This link from the AI has expired.\" and starts no phone", async () => {
	assert.equal(OPEN_TEXT.expired, "This link from the AI has expired.");
	const cases: Array<[string, (ws: { open(): void; tell(m: unknown): void; drop(): void } | undefined, c: ReturnType<typeof fakeClock>) => Promise<void>, string?]> = [
		["busy", async (ws) => { ws!.open(); ws!.tell({ t: "busy", why: "expired" }); }],
		["an answer that is no message", async (ws) => { ws!.open(); ws!.tell("opened"); }],
		["a socket that never opens (2 minutes)", async (_ws, c) => { await c.advance(OPEN_ID_LIFE_MS - 1); await flush(); await c.advance(1); }],
		["no relay of this computer in ?wisp=", async () => {}, "wss://relay.example.test/"],
	];
	for (const [what, play, wisp] of cases) {
		const { WS, made } = fakeWs();
		const c = fakeClock();
		const said: string[] = [], notes: Array<string | null> = [];
		let claims = 0, closes = 0;
		const run = openTab({
			took: { secret: S, open: I }, wisp: wisp ?? WISP, WebSocket: WS, clock: c.clock, note: (t) => void notes.push(t),
			claim: async () => (claims++, { name: "x", continued: false }), stop: (t) => void said.push(t), close: () => void closes++,
		});
		await flush();
		await play(wisp ? made[0] : await socketOf(made), c);
		assert.equal(await run, null, what);
		assert.deepEqual([said, claims, closes], [[OPEN_TEXT.expired], 0, 0], what);
		assert.ok(made.every((w) => w.closed || w.readyState === 3), `${what}: the socket closed`);
		assert.equal(notes.at(-1) ?? null, null, `${what}: no note left`);
		if (wisp) assert.equal(made.length, 0, `${what}: no socket`);
	}
});

test("open: a reloaded agent tab starts no phone and says its link ended", async () => {
	assert.equal(OPEN_TEXT.reloaded, "This tab was opened by the AI. Its link ended with the reload.");
	const { WS, made } = fakeWs();
	const said: string[] = [];
	let claims = 0;
	const r = await openTab({ took: null, wisp: WISP, WebSocket: WS, claim: async () => (claims++, { name: "x", continued: false }), stop: (t) => void said.push(t), close: () => assert.fail("closed") });
	assert.equal(r, null);
	assert.deepEqual([said, claims, made.length], [[OPEN_TEXT.reloaded], 0, 0]);
	// The page asks openTab only on an agent tab (agent=1 in its address), and the reload keeps agent=1.
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(page, /const agentTab = q\.get\("agent"\) === "1";/);
	assert.match(page, /const agentTake = takeAgentOpen\(globalThis\);/);
	// The other texts, as the owner picked them.
	assert.equal(OPEN_TEXT.closed, "The AI closed this phone. You can close this tab.");
	assert.equal(OPEN_TEXT.left("shopping"), "The AI left. This phone is saved as shopping.");
	assert.equal(OPEN_TEXT.allow, "Press Allow in Chrome's question.");
	assert.equal(OPEN_TEXT.human, "Finish the human check below.");
});

type Row = { note: string; text: string; ok?: Record<string, unknown>; refused?: true };
const FIX = JSON.parse(readFileSync(new URL("./agent-open.json", import.meta.url), "utf8")) as {
	limits: Record<string, number>; rules: Record<string, string>; enums: Record<string, string[]>; fromTab: Row[]; toTab: Row[]; names: Array<{ name: string; ok: boolean }>;
};

test("wire: agent-open.json's messages decode or are refused as it says", () => {
	assert.deepEqual([FIX.limits.OPEN_V, FIX.limits.OPEN_ID_LIFE_MS, FIX.limits.OPEN_PHONES_MAX], [OPEN_V, OPEN_ID_LIFE_MS, AGENT_TABS_MAX]);
	assert.deepEqual([FIX.rules.phoneName, FIX.rules.secret, FIX.rules.openId, FIX.rules.fp], [NAME_OK.source, SECRET_RE.source, SECRET_RE.source, FP_RE.source]);
	assert.deepEqual([FIX.enums.android, FIX.enums.screen, FIX.enums.busyWhy], [[...ANDROID_VERSIONS], [...OPEN_SCREENS], [...BUSY_WHYS]]);
	// The relay to the tab: each decodes to the fixture's message, rebuilt from its own fields, or is refused.
	for (const r of FIX.toTab) {
		if (r.refused) assert.throws(() => decodeToTab(r.text), r.note);
		else assert.deepEqual(decodeToTab(r.text), r.ok, r.note);
	}
	// The tab to the relay: what the page sends is the fixture's text byte for byte; what the relay refuses, the page never sends.
	for (const r of FIX.fromTab) {
		let m: unknown;
		try {
			m = JSON.parse(r.text);
		} catch {
			m = r.text;
		}
		if (r.refused) assert.throws(() => encodeFromTab(m as FromTab), r.note);
		else assert.equal(encodeFromTab(m as FromTab), r.text, r.note);
	}
	// v11's name rule, after trimming, as both sides test it.
	for (const { name, ok } of FIX.names) assert.equal(cleanName(name) !== null, ok, JSON.stringify(name));
	// An unknown field is dropped, an unknown type, a binary frame and a text over 64 KiB are refused.
	const opened = decodeToTab(JSON.stringify({ ...JSON.parse(FIX.toTab[0]!.text), extra: 1 })) as OpenFacts & { t: string };
	assert.equal("extra" in opened, false);
	assert.throws(() => decodeToTab(JSON.stringify({ t: "tab", state: "claimed" })));
	assert.throws(() => decodeToTab(new ArrayBuffer(4) as unknown as string));
	assert.throws(() => decodeToTab(JSON.stringify({ ...JSON.parse(FIX.toTab[0]!.text), pad: "x".repeat(70_000) })));
	// The relay's port: only this computer's relay, as the relay writes ?wisp=.
	assert.equal(agentPortOf("ws://127.0.0.1:6001/"), 6001);
	for (const w of [null, "", "0", "wss://relay.example.test/", "ws://127.0.0.1:0/", "ws://127.0.0.1:70000/", "ws://localhost:6001/", "ws://127.0.0.1:6001/x", "ws://127.0.0.1:6001/,ws://127.0.0.1:6002/"]) {
		assert.equal(agentPortOf(w), null, String(w));
	}
});

test("open: an Android version this site does not serve is refused bad_target, which never clears, not phone_busy", async () => {
	// The tab's refusal travels as the fixture says, and the relay passes it on to the program.
	const row = FIX.fromTab.find((r) => r.note === "refused bad_target");
	assert.ok(row && !row.refused, "the fixture's row");
	assert.equal(encodeFromTab(JSON.parse(row.text) as FromTab), row.text);
	assert.ok(FIX.enums.busyWhy!.includes("bad_target"));
	const { WS, made } = fakeWs();
	const said: string[] = [];
	let closes = 0;
	const run = openTab({
		took: { secret: S, open: I }, wisp: WISP, WebSocket: WS, clock: fakeClock().clock,
		claim: async () => { throw new AgentError("bad_target", "made-up"); },
		stop: (t) => void said.push(t), close: () => void closes++,
	});
	(await socketOf(made)).open();
	made[0]!.tell({ ...OPENED, android: "15", lite: false });
	assert.equal(await run, null, "a known refusal: nothing thrown on");
	assert.deepEqual(JSON.parse(made[0]!.sent[1]!), { t: "refused", why: "bad_target" });
	assert.deepEqual([said, closes], [[OPEN_TEXT.refused], 1]);
	// android.ts: the relay asked for a version this page does not run.
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const claim = page.slice(page.indexOf("async function agentClaim("), page.indexOf("async function main()"));
	assert.match(claim, /if \(f\.android !== version\) throw new AgentError\("bad_target", `this site does not serve Android \$\{f\.android\}`\);/);
	assert.ok(!claim.includes('new AgentError("phone_busy"'));
});

test("open: lite at a screen other than 480p is refused bad_target with one plain sentence, before any claim; lite at 480p and full at any size pass", async () => {
	const facts = (o: Partial<OpenFacts>): OpenFacts => ({ name: "shopping", fresh: false, android: "17", lite: true, screen: "480", fp: FP, ...o });
	for (const screen of ["1440", "1080", "720"] as const) {
		const e = openRefusal(facts({ screen }));
		assert.ok(e instanceof AgentError && e.code === "bad_target", screen);
		assert.equal(e.message, LITE_SCREEN_RULE);
		assert.match(LITE_SCREEN_RULE, /^[^.\n]*480p[^.\n]*$/, "one plain sentence");
	}
	assert.equal(openRefusal(facts({})), null);
	for (const screen of OPEN_SCREENS) assert.equal(openRefusal(facts({ lite: false, screen })), null, screen);
	// The tab answers refused bad_target and closes, and claims nothing.
	for (const screen of ["1080", "720"] as const) {
		const { WS, made } = fakeWs();
		const said: string[] = [];
		let closes = 0, claims = 0;
		const run = openTab({
			took: { secret: S, open: I }, wisp: WISP, WebSocket: WS, clock: fakeClock().clock,
			claim: async () => (claims++, { name: "shopping", continued: false }),
			stop: (t) => void said.push(t), close: () => void closes++,
		});
		(await socketOf(made)).open();
		made[0]!.tell({ ...OPENED, screen });
		assert.equal(await run, null, screen);
		assert.deepEqual(JSON.parse(made[0]!.sent[1]!), { t: "refused", why: "bad_target" }, screen);
		assert.deepEqual([said, closes, claims], [[OPEN_TEXT.refused], 1, 0], screen);
	}
});

test("open: the link is told lite only when the tab's phone is lite: a new phone's kind is the visit's, a continued one's its save's", () => {
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const facts = page.match(/facts: \(\) => \(\{ name: [^\n]*\}\),/g) ?? [];
	assert.equal(facts.length, 2, "the person's link and the opened tab's");
	for (const f of facts) {
		assert.ok(f.includes('lite: phoneKind === "lite"'), f);
		assert.ok(!f.includes("run.facts.lite") && !f.includes("lite: false"), f);
	}
	const enter = page.slice(page.indexOf("function enterPhone("), page.indexOf("async function newPhone("));
	assert.ok(enter.indexOf("phoneKind = variant;") >= 0 && enter.indexOf("phoneKind = variant;") < enter.indexOf("startOpenedLink()"), "known before the opened tab's link starts");
	assert.ok(page.includes("enterPhone(visit.res, visitVariant);"), "a new phone: the visit's kind");
	assert.ok(page.includes("enterPhone(res, variantOf(m), m.display.dpi);"), "a continued phone: its save's");
});

test("open: an agent tab's save tries again every 1 s while it is refused, until 40 s have passed", async () => {
	// Refused twice (soon after the phone started: no home screen yet, or the look not in place), then saved.
	const c = fakeClock();
	const answers = ["refused", "refused", "saved"], at: number[] = [];
	assert.equal(await c.run(saveAgain(async () => (at.push(c.now), answers.shift()!), c.clock)), true);
	assert.deepEqual(at, [0, 1000, 2000]);
	// Refused all along: the last try at 40 s, then it gives up as before (the AI gets saved: false).
	const d = fakeClock();
	const tries: number[] = [];
	assert.equal(await d.run(saveAgain(async () => (tries.push(d.now), "refused"), d.clock)), false);
	assert.deepEqual([tries.length, tries.at(-1)], [41, 40_000]);
	// No phone that can save yet answers refused too; any other answer ends it at once.
	const e = fakeClock();
	let n = 0;
	assert.equal(await e.run(saveAgain(async () => (n++, "saving"), e.clock)), false);
	assert.equal(n, 1);
	// android.ts: the opened link's save is the Save path's, tried this way.
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const block = page.slice(page.indexOf("function startOpenedLink("), page.indexOf("function openedRuns("));
	assert.match(block, /save: \(\) => saveAgain\(\(\) => phoneSave\?\.\("save"\) \?\? Promise\.resolve\("refused"\)\),/);
});

/** android.ts's function from `from` to its closing brace at the line start. */
const bodyOf = (src: string, from: string) => {
	const at = src.indexOf(from);
	assert.ok(at >= 0, from);
	return src.slice(at, src.indexOf("\n}\n", at));
};

test("open: an agent tab refuses a person's saved phone, a loaded file and a share; only its claimed phone's save is marked the agent's", () => {
	assert.equal(OPEN_TEXT.yours, "This tab is the AI's phone. Open yours in another tab.");
	// The mark goes only with the claimed phone's key: any other phone the tab came to run is the person's.
	const claimed = { key: { v: "17" as const, id: "0123456789abcdef" } };
	assert.deepEqual(agentMark({ v: "17", id: "0123456789abcdef" }, claimed), { by: "agent" });
	assert.deepEqual(agentMark({ v: "17", id: "fedcba9876543210" }, claimed), {});
	assert.deepEqual(agentMark({ v: "16", id: "0123456789abcdef" }, claimed), {});
	assert.deepEqual(agentMark({ v: "17", id: "0123456789abcdef" }, null), {}, "a person's tab");
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(page, /let agentRun: \{ facts: OpenFacts; secret: string; name: string; continued: boolean; key: PhoneKey; agentLock: Held \} \| null = null;/);
	assert.match(bodyOf(page, "async function agentClaim("), /agentRun = \{ facts: r\.facts, secret: r\.secret, name: r\.name, continued: r\.continued, key: g\.key, agentLock: g\.agent \};/);
	const saved = bodyOf(page, "async function tabSaved(");
	assert.match(saved, /writeInfo\(tabKey, \{ name, setup: \(await readInfo\(tabKey\)\.catch\(\(\) => null\)\)\?\.setup \?\? null, \.\.\.agentMark\(tabKey, agentRun\) \}\)/);
	// The refusal says the text and comes before anything changes.
	assert.match(bodyOf(page, "function agentTabRefuses("), /\tif \(!agentRun\) return false;\n\tuiToast\(\{ msg: OPEN_TEXT\.yours, stay: true \}\);\n\treturn true;/);
	const before = (body: string, guard: string, ...after: string[]) => {
		const g = body.indexOf(guard);
		assert.ok(g > 0, guard);
		for (const x of after) assert.ok(body.indexOf(x) > g, `${guard} before ${x}`);
	};
	before(bodyOf(page, "async function startSaved("), "if (agentRun) return OPEN_TEXT.yours;", "openHere(", "claimOpened(", "takeKey(", 'choose("continue")');
	before(bodyOf(page, "async function loadSaveFile("), "if (agentTabRefuses()) return say(`refused: ${OPEN_TEXT.yours}`);", 'mark("load")', "uiLoad(", "loadFile(", "takeKey(");
	before(bodyOf(page, "function startReceive("), "if (agentTabRefuses()) return ((shareSecret = null), false);", "receiveRuns = true", "uiWelcome(", "shareReceive(");
	const hash = page.slice(page.indexOf('addEventListener("hashchange"'), page.indexOf("// One paint per animation frame"));
	before(hash, "if (agentTab) return void uiToast({ msg: OPEN_TEXT.yours, stay: true });", "shareSecret = secret", "reloadKeepingShare(", "startReceive(");
});

test("open: a relay this tab cannot reach says so, not that the link expired; a stopped agent tab lets its agent lock go", async () => {
	assert.equal(OPEN_TEXT.unreachable, "This tab could not reach the AI's program on this computer. You can close this tab.");
	// The relay is not running, or the person answered No to Chrome's local-network question.
	const cases: Array<[string, (ws: { open(): void; drop(): void }) => void]> = [
		["a socket that fails", (ws) => ws.drop()],
		["a closed socket after open", (ws) => { ws.open(); ws.drop(); }],
	];
	for (const [what, play] of cases) {
		const { WS, made } = fakeWs();
		const said: string[] = [];
		let claims = 0, closes = 0;
		const run = openTab({
			took: { secret: S, open: I }, wisp: WISP, WebSocket: WS, clock: fakeClock().clock,
			claim: async () => (claims++, { name: "x", continued: false }), stop: (t) => void said.push(t), close: () => void closes++,
		});
		play(await socketOf(made));
		assert.equal(await run, null, what);
		assert.deepEqual([said, claims, closes], [[OPEN_TEXT.unreachable], 0, 0], what);
	}
	// After the claim, a landing that stops (a failed human check, the daily limit, a GPU refusal, a failed continue)
	// frees the tab's agent lock, so it does not count toward the four.
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(bodyOf(page, "function stopsLanding("), /\tagentRun\?\.agentLock\.release\(\);\n/);
});

test("open: deleting an agent tab's claimed phone from the drawer while its check-in waits starts no other phone and marks nothing", () => {
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	// The drawer's Delete of the tab's own phone on the landing (its human check) comes here.
	assert.match(bodyOf(page, "async function removeSaved("), /if \(androidUi\.get\(\)\.phase === "landing"\) void cardAfterDelete\(\);/);
	const card = bodyOf(page, "async function cardAfterDelete(");
	// The deleted phone is offered no more (so the auto Continue has nothing to continue), and no other phone, which
	// may be a person's, is claimed, taken or offered in its place.
	const g = card.indexOf("if (agentRun) return;");
	assert.ok(g > card.indexOf("offered = null;") && g > card.indexOf("uiWelcome(null);"), "after the card goes");
	for (const x of ["claimPhone(", "takeKey(", "offerSaved("]) assert.ok(card.indexOf(x) > g, `before ${x}`);
	// Nothing is marked: a save marks only the claimed phone's key.
	assert.deepEqual(agentMark({ v: "17", id: "fedcba9876543210" }, { key: { v: "17", id: "0123456789abcdef" } }), {});
});

test("open: a share link opened in an agent tab is refused while its phone runs and during its check-in too, and never reloads the tab", () => {
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const hash = page.slice(page.indexOf('addEventListener("hashchange"'), page.indexOf("// One paint per animation frame"));
	// The address's agent=1, known before the check-in claims anything; the same text as the landing's refusal.
	assert.match(page, /const agentTab = q\.get\("agent"\) === "1";/);
	const g = hash.indexOf("if (agentTab) return void uiToast({ msg: OPEN_TEXT.yours, stay: true });");
	assert.ok(g > hash.indexOf("history.replaceState("), "after the secret left the address bar");
	// Before any phase is looked at: no secret kept, no reload of the tab, no receive and no question while it runs.
	for (const x of ["const ui = androidUi.get();", "shareSecret = secret", "reloadKeepingShare(", "startReceive(", "receiveWhileRunning("]) assert.ok(hash.indexOf(x) > g, x);
	assert.ok(!hash.includes("agentTabRefuses()"), "not the landing's guard alone");
});
