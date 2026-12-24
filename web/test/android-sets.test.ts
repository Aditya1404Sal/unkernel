// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the visit's set plan (src/android-sets.ts): the sets index, which file a visit fetches (a full set or
// a switch diff from a full set the browser holds), the files the store keeps, and the storage room.
//
//   node --test web/test/android-sets.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { Manifest } from "../src/android-manifest.ts";
import { NotRestored } from "../src/android-manifest.ts";
import {
	SETS_FORMAT, SWITCH_ROOM_MARGIN, parseSets, planSet, plainPlan, setIdOf, setKeep, storageRoom, switchTemp,
	type SetId, type SetsIndex,
} from "../src/android-sets.ts";
import { fileNameOf, type StoreItem } from "../src/wasmdroid-store.ts";

const sha = (c: string) => c.repeat(64);
const PAGE = new URL("https://wasmdroid.dev/");
const SETS = new URL("https://wasmdroid.dev/lineage/v9/sets.json");
const L = "https://wasmdroid.dev/lineage/v9/";

const setJson = (dir: string, full: string, data: string, pages: number) => ({
	manifest: `${dir}/manifest.json`,
	full: { file: `${dir}/full.kwpset`, size: 1000 + pages, sha256: sha(full), pages },
	data: { file: `${dir}/data.kwsparse.gz`, size: 50, sha256: sha(data) },
});

/** A sets index of the four sets and the diffs named `diffs` ("<from>><to>": bytes), in sets.json's shape. */
function index(diffs: Record<string, number> = { "1080-4>1080-8": 300, "1440-4>1080-8": 200, "1080-8>1080-4": 310 }) {
	return {
		format: SETS_FORMAT,
		sets: {
			"1080-4": setJson("1080/light", "a", "5", 100),
			"1080-8": setJson("1080/light-8", "b", "6", 110),
			"1440-4": setJson("1440/light", "c", "7", 120),
			"1440-8": setJson("1440/light-8", "d", "8", 130),
		},
		diffs: Object.entries(diffs).map(([pair, size], i) => {
			const [from, to] = pair.split(">");
			return { from, to, file: `diff/${from}-${to}.kwpset`, size, sha256: sha(String(i + 1)) };
		}),
	};
}

/** `json` changed by `edit`, parsed. */
const parsedWith = (edit: (j: ReturnType<typeof index> & Record<string, unknown>) => void) => {
	const j = structuredClone(index()) as ReturnType<typeof index> & Record<string, unknown>;
	edit(j);
	return () => parseSets(j, SETS, PAGE);
};
const refused = (f: () => unknown, re: RegExp) =>
	assert.throws(f, (e: unknown) => e instanceof NotRestored && e.kind === "manifest" && re.test(e.message));

test("setIdOf: the screen size and the CPU count, and lite's own id", () => {
	assert.equal(setIdOf("1080", 4), "1080-4");
	assert.equal(setIdOf("1080", 8), "1080-8");
	assert.equal(setIdOf("1440", 4), "1440-4");
	assert.equal(setIdOf("1440", 8), "1440-8");
	assert.equal(setIdOf("720", 4), "720-4");
	assert.equal(setIdOf("480", 4), "480-4");
	assert.equal(setIdOf("480", 4, "full"), "480-4");
	assert.equal(setIdOf("480", 4, "lite"), "480-4-lite");
});

test("parseSets reads the index", () => {
	const idx = parseSets(index(), SETS, PAGE);
	assert.equal(idx.url, SETS);
	assert.deepEqual([...idx.sets.keys()], ["1080-4", "1080-8", "1440-4", "1440-8"]);
	assert.deepEqual(idx.sets.get("1080-8"), {
		manifest: new URL(`${L}1080/light-8/manifest.json`),
		full: { key: "full-1080-8", url: `${L}1080/light-8/full.kwpset`, bytes: 1110, sha256: sha("b"), pages: 110 },
		data: { key: "data-1080-8", url: `${L}1080/light-8/data.kwsparse.gz`, bytes: 50, sha256: sha("6") },
	});
	assert.deepEqual(idx.diffs, [
		{ from: "1080-4", to: "1080-8", item: { key: "diff-1080-4-1080-8", url: `${L}diff/1080-4-1080-8.kwpset`, bytes: 300, sha256: sha("1") } },
		{ from: "1440-4", to: "1080-8", item: { key: "diff-1440-4-1080-8", url: `${L}diff/1440-4-1080-8.kwpset`, bytes: 200, sha256: sha("2") } },
		{ from: "1080-8", to: "1080-4", item: { key: "diff-1080-8-1080-4", url: `${L}diff/1080-8-1080-4.kwpset`, bytes: 310, sha256: sha("3") } },
	]);
});

