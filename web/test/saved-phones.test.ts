// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The saved phones of this browser (src/saved-phones.ts), several per version: each one's id, data disk, lock and
// folder (wasmdroid-phones-<v>/<id>/, beside savedDir), the list of a version's phones with their names (a missing
// name made up once, under the phone's lock), a phone's removal, a loaded phone added beside the others under a name
// of its own (and nothing of it left when it ends before its commit), a phone read under its own lock (freePhone), and
// the sweep of the data disks no tab runs.
//
//   node --test web/test/saved-phones.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { VERSIONS, lockOf, type AndroidVersion } from "../src/android-versions.ts";
import { savedLock } from "../src/phone-locks.ts";
import { NAME_OK } from "../src/phone-names.ts";
import { isSaved, isUnreadable, savedPhone, type SaveWriter } from "../src/saved-phone.ts";
import {
	LEGACY, addPhone, freePhone, listPhones, newPhoneId, newPhoneWriter, phoneDisk, phoneIds, phoneLock, phoneSlot, readInfo, removePhone, storeOf, sweepDisks, writeInfo,
	type PhoneKey, type PhoneSetup,
} from "../src/saved-phones.ts";
import { renameInfo } from "../src/phones-drawer.ts";
import { fakeLocks, heldNow, hold, settle } from "./fake-locks.ts";
import { fakeOpfs } from "./fake-opfs.ts";
import { fakeSave } from "./save-manifest.ts";

type Tree = Map<string, any>;
const A = "0123456789abcdef", B = "fedcba9876543210", C = "00000000000000c0";
const D16 = { ...fakeSave().m.data, name: "android16" };
const SETUP: PhoneSetup = { android: "17", screen: "1080p", cpus: 4, memoryMiB: 2048, variant: "full", language: "English", zone: "Helsinki", location: null, apps: { count: 2, names: ["Fennec", "Termux"] } };
const text = (b: Uint8Array) => new TextDecoder().decode(b);

/** `save` (a fakeSave) committed as phone `k`'s save in `root`. */
async function saved(k: PhoneKey, root: FileSystemDirectoryHandle, save = fakeSave()) {
	const s = await phoneSlot(k, root).begin();
	for (const [name, b] of save.parts) await s.put(name, b);
	await s.commit(save.m);
	return save;
}

/** A rand for madeUpName that never gives the same words twice in a row. */
function counter() {
	let i = 0;
	return (a: Uint32Array<ArrayBuffer>) => (a.set([i, i * 7, i * 3]), i++, a);
}

test("newPhoneId: 16 lowercase hex from the randomness given", () => {
	assert.equal(newPhoneId((a) => (a.set([0, 1, 0xab, 0xff, 16, 32, 0x7f, 0x80]), a)), "0001abff10207f80");
	const x = newPhoneId(), y = newPhoneId();
	assert.match(x, /^[0-9a-f]{16}$/);
	assert.notEqual(x, y);
});

test("phoneDisk: a phone's store is kwdisk:<name>-<version>-<id>, its id the disk's instance; the pre-v11 phone keeps kwdisk:<name>-<version>", () => {
	const store = (k: PhoneKey) => storeOf(phoneDisk(k));
	assert.deepEqual(phoneDisk({ v: "17", id: A }), { name: "android", version: "gpu1", instance: A });
	assert.equal(store({ v: "17", id: A }), `kwdisk:android-gpu1-${A}`);
	assert.equal(store({ v: "16", id: A }), `kwdisk:android16-gpu1-${A}`);
	assert.equal(store({ v: "15", id: B }), `kwdisk:android15-gpu1-${B}`);
	for (const v of ["15", "16", "17"] as const) assert.deepEqual(phoneDisk({ v, id: LEGACY }), VERSIONS[v].disk);
	assert.equal(store({ v: "17", id: LEGACY }), "kwdisk:android-gpu1");
});

test("phoneLock: wasmdroid.saved:<v>:<id>; the pre-v11 phone's is lockOf(v)", () => {
	assert.equal(phoneLock({ v: "17", id: A }), `wasmdroid.saved:17:${A}`);
	assert.equal(phoneLock({ v: "15", id: A }), savedLock("15", A));
	assert.equal(phoneLock({ v: "17", id: LEGACY }), "kwdisk:android");
	assert.equal(phoneLock({ v: "16", id: LEGACY }), lockOf("16"));
});

