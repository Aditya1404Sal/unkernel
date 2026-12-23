// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for shapedBackend() (net-shape.ts) against a fake backend and a fake clock: the rate and the delay each
// way, a switch to a faster shape, the pass-through, a connection's `buffered`, and the shape kept across a NetSwitch.
//
//   node --test test/net-shape.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { NetBackend, NetConnection, NetConnectionEvents } from "../js/core/net.ts";
import { SHAPE_CAP, shapedBackend, type ShapeClock } from "../js/core/net-shape.ts";
import { NetSwitch, buildNet, type DeviceRegistry, type NetSpec } from "../js/core/devices.ts";

/** A clock the test moves: timers run in order of their time as `advance` passes it. */
function fakeClock() {
	let t = 0;
	const timers = new Map<number, { at: number; f: () => void }>();
	let next = 1;
	const clock: ShapeClock = {
		now: () => t,
		after: (f, ms) => {
			timers.set(next, { at: t + ms, f });
			return next++;
		},
		cancel: (h) => void timers.delete(h as number),
	};
	return {
		clock,
		get now() { return t; },
		get timers() { return timers.size; },
		advance(ms: number) {
			const end = t + ms;
			for (;;) {
				let first: [number, { at: number; f: () => void }] | undefined;
				for (const e of timers) if (e[1].at <= end && (!first || e[1].at < first[1].at)) first = e;
				if (!first) break;
				timers.delete(first[0]);
				t = Math.max(t, first[1].at);
				first[1].f();
			}
			t = end;
		},
	};
}

/** A backend that records what reaches it and lets the test push the server's side (of the last connection, or of `i`). */
function fakeBackend() {
	const log: string[] = [];
	const written: Uint8Array[] = [];
	const evs: NetConnectionEvents[] = [];
	let inner = 0;
	const conn: NetConnection = {
		write: (d) => void written.push(d),
		end: () => void log.push("end"),
		destroy: () => void log.push("destroy"),
		pause: () => void log.push("pause"),
		resume: () => void log.push("resume"),
		get buffered() { return inner; },
	};
	const backend: NetBackend = {
		connect(_a, e) {
			log.push("connect");
			evs.push(e);
			return conn;
		},
		lookup: async () => ["1.2.3.4"],
	};
	return { backend, log, written, server: (i = -1) => evs.at(i)!, setBuffered: (n: number) => void (inner = n) };
}

const guestEvents = () => {
	const got: Array<{ at: number; kind: string; n: number }> = [];
	let now: () => number = () => 0;
	const ev: NetConnectionEvents = {
		onConnect: () => void got.push({ at: now(), kind: "connect", n: 0 }),
		onData: (d) => void got.push({ at: now(), kind: "data", n: d.length }),
		onEnd: () => void got.push({ at: now(), kind: "end", n: 0 }),
		onDrain: () => void got.push({ at: now(), kind: "drain", n: 0 }),
		onClose: () => void got.push({ at: now(), kind: "close", n: 0 }),
	};
	return { ev, got, clockOn: (f: () => number) => void (now = f) };
};

const CHUNK = 1460, MB = 1_000_000;
const G4 = { bps: 10_000_000, rttMs: 50 };

test("shape: 1 MB at 4G takes 0.8 s each way (±20%) plus 25 ms", () => {
	const c = fakeClock(), f = fakeBackend();
	const s = shapedBackend(f.backend, c.clock);
	s.shape(G4);
	const g = guestEvents();
	g.clockOn(() => c.now);
	const conn = s.connect({ host: "h", port: 1 }, g.ev);
	// The guest writes 1 MB.
	const realWrite = f.written;
	for (let i = 0; i < Math.ceil(MB / CHUNK); i++) conn.write(new Uint8Array(Math.min(CHUNK, MB - i * CHUNK)));
	let upDone = 0;
	for (let t = 0; t < 3000 && !upDone; t++) {
		c.advance(1);
		if (realWrite.reduce((n, d) => n + d.length, 0) >= MB) upDone = c.now;
	}
	assert.ok(upDone >= 25 + 800 * 0.8 && upDone <= 25 + 800 * 1.2 + 1, `up took ${upDone} ms`);
	// The server sends 1 MB.
	const start = c.now;
	for (let i = 0; i < Math.ceil(MB / CHUNK); i++) f.server().onData(new Uint8Array(Math.min(CHUNK, MB - i * CHUNK)));
	for (let t = 0; t < 3000 && g.got.filter((e) => e.kind === "data").reduce((n, e) => n + e.n, 0) < MB; t++) c.advance(1);
	const down = c.now - start;
	assert.ok(down >= 25 + 800 * 0.8 && down <= 25 + 800 * 1.2 + 1, `down took ${down} ms`);
});

