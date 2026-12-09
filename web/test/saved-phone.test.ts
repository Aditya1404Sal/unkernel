// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The saved-phone store (src/saved-phone.ts) over an in-memory OPFS.
//
//   node --test web/test/saved-phone.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { beginSave, deleteSaved, readSaved, roomFor, savedFile, withSavedLock } from "../src/saved-phone.ts";
import { deleteAll } from "../src/wasmdroid-store.ts";
import { fakeOpfs } from "./fake-opfs.ts";
import { saveManifest } from "./save-manifest.ts";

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
	const a = await readSaved(root);
	assert.equal(a?.manifest.phoneId, "A");
	await save(root, "B", false);
	assert.equal((await readSaved(root))?.manifest.phoneId, "A");
	assert.equal((await readSaved(root))?.slot, a?.slot);
	await save(root, "B");
	const b = await readSaved(root);
	assert.equal(b?.manifest.phoneId, "B");
	assert.notEqual(b?.slot, a?.slot);
	assert.deepEqual(slotNames(tree, a!.slot), [], "the old slot is emptied");
	assert.equal((await savedFile(b!.slot, "head.bin", root)).size, 10);
});

test("abort leaves the old save", async () => {
	const { root, tree } = fakeOpfs();
	await save(root, "A");
	const a = await readSaved(root);
	const s = await save(root, "B", false);
	await s.abort();
	assert.equal((await readSaved(root))?.manifest.phoneId, "A");
	assert.deepEqual(slotNames(tree, a!.slot === "a" ? "b" : "a"), []);
});

test("a slot with a missing piece is not a save", async () => {
	const { root, tree } = fakeOpfs();
	await save(root, "A");
	const a = await readSaved(root);
	slotOf(tree, a!.slot).delete("p1.bin");
	assert.equal(await readSaved(root), null);
});

test("a piece of another size is not a save", async () => {
	const { root, tree } = fakeOpfs();
	await save(root, "A");
	const a = await readSaved(root);
	slotOf(tree, a!.slot).set("p0.bin", bytes(19, 2));
	assert.equal(await readSaved(root), null);
});

test("a commit with a file missing is refused and the old save stays", async () => {
	const { root } = fakeOpfs();
	await save(root, "A");
	const s = await beginSave(root);
	await s.put("head.bin", bytes(10, 1));
	await assert.rejects(s.commit(saveManifest({ phoneId: "B" })), /incomplete/);
	assert.equal((await readSaved(root))?.manifest.phoneId, "A");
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
	assert.equal((await readSaved(root))?.manifest.phoneId, "A");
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
