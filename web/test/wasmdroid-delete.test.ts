// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The flag a reload carries, what a load starts with it (autoStart), and the outcome rules of wasmdroid's delete
// (src/wasmdroid-delete.ts), the full Delete's part for the page's other versions (deleteOthers) too, and each saved
// phone and the stored files removed only while no tab runs them (deleteStored).
//
//   node --test web/test/wasmdroid-delete.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { Disk } from "../src/android-manifest.ts";
import { ANDROID_KEY, lockOf } from "../src/android-versions.ts";
import { CHOICE_KEYS, clearedKeys, deleteOthers, deleteStored, deletesOf, forgetChoices, lockIfFree, NEXT_KEY, autoStart, othersKeep, phonesKept, reloadFor, resetKept, takeNext, type Next } from "../src/wasmdroid-delete.ts";
import { savedLock, storeLock } from "../src/phone-locks.ts";
import { LEGACY, listPhones, phoneSlot, writeInfo, type PhoneKey } from "../src/saved-phones.ts";
import { fakeSave } from "./save-manifest.ts";
import { START_MARK, startMarkOf } from "../src/wasmdroid-report.ts";
import { fakeLocks, heldNow, hold, settle } from "./fake-locks.ts";
import { fakeOpfs } from "./fake-opfs.ts";

const mapStorage = (m = new Map<string, string>()) => ({
	m,
	getItem: (k: string) => m.get(k) ?? null,
	setItem: (k: string, v: string) => void m.set(k, v),
	removeItem: (k: string) => void m.delete(k),
});
const throwing = () => { throw new Error("refused"); };

test("takeNext: gives delete or start once, then null", () => {
	const s = mapStorage(new Map([[NEXT_KEY, "delete"]]));
	assert.equal(takeNext(s), "delete");
	assert.equal(takeNext(s), null);
});

test("takeNext: any other value is removed and gives null", () => {
	const s = mapStorage(new Map([[NEXT_KEY, "wipe"]]));
	assert.equal(takeNext(s), null);
	assert.equal(s.m.has(NEXT_KEY), false);
});

test("takeNext keeps restart", () => {
	for (const v of ["restart", "start", "delete", "delete-download", "continue"] as const) {
		const s = mapStorage(new Map([[NEXT_KEY, v]]));
		assert.equal(takeNext(s), v);
		assert.equal(s.m.has(NEXT_KEY), false);
	}
});

test("autoStart", () => {
	const plain = new URLSearchParams(""), start1 = new URLSearchParams("start=1");
	// Every Next (none, the two deletes, a CPU or screen change's start, Restart's restart), with and without a save.
	const table: Array<[Next | null, boolean, "new" | "card" | "none"]> = [
		[null, false, "none"], [null, true, "card"],
		["delete", false, "none"], ["delete", true, "card"],
		["delete-download", false, "none"], ["delete-download", true, "card"],
		["start", false, "new"], ["start", true, "new"],
		["restart", false, "new"], ["restart", true, "card"],
	];
	for (const [next, saved, want] of table) assert.equal(autoStart(next, plain, saved), want, `next ${next}, saved ${saved}`);
	// ?start=1 presses Start: a new phone without a save; with one, the card (it never picks for the visitor).
	assert.equal(autoStart(null, start1, false), "new");
	assert.equal(autoStart(null, start1, true), "card");
	assert.equal(autoStart("restart", start1, true), "card");
	assert.equal(autoStart("start", start1, true), "new", "a CPU or screen change starts a new phone at once");
	assert.equal(autoStart(null, new URLSearchParams("start=0"), true), "card");
});

test("autoStart: continue (the update card's Continue on an older release) continues that page's save at once, else waits", () => {
	assert.equal(autoStart("continue", new URLSearchParams(""), true), "continue");
	assert.equal(autoStart("continue", new URLSearchParams("start=1"), true), "continue");
	// No save of this page's build there (deleted meanwhile, or another build): nothing is picked.
	assert.equal(autoStart("continue", new URLSearchParams(""), false), "none");
	assert.equal(autoStart("continue", new URLSearchParams("start=1"), false), "none");
});

