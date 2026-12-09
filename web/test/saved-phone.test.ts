// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The saved-phone store (src/saved-phone.ts) over an in-memory OPFS.
//
//   node --test web/test/saved-phone.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { NoStore, beginSave, deleteSaved, readSaved, roomFor, savedFile, savedIdle, withSavedLock } from "../src/saved-phone.ts";
import { deleteAll } from "../src/wasmdroid-store.ts";
import { fakeOpfs } from "./fake-opfs.ts";
import { saveManifest, savedIn } from "./save-manifest.ts";

/** Replaces navigator.locks for one test. */
function withLocks(t: { after(fn: () => void): void }, locks: object) {
	const was = Object.getOwnPropertyDescriptor(globalThis.navigator, "locks");
	Object.defineProperty(globalThis.navigator, "locks", { value: locks, configurable: true });
	t.after(() => { if (was) Object.defineProperty(globalThis.navigator, "locks", was); else delete (globalThis.navigator as any).locks; });
}

const bytes = (n: number, v: number) => new Uint8Array(n).fill(v);

/** Puts the files a valid manifest names (sizes 10, 20, 30, 40) and commits, the phone id `phoneId`. */
async function save(root: FileSystemDirectoryHandle, phoneId: string, commit = true) {
	const s = await beginSave(root);
	const m = saveManifest({ phoneId });
	await s.put("head.bin", bytes(10, 1));
	await s.put("p0.bin", bytes(20, 2));
	await s.put("p1.bin", bytes(30, 3));
	await s.put("data.bin", bytes(40, 4));
	if (commit) await s.commit(m);
	return s;
}

const slotOf = (tree: Map<string, any>, slot: string) => tree.get("wasmdroid-saved").get(slot) as Map<string, unknown>;
const slotNames = (tree: Map<string, any>, slot: string) => [...(tree.get("wasmdroid-saved")?.get(slot)?.keys() ?? [])];

test("a commit replaces the save only at the end", async () => {
	const { root, tree } = fakeOpfs();
	assert.equal(await readSaved(root), null);
	await save(root, "A");
	const a = await savedIn(root);
	assert.equal(a.manifest.phoneId, "A");
	await save(root, "B", false);
	assert.equal((await savedIn(root)).manifest.phoneId, "A");
	assert.equal((await savedIn(root)).slot, a.slot);
	await save(root, "B");
	const b = await savedIn(root);
	assert.equal(b.manifest.phoneId, "B");
	assert.notEqual(b.slot, a.slot);
	assert.deepEqual(slotNames(tree, a.slot), [], "the old slot is emptied");
	assert.equal((await savedFile(b.slot, "head.bin", root)).size, 10);
});

test("abort leaves the old save", async () => {
	const { root, tree } = fakeOpfs();
	await save(root, "A");
	const a = await savedIn(root);
	const s = await save(root, "B", false);
	await s.abort();
	assert.equal((await savedIn(root)).manifest.phoneId, "A");
	assert.deepEqual(slotNames(tree, a.slot === "a" ? "b" : "a"), []);
});

const UNWHOLE = { unreadable: "a file its manifest names is missing or of another size", release: "7.0.0", made: "2026-12-09T10:00:00Z", bytes: 100 };

test("a slot with a missing piece is a save this page cannot read, not none", async () => {
	const { root, tree } = fakeOpfs();
	await save(root, "A");
	const a = await savedIn(root);
	slotOf(tree, a.slot).delete("p1.bin");
	assert.deepEqual(await readSaved(root), UNWHOLE);
});

test("a piece of another size is a save this page cannot read", async () => {
	const { root, tree } = fakeOpfs();
	await save(root, "A");
	const a = await savedIn(root);
	slotOf(tree, a.slot).set("p0.bin", bytes(19, 2));
	assert.deepEqual(await readSaved(root), UNWHOLE);
});

test("a save of another format, a damaged manifest or pointer: unreadable, with what could be read; no pointer: none", async () => {
	const { root, tree } = fakeOpfs();
	await save(root, "A");
	const a = await savedIn(root);
	const enc = (o: unknown) => new TextEncoder().encode(typeof o === "string" ? o : JSON.stringify(o));
	// A newer release's save (another format): its release is shown as a plain name, at most 32 characters.
	slotOf(tree, a.slot).set("manifest.json", enc({ ...saveManifest({ phoneId: "A" }), format: "unkernel-android-snapshot 3", release: "v8<b>", made: "not a time", bytes: -1 }));
	const r = await readSaved(root);
	assert.ok(r && "unreadable" in r, JSON.stringify(r));
	assert.match(r.unreadable, /its format is "unkernel-android-snapshot 3"/);
	assert.deepEqual({ ...r, unreadable: "" }, { unreadable: "", release: "v8b" }, "no time or size that is not one");
	slotOf(tree, a.slot).set("manifest.json", enc("{"));
	assert.deepEqual(Object.keys((await readSaved(root)) ?? {}), ["unreadable"]);
	slotOf(tree, a.slot).delete("manifest.json");
	assert.deepEqual(await readSaved(root), { unreadable: "its manifest is missing" });
	(tree as Map<string, any>).get("wasmdroid-saved").set("current", enc("c"));
	assert.deepEqual(await readSaved(root), { unreadable: "its pointer names no slot" });
	(tree as Map<string, any>).get("wasmdroid-saved").delete("current");
	assert.equal(await readSaved(root), null);
});