test("a sets index with only 1440-4 parses", () => {
	// 15's and 16's sets index: one set, no diffs.
	const at = new URL("https://wasmdroid.dev/lineage/v10/16/sets.json");
	const all = index({});
	const one = parseSets({ ...all, sets: { "1440-4": all.sets["1440-4"] } }, at, PAGE);
	assert.deepEqual([...one.sets.keys()], ["1440-4"]);
	assert.deepEqual(one.diffs, []);
	assert.equal(one.sets.get("1440-4")!.manifest.href, "https://wasmdroid.dev/lineage/v10/16/1440/light/manifest.json");
	assert.equal(one.sets.get("1440-4")!.full.url, "https://wasmdroid.dev/lineage/v10/16/1440/light/full.kwpset");
});

test("parseSets refuses another format", () => {
	refused(parsedWith((j) => { j.format = "unkernel-android-snapshot-sets 2"; }), /format/);
	refused(() => parseSets(null, SETS, PAGE), /format/);
	refused(() => parseSets([], SETS, PAGE), /format/);
});

test("parseSets: takes the three new ids and refuses \"480-8\"", () => {
	const j = structuredClone(index({})) as ReturnType<typeof index> & { sets: Record<string, unknown> };
	j.sets["720-4"] = setJson("720/light", "e", "9", 90);
	j.sets["480-4"] = setJson("480/light", "f", "a", 80);
	j.sets["480-4-lite"] = setJson("480-lite/light", "0", "b", 70);
	const idx = parseSets(j, SETS, PAGE);
	assert.deepEqual([...idx.sets.keys()], ["1080-4", "1080-8", "1440-4", "1440-8", "720-4", "480-4", "480-4-lite"]);
	assert.deepEqual(idx.sets.get("480-4-lite"), {
		manifest: new URL(`${L}480-lite/light/manifest.json`),
		full: { key: "full-480-4-lite", url: `${L}480-lite/light/full.kwpset`, bytes: 1070, sha256: sha("0"), pages: 70 },
		data: { key: "data-480-4-lite", url: `${L}480-lite/light/data.kwsparse.gz`, bytes: 50, sha256: sha("b") },
	});
	assert.equal(idx.sets.get("720-4")!.full.key, "full-720-4");
	// Lite is another memory size: no diff goes to it or comes from it.
	const liteDiff = (from: string, to: string) => parsedWith((x) => {
		(x.sets as Record<string, unknown>)["480-4"] = setJson("480/light", "f", "a", 80);
		(x.sets as Record<string, unknown>)["480-4-lite"] = setJson("480-lite/light", "0", "b", 70);
		x.diffs = [{ from, to, file: "diff/lite.kwpset", size: 40, sha256: sha("e") }];
	});
	refused(liteDiff("480-4", "480-4-lite"), /lite/);
	refused(liteDiff("480-4-lite", "480-4"), /lite/);
	// The small sizes and lite have 4 CPUs only.
	for (const id of ["480-8", "720-8", "480-8-lite", "720-4-lite", "1080-4-lite"])
		refused(parsedWith((x) => { (x.sets as Record<string, unknown>)[id] = setJson("480/light-8", "e", "9", 90); }), new RegExp(`"${id}"`));
	refused(parsedWith((x) => { (x.sets as Record<string, unknown>)["1080-2"] = setJson("1080/light-2", "e", "9", 90); }), /1080-2/);
});

test("parseSets refuses a name that is not plain or not under sets.json's folder", () => {
	refused(parsedWith((j) => { j.sets["1080-4"].full.file = "../v6/1080/light/full.kwpset"; }), /not a name under/);
	refused(parsedWith((j) => { j.sets["1080-4"].data.file = "/lineage/v9/1080/light/data.kwsparse.gz"; }), /not a name under/);
	refused(parsedWith((j) => { j.sets["1080-4"].manifest = "https://evil.example/manifest.json"; }), /not a name under/);
	refused(parsedWith((j) => { j.sets["1080-4"].full.file = "1080/.light/full.kwpset"; }), /not a name under/);
	refused(parsedWith((j) => { j.diffs[0]!.file = "diff/../../x.kwpset"; }), /not a name under/);
	refused(() => parseSets(index(), new URL("https://evil.example/lineage/v9/sets.json"), PAGE), /not a name under/);
});

