// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for adb in the page (src/android-adb.ts) without a browser, a relay or a kernel: a fake relay behind fake
// WebSockets (a new one, an older one that serves Wisp only, or none), and a fake machine that records its commands and
// gives vsock connections whose bytes the test reads and writes. Also adb's AUTH packet cut on its way to the phone, the
// guest commands under this computer's sh, the start's vsock address, the pane's words, and from the sources as text how
// android.ts and the Debug panel wire it. Also the AI panel's look for the relay's /agent/ (the agent's protocol).
//
//   node --test web/test/android-adb.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KernelHandle } from "../../js/core/instance.ts";
import { ADB_PROTOCOL, ADB_WINDOW, decodeAdbFrame, encodeAdbFrame, type AdbFrame } from "../src/adb-wire.ts";
import {
	ADBD_START_SH, ADBD_STOP_SH, ADB_GONE_SH, ADB_KEYS_STRIP_SH, ADB_LISTEN_SH, ADB_OFF_SH, ADB_VSOCK_PORT, adbBridge, adbBusy, adbNameCut, adbPortShown, adbRelayUrl,
	adbStatus, agentRelayUrl, checkAgentRelay, probeRelay, relayPort,
} from "../src/android-adb.ts";
import { AGENT_PROTOCOL } from "../src/agent-open.ts";
import { deviceControl } from "../src/android-device.ts";
import { PHONE_DEBUG_NONE, androidUi, phoneDebugOf, type AdbUi, type DebugUi } from "../src/android-ui.ts";
import type { RelayUse } from "../src/wasmdroid-relay.ts";
import {
	ADB_CONNECTED, ADB_INSTALL_COMMAND, ADB_RELAY_NONE, ADB_RELAY_OLD, ADB_RELAY_RUNNING, ADB_WAITING, adbConnectCommand, adbStopNote,
} from "../src/wasmdroid-text.ts";

const DEBUG_START: DebugUi = { phone: 0, phones: { 0: PHONE_DEBUG_NONE } };
test.beforeEach(() => androidUi.set({ debug: DEBUG_START }));

/** Lets the fakes' queued events run: a few turns of the event loop. */
const turns = async (n = 20) => {
	for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};
/** Waits (a bounded number of turns) until `f` holds. */
async function until(f: () => boolean, what: string) {
	for (let i = 0; i < 400; i++) {
		if (f()) return;
		await new Promise((r) => setImmediate(r));
	}
	assert.fail(`never: ${what}`);
}

// --- The fake relay and its WebSockets ---------------------------------------------------------------------------

type RelayMode = "adb" | "old" | "none" | "silent";

/** A WebSocket as the bridge and the probe use it; the relay's side answers through accept, fail, answer and drop. */
class FakeWs {
	readyState = 0;
	binaryType = "blob";
	bufferedAmount = 0;
	protocol = "";
	onopen: ((e: Event) => void) | null = null;
	onmessage: ((e: MessageEvent) => void) | null = null;
	onclose: ((e: CloseEvent) => void) | null = null;
	onerror: ((e: Event) => void) | null = null;
	/** The frames the page sent on it. */
	readonly sent: AdbFrame[] = [];
	closed = false;
	readonly relay: FakeRelay;
	readonly url: string;
	readonly asked: string;
	constructor(relay: FakeRelay, url: string, asked: string) {
		this.relay = relay;
		this.url = url;
		this.asked = asked;
	}
	send(b: Uint8Array) {
		assert.equal(this.readyState, 1, "sent only while open");
		assert.ok(b.length <= 6 + ADB_WINDOW, "a frame of at most ADB_WINDOW data bytes");
		const f = decodeAdbFrame(new Uint8Array(b));
		this.sent.push(f.op === "data" ? { ...f, bytes: new Uint8Array(f.bytes) } : f);
		this.relay.got(this, f);
	}
	close() {
		if (this.closed) return;
		this.closed = true;
		this.readyState = 3;
	}
	accept(protocol: string) {
		this.readyState = 1;
		this.protocol = protocol;
		this.onopen?.(new Event("open"));
	}
	fail() {
		this.readyState = 3;
		this.onerror?.(new Event("error"));
		this.onclose?.({ code: 1006 } as CloseEvent);
	}
	/** The relay ends the WebSocket (Ctrl+C). */
	drop() {
		this.closed = true;
		this.readyState = 3;
		this.onclose?.({ code: 1006 } as CloseEvent);
	}
	/** A frame from the relay. */
	answer(f: AdbFrame) {
		if (this.readyState !== 1) return;
		const b = encodeAdbFrame(f);
		this.onmessage?.({ data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) } as MessageEvent);
	}
}

/** The person's relay: a new one (adb on /adb/, the agent's check-in on /agent/), an older one (Wisp only), none, or one that never answers; phone n listens on base + 2n. */
class FakeRelay {
	mode: RelayMode = "adb";
	base = 15555;
	/** Phones another page holds: an offer of one answers busy. */
	readonly busy = new Set<number>();
	readonly opens: FakeWs[] = [];
	open = (url: string, protocol: string): WebSocket => {
		const w = new FakeWs(this, url, protocol);
		this.opens.push(w);
		queueMicrotask(() => {
			if (w.closed || this.mode === "silent") return;
			if (this.mode === "none") return w.fail();
			// An older relay serves Wisp on any path and picks no subprotocol: the browser fails a socket that asked for one.
			if (this.mode === "old") return w.asked ? w.fail() : w.accept("");
			const serves = new URL(w.url).pathname === "/agent/" ? AGENT_PROTOCOL : ADB_PROTOCOL;
			return w.asked === serves ? w.accept(serves) : w.fail();
		});
		return w as unknown as WebSocket;
	};
	got(w: FakeWs, f: AdbFrame) {
		if (f.op !== "offer") return;
		queueMicrotask(() => w.answer(this.busy.has(f.phone) ? { op: "busy", phone: f.phone } : { op: "listening", phone: f.phone, port: this.base + 2 * f.phone }));
	}
	/** Every frame the page sent, in order, on every socket. */
	frames = () => this.opens.flatMap((w) => w.sent);
	/** The sockets that offered a phone (the bridge's links), not the probe's. */
	links = () => this.opens.filter((w) => w.sent.some((f) => f.op === "offer"));
	last = () => this.opens.at(-1)!;
}