test("phoneSlot: a save goes into wasmdroid-phones-<v>/<id>/ (a, b, current) and never touches savedDir", async () => {
	const { root, tree } = fakeOpfs();
	const k = { v: "17", id: A } as const;
	const slot = phoneSlot(k, root);
	assert.deepEqual([slot.dir, slot.lock], [A, `wasmdroid.saved:17:${A}`]);
	const first = await saved(k, root);
	const dir = (tree as Tree).get("wasmdroid-phones-17").get(A) as Tree;
	assert.deepEqual([...dir.keys()].sort(), ["a", "b", "current"]);
	assert.equal(text(dir.get("current")), "a");
	assert.deepEqual([...(dir.get("a") as Tree).keys()].sort(), ["data.bin", "head.bin", "manifest.json", "p0.bin", "p1.bin"]);
	const again = await saved(k, root, fakeSave({ made: "2026-12-10T08:00:00Z" }));
	assert.equal(text(dir.get("current")), "b");
	const now = await slot.read();
	assert.deepEqual(isSaved(now) && now.manifest, again.m);
	assert.notDeepEqual(again.m, first.m);
	assert.deepEqual(new Uint8Array(await (await slot.file("b", "p1.bin")).arrayBuffer()), again.parts.get("p1.bin"));
	assert.equal((tree as Tree).has("wasmdroid-saved"), false, "savedDir is never made");
	assert.equal(await savedPhone("17").read(root), null);
	// The root given to phoneSlot wins over a method's.
	assert.ok(isSaved(await slot.read(fakeOpfs().root)));
	// A 16 phone's folder is 16's; the pre-v11 phone's slot is savedPhone's folder and lock.
	await saved({ v: "16", id: A }, root, fakeSave({ data: D16 }));
	assert.ok((tree as Tree).get("wasmdroid-phones-16").has(A));
	const legacy = phoneSlot({ v: "17", id: LEGACY }, root);
	assert.deepEqual([legacy.dir, legacy.lock], ["wasmdroid-saved", "kwdisk:android"]);
	await saved({ v: "17", id: LEGACY }, root);
	assert.ok(isSaved(await savedPhone("17").read(root)));
	assert.throws(() => phoneSlot({ v: "17", id: "../x" }, root), /not a phone id/);
});

test("listPhones: every saved phone of the version with its name and setup, and the pre-v11 phone, newest first; a folder without a committed save is not listed", async () => {
	const { root, tree } = fakeOpfs();
	const locks = fakeLocks();
	const v: AndroidVersion = "17";
	await saved({ v, id: LEGACY }, root, fakeSave({ phoneId: "L", made: "2026-12-05T08:00:00Z" }));
	await writeInfo({ v, id: LEGACY }, { name: "old phone", setup: null }, root);
	const a = await saved({ v, id: A }, root, fakeSave({ phoneId: "A", made: "2026-12-09T08:00:00Z" }));
	await writeInfo({ v, id: A }, { name: "work phone", setup: SETUP }, root);
	const b = await saved({ v, id: B }, root, fakeSave({ phoneId: "B", made: "2026-12-10T08:00:00Z" }));
	await writeInfo({ v, id: B }, { name: "test-b", setup: null }, root);
	// A save begun and never committed, and a folder with only its name: not listed.
	const half = await phoneSlot({ v, id: C }, root).begin();
	await half.put("head.bin", new Uint8Array(10));
	await writeInfo({ v, id: "00000000000000d0" }, { name: "no save", setup: null }, root);
	// A save this page cannot read: listed last.
	await saved({ v, id: "00000000000000e0" }, root, fakeSave({ phoneId: "E", made: "2026-12-11T08:00:00Z" }));
	await writeInfo({ v, id: "00000000000000e0" }, { name: "newer release", setup: null }, root);
	const e = (tree as Tree).get("wasmdroid-phones-17").get("00000000000000e0") as Tree;
	const em = JSON.parse(text((e.get("a") as Tree).get("manifest.json")));
	(e.get("a") as Tree).set("manifest.json", new TextEncoder().encode(JSON.stringify({ ...em, format: "unkernel-android-snapshot 3" })));
	// Another version's phone and a stray file in the folder: not 17's phones.
	await saved({ v: "16", id: A }, root, fakeSave({ data: D16 }));
	(tree as Tree).get("wasmdroid-phones-17").set("notes.txt", new Uint8Array(1));
	const list = await listPhones(v, { root, locks });
	assert.deepEqual(list.map((p) => [p.key.id, p.info.name]), [[B, "test-b"], [A, "work phone"], [LEGACY, "old phone"], ["00000000000000e0", "newer release"]]);
	assert.deepEqual(list.map((p) => p.key.v), ["17", "17", "17", "17"]);
	assert.deepEqual(list[1]!.info.setup, SETUP);
	assert.equal(list[0]!.info.setup, null);
	assert.deepEqual(list.slice(0, 3).map((p) => isSaved(p.saved) && p.saved.manifest), [b.m, a.m, (await savedPhone(v).read(root) as { manifest: unknown }).manifest]);
	assert.ok(isUnreadable(list[3]!.saved));
	assert.deepEqual(await listPhones("16", { root, locks }).then((l) => l.map((p) => p.key)), [{ v: "16", id: A }]);
	assert.deepEqual(await listPhones("15", { root, locks }), [], "no folder: no phones, and none made");
	assert.equal((tree as Tree).has("wasmdroid-phones-15"), false);
});

