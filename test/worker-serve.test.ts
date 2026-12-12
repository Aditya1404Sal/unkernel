// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The kernel worker's messages that need no booted kernel (js/core/worker-serve.ts), through a fake port: the
// extend-front and fetch-range requests of a worker with no HTTP image, and the questions a worker asks its owner about a refused
// range (refusalBridge: "renew-session" out, "renew-session-result" back).
//
//   node --test test/worker-serve.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { refusalBridge, serveKernel } from "../js/core/worker-serve.ts";
import type { FromWorker, ToWorker } from "../js/core/worker-protocol.ts";

function fakePort() {
	const sent: FromWorker[] = [];
	let handler: (msg: ToWorker) => void = () => {};
	return { sent, send: (m: ToWorker) => handler(m), port: { post: (m: FromWorker) => void sent.push(m), listen: (h: (msg: ToWorker) => void) => { handler = h; } } };
}

test("extend-front with no kernel answers disk-result with the reason", () => {
	const p = fakePort();
	serveKernel(p.port, { openFront: async () => null });
	p.send({ t: "extend-front", id: 7, disk: "distro", opfs: "x/y", offset: 0, bytes: 1 });
	return new Promise<void>((done) => setImmediate(() => {
		assert.deepEqual(p.sent.filter((m) => m.t !== "ready"), [{ t: "disk-result", id: 7, ok: false, error: "the kernel has no HTTP distro image" }]);
		done();
	}));
});

test("fetch-range with no kernel answers disk-result with the reason", () => {
	const p = fakePort();
	serveKernel(p.port, { openFront: async () => null });
	p.send({ t: "fetch-range", id: 8, disk: "distro", start: 0, end: 262144 });
	return new Promise<void>((done) => setImmediate(() => {
		assert.deepEqual(p.sent.filter((m) => m.t !== "ready"), [{ t: "disk-result", id: 8, ok: false, error: "the kernel has no HTTP distro image" }]);
		done();
	}));
});

test("refusalBridge: ask posts renew-session with an id, the result resolves that ask, strangers are ignored", async () => {
	const sent: FromWorker[] = [];
	const b = refusalBridge((m) => sent.push(m));
	const a1 = b.ask(403), a2 = b.ask(429);
	assert.deepEqual(sent, [{ t: "renew-session", id: 1, status: 403 }, { t: "renew-session", id: 2, status: 429 }]);
	b.answer(99, true);
	b.answer(2, false);
	b.answer(1, true);
	b.answer(1, false);
	assert.equal(await a1, true);
	assert.equal(await a2, false);
});

test("refusalBridge: closing answers what is still asked with no", async () => {
	const b = refusalBridge(() => {});
	const a = b.ask(403);
	b.close();
	assert.equal(await a, false);
	assert.equal(await b.ask(403), false);
});