// --- The fake machine and its vsock connections -------------------------------------------------------------------

/** One vsock connection to adbd: `written` is what the page wrote, `push` is adbd sending, `end` adbd closing. */
function fakeVsock() {
	let ctl!: ReadableStreamDefaultController<Uint8Array>;
	const written: Uint8Array[] = [];
	const s = { closed: false };
	const conn = {
		localPort: 1024, remotePort: ADB_VSOCK_PORT,
		readable: new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) }),
		writable: new WritableStream<Uint8Array | string>({ write: (b) => void written.push(typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b)) }),
		close() {
			s.closed = true;
			try {
				ctl.close();
			} catch { /* already ended */ }
		},
		reset() {
			s.closed = true;
		},
		closed: new Promise<"closed" | "reset">(() => {}),
	};
	return { conn, written, s, push: (b: Uint8Array) => ctl.enqueue(b), end: () => ctl.close() };
}

/** A machine whose exec records each sh -c script and answers `exitCode`; its vsock refuses while `refuse`. */
function fakeVm() {
	const h = {
		scripts: [] as string[],
		ports: [] as number[],
		conns: [] as ReturnType<typeof fakeVsock>[],
		exitCode: 0,
		refuse: false,
		vm: null as unknown as KernelHandle,
	};
	h.vm = {
		exec: async (_file: string, args: readonly string[]) => {
			h.scripts.push(args[1]!);
			return { exitCode: h.exitCode, signal: null, stdout: "", stderr: h.exitCode ? "boom" : "" };
		},
		vsock: {
			guestCid: 3,
			listen: () => { throw new Error("no listen"); },
			connect: async (port: number) => {
				h.ports.push(port);
				if (h.refuse) throw new Error(`vsock connect to port ${port}: refused by the guest`);
				const c = fakeVsock();
				h.conns.push(c);
				return c.conn;
			},
			stats: {},
		},
	} as unknown as KernelHandle;
	return h;
}

const OURS: RelayUse = { kind: "ours" };
const URL_6001 = "ws://127.0.0.1:6001/adb/";

/** A bridge for phone `n` on the fake relay and machine; `lines` are its status lines. */
function bridge(relay: FakeRelay, h: ReturnType<typeof fakeVm> | null, n = 0, use: RelayUse = OURS) {
	const lines: string[] = [];
	const api = adbBridge({ phone: () => n, vm: () => h?.vm ?? null, relayUse: () => use, ws: relay.open, status: (v) => void lines.push(v) });
	return { api, lines, ui: () => phoneDebugOf(androidUi.get(), n).adb };
}
const starts = (h: ReturnType<typeof fakeVm>) => h.scripts.filter((s) => s === ADBD_START_SH).length;
const offs = (h: ReturnType<typeof fakeVm>) => h.scripts.filter((s) => s === ADB_OFF_SH).length;
const bytes = (s: string) => new TextEncoder().encode(s);

// --- adb's packets: the computer's name cut from its public key ----------------------------------------------------

const A_CNXN = 0x4e584e43, A_AUTH = 0x48545541, A_OPEN = 0x4e45504f, A_WRTE = 0x45545257, A_STLS = 0x534c5453;
const sum = (d: Uint8Array) => d.reduce((n, x) => n + x, 0);
/** An adb packet: the 24-byte header (command, arg0, arg1, length, checksum or 0, magic), then the data. */
function packet(cmd: number, arg0: number, arg1: number, data: Uint8Array, checksum = true): Uint8Array {
	const b = new Uint8Array(24 + data.length), v = new DataView(b.buffer);
	[cmd, arg0, arg1, data.length, checksum ? sum(data) : 0, (cmd ^ 0xffffffff) >>> 0].forEach((x, i) => v.setUint32(4 * i, x, true));
	b.set(data, 24);
	return b;
}
const join_ = (parts: readonly Uint8Array[]) => {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) out.set(p, (at += p.length) - p.length);
	return out;
};
const cstr = (s: string) => bytes(`${s}\0`);
const KEY = `QAAAAOM5${"AbCd".repeat(173)}=`;
/** adb's public key packet, as a computer sends it: the key, " user@host", NUL. */
const keyPacket = (comment = " someone@laptop", checksum = true) => packet(A_AUTH, 3, 0, cstr(KEY + comment), checksum);
const HOST_CNXN = packet(A_CNXN, 0x01000001, 256 * 1024, cstr("host::features=shell_v2,cmd"));
/** Feeds `chunks` to a cut's computer side and joins what goes to the phone. */
const toPhone = (cut: ReturnType<typeof adbNameCut>, chunks: readonly Uint8Array[]) => join_(chunks.flatMap((c) => cut.toPhone(c)));


/** Allow adb on, and the link waiting for adb connect. */
async function waiting(b: ReturnType<typeof bridge>) {
	await b.api.allow(true);
	await until(() => b.ui().link === "waiting", "waiting");
}

// --- The tests ---------------------------------------------------------------------------------------------------

test("adb: the guest commands, with the stop leaving vsock as adbd's only address", () => {
	assert.equal(ADB_VSOCK_PORT, 5555);
	assert.equal(ADBD_START_SH, `setprop service.adb.listen_addrs vsock:5555; [ "$(getprop init.svc.adbd)" = running ] && setprop ctl.restart adbd; settings put global adb_enabled 1`);
	assert.equal(ADBD_STOP_SH, "settings put global adb_enabled 0; setprop ctl.stop adbd");
	assert.ok(!ADBD_STOP_SH.includes("listen_addrs"), "an empty listen_addrs would let Developer options start adbd on TCP inside the phone");
	assert.match(ADB_KEYS_STRIP_SH, /\/data\/misc\/adb\/adb_keys/);
	assert.match(ADB_KEYS_STRIP_SH, /rm -f \/data\/misc\/adb\/adb_temp_keys\.xml/);
	// Off and every snapshot: stop, wait for adbd to go, strip the names, then the check that all of it holds.
	const at = (s: string) => ADB_OFF_SH.indexOf(s);
	assert.ok(at(ADBD_STOP_SH) >= 0 && at(ADBD_STOP_SH) < at(ADB_KEYS_STRIP_SH) && at(ADB_KEYS_STRIP_SH) < at(ADB_GONE_SH), ADB_OFF_SH);
	assert.ok(ADB_OFF_SH.endsWith(ADB_GONE_SH), "its exit status is the check's");
});

