// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for a look switch's image ranges fetched ahead (src/android-look-prefetch.ts): a night mode the page sends
// (NightMode.ask "sent") fetches that look's ranges (src/android-look-ranges.ts, the image's data file) in the list's
// order, eight at a time; an ask that switches nothing fetches none; ranges the disk holds count as here; a look is
// fetched once per machine; a stop (the machine ended) starts no more; an image with no data file fetches nothing; a
// partial list says so; a switch Android begins itself (the look service's begin line) fetches too, once with the
// page's; and the data files' shape, each list complete (recorded cold).
//
//   node --test web/test/android-look-prefetch.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { NightMode, lookLine, type Night } from "../src/android-manifest.ts";
import { LOOK_RANGES, lookRangesFor, withFront, type LookRanges } from "../src/android-look-ranges.ts";
import { readFileSync } from "node:fs";
import { AT_ONCE, LookPrefetch, lanesFor, type LookPrefetchOutcome } from "../src/android-look-prefetch.ts";

const DARK: Night = { mode: "yes", why: "the page's Theme" }, LIGHT: Night = { mode: "no", why: "the page's Theme" };
const tick = () => new Promise<void>((r) => setImmediate(r));
const ends = (list: ReadonlyArray<readonly [number, number]>) => list.map(([o, n]) => [o, o + n] as [number, number]);
/** The served image's ranges (its data file), and its two lists as fetched (each with its front ranges spread over it). */
const IMG = LOOK_RANGES[0]!, DARK_LIST = withFront(IMG.dark), LIGHT_LIST = withFront(IMG.light);

/** The page's applyNight: Android's mode as the page knew it, the ask, then the prefetch's. */
const askOf = (p: LookPrefetch, night: NightMode, want: Night | null) => {
	const was = night.android;
	return p.asked(night.ask(want), was);
};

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

function setup(disk = fakeDisk(), lists: LookRanges | null = lookRangesFor(IMG.sha256)) {
	const stop = new AbortController(), lines: string[] = [];
	const p = new LookPrefetch({ lists, fetch: disk.fetch, signal: stop.signal, status: (l) => lines.push(l) });
	// The light set: Android's night mode is no.
	const night = new NightMode(async () => "", "no");
	return { disk, stop, lines, p, night };
}

test("a Theme ask that switches Android fetches that look's ranges in the list's order, eight at a time", async () => {
	const { disk, lines, p, night } = setup();
	assert.equal(AT_ONCE, 8);
	const a = night.ask(DARK);
	assert.equal(a.kind, "sent");
	const run = p.asked(a, "no");
	assert.ok(run);
	await tick();
	assert.equal(disk.calls.length, 8);
	assert.deepEqual(disk.calls, ends(DARK_LIST).slice(0, 8));
	disk.releaseOne();
	await tick();
	assert.equal(disk.calls.length, 9);
	assert.equal(disk.inFlight(), 8);
	await disk.releaseAll();
	const o = await run;
	assert.deepEqual(disk.calls, ends(DARK_LIST));
	assert.equal(disk.most(), 8);
	const bytes = DARK_LIST.reduce((n, [, b]) => n + b, 0), n = DARK_LIST.length, partial = IMG.dark.partial;
	assert.deepEqual({ ...o, ms: 0 }, { look: "dark", ranges: n, partial, done: n, here: 0, failed: 0, bytes, ms: 0 } satisfies LookPrefetchOutcome);
	const tail = partial ? ", a partial list" : "";
	assert.match(lines.at(-1)!, new RegExp(`^dark: ${n} of ${n} ranges in \\d+\\.\\d s \\(${(bytes / 1048576).toFixed(1)} MiB fetched, 0 needed no request${tail}\\)$`));
	assert.match(lines[0]!, new RegExp(`^dark: 0 of ${n} ranges`));
});

test("the light look's ask fetches the light list", async () => {
	const disk = fakeDisk();
	const stop = new AbortController();
	const p = new LookPrefetch({ lists: IMG, fetch: disk.fetch, signal: stop.signal, status: () => {} });
	const night = new NightMode(async () => "", "yes");
	const run = askOf(p, night, LIGHT);
	await tick();
	await disk.releaseAll();
	assert.equal((await run)?.look, "light");
	assert.deepEqual(disk.calls, ends(LIGHT_LIST));
});

test("an ask that switches nothing fetches nothing: Android has the look, a Save holds it, or no scheme is named", async () => {
	const { disk, lines, p, night } = setup();
	assert.equal(askOf(p, night, LIGHT), null);   // kept: the light set is light
	assert.equal(askOf(p, night, null), null);   // none
	void night.hold();
	assert.equal(askOf(p, night, DARK), null);   // held while a Save runs
	await tick();
	assert.deepEqual(disk.calls, []);
	assert.deepEqual(lines, []);
});

