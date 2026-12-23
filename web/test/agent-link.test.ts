// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the page's AI link (src/agent-link.ts) over a fake room and a fake agent's program (fake-link-room.ts);
// every text, name and secret is made up.
//
//   node --test web/test/agent-link.test.ts
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { NetUse } from "../../js/core/devices.ts";
import { portSocket } from "../../js/core/net-port.ts";
import { pacedClock, type AgentClock } from "../src/agent-clock.ts";
import { AgentError } from "../src/agent-error.ts";
import { LINK_PATH, agentLink, linkOf, type AgentLink, type LinkRow, type LinkUi } from "../src/agent-link.ts";
import { agentNet, type AgentNet, type Channel } from "../src/agent-net.ts";
import { PART_MAX, whoOf } from "../src/agent-wire.ts";
import { agentSession, type AgentApi, type AgentTool } from "../src/android-agent.ts";
import { agentOf, androidUi, uiAgent, type AgentState } from "../src/android-ui.ts";
import { OPEN_TEXT } from "../src/wasmdroid-text.ts";
import { LINK_NAMES, commitOf, helloMac, newSecret, shareKeys } from "../src/share-key.ts";
import { linkUrl, roomLink } from "../src/share-signal.ts";
import type { PeerEnv } from "../src/share.ts";
import { startPhone } from "../src/wasmdroid-start.ts";
import { fakeClock } from "./fake-clock.ts";
import { FakeAgent, FakeLinkRoom, WHO } from "./fake-link-room.ts";
import { fakeRtc, type FakeRtcOptions } from "./fake-rtc.ts";

const PAGE = new URL("https://wasmdroid.dev/v12/android.html?android=17");
const START = `${PAGE.origin}${LINK_PATH}#ai=`;
const FACTS = { name: "made-up phone", android: "17" as const, lite: false, screen: { w: 1080, h: 1920, dpi: 480 } };
const SERVERS = ["wss://relay.example.test/"];
const json = (m: unknown) => JSON.stringify(m);
// WebCrypto finishes in real time, so a wait must cover the calls in flight, not only a count of turns.
let cryptoBusy = 0;
for (const name of ["sign", "verify", "digest", "deriveBits", "deriveKey", "importKey", "exportKey", "generateKey", "encrypt", "decrypt"] as const) {
	const subtle = globalThis.crypto.subtle as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
	const orig = subtle[name];
	if (typeof orig !== "function") continue;
	Object.defineProperty(subtle, name, {
		configurable: true,
		writable: true,
		value(this: unknown, ...a: unknown[]) {
			cryptoBusy++;
			return orig.apply(this, a).finally(() => { cryptoBusy--; });
		},
	});
}
const turn = () => new Promise<void>((r) => setImmediate(r));
const flush = async (n = 20) => {
	for (let i = 0; i < n; i++) await turn();
	const from = performance.now();
	while (cryptoBusy > 0) {
		if (performance.now() - from > 10_000) throw new Error("crypto never settled");
		await turn();
	}
};
/** Waits for `f`: 600 loops and at least 2 s of wall clock (a slow runner); `seen` says what was there when it ran out. */
async function until(f: () => boolean, what: string, seen?: () => unknown): Promise<void> {
	const from = performance.now();
	for (let i = 0; i < 600 || performance.now() - from < 2_000; i++) {
		if (f()) return;
		await flush(3);
	}
	assert.fail(`never: ${what}${seen ? ` (seen: ${JSON.stringify(seen())})` : ""}`);
}
/** Mocked time moves in steps, the microtasks and crypto running between them (so the room's pongs come in time). */
async function advance(t: TestContext, ms: number): Promise<void> {
	for (let left = ms; left > 0; left -= 250) {
		t.mock.timers.tick(Math.min(250, left));
		await flush(4);
	}
}

// The person's clipboard: copy() writes the whole link here.
const clips: string[] = [];
Object.defineProperty(globalThis.navigator, "clipboard", { value: { writeText: async (text: string) => void clips.push(text) }, configurable: true });

type Answer = (tool: AgentTool, args: Record<string, unknown>, signal: AbortSignal) => Promise<Record<string, unknown>>;
interface FakeSession {
	h: { accepts: number; letGos: string[]; calls: Array<{ tool: AgentTool; args: Record<string, unknown>; signal: AbortSignal }> };
	answer: Answer;
	api: AgentApi;
}
/** A session that records the link's hand-offs; its calls answer as `answer` says. */
function fakeSession(): FakeSession {
	const h: FakeSession["h"] = { accepts: 0, letGos: [], calls: [] };
	const listeners = new Set<(s: AgentState, step: string | null) => void>();
	const s: FakeSession = {
		h,
		answer: async () => ({ done: true }),
		api: {
			ready() {},
			accept() {
				h.accepts++;
				for (const f of [...listeners]) f("accepted", null);
			},
			letGo(why) {
				h.letGos.push(why);
			},
			call(tool: AgentTool, args: Record<string, unknown>, signal: AbortSignal) {
				h.calls.push({ tool, args, signal });
				return s.answer(tool, args, signal);
			},
			personInput() {}, choose() {}, handBack() {}, resume() {}, stop() {}, goOn() {}, afterSnapshot() {}, machineEnded() {},
			async beforeSnapshot() {},
			onState(f) {
				listeners.add(f);
				return () => void listeners.delete(f);
			},
			runs: [],
		},
	};
	return s;
}

/** A net that records the link's moves. */
function fakeNet(start: AgentNet["via"]) {
	const h = { to: [] as Channel[], backs: 0, closed: 0 };
	let via = start;
	const net: AgentNet = {
		async toProgram(ch) {
			if (via === "none") return;
			h.to.push(ch);
			via = "program";
		},
		closed() {
			h.closed++;
		},
		async back() {
			if (via !== "program") return;
			h.backs++;
			via = "own";
		},
		get via() {
			return via;
		},
	};
	return { h, net };
}

/** A machine whose netUse() records where its Wisp went (the worker's end of each port kept, closed after the test). */
function machine(t: TestContext) {
	const uses: NetUse[] = [];
	const ports: MessagePort[] = [];
	t.after(() => ports.forEach((p) => p.close()));
	const vm = {
		async netUse(to: NetUse) {
			uses.push(to);
			if ("port" in to) ports.push(to.port);
		},
	} as unknown as KernelHandle;
	return { vm, uses, ports };
}

/**
 * A tab's link on a fake room and fake peers; `net: "real"` moves a fake machine's Wisp (agentNet). `opened`: a tab the
 * relay opened, which vouched for `fp`; its save answers `saved`, and `offAtEnd` ends the link at the machine's end as
 * android.ts does.
 */
function world(t: TestContext, o: {
	rtc?: FakeRtcOptions; human?: boolean; net?: "real"; servers?: string[]; session?: AgentApi; clock?: ReturnType<typeof pacedClock>;
	opened?: { fp: string; saved?: boolean; offAtEnd?: boolean }; facts?: typeof FACTS;
} = {}) {
	const ro: FakeRtcOptions = { timers: "real", ...o.rtc };
	const rtc = fakeRtc(ro);
	const room = new FakeLinkRoom();
	const env: PeerEnv = { ...rtc.env, signal: (page, id, side, on, tm) => roomLink(page, id, side, on, { ...tm, make: (url) => room.socket(url) }) };
	// The page's own env counts its certificates (a browser reads each one's fingerprint from a throwaway peer).
	let certs = 0;
	const pageEnv: PeerEnv = { ...env, cert: () => (certs++, env.cert()) };
	const s = fakeSession();
	const m = machine(t);
	const servers = o.servers ?? SERVERS;
	const fake = fakeNet(servers.length ? "own" : "none");
	const net = o.net === "real" ? agentNet({ vm: () => m.vm, servers }) : fake.net;
	const uis: LinkUi[] = [];
	// The link's own rows for the Steps, in their order.
	const rows: LinkRow[] = [];
	// An opened tab's: what the link asked of the page, in its order; the phone still starting.
	const tab = { log: [] as string[], said: [] as string[], starting: false };
	const secret = newSecret();
	const w = {
		ro, rtc, room, env, s, m, fake, net, uis, rows, tab, secret, human: o.human ?? true,
		link: null as unknown as AgentLink,
		ui: () => uis.at(-1)!,
		certs: () => certs,
		/** The page's peers (the agent's are made with a certificate only). */
		pagePeers: () => rtc.peers.filter((p) => p.cfg.iceServers !== undefined),
		async copied() {
			const n = clips.length;
			await w.link.copy();
			return clips[n]!;
		},
	};
	const op = o.opened;
	w.link = agentLink({
		env: pageEnv, page: PAGE, human: () => w.human, session: o.session ?? s.api, clock: o.clock ?? pacedClock(fakeClock().clock), facts: () => o.facts ?? FACTS, net, ui: (l) => uis.push(l), row: (r) => rows.push(r),
		...(op ? {
			opened: {
				secret, fp: op.fp, starting: () => tab.starting,
				save: async () => (tab.log.push("save"), op.saved ?? true),
				end: () => {
					tab.log.push("end");
					if (op.offAtEnd) w.link.off("ended");
				},
				close: () => void tab.log.push("close"),
				say: (text: string) => (tab.log.push(`say ${text}`), void tab.said.push(text)),
			},
		} : {}),
	});
	t.after(() => w.link.off("off"));
	return w;
}
type World = ReturnType<typeof world>;

/** On, an agent joined with the link, the card, Accept, and the program's hello answered with the phone. */
async function connected(w: World, o: { who?: string; fp?: string } = {}) {
	if (!w.ui().on) await w.link.on();
	const link = await w.copied();
	const a = await FakeAgent.join(w.env, w.room, link, o);
	await until(() => w.ui().state === "asking", "the card", () => seenOf(w, a));
	w.link.accept();
	await until(() => w.ui().state === "connected" && a.fromPage("phone").length > 0, "connected", () => seenOf(w, a));
	return { a, link };
}
/** The link's and the room's state for a wait that ran out: states, seats, counts and message types only. */
function seenOf(w: World, a: FakeAgent) {
	const ui = w.ui();
	return {
		link: { on: ui.on, state: ui.state, path: ui.path, words: ui.words !== null, who: ui.who !== null },
		room: { phase: w.room.phase, page: w.room.seat("page"), agent: w.room.seat("agent"), ended: w.room.ended, sockets: w.room.urls.length, last: w.room.log.slice(-10).map(([side, t]) => `${side} ${t}`) },
		agent: { heard: a.got.slice(-10).map((m) => String(m.t)), ctl: a.ctl.length, offers: a.offers, approved: a.approved, words: a.words !== null },
		peers: w.pagePeers().length, certs: w.certs(),
	};
}
const resultOf = (a: FakeAgent, call: number) => a.fromPage("result").find((r) => r.call === call);