test("setup: a phone's memory and kind are kept with its setup; an older phone.json reads null and \"full\"", async () => {
	const { root } = fakeOpfs();
	const k: PhoneKey = { v: "17", id: A };
	const lite: PhoneSetup = { ...SETUP, screen: "480p", memoryMiB: 1536, variant: "lite" };
	await writeInfo(k, { name: "small one", setup: lite }, root);
	assert.deepEqual((await readInfo(k, root))!.setup, lite);
	const { memoryMiB: _m, variant: _v, ...older } = SETUP;
	await writeInfo(k, { name: "older one", setup: older as PhoneSetup }, root);
	assert.deepEqual((await readInfo(k, root))!.setup, { ...older, memoryMiB: null, variant: "full" });
	// A memory that is no whole number of MiB is not known; a kind of neither is a full phone's.
	for (const [memoryMiB, variant] of [[-1, "lite"], [1.5, "full"], ["1536", "tiny"]] as const) {
		await writeInfo(k, { name: "odd one", setup: { ...SETUP, memoryMiB, variant } as unknown as PhoneSetup }, root);
		assert.deepEqual((await readInfo(k, root))!.setup, { ...SETUP, memoryMiB: null, variant: variant === "lite" ? "lite" : "full" }, JSON.stringify([memoryMiB, variant]));
	}
});

test("listPhones: a phone without phone.json gets a made-up name once, the same at the next list", async () => {
	const { root, tree } = fakeOpfs();
	const locks = fakeLocks();
	const v: AndroidVersion = "17";
	await saved({ v, id: A }, root, fakeSave({ made: "2026-12-09T08:00:00Z" }));
	await writeInfo({ v, id: A }, { name: "hallowing-woods-01", setup: null }, root);
	await saved({ v, id: B }, root, fakeSave({ made: "2026-12-10T08:00:00Z" }));
	await saved({ v, id: LEGACY }, root, fakeSave({ made: "2026-12-01T08:00:00Z" }));
	// The first made-up name is taken by A: B gets another.
	const first = await listPhones(v, { root, locks, rand: counter() });
	const nameB = first[0]!.info.name, nameL = first[2]!.info.name;
	assert.match(nameB, NAME_OK);
	assert.notEqual(nameB, "hallowing-woods-01");
	assert.notEqual(nameB, nameL);
	assert.deepEqual(first.map((p) => p.info.setup), [null, null, null]);
	const phones = (tree as Tree).get("wasmdroid-phones-17") as Tree;
	assert.deepEqual(JSON.parse(text((phones.get(B) as Tree).get("phone.json"))), { name: nameB, setup: null });
	assert.deepEqual(JSON.parse(text(phones.get("legacy.json"))), { name: nameL, setup: null });
	assert.equal((tree as Tree).get("wasmdroid-saved").has("legacy.json"), false, "the pre-v11 phone's name is beside its folder, not in it");
	const again = await listPhones(v, { root, locks, rand: counter() });
	assert.deepEqual(again.map((p) => p.info.name), first.map((p) => p.info.name));
	// Taken under the phone's own lock; a phone another tab runs shows its made-up name unsaved.
	assert.ok(locks.asked.includes(`wasmdroid.saved:17:${B} exclusive ifAvailable`));
	assert.ok(locks.asked.includes("kwdisk:android exclusive ifAvailable"));
	await saved({ v, id: C }, root, fakeSave({ made: "2026-12-11T08:00:00Z" }));
	const release = await hold(locks, savedLock(v, C));
	const held = await listPhones(v, { root, locks, rand: counter() });
	assert.equal(held[0]!.key.id, C);
	assert.match(held[0]!.info.name, NAME_OK);
	assert.ok(!held.slice(1).some((p) => p.info.name === held[0]!.info.name));
	assert.equal((phones.get(C) as Tree).has("phone.json"), false, "not written while its lock is held");
	release();
	const free = await listPhones(v, { root, locks, rand: counter() });
	assert.deepEqual(JSON.parse(text((phones.get(C) as Tree).get("phone.json"))), { name: free[0]!.info.name, setup: null });
	assert.deepEqual(await heldNow(locks), []);
});

