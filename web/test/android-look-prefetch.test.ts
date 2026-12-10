// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for a look switch's image ranges fetched ahead (src/android-look-prefetch.ts): a night mode the page sends
// (NightMode.ask "sent") fetches that look's ranges (src/android-look-ranges.ts) in the list's order, eight at a time;
// an ask that switches nothing fetches none; ranges the disk holds count as here; a look is fetched once per machine;
// a stop (the machine ended) starts no more; a list of another image fetches nothing; and the lists' shape.
//
//   node --test web/test/android-look-prefetch.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { NightMode, type Night } from "../src/android-manifest.ts";
import { LOOK_RANGES } from "../src/android-look-ranges.ts";
import { AT_ONCE, LookPrefetch, type LookPrefetchOutcome } from "../src/android-look-prefetch.ts";

const DARK: Night = { mode: "yes", why: "the page's Theme" }, LIGHT: Night = { mode: "no", why: "the page's Theme" };
const tick = () => new Promise<void>((r) => setImmediate(r));
const ends = (list: ReadonlyArray<readonly [number, number]>) => list.map(([o, n]) => [o, o + n] as [number, number]);

/** The disk's fetch: each call waits until released (all, or one by one); `inFlight` and `most` count calls not settled. */
function fakeDisk(answer: (start: number, end: number) => number | Error = (s, e) => e - s) {
	const calls: Array<[number, number]> = [], waiting: Array<() => void> = [];
	let inFlight = 0, most = 0;
	const fetch = (start: number, end: number) => {
		calls.push([start, end]);
		most = Math.max(most, ++inFlight);
		return new Promise<number>((resolve, reject) => {
			waiting.push(() => {
				inFlight--;
				const a = answer(start, end);
				if (a instanceof Error) reject(a);
				else resolve(a);
			});
		});
	};
	const releaseOne = () => waiting.shift()?.();
	const releaseAll = async () => {
		while (waiting.length) {
			while (waiting.length) waiting.shift()!();
			await tick();
		}
	};
	return { calls, fetch, releaseOne, releaseAll, inFlight: () => inFlight, most: () => most };
}

function setup(disk = fakeDisk(), image = LOOK_RANGES.sha256) {
	const stop = new AbortController(), lines: string[] = [];
	const p = new LookPrefetch({ image, lists: LOOK_RANGES, fetch: disk.fetch, signal: stop.signal, status: (l) => lines.push(l) });
	// The light set: Android's night mode is no.
	const night = new NightMode(async () => "", "no");
	return { disk, stop, lines, p, night };
}

test("a Theme ask that switches Android fetches that look's ranges in the list's order, eight at a time", async () => {
	const { disk, lines, p, night } = setup();
	assert.equal(AT_ONCE, 8);
	const a = night.ask(DARK);
	assert.equal(a.kind, "sent");
	const run = p.asked(a);
	assert.ok(run);
	await tick();
	assert.equal(disk.calls.length, 8);
	assert.deepEqual(disk.calls, ends(LOOK_RANGES.dark).slice(0, 8));
	disk.releaseOne();
	await tick();
	assert.equal(disk.calls.length, 9);
	assert.equal(disk.inFlight(), 8);
	await disk.releaseAll();
	const o = await run;
	assert.deepEqual(disk.calls, ends(LOOK_RANGES.dark));
	assert.equal(disk.most(), 8);
	const bytes = LOOK_RANGES.dark.reduce((n, [, b]) => n + b, 0);
	assert.deepEqual({ ...o, ms: 0 }, { look: "dark", ranges: LOOK_RANGES.dark.length, done: LOOK_RANGES.dark.length, here: 0, bytes, ms: 0 } satisfies LookPrefetchOutcome);
	assert.match(lines.at(-1)!, new RegExp(`^dark: ${LOOK_RANGES.dark.length} of ${LOOK_RANGES.dark.length} ranges in \\d+\\.\\d s \\(${(bytes / 1048576).toFixed(1)} MiB fetched, 0 already in the browser\\)$`));
	assert.match(lines[0]!, new RegExp(`^dark: 0 of ${LOOK_RANGES.dark.length} ranges`));
});

test("the light look's ask fetches the light list", async () => {
	const disk = fakeDisk();
	const stop = new AbortController();
	const p = new LookPrefetch({ image: LOOK_RANGES.sha256, lists: LOOK_RANGES, fetch: disk.fetch, signal: stop.signal, status: () => {} });
	const night = new NightMode(async () => "", "yes");
	const run = p.asked(night.ask(LIGHT));
	await tick();
	await disk.releaseAll();
	assert.equal((await run)?.look, "light");
	assert.deepEqual(disk.calls, ends(LOOK_RANGES.light));
});