test("shape: switching from Slow to Fast releases queued bytes at once and keeps order", () => {
	const c = fakeClock(), f = fakeBackend();
	const s = shapedBackend(f.backend, c.clock);
	s.shape({ bps: 400_000, rttMs: 400 });
	const g = guestEvents();
	g.clockOn(() => c.now);
	const conn = s.connect({ host: "h", port: 1 }, g.ev);
	for (let i = 1; i <= 5; i++) conn.write(new Uint8Array(i * 1000));
	f.server().onData(new Uint8Array(1));
	f.server().onData(new Uint8Array(2));
	f.server().onEnd();
	c.advance(10);
	assert.equal(f.written.length, 0);
	assert.equal(g.got.length, 0);
	s.shape(null);
	assert.deepEqual(f.written.map((d) => d.length), [1000, 2000, 3000, 4000, 5000]);
	assert.deepEqual(g.got.filter((e) => e.kind !== "drain").map((e) => `${e.kind}${e.n || ""}`), ["data1", "data2", "end"]);
	assert.equal(c.timers, 0);
});

test("shape: null is a pass-through (same calls, no timers)", () => {
	const c = fakeClock(), f = fakeBackend();
	const s = shapedBackend(f.backend, c.clock);
	const g = guestEvents();
	const conn = s.connect({ host: "h", port: 1 }, g.ev);
	f.server().onConnect();
	conn.write(new Uint8Array(3));
	f.server().onData(new Uint8Array(4));
	conn.end();
	f.server().onEnd();
	conn.pause();
	conn.resume();
	f.server().onClose(null);
	assert.deepEqual(f.written.map((d) => d.length), [3]);
	assert.deepEqual(f.log, ["connect", "end", "pause", "resume"]);
	assert.deepEqual(g.got.map((e) => e.kind), ["connect", "data", "end", "close"]);
	assert.equal(c.timers, 0);
});

test("shape: buffered counts queued bytes until they leave", () => {
	const c = fakeClock(), f = fakeBackend();
	const s = shapedBackend(f.backend, c.clock);
	s.shape(G4);
	const g = guestEvents();
	const conn = s.connect({ host: "h", port: 1 }, g.ev);
	f.setBuffered(100);
	conn.write(new Uint8Array(1000));
	conn.write(new Uint8Array(2000));
	assert.equal(conn.buffered, 3100);
	c.advance(24);
	assert.equal(conn.buffered, 3100);
	c.advance(2);
	assert.equal(conn.buffered, 100);
	assert.equal(f.written.length, 2);
	conn.write(new Uint8Array(500));
	conn.destroy();
	assert.equal(conn.buffered, 100);
	c.advance(1000);
	assert.equal(f.written.length, 2);
});

test("shape: a write made while the receive side is paused leaves at its time", () => {
	const c = fakeClock(), f = fakeBackend();
	const s = shapedBackend(f.backend, c.clock);
	s.shape(G4);
	const conn = s.connect({ host: "h", port: 1 }, guestEvents().ev);
	conn.pause();
	conn.write(new Uint8Array(100));
	c.advance(24);
	assert.equal(f.written.length, 0);
	c.advance(2);
	assert.deepEqual(f.written.map((d) => d.length), [100], "the up direction does not wait for resume");
	assert.equal(conn.buffered, 0);
	assert.equal(c.timers, 0);
	conn.resume();
});