test("link: turning it on makes a new secret and one room socket, and no peer until an agent joins", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const w = world(t);
	assert.deepEqual(w.ui(), { on: false, state: "off", shown: null, words: null, who: null, path: null });
	await w.link.on();
	assert.deepEqual([w.ui().on, w.ui().state], [true, "waiting"]);
	assert.equal(w.room.urls.length, 1);
	assert.equal(w.room.urls[0], linkUrl(PAGE, w.room.id!));
	await advance(t, 95_000);
	assert.equal(w.room.urls.length, 1, "one room socket");
	assert.equal(w.room.pings.page, 3, "a ping every 30 s");
	assert.equal(w.rtc.peers.length, 0, "no peer");
	assert.equal(w.certs(), 0, "no certificate either until an agent joins");
	await w.link.on();
	assert.equal(w.room.urls.length, 1, "on() again changes nothing");
	const first = await w.copied();
	const id = w.room.id;
	w.link.off("off");
	await flush();
	assert.deepEqual(w.room.sent("bye"), [{ t: "bye", why: "off" }]);
	assert.deepEqual([w.ui().on, w.ui().state, w.ui().shown], [false, "off", null]);
	await w.link.on();
	const second = await w.copied();
	assert.notEqual(second, first, "a new secret at each turn on");
	assert.notEqual(w.room.id, id, "so a new room");
	assert.equal(w.rtc.peers.length, 0);
	assert.equal(w.certs(), 0);
});

test("link: the mode cannot go on before the human check", async (t) => {
	const w = world(t, { human: false });
	await assert.rejects(w.link.on());
	assert.deepEqual([w.ui().on, w.ui().state], [false, "off"]);
	assert.equal(w.room.urls.length, 0, "no room socket");
	await assert.rejects(w.link.copy(), "no link to copy");
	w.human = true;
	await w.link.on();
	assert.equal(w.room.urls.length, 1);
});

test("link: the agent's name keeps one line on the page: its line and paragraph separators go, the wire's whoOf is kept", async (t) => {
	const w = world(t);
	await w.link.on();
	const who = "Made-up\u2028 Agent\u2029";
	await FakeAgent.join(w.env, w.room, await w.copied(), { who });
	await until(() => w.ui().state === "asking", "the card");
	assert.equal(whoOf(who), who, "the wire's rule, which the program shares, keeps them");
	assert.equal(w.ui().who, "Made-up Agent");
});

test("link: the words, the agent's name and the card come before any remote description, candidate or channel", async (t) => {
	const w = world(t);
	await w.link.on();
	const who = "Made-up \u202eAgent\u2066 " + "x".repeat(60);
	const a = await FakeAgent.join(w.env, w.room, await w.copied(), { who });
	await until(() => w.ui().state === "asking", "the card");
	const ui = w.ui();
	assert.deepEqual(ui.words, a.words, "the program's words");
	assert.equal(ui.who, whoOf(who));
	assert.equal([...ui.who!].length, 40, "cut to 40 characters");
	assert.ok(!/[\u202a-\u202e\u2066-\u2069\p{Cc}]/u.test(ui.who!), "no control or direction character");
	const [pc] = w.pagePeers();
	assert.equal(pc!.remoteDescription, null, "the answer is held");
	assert.equal(pc!.added.length, 0, "no candidate added");
	assert.deepEqual(w.room.sent("cand"), [], "none sent");
	assert.deepEqual(w.room.sent("approve"), []);
	assert.ok(pc!.channels.every((c) => c.readyState === "connecting"), "no channel");
	assert.deepEqual(w.uis.map((u) => u.state).filter((s, i, all) => s !== all[i - 1]), ["off", "waiting", "asking"]);
	assert.equal(w.s.h.accepts, 0);
});

test("link: before Accept a message on a channel ends the link as unverified, and nothing of the phone was sent", async (t) => {
	const w = world(t, { rtc: { connectEarly: "send" } });
	await w.link.on();
	await FakeAgent.join(w.env, w.room, await w.copied());
	await until(() => w.ui().state === "ended", "the end");
	assert.deepEqual(w.room.sent("bye"), [{ t: "bye", why: "unverified" }]);
	assert.equal(w.ui().on, false);
	const [pc] = w.pagePeers();
	assert.ok(pc!.closed);
	assert.ok(pc!.channels.every((c) => c.sentText.length === 0 && c.sentBytes === 0), "nothing of the phone");
	assert.deepEqual([w.s.h.accepts, w.fake.h.to.length], [0, 0]);
	// Its message on ctl, too late to matter, changes nothing.
	const theirs = w.rtc.peers.find((p) => p !== pc)!.channels.find((c) => c.label === "ctl")!;
	try {
		theirs.end?.send(json({ t: "hello", v: 1 }));
	} catch {}
	await flush();
	assert.deepEqual([w.s.h.accepts, w.room.sent("bye").length], [0, 1]);
});

test("link: Accept applies the held answer, sends approve and then candidates; Refuse frees the seat", async (t) => {
	const w = world(t);
	w.room.binary = true; // serve-local's frames: binary
	await w.link.on();
	const link = await w.copied();
	const a = await FakeAgent.join(w.env, w.room, link);
	await until(() => w.ui().state === "asking", "the card");
	const [pc] = w.pagePeers();
	w.link.accept();
	assert.equal(w.ui().state, "connecting");
	await until(() => w.ui().state === "connected", "connected");
	const order = w.room.log.filter(([s]) => s === "page").map(([, tt]) => tt);
	assert.ok(order.indexOf("approve") >= 0 && order.indexOf("approve") < order.indexOf("cand"), order.join(" "));
	assert.ok(pc!.remoteDescription, "the held answer is in");
	assert.equal(w.s.h.accepts, 1);
	assert.deepEqual(a.fromPage("phone"), [{ t: "phone", v: 1, name: FACTS.name, android: "17", lite: false, screen: FACTS.screen, opened: false }]);
	assert.deepEqual(a.fromPage("state"), [{ t: "state", state: "ready" }]);
	assert.equal(w.ui().path, "direct");
	assert.deepEqual(w.fake.h.to.length, 1, "the internet moved to the program");

	// Refuse: another link's agent is let go, the seat is free, and the next agent gets a card.
	const v = world(t);
	await v.link.on();
	const vlink = await v.copied();
	const b = await FakeAgent.join(v.env, v.room, vlink);
	await until(() => v.ui().state === "asking", "the card");
	v.link.refuse();
	await until(() => !v.room.seat("agent") && b.heard("end").length === 1, "the seat freed");
	assert.equal(v.room.sent("refuse").length, 1);
	assert.deepEqual(b.got.slice(-2).map((m) => [m.t, m.why]), [["refuse", v.room.sent("refuse")[0]!.why], ["end", "refused"]]);
	assert.deepEqual([v.ui().on, v.ui().state], [true, "waiting"]);
	assert.ok(v.pagePeers()[0]!.closed);
	await FakeAgent.join(v.env, v.room, vlink);
	await until(() => v.ui().state === "asking", "a new card");
	assert.equal(v.s.h.accepts, 0);
});

test("link: no channel 30 s after Accept frees the seat, says no_path and keeps the link on", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const w = world(t, { rtc: { noPath: true } });
	await w.link.on();
	await FakeAgent.join(w.env, w.room, await w.copied());
	await until(() => w.ui().state === "asking", "the card");
	w.link.accept();
	await advance(t, 29_500);
	assert.deepEqual([w.room.sent("free").length, w.ui().state], [0, "connecting"]);
	await advance(t, 750);
	assert.equal(w.room.sent("free").length, 1);
	assert.deepEqual([w.ui().on, w.ui().state], [true, "no_path"]);
	assert.equal(w.room.phase, "open", "the room waits for another try");
	assert.ok(w.pagePeers()[0]!.closed);
	assert.equal(w.s.h.accepts, 0);
});

test("link: an agent not accepted in 10 minutes is cancelled expired by the room: the card goes at once and the link stays on", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const w = world(t);
	await w.link.on();
	const link = await w.copied();
	const a = await FakeAgent.join(w.env, w.room, link);
	await until(() => w.ui().state === "asking", "the card");
	await advance(t, 599_500);
	assert.equal(w.ui().state, "asking");
	await advance(t, 750);
	await until(() => a.heard("end").length === 1, "the agent let go");
	assert.deepEqual(a.got.slice(-2), [{ t: "refuse", why: "expired" }, { t: "end", why: "expired" }]);
	assert.deepEqual([w.ui().on, w.ui().state, w.ui().words, w.ui().who], [true, "waiting", null, null]);
	assert.ok(w.pagePeers()[0]!.closed);
	// Accept is a dead button no more: nothing to accept.
	w.link.accept();
	await flush();
	assert.deepEqual([w.room.sent("approve"), w.ui().state], [[], "waiting"]);
	await FakeAgent.join(w.env, w.room, link);
	await until(() => w.ui().state === "asking", "the next agent's card");
});

test("link: a channel whose maxMessageSize is under 65541 ends as broken", async (t) => {
	const w = world(t, { rtc: { maxMessage: 65536 } });
	await w.link.on();
	const a = await FakeAgent.join(w.env, w.room, await w.copied());
	await until(() => w.ui().state === "asking", "the card");
	w.link.accept();
	await until(() => w.ui().state === "ended", "the end");
	await until(() => a.fromPage("bye").length > 0, "the bye");
	assert.deepEqual(a.fromPage("bye"), [{ t: "bye", why: "broken" }]);
	assert.deepEqual(a.fromPage("phone"), [], "no phone facts");
	assert.equal(w.room.sent("free").length, 1);
	assert.deepEqual([w.ui().on, w.s.h.accepts, w.fake.h.to.length], [true, 0, 0]);
});

