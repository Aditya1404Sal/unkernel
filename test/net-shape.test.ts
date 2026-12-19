// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for shapedBackend() (net-shape.ts) against a fake backend and a fake clock: the rate and the delay each
// way, a switch to a faster shape, the pass-through, and a connection's `buffered`.
//
//   node --test test/net-shape.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { NetBackend, NetConnection, NetConnectionEvents } from "../js/core/net.ts";
import { shapedBackend, type ShapeClock } from "../js/core/net-shape.ts";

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

/** A backend that records what reaches it and lets the test push the server's side. */
function fakeBackend() {
	const log: string[] = [];
	const written: Uint8Array[] = [];
	let ev!: NetConnectionEvents;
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
			ev = e;
			return conn;
		},
		lookup: async () => ["1.2.3.4"],
	};
	return { backend, log, written, server: () => ev, setBuffered: (n: number) => void (inner = n) };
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