test("shape: a second connection's connect and first bytes do not wait behind another's download", () => {
	const c = fakeClock(), f = fakeBackend();
	const s = shapedBackend(f.backend, c.clock);
	const G3 = { bps: 1_500_000, rttMs: 150 }, PART = 16 * 1024;
	s.shape(G3);
	const a = guestEvents(), b = guestEvents();
	a.clockOn(() => c.now);
	b.clockOn(() => c.now);
	s.connect({ host: "a", port: 1 }, a.ev);
	const big = f.server();
	big.onConnect();
	for (let i = 0; i < (5 << 20) / PART; i++) big.onData(new Uint8Array(PART));
	c.advance(100);
	s.connect({ host: "b", port: 1 }, b.ev);
	f.server().onConnect();
	f.server().onData(new Uint8Array(1000));
	c.advance(1000);
	// The preset's delay, then a turn after at most one of the download's parts each.
	const share = (PART * 8000) / G3.bps;
	const conn = b.got.find((e) => e.kind === "connect"), data = b.got.find((e) => e.kind === "data");
	assert.ok(conn && conn.at <= 100 + 75 + share + 1, `connect at ${conn?.at} ms`);
	assert.ok(data && data.at <= 100 + 75 + 2 * share + 1, `data at ${data?.at} ms`);
	// The download goes on at the rest of the rate.
	const got = a.got.filter((e) => e.kind === "data").reduce((n, e) => n + e.n, 0);
	assert.ok(got >= 0.8 * (1100 - 75) * G3.bps / 8000 - 1000 - PART, `download got ${got} bytes`);
});

/** Chunks of one buffer (views, so a burst of many MiB costs no memory), each its own object. */
const chunks = (n: number, size: number) => {
	const buf = new ArrayBuffer(size);
	return Array.from({ length: n }, () => new Uint8Array(buf));
};

test("shape: a burst over the cap leaves at most the cap queued and keeps byte order per flow", () => {
	const c = fakeClock(), f = fakeBackend();
	const s = shapedBackend(f.backend, c.clock);
	s.shape({ bps: 400_000, rttMs: 400 });
	const seen = new Map<string, Uint8Array[]>([["a", []], ["b", []]]);
	const events = (k: string): NetConnectionEvents => ({
		onConnect() {}, onEnd() {}, onDrain() {}, onClose() {},
		onData: (d) => void seen.get(k)!.push(d),
	});
	s.connect({ host: "a", port: 1 }, events("a"));
	const a = f.server();
	s.connect({ host: "b", port: 1 }, events("b"));
	const b = f.server();
	const PART = 64 * 1024;
	const sentA = chunks(Math.ceil((SHAPE_CAP * 1.5) / PART), PART), sentB = chunks(64, 1000);
	let pushed = 0;
	const delivered = () => [...seen.values()].reduce((n, l) => n + l.reduce((m, d) => m + d.length, 0), 0);
	for (let i = 0; i < sentA.length; i++) {
		a.onData(sentA[i]!);
		pushed += PART;
		if (i < sentB.length) {
			b.onData(sentB[i]!);
			pushed += 1000;
		}
		assert.ok(pushed - delivered() <= SHAPE_CAP, `queued ${pushed - delivered()} bytes after part ${i}`);
		if (i % 64 === 0) c.advance(50);
	}
	assert.ok(delivered() > 0 && pushed - delivered() > SHAPE_CAP / 4, "past the cap some parts left, the rest stays shaped");
	s.shape(null);
	assert.equal(delivered(), pushed);
	assert.ok(seen.get("a")!.every((d, i) => d === sentA[i]), "a's parts in order");
	assert.ok(seen.get("b")!.every((d, i) => d === sentB[i]), "b's parts in order");
	assert.equal(c.timers, 0);
});