test("an ask that switches nothing fetches nothing: Android has the look, a Save holds it, or no scheme is named", async () => {
	const { disk, lines, p, night } = setup();
	assert.equal(p.asked(night.ask(LIGHT)), null);   // kept: the light set is light
	assert.equal(p.asked(night.ask(null)), null);   // none
	void night.hold();
	assert.equal(p.asked(night.ask(DARK)), null);   // held while a Save runs
	await tick();
	assert.deepEqual(disk.calls, []);
	assert.deepEqual(lines, []);
});

test("ranges the disk holds already count as here, and a look is fetched once per machine", async () => {
	// The disk's answer: 0 bytes for a range whose chunks it holds (the front, the stored pieces, an earlier fetch).
	const held = new Set(ends(LOOK_RANGES.dark).slice(0, 5).map(([s]) => s));
	const { disk, lines, p, night } = setup(fakeDisk((s, e) => (held.has(s) ? 0 : e - s)));
	const first = p.asked(night.ask(DARK));
	await tick();
	await disk.releaseAll();
	const o = await first;
	assert.equal(o?.here, 5);
	assert.equal(o?.done, LOOK_RANGES.dark.length);
	assert.match(lines.at(-1)!, /, 5 already in the browser\)$/);
	// Dark, light, dark: the second dark ask fetches nothing more.
	const light = p.asked(night.ask(LIGHT));
	assert.ok(light);
	await tick();
	await disk.releaseAll();
	await light;
	const n = disk.calls.length;
	assert.equal(p.asked(night.ask(DARK)), null);
	assert.equal(p.asked(night.ask(DARK)), null);   // kept
	await tick();
	assert.equal(disk.calls.length, n);
});

test("a stop (the machine ended) starts no more ranges, and none after it", async () => {
	const { disk, lines, stop, p, night } = setup();
	const run = p.asked(night.ask(DARK));
	await tick();
	assert.equal(disk.calls.length, 8);
	disk.releaseOne();
	await tick();
	stop.abort();
	const o = await run;
	assert.equal(o?.stopped, "the machine ended");
	assert.equal(o?.done, 1);
	await disk.releaseAll();
	assert.equal(disk.calls.length, 9);
	assert.match(lines.at(-1)!, /^dark: stopped after 1 of \d+ ranges \(the machine ended\)/);
	assert.equal(p.asked(night.ask(LIGHT)), null);
	await tick();
	assert.equal(disk.calls.length, 9);
});

test("a range that fails starts no more: Android reads the rest on demand", async () => {
	const bad = LOOK_RANGES.dark[0]![0];
	const { disk, lines, p, night } = setup(fakeDisk((s, e) => (s === bad ? new Error("range: HTTP 429") : e - s)));
	const run = p.asked(night.ask(DARK));
	await tick();
	disk.releaseOne();
	await tick();
	await disk.releaseAll();
	const o = await run;
	assert.equal(o?.stopped, "range: HTTP 429");
	assert.equal(disk.calls.length, 8);
	assert.equal(o?.done, 7);
	assert.match(lines.at(-1)!, /^dark: stopped after 7 of \d+ ranges \(range: HTTP 429\); Android reads the rest on demand$/);
});

test("lists of another image fetch nothing, and say so", async () => {
	const { disk, lines, p, night } = setup(fakeDisk(), "f".repeat(64));
	assert.equal(p.asked(night.ask(DARK)), null);
	await tick();
	assert.deepEqual(disk.calls, []);
	assert.deepEqual(lines, ["none: its range lists are of another image than the one this page serves"]);
});

test("the lists: whole 256 KiB chunks, 4 MiB at most a range (the disk's largest request), no chunk twice", () => {
	const CS = 256 * 1024;
	for (const look of ["dark", "light"] as const) {
		const seen = new Set<number>();
		for (const [o, n] of LOOK_RANGES[look]) {
			assert.ok(o % CS === 0 && n % CS === 0 && n > 0 && n <= 16 * CS, `${look} [${o}, ${n}]`);
			for (let c = o / CS; c < (o + n) / CS; c++) {
				assert.ok(!seen.has(c), `${look}: chunk ${c} twice`);
				seen.add(c);
			}
		}
	}
	assert.match(LOOK_RANGES.sha256, /^[0-9a-f]{64}$/);
});