test("removePhone: its folder goes; other phones, savedDir and the disks stay", async (t) => {
	const { root, tree } = fakeOpfs();
	const v: AndroidVersion = "17";
	await saved({ v, id: LEGACY }, root);
	await writeInfo({ v, id: LEGACY }, { name: "old phone", setup: null }, root);
	await saved({ v, id: A }, root);
	await writeInfo({ v, id: A }, { name: "a", setup: null }, root);
	await saved({ v, id: B }, root);
	await saved({ v: "16", id: A }, root, fakeSave({ data: D16 }));
	// No IndexedDB call: a removal never touches a data disk.
	const idb: string[] = [];
	const g = globalThis as { indexedDB?: unknown };
	g.indexedDB = new Proxy({}, { get: (_, p) => (idb.push(String(p)), () => { throw new Error("IndexedDB used"); }) });
	t.after(() => void delete g.indexedDB);
	await removePhone({ v, id: A }, root);
	const phones = (tree as Tree).get("wasmdroid-phones-17") as Tree;
	assert.deepEqual([...phones.keys()].sort(), [B, "legacy.json"].sort());
	assert.ok(isSaved(await phoneSlot({ v, id: B }, root).read()));
	assert.ok(isSaved(await savedPhone(v).read(root)));
	assert.ok((tree as Tree).get("wasmdroid-phones-16").has(A), "16's phone of the same id stays");
	assert.deepEqual(idb, []);
	assert.deepEqual((await listPhones(v, { root, locks: fakeLocks() })).map((p) => p.key.id).sort(), [B, LEGACY].sort());
	// Again, or a phone never saved: nothing to remove.
	await removePhone({ v, id: A }, root);
	await removePhone({ v: "15", id: A }, root);
	await assert.rejects(removePhone({ v, id: "wasmdroid-saved" }, root), /not a phone id/);
	assert.ok(isSaved(await savedPhone(v).read(root)));
});

test("removePhone: the pre-v11 phone's removal is savedDir's and legacy.json's", async () => {
	const { root, tree } = fakeOpfs();
	const v: AndroidVersion = "17";
	await saved({ v, id: LEGACY }, root);
	await writeInfo({ v, id: LEGACY }, { name: "old phone", setup: null }, root);
	await saved({ v, id: A }, root);
	await saved({ v: "16", id: LEGACY }, root, fakeSave({ data: D16 }));
	await removePhone({ v, id: LEGACY }, root);
	assert.equal((tree as Tree).has("wasmdroid-saved"), false);
	assert.deepEqual([...((tree as Tree).get("wasmdroid-phones-17") as Tree).keys()], [A]);
	assert.ok((tree as Tree).has("wasmdroid-saved-16"), "16's pre-v11 phone stays");
	assert.deepEqual((await listPhones(v, { root, locks: fakeLocks() })).map((p) => p.key.id), [A]);
});