test("a browser that keeps no files has no saved phone, and a save there is NoStore", async (t) => {
	const was = Object.getOwnPropertyDescriptor(globalThis.navigator, "storage");
	Object.defineProperty(globalThis.navigator, "storage", { value: { getDirectory: async () => { throw Object.assign(new Error("denied"), { name: "SecurityError" }); } }, configurable: true });
	t.after(() => { if (was) Object.defineProperty(globalThis.navigator, "storage", was); else delete (globalThis.navigator as any).storage; });
	assert.equal(await readSaved(), null);
	await assert.rejects(beginSave(), (e: unknown) => e instanceof NoStore && /keeps no files for a saved phone \(denied\)/.test(e.message));
});

test("a tab's saved-phone tasks run one at a time, and savedIdle waits for every one", async () => {
	const order: string[] = [];
	let open!: () => void;
	const gate = new Promise<void>((r) => { open = r; });
	const first = withSavedLock(async () => { order.push("save starts"); await gate; order.push("save ends"); return 1; }, () => true);
	const second = withSavedLock(async () => { order.push("load starts"); return 2; }, () => true);
	const failing = withSavedLock(async () => { throw new Error("no"); }, () => true);
	const third = withSavedLock(async () => { order.push("read"); return 3; }, () => true);
	let idle = false;
	const done = savedIdle().then(() => { idle = true; });
	await new Promise((r) => setTimeout(r, 10));
	assert.deepEqual(order, ["save starts"], "the next task waits for the one that runs");
	assert.equal(idle, false);
	open();
	assert.deepEqual([await first, await second, await third], [1, 2, 3]);
	await assert.rejects(failing, /no/);
	await done;
	assert.equal(idle, true);
	assert.deepEqual(order, ["save starts", "save ends", "load starts", "read"]);
});

test("a commit with a file missing is refused and the old save stays", async () => {
	const { root } = fakeOpfs();
	await save(root, "A");
	const s = await beginSave(root);
	await s.put("head.bin", bytes(10, 1));
	await assert.rejects(s.commit(saveManifest({ phoneId: "B" })), /incomplete/);
	assert.equal((await savedIn(root)).manifest.phoneId, "A");
});

test("put refuses a name that is not plain", async () => {
	const { root } = fakeOpfs();
	const s = await beginSave(root);
	await assert.rejects(s.put("../x", bytes(1, 1)));
	await assert.rejects(s.put("manifest.json", bytes(1, 1)));
});

test("Delete download keeps the save", async () => {
	const { root, tree } = fakeOpfs();
	tree.set("wasmdroid", new Map([["kernel.bin", bytes(3, 1)]]));
	await save(root, "A");
	await deleteAll(root, 0);
	assert.equal(tree.has("wasmdroid"), false);
	assert.equal((await savedIn(root)).manifest.phoneId, "A");
});

test("deleteSaved removes the save and nothing else", async () => {
	const { root, tree } = fakeOpfs();
	tree.set("wasmdroid", new Map());
	await save(root, "A");
	await deleteSaved(root);
	assert.equal(await readSaved(root), null);
	assert.equal(tree.has("wasmdroid"), true);
	await deleteSaved(root);
});

test("another tab holds the phone", async (t) => {
	let ran = false;
	const locks = { request: async (_n: string, o: { ifAvailable: boolean }, cb: (l: object | null) => unknown) => cb(o.ifAvailable ? null : {}) };
	withLocks(t, locks);
	assert.equal(await withSavedLock(async () => { ran = true; return 1; }, () => false), "other-tab");
	assert.equal(ran, false);
});

test("this tab's own hold runs fn without asking for the lock again", async (t) => {
	const locks = { request: async () => { throw new Error("asked again"); } };
	withLocks(t, locks);
	assert.equal(await withSavedLock(async () => 7, () => true), 7);
});

test("a free lock runs fn", async (t) => {
	const locks = { request: async (_n: string, _o: object, cb: (l: object | null) => unknown) => cb({}) };
	withLocks(t, locks);
	assert.equal(await withSavedLock(async () => 7, () => false), 7);
});

test("room needs 10 % more than the save", async () => {
	const est = async () => ({ quota: 1000, usage: 400 });
	assert.deepEqual(await roomFor(546, est), { ok: false, free: 600 });
	assert.equal((await roomFor(545, est)).ok, true);
	assert.deepEqual(await roomFor(1, async () => { throw new Error("no"); }), { ok: false, free: 0 });
	assert.deepEqual(await roomFor(1, async () => ({ usage: 1 })), { ok: false, free: 0 });
});
