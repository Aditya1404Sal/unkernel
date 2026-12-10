// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which ?wisp= servers a visit may use (src/wasmdroid-wisp.ts).
//
//   node --test web/test/wasmdroid-wisp.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { isLoopbackHost, wispAllowed, wispServersFor } from "../src/wasmdroid-wisp.ts";

const HOST = "wasmdroid.dev";
const BUILT = ["wss://wasmdroid.dev/wisp/"];

test("a stranger's server is refused on a release build", () => {
	assert.equal(wispAllowed("wss://evil.example/wisp/", HOST, false), false);
	assert.equal(wispAllowed("wss://wasmdroid.dev.evil.example/", HOST, false), false);
	assert.equal(wispAllowed("https://wasmdroid.dev/", HOST, false), false);
	assert.equal(wispAllowed("not a url", HOST, false), false);
});

test("the page's own host and loopback hosts are allowed", () => {
	assert.equal(wispAllowed("wss://wasmdroid.dev/wisp/", HOST, false), true);
	assert.equal(wispAllowed("ws://wasmdroid.dev/wisp/", HOST, false), true);
	for (const u of ["ws://127.0.0.1:8479/", "ws://localhost:8480/", "ws://[::1]:8480/"]) assert.equal(wispAllowed(u, HOST, false), true, u);
});

test("a test or dev build allows any server", () => {
	assert.equal(wispAllowed("wss://other.example/wisp/", HOST, true), true);
});

test("wispServersFor: 0 is none, a refused value falls back to the built-in server", () => {
	assert.deepEqual(wispServersFor("0", BUILT, HOST, false), []);
	assert.deepEqual(wispServersFor(null, BUILT, HOST, false), BUILT);
	assert.deepEqual(wispServersFor("wss://evil.example/", BUILT, HOST, false), BUILT);
	assert.deepEqual(wispServersFor("ws://127.0.0.1:8479/", BUILT, HOST, false), ["ws://127.0.0.1:8479/"]);
	assert.deepEqual(wispServersFor("ws://127.0.0.1:8479/,wss://evil.example/", BUILT, HOST, false), BUILT);
	assert.deepEqual(wispServersFor("wss://evil.example/", BUILT, HOST, true), ["wss://evil.example/"]);
});

test("isLoopbackHost: this computer's names only", () => {
	for (const h of ["127.0.0.1", "localhost", "[::1]"]) assert.equal(isLoopbackHost(h), true, h);
	for (const h of ["localhost.", "127.0.0.1.evil.example", "0.0.0.0", "192.168.1.5"]) assert.equal(isLoopbackHost(h), false, h);
});
