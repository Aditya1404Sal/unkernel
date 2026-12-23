// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the clock the agent's waits run on (src/agent-clock.ts).
//
//   node --test web/test/agent-clock.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { pageClock } from "../src/agent-clock.ts";

test("clock: sleep rejects at once on an abort, before and during the wait", async () => {
	const why = new Error("stopped");
	const before = new AbortController();
	before.abort(why);
	let t0 = pageClock.now();
	await assert.rejects(pageClock.sleep(60_000, before.signal), (e) => e === why);
	assert.ok(pageClock.now() - t0 < 1000);

	const during = new AbortController();
	t0 = pageClock.now();
	const slept = pageClock.sleep(60_000, during.signal);
	setTimeout(() => during.abort(why), 20);
	await assert.rejects(slept, (e) => e === why);
	const ms = pageClock.now() - t0;
	assert.ok(ms >= 15 && ms < 1000, `${ms} ms`);
});

test("clock: sleep resolves after its time and lets go of the signal", async () => {
	const ac = new AbortController();
	const t0 = pageClock.now();
	await pageClock.sleep(30, ac.signal);
	assert.ok(pageClock.now() - t0 >= 25);
	assert.equal(getEventListeners(ac.signal, "abort").length, 0);
	await pageClock.sleep(1);
});