test("link: the internet moves to the program when the channels open, and back to relayFor's servers at bye, Stop, off and 60 s lost; a phone with no internet stays off", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const ends: Array<[string, (w: World, a: FakeAgent) => Promise<void>]> = [
		["bye", async (_w, a) => a.send({ t: "bye", why: "left" })],
		["stop", async (w) => w.link.off("stop")],
		["off", async (w) => w.link.off("off")],
		["lost", async (w, a) => {
			w.ro.noPath = true;
			a.ch.get("ctl")!.close();
			await advance(t, 59_000);
			assert.ok(!w.m.uses.some((u) => "servers" in u), "not before 60 s");
			await advance(t, 1_500);
		}],
	];
	for (const [what, end] of ends) {
		const w = world(t, { net: "real" });
		const { a } = await connected(w);
		await until(() => w.net.via === "program", `${what}: moved`);
		assert.equal(w.m.uses.length, 1);
		assert.ok("port" in w.m.uses[0]!);
		await end(w, a);
		await until(() => w.net.via === "own", `${what}: back`);
		assert.deepEqual(w.m.uses.at(-1), { servers: SERVERS }, what);
		assert.equal(w.m.uses.length, 2, what);
	}
	// ?wisp=0: the program adds no network the person turned off.
	const w = world(t, { net: "real", servers: [] });
	const { a } = await connected(w);
	await flush();
	assert.deepEqual([w.net.via, w.m.uses.length, a.fromPage("net-open").length], ["none", 0, 0]);
	w.link.off("off");
	await flush();
	assert.equal(w.m.uses.length, 0);
});

test("link: the internet moves to the program before the phone's facts go and the session takes the AI; a failed move ends it as broken", async (t) => {
	const w = world(t);
	let release!: () => void;
	const gate = new Promise<void>((r) => (release = r));
	let asked = 0;
	w.fake.net.toProgram = async () => {
		asked++;
		await gate;
	};
	await w.link.on();
	const a = await FakeAgent.join(w.env, w.room, await w.copied());
	await until(() => w.ui().state === "asking", "the card");
	w.link.accept();
	await until(() => asked === 1, "the move asked");
	await flush();
	assert.deepEqual([a.fromPage("phone").length, w.s.h.accepts, w.ui().state], [0, 0, "connecting"], "nothing before the move");
	release();
	await until(() => w.ui().state === "connected", "connected");
	assert.deepEqual([a.fromPage("phone").length, w.s.h.accepts], [1, 1]);

	// The worker refuses the port: the session ends as broken, the AI never had the phone, the internet never moved.
	const v = world(t, { net: "real" });
	v.m.vm.netUse = async (to: NetUse) => {
		v.m.uses.push(to);
		if ("port" in to) throw new Error("the worker refused the port");
	};
	await v.link.on();
	const b = await FakeAgent.join(v.env, v.room, await v.copied());
	await until(() => v.ui().state === "asking", "the card");
	v.link.accept();
	await until(() => b.fromPage("bye").length === 1, "the bye");
	assert.deepEqual(b.fromPage("bye"), [{ t: "bye", why: "broken" }]);
	assert.deepEqual([b.fromPage("phone").length, v.s.h.accepts, v.s.h.letGos], [0, 0, []]);
	assert.deepEqual([v.ui().on, v.ui().state, v.net.via], [true, "ended", "own"]);
	assert.equal(v.room.sent("free").length, 1);
	assert.ok(!v.m.uses.some((u) => "servers" in u), "no move at all");

	// The channels drop during the move: with no AI held, the internet goes back once the move is done.
	const u = world(t);
	let go!: () => void;
	const held = new Promise<void>((r) => (go = r));
	const move = u.fake.net.toProgram.bind(u.fake.net);
	let moves = 0;
	u.fake.net.toProgram = async (ch, ctl) => {
		moves++;
		await held;
		return move(ch, ctl);
	};
	await u.link.on();
	const c = await FakeAgent.join(u.env, u.room, await u.copied());
	await until(() => u.ui().state === "asking", "the card");
	u.link.accept();
	await until(() => moves === 1, "the move asked");
	u.ro.noPath = true;
	c.ch.get("ctl")!.close();
	await until(() => u.pagePeers().length === 2, "a new peer");
	go();
	await until(() => u.fake.h.backs === 1, "the internet back");
	assert.deepEqual([u.net.via, c.fromPage("phone").length, u.s.h.accepts], ["own", 0, 0]);

	// The next peer's move starts before the old one ends: the old one takes nothing back after it.
	const x = world(t);
	let open!: () => void;
	const slow = new Promise<void>((r) => (open = r));
	const moveX = x.fake.net.toProgram.bind(x.fake.net);
	let movesX = 0;
	x.fake.net.toProgram = async (ch, ctl) => {
		movesX++;
		await slow;
		return moveX(ch, ctl);
	};
	await x.link.on();
	const d = await FakeAgent.join(x.env, x.room, await x.copied());
	await until(() => x.ui().state === "asking", "the card");
	x.link.accept();
	await until(() => movesX === 1, "the first move asked");
	d.ch.get("ctl")!.close();
	await until(() => movesX === 2, "the next peer's move asked");
	open();
	await until(() => x.ui().state === "connected", "connected");
	await flush();
	assert.deepEqual([x.fake.h.backs, x.net.via, x.s.h.accepts], [0, "program", 1]);
});

test("link: during a drop the phone has no internet and never the shared relay", async (t) => {
	const w = world(t, { net: "real" });
	const { a } = await connected(w);
	await until(() => w.net.via === "program", "moved");
	const sock = portSocket(w.m.ports[0]!);
	let closed = 0;
	sock.onclose = () => void closed++;
	await until(() => a.fromPage("net-open").length === 1, "net-open");
	w.ro.noPath = true;
	a.ch.get("ctl")!.close();
	await until(() => w.ui().state === "lost", "lost");
	await until(() => closed === 1, "the transport ended");
	// The guest tries again during the drop: no internet, and never the servers.
	const again = portSocket(w.m.ports[0]!);
	let closedAgain = 0;
	again.onclose = () => void closedAgain++;
	await until(() => closedAgain === 1, "an open answered closed");
	assert.deepEqual([w.m.uses.length, w.net.via], [1, "program"]);
	// The channels come back: a new port carries the program's internet.
	w.ro.noPath = false;
	await until(() => !!w.pagePeers().at(-1)!.remoteDescription, "the answer in");
	w.pagePeers().at(-1)!.close();
	await until(() => w.ui().state === "connected" && w.m.uses.length === 2, "back on the program");
	assert.ok("port" in w.m.uses[1]!);
	assert.ok(!w.m.uses.some((u) => "servers" in u));
});

test("link: a dropped channel makes a new offer with the same certificate and no card; a call in flight answers link_lost after 30 s; at 60 s the AI is let go", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const w = world(t);
	w.s.answer = (_tool, _args, signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
	const { a } = await connected(w);
	const shown = w.uis.length;
	a.send({ t: "call", call: 1, tool: "tap", args: { target: { x: 1, y: 1 } } });
	await until(() => w.s.h.calls.length === 1, "the call");
	const signal = w.s.h.calls[0]!.signal;

	// A drop that comes back: a new peer with the same certificate, a new offer, no card.
	a.ch.get("ctl")!.close();
	await until(() => w.uis.slice(shown).some((u) => u.state === "lost"), "lost");
	await until(() => w.ui().state === "connected" && a.fromPage("phone").length === 2, "back");
	const peers = w.pagePeers();
	assert.equal(peers.length, 2);
	assert.equal(peers[1]!.cfg.certificates![0], peers[0]!.cfg.certificates![0], "the same certificate");
	assert.equal(w.certs(), 1, "made once, when the agent joined");
	assert.equal(a.offers, 2);
	assert.ok(!w.uis.slice(shown).some((u) => u.state === "asking"), "no card");
	assert.equal(signal.aborted, false, "the call runs on");

	// A drop that lasts: at 30 s the call answers link_lost, sent once the channels are back.
	w.ro.noPath = true;
	a.ch.get("ctl")!.close();
	await until(() => w.ui().state === "lost", "lost again");
	await advance(t, 29_500);
	assert.equal(signal.aborted, false);
	await advance(t, 750);
	assert.ok(signal.aborted);
	assert.ok(signal.reason instanceof AgentError && signal.reason.code === "link_lost");
	w.ro.noPath = false;
	await until(() => !!w.pagePeers().at(-1)!.remoteDescription, "the answer in");
	w.pagePeers().at(-1)!.close();
	await until(() => resultOf(a, 1) !== undefined, "the call's answer");
	assert.deepEqual((resultOf(a, 1)!.error as { code: string }).code, "link_lost");
	assert.deepEqual(w.s.h.letGos, []);

	// A drop of 60 s: the seat is freed and the AI let go.
	w.ro.noPath = true;
	a.ch.get("ctl")!.close();
	await until(() => w.ui().state === "lost", "lost a third time");
	await advance(t, 59_500);
	assert.deepEqual([w.room.sent("free").length, w.s.h.letGos], [0, []]);
	await advance(t, 750);
	assert.equal(w.room.sent("free").length, 1);
	assert.deepEqual(w.s.h.letGos, ["link_lost"]);
	assert.deepEqual([w.ui().on, w.ui().state, w.fake.h.backs], [true, "ended", 1]);
});

test("link: the agent's room gone plus no ctl pong in 2 s frees the seat at once", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	// The program still there: its pong keeps the phone.
	const v = world(t);
	const { a: alive } = await connected(v);
	alive.leaveRoom();
	await until(() => alive.fromPage("ping").length === 1, "the ping");
	await advance(t, 3_000);
	assert.deepEqual([v.room.sent("free").length, v.ui().state, v.s.h.letGos], [0, "connected", []]);

	// A crashed program: no pong in 2 s.
	const w = world(t);
	const { a } = await connected(w);
	a.pongs = false;
	a.leaveRoom();
	await until(() => a.fromPage("ping").length === 1, "the ping");
	await advance(t, 1_750);
	assert.equal(w.room.sent("free").length, 0);
	await advance(t, 500);
	assert.equal(w.room.sent("free").length, 1);
	assert.deepEqual(w.s.h.letGos, ["link_lost"]);
	assert.deepEqual([w.ui().on, w.ui().state, w.fake.h.backs], [true, "ended", 1]);
	assert.ok(!w.room.seat("agent"), "a new agent may join at once");
});