test("reloadFor: continue goes to another release's page", () => {
	const session = mapStorage();
	const went: string[] = [];
	assert.equal(reloadFor("continue", session, mapStorage(), START_MARK, () => void went.push("/v7/")), true);
	assert.equal(session.m.get(NEXT_KEY), "continue");
	assert.deepEqual(went, ["/v7/"]);
});

test("takeNext: a storage that throws gives null", () => {
	assert.equal(takeNext({ getItem: throwing, removeItem: throwing }), null);
});

test("reloadFor: sets the flag, removes the crash mark, reloads", () => {
	const session = mapStorage();
	const local = mapStorage(new Map([[START_MARK, "1"]]));
	let reloads = 0;
	assert.equal(reloadFor("start", session, local, START_MARK, () => void reloads++), true);
	assert.equal(session.m.get(NEXT_KEY), "start");
	assert.equal(local.m.has(START_MARK), false);
	assert.equal(reloads, 1);
});

test("reloadFor: clears the tab's own mark, never another tab's", () => {
	const local = mapStorage(new Map([[START_MARK, "v10"], [startMarkOf(0), "tab 0"], [startMarkOf(1), "tab 1"]]));
	let reloads = 0;
	assert.equal(reloadFor("restart", mapStorage(), local, startMarkOf(1), () => void reloads++), true);
	assert.deepEqual([...local.m.keys()], [START_MARK, startMarkOf(0)]);
	assert.equal(reloads, 1);
});

test("reloadFor: a session storage that refuses the write does not reload", () => {
	let reloads = 0;
	assert.equal(reloadFor("delete", { setItem: throwing }, mapStorage(), START_MARK, () => void reloads++), false);
	assert.equal(reloads, 0);
});

test("clearedKeys: Delete download keeps the visitor's choices, the relay too", () => {
	assert.deepEqual(clearedKeys(false, START_MARK), ["wasmdroid.starting"]);
	assert.deepEqual(clearedKeys(false, startMarkOf(2)), ["wasmdroid.starting:2"], "a tab's own mark");
});

test("clearedKeys: the full Delete clears the choices, the relay too, and the start mark", () => {
	assert.deepEqual(clearedKeys(true, START_MARK), ["wasmdroid.res", "kw.android-cpus", "kw.theme", "wasmdroid.news-seen", "wasmdroid.relay", "wasmdroid.android", "wasmdroid.kind", "wasmdroid.ai-set-up", "wasmdroid.panel-w", "wasmdroid.bottom-h", "wasmdroid.starting"]);
});

test("CHOICE_KEYS: the screen, the CPUs, the Theme, the read news, the relay, the Android version, the kind of phone, the AI set-up mark and the panels' sizes", () => {
	assert.deepEqual(CHOICE_KEYS, ["wasmdroid.res", "kw.android-cpus", "kw.theme", "wasmdroid.news-seen", "wasmdroid.relay", "wasmdroid.android", "wasmdroid.kind", "wasmdroid.ai-set-up", "wasmdroid.panel-w", "wasmdroid.bottom-h"]);
});

test("forgetChoices: removes the choices only, and a refused removal does not throw", () => {
	const s = mapStorage(new Map([["wasmdroid.res", "a"], ["kw.android-cpus", "2"], ["kw.theme", "dark"], ["wasmdroid.news-seen", "2026-12-09"], ["wasmdroid.relay", "wss://relay.example.com/"], ["wasmdroid.android", "16"], ["wasmdroid.kind", "lite"], ["wasmdroid.ai-set-up", "1"], ["wasmdroid.panel-w", "320"], ["wasmdroid.bottom-h", "300"], ["other", "x"]]));
	forgetChoices(s);
	assert.deepEqual([...s.m.keys()], ["other"]);
	assert.doesNotThrow(() => forgetChoices({ removeItem: throwing }));
});

