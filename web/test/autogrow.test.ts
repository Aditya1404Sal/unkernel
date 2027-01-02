// SPDX-License-Identifier: MIT
// Copyright (C) 2027 Pooya Parsa <pooya@pi0.io>
// Growing the data disk by itself (src/autogrow.ts) on a stand-in machine.
//
//   node --test web/test/autogrow.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { AutoGrow, fullMark, lowMark, nextSize, type AutoGrowDeps } from "../src/autogrow.ts";

const GiB = 1073741824;

function machine(over: Partial<AutoGrowDeps> = {}) {
	const m = { t: 0, gib: 4, used: 0, written: 0, cap: 100, ready: true, dfs: 0, grown: [] as number[], limits: 0, log: [] as string[] };
	const g = new AutoGrow({
		now: () => m.t, ready: () => m.ready, written: () => m.written,
		df: async () => { m.dfs++; return { size: m.gib * GiB, free: m.gib * GiB - m.used }; },
		limits: async () => ({ gib: m.gib, cap: m.cap }),
		grow: async (n) => { m.grown.push(n); m.gib = n; return true; },
		full: () => { m.limits++; }, log: (s) => { m.log.push(s); }, ...over,
	});
	const tick = async (bytes = 0, ms = 500) => { m.t += ms; m.written += bytes; m.used += bytes; await g.tick(); };
	return { m, tick };
}

test("sizes: half more, at least 4 GiB, at most the cap; the low mark", () => {
	assert.deepEqual([nextSize(4, 100), nextSize(20, 100), nextSize(20, 25.9), nextSize(20, 20), nextSize(20, 5), nextSize(8, Infinity)], [8, 30, 25, null, null, 12]);
	assert.deepEqual([lowMark(4 * GiB), lowMark(20 * GiB), lowMark(1000 * GiB)], [1.5 * GiB, 3 * GiB, 8 * GiB]);
	assert.deepEqual([fullMark(4 * GiB), fullMark(10 * GiB), fullMark(1000 * GiB)], [GiB / 2, GiB, 2 * GiB]);
});

test("an idle guest is asked once; little writes do not ask again", async () => {
	const { m, tick } = machine();
	for (let i = 0; i < 100; i++) await tick(1000);
	assert.equal(m.dfs, 1);
	assert.deepEqual(m.grown, []);
});

test("grows before it is full, and again while a fast writer goes on", async () => {
	const { m, tick } = machine();
	for (let i = 0; i < 40; i++) {
		await tick(GiB / 2);
		assert.ok(m.used < m.gib * GiB, `full at ${m.gib} GiB`);
	}
	assert.ok(m.grown.length >= 4 && m.gib <= 60, `${m.grown}`);
});

test("a writer whose data is still in the page cache: the host's count is 1 GiB behind", async () => {
	const { m, tick } = machine();
	let sent = 0;
	for (let i = 0; i < 20; i++) {
		sent += GiB / 2;
		const count = Math.max(0, sent - GiB) - m.written;
		m.used = sent - count; // tick() adds it
		await tick(count);
		assert.ok(m.used < m.gib * GiB, `full at ${m.gib} GiB`);
	}
	assert.ok(m.grown.length >= 2);
});

test("a slow writer is not asked at every tick, and grows only below the low mark", async () => {
	const { m, tick } = machine();
	for (let i = 0; i < 400; i++) await tick(5 << 20); // 10 MiB/s, 2 GiB in all
	assert.ok(m.dfs <= 41, `${m.dfs}`);
	assert.deepEqual(m.grown, []);
	for (let i = 0; i < 200; i++) await tick(5 << 20);
	assert.deepEqual(m.grown, [8]);
});

test("space taken without writing it (fallocate) is seen at the next recheck", async () => {
	const { m, tick } = machine();
	await tick();
	m.used = 3.5 * GiB;
	await tick(2 << 20);
	assert.deepEqual(m.grown, []);
	await tick(2 << 20, 5000);
	assert.deepEqual(m.grown, [8]);
});

test("at the quota's limit: says so once, asks once a minute, and grows once there is room", async () => {
	const { m, tick } = machine();
	m.cap = 4;
	m.used = 3 * GiB;
	await tick(1 << 20);
	assert.equal(m.limits, 0, "1 GiB free is not almost full");
	m.used = 3.6 * GiB;
	for (let i = 0; i < 160; i++) await tick(1 << 20);
	assert.equal(m.limits, 1);
	assert.ok(m.dfs <= 5, `${m.dfs}`);
	m.cap = 6;
	await tick(1 << 20, 60000);
	assert.deepEqual(m.grown, [6]);
});

test("a kernel that cannot is not asked again; a failure is tried again after a minute; not while suspended", async () => {
	let asked = 0;
	const a = machine({ grow: async () => { asked++; return false; } });
	a.m.used = 3.5 * GiB;
	for (let i = 0; i < 100; i++) await a.tick(1 << 20);
	assert.equal(asked, 1);
	let tries = 0;
	const b = machine({ grow: async () => { tries++; throw new Error("no"); } });
	b.m.used = 3.5 * GiB;
	for (let i = 0; i < 29; i++) await b.tick(1 << 20);
	assert.equal(tries, 1);
	await b.tick(1 << 20, 60000);
	assert.equal(tries, 2);
	const c = machine();
	c.m.used = 3.5 * GiB;
	c.m.ready = false;
	await c.tick(1 << 20);
	assert.equal(c.m.dfs, 0);
});

test("writing over the same file with little room does not ask at every tick", async () => {
	const { m, tick } = machine();
	m.used = 2.45 * GiB;
	for (let i = 0; i < 1200; i++) { // 50 MB/s for 10 minutes, no space taken
		m.used -= 25 << 20;
		await tick(25 << 20);
	}
	assert.ok(m.dfs <= 121, `${m.dfs}`);
	assert.deepEqual(m.grown, []);
});

test("ticks a minute apart (a hidden tab on the page's thread): a steady 30 MB/s is kept ahead of", async () => {
	const { m, tick } = machine();
	m.used = 1 * GiB;
	for (let i = 0; i < 10; i++) {
		await tick(1.67 * GiB, 60000);
		assert.ok(m.used < m.gib * GiB, `full at ${m.gib} GiB`);
	}
});

test("a disk larger than its file system (the guest's half of a grow failed): only that half, once", async () => {
	const at: number[] = [];
	const d = { size: 4 * GiB, n: 0 };
	const g = new AutoGrow({ now: () => d.n * 500, ready: () => true, written: () => d.n << 21, df: async () => ({ size: d.size, free: GiB }),
		limits: async () => ({ gib: 8, cap: 8 }), grow: async (n) => { at.push(n); return true; }, full: () => {}, log: () => {} });
	for (; d.n < 20; d.n++) await g.tick();
	assert.deepEqual(at, [8]);
});