test("link: a new program run (another fingerprint) gets the card again, and so does the same one after its bye", async (t) => {
	const w = world(t);
	const { a, link } = await connected(w);
	a.send({ t: "bye", why: "left" });
	a.say({ t: "bye", why: "left" });
	await until(() => w.ui().state === "ended" && !w.room.seat("agent"), "the program left");
	assert.deepEqual(w.s.h.letGos, ["link_ended"]);
	assert.equal(w.fake.h.backs, 1);
	assert.equal(w.ui().on, true, "the link stays on");
	const same = await FakeAgent.join(w.env, w.room, link, { fp: a.fp });
	await until(() => w.ui().state === "asking", "the card for the same program after its bye");
	assert.equal(w.room.sent("approve").length, 1);
	w.link.refuse();
	await until(() => !w.room.seat("agent") && same.heard("end").length === 1, "refused");
	assert.equal(same.heard("refuse").length, 1);
	const other = await FakeAgent.join(w.env, w.room, link);
	assert.notEqual(other.fp, a.fp);
	await until(() => w.ui().state === "asking", "the card for another program run");
	assert.equal(w.room.sent("approve").length, 1);
});

test("link: a Worker deploy (4404 on the comeback) opens the room again under the same id, and the channels run on", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const w = world(t);
	const { a } = await connected(w);
	const id = w.room.id!;
	w.room.restart();
	await advance(t, 1_500);
	const pages = () => w.room.urls.filter((u) => u.includes("side=page"));
	await until(() => pages().length === 3 && w.room.phase === "open", "the room again");
	assert.match(pages()[1]!, /&back=1&token=/, "the comeback");
	assert.equal(pages()[2], linkUrl(PAGE, id), "opened again under the same id");
	assert.deepEqual([w.ui().on, w.ui().state], [true, "connected"]);
	a.send({ t: "call", call: 2, tool: "snapshot", args: {} });
	await until(() => resultOf(a, 2) !== undefined, "the call's answer");
	assert.deepEqual(resultOf(a, 2), { t: "result", call: 2, ok: true, data: { done: true } });
	assert.deepEqual(w.s.h.letGos, []);
});

test("link: a room opened again during the card takes the card down", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const w = world(t);
	await w.link.on();
	await FakeAgent.join(w.env, w.room, await w.copied());
	await until(() => w.ui().state === "asking", "the card");
	w.room.restart();
	await advance(t, 1_500);
	await until(() => w.room.phase === "open", "the room again");
	assert.deepEqual([w.ui().on, w.ui().state, w.ui().words, w.ui().who], [true, "waiting", null, null]);
	assert.ok(w.pagePeers()[0]!.closed);
});

test("link: a waiting link whose room cannot be reached tries again every 30 s and stays on", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const w = world(t);
	await w.link.on();
	const link = await w.copied();
	const pages = () => w.room.urls.filter((u) => u.includes("side=page") && !u.includes("back=1")).length;
	w.room.down = true;
	w.room.restart();
	// The comebacks (1 + 2 + 4 + 8 + 16 s) fail, then the first try to open the room again.
	await advance(t, 32_000);
	assert.deepEqual([w.ui().on, w.ui().state, pages()], [true, "waiting", 2]);
	await advance(t, 60_000);
	assert.deepEqual([w.ui().on, w.ui().state, pages()], [true, "waiting", 4], "a try every 30 s");
	w.room.down = false;
	await advance(t, 30_000);
	await until(() => w.room.phase === "open", "the room again");
	assert.equal(pages(), 5);
	await FakeAgent.join(w.env, w.room, link);
	await until(() => w.ui().state === "asking", "an agent's card on the same link");
});

test("link: a deploy's re-join is approved with no card", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const w = world(t);
	const { a } = await connected(w);
	const shown = w.uis.length;
	w.room.restart();
	await advance(t, 1_500);
	await until(() => w.room.phase === "open", "the room again");
	const offers = a.offers;
	a.connect();
	await until(() => w.room.sent("approve").length === 2, "approved again");
	assert.equal(w.room.phase, "approved");
	assert.ok(!w.uis.slice(shown).some((u) => u.state === "asking"), "no card");
	assert.equal(a.offers, offers, "the channels run on: no new offer");
	assert.equal(w.ui().state, "connected");
	// Ten minutes later the room has not dropped it.
	await advance(t, 600_500);
	assert.ok(w.room.seat("agent"));
});

type Msg = Record<string, unknown>;
const FORGED: Msg = { t: "hello", fp: `${"AB:".repeat(31)}CD`, mac: "m".repeat(43), who: "Stranger" };
/** Another program on the room's agent seat: it joins, commits, and at the page's hello sends `then` back to back. */
function stranger(w: World, then: Msg[] = [FORGED], commit = "c".repeat(43)) {
	const got: Msg[] = [];
	const s = w.room.socket(`ws://127.0.0.1:8505/link/${w.room.id}?side=agent`);
	s.onmessage = (e) => {
		const m = JSON.parse(e.data as string) as Msg;
		got.push(m);
		if (m.t === "joined") s.send(json({ t: "commit", c: commit }));
		if (m.t === "hello") for (const x of then) s.send(json(x));
	};
	return got;
}

test("link: while an AI holds the phone another program's join is refused busy and the AI's calls go on, after a deploy and after its room socket was away 60 s", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const away: Array<[string, (w: World, a: FakeAgent) => Promise<void>]> = [
		["deploy", async (w) => {
			w.room.restart();
			await advance(t, 1_500);
			await until(() => w.room.phase === "open", "the room again");
		}],
		["away 60 s", async (w, a) => {
			a.leaveRoom();
			await until(() => a.fromPage("ping").length === 1, "the ping");
			await advance(t, 61_000);
			assert.ok(!w.room.seat("agent"), "the room freed the agent's seat");
		}],
	];
	for (const [what, gone] of away) {
		const w = world(t);
		const { a, link } = await connected(w);
		const shown = w.uis.length;
		await gone(w, a);
		const ctl = a.ch.get("ctl")!;
		// A second program run with the link: its hello checks out, but it is not the accepted one.
		const b = await FakeAgent.join(w.env, w.room, link);
		await until(() => b.heard("end").length === 1, `${what}: the second program let go`);
		assert.deepEqual(b.heard("refuse"), [{ t: "refuse", why: "busy" }], what);
		assert.equal(b.heard("end")[0]!.why, "refused", what);
		assert.equal(b.offers, 0, `${what}: no offer`);
		// Strangers, and a second program that leaves at once: what the room relays from that seat after the page refused
		// or freed it (before the room read that) is not the AI's.
		const k = await shareKeys(link.slice(START.length), LINK_NAMES);
		const fp2 = `${"CD:".repeat(31)}EF`;
		const sdp = { t: "sdp", kind: "answer", sdp: `v=0\r\na=fingerprint:sha-256 ${FORGED.fp}\r\n`, mac: "m".repeat(43) };
		const tries: Array<[string, Msg[], string?]> = [
			["a hello that does not check", [FORGED]],
			["a hello that does not check, then bye", [FORGED, { t: "bye", why: "left" }]],
			["a hello that does not check, then a bad message", [FORGED, { t: "zzz" }]],
			["an answer before its hello", [sdp, FORGED]],
			["a second program's hello, then bye", [{ t: "hello", fp: fp2, mac: await helloMac(k, "get", fp2, "Second"), who: "Second" }, { t: "bye", why: "left" }], await commitOf(k, fp2)],
		];
		let call = 10;
		for (const [how, then, commit] of tries) {
			const s = stranger(w, then, commit);
			await until(() => s.some((m) => m.t === "end"), `${what}, ${how}: let go`);
			await flush();
			await advance(t, 3_000);
			assert.equal(ctl.readyState, "open", `${what}, ${how}: the AI's channels run on`);
			assert.deepEqual([w.pagePeers().length, w.pagePeers()[0]!.closed], [1, false], `${what}, ${how}: no new peer`);
			assert.ok(!w.uis.slice(shown).some((u) => u.state !== "connected"), `${what}, ${how}: no card, no other state`);
			assert.deepEqual([w.ui().on, w.ui().who, w.s.h.letGos], [true, WHO, []], `${what}, ${how}`);
			a.send({ t: "call", call: ++call, tool: "snapshot", args: {} });
			await until(() => resultOf(a, call) !== undefined, `${what}, ${how}: the call's answer`);
			assert.deepEqual(resultOf(a, call), { t: "result", call, ok: true, data: { done: true } }, `${what}, ${how}`);
		}
		// The accepted program run takes its seat back with no card (its join replaces the last refused seat).
		a.connect();
		await until(() => w.room.phase === "approved", `${what}: approved again`);
		assert.ok(!w.uis.slice(shown).some((u) => u.state === "asking"), `${what}: no card`);
		await advance(t, 120_000);
		assert.deepEqual([w.ui().state, w.s.h.letGos, ctl.readyState], ["connected", [], "open"], what);
	}
});