test("shape: past the cap a connection's writes leave at once, in order, and buffered follows", () => {
	const c = fakeClock(), f = fakeBackend();
	const s = shapedBackend(f.backend, c.clock);
	s.shape({ bps: 400_000, rttMs: 400 });
	const conn = s.connect({ host: "h", port: 1 }, guestEvents().ev);
	const other = s.connect({ host: "o", port: 1 }, guestEvents().ev);
	f.setBuffered(7);
	const PART = 64 * 1024;
	const sent = chunks(Math.ceil((SHAPE_CAP * 1.25) / PART), PART);
	other.write(new Uint8Array(500));
	let wrote = 0, gone = 0;
	for (const d of sent) {
		conn.write(d);
		wrote += PART;
		gone = f.written.filter((w) => w !== undefined && w.length === PART).length * PART;
		assert.equal(conn.buffered, 7 + wrote - gone);
		assert.ok(wrote - gone <= SHAPE_CAP, `queued ${wrote - gone}`);
	}
	assert.ok(gone > 0, "some writes passed the cap");
	assert.equal(other.buffered, 7 + 500, "the other connection's write stays queued and counted");
	c.advance(60_000);
	const mine = f.written.filter((w) => w.length === PART);
	assert.ok(mine.every((d, i) => d === sent[i]), "writes reach the server in order");
	assert.equal(f.written.find((w) => w.length === 500)?.length, 500);
	assert.equal(other.buffered, 7);
});

test("shape: a connection's events do not wait while another's download owes the bucket", () => {
	const c = fakeClock(), f = fakeBackend();
	const s = shapedBackend(f.backend, c.clock);
	const SLOW = { bps: 400_000, rttMs: 400 }, MSG = 64 * 1024;
	s.shape(SLOW);
	const a = guestEvents(), b = guestEvents();
	a.clockOn(() => c.now);
	b.clockOn(() => c.now);
	s.connect({ host: "a", port: 1 }, a.ev);
	const big = f.server();
	big.onConnect();
	// A Wisp message is up to 64 KiB: each one leaves the bucket 48 KiB short.
	for (const d of chunks(100, MSG)) big.onData(d);
	c.advance(100);
	s.connect({ host: "b", port: 1 }, b.ev);
	const small = f.server();
	small.onConnect();
	small.onData(new Uint8Array(1000));
	c.advance(1600);
	small.onEnd();
	small.onClose(null);
	c.advance(400);
	const at = (k: string) => b.got.find((e) => e.kind === k)?.at ?? Infinity;
	// Events wait only the delay; data waits at most one message's time.
	assert.ok(at("connect") <= 100 + 200 + 1, `connect at ${at("connect")} ms`);
	assert.ok(at("data") <= 100 + 200 + (MSG * 8000) / SLOW.bps + 1, `data at ${at("data")} ms`);
	assert.ok(at("end") <= 1700 + 200 + 1, `end at ${at("end")} ms`);
	assert.ok(at("close") <= 1700 + 200 + 1, `close at ${at("close")} ms`);
});

test("shape: a switch keeps the network preset", async () => {
	const made: ReturnType<typeof fakeBackend>[] = [];
	const registry: DeviceRegistry = { disks: {}, backends: { wisp: () => { const f = fakeBackend(); made.push(f); return f.backend; } } };
	const ctx = { module: undefined as unknown as WebAssembly.Module, log: () => {}, onDiskError: () => {} };
	const spec: NetSpec = { kind: "net", backend: { kind: "wisp", servers: "ws://a.test/" } };
	const stack = buildNet(spec, registry, ctx)!;
	const sw = new NetSwitch(stack, spec, registry, ctx);
	sw.shape({ bps: 400_000, rttMs: 400 });
	await sw.use({ servers: ["ws://b.test/"] });
	assert.equal(made.length, 2);
	const c = stack.backend.connect({ host: "x", port: 1 }, guestEvents().ev);
	c.write(new Uint8Array(1000));
	assert.equal(c.buffered, 1000, "the preset holds the new backend's bytes");
	assert.equal(made[1]!.written.length, 0);
	// A preset changed after the switch reaches the new backend.
	sw.shape(null);
	assert.equal(c.buffered, 0);
	assert.equal(made[1]!.written.length, 1);
	assert.equal(made[0]!.written.length, 0);
});