test("ranges the disk holds already count as here, and a look is fetched once per machine", async () => {
	// The disk's answer: 0 bytes for a range whose chunks it holds (the front, the stored pieces, an earlier fetch).
	const held = new Set(ends(DARK_LIST).slice(0, 5).map(([s]) => s));
	const { disk, lines, p, night } = setup(fakeDisk((s, e) => (held.has(s) ? 0 : e - s)));
	const first = askOf(p, night, DARK);
	await tick();
	await disk.releaseAll();
	const o = await first;
	assert.equal(o?.here, 5);
	assert.equal(o?.done, DARK_LIST.length);
	assert.match(lines.at(-1)!, /, 5 needed no request(, a partial list)?\)$/);
	// Dark, light, dark: the second dark ask fetches nothing more.
	const light = askOf(p, night, LIGHT);
	assert.ok(light);
	await tick();
	await disk.releaseAll();
	await light;
	const n = disk.calls.length;
	assert.equal(askOf(p, night, DARK), null);
	assert.equal(askOf(p, night, DARK), null);   // kept
	await tick();
	assert.equal(disk.calls.length, n);
});

test("a stop (the machine ended) starts no more ranges, and none after it", async () => {
	const { disk, lines, stop, p, night } = setup();
	const run = askOf(p, night, DARK);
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
	assert.equal(askOf(p, night, LIGHT), null);
	await tick();
	assert.equal(disk.calls.length, 9);
});