test("link: a reload starts with the mode off, and nothing of the secret is in storage, a save's manifest or phone.json", async (t) => {
	const writes: string[] = [];
	const store = () => ({ getItem: () => null, setItem: (k: string, v: string) => void writes.push(`${k}=${v}`), removeItem: () => {}, clear: () => {}, key: () => null, length: 0 });
	for (const name of ["localStorage", "sessionStorage"]) {
		const was = Object.getOwnPropertyDescriptor(globalThis, name);
		Object.defineProperty(globalThis, name, { value: store(), configurable: true });
		t.after(() => (was ? Object.defineProperty(globalThis, name, was) : delete (globalThis as Record<string, unknown>)[name]));
	}
	const w = world(t);
	const { a, link } = await connected(w);
	const secret = link.slice(START.length);
	a.send({ t: "call", call: 1, tool: "snapshot", args: {} });
	await until(() => resultOf(a, 1) !== undefined, "a call");
	uiAgent(41, () => ({ link: w.ui() }));
	w.link.off("off");
	assert.deepEqual(writes, [], "no storage");
	assert.ok(!JSON.stringify(w.uis).includes(secret), "not in the link's states");
	assert.ok(!JSON.stringify(androidUi.get()).includes(secret), "not in the store");
	// A reload: a new link, off, with nothing to copy.
	const v = world(t);
	assert.deepEqual(v.ui(), { on: false, state: "off", shown: null, words: null, who: null, path: null });
	await assert.rejects(v.link.copy());
	// The module keeps it in its closure: no storage call, and the save's code never reaches the link.
	const code = readFileSync(new URL("../src/agent-link.ts", import.meta.url), "utf8");
	assert.ok(!/localStorage|sessionStorage|indexedDB|navigator\.storage/.test(code));
	for (const f of ["android-gpu.ts", "saved-phones.ts", "saved-phone.ts", "android-manifest.ts"]) {
		assert.ok(!/agent-link|agentLink/.test(readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8")), f);
	}
	// android.ts wires the saves: it names the link only in its imports, its own block (Stop's linkOff to the harness) and pagehide.
	const android = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const from = android.indexOf("\tlinkOff: () => {"), to = android.indexOf("// The Debug panel's network speed");
	assert.ok(from > 0 && to > from, "the link's block");
	const rest = (android.slice(0, from) + android.slice(to))
		.replace(/^import[\s\S]*?from "[^"]+";$/gm, "")
		.replace('addEventListener("pagehide", () => agentLinkApi()?.pagehide());', "");
	assert.ok(!/agent-link|agentLink/i.test(rest), "no save path of android.ts reaches the link");
});

test("link: pagehide says bye tab on ctl and in the room, turns the mode off and lets the AI go", async (t) => {
	const w = world(t);
	const { a } = await connected(w);
	w.link.pagehide();
	assert.deepEqual([w.ui().on, w.ui().state], [false, "off"]);
	await until(() => a.fromPage("bye").length === 1 && w.room.sent("bye").length === 1, "both byes");
	assert.deepEqual(a.fromPage("bye"), [{ t: "bye", why: "tab" }]);
	assert.deepEqual(w.room.sent("bye"), [{ t: "bye", why: "tab" }]);
	assert.deepEqual(w.s.h.letGos, ["link_ended"]);
	await assert.rejects(w.link.copy(), "the secret is gone");
	w.link.pagehide();
	await flush();
	assert.equal(w.room.sent("bye").length, 1, "once");
});

test("link: Stop on the person's phone turns the mode off and ends the link", async (t) => {
	let link!: AgentLink;
	const session = agentSession({ draw: () => null, canvas: () => ({}) as HTMLCanvasElement, touch: () => ({}) as never, key: () => {}, clock: fakeClock().clock, linkOff: () => link.off("stop") });
	const w = world(t, { session, net: "real" });
	link = w.link;
	const { a } = await connected(w);
	assert.equal(agentOf(androidUi.get()).state, "accepted");
	await until(() => w.net.via === "program", "moved");
	session.stop();
	assert.deepEqual([w.ui().on, w.ui().state], [false, "off"]);
	await flush();
	assert.deepEqual(w.room.sent("bye"), [{ t: "bye", why: "stop" }]);
	await until(() => a.fromPage("bye").length === 1, "the program's bye");
	assert.deepEqual(a.fromPage("bye"), [{ t: "bye", why: "stop" }]);
	assert.equal(agentOf(androidUi.get()).state, "stopped", "the badge keeps AI stopped");
	await until(() => w.net.via === "own", "back");
	assert.deepEqual(w.m.uses.at(-1), { servers: SERVERS });
});

test("link: the machine's end turns the mode off", async (t) => {
	const w = world(t);
	const { a } = await connected(w);
	w.link.off("ended");
	assert.deepEqual([w.ui().on, w.ui().state], [false, "off"]);
	await flush();
	assert.deepEqual(w.room.sent("bye"), [{ t: "bye", why: "ended" }]);
	await until(() => a.fromPage("bye").length === 1, "the program's bye");
	assert.deepEqual(a.fromPage("bye"), [{ t: "bye", why: "ended" }]);
	assert.deepEqual(w.s.h.letGos, ["link_ended"]);
	await flush();
	assert.equal(w.fake.h.backs, 1);
	await assert.rejects(w.link.copy(), "the secret is gone");
});

test("link: the machine's end answers the calls in flight no_phone before its bye; Stop and off leave them to the bye", async (t) => {
	const hang: Answer = (_tool, _args, signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
	const msgs = (a: FakeAgent) => a.ctl.filter((m): m is Record<string, unknown> => typeof m === "object" && m !== null && !(m instanceof ArrayBuffer));
	for (const why of ["ended", "stop", "off"] as const) {
		const w = world(t);
		w.s.answer = hang;
		const { a } = await connected(w);
		a.send({ t: "call", call: 1, tool: "tap", args: { target: { x: 1, y: 1 } } });
		a.send({ t: "call", call: 2, tool: "install_app", args: { name: "notes.apk", size: 10, sha256: "0".repeat(64) } });
		await until(() => w.s.h.calls.length === 1, `${why}: the calls`);
		await flush();
		w.link.off(why);
		await until(() => a.fromPage("bye").length === 1, `${why}: the bye`);
		const said = msgs(a).filter((m) => m.t === "result" || m.t === "bye").map((m) => [m.t, m.call ?? m.why, (m.error as { code?: string } | undefined)?.code]);
		if (why === "ended") {
			assert.deepEqual(said, [["result", 1, "no_phone"], ["result", 2, "no_phone"], ["bye", "ended", undefined]], why);
			assert.deepEqual(resultOf(a, 1)!.error, { code: "no_phone", text: "this phone's machine has ended: call list_phones" });
		} else assert.deepEqual(said, [["bye", why, undefined]], `${why}: the program answers them link_ended`);
	}
});

test("link: a screenshot result goes as its header and then binary parts of at most 64 KiB", async (t) => {
	const w = world(t);
	const bytes = Uint8Array.from({ length: 150_000 }, (_, i) => (i * 7) & 255);
	w.s.answer = async (tool) => (tool === "screenshot" ? { base64: Buffer.from(bytes).toString("base64"), mime: "image/png", width: 576, height: 1024, scale: 0.533, age_ms: 12 } : {});
	const { a } = await connected(w);
	a.send({ t: "call", call: 3, tool: "screenshot", args: { max: 1024 } });
	await until(() => a.ctl.filter((x) => x instanceof ArrayBuffer).length === 3, "the parts");
	const i = a.ctl.findIndex((m) => (m as { t?: string }).t === "result");
	assert.deepEqual(a.ctl[i], { t: "result", call: 3, ok: true, data: { width: 576, height: 1024, scale: 0.533, age_ms: 12 }, image: { mime: "image/png", bytes: 150_000 } });
	const parts = a.ctl.slice(i + 1, i + 4) as ArrayBuffer[];
	assert.deepEqual(parts.map((p) => p.byteLength), [PART_MAX, PART_MAX, 150_000 - 2 * PART_MAX]);
	assert.deepEqual(Buffer.concat(parts.map((p) => new Uint8Array(p))), Buffer.from(bytes));
});

test("link: a result too big for the link answers bad_target, and one the wire refuses answers timeout", async (t) => {
	const w = world(t);
	w.s.answer = async (tool) => (tool === "logs" ? { lines: ["x".repeat(300_000)] } : (null as unknown as Record<string, unknown>));
	const { a } = await connected(w);
	a.send({ t: "call", call: 1, tool: "logs", args: {} });
	a.send({ t: "call", call: 2, tool: "list_apps", args: {} });
	await until(() => resultOf(a, 2) !== undefined, "both answers");
	assert.deepEqual(resultOf(a, 1)!.error, { code: "bad_target", text: "the answer is too big for the link; ask for less" });
	assert.equal((resultOf(a, 2)!.error as { code: string }).code, "timeout");
	assert.equal(w.ui().state, "connected", "the link goes on");
});

test("link: an answer the page itself could not send is timeout with the page's own text, not the phone's", async (t) => {
	const w = world(t);
	w.s.answer = async (tool) => {
		if (tool === "logs") throw new Error("made-up");
		if (tool === "list_apps") return null as unknown as Record<string, unknown>;
		// Data the wire refuses, and an AgentError whose data it refuses (its second try).
		if (tool === "crashes") return [1] as unknown as Record<string, unknown>;
		if (tool === "snapshot") throw new AgentError("not_found", "made-up", [1] as unknown as Record<string, unknown>);
		return { done: true };
	};
	const { a } = await connected(w);
	const tools = ["logs", "list_apps", "crashes", "snapshot"] as const;
	tools.forEach((tool, i) => a.send({ t: "call", call: i + 1, tool, args: {} }));
	await until(() => tools.every((_, i) => resultOf(a, i + 1) !== undefined), "the answers");
	tools.forEach((tool, i) => assert.deepEqual(resultOf(a, i + 1)!.error, { code: "timeout", text: "the page could not send this answer" }, tool));
	assert.equal(w.ui().state, "connected", "the link goes on");
});

test("link: a result made while ctl is not open waits for the next ctl, and its size is measured on the channel that sends it", async (t) => {
	const w = world(t);
	const done = new Map<AgentTool, (data: Record<string, unknown>) => void>();
	w.s.answer = (tool) => new Promise((resolve) => done.set(tool, resolve));
	const { a } = await connected(w);
	const back = async () => {
		w.ro.noPath = false;
		await until(() => !!w.pagePeers().at(-1)!.remoteDescription, "the answer in");
		const peers = w.pagePeers().length;
		w.pagePeers().at(-1)!.close();
		await until(() => w.pagePeers().length > peers && w.ui().state === "connected" && a.ch.get("ctl")?.readyState === "open", "connected again");
	};
	// The result comes just as ctl closes, before the page has heard the close.
	a.send({ t: "call", call: 1, tool: "snapshot", args: {} });
	await until(() => done.has("snapshot"), "the first call");
	w.ro.noPath = true;
	done.get("snapshot")!({ done: true });
	a.ch.get("ctl")!.close();
	await until(() => w.ui().state === "lost", "lost");
	await back();
	await until(() => resultOf(a, 1) !== undefined, "the first answer on the next ctl");
	assert.deepEqual(resultOf(a, 1), { t: "result", call: 1, ok: true, data: { done: true } });
	// A 100 KB answer made during a drop: the next channel takes 256 KiB, so it goes whole.
	a.send({ t: "call", call: 2, tool: "logs", args: {} });
	await until(() => done.has("logs"), "the second call");
	w.ro.noPath = true;
	a.ch.get("ctl")!.close();
	await until(() => w.ui().state === "lost", "lost again");
	done.get("logs")!({ lines: ["x".repeat(100_000)] });
	await flush();
	await back();
	await until(() => resultOf(a, 2) !== undefined, "the second answer");
	assert.equal(resultOf(a, 2)!.ok, true, JSON.stringify(resultOf(a, 2)!.error));
	assert.equal(((resultOf(a, 2)!.data as { lines: string[] }).lines[0] ?? "").length, 100_000);
});

test("link: a file on file is counted and hashed, a mismatch is file_refused, and a good one reaches the install tool as a File of its name; a file with no install_app in flight ends the session as broken", async (t) => {
	const w = world(t);
	const files: File[] = [];
	w.s.answer = async (tool, args) => {
		if (tool !== "install_app") return {};
		files.push(args.file as File);
		return { package: "org.example.notes", label: "Notes", version: "1" };
	};
	const { a } = await connected(w);
	const data = Uint8Array.from({ length: 150_000 }, (_, i) => (i * 13) & 255);
	const sha256 = createHash("sha256").update(data).digest("hex");
	const f = a.ch.get("file")!;
	const head = (call: number) => ({ t: "file", call, name: "notes.apk", size: data.length, sha256 });
	const send = (bytes: Uint8Array<ArrayBuffer>) => {
		for (let i = 0; i < bytes.length; i += PART_MAX) f.send(bytes.subarray(i, i + PART_MAX));
	};
	a.send({ t: "call", call: 5, tool: "install_app", args: { name: "notes.apk", size: data.length, sha256 } });
	f.send(json(head(5)));
	send(data);
	await until(() => resultOf(a, 5) !== undefined, "the install's answer");
	assert.deepEqual(resultOf(a, 5), { t: "result", call: 5, ok: true, data: { package: "org.example.notes", label: "Notes", version: "1" } });
	assert.equal(files.length, 1);
	assert.ok(files[0] instanceof File);
	assert.deepEqual([files[0]!.name, files[0]!.size], ["notes.apk", data.length]);
	assert.deepEqual(Buffer.from(await files[0]!.arrayBuffer()), Buffer.from(data));
	assert.deepEqual(Object.keys(w.s.h.calls[0]!.args).sort(), ["file", "name", "sha256", "size"]);

	// The same head, other bytes: refused, and the install tool never sees it.
	const other = data.slice();
	other[70_000] = other[70_000]! ^ 1;
	a.send({ t: "call", call: 6, tool: "install_app", args: { name: "notes.apk", size: data.length, sha256 } });
	f.send(json(head(6)));
	send(other);
	await until(() => resultOf(a, 6) !== undefined, "the refusal");
	assert.equal((resultOf(a, 6)!.error as { code: string }).code, "file_refused");
	assert.equal(files.length, 1);

	// Bytes with no install_app in flight: broken.
	f.send(new Uint8Array([1, 2, 3]));
	await until(() => a.fromPage("bye").length === 1, "the bye");
	assert.deepEqual(a.fromPage("bye"), [{ t: "bye", why: "broken" }]);
	assert.equal(w.room.sent("free").length, 1);
	assert.deepEqual([w.ui().on, w.ui().state, w.s.h.letGos], [true, "ended", ["link_ended"]]);
});

test("link: a large file's parts move into a Blob every 8 MiB, so the page never holds more of it, and the File is the same bytes", async (t) => {
	// Every Blob and File made meanwhile notes the bytes it was given from the page's own memory (not from a Blob).
	const held: number[] = [];
	const heap = (parts: unknown) => (parts as BlobPart[]).reduce((n: number, p) => n + (p instanceof Blob ? 0 : typeof p === "string" ? p.length : (p as ArrayBufferView).byteLength), 0);
	const RealBlob = globalThis.Blob, RealFile = globalThis.File;
	globalThis.Blob = class extends RealBlob {
		constructor(parts?: BlobPart[], o?: BlobPropertyBag) {
			held.push(heap(parts ?? []));
			super(parts, o);
		}
	};
	globalThis.File = class extends RealFile {
		constructor(parts: BlobPart[], name: string, o?: FilePropertyBag) {
			held.push(heap(parts));
			super(parts, name, o);
		}
	};
	t.after(() => {
		globalThis.Blob = RealBlob;
		globalThis.File = RealFile;
	});
	const w = world(t);
	const files: File[] = [];
	w.s.answer = async (_tool, args) => (files.push(args.file as File), { package: "org.example.big", label: "Big", version: "1" });
	const { a } = await connected(w);
	const data = Uint8Array.from({ length: 20 * 1024 * 1024 + 12_345 }, (_, i) => (i * 31 + (i >> 16)) & 255);
	const sha256 = createHash("sha256").update(data).digest("hex");
	const f = a.ch.get("file")!;
	a.send({ t: "call", call: 21, tool: "install_app", args: { name: "big.apk", size: data.length, sha256 } });
	f.send(json({ t: "file", call: 21, name: "big.apk", size: data.length, sha256 }));
	for (let i = 0; i < data.length; i += PART_MAX) f.send(data.subarray(i, i + PART_MAX));
	await until(() => resultOf(a, 21) !== undefined, "the install's answer");
	assert.equal(resultOf(a, 21)!.ok, true);
	assert.ok(held.length >= 3, `${held.length} Blobs and Files made`);
	assert.ok(Math.max(...held) <= 8 * 1024 * 1024, `the page held ${Math.max(...held)} bytes at most`);
	assert.deepEqual([files[0]!.name, files[0]!.size], ["big.apk", data.length]);
	assert.ok(Buffer.from(await files[0]!.arrayBuffer()).equals(Buffer.from(data)), "byte for byte");
});

test("link: a file head that comes before its call waits for it up to 5 s, and one after it works", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const w = world(t);
	const files: File[] = [];
	w.s.answer = async (_tool, args) => (files.push(args.file as File), { package: "org.example.notes", label: "Notes", version: "1" });
	const { a } = await connected(w);
	const data = Uint8Array.from({ length: 70_000 }, (_, i) => i & 255);
	const sha256 = createHash("sha256").update(data).digest("hex");
	const f = a.ch.get("file")!;
	const head = (call: number) => json({ t: "file", call, name: "maps.apk", size: data.length, sha256 });
	const call = (n: number) => a.send({ t: "call", call: n, tool: "install_app", args: { name: "maps.apk", size: data.length, sha256 } });
	// The file first, its call a second later.
	f.send(head(7));
	f.send(data.subarray(0, PART_MAX));
	f.send(data.subarray(PART_MAX));
	await advance(t, 1_000);
	assert.equal(files.length, 0, "no install before its call");
	call(7);
	await until(() => resultOf(a, 7) !== undefined, "the install");
	assert.equal(resultOf(a, 7)!.ok, true);
	// The call first, then the file.
	call(8);
	await advance(t, 1_000);
	f.send(head(8));
	f.send(data);
	await until(() => resultOf(a, 8) !== undefined, "the second install");
	assert.equal(files.length, 2);
	// A head whose call never comes: broken after 5 s.
	f.send(head(9));
	await advance(t, 4_750);
	assert.equal(a.fromPage("bye").length, 0);
	await advance(t, 500);
	assert.deepEqual(a.fromPage("bye"), [{ t: "bye", why: "broken" }]);
});

test("link: an install_app still waiting for its file answers at its cancel and at 30 s of a drop, and a late file is read and thrown away", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const w = world(t);
	const { a } = await connected(w);
	const data = Uint8Array.from({ length: 1_000 }, (_, i) => i & 255);
	const sha256 = createHash("sha256").update(data).digest("hex");
	const args = { name: "late.apk", size: data.length, sha256 };
	a.send({ t: "call", call: 11, tool: "install_app", args });
	a.send({ t: "cancel", call: 11 });
	await until(() => resultOf(a, 11) !== undefined, "the cancel's answer");
	assert.deepEqual(resultOf(a, 11)!.error, { code: "timeout", text: "the call was cancelled" });
	// Its file, already on the way: read and thrown away, the session goes on.
	const f = a.ch.get("file")!;
	f.send(json({ t: "file", call: 11, ...args }));
	f.send(data);
	await advance(t, 6_000);
	assert.deepEqual([a.fromPage("bye").length, w.s.h.calls.length, w.ui().state], [0, 0, "connected"]);
	// A drop: at 30 s it answers link_lost, sent when the channels are back.
	a.send({ t: "call", call: 12, tool: "install_app", args });
	await flush();
	w.ro.noPath = true;
	a.ch.get("ctl")!.close();
	await until(() => w.ui().state === "lost", "lost");
	await advance(t, 30_250);
	w.ro.noPath = false;
	await until(() => !!w.pagePeers().at(-1)!.remoteDescription, "the answer in");
	w.pagePeers().at(-1)!.close();
	await until(() => resultOf(a, 12) !== undefined, "the call's answer");
	assert.equal((resultOf(a, 12)!.error as { code: string }).code, "link_lost");
	assert.equal(w.s.h.calls.length, 0, "the install tool never ran");
});

test("link: the program's ticks end the session's waits in a hidden tab", async (t) => {
	// The page's timers never fire (a hidden tab's, very late); only the program's ticks move the waits.
	let now = 0;
	const late: AgentClock = {
		now: () => now,
		sleep: (_ms, s) => new Promise<void>((_resolve, reject) => s?.addEventListener("abort", () => reject(s.reason), { once: true })),
	};
	const paced = pacedClock(late);
	const w = world(t, { clock: paced });
	w.s.answer = async (_tool, _args, signal) => {
		await paced.sleep(300, signal);
		return { settled_ms: 300 };
	};
	const { a } = await connected(w);
	a.send({ t: "call", call: 4, tool: "wait_for", args: { idle: true } });
	await until(() => w.s.h.calls.length === 1, "the call");
	const tick = async () => {
		now += 50;
		a.send({ t: "tick" });
		await flush();
	};
	for (let i = 0; i < 5; i++) await tick();
	assert.equal(resultOf(a, 4), undefined, "250 ms: still waiting");
	await tick();
	await until(() => resultOf(a, 4) !== undefined, "the wait's end on a tick");
	assert.deepEqual(resultOf(a, 4)!.data, { settled_ms: 300 });
	assert.equal(now, 300);
});

test("link: the store's LinkUi shows only the link's start, and copy() writes the whole link", async (t) => {
	const w = world(t);
	await w.link.on();
	const link = await w.copied();
	assert.match(link, /^https:\/\/wasmdroid\.dev\/ai#ai=[A-Za-z0-9_-]{22}$/);
	assert.equal(link, linkOf(PAGE.origin, link.slice(START.length)));
	assert.equal(w.ui().shown, link.slice(0, START.length + 4));
	const secret = link.slice(START.length);
	await connected(w);
	assert.ok(w.uis.every((u) => u.shown === null || u.shown === link.slice(0, START.length + 4)));
	assert.ok(!JSON.stringify(w.uis).includes(secret.slice(4)), "never more than its first four");
	assert.equal(await w.copied(), link, "the same link while it is on");
	assert.equal(WHO, w.ui().who);
});

test("link: each of the link's events writes its Steps row once", async (t) => {
	const w = world(t);
	await w.link.on();
	const link = await w.copied();
	assert.deepEqual(w.rows, [], "the mode on writes none");
	// An AI asks, and the person refuses it.
	const a = await FakeAgent.join(w.env, w.room, link);
	await until(() => w.ui().state === "asking", "the card");
	w.link.refuse();
	await until(() => a.heard("end").length === 1, "refused");
	assert.deepEqual(w.rows, ["asked", "refused"]);
	// Another asks and is accepted; its connection drops (three channels close) and comes back.
	const b = await FakeAgent.join(w.env, w.room, link);
	await until(() => w.ui().state === "asking", "the next card");
	w.link.accept();
	await until(() => w.ui().state === "connected" && b.fromPage("phone").length > 0, "connected");
	assert.deepEqual(w.rows, ["asked", "refused", "asked", "accepted"]);
	for (const l of ["ctl", "net", "file"]) b.ch.get(l)!.close();
	await until(() => w.ui().state === "connected" && b.fromPage("phone").length === 2, "back");
	assert.deepEqual(w.rows.slice(4), ["dropped", "back"]);
	// It leaves: its bye comes on ctl and in the room, one row.
	b.send({ t: "bye", why: "left" });
	b.say({ t: "bye", why: "left" });
	await until(() => w.ui().state === "ended" && !w.room.seat("agent"), "it left");
	await flush();
	assert.deepEqual(w.rows.slice(6), ["left"]);
	// An older program says so after the card.
	const c = await FakeAgent.join(w.env, w.room, link);
	await until(() => w.ui().state === "asking", "a card for the old program");
	c.say({ t: "bye", why: "old" });
	await until(() => w.ui().state === "old", "old");
	await flush();
	assert.deepEqual(w.rows.slice(7), ["asked", "old"]);
	// The person's own off writes nothing.
	w.link.off("off");
	await flush();
	assert.equal(w.rows.length, 9);

	// No path: after Accept no channel in 30 s.
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const v = world(t, { rtc: { noPath: true } });
	await v.link.on();
	await FakeAgent.join(v.env, v.room, await v.copied());
	await until(() => v.ui().state === "asking", "the card");
	v.link.accept();
	await advance(t, 30_250);
	assert.equal(v.ui().state, "no_path");
	assert.deepEqual(v.rows, ["asked", "accepted", "noPath"]);
});

/** The certificate the relay vouched for: the opened tab's program run's (made up). */
const VOUCHED = `${"5A:".repeat(31)}A5`;
/** An opened tab's link on, and the vouched program connected with no Accept. */
async function openedConnected(w: World) {
	if (!w.ui().on) await w.link.on();
	const link = linkOf(PAGE.origin, w.secret);
	const a = await FakeAgent.join(w.env, w.room, link, { fp: VOUCHED });
	await until(() => w.ui().state === "connected" && a.fromPage("phone").length > 0, "connected", () => seenOf(w, a));
	return { a, link };
}
/** The page's ctl messages of these types, in their order. */
const ctlTypes = (a: FakeAgent, ...ts: string[]) => a.ctl.flatMap((m) => (typeof m === "object" && m !== null && !(m instanceof ArrayBuffer) && ts.includes(String((m as Msg).t)) ? [String((m as Msg).t)] : []));

test("link: an opened tab accepts the relay's fingerprint with no card; another fingerprint is refused, and the program's own then connects", async (t) => {
	const w = world(t, { opened: { fp: VOUCHED }, facts: { ...FACTS, lite: true }, human: false });
	// Its room only after the human check, and nothing of its link to show or copy: the AI made it.
	await assert.rejects(w.link.on());
	assert.equal(w.room.urls.length, 0);
	w.human = true;
	await w.link.on();
	assert.deepEqual([w.ui().on, w.ui().state, w.ui().shown], [true, "waiting", null]);
	await assert.rejects(w.link.copy());
	const link = linkOf(PAGE.origin, w.secret);
	// A program with the link (it passed through the OS's open command) but another certificate: refused busy, no card,
	// no offer, no peer.
	const other = await FakeAgent.join(w.env, w.room, link);
	await until(() => other.heard("end").length === 1, "the other program let go");
	assert.deepEqual(other.heard("refuse"), [{ t: "refuse", why: "busy" }]);
	assert.deepEqual([other.offers, w.pagePeers().length, w.s.h.accepts], [0, 0, 0]);
	assert.ok(!w.uis.some((u) => u.state === "asking"), "no card");
	// The vouched program run: approved by itself, its phone with no Accept; calls before the machine runs say starting.
	w.tab.starting = true;
	const a = await FakeAgent.join(w.env, w.room, link, { fp: VOUCHED });
	await until(() => w.ui().state === "connected" && a.fromPage("phone").length > 0, "connected", () => seenOf(w, a));
	assert.deepEqual(a.fromPage("phone"), [{ t: "phone", v: 1, name: FACTS.name, android: "17", lite: true, screen: FACTS.screen, opened: true }]);
	assert.deepEqual(a.fromPage("state"), [{ t: "state", state: "starting" }]);
	assert.deepEqual([w.room.sent("approve").length, w.s.h.accepts], [1, 1]);
	assert.ok(!w.uis.some((u) => u.state === "asking"), "no card");
	assert.ok(w.uis.every((u) => u.shown === null && u.words === null), "no link, no words");
	// The machine runs: the program hears it.
	w.tab.starting = false;
	w.link.ran();
	await until(() => a.fromPage("state").length === 2, "the state once the machine runs");
	assert.deepEqual(a.fromPage("state")[1], { t: "state", state: "ready" });
	a.send({ t: "call", call: 1, tool: "snapshot", args: {} });
	await until(() => resultOf(a, 1) !== undefined, "a call");
	assert.deepEqual(resultOf(a, 1), { t: "result", call: 1, ok: true, data: { done: true } });
	// accept() and refuse() have nothing to do, and Stop keeps the link (Let the AI go on gives the phone back).
	w.link.accept();
	w.link.refuse();
	w.link.off("stop");
	await flush();
	assert.deepEqual([w.ui().on, w.ui().state, w.room.sent("refuse").length, w.room.sent("bye").length], [true, "connected", 1, 0]);
});

test("link: close saves under the name and answers closed, and left-open comes when the tab is still there after 1 s", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	for (const [save, saved] of [[true, true], [true, false], [false, false]] as const) {
		const what = `save ${save}, saved ${saved}`;
		const w = world(t, { opened: { fp: VOUCHED, saved } });
		const { a } = await openedConnected(w);
		a.send({ t: "close", save });
		await until(() => a.fromPage("closed").length === 1, `${what}: closed`);
		assert.deepEqual(a.fromPage("closed"), [{ t: "closed", saved }], what);
		assert.deepEqual(w.tab.log, [...(save ? ["save"] : []), "end", "close"], `${what}: saved first, then the machine ends and the tab closes`);
		await advance(t, 750);
		assert.deepEqual(ctlTypes(a, "closed", "left-open", "bye"), ["closed"], `${what}: nothing more within 1 s`);
		await advance(t, 500);
		await until(() => a.fromPage("bye").length === 1, `${what}: the bye`);
		assert.deepEqual(ctlTypes(a, "closed", "left-open", "bye"), ["closed", "left-open", "bye"], what);
		assert.deepEqual(a.fromPage("bye"), [{ t: "bye", why: "ended" }], what);
		assert.deepEqual(w.tab.said, [OPEN_TEXT.closed], what);
		assert.deepEqual([w.ui().on, w.room.sent("bye")], [false, [{ t: "bye", why: "ended" }]], what);
		a.send({ t: "close", save: true });
		await flush();
		assert.equal(w.tab.log.filter((x) => x === "end").length, 1, `${what}: once`);
	}
});

test("link: an opened tab with no channel for 60 s saves its phone under its name and ends it", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const gone: Array<[string, (w: World) => Promise<void>]> = [
		["a drop", async (w) => {
			const { a } = await openedConnected(w);
			w.ro.noPath = true;
			a.ch.get("ctl")!.close();
			await until(() => w.ui().state === "lost", "lost");
		}],
		["the program's bye", async (w) => {
			const { a } = await openedConnected(w);
			a.send({ t: "bye", why: "left" });
			a.say({ t: "bye", why: "left" });
			await until(() => w.ui().state === "ended" && !w.room.seat("agent"), "the program left");
		}],
		["no program at all", async (w) => w.link.on()],
	];
	for (const [what, go] of gone) {
		const w = world(t, { opened: { fp: VOUCHED, offAtEnd: true } });
		await go(w);
		await advance(t, 59_000);
		assert.deepEqual(w.tab.log, [], `${what}: not before 60 s`);
		await advance(t, 1_500);
		await until(() => w.tab.said.length === 1, `${what}: the end`);
		assert.deepEqual(w.tab.log, ["save", "end", "close", `say ${OPEN_TEXT.left(FACTS.name)}`], what);
		assert.equal(w.ui().on, false, what);
	}
	// The program back within 60 s: nothing ends.
	const v = world(t, { opened: { fp: VOUCHED } });
	const { a } = await openedConnected(v);
	const seen = v.uis.length;
	a.ch.get("ctl")!.close();
	await until(() => v.uis.slice(seen).some((u) => u.state === "lost"), "lost");
	await until(() => v.ui().state === "connected", "back");
	await advance(t, 120_000);
	assert.deepEqual([v.tab.log, v.ui().state], [[], "connected"]);
	// A save that fails says so without a name.
	const u = world(t, { opened: { fp: VOUCHED, saved: false } });
	await u.link.on();
	await advance(t, 60_500);
	await until(() => u.tab.said.length === 1, "the end");
	assert.deepEqual(u.tab.said, [OPEN_TEXT.leftUnsaved]);
});