test("addPhone: a loaded file whose name is taken is added as <name>-2 beside the first", async () => {
	const { root, tree } = fakeOpfs();
	const v: AndroidVersion = "17";
	const first = await saved({ v, id: A }, root, fakeSave({ phoneId: "P", made: "2026-12-09T08:00:00Z" }));
	await writeInfo({ v, id: A }, { name: "Pixel", setup: SETUP }, root);
	const file = fakeSave({ phoneId: "P", made: "2026-12-10T08:00:00Z", name: "Pixel" });
	const put = async (s: SaveWriter) => { for (const [n, b] of file.parts) await s.put(n, b); };
	const got = await addPhone(v, file.m, put, { id: B, root });
	assert.deepEqual(got.key, { v, id: B });
	assert.equal(got.name, "Pixel-2");
	assert.deepEqual(got.saved.manifest, file.m);
	const list = await listPhones(v, { root, locks: fakeLocks() });
	assert.deepEqual(list.map((p) => [p.key.id, p.info.name, p.info.setup]), [[B, "Pixel-2", null], [A, "Pixel", SETUP]]);
	assert.deepEqual(isSaved(list[1]!.saved) && list[1]!.saved.manifest, first.m, "the first stays as it was");
	// Once more, in any case: -3.
	const third = await addPhone(v, { ...file.m, name: "pixel" }, put, { id: C, root });
	assert.equal(third.name, "pixel-3");
	// A 16 phone of the same name is 16's own: no suffix.
	const f16 = fakeSave({ data: D16, name: "Pixel" });
	const in16 = await addPhone("16", f16.m, async (s) => { for (const [n, b] of f16.parts) await s.put(n, b); }, { id: A, root });
	assert.equal(in16.name, "Pixel");
	assert.ok((tree as Tree).get("wasmdroid-phones-16").has(A));
});

test("addPhone: a file with no name or a bad one gets a made-up name; no phone is replaced", async () => {
	const { root } = fakeOpfs();
	const v: AndroidVersion = "17";
	await saved({ v, id: LEGACY }, root, fakeSave({ phoneId: "L" }));
	await saved({ v, id: A }, root, fakeSave({ phoneId: "A" }));
	await writeInfo({ v, id: A }, { name: "mine", setup: null }, root);
	const names: string[] = [];
	for (const [i, name] of [undefined, "a/b", "x".repeat(41), "  "].entries()) {
		const f = fakeSave({ phoneId: `F${i}`, ...(name === undefined ? {} : { name }) });
		const id = newPhoneId();
		const got = await addPhone(v, f.m, async (s) => { for (const [n, b] of f.parts) await s.put(n, b); }, { id, root });
		assert.match(got.name, /^[a-z]+-[a-z]+-\d\d$/, `name ${i}`);
		names.push(got.name);
	}
	assert.equal(new Set([...names, "mine"]).size, 5, "every made-up name differs from the others");
	const list = await listPhones(v, { root, locks: fakeLocks() });
	assert.equal(list.length, 6);
	assert.equal((list.find((p) => p.key.id === A)!.saved as { manifest: { phoneId: string } }).manifest.phoneId, "A");
	assert.equal((list.find((p) => p.key.id === LEGACY)!.saved as { manifest: { phoneId: string } }).manifest.phoneId, "L");
	// An id that already holds a save is refused, and a failed write keeps nothing.
	const f = fakeSave({ phoneId: "Z" });
	await assert.rejects(addPhone(v, f.m, async () => {}, { id: A, root }), /already/);
	assert.equal((list.find((p) => p.key.id === A)!.saved as { manifest: { phoneId: string } }).manifest.phoneId, "A");
	await assert.rejects(addPhone(v, f.m, async (s) => { await s.put("head.bin", new Uint8Array(10)); }, { id: C, root }), /incomplete/);
	assert.equal(await phoneSlot({ v, id: C }, root).read(), null);
	assert.equal((list.length), (await listPhones(v, { root, locks: fakeLocks() })).length);
	// newPhoneWriter: the writer a received share commits itself; the name comes with its commit.
	const w = await newPhoneWriter(v, C, f.m, root);
	for (const [n, b] of f.parts) await w.put(n, b);
	assert.equal(w.name, null);
	await w.commit(f.m);
	assert.match(w.name ?? "", /^[a-z]+-[a-z]+-\d\d$/);
	await w.abort();
	assert.ok(isSaved(await phoneSlot({ v, id: C }, root).read()), "an abort after the commit keeps the phone");
});