const file = () => new Uint8Array(4);
/** An OPFS with 17's, 16's and 15's saved phones and stored files. */
function browser() {
	const { root, tree } = fakeOpfs();
	for (const dir of ["wasmdroid-saved", "wasmdroid", "wasmdroid-saved-16", "wasmdroid-16", "wasmdroid-saved-15", "wasmdroid-15"]) tree.set(dir, new Map([["x.bin", file()]]));
	const reset: Disk[] = [];
	const local = mapStorage(new Map([...CHOICE_KEYS.map((k) => [k, "v"] as [string, string]), [START_MARK, "1"], ["other", "x"]]));
	return { root, tree, reset, local, seams: { root, resetDisk: async (d: Disk) => void reset.push({ ...d }) } };
}

test("Delete on 16 removes 16's save, store and disk and keeps 17's and the choices", async () => {
	const b = browser();
	await deleteStored(b.local, { saved: true, android: "16", othersSaved: true, mark: START_MARK }, b.seams);
	assert.deepEqual([...b.tree.keys()].sort(), ["wasmdroid", "wasmdroid-15", "wasmdroid-saved", "wasmdroid-saved-15"]);
	assert.deepEqual(b.reset, [{ name: "android16", version: "gpu1" }]);
	assert.deepEqual([...b.local.m.keys()].sort(), [...CHOICE_KEYS, "other"].sort(), "the start mark goes, the choices stay");
	assert.equal(b.local.m.get(ANDROID_KEY), "v");
});

test("Delete on 17 with no other saved phone clears the choices and wasmdroid.android", async () => {
	const b = browser();
	for (const dir of ["wasmdroid-saved-16", "wasmdroid-16", "wasmdroid-saved-15", "wasmdroid-15"]) b.tree.delete(dir);
	await deleteStored(b.local, { saved: true, android: "17", othersSaved: false, mark: START_MARK }, b.seams);
	assert.deepEqual([...b.tree.keys()], []);
	assert.deepEqual(b.reset, [{ name: "android", version: "gpu1" }]);
	assert.deepEqual([...b.local.m.keys()], ["other"]);
	// Delete download (no saved phone removed): the choices and the version stay.
	const d = browser();
	await deleteStored(d.local, { saved: false, android: "17", othersSaved: false, mark: START_MARK }, d.seams);
	assert.deepEqual([...d.tree.keys()].sort(), ["wasmdroid-15", "wasmdroid-16", "wasmdroid-saved", "wasmdroid-saved-15", "wasmdroid-saved-16"]);
	assert.equal(d.local.m.get(ANDROID_KEY), "v");
	assert.equal(d.local.m.has(START_MARK), false);
});

test("Delete on 17 never touches wasmdroid-saved-15", async () => {
	const b = browser();
	await deleteStored(b.local, { saved: true, android: "17", othersSaved: true, mark: START_MARK }, b.seams);
	assert.deepEqual([...b.tree.keys()].sort(), ["wasmdroid-15", "wasmdroid-16", "wasmdroid-saved-15", "wasmdroid-saved-16"]);
	assert.deepEqual([...(b.tree.get("wasmdroid-saved-15") as Map<string, unknown>).keys()], ["x.bin"]);
	assert.deepEqual(b.reset, [{ name: "android", version: "gpu1" }]);
	assert.deepEqual([...b.local.m.keys()].sort(), [...CHOICE_KEYS, "other"].sort(), "another version's saved phone keeps the choices");
});

const P1 = "0123456789abcdef", P2 = "fedcba9876543210", P3 = "00000000000000c0";
/** browser() with 17's saved phones: three of v11 (P3 without a name yet), each in its own folder, and the pre-v11 one, named. */
async function withPhones() {
	const b = browser();
	const save = async (k: PhoneKey, name?: string) => {
		const f = fakeSave();
		const s = await phoneSlot(k, b.root).begin();
		for (const [n, bytes] of f.parts) await s.put(n, bytes);
		await s.commit(f.m);
		if (name) await writeInfo(k, { name, setup: null }, b.root);
	};
	await save({ v: "17", id: P1 }, "game host");
	await save({ v: "17", id: P2 }, "misty-fern-07");
	await save({ v: "17", id: P3 });
	await save({ v: "17", id: LEGACY }, "calm-river-12");
	return b;
}
const phonesIn = (b: ReturnType<typeof browser>) => [...((b.tree.get("wasmdroid-phones-17") as Map<string, unknown> | undefined)?.keys() ?? [])].sort();