test("link: close ends the machine but keeps the link until window.close() or left-open", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	// The machine's end (android.ts: off "ended") while it closes: the link stays, and window.close()'s pagehide ends it.
	const w = world(t, { opened: { fp: VOUCHED, offAtEnd: true } });
	const { a } = await openedConnected(w);
	a.send({ t: "close", save: true });
	await until(() => w.tab.log.includes("close"), "closing");
	await flush();
	assert.deepEqual([w.ui().on, w.ui().state, a.ch.get("ctl")!.readyState, w.room.sent("bye").length, a.fromPage("bye").length], [true, "connected", "open", 0, 0]);
	w.link.pagehide();
	await until(() => a.fromPage("bye").length === 1, "the tab's bye");
	assert.deepEqual([a.fromPage("bye"), w.room.sent("bye")], [[{ t: "bye", why: "tab" }], [{ t: "bye", why: "tab" }]]);
	assert.deepEqual(ctlTypes(a, "left-open"), [], "closed in time: no left-open");
	await advance(t, 2_000);
	assert.deepEqual(w.tab.said, []);
	// Still there 1 s later: left-open, then the bye; the machine's end itself never said bye.
	const v = world(t, { opened: { fp: VOUCHED, offAtEnd: true } });
	const { a: b } = await openedConnected(v);
	b.send({ t: "close", save: false });
	await until(() => v.tab.log.includes("close"), "closing");
	await advance(t, 900);
	assert.deepEqual([v.ui().on, ctlTypes(b, "closed", "left-open", "bye")], [true, ["closed"]]);
	await advance(t, 250);
	await until(() => b.fromPage("bye").length === 1, "left open");
	assert.deepEqual(ctlTypes(b, "closed", "left-open", "bye"), ["closed", "left-open", "bye"]);
	assert.deepEqual(b.fromPage("bye"), [{ t: "bye", why: "ended" }]);
	// Without a close the machine's end ends the link at once, with no_phone for the calls in flight.
	const x = world(t, { opened: { fp: VOUCHED } });
	const { a: c } = await openedConnected(x);
	x.link.off("ended");
	await until(() => c.fromPage("bye").length === 1, "the machine's end");
	assert.deepEqual([c.fromPage("bye"), x.ui().on], [[{ t: "bye", why: "ended" }], false]);
});

