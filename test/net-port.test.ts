// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for portSocket() (net-port.ts): a Wisp backend's transport over a MessagePort whose far end the test
// pipes to a Wisp server, as the page pipes it to the link's channel.
//
//   node --test test/net-port.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { portSocket } from "../js/core/net-port.ts";
import { wispBackend } from "../js/core/net-wisp.ts";
import { collect, pipePort, until, withWisp } from "./net-helpers.ts";

const enc = (s: string) => new TextEncoder().encode(s);

test("port: a port socket carries the handshake and a stream, and the buffers move", async () => {
	await withWisp(async (_b, seen, url) => {
		const { port1, port2 } = new MessageChannel();
		const pipe = pipePort(port2, url);
		const b = wispBackend("message port", { socket: () => portSocket(port1) });
		try {
			const c = collect(b, "echo.test", 7);
			c.h.write(enc("hi bye"));
			assert.equal(await c.closed, null);
			assert.equal(c.data, "hi bye");
			assert.deepEqual(seen.hosts, ["echo.test:7"]);
			assert.deepEqual(pipe.ctl, ["open"]);
		} finally {
			b.close();
			pipe.close();
			port1.close();
		}
	});

	const { port1: near, port2: far } = new MessageChannel();
	const got: unknown[] = [];
	far.onmessage = (e) => got.push(e.data);
	const s = portSocket(near);
	const heard: unknown[] = [];
	s.onmessage = (e) => heard.push(e.data);
	try {
		const whole = Uint8Array.of(1, 2, 3);
		s.send(whole);
		assert.equal(whole.byteLength, 0, "a packet's own buffer is moved, not copied");
		const part = Uint8Array.of(9, 8, 7, 6).subarray(1, 3);
		s.send(part);
		assert.equal(part.byteLength, 2, "a view into a larger buffer is copied first");
		const back = Uint8Array.of(5, 6).buffer;
		far.postMessage(back, [back]);
		await until(() => got.length === 3 && heard.length === 1);
		assert.deepEqual(got[0], { t: "open" });
		assert.deepEqual([...new Uint8Array(got[1] as ArrayBuffer)], [1, 2, 3]);
		assert.deepEqual([...new Uint8Array(got[2] as ArrayBuffer)], [8, 7]);
		assert.ok(heard[0] instanceof ArrayBuffer);
		assert.deepEqual([...new Uint8Array(heard[0])], [5, 6]);
	} finally {
		near.close();
		far.close();
	}
});

test("port: every transport open posts open, close() posts close once, and closed from the page ends every stream", async () => {
	await withWisp(async (_b, seen, url) => {
		const { port1, port2 } = new MessageChannel();
		const pipe = pipePort(port2, url);
		const b = wispBackend("message port", { socket: () => portSocket(port1) });
		try {
			const c1 = collect(b, "echo.test", 7), c2 = collect(b, "echo.test", 8);
			c1.h.write(enc("one"));
			await until(() => c1.data === "one");
			pipe.end();
			for (const c of [c1, c2]) assert.match((await c.closed)!.message, /wisp connection closed/);
			assert.deepEqual(pipe.ctl, ["open"]);

			const c3 = collect(b, "echo.test", 9);
			c3.h.write(enc("two bye"));
			assert.equal(await c3.closed, null);
			assert.equal(c3.data, "two bye");
			assert.deepEqual(pipe.ctl, ["open", "open"]);
			assert.deepEqual(seen.hosts, ["echo.test:7", "echo.test:8", "echo.test:9"]);

			b.close();
			b.close();
			await until(() => pipe.ctl.length === 3);
			await new Promise((r) => setTimeout(r, 50));
			assert.deepEqual(pipe.ctl, ["open", "open", "close"]);
			assert.deepEqual([c1.closes, c2.closes, c3.closes], [1, 1, 1]);
		} finally {
			b.close();
			pipe.close();
			port1.close();
		}
	});
});

test("port: the page's buffered report is the socket's bufferedAmount, and a closed socket hears no more", async () => {
	const { port1: near, port2: far } = new MessageChannel();
	const s = portSocket(near);
	try {
		assert.equal(s.bufferedAmount, 0);
		far.postMessage({ t: "buffered", n: 3 << 20 });
		await until(() => s.bufferedAmount === 3 << 20);
		far.postMessage({ t: "buffered", n: "lots" });
		far.postMessage({ t: "buffered", n: 1000 });
		await until(() => s.bufferedAmount === 1000);
		far.postMessage({ t: "closed" });
		far.postMessage({ t: "buffered", n: 5 });
		await until(() => s.readyState === 3);
		await new Promise((r) => setTimeout(r, 20));
		assert.equal(s.bufferedAmount, 1000);
	} finally {
		near.close();
		far.close();
	}
});