test("deleteStored: the full Delete removes every saved phone of the version no tab runs and names the others; the stored files only while the store and lockOf are free", async () => {
	// Another tab runs P1; a third runs a new phone of 17 (the store held shared): P1 and the stored files stay.
	const b = await withPhones();
	const locks = fakeLocks();
	const tab = await hold(locks, savedLock("17", P1)), store = await hold(locks, storeLock("17"), "shared");
	const mark = startMarkOf(2);
	b.local.m.set(mark, "1");
	b.local.m.set(startMarkOf(0), "1");
	const left = await deleteStored(b.local, { saved: true, android: "17", othersSaved: false, mark, locks }, b.seams);
	assert.deepEqual(left, { phones: ["game host"], files: true });
	assert.deepEqual(phonesIn(b), [P1], "P2, P3 and the pre-v11 phone's name go");
	assert.equal(b.tree.has("wasmdroid-saved"), false, "the pre-v11 phone goes under lockOf(17)");
	assert.equal(b.tree.has("wasmdroid"), true, "the stored files stay while another tab holds the store");
	assert.deepEqual(b.reset, [], "the version's data disk too");
	assert.deepEqual([b.local.m.has(mark), b.local.m.has(startMarkOf(0))], [false, true], "the tab's own mark only");
	assert.ok(CHOICE_KEYS.every((k) => b.local.m.has(k)), "a saved phone that stays keeps the choices");
	assert.deepEqual(await heldNow(locks), [`${savedLock("17", P1)} exclusive`, `${storeLock("17")} shared`]);
	// That tab ended, but a /v10/ tab runs 17 (lockOf): the pre-v11 phone and the stored files stay, named.
	tab();
	store();
	await settle();
	const c = await withPhones();
	const v10 = await hold(locks, lockOf("17"));
	assert.deepEqual(await deleteStored(c.local, { saved: true, android: "17", othersSaved: false, mark, locks }, c.seams), { phones: ["calm-river-12"], files: true });
	assert.deepEqual(phonesIn(c), ["legacy.json"]);
	assert.equal(c.tree.has("wasmdroid-saved"), true);
	assert.equal(c.tree.has("wasmdroid"), true);
	v10();
	await settle();
	// Nobody runs 17: everything of it goes, the phones' folder too, and with no other saved phone the choices.
	const d = await withPhones();
	assert.deepEqual(await deleteStored(d.local, { saved: true, android: "17", othersSaved: false, mark, locks }, d.seams), { phones: [], files: false });
	assert.deepEqual([...d.tree.keys()].sort(), ["wasmdroid-15", "wasmdroid-16", "wasmdroid-saved-15", "wasmdroid-saved-16"]);
	assert.deepEqual(d.reset, [{ name: "android", version: "gpu1" }]);
	assert.deepEqual([...d.local.m.keys()].sort(), [START_MARK, "other"].sort(), "/v10/'s mark stays");
	assert.deepEqual(await heldNow(locks), []);
});

test("deleteStored: Delete download removes the stored files only while the store is free; saved phones stay", async () => {
	const b = await withPhones();
	const locks = fakeLocks();
	const store = await hold(locks, storeLock("17"), "shared");
	const mark = startMarkOf(1);
	b.local.m.set(mark, "1");
	assert.deepEqual(await deleteStored(b.local, { saved: false, android: "17", othersSaved: false, mark, locks }, b.seams), { phones: [], files: true });
	assert.equal(b.tree.has("wasmdroid"), true);
	assert.deepEqual(b.reset, []);
	assert.equal(b.local.m.has(mark), false);
	store();
	await settle();
	assert.deepEqual(await deleteStored(b.local, { saved: false, android: "17", othersSaved: false, mark, locks }, b.seams), { phones: [], files: false });
	assert.equal(b.tree.has("wasmdroid"), false);
	assert.deepEqual(b.reset, [{ name: "android", version: "gpu1" }]);
	assert.deepEqual(phonesIn(b), [P1, P2, P3, "legacy.json"].sort(), "every saved phone stays");
	assert.equal(b.tree.has("wasmdroid-saved"), true);
	assert.ok(CHOICE_KEYS.every((k) => b.local.m.has(k)), "Delete download keeps the choices");
	assert.deepEqual(await heldNow(locks), []);
});

