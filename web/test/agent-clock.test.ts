// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the clock the agent's waits run on (src/agent-clock.ts): the page's, and the one the program's beats pace.
//
//   node --test web/test/agent-clock.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { abortable, clockLimit, pacedClock, pageClock, type AgentClock } from "../src/agent-clock.ts";
import { fakeClock } from "./fake-clock.ts";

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

/** A clock whose time moves only by set(); its sleeps end `late` ms after their time, as a hidden tab's timers do; each one let go is counted. */
function baseClock(late: number) {
	let now = 0;
	const sleeping = new Set<{ at: number; wake(): void }>();
	const h = {
		released: 0,
		get pending() { return sleeping.size; },
		clock: {
			now: () => now,
			sleep: (ms: number, s?: AbortSignal) => new Promise<void>((resolve, reject) => {
				if (s?.aborted) return reject(s.reason);
				const z = { at: now + ms + late, wake: () => { s?.removeEventListener("abort", onAbort); resolve(); } };
				const onAbort = () => { sleeping.delete(z); h.released++; reject(s!.reason); };
				s?.addEventListener("abort", onAbort, { once: true });
				sleeping.add(z);
			}),
		} satisfies AgentClock,
		set(t: number) {
			now = t;
			for (const z of [...sleeping]) if (z.at <= now) { sleeping.delete(z); z.wake(); }
		},
	};
	return h;
}
const turns = async () => { for (let i = 0; i < 10; i++) await new Promise<void>((r) => setImmediate(r)); };

test("clock: a paced sleep ends at the first beat past its deadline, or at its base timer when no beat comes, and rejects on an abort", async () => {
	const b = baseClock(1000);
	const paced = pacedClock(b.clock);
	assert.equal(paced.now(), 0);
	// Beats: the sleep ends at the first one at or past its deadline, and lets go of its base timer.
	let woke: number | null = null;
	const beaten = paced.sleep(100).then(() => (woke = paced.now()));
	b.set(60);
	paced.beat();
	await turns();
	assert.equal(woke, null, "a beat before the deadline");
	b.set(120);
	paced.beat();
	await turns();
	assert.equal(woke, 120, "the first beat past the deadline");
	await beaten;
	assert.deepEqual([b.pending, b.released], [0, 1], "its base timer was let go");
	// No beat: the base timer ends it (here 1 s late).
	woke = null;
	const timed = paced.sleep(100).then(() => (woke = paced.now()));
	b.set(1219);
	await turns();
	assert.equal(woke, null);
	b.set(1220);
	await turns();
	assert.equal(woke, 1220);
	await timed;
	paced.beat();
	assert.equal(b.pending, 0);
	// An abort, before and during: the signal's reason at once, and the base timer let go.
	const why = new Error("stopped");
	const before = new AbortController();
	before.abort(why);
	await assert.rejects(paced.sleep(100, before.signal), (e) => e === why);
	const during = new AbortController();
	const slept = paced.sleep(100, during.signal);
	during.abort(why);
	await assert.rejects(slept, (e) => e === why);
	assert.equal(b.pending, 0, "no base timer left");
	assert.equal(getEventListeners(during.signal, "abort").length, 0);
	// A beat after an abort ends nothing more: a later sleep not yet due goes on.
	let later: string | null = null;
	void paced.sleep(10_000).then(() => (later = "woke"));
	b.set(5000);
	paced.beat();
	await turns();
	assert.deepEqual([later, b.pending], [null, 1], "only the later sleep waits");
	b.set(15_000);
	paced.beat();
	await turns();
	assert.deepEqual([later, b.pending], ["woke", 0]);
});

test("clock: abortable rejects at once on an abort, also one before the call; clockLimit aborts at its time unless let go", async () => {
	const why = new Error("stopped");
	const gone = new AbortController();
	gone.abort(why);
	await assert.rejects(abortable(new Promise(() => {}), gone.signal), (e) => e === why);
	const ac = new AbortController();
	const held = abortable(new Promise(() => {}), ac.signal);
	ac.abort(why);
	await assert.rejects(held, (e) => e === why);
	assert.equal(await abortable(Promise.resolve(7), new AbortController().signal), 7);
	assert.equal(getEventListeners(ac.signal, "abort").length, 0);

	const c = fakeClock();
	const late = new Error("late");
	const l = clockLimit(c.clock, 1000, () => late);
	await c.advance(999);
	assert.equal(l.signal.aborted, false);
	await c.advance(1);
	assert.equal(l.signal.reason, late);
	const outer = new AbortController();
	const both = clockLimit(c.clock, 1000, () => late, outer.signal);
	outer.abort(why);
	assert.equal(both.signal.reason, why);
	const freed = clockLimit(c.clock, 1000, () => late);
	freed.done();
	await c.advance(5000);
	assert.equal(freed.signal.aborted, false);
});