test("newPhoneWriter: a receive or load that ends before its commit leaves no folder of its id; other phones stay", async () => {
	const { root } = fakeOpfs();
	const v: AndroidVersion = "17", f = fakeSave({ phoneId: "N" });
	await saved({ v, id: A }, root, fakeSave({ phoneId: "A" }));
	const w = await newPhoneWriter(v, C, f.m, root);
	const [first] = f.parts;
	await w.put(first![0], first![1]);
	assert.deepEqual(await phoneIds(v, root), [C, A].sort(), "the folder exists while it is written");
	await w.abort();
	assert.deepEqual(await phoneIds(v, root), [A]);
	await assert.rejects(addPhone(v, f.m, async (s) => { await s.put("head.bin", new Uint8Array(10)); }, { id: B, root }), /incomplete/);
	assert.deepEqual(await phoneIds(v, root), [A]);
	assert.ok(isSaved(await phoneSlot({ v, id: A }, root).read()));
});

test("freePhone: a phone read under its own lock, the pre-v11 one under lockOf(v); \"held\" while another tab has it", async () => {
	const { root } = fakeOpfs();
	const locks = fakeLocks();
	await saved({ v: "17", id: LEGACY }, root, fakeSave({ phoneId: "L" }));
	await saved({ v: "17", id: A }, root, fakeSave({ phoneId: "A" }));
	const read = (k: PhoneKey) => freePhone(locks, k, async (slot) => {
		const r = await slot.read();
		return isSaved(r) ? r.manifest.phoneId : null;
	}, root);
	assert.equal(await read({ v: "17", id: LEGACY }), "L", "the pre-v11 phone's own slot");
	assert.equal(await read({ v: "17", id: A }), "A");
	const v10 = await hold(locks, lockOf("17"));
	assert.equal(await read({ v: "17", id: LEGACY }), "held");
	assert.equal(await read({ v: "17", id: A }), "A");
	v10();
	await settle();
	const tab = await hold(locks, savedLock("17", A));
	assert.equal(await read({ v: "17", id: A }), "held");
	assert.equal(await read({ v: "17", id: LEGACY }), "L");
	tab();
});

test("sweepDisks: deletes per-phone disks whose lock is free; keeps a running phone's and every pre-v11 disk", async () => {
	const locks = fakeLocks();
	const dbs = [
		"kwdisk:android-gpu1", "kwdisk:android15-gpu1", "kwdisk:android16-gpu1", `kwdisk:android-gpu1-${A}`, `kwdisk:android-gpu1-${B}`,
		`kwdisk:android16-gpu1-${C}`, `kwdisk:android15-gpu1-${A}`, "kwdisk:kwdata-v1", "kwdisk:android-gpu1-xyz", `kwdisk:android-gpu1-${A}-x`,
		`kwdisk:android-gpu0-${A}`, "unkernel-session-1",
	];
	const release = await hold(locks, savedLock("17", B));
	const removed: string[] = [], during: string[][] = [];
	const gone = await sweepDisks({
		locks, databases: async () => [...dbs.map((name) => ({ name })), {}],
		remove: async (name) => {
			during.push(await heldNow(locks));
			removed.push(name);
		},
	});
	assert.deepEqual(gone, [`kwdisk:android-gpu1-${A}`, `kwdisk:android16-gpu1-${C}`, `kwdisk:android15-gpu1-${A}`]);
	assert.deepEqual(removed, gone);
	// Each removed while its phone's lock was held by the sweep, so no tab starts it meanwhile.
	assert.ok(during[0]!.includes(`wasmdroid.saved:17:${A} exclusive`), during[0]!.join());
	assert.ok(during[1]!.includes(`wasmdroid.saved:16:${C} exclusive`), during[1]!.join());
	release();
	// A removal that fails is not in the list; the others go on.
	const failed = await sweepDisks({ locks, databases: async () => [{ name: `kwdisk:android-gpu1-${A}` }, { name: `kwdisk:android-gpu1-${B}` }], remove: async (n) => { if (n.endsWith(A)) throw new Error("blocked"); } });
	assert.deepEqual(failed, [`kwdisk:android-gpu1-${B}`]);
	// No list of databases: nothing.
	assert.deepEqual(await sweepDisks({ locks, databases: async () => { throw new Error("no databases()"); }, remove: async () => assert.fail("removed") }), []);
	assert.deepEqual(await heldNow(locks), []);
});