/** A Web Locks manager where the locks named in `busy` are another tab's; `asked` records each lock asked for. */
function locksWith(busy: readonly string[]) {
	const asked: string[] = [];
	const locks = {
		request: async (name: string, o: { ifAvailable?: boolean }, cb: (l: { name: string } | null) => Promise<boolean>) => {
			asked.push(`${name}${o.ifAvailable ? " ifAvailable" : ""}`);
			return cb(busy.includes(name) ? null : { name });
		},
	} as unknown as Pick<LockManager, "request">;
	return { asked, locks };
}
/** A saved phone's folder by hand: a pointer to a slot it lacks, which reads as a saved phone this page cannot read. */
const savedByHand = () => new Map([["current", new TextEncoder().encode("a")]]);

test("full Delete on a page of 16 and 17: 16's downloads and data disk go too, under 16's lock, and nothing stays", async () => {
	const b = browser();
	for (const dir of ["wasmdroid-saved-16", "wasmdroid-saved-15", "wasmdroid-15"]) b.tree.delete(dir);
	const l = locksWith([]);
	await deleteStored(b.local, { saved: true, android: "17", othersSaved: false, mark: START_MARK }, b.seams);
	assert.deepEqual(await deleteOthers("17", ["16", "17"], lockIfFree(l.locks), b.seams), { stays: [], skipped: [] });
	assert.deepEqual([...b.tree.keys()], []);
	assert.deepEqual(b.reset, [{ name: "android", version: "gpu1" }, { name: "android16", version: "gpu1" }]);
	assert.deepEqual(l.asked, ["wasmdroid.store:16 ifAvailable", "kwdisk:android16 ifAvailable"]);
	// From 16's page the same: 17's downloads and data disk go, under kwdisk:android.
	const c = browser();
	for (const dir of ["wasmdroid-saved", "wasmdroid-saved-15", "wasmdroid-15"]) c.tree.delete(dir);
	const m = locksWith([]);
	assert.deepEqual(await deleteOthers("16", ["16", "17"], lockIfFree(m.locks), c.seams), { stays: [], skipped: [] });
	assert.deepEqual([...c.tree.keys()].sort(), ["wasmdroid-16", "wasmdroid-saved-16"], "16's own are deleteStored's");
	assert.deepEqual(c.reset, [{ name: "android", version: "gpu1" }]);
	assert.deepEqual(m.asked, ["wasmdroid.store:17 ifAvailable", "kwdisk:android ifAvailable"]);
});

test("full Delete: another version's saved phone stays and is named; its downloads and data disk go", async () => {
	const b = browser();
	b.tree.set("wasmdroid-saved-16", savedByHand());
	b.tree.set("wasmdroid-saved-15", savedByHand());
	await deleteStored(b.local, { saved: true, android: "17", othersSaved: true, mark: START_MARK }, b.seams);
	assert.deepEqual(await deleteOthers("17", ["16", "17"], lockIfFree(locksWith([]).locks), b.seams), { stays: ["15", "16"], skipped: [] });
	assert.deepEqual([...b.tree.keys()].sort(), ["wasmdroid-15", "wasmdroid-saved-15", "wasmdroid-saved-16"], "15 is not served: its downloads are not this page's");
	assert.deepEqual([...(b.tree.get("wasmdroid-saved-16") as Map<string, unknown>).keys()], ["current"]);
	assert.deepEqual(b.reset, [{ name: "android", version: "gpu1" }, { name: "android16", version: "gpu1" }]);
	assert.deepEqual([...b.local.m.keys()].sort(), [...CHOICE_KEYS, "other"].sort(), "a saved phone that stays keeps the choices");
});