const SHELLS = ["/bin/sh", "/bin/dash"].filter((s) => existsSync(s));
for (const sh of SHELLS) {
	test(`ADB_KEYS_STRIP_SH and ADB_GONE_SH under ${sh} (the key folder moved into a temp folder; no adbd): each line's name goes, the key stays`, () => {
		const dir = mkdtempSync(join(tmpdir(), "adb-keys-"));
		const bin = join(dir, "bin");
		try {
			mkdirSync(join(dir, "adb"));
			mkdirSync(bin);
			// pidof finds no adbd (exit 1, nothing printed), as on a phone after the stop.
			writeFileSync(join(bin, "pidof"), "#!/bin/sh\nexit 1\n");
			chmodSync(join(bin, "pidof"), 0o755);
			const keys = join(dir, "adb", "adb_keys"), temp = join(dir, "adb", "adb_temp_keys.xml");
			const run = (script: string) => spawnSync(sh, ["-c", script.replaceAll("/data/misc/adb", join(dir, "adb"))], { encoding: "utf8", env: { PATH: `${bin}:/usr/bin:/bin` } });
			const strip = () => run(`${ADB_KEYS_STRIP_SH}; ${ADB_GONE_SH}`);
			writeFileSync(keys, "QAAAAkeyone= someone@laptop\nQAAAAkeytwo= other@desk.local\n");
			writeFileSync(temp, "ABX binary with someone@laptop");
			let r = strip();
			assert.equal(r.status, 0, r.stderr);
			assert.equal(readFileSync(keys, "utf8"), "QAAAAkeyone=\nQAAAAkeytwo=\n");
			assert.ok(!existsSync(temp));
			// Again: nothing changes (a save after a save).
			r = strip();
			assert.equal(r.status, 0, r.stderr);
			assert.equal(readFileSync(keys, "utf8"), "QAAAAkeyone=\nQAAAAkeytwo=\n");
			// No key file at all, or an empty one: nothing to strip, and the check holds.
			rmSync(keys);
			assert.equal(strip().status, 0);
			assert.ok(!existsSync(keys), "not made");
			writeFileSync(keys, "");
			assert.equal(strip().status, 0);
			assert.equal(readFileSync(keys, "utf8"), "");
			// The check alone: a name left, or the temp file back, fails it, and its one line says which (no values).
			writeFileSync(keys, "QAAAAkeyone= someone@laptop\n");
			r = run(ADB_GONE_SH);
			assert.deepEqual([r.status, r.stderr], [1, "adb_keys names a computer\n"]);
			writeFileSync(keys, "QAAAAkeyone=\n");
			writeFileSync(temp, "x");
			r = run(ADB_GONE_SH);
			assert.deepEqual([r.status, r.stderr], [1, "adb_temp_keys.xml is there\n"]);
			rmSync(temp);
			r = run(ADB_GONE_SH);
			assert.deepEqual([r.status, r.stderr], [0, ""]);
			// adbd still there (pidof finds it), with a name left: both on one line.
			writeFileSync(join(bin, "pidof"), "#!/bin/sh\necho 4321\n");
			writeFileSync(keys, "QAAAAkeyone= someone@laptop\n");
			r = run(ADB_GONE_SH);
			assert.deepEqual([r.status, r.stderr], [1, "adbd runs, adb_keys names a computer\n"]);
			// The whole off script: the stop's own errors stay out of the line, the check's words are it.
			r = run(ADB_OFF_SH.replace("seq 1 50", "seq 1 2"));
			assert.deepEqual([r.status, r.stderr], [1, "adbd runs\n"], "settings and setprop are missing here; only the check speaks");
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
}

test("probeRelay: a relay that refuses the adb protocol reads \"old\" and gets no frame", async () => {
	const relay = new FakeRelay();
	relay.mode = "old";
	assert.equal(await probeRelay(URL_6001, ADB_PROTOCOL, relay.open), "old");
	// The adb protocol was asked first, then a plain socket found the Wisp relay; both closed, no frame sent on either.
	assert.deepEqual(relay.opens.map((w) => [w.url, w.asked, w.closed]), [[URL_6001, ADB_PROTOCOL, true], [URL_6001, "", true]]);
	assert.deepEqual(relay.frames(), []);
	// A browser that opens it without the protocol: old at once, closed, no frame.
	const lax = new FakeRelay();
	lax.open = ((url: string, protocol: string) => {
		const w = new FakeWs(lax, url, protocol);
		lax.opens.push(w);
		queueMicrotask(() => w.accept(""));
		return w as unknown as WebSocket;
	}) as FakeRelay["open"];
	assert.equal(await probeRelay(URL_6001, ADB_PROTOCOL, lax.open), "old");
	assert.deepEqual(lax.opens.map((w) => [w.asked, w.closed]), [[ADB_PROTOCOL, true]]);
	assert.deepEqual(lax.frames(), []);
});

test("probeRelay: nothing on the port reads \"none\"; the adb protocol reads \"running\"", async () => {
	const relay = new FakeRelay();
	relay.mode = "none";
	assert.equal(await probeRelay(URL_6001, ADB_PROTOCOL, relay.open), "none");
	assert.equal(relay.opens.length, 2);
	relay.mode = "adb";
	assert.equal(await probeRelay(URL_6001, ADB_PROTOCOL, relay.open), "running");
	assert.equal(relay.opens.length, 3, "one socket, with the adb protocol");
	assert.ok(relay.last().closed);
	assert.deepEqual(relay.frames(), []);
	// No answer within ms: none (the socket closed).
	const silent = new FakeRelay();
	silent.open = ((url: string, protocol: string) => {
		const w = new FakeWs(silent, url, protocol);
		silent.opens.push(w);
		return w as unknown as WebSocket;
	}) as FakeRelay["open"];
	assert.equal(await probeRelay(URL_6001, ADB_PROTOCOL, silent.open, 5), "none");
	assert.ok(silent.opens.every((w) => w.closed));
	// A socket the browser refuses to make (a bad address): none.
	assert.equal(await probeRelay(URL_6001, ADB_PROTOCOL, () => { throw new SyntaxError("bad"); }), "none");
});

test("probeRelay: with the agent protocol, running, old and none", async () => {
	const URL_AGENT = "ws://127.0.0.1:6001/agent/";
	const relay = new FakeRelay();
	assert.equal(await probeRelay(URL_AGENT, AGENT_PROTOCOL, relay.open), "running");
	assert.deepEqual(relay.opens.map((w) => [w.url, w.asked, w.closed]), [[URL_AGENT, AGENT_PROTOCOL, true]], "one socket, with the agent's protocol, closed");
	// The adb protocol on /agent/ is refused, and so is a plain socket there: the probe names the path's own protocol.
	assert.equal(await probeRelay(URL_AGENT, ADB_PROTOCOL, relay.open), "none");
	relay.mode = "old";
	assert.equal(await probeRelay(URL_AGENT, AGENT_PROTOCOL, relay.open), "old", "a relay before the agent's check-in serves Wisp there");
	relay.mode = "none";
	assert.equal(await probeRelay(URL_AGENT, AGENT_PROTOCOL, relay.open), "none");
	assert.ok(relay.opens.every((w) => w.closed));
	assert.deepEqual(relay.frames(), [], "no frame on any of them");
});

test("checkAgentRelay: Look for it and Check again look on the relay's /agent/ at the page's relay port, and say what they found", async () => {
	const own = (url: string): RelayUse => ({ kind: "own", url, host: new URL(url).host, loopback: true, typed: true });
	assert.deepEqual([relayPort(OURS), relayPort(own("ws://127.0.0.1:6002/")), relayPort({ kind: "own", url: "wss://relay.example.com/", host: "relay.example.com", loopback: false, typed: true })], [6001, 6002, 6001]);
	assert.equal(agentRelayUrl(OURS), "ws://127.0.0.1:6001/agent/");
	assert.equal(agentRelayUrl(own("ws://127.0.0.1:6002/")), "ws://127.0.0.1:6002/agent/");
	const relay = new FakeRelay();
	const seen: string[] = [];
	const stop = androidUi.subscribe(() => seen.push(androidUi.get().agent.relay));
	try {
		assert.equal(androidUi.get().agent.relay, "unknown", "nothing looked for before a press");
		await checkAgentRelay(own("ws://127.0.0.1:6002/"), relay.open);
		assert.deepEqual([seen, relay.opens.map((w) => w.url)], [["checking", "running"], ["ws://127.0.0.1:6002/agent/"]]);
		relay.mode = "none";
		await checkAgentRelay(OURS, relay.open);
		assert.equal(androidUi.get().agent.relay, "none");
	} finally {
		stop();
		androidUi.set((s) => ({ agent: { ...s.agent, relay: "unknown" } }));
	}
});

test("adbRelayUrl: the chosen loopback relay's port, else 6001; never a server relay", () => {
	const own = (url: string, loopback: boolean, typed = true): RelayUse => ({ kind: "own", url, host: new URL(url).host, loopback, typed });
	assert.equal(adbRelayUrl({ kind: "ours" }), URL_6001);
	assert.equal(adbRelayUrl({ kind: "none" }), URL_6001);
	assert.equal(adbRelayUrl(own("ws://127.0.0.1:6002/", true)), "ws://127.0.0.1:6002/adb/");
	assert.equal(adbRelayUrl(own("ws://localhost:6003/", true)), "ws://127.0.0.1:6003/adb/");
	// The link the relay prints (?wisp=ws://127.0.0.1:<port>/) chooses it for the visit.
	assert.equal(adbRelayUrl(own("ws://127.0.0.1:6004/", true, false)), "ws://127.0.0.1:6004/adb/");
	assert.equal(adbRelayUrl(own("wss://relay.example.com/", false)), URL_6001);
	assert.equal(adbRelayUrl(own("wss://relay.example.com:6005/", false, false)), URL_6001);
	assert.equal(adbRelayUrl(own("ws://127.0.0.1/", true)), "ws://127.0.0.1:80/adb/");
	// A local build's relay, when it is on this computer; one on the page's own host is not.
	assert.equal(adbRelayUrl({ kind: "local", host: "127.0.0.1:6006" }), "ws://127.0.0.1:6006/adb/");
	assert.equal(adbRelayUrl({ kind: "local", host: "wasmdroid.dev" }), URL_6001);
});

test("adb: the relay is looked for only on Allow adb and Check again", async () => {
	const relay = new FakeRelay(), h = fakeVm(), b = bridge(relay, h);
	// A snapshot, its end and the machine's end with adb off: the phone's adbd is stopped, but no socket opens.
	await b.api.beforeSnapshot("save");
	b.api.afterSnapshot("save");
	await turns();
	assert.equal(relay.opens.length, 0);
	assert.equal(offs(h), 1);
	assert.equal(b.ui().relay, "unknown");
	// Allow adb: one look (no relay: the adb socket, then a plain one), then nothing more.
	relay.mode = "none";
	await b.api.allow(true);
	await turns();
	assert.deepEqual([b.ui().allow, b.ui().relay, b.ui().link], [true, "none", "off"], "the switch stays on");
	assert.equal(relay.opens.length, 2);
	assert.deepEqual(relay.frames(), []);
	assert.equal(starts(h), 0, "no adbd without a relay");
	await b.api.beforeSnapshot("save");
	b.api.afterSnapshot("save");
	await turns();
	assert.equal(relay.opens.length, 2, "a save does not look again");
	// Check again: one more look; with the relay now running, the link.
	relay.mode = "adb";
	await b.api.check();
	await until(() => b.ui().link === "waiting", "waiting");
	assert.equal(relay.opens.length, 4, "the probe's socket and the link's");
	assert.equal(relay.links().length, 1);
	// A save with the link up comes back without a look: one socket, which offers.
	await b.api.beforeSnapshot("save");
	b.api.afterSnapshot("save");
	await until(() => b.ui().link === "waiting", "waiting again");
	assert.equal(relay.opens.length, 5);
	assert.equal(relay.links().length, 2);
	// Check again with Allow adb off: a look only, no link.
	await b.api.allow(false);
	const before = relay.opens.length;
	await b.api.check();
	await turns();
	assert.equal(relay.opens.length, before + 1);
	assert.deepEqual([b.ui().allow, b.ui().relay, b.ui().link], [false, "running", "off"]);
	assert.equal(relay.links().length, 2);
	b.api.machineEnded();
});

test("adb: allow starts adbd, offers phone n and shows the port the relay listens on", async () => {
	const relay = new FakeRelay();
	for (const n of [0, 2]) {
		const h = fakeVm(), b = bridge(relay, h, n);
		// Before the relay answers, the command names the phone's own port.
		assert.equal(adbConnectCommand(adbPortShown(b.ui(), n)), `adb connect 127.0.0.1:${15555 + 2 * n}`);
		await waiting(b);
		const link = relay.links().at(-1)!;
		assert.equal(link.url, URL_6001);
		assert.equal(link.asked, ADB_PROTOCOL);
		assert.equal(link.binaryType, "arraybuffer");
		assert.deepEqual(link.sent, [{ op: "offer", phone: n }]);
		assert.equal(starts(h), 1);
		assert.deepEqual(b.ui(), { allow: true, relay: "running", link: "waiting", port: 15555 + 2 * n, note: null } satisfies AdbUi);
		assert.equal(adbStatus(b.ui())?.text, ADB_WAITING);
	}
	assert.equal(adbConnectCommand(adbPortShown(phoneDebugOf(androidUi.get(), 0).adb, 0)), "adb connect 127.0.0.1:15555");
	assert.equal(adbConnectCommand(adbPortShown(phoneDebugOf(androidUi.get(), 2).adb, 2)), "adb connect 127.0.0.1:15559");
	// Each tab its own socket to the one relay.
	assert.equal(relay.links().length, 2);
	// A relay started with another -adb-port: after its answer, the port it names.
	const moved = new FakeRelay();
	moved.base = 15575;
	const b1 = bridge(moved, fakeVm(), 1);
	await waiting(b1);
	assert.equal(adbConnectCommand(adbPortShown(b1.ui(), 1)), "adb connect 127.0.0.1:15577");
	// The status line says each state once, in words, with no port or address.
	assert.deepEqual(b1.lines, ["allowed; relay checking; off", "allowed; relay running; starting", "allowed; relay running; waiting"]);
});

test("adb: an open bridges the vsock port both ways and credits what was written", async () => {
	const relay = new FakeRelay(), h = fakeVm(), b = bridge(relay, h);
	await waiting(b);
	const link = relay.links()[0]!;
	link.answer({ op: "open", phone: 0, conn: 7 });
	// adb's first packets can come before the vsock connection is made: they wait for it, in order.
	const one = HOST_CNXN, two = packet(A_OPEN, 1, 0, cstr("shell:id"));
	link.answer({ op: "data", phone: 0, conn: 7, bytes: one });
	link.answer({ op: "data", phone: 0, conn: 7, bytes: two });
	const written = () => join_(h.conns[0]?.written ?? []);
	await until(() => written().length === one.length + two.length, "both written");
	assert.deepEqual(h.ports, [ADB_VSOCK_PORT]);
	assert.equal(b.ui().link, "connected");
	assert.equal(adbStatus(b.ui())?.text, ADB_CONNECTED);
	assert.deepEqual(written(), join_([one, two]));
	await until(() => link.sent.filter((f) => f.op === "credit").length === 2, "credits");
	assert.deepEqual(link.sent.filter((f) => f.op === "credit"), [{ op: "credit", phone: 0, conn: 7, bytes: one.length }, { op: "credit", phone: 0, conn: 7, bytes: two.length }]);
	// adbd's bytes go to the relay as data frames, none over ADB_WINDOW.
	h.conns[0]!.push(bytes("AUTH"));
	const big = new Uint8Array(ADB_WINDOW + 10).fill(7);
	h.conns[0]!.push(big);
	await until(() => link.sent.filter((f) => f.op === "data").length === 3, "data frames");
	const data = link.sent.filter((f): f is Extract<AdbFrame, { op: "data" }> => f.op === "data");
	assert.deepEqual(data.map((f) => [f.conn, f.bytes.length]), [[7, 4], [7, ADB_WINDOW], [7, 10]]);
	assert.equal(new TextDecoder().decode(data[0]!.bytes), "AUTH");
	// Frames for a connection the page does not know are dropped (they can come after its own close).
	const sentBefore = link.sent.length;
	link.answer({ op: "data", phone: 0, conn: 99, bytes: bytes("late") });
	link.answer({ op: "close", phone: 0, conn: 99 });
	link.answer({ op: "data", phone: 3, conn: 7, bytes: bytes("other phone") });
	await turns();
	assert.equal(link.sent.length, sentBefore);
	assert.equal(written().length, one.length + two.length);
	// The adb client ends: the relay's close ends the vsock connection, and the link waits again; no close goes back.
	link.answer({ op: "close", phone: 0, conn: 7 });
	await until(() => h.conns[0]!.s.closed, "vsock closed");
	assert.equal(b.ui().link, "waiting");
	assert.ok(!link.sent.some((f) => f.op === "close"));
	// adbd ends the next one: the page tells the relay.
	link.answer({ op: "open", phone: 0, conn: 8 });
	await until(() => h.conns.length === 2 && b.ui().link === "connected", "second");
	h.conns[1]!.end();
	await until(() => link.sent.some((f) => f.op === "close"), "close sent");
	assert.deepEqual(link.sent.filter((f) => f.op === "close"), [{ op: "close", phone: 0, conn: 8 }]);
	assert.equal(b.ui().link, "waiting");
	// adbd not there (a stop in the phone): adb's tries are refused and closed, quietly: no new status line, no note.
	const lines = b.lines.length;
	h.refuse = true;
	for (const conn of [9, 10, 11]) link.answer({ op: "open", phone: 0, conn });
	await until(() => link.sent.filter((f) => f.op === "close").length === 4, "refused tries closed");
	assert.deepEqual(link.sent.filter((f) => f.op === "close").slice(1).map((f) => "conn" in f && f.conn), [9, 10, 11]);
	assert.deepEqual([b.ui().link, b.ui().note, b.lines.length], ["waiting", null, lines]);
	b.api.machineEnded();
});

test("adb: a busy answer shows adbBusy with the phone's port and starts nothing", async () => {
	assert.equal(adbBusy(15557), "Another wasmdroid page on this computer uses port 15557 for adb: turn adb off there first.");
	const relay = new FakeRelay(), h = fakeVm(), b = bridge(relay, h, 1);
	relay.busy.add(1);
	await b.api.allow(true);
	await until(() => b.ui().link === "busy", "busy");
	assert.deepEqual(b.ui(), { allow: true, relay: "running", link: "busy", port: null, note: null } satisfies AdbUi);
	const st = adbStatus(b.ui(), 1)!;
	assert.deepEqual([st.text, st.tone, st.again], [adbBusy(15557), "warn", true]);
	assert.equal(starts(h), 0, "no adbd");
	assert.deepEqual(h.ports, [], "no vsock");
	assert.ok(relay.links()[0]!.closed, "the socket closed");
	await turns();
	assert.equal(relay.opens.length, 2, "nothing more until Check again");
	// A save keeps the busy answer and its Check again, and looks for nothing.
	await b.api.beforeSnapshot("save");
	b.api.afterSnapshot("save");
	await turns();
	assert.deepEqual([b.ui().allow, b.ui().link, adbStatus(b.ui(), 1)?.again], [true, "busy", true]);
	assert.equal(relay.opens.length, 2);
	assert.equal(starts(h), 0);
});

test("adb: a save closes the bridge, stops adbd and strips key names first, then comes back; a share leaves Allow adb off", async () => {
	const relay = new FakeRelay(), h = fakeVm(), b = bridge(relay, h);
	await waiting(b);
	const first = relay.links()[0]!;
	first.answer({ op: "open", phone: 0, conn: 1 });
	await until(() => b.ui().link === "connected", "connected");
	h.scripts.length = 0;
	await b.api.beforeSnapshot("save");
	// The offer withdrawn and the socket closed, the vsock connection ended, then adbd stopped and the names stripped.
	assert.deepEqual(first.sent.at(-1), { op: "withdraw", phone: 0 });
	assert.ok(first.closed);
	assert.ok(h.conns[0]!.s.closed);
	assert.deepEqual(h.scripts, [ADB_OFF_SH]);
	assert.deepEqual([b.ui().allow, b.ui().link, b.ui().port], [true, "off", null]);
	// Check again while the snapshot is taken waits for its end.
	await b.api.check();
	assert.equal(relay.opens.length, 2);
	b.api.afterSnapshot("save");
	await until(() => b.ui().link === "waiting", "back");
	assert.equal(relay.links().length, 2, "the offer again, on a new socket");
	assert.deepEqual(h.scripts, [ADB_OFF_SH, ADBD_START_SH], "adbd again");
	// A second afterSnapshot (the save's own end) changes nothing.
	b.api.afterSnapshot("save");
	await turns();
	assert.equal(relay.links().length, 2);
	// A share: the same, and Allow adb stays off after it; the note names adb disconnect.
	relay.links()[1]!.answer({ op: "open", phone: 0, conn: 1 });
	await until(() => b.ui().link === "connected", "connected again");
	await b.api.beforeSnapshot("share");
	assert.deepEqual(h.scripts, [ADB_OFF_SH, ADBD_START_SH, ADB_OFF_SH]);
	b.api.afterSnapshot("share");
	await turns();
	assert.deepEqual([b.ui().allow, b.ui().link, b.ui().note], [false, "off", adbStopNote(15555)]);
	assert.equal(relay.links().length, 2);
	assert.equal(starts(h), 1);
	// A stop that fails in the phone refuses the snapshot (none may hold adbd or a computer's name).
	h.exitCode = 1;
	await assert.rejects(b.api.beforeSnapshot("save"), /adb did not stop in the phone: boom/);
	b.api.afterSnapshot("save");
	h.exitCode = 0;
	b.api.machineEnded();
});

test("adb: off withdraws, closes and stops adbd", async () => {
	const relay = new FakeRelay(), h = fakeVm(), b = bridge(relay, h);
	await waiting(b);
	const link = relay.links()[0]!;
	link.answer({ op: "open", phone: 0, conn: 1 });
	await until(() => b.ui().link === "connected", "connected");
	await b.api.allow(false);
	assert.deepEqual(link.sent.at(-1), { op: "withdraw", phone: 0 });
	assert.ok(link.closed);
	assert.ok(h.conns[0]!.s.closed);
	assert.equal(h.scripts.at(-1), ADB_OFF_SH);
	assert.deepEqual(b.ui(), { allow: false, relay: "running", link: "off", port: null, note: adbStopNote(15555) } satisfies AdbUi);
	// Frames that come after the close change nothing.
	link.answer({ op: "data", phone: 0, conn: 1, bytes: bytes("late") });
	await turns();
	assert.equal(h.conns[0]!.written.length, 0);
	// Off before adb ever connected: no stop note.
	await waiting(b);
	await b.api.allow(false);
	assert.equal(b.ui().note, null);
	// The relay that goes away (Ctrl+C) while on: not found, the switch stays on, nothing more until Check again.
	await waiting(b);
	const opens = relay.opens.length;
	relay.links().at(-1)!.drop();
	await turns();
	assert.deepEqual([b.ui().allow, b.ui().relay, b.ui().link], [true, "none", "off"]);
	assert.equal(relay.opens.length, opens);
	// adbd runs only while the offer stands: the relay's end stops it.
	assert.equal(h.scripts.at(-1), ADBD_STOP_SH);
	// Off while the look still waits for the relay's answer: the relay is not known, not left looking.
	relay.mode = "silent";
	const look = b.api.allow(true);
	await turns();
	assert.equal(b.ui().relay, "checking");
	await b.api.allow(false);
	assert.deepEqual([b.ui().allow, b.ui().relay], [false, "unknown"]);
	// The relay's sockets fail at last (the probe's plain one comes after its adb one).
	let ended = false;
	void look.then(() => (ended = true));
	while (!ended) {
		for (const w of relay.opens) if (!w.closed) w.fail();
		await turns(2);
	}
	assert.deepEqual([b.ui().allow, b.ui().relay, relay.links().length], [false, "unknown", 3]);
	// The machine's end: off, no guest command.
	const scripts = h.scripts.length;
	b.api.machineEnded();
	assert.deepEqual([b.ui().allow, b.ui().link], [false, "off"]);
	assert.equal(h.scripts.length, scripts);
});

test("adb: the relay's line in the pane's words, Check again where a retry helps", () => {
	const ui = (p: Partial<AdbUi>): AdbUi => ({ ...PHONE_DEBUG_NONE.adb, ...p });
	assert.equal(adbStatus(ui({})), null, "nothing before a look");
	assert.deepEqual(adbStatus(ui({ relay: "none" })), { text: ADB_RELAY_NONE, tone: "warn", again: true });
	assert.equal(ADB_RELAY_NONE, "Your relay: not found on this computer");
	assert.deepEqual(adbStatus(ui({ allow: true, relay: "old" })), { text: ADB_RELAY_OLD, tone: "warn", again: true });
	assert.equal(ADB_RELAY_OLD, "Your relay is an older version: run its command again to update it.");
	assert.deepEqual(adbStatus(ui({ relay: "running" })), { text: ADB_RELAY_RUNNING, tone: "ok", again: false });
	assert.equal(ADB_RELAY_RUNNING, "Your relay: running");
	assert.deepEqual(adbStatus(ui({ allow: true, relay: "running", link: "waiting", port: 15555 })), { text: ADB_WAITING, tone: "ok", again: false });
	assert.equal(ADB_WAITING, "Waiting for adb connect");
	assert.deepEqual(adbStatus(ui({ allow: true, relay: "running", link: "connected", port: 15555 })), { text: ADB_CONNECTED, tone: "ok", again: false });
	assert.equal(ADB_CONNECTED, "adb is connected");
	assert.deepEqual(adbStatus(ui({ allow: true, relay: "running", link: "failed" })), { text: ADB_RELAY_RUNNING, tone: "warn", again: true });
	assert.equal(adbStatus(ui({ allow: true, relay: "checking" }))?.again, false);
	assert.equal(ADB_INSTALL_COMMAND, "adb install --no-incremental <apk>");
	assert.equal(adbStopNote(15557), "adb on this computer keeps trying to reach the phone: run adb disconnect 127.0.0.1:15557 to stop it.");
});

// --- The cut and the start's address ---------------------------------------------------------------------------

test("adbNameCut: the public key's AUTH packet reaches the phone without \" user@host\": key and NUL kept, length and checksum new", () => {
	const out = toPhone(adbNameCut(), [keyPacket()]);
	assert.deepEqual(out, packet(A_AUTH, 3, 0, cstr(KEY)));
	assert.ok(!new TextDecoder().decode(out).includes("someone"));
	// A computer that sends no checksum (adb since 1.0.39's version) gets none back.
	assert.deepEqual(toPhone(adbNameCut(), [keyPacket(" someone@laptop", false)]), packet(A_AUTH, 3, 0, cstr(KEY), false));
	// A key with no comment, and one without its NUL (adb before 3.0.0): the key alone, ended by its NUL.
	assert.deepEqual(toPhone(adbNameCut(), [keyPacket("")]), keyPacket(""));
	assert.deepEqual(toPhone(adbNameCut(), [packet(A_AUTH, 3, 0, bytes(`${KEY} someone@laptop`))]), packet(A_AUTH, 3, 0, cstr(KEY)));
});

test("adbNameCut: every other packet passes unchanged: CNXN, a signature, OPEN and WRTE with spaces in them", () => {
	const others = [HOST_CNXN, packet(A_AUTH, 2, 0, bytes("signed token with a space ")), packet(A_OPEN, 1, 0, cstr("shell:id")), packet(A_WRTE, 1, 2, bytes("x someone@laptop y"))];
	for (const p of others) assert.deepEqual(toPhone(adbNameCut(), [p]), p);
	// An empty WRTE, and one bigger than one frame.
	const big = packet(A_WRTE, 1, 2, new Uint8Array(ADB_WINDOW - 24).fill(0x20));
	assert.deepEqual(toPhone(adbNameCut(), [packet(A_WRTE, 1, 2, new Uint8Array(0)), big.subarray(0, 100), big.subarray(100)]), join_([packet(A_WRTE, 1, 2, new Uint8Array(0)), big]));
});

test("adbNameCut: a packet split across frames, and two packets in one frame", () => {
	const want = join_([HOST_CNXN, packet(A_AUTH, 3, 0, cstr(KEY))]);
	const all = join_([HOST_CNXN, keyPacket()]);
	// Two in one frame.
	assert.deepEqual(toPhone(adbNameCut(), [all]), want);
	// Split everywhere: in the CNXN's header, between the packets, in the key's header, in its key and in its comment.
	const k = HOST_CNXN.length;
	for (const cuts of [[5, k - 3, k + 10, k + 24, k + 300, all.length - 6], Array.from({ length: all.length - 1 }, (_, i) => i + 1)]) {
		const chunks = [0, ...cuts, all.length].slice(1).map((end, i, a) => all.subarray(i ? a[i - 1]! : 0, end));
		assert.deepEqual(toPhone(adbNameCut(), chunks), want, `${cuts.length + 1} pieces`);
	}
});

test("adbNameCut: once the phone sends CNXN (auth done), or after STLS, or a header that is not adb's, bytes pass untouched", () => {
	const cut = adbNameCut();
	assert.deepEqual(toPhone(cut, [HOST_CNXN]), HOST_CNXN);
	// The phone's token (AUTH 1) keeps the cut on; its CNXN, here split in two, ends it.
	cut.fromPhone(packet(A_AUTH, 1, 0, new Uint8Array(20).fill(9)));
	assert.equal(cut.through, false);
	assert.deepEqual(toPhone(cut, [keyPacket()]), packet(A_AUTH, 3, 0, cstr(KEY)));
	const dev = packet(A_CNXN, 0x01000001, 256 * 1024, cstr("device::ro.product.name=lineage"));
	cut.fromPhone(dev.subarray(0, 10));
	assert.equal(cut.through, false);
	cut.fromPhone(dev.subarray(10));
	assert.equal(cut.through, true);
	const later = keyPacket();
	assert.deepEqual(toPhone(cut, [later]), later, "after auth: untouched");
	// The phone's CNXN while the computer's key packet is half way: that packet is still cut, then bytes pass.
	const mid = adbNameCut(), key = keyPacket();
	const first = mid.toPhone(key.subarray(0, 40));
	mid.fromPhone(dev);
	assert.deepEqual(join_([...first, ...mid.toPhone(key.subarray(40)), ...mid.toPhone(later)]), join_([packet(A_AUTH, 3, 0, cstr(KEY)), later]));
	// STLS from the computer: what follows is TLS.
	const tls = adbNameCut(), stls = packet(A_STLS, 0x01000000, 0, new Uint8Array(0)), garbage = bytes("\x16\x03\x01 not adb someone@laptop");
	assert.deepEqual(toPhone(tls, [join_([stls, garbage])]), join_([stls, garbage]));
	assert.equal(tls.through, true);
	// A header whose magic is wrong: passed as it came, and everything after it.
	const bad = keyPacket();
	bad[20] = bad[20]! ^ 1;
	assert.deepEqual(toPhone(adbNameCut(), [bad]), bad);
});

test("adb: the computer's name never reaches the phone, and the relay is credited the bytes it sent", async () => {
	const relay = new FakeRelay(), h = fakeVm(), b = bridge(relay, h);
	await waiting(b);
	const link = relay.links()[0]!;
	link.answer({ op: "open", phone: 0, conn: 1 });
	// adb's CNXN and the start of its key packet in one frame, the rest of the key packet in the next.
	const all = join_([HOST_CNXN, keyPacket()]), at = HOST_CNXN.length + 100;
	link.answer({ op: "data", phone: 0, conn: 1, bytes: all.subarray(0, at) });
	link.answer({ op: "data", phone: 0, conn: 1, bytes: all.subarray(at) });
	await until(() => link.sent.filter((f) => f.op === "credit").length === 2, "credits");
	assert.deepEqual(join_(h.conns[0]!.written), join_([HOST_CNXN, packet(A_AUTH, 3, 0, cstr(KEY))]));
	assert.deepEqual(link.sent.filter((f) => f.op === "credit").map((f) => "bytes" in f && f.bytes), [at, all.length - at], "the relay's own counts");
	// adbd accepts (its CNXN goes to the relay unchanged); from then on the relay's bytes pass as they come.
	const dev = packet(A_CNXN, 0x01000001, 256 * 1024, cstr("device::"));
	h.conns[0]!.push(dev);
	await until(() => link.sent.some((f) => f.op === "data"), "adbd's CNXN");
	const first = link.sent.find((f): f is Extract<AdbFrame, { op: "data" }> => f.op === "data")!;
	assert.deepEqual(first.bytes, dev);
	const late = join_([packet(A_WRTE, 1, 2, bytes("x someone@laptop")), keyPacket()]);
	link.answer({ op: "data", phone: 0, conn: 1, bytes: late });
	await until(() => link.sent.filter((f) => f.op === "credit").length === 3, "third credit");
	assert.deepEqual(join_(h.conns[0]!.written.slice(-1)), late);
	b.api.machineEnded();
});

test("listen_addrs: every start and every restore names vsock as adbd's only address, in the start command the page runs anyway", async () => {
	assert.equal(ADB_LISTEN_SH, "setprop service.adb.listen_addrs vsock:5555");
	assert.ok(ADBD_START_SH.startsWith(`${ADB_LISTEN_SH}; `));
	// The device session's start (android.ts calls it after a boot and after a restore) runs it first, in its one script.
	const scripts: string[] = [];
	const vm = { exec: async (_f: string, args: readonly string[]) => (scripts.push(args[1]!), { exitCode: 0, signal: null, stdout: "tz=\nzone=Asia/Tokyo\ntzauto=\n", stderr: "" }) };
	const d = deviceControl({ phone: () => 0, vm: () => vm as unknown as KernelHandle, version: "17", res: () => "1080", pageZone: () => "Asia/Tokyo" });
	d.ready(vm as unknown as KernelHandle);
	await d.settled();
	assert.equal(scripts.length, 1, "no new command");
	assert.ok(scripts[0]!.startsWith(`${ADB_LISTEN_SH}; `), scripts[0]);
	assert.equal(code("../src/android.ts").split("deviceSession.ready(vm)").length - 1, 2, "a boot's and a restore's start");
});

/** A source file as text, comments dropped (a comment may name a call). */
const code = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

test("android.ts wires adb beside the other sessions: every snapshot's hooks, the machine's end; the Debug panel shows AdbPane under Device", () => {
	const src = code("../src/android.ts");
	assert.match(src, /const adb = adbBridge\(\{ phone: \(\) => androidUi\.get\(\)\.debug\.phone, vm: \(\) => netVm, relayUse: \(\) => relay\.use, status: \(v\) => status\("adb", v\) \}\);\nsetAdbApi\(adb\);/);
	assert.equal(src.split("adb.beforeSnapshot(").length - 1, 2, "Save snapshot's hook and Save my phone's");
	assert.match(src, /deviceSession\.settled\(\), statusSession\.settled\(\), adb\.beforeSnapshot\("save"\), agent\.beforeSnapshot\(\)\]\)/);
	assert.match(src, /deviceSession\.settled\(\), statusSession\.settled\(\), adb\.beforeSnapshot\(snap\), agent\.beforeSnapshot\(\)\]\)/);
	assert.match(src, /const snap = kind === "share" \? "share" : "save";/);
	assert.equal(src.split("adb.afterSnapshot(").length - 1, 3, "a save that goes on, a refused Save my phone and a refused Save snapshot");
	assert.equal(src.split("adb.machineEnded()").length, src.split("term.machineEnded()").length - 1, "beside term's, but for the Save snapshot hook's");
	const panel = code("../src/components/android/DebugPanel.tsx");
	assert.match(panel, /<div className="dbg-pane" data-pane="adb"><AdbPane \/><\/div>/);
	assert.ok(panel.indexOf("<DevicePane />") < panel.indexOf("<AdbPane />"), "Device, then adb");
	const pane = code("../src/components/android/AdbPane.tsx");
	// The relay guide's link says it opened the guide, so the guide's Close gives the focus back to it (sheet-focus.ts).
	for (const c of ["adbApi()?.allow(", "adbApi()?.check()", "onClick={(e) => { openedBy(e.currentTarget); openRelayGuide(); }}", 'role="switch"', "adbPortShown(", "ADB_INSTALL_COMMAND"]) assert.ok(pane.includes(c), c);
});
