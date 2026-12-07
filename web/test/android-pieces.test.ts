// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the image's pieces (src/android-pieces.ts): the stored run, the idle gate and the piece loop.
//
//   node --test web/test/android-pieces.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { piecesFor, runPieces, storedRun, waitIdle } from "../src/android-pieces.ts";
import type { StoreItem } from "../src/wasmdroid-store.ts";

const item = (i: number): StoreItem => ({ key: `piece-${i}`, url: "https://x/img", bytes: 8, sha256: "a".repeat(64), range: { start: i * 8, end: i * 8 + 8 } });
const four = [0, 1, 2, 3].map(item);

test("storedRun: stops at the first missing piece", async () => {
	const have = new Set(["piece-0", "piece-1", "piece-3"]);
	assert.equal(await storedRun(four, async (it) => have.has(it.key)), 2);
});
test("storedRun: none stored", async () => {
	assert.equal(await storedRun(four, async () => false), 0);
});

/** A clock that only moves when `sleep` is asked to; `count` changes at the given times (ms). */
function clock(changes: number[]) {
	let t = 0;
	return { sleep: async (ms: number) => void (t += ms), count: () => changes.filter((c) => c <= t).length, now: () => t };
}
test("waitIdle: quiet after 1 s without a change", async () => {
	const c = clock([300, 600]);
	assert.equal(await waitIdle(c.count, { sleep: c.sleep, now: c.now }), "quiet");
	assert.ok(c.now() >= 1600 && c.now() <= 1700);
});
test("waitIdle: timeout when the count keeps changing", async () => {
	const c = clock(Array.from({ length: 200 }, (_, i) => i * 500));
	assert.equal(await waitIdle(c.count, { sleep: c.sleep, now: c.now }), "timeout");
	assert.equal(c.now(), 10000);
});

/** A tab whose timers wake late: each sleep takes `late` ms of real time whatever was asked. */
test("waitIdle: a late wake-up is quiet by real elapsed time, not by the number of sleeps", async () => {
	let t = 0;
	const sleep = async () => void (t += 60000);
	assert.equal(await waitIdle(() => 0, { sleep, now: () => t }), "quiet");
	assert.equal(t, 60000);
});
test("waitIdle: the limit is real time too", async () => {
	let t = 0, n = 0;
	const sleep = async () => void (t += 6000);
	assert.equal(await waitIdle(() => n++, { sleep, now: () => t }), "timeout");
	assert.equal(t, 12000);
});

test("runPieces: waits for idle before each piece", async () => {
	const calls: string[] = [];
	const r = await runPieces(four.slice(0, 2), {
		waitIdle: async () => void calls.push("idle"),
		download: async (it) => void calls.push(`get ${it.key}`),
		extend: async (it) => (calls.push(`ext ${it.key}`), true),
	});
	assert.deepEqual(calls, ["idle", "get piece-0", "ext piece-0", "idle", "get piece-1", "ext piece-1"]);
	assert.deepEqual(r, { stored: 2 });
});
test("runPieces: stops at the first download failure", async () => {
	const tried: string[] = [];
	const r = await runPieces(four, {
		waitIdle: async () => {},
		download: async (it) => {
			tried.push(it.key);
			if (it.key === "piece-2") throw new Error("SHA-256 mismatch");
		},
		extend: async () => true,
	});
	assert.deepEqual(tried, ["piece-0", "piece-1", "piece-2"]);
	assert.equal(r.stored, 2);
	assert.match(r.stopped!, /piece-2.*SHA-256 mismatch/);
});
test("runPieces: stops when extend refuses", async () => {
	const r = await runPieces(four, { waitIdle: async () => {}, download: async () => {}, extend: async (it) => it.key !== "piece-1" });
	assert.equal(r.stored, 1);
	assert.match(r.stopped!, /piece-1/);
});
test("piecesFor: none without OPFS", () => {
	assert.deepEqual(piecesFor(false, four), []);
	assert.deepEqual(piecesFor(true, four), four);
});