test("full Delete: a version another tab runs is skipped, all its files stay, and the others still go", async () => {
	const b = browser();
	b.tree.set("wasmdroid-saved-16", savedByHand());
	const l = locksWith(["kwdisk:android16"]);
	assert.deepEqual(await deleteOthers("17", ["15", "16", "17"], lockIfFree(l.locks), b.seams), { stays: [], skipped: ["16"] });
	assert.deepEqual([...b.tree.keys()].sort(), ["wasmdroid", "wasmdroid-16", "wasmdroid-saved", "wasmdroid-saved-15", "wasmdroid-saved-16"]);
	assert.deepEqual(b.reset, [{ name: "android15", version: "gpu1" }], "16's data disk stays");
	assert.deepEqual(l.asked, ["wasmdroid.store:15 ifAvailable", "kwdisk:android15 ifAvailable", "wasmdroid.store:16 ifAvailable", "kwdisk:android16 ifAvailable"]);
});

test("full Delete on a page of 17 alone: nothing more, even with 16's files in the browser (17's page as before)", async () => {
	const b = browser();
	b.tree.set("wasmdroid-saved-16", savedByHand());
	const never = async () => assert.fail("a lock was asked for");
	assert.deepEqual(await deleteOthers("17", ["17"], never, b.seams), { stays: [], skipped: [] });
	assert.equal(b.tree.size, 6);
	assert.deepEqual(b.reset, []);
});

test("lockIfFree: without Web Locks it runs at once", async () => {
	let ran = 0;
	assert.equal(await lockIfFree(undefined)("16", async () => void ran++), true);
	assert.equal(ran, 1);
	const l = locksWith(["kwdisk:android16"]);
	assert.equal(await lockIfFree(l.locks)("16", async () => void ran++), false);
	assert.equal(await lockIfFree(l.locks)("17", async () => void ran++), true);
	assert.equal(ran, 2);
});

test("lockIfFree: another version's removal runs only while its lockOf and its store lock are free", async () => {
	const locks = fakeLocks();
	let inside: string[] = [];
	assert.equal(await lockIfFree(locks)("16", async () => void (inside = await heldNow(locks))), true);
	assert.deepEqual(inside, ["kwdisk:android16 exclusive", "wasmdroid.store:16 exclusive"]);
	assert.deepEqual(await heldNow(locks), []);
	const never = async () => assert.fail("removed while another tab runs 16");
	// A v11 tab runs a phone of 16 (its store hold), or a /v10/ tab runs 16 (lockOf).
	const tab = await hold(locks, storeLock("16"), "shared");
	assert.equal(await lockIfFree(locks)("16", never), false);
	tab();
	const v10 = await hold(locks, lockOf("16"));
	assert.equal(await lockIfFree(locks)("16", never), false);
	assert.deepEqual(await heldNow(locks), ["kwdisk:android16 exclusive"]);
	v10();
});

/** IndexedDB as resetKept sees it, until the test ends: `dbs` the databases it lists, null for a browser that cannot list them; undefined: no IndexedDB. */
function indexedDbStub(t: { after(fn: () => void): void }) {
	const was = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
	const g = globalThis as { indexedDB?: unknown };
	t.after(() => (was ? Object.defineProperty(globalThis, "indexedDB", was) : delete g.indexedDB));
	return (dbs: string[] | null | undefined) => {
		if (dbs === undefined) return void delete g.indexedDB;
		const idb = dbs === null ? {} : { databases: async () => dbs.map((name) => ({ name, version: 1 })) };
		Object.defineProperty(globalThis, "indexedDB", { value: idb, configurable: true, writable: true });
	};
}