test("parseSets refuses a missing sha256", () => {
	refused(parsedWith((j) => { delete (j.sets["1080-4"].full as { sha256?: string }).sha256; }), /SHA-256/);
	refused(parsedWith((j) => { j.sets["1440-8"].data.sha256 = "abc"; }), /SHA-256/);
	refused(parsedWith((j) => { delete (j.diffs[1] as { sha256?: string }).sha256; }), /SHA-256/);
});

test("parseSets refuses a diff of an unknown set", () => {
	refused(parsedWith((j) => { j.diffs[0]!.to = "720-4"; }), /unknown set/);
	refused(parsedWith((j) => { j.diffs[0]!.to = "480-8"; }), /unknown set/);
	refused(parsedWith((j) => { delete (j.sets as Record<string, unknown>)["1440-4"]; }), /unknown set/);
});

test("parseSets refuses a diff from a set to itself", () => {
	refused(parsedWith((j) => { j.diffs[0]!.to = "1080-4"; }), /itself/);
});

test("parseSets refuses two diffs of one pair", () => {
	refused(parsedWith((j) => { j.diffs.push({ ...j.diffs[0]!, file: "diff/again.kwpset" }); }), /two diffs/);
});

/** A store that holds the files `held` (by key). */
const storeOf = (persistent: boolean, ...held: string[]) => {
	const asked: string[] = [];
	return { persistent, asked, async has(it: StoreItem) { asked.push(it.key); return held.includes(it.key); } };
};
const roomOf = (n: number | null) => {
	const calls = { n: 0 };
	return Object.assign(async () => { calls.n++; return n; }, { calls });
};
const plenty = roomOf(10 * 1024 ** 3);
const idx = (): SetsIndex => parseSets(index(), SETS, PAGE);

test("planSet: the target's full stored → full", async () => {
	const i = idx();
	const plan = await planSet(i, "1080-8", storeOf(true, "full-1080-8", "full-1080-4"), plenty);
	assert.deepEqual(plan, { kind: "full", set: i.sets.get("1080-8")!.full, data: i.sets.get("1080-8")!.data });
});

test("planSet: another full stored and room → the diff from it, temp switch-<sha16>.bin", async () => {
	const i = idx();
	const plan = await planSet(i, "1080-8", storeOf(true, "full-1080-4"), plenty);
	assert.equal(plan.kind, "diff");
	if (plan.kind !== "diff") return;
	assert.deepEqual(plan.set, i.diffs[0]!.item);
	assert.deepEqual(plan.base, i.sets.get("1080-4")!.full);
	assert.deepEqual(plan.data, i.sets.get("1080-8")!.data);
	assert.equal(plan.temp.key, "switch");
	assert.equal(plan.temp.sha256, sha("b"));
	assert.equal(fileNameOf(plan.temp), `switch-${"b".repeat(16)}.bin`);
});

test("planSet: two fulls stored → the smaller diff", async () => {
	const i = idx();
	const plan = await planSet(i, "1080-8", storeOf(true, "full-1080-4", "full-1440-4"), plenty);
	assert.equal(plan.kind, "diff");
	assert.deepEqual(plan.set, i.diffs[1]!.item);
	assert.deepEqual(plan.kind === "diff" && plan.base, i.sets.get("1440-4")!.full);
});

test("planSet: room under base pages × 4096 + diff + 128 MiB → full", async () => {
	const i = idx();
	const need = 100 * 4096 + 300 + SWITCH_ROOM_MARGIN;
	assert.equal(SWITCH_ROOM_MARGIN, 128 * 1048576);
	assert.equal((await planSet(i, "1080-8", storeOf(true, "full-1080-4"), roomOf(need - 1))).kind, "full");
	assert.equal((await planSet(i, "1080-8", storeOf(true, "full-1080-4"), roomOf(need))).kind, "diff");
});

test("planSet: room null → full", async () => {
	const i = idx();
	const plan = await planSet(i, "1080-8", storeOf(true, "full-1080-4"), roomOf(null));
	assert.deepEqual(plan, { kind: "full", set: i.sets.get("1080-8")!.full, data: i.sets.get("1080-8")!.data });
});