test("link: an opened tab whose first room open fails keeps its link on and comes up on the next try", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const pages = (w: World) => w.room.urls.filter((u) => u.includes("side=page")).length;
	const w = world(t, { opened: { fp: VOUCHED } });
	w.room.down = true;
	await w.link.on();
	assert.deepEqual([w.ui().on, w.ui().state, pages(w)], [true, "waiting", 1], "on, with no one to turn it on again");
	w.room.down = false;
	await advance(t, 30_500);
	await until(() => w.room.phase === "open", "the room on the next try");
	assert.equal(pages(w), 2);
	await openedConnected(w);
	await advance(t, 60_000);
	assert.deepEqual([w.tab.log, w.ui().state], [[], "connected"], "its program came in time");
	// No program within 60 s of the failed open: the phone saved under its name, ended, the tab closed.
	const v = world(t, { opened: { fp: VOUCHED } });
	v.room.down = true;
	await v.link.on();
	await advance(t, 60_500);
	await until(() => v.tab.said.length === 1, "the end");
	assert.deepEqual(v.tab.log, ["save", "end", "close", `say ${OPEN_TEXT.left(FACTS.name)}`]);
});

test("link: an opened tab whose link ends by itself (unverified) saves its phone, ends it and closes; the page's own ends do not", async (t) => {
	const w = world(t, { opened: { fp: VOUCHED } });
	const { a } = await openedConnected(w);
	// An answer no offer of this link MACs: unverified.
	a.say({ t: "sdp", kind: "answer", sdp: "v=0\r\n", mac: "m".repeat(43) });
	await until(() => w.tab.said.length === 1, "the end", () => seenOf(w, a));
	assert.deepEqual(w.tab.log, ["save", "end", "close", `say ${OPEN_TEXT.left(FACTS.name)}`]);
	assert.deepEqual([w.ui().on, w.room.sent("bye")], [false, [{ t: "bye", why: "unverified" }]]);
	// A save that fails says so without a name.
	const u = world(t, { opened: { fp: VOUCHED, saved: false } });
	const { a: b } = await openedConnected(u);
	b.say({ t: "sdp", kind: "answer", sdp: "v=0\r\n", mac: "m".repeat(43) });
	await until(() => u.tab.said.length === 1, "the end");
	assert.deepEqual(u.tab.said, [OPEN_TEXT.leftUnsaved]);
	// The tab's own pagehide and the machine's end leave the phone to the page.
	for (const end of [(v: World) => v.link.pagehide(), (v: World) => v.link.off("ended")]) {
		const v = world(t, { opened: { fp: VOUCHED } });
		await openedConnected(v);
		end(v);
		await flush();
		assert.deepEqual([v.ui().on, v.tab.log], [false, []]);
	}
});