test("resetKept: another version's data disk is reset whenever its database is kept, even one whose reset was cut off", async (t) => {
	const d16 = { name: "android16", version: "gpu1" };
	const reset: Disk[] = [];
	const record = async (d: Disk) => void reset.push({ ...d });
	const withIndexedDb = indexedDbStub(t);
	// The database is listed: reset, whatever its meta says (dataDiskInfo's exists is false once a reset's marker is in).
	withIndexedDb(["kwdisk:android-gpu1", "kwdisk:android16-gpu1"]);
	await resetKept(d16, record);
	assert.deepEqual(reset, [d16]);
	// Not listed: a version never run here gets no database.
	withIndexedDb(["kwdisk:android-gpu1"]);
	await resetKept(d16, record);
	assert.deepEqual(reset, [d16]);
	// A browser that cannot list them: reset, to be sure nothing stays.
	withIndexedDb(null);
	await resetKept(d16, record);
	assert.deepEqual(reset, [d16, d16]);
	// No IndexedDB at all: nothing to reset.
	withIndexedDb(undefined);
	await resetKept(d16, record);
	assert.equal(reset.length, 2);
});

test("othersKeep: Delete download names the other versions only when one keeps something here", async () => {
	const { root, tree } = fakeOpfs();
	const listed = (names: string[]) => async (d: Disk) => names.includes(`kwdisk:${d.name}-${d.version}`);
	const cannotList = async () => undefined;
	// Only 17 was ever used: its own folders do not count, and a browser that cannot list databases claims nothing.
	tree.set("wasmdroid", new Map([["x.bin", file()]]));
	tree.set("wasmdroid-saved", savedByHand());
	assert.equal(await othersKeep("17", { root, stored: listed(["kwdisk:android-gpu1"]) }), false);
	assert.equal(await othersKeep("17", { root, stored: cannotList }), false);
	// 16's store folder, made but empty: nothing to name.
	tree.set("wasmdroid-16", new Map());
	assert.equal(await othersKeep("17", { root, stored: cannotList }), false);
	// With a file in it: the download sentence.
	(tree.get("wasmdroid-16") as Map<string, unknown>).set("kernel.bin", file());
	assert.equal(await othersKeep("17", { root, stored: cannotList }), true);
	tree.delete("wasmdroid-16");
	// 16's data disk, surely listed.
	assert.equal(await othersKeep("17", { root, stored: listed(["kwdisk:android16-gpu1"]) }), true);
	// A saved phone of another version, served here or not (15's), read or not.
	tree.set("wasmdroid-saved-15", savedByHand());
	assert.equal(await othersKeep("17", { root, stored: cannotList }), true);
	// From 16's page, 17's own files are another version's.
	tree.delete("wasmdroid-saved-15");
	tree.delete("wasmdroid-saved");
	assert.equal(await othersKeep("16", { root, stored: cannotList }), true, "17's store folder");
	tree.delete("wasmdroid");
	assert.equal(await othersKeep("16", { root, stored: cannotList }), false);
});

/** A browser with three saved phones of 17: P1 (read whole), P2 (a save this page cannot read) and the pre-v11 one. */
async function threePhones() {
	const b = browser();
	const p1 = fakeSave({ made: "2026-12-18T08:00:00Z" }), legacy = fakeSave({ made: "2026-12-01T08:00:00Z" });
	for (const [k, f] of [[{ v: "17", id: P1 }, p1], [{ v: "17", id: LEGACY }, legacy]] as const) {
		const w = await phoneSlot(k, b.root).begin();
		for (const [n, bytes] of f.parts) await w.put(n, bytes);
		await w.commit(f.m);
	}
	const enc = (t: string) => new TextEncoder().encode(t);
	(b.tree.get("wasmdroid-phones-17") as Map<string, unknown>).set(P2, new Map<string, unknown>([["current", enc("a")], ["a", new Map([["manifest.json", enc("{ not json")]])]]));
	return { ...b, bytes: p1.m.bytes + legacy.m.bytes, legacy };
}