test("planSet: a memory store never plans a diff", async () => {
	const room = roomOf(10 * 1024 ** 3);
	const plan = await planSet(idx(), "1080-8", storeOf(false, "full-1080-4"), room);
	assert.equal(plan.kind, "full");
	assert.equal(room.calls.n, 0);
});

test("planSet: no diff for the pair → full", async () => {
	const room = roomOf(10 * 1024 ** 3);
	const plan = await planSet(idx(), "1440-8", storeOf(true, "full-1080-4", "full-1080-8"), room);
	assert.equal(plan.kind, "full");
	assert.equal(room.calls.n, 0);
});

test("planSet: a target the index does not have is refused", async () => {
	const i = idx();
	i.sets.delete("1440-8");
	await assert.rejects(planSet(i, "1440-8" as SetId, storeOf(true), plenty), (e: unknown) => e instanceof NotRestored && e.kind === "manifest");
});

test("setKeep names every full, data and diff", () => {
	const i = idx();
	const keys = setKeep(i).map((it) => it.key).sort();
	assert.deepEqual(keys, [
		"data-1080-4", "data-1080-8", "data-1440-4", "data-1440-8",
		"diff-1080-4-1080-8", "diff-1080-8-1080-4", "diff-1440-4-1080-8",
		"full-1080-4", "full-1080-8", "full-1440-4", "full-1440-8",
	]);
	assert.ok(setKeep(i).includes(i.sets.get("1440-8")!.full));
});

test("switchTemp: key switch with the target's sha256", () => {
	const t = switchTemp({ key: "full-1440-4", url: `${L}1440/light/full.kwpset`, bytes: 9, sha256: sha("c") });
	assert.equal(t.key, "switch");
	assert.equal(t.sha256, sha("c"));
	assert.equal(fileNameOf(t), `switch-${"c".repeat(16)}.bin`);
});

test("switchTemp and planSet with a tab's number: the switch file is that tab's own, switch-<n>-<sha16>.bin", async () => {
	const t = switchTemp({ key: "full-1440-4", url: `${L}1440/light/full.kwpset`, bytes: 9, sha256: sha("c") }, 2);
	assert.equal(t.key, "switch-2");
	assert.equal(fileNameOf(t), `switch-2-${"c".repeat(16)}.bin`);
	const plan = await planSet(idx(), "1080-8", storeOf(true, "full-1080-4"), plenty, 3);
	assert.equal(plan.kind, "diff");
	if (plan.kind === "diff") assert.equal(fileNameOf(plan.temp), `switch-3-${"b".repeat(16)}.bin`);
});

test("plainPlan names the manifest's snapshot and data beside it", () => {
	const m = {
		snapshot: { file: "home.kwsnap.gz", encoding: "gzip", size: 300, rawSize: 900, sha256: sha("c") },
		data: { file: "data.kwsparse.gz", size: 20, sha256: sha("d") },
	} as unknown as Manifest;
	assert.deepEqual(plainPlan(m, new URL("https://wasmdroid.dev/lineage/1080/4-dark/manifest.json")), {
		kind: "plain",
		set: { key: "snapshot", url: "https://wasmdroid.dev/lineage/1080/4-dark/home.kwsnap.gz", bytes: 300, sha256: sha("c") },
		data: { key: "data", url: "https://wasmdroid.dev/lineage/1080/4-dark/data.kwsparse.gz", bytes: 20, sha256: sha("d") },
	});
	const bare = { ...m, snapshot: { ...m.snapshot, sha256: undefined } } as Manifest;
	assert.throws(() => plainPlan(bare, new URL("https://wasmdroid.dev/lineage/1080/4-dark/manifest.json")), /SHA-256/);
});

test("storageRoom: quota − usage; null when it throws or lacks either", async () => {
	const answer = (a: () => Promise<StorageEstimate>) =>
		Object.defineProperty(navigator, "storage", { value: { estimate: a }, configurable: true });
	try {
		answer(async () => ({ quota: 1000, usage: 300 }));
		assert.equal(await storageRoom(), 700);
		answer(async () => ({ usage: 300 }));
		assert.equal(await storageRoom(), null);
		answer(async () => ({ quota: 1000 }));
		assert.equal(await storageRoom(), null);
		answer(async () => { throw new Error("denied"); });
		assert.equal(await storageRoom(), null);
	} finally {
		delete (navigator as { storage?: unknown }).storage;
	}
	assert.equal(await storageRoom(), null);
});