test("link: an opened link whose continue fails answers the call in flight no_phone, sends bye ended, and does not rearm the landing", async (t) => {
	const w = world(t, { opened: { fp: VOUCHED } });
	w.tab.starting = true;
	w.s.answer = (_tool, _args, signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
	const { a } = await openedConnected(w);
	a.send({ t: "call", call: 1, tool: "snapshot", args: {} });
	await until(() => w.s.h.calls.length === 1, "the call in flight");
	await flush();
	// The failed continue takes the machine's end path (android.ts endLink: off "ended").
	w.link.off("ended");
	await until(() => a.fromPage("bye").length === 1, "the bye");
	assert.deepEqual(ctlTypes(a, "result", "bye"), ["result", "bye"]);
	assert.deepEqual(resultOf(a, 1)!.error, { code: "no_phone", text: "this phone's machine has ended: call list_phones" });
	assert.deepEqual([a.fromPage("bye"), w.room.sent("bye")], [[{ t: "bye", why: "ended" }], [{ t: "bye", why: "ended" }]]);
	await flush();
	assert.deepEqual([w.ui().on, w.tab.log], [false, []], "the page closes the tab, the link saves nothing");
	// android.ts: both of continueTo's failures on an agent tab end its link, close the tab and say so 1 s later if it
	// is still there; nothing goes back to the landing's press.
	assert.equal(OPEN_TEXT.notContinued, "The AI's phone could not continue here. Its save stays in this browser.");
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const body = (from: string) => page.slice(page.indexOf(from), page.indexOf("\n}\n", page.indexOf(from)));
	assert.match(body("function agentNotContinued("), /\tendLink\(\);\n\twindow\.close\(\);\n\tsetTimeout\(\(\) => stopsLanding\(\{ kind: "failed", text: OPEN_TEXT\.notContinued \}\), 1_000\);\n\treturn new Promise<boolean>\(\(\) => \{\}\);/);
	const cont = body("async function continueTo(");
	assert.equal(cont.split("if (agentRun) return agentNotContinued();").length - 1, 2, "the early failure and the restore's");
	assert.ok(cont.lastIndexOf("if (agentRun) return agentNotContinued();") < cont.lastIndexOf("return false;"));
	assert.match(page, /continues: async \(\) => \(offered \? continueTo\(s, offered, releaseTab\) : false\),\n\t\t\trearm: armStart,/);
	// startPhone rearms only once continues() answers: a continue that never settles leaves the landing unarmed.
	let rearms = 0, fresh = 0;
	void startPhone({ receipt: () => null, settle: async () => ({ visit: 0, choice: "continue" as const }), continues: () => new Promise<boolean>(() => {}), rearm: () => void rearms++, fresh: async () => void fresh++ }, "continue");
	await flush();
	assert.deepEqual([rearms, fresh], [0, 0]);
});

test("link: an opened tab's internet stays on the relay at connect, at a drop and at 60 s", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const w = world(t, { opened: { fp: VOUCHED }, net: "real" });
	const { a } = await openedConnected(w);
	await flush();
	assert.deepEqual([w.net.via, w.m.uses.length, a.fromPage("net-open").length], ["own", 0, 0], "connect");
	w.ro.noPath = true;
	a.ch.get("ctl")!.close();
	await until(() => w.ui().state === "lost", "lost");
	assert.deepEqual([w.net.via, w.m.uses.length], ["own", 0], "a drop");
	await advance(t, 60_500);
	await until(() => w.tab.said.length === 1, "the end");
	await flush();
	assert.deepEqual([w.net.via, w.m.uses.length], ["own", 0], "60 s");
	// The same with the fake net: the link never asks to move it.
	const v = world(t, { opened: { fp: VOUCHED } });
	await openedConnected(v);
	v.link.off("ended");
	await flush();
	assert.deepEqual([v.fake.h.to.length, v.fake.h.backs], [0, 0]);
});