test("deletesOf: the Delete question counts what deleteStored removes: every saved phone no other tab runs, read or not, the pre-v11 one too", async () => {
	const b = await threePhones();
	const locks = fakeLocks();
	// This tab runs P1: its phone goes too, as the Delete's reload lets it go.
	const mine = await hold(locks, savedLock("17", P1));
	const d = await deletesOf("17", { locks, mine: { v: "17", id: P1 }, root: b.root });
	assert.deepEqual([d.count, d.bytes, d.one], [3, b.bytes, null]);
	mine();
	await settle();
	const before = (await listPhones("17", { root: b.root, locks })).length;
	await deleteStored(b.local, { saved: true, android: "17", othersSaved: false, mark: startMarkOf(0), locks }, b.seams);
	assert.equal(before - (await listPhones("17", { root: b.root, locks })).length, d.count, "the count is what went");
	assert.equal(before, 3);
	// Another tab runs P2 (unreadable here, run by another build's page): it is not counted, and it stays.
	const c = await threePhones();
	const other = await hold(locks, savedLock("17", P2));
	const e = await deletesOf("17", { locks, mine: null, root: c.root });
	assert.deepEqual([e.count, e.bytes], [2, c.bytes]);
	await deleteStored(c.local, { saved: true, android: "17", othersSaved: false, mark: startMarkOf(0), locks }, c.seams);
	assert.deepEqual((await listPhones("17", { root: c.root, locks })).map((x) => x.key.id), [P2]);
	other();
	await settle();
});

test("deletesOf: one phone to remove names it, for the one-phone question and Download a copy first; none: count 0", async () => {
	const locks = fakeLocks();
	const b = await threePhones();
	// /v10/ runs the pre-v11 phone and another tab P1: only P2, a save this page cannot read, goes.
	const v10 = await hold(locks, lockOf("17")), tab = await hold(locks, savedLock("17", P1));
	const one = await deletesOf("17", { locks, mine: null, root: b.root });
	assert.equal(one.count, 1);
	assert.deepEqual(one.one && { id: one.one.key.id, readable: one.one.readable, made: one.one.made, bytes: one.one.bytes }, { id: P2, readable: false, made: null, bytes: null });
	tab();
	await settle();
	// Only the pre-v11 phone, of another build here: it is the one named, read whole.
	const legacyOnly = await deletesOf("17", { locks, mine: null, root: (await (async () => {
		const x = await threePhones();
		(x.tree.get("wasmdroid-phones-17") as Map<string, unknown>).clear();
		return x;
	})()).root });
	assert.equal(legacyOnly.count, 0, "lockOf is held: the pre-v11 phone stays");
	v10();
	await settle();
	const x = await threePhones();
	(x.tree.get("wasmdroid-phones-17") as Map<string, unknown>).clear();
	const l = await deletesOf("17", { locks, mine: null, root: x.root });
	assert.equal(l.count, 1);
	assert.deepEqual(l.one && { id: l.one.key.id, readable: l.one.readable, made: l.one.made, bytes: l.one.bytes }, { id: LEGACY, readable: true, made: x.legacy.m.made, bytes: x.legacy.m.bytes });
	assert.deepEqual(await deletesOf("17", { locks, mine: null, root: browser().root }), { count: 0, bytes: 0, one: null });
});

test("phonesKept with readable and among: the landing names the versions whose phone reads whole, a v11 phone too", async () => {
	const { root, tree } = fakeOpfs();
	// 16: one v11 phone, read whole. 15: only a pre-v11 save this page cannot read. 17 is the visit's.
	const f = fakeSave({ data: { ...fakeSave().m.data, name: "android16" } });
	const w = await phoneSlot({ v: "16", id: P1 }, root).begin();
	for (const [n, bytes] of f.parts) await w.put(n, bytes);
	await w.commit(f.m);
	tree.set("wasmdroid-saved-15", new Map([["current", new TextEncoder().encode("x")]]));
	assert.deepEqual(await phonesKept("17", root), ["15", "16"], "any save, read or not");
	assert.deepEqual(await phonesKept("17", root, { readable: true }), ["16"]);
	assert.deepEqual(await phonesKept("17", root, { readable: true, among: ["17"] }), [], "a page of 17 alone names none");
	assert.deepEqual(await phonesKept("16", root, { readable: true }), []);
});