test("phones: the agent's mark outlives a rename and a save by the person", async () => {
	const { root, tree } = fakeOpfs();
	const v: AndroidVersion = "17", k = { v, id: A };
	const json = (id: string) => JSON.parse(text(((tree as Tree).get("wasmdroid-phones-17").get(id) as Tree).get("phone.json")));
	await saved(k, root);
	await writeInfo(k, { name: "shopping", setup: null, by: "agent" }, root);
	assert.deepEqual(await readInfo(k, root), { name: "shopping", setup: null, by: "agent" });
	assert.deepEqual(json(A), { name: "shopping", setup: null, by: "agent" });
	// The drawer's rename, then a save by the person (its name, then its setup: tabSaved and keepSetup), name no mark.
	await renameInfo(k, "groceries", root);
	await writeInfo(k, { name: "groceries", setup: null }, root);
	await writeInfo(k, { name: "groceries", setup: SETUP }, root);
	assert.deepEqual(await readInfo(k, root), { name: "groceries", setup: SETUP, by: "agent" });
	assert.deepEqual(json(A), { name: "groceries", setup: SETUP, by: "agent" });
	const list = await listPhones(v, { root, locks: fakeLocks() });
	assert.deepEqual(list.map((p) => [p.key.id, p.info.by]), [[A, "agent"]]);
	// A person's phone has none, and phone.json without it or with another value is a person's.
	await saved({ v, id: B }, root);
	await writeInfo({ v, id: B }, { name: "mine", setup: null }, root);
	assert.deepEqual(await readInfo({ v, id: B }, root), { name: "mine", setup: null });
	assert.deepEqual(json(B), { name: "mine", setup: null });
	((tree as Tree).get("wasmdroid-phones-17").get(B) as Tree).set("phone.json", new TextEncoder().encode(JSON.stringify({ name: "mine", setup: null, by: "person" })));
	assert.deepEqual(await readInfo({ v, id: B }, root), { name: "mine", setup: null });
	await writeInfo({ v, id: B }, { name: "mine 2", setup: null }, root);
	assert.deepEqual(json(B), { name: "mine 2", setup: null });
});

test("phones: a loaded file or a received share never carries the mark", async () => {
	const { root, tree } = fakeOpfs();
	const v: AndroidVersion = "17";
	const put = (f: ReturnType<typeof fakeSave>) => async (s: SaveWriter) => { for (const [n, b] of f.parts) await s.put(n, b); };
	// A file whose manifest says it is an agent's, and a folder whose stale phone.json carries the mark: neither passes.
	const file = fakeSave({ name: "shopping" });
	const marked = { ...file.m, by: "agent" } as typeof file.m;
	await writeInfo({ v, id: B }, { name: "stale", setup: null, by: "agent" }, root);
	const got = await addPhone(v, marked, put(file), { id: B, root });
	assert.equal(got.name, "shopping");
	assert.deepEqual(await readInfo(got.key, root), { name: "shopping", setup: null });
	assert.deepEqual(JSON.parse(text(((tree as Tree).get("wasmdroid-phones-17").get(B) as Tree).get("phone.json"))), { name: "shopping", setup: null });
	// A received share commits through newPhoneWriter: the same.
	const share = fakeSave({ name: "shared" });
	await writeInfo({ v, id: C }, { name: "stale too", setup: null, by: "agent" }, root);
	const w = await newPhoneWriter(v, C, { ...share.m, by: "agent" } as typeof share.m, root);
	await put(share)(w);
	await w.commit(share.m);
	assert.deepEqual(await readInfo({ v, id: C }, root), { name: "shared", setup: null });
	assert.ok((await listPhones(v, { root, locks: fakeLocks() })).every((p) => p.info.by === undefined));
});
