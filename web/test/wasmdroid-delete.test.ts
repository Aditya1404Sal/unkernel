// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The flag a reload carries, what a load starts with it (autoStart), and the outcome rules of wasmdroid's delete
// (src/wasmdroid-delete.ts).
//
//   node --test web/test/wasmdroid-delete.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { Disk } from "../src/android-manifest.ts";
import { ANDROID_KEY } from "../src/android-versions.ts";
import { CHOICE_KEYS, clearedKeys, deleteStored, forgetChoices, NEXT_KEY, autoStart, deletePathOutcome, reloadFor, takeNext, type Next } from "../src/wasmdroid-delete.ts";
import { START_MARK } from "../src/wasmdroid-report.ts";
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
	assert.equal(reloadFor("continue", session, mapStorage(), () => void went.push("/v7/")), true);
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
	assert.equal(reloadFor("start", session, local, () => void reloads++), true);
	assert.equal(session.m.get(NEXT_KEY), "start");
	assert.equal(local.m.has(START_MARK), false);
	assert.equal(reloads, 1);
});

test("reloadFor: a session storage that refuses the write does not reload", () => {
	let reloads = 0;
	assert.equal(reloadFor("delete", { setItem: throwing }, mapStorage(), () => void reloads++), false);
	assert.equal(reloads, 0);
});

test("clearedKeys: Delete download keeps the visitor's choices, the relay too", () => {
	assert.deepEqual(clearedKeys(false), ["wasmdroid.starting"]);
});

test("clearedKeys: the full Delete clears the choices, the relay too, and the start mark", () => {
	assert.deepEqual(clearedKeys(true), ["wasmdroid.res", "kw.android-cpus", "kw.theme", "wasmdroid.news-seen", "wasmdroid.relay", "wasmdroid.android", "wasmdroid.starting"]);
});

test("CHOICE_KEYS: the screen, the CPUs, the Theme, the read news, the relay and the Android version", () => {
	assert.deepEqual(CHOICE_KEYS, ["wasmdroid.res", "kw.android-cpus", "kw.theme", "wasmdroid.news-seen", "wasmdroid.relay", "wasmdroid.android"]);
});

test("deletePathOutcome: another tab's lock deletes nothing", () => {
	assert.deepEqual(deletePathOutcome("refused", null), { kind: "other-tab" });
	assert.deepEqual(deletePathOutcome("held", { ok: true }), { kind: "deleted" });
	assert.deepEqual(deletePathOutcome("held", { ok: false, why: "busy" }), { kind: "failed", why: "busy" });
});

test("forgetChoices: removes the choices only, and a refused removal does not throw", () => {
	const s = mapStorage(new Map([["wasmdroid.res", "a"], ["kw.android-cpus", "2"], ["kw.theme", "dark"], ["wasmdroid.news-seen", "2026-12-09"], ["wasmdroid.relay", "wss://relay.example.com/"], ["wasmdroid.android", "16"], ["other", "x"]]));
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
	await deleteStored(b.local, { saved: true, android: "16", othersSaved: true }, b.seams);
	assert.deepEqual([...b.tree.keys()].sort(), ["wasmdroid", "wasmdroid-15", "wasmdroid-saved", "wasmdroid-saved-15"]);
	assert.deepEqual(b.reset, [{ name: "android16", version: "gpu1" }]);
	assert.deepEqual([...b.local.m.keys()].sort(), [...CHOICE_KEYS, "other"].sort(), "the start mark goes, the choices stay");
	assert.equal(b.local.m.get(ANDROID_KEY), "v");
});

test("Delete on 17 with no other saved phone clears the choices and wasmdroid.android", async () => {
	const b = browser();
	for (const dir of ["wasmdroid-saved-16", "wasmdroid-16", "wasmdroid-saved-15", "wasmdroid-15"]) b.tree.delete(dir);
	await deleteStored(b.local, { saved: true, android: "17", othersSaved: false }, b.seams);
	assert.deepEqual([...b.tree.keys()], []);
	assert.deepEqual(b.reset, [{ name: "android", version: "gpu1" }]);
	assert.deepEqual([...b.local.m.keys()], ["other"]);
	// Delete download (no saved phone removed): the choices and the version stay.
	const d = browser();
	await deleteStored(d.local, { saved: false, android: "17", othersSaved: false }, d.seams);
	assert.deepEqual([...d.tree.keys()].sort(), ["wasmdroid-15", "wasmdroid-16", "wasmdroid-saved", "wasmdroid-saved-15", "wasmdroid-saved-16"]);
	assert.equal(d.local.m.get(ANDROID_KEY), "v");
	assert.equal(d.local.m.has(START_MARK), false);
});

test("Delete on 17 never touches wasmdroid-saved-15", async () => {
	const b = browser();
	await deleteStored(b.local, { saved: true, android: "17", othersSaved: true }, b.seams);
	assert.deepEqual([...b.tree.keys()].sort(), ["wasmdroid-15", "wasmdroid-16", "wasmdroid-saved-15", "wasmdroid-saved-16"]);
	assert.deepEqual([...(b.tree.get("wasmdroid-saved-15") as Map<string, unknown>).keys()], ["x.bin"]);
	assert.deepEqual(b.reset, [{ name: "android", version: "gpu1" }]);
	assert.deepEqual([...b.local.m.keys()].sort(), [...CHOICE_KEYS, "other"].sort(), "another version's saved phone keeps the choices");
});