test("a refused range (HTTP 429, the daily limit) starts no more: Android reads the rest on demand", async () => {
	const bad = DARK_LIST[0]![0];
	const { disk, lines, p, night } = setup(fakeDisk((s, e) => (s === bad ? new Error("range: HTTP 429") : e - s)));
	const run = askOf(p, night, DARK);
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

test("a switch Android begins itself (the look service's begin line) fetches that look's list, eight at a time", async () => {
	const { disk, p } = setup();
	const run = p.begun(lookLine("[  403.86] kwlook: dark")!);
	assert.ok(run);
	await tick();
	assert.deepEqual(disk.calls, ends(DARK_LIST).slice(0, 8));
	await disk.releaseAll();
	assert.equal((await run)?.done, DARK_LIST.length);
	assert.deepEqual(disk.calls, ends(DARK_LIST));
	assert.equal(disk.most(), 8);
});

test("a look-service line of a look in place starts nothing", async () => {
	const { disk, lines, p } = setup();
	assert.equal(p.begun(lookLine("kwlook: dark set in 9 s")!), null);
	assert.equal(p.begun(lookLine("unkwatch: look light")!), null);
	await tick();
	assert.deepEqual(disk.calls, []);
	assert.deepEqual(lines, []);
});

test("the page's send and Android's begin line of one look start it once, either first", async () => {
	const a = setup();
	assert.ok(askOf(a.p, a.night, DARK));
	assert.equal(a.p.begun(lookLine("kwlook: dark")!), null);
	await tick();
	await a.disk.releaseAll();
	assert.equal(a.disk.calls.length, DARK_LIST.length);
	const b = setup();
	assert.ok(b.p.begun(lookLine("kwlook: dark")!));
	assert.equal(askOf(b.p, b.night, DARK), null);
	await tick();
	await b.disk.releaseAll();
	assert.equal(b.disk.calls.length, DARK_LIST.length);
});

test("a begin line after the machine ended starts nothing", async () => {
	const { disk, stop, p } = setup();
	stop.abort();
	assert.equal(p.begun(lookLine("kwlook: light")!), null);
	await tick();
	assert.deepEqual(disk.calls, []);
});

test("a fresh boot's look lines start nothing: the first look and its settings line are not a switch", async () => {
	const { disk, lines, p } = setup();
	for (const l of ["[   40.1] kwlook: dark, the first look", "[   41.0] kwlook: dark: its settings at 40.9 s, its icons at 95.2 s after the boot", "[   95.3] kwlook: dark set in 55 s",
		"[  130.0] kwlook: light: the wallpaper was not set (failed), again in 30 s"])
		assert.equal(p.begun(lookLine(l)!), null, l);
	await tick();
	assert.deepEqual(disk.calls, []);
	assert.deepEqual(lines, []);
});

test("an ask starts nothing when the page did not know Android's mode (a fresh boot, a manifest with no look)", async () => {
	const { disk, p } = setup();
	const night = new NightMode(async () => "", null);
	const a = night.ask(DARK);
	assert.equal(a.kind, "sent");
	assert.equal(p.asked(a, null), null);
	await tick();
	assert.deepEqual(disk.calls, []);
});

test("an ask that sends the mode Android has (while Android switches itself) starts nothing", async () => {
	const { disk, p } = setup();
	const night = new NightMode(async () => "", "yes");
	night.seen(lookLine("kwlook: light")!);   // Android begins a switch itself; the page's next ask sends
	const was = night.android;
	const a = night.ask(DARK);
	assert.equal(a.kind, "sent");
	assert.equal(p.asked(a, was), null);
	await tick();
	assert.deepEqual(disk.calls, []);
});

test("both looks share eight lanes: the second look's ranges wait for a free one", async () => {
	const { disk, lines, p, night } = setup();
	const dark = askOf(p, night, DARK);
	await tick();
	assert.equal(disk.calls.length, 8);
	const light = askOf(p, night, LIGHT);   // Android's mode is yes now: a switch back
	assert.ok(dark && light);
	await tick();
	assert.equal(disk.calls.length, 8);
	disk.releaseOne();
	await tick();
	assert.equal(disk.calls.length, 9);
	assert.equal(disk.inFlight(), 8);
	// One status line names both looks.
	assert.match(lines.at(-1)!, /^dark: \d+ of \d+ ranges .*; light: \d+ of \d+ ranges/);
	await disk.releaseAll();
	await Promise.all([dark, light]);
	assert.equal(disk.most(), 8);
	assert.equal(disk.calls.length, DARK_LIST.length + LIGHT_LIST.length);
});

test("a look's ranges stop once that look is in place (its set-in line), without waiting for those in flight", async () => {
	const { disk, lines, p, night } = setup();
	const run = askOf(p, night, DARK);
	await tick();
	disk.releaseOne();
	await tick();
	assert.equal(disk.calls.length, 9);
	p.placed(lookLine("[  455.6] kwlook: dark set in 51 s")!);
	const o = await run;
	assert.equal(o?.stopped, "its look is in place");
	assert.equal(o?.done, 1);
	await disk.releaseAll();
	assert.equal(disk.calls.length, 9);
	assert.match(lines.at(-1)!, /^dark: in place after 1 of \d+ ranges in \d+\.\d s \(/);
	// The other look's line, and a line of a look not in place, stop nothing.
	const b = setup();
	const r2 = askOf(b.p, b.night, DARK);
	b.p.placed(lookLine("unkwatch: look light")!);
	b.p.placed(lookLine("kwlook: dark")!);
	await tick();
	await b.disk.releaseAll();
	assert.equal((await r2)?.stopped, undefined);
	assert.equal(b.disk.calls.length, DARK_LIST.length);
});

test("a range that fails is skipped and the rest go on; sixteen failures in a row stop the rest", async () => {
	const bad = new Set(DARK_LIST.slice(0, 2).map(([o]) => o));
	const { disk, lines, p, night } = setup(fakeDisk((s, e) => (bad.has(s) ? new Error("range: HTTP 500") : e - s)));
	const run = askOf(p, night, DARK);
	await tick();
	await disk.releaseAll();
	const o = await run;
	assert.equal(o?.stopped, undefined);
	assert.equal(o?.failed, 2);
	assert.equal(o?.done, DARK_LIST.length - 2);
	assert.equal(disk.calls.length, DARK_LIST.length);
	assert.match(lines.at(-1)!, /, 2 failed(, a partial list)?\)$/);
	const all = setup(fakeDisk(() => new Error("range: Failed to fetch")));
	const r2 = askOf(all.p, all.night, DARK);
	await tick();
	await all.disk.releaseAll();
	const o2 = await r2;
	// The sixteenth failure in a row starts no more; the ranges the other lanes had begun end as they do.
	assert.match(o2?.stopped ?? "", /^16 ranges failed in a row \(the last: range: Failed to fetch\)$/);
	assert.ok(all.disk.calls.length <= 16 + 7, `${all.disk.calls.length} calls`);
	assert.equal(o2?.failed, all.disk.calls.length);
});

test("a range that needed no request (its front is stored) is neither a success nor a failure in a row", async () => {
	// Every request fails; every third range needs none (0 bytes): the sixteenth failure still stops the look.
	const free = new Set(DARK_LIST.filter((_, i) => i % 3 === 2).map(([o]) => o));
	assert.ok(DARK_LIST.length >= 40, `${DARK_LIST.length} ranges`);
	const { disk, p, night } = setup(fakeDisk((s) => (free.has(s) ? 0 : new Error("range: Failed to fetch"))));
	const run = askOf(p, night, DARK);
	await tick();
	// One range at a time, in the order asked.
	while (disk.inFlight() > 0) {
		disk.releaseOne();
		await tick();
	}
	const o = await run;
	assert.match(o?.stopped ?? "", /^16 ranges failed in a row /);
	// The ranges the other lanes had begun end as they do.
	assert.ok((o?.failed ?? 0) >= 16 && (o?.failed ?? 0) <= 16 + 7, `${o?.failed} failed`);
});

test("one dropped connection (every range in flight fails at once) does not stop a look's ranges", async () => {
	const first = new Set(DARK_LIST.slice(0, AT_ONCE).map(([o]) => o));
	const { disk, p, night } = setup(fakeDisk((s, e) => (first.has(s) ? new Error("range: Failed to fetch") : e - s)));
	const run = askOf(p, night, DARK);
	await tick();
	assert.equal(disk.inFlight(), AT_ONCE);
	await disk.releaseAll();
	const o = await run;
	assert.equal(o?.stopped, undefined);
	assert.equal(o?.failed, AT_ONCE);
	assert.equal(o?.done, DARK_LIST.length - AT_ONCE);
	assert.equal(disk.calls.length, DARK_LIST.length);
});

test("a range that comes in resets the failures in a row", async () => {
	// 15 fail, one comes in, 15 fail again: 30 failures, never 16 in a row.
	const bad = new Set([...DARK_LIST.slice(0, 15), ...DARK_LIST.slice(16, 31)].map(([o]) => o));
	const disk = fakeDisk((s, e) => (bad.has(s) ? new Error("range: Failed to fetch") : e - s));
	const { p, night } = setup(disk);
	const run = askOf(p, night, DARK);
	await tick();
	// One range at a time, in the order asked, so the failures in a row are those of the list's order.
	while (disk.inFlight() > 0) {
		disk.releaseOne();
		await tick();
	}
	const o = await run;
	assert.equal(o?.stopped, undefined);
	assert.equal(o?.failed, 30);
	assert.equal(o?.done, DARK_LIST.length - 30);
	assert.equal(disk.calls.length, DARK_LIST.length);
});

test("lanesFor: four lanes over HTTP/1.1 (six connections a host), eight otherwise", () => {
	assert.equal(lanesFor("http/1.1"), 4);
	assert.equal(lanesFor("http/1.0"), 4);
	assert.equal(lanesFor("h2"), 8);
	assert.equal(lanesFor("h3"), 8);
	assert.equal(lanesFor(""), 8);
});

test("android.ts: a prefetch per running machine, the ask with the mode the page knew, and the look lines that start and stop it", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(src, /function running\(vm: WorkerKernel, s: Served, from: Restored \| undefined\) \{[^]*?\n\tprefetchFor\(vm, s\);/);
	assert.match(src, /lists: lookRangesFor\(s\.distro\.sha256\)/);
	assert.match(src, /const lanes = lanesFor\(nav\?\.nextHopProtocol \?\? ""\);[^]{0,300}atOnce: lanes,/);
	assert.match(src, /was = night\.android;\n\tconst a = night\.ask\(want\);[^]{0,300}lookPrefetch\.p\.asked\(a, was\)/);
	assert.match(src, /night\.seen\(seen\);[^]{0,400}lookPrefetch\?\.p\.begun\(seen\)[^]{0,200}lookPrefetch\?\.p\.placed\(seen\)/);
});

test("an image with no data file fetches nothing, and says so", async () => {
	const { disk, lines, p, night } = setup(fakeDisk(), lookRangesFor("f".repeat(64)));
	assert.equal(askOf(p, night, DARK), null);
	await tick();
	assert.deepEqual(disk.calls, []);
	assert.deepEqual(lines, ["none: no ranges were made for the image this page serves"]);
});

test("a partial list (no cold switch recorded) says so in its line and its outcome", async () => {
	const CS = 256 * 1024;
	const lists: LookRanges = { image: "x.erofs", sha256: "e".repeat(64), dark: { partial: false, ranges: [[CS, CS]] }, light: { partial: true, ranges: [[2 * CS, CS], [4 * CS, 2 * CS]] } };
	const disk = fakeDisk(), lines: string[] = [];
	const p = new LookPrefetch({ lists, fetch: disk.fetch, signal: new AbortController().signal, status: (l) => lines.push(l) });
	const run = askOf(p, new NightMode(async () => "", "yes"), LIGHT);
	await tick();
	await disk.releaseAll();
	assert.equal((await run)?.partial, true);
	assert.deepEqual(disk.calls, [[2 * CS, 3 * CS], [4 * CS, 6 * CS]]);
	assert.match(lines.at(-1)!, /^light: 2 of 2 ranges in \d+\.\d s \(0\.8 MiB fetched, 0 needed no request, a partial list\)$/);
});

test("a look's front ranges (a received phone: no image front stored) are fetched with its list, spread over it in proportion", async () => {
	const CS = 256 * 1024, F = 64 * CS;
	const lists: LookRanges = {
		image: "x.erofs", sha256: "f".repeat(64), frontBytes: F,
		dark: { partial: false, ranges: [[F, CS], [F + 2 * CS, CS], [F + 4 * CS, CS], [F + 6 * CS, CS]], front: [[2 * CS, CS], [8 * CS, 2 * CS]] },
		light: { partial: false, ranges: [[F + 8 * CS, CS]] },
	};
	const order = [[F, F + CS], [2 * CS, 3 * CS], [F + 2 * CS, F + 3 * CS], [F + 4 * CS, F + 5 * CS], [8 * CS, 10 * CS], [F + 6 * CS, F + 7 * CS]];
	assert.deepEqual(ends(withFront(lists.dark)), order);
	// A received phone: the disk has no front, so every range is a request.
	const recv = fakeDisk();
	const p = new LookPrefetch({ lists, fetch: recv.fetch, signal: new AbortController().signal, status: () => {} });
	const run = askOf(p, new NightMode(async () => "", "no"), DARK);
	await tick();
	await recv.releaseAll();
	const o = await run;
	assert.deepEqual(recv.calls, order);
	assert.deepEqual({ ranges: o?.ranges, done: o?.done, here: o?.here, bytes: o?.bytes }, { ranges: 6, done: 6, here: 0, bytes: 7 * CS });
	// A set visit: the disk holds its front, so the front ranges bring nothing and need no request.
	const set = fakeDisk((s, e) => (e <= F ? 0 : e - s));
	const q = new LookPrefetch({ lists, fetch: set.fetch, signal: new AbortController().signal, status: () => {} });
	const run2 = askOf(q, new NightMode(async () => "", "no"), DARK);
	await tick();
	await set.releaseAll();
	const o2 = await run2;
	assert.deepEqual({ done: o2?.done, here: o2?.here, bytes: o2?.bytes }, { done: 6, here: 2, bytes: 4 * CS });
	// A list with no front ranges is fetched as it is.
	assert.deepEqual(withFront(lists.light), lists.light.ranges);
});

test("the data files: one per served image, found by its SHA-256; both lists complete; whole 256 KiB chunks, 4 MiB at most a range, no chunk twice", () => {
	const CS = 256 * 1024;
	assert.equal(new Set(LOOK_RANGES.map((l) => l.sha256)).size, LOOK_RANGES.length);
	for (const l of LOOK_RANGES) {
		assert.match(l.sha256, /^[0-9a-f]{64}$/);
		// The served file's name carries the first 16 hex digits of its SHA-256.
		assert.equal(l.image, `android-${l.sha256.slice(0, 16)}.erofs`);
		assert.equal(lookRangesFor(l.sha256), l);
		// The lists hold reads past the image front; a look's front list, reads inside it (a received phone's).
		assert.ok(Number.isInteger(l.frontBytes) && l.frontBytes! % CS === 0, `${l.image}: frontBytes ${l.frontBytes}`);
		for (const look of ["dark", "light"] as const) {
			const seen = new Set<number>();
			assert.ok(l[look].ranges.length > 0, `${l.image} ${look}: no ranges`);
			// Each list was recorded cold (nothing of the image stored), so none is partial.
			assert.equal(l[look].partial, false, `${l.image} ${look}: a partial list`);
			assert.ok((l[look].front ?? []).length > 0, `${l.image} ${look}: no front ranges`);
			for (const [part, list] of [["ranges", l[look].ranges], ["front", l[look].front ?? []]] as const) {
				for (const [o, n] of list) {
					assert.ok(o % CS === 0 && n % CS === 0 && n > 0 && n <= 16 * CS, `${l.image} ${look} ${part} [${o}, ${n}]`);
					assert.ok(part === "ranges" ? o >= l.frontBytes! : o + n <= l.frontBytes!, `${l.image} ${look} ${part} [${o}, ${n}]: on the wrong side of the front`);
					for (let c = o / CS; c < (o + n) / CS; c++) {
						assert.ok(!seen.has(c), `${l.image} ${look}: chunk ${c} twice`);
						seen.add(c);
					}
				}
			}
		}
	}
});
