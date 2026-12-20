// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A snapshot's data disk kept under another IndexedDB store (core/snapshot.ts onStore): the record names the new store
// with the disk's size, uid and generation, so the restore's disk check passes on that store and on no other disk; and
// another phone's store of the same format is not "another format version" (web/disk.ts otherFormatStore). A data disk's
// instance (DataDiskNameOptions.instance) is its own store of the format, and no log line names its value.
//
//   node --test test/snapshot-store.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { CowDisk, ZeroBase, type DiskSnapshotState, type OverlayStore } from "../js/core/block.ts";
import { onStore, snapshotDiskMismatch } from "../js/core/snapshot.ts";
import { dataDiskStore, otherFormatNote, otherFormatStore } from "../js/web/disk.ts";

const SIZE = 4294967296, UID = "3a7f00c0ffee", ID = "3f9c0a7d5e21b864";
const PHONE = `kwdisk:android-gpu1-${ID}`;
/** A set's data disk record, as the spike's E1 saw it. */
const SET: DiskSnapshotState = { name: "kwdisk:android-gpu1", identity: `store kwdisk:android-gpu1 android-gpu1 size=${SIZE} bs=4096 uid=${UID}`, gen: 1 };

/** A data disk on IndexedDB store `store` as openDataDisk leaves it (its uid and generation the store's). */
function diskOn(store: string, o: { uid?: string; gen?: number } = {}): CowDisk {
	const d = new CowDisk(new ZeroBase(SIZE), { store: { name: store } as unknown as OverlayStore });
	d.adoptStore({ keys: new Set(), initialized: true, gen: o.gen ?? 1, uid: o.uid ?? UID }, `${store.slice("kwdisk:".length)} size=${SIZE} bs=4096`);
	return d;
}

test("onStore: the record names the new store with the same size, uid and generation", () => {
	const other: DiskSnapshotState = { name: "android.erofs", identity: "base android.erofs 123", gen: 0 };
	const disks = [SET, other];
	const was = structuredClone(disks);
	const out = onStore(disks, 0, PHONE);
	assert.deepEqual(out, [{ name: PHONE, identity: `store ${PHONE} android-gpu1-${ID} size=${SIZE} bs=4096 uid=${UID}`, gen: 1 }, other]);
	assert.deepEqual(disks, was, "the snapshot's own list is left as it was");
	// A stamp, where a disk has one, goes with it.
	assert.equal(onStore([{ ...SET, stamp: "s" }], 0, PHONE)[0]!.stamp, "s");
});

test("onStore: snapshotDiskMismatch then passes for a disk on that store and fails for another uid or generation", () => {
	assert.equal(snapshotDiskMismatch(onStore([SET], 0, PHONE), [diskOn(PHONE)]), null);
	// Without the rewrite the phone's store is not the snapshot's disk.
	assert.match(snapshotDiskMismatch([SET], [diskOn(PHONE)]) ?? "", /is not the disk of the snapshot \(kwdisk:android-gpu1\)$/);
	assert.match(snapshotDiskMismatch(onStore([SET], 0, PHONE), [diskOn(PHONE, { uid: "0badc0de" })]) ?? "", /is not the disk of the snapshot/);
	assert.match(snapshotDiskMismatch(onStore([SET], 0, PHONE), [diskOn(PHONE, { gen: 2 })]) ?? "", /written after the snapshot \(generation 2, the snapshot has 1\)/);
	// Nor is another phone's store.
	assert.match(snapshotDiskMismatch(onStore([SET], 0, PHONE), [diskOn("kwdisk:android-gpu1-0000000000000001")]) ?? "", /is not the disk of the snapshot/);
});

test("onStore: the store it already names gives the same record", () => {
	assert.deepEqual(onStore([SET], 0, SET.name), [SET]);
	const moved = onStore([SET], 0, PHONE);
	assert.deepEqual(onStore(moved, 0, PHONE), moved);
	// Moved back, it is the set's record again.
	assert.deepEqual(onStore(moved, 0, SET.name), [SET]);
});

test("onStore: a record that is not a kwdisk store is refused", () => {
	const refused = (disks: DiskSnapshotState[], index: number, store: string) => assert.throws(() => onStore(disks, index, store), Error);
	refused([{ name: "android.erofs", identity: "base android.erofs 123", gen: 0 }], 0, PHONE);
	refused([{ name: "/tmp/data.img", identity: "file uid=7 size=4096", gen: 3 }], 0, PHONE);
	// Its name and identity disagree, or the two names in its identity do.
	refused([{ ...SET, name: "kwdisk:other" }], 0, PHONE);
	refused([{ ...SET, identity: `store kwdisk:android-gpu1 other size=${SIZE} bs=4096 uid=${UID}` }], 0, PHONE);
	// No disk there, or a store that is no kwdisk store.
	refused([SET], 1, PHONE);
	refused([SET], 0, "android-gpu1");
	refused([SET], 0, "kwdisk:a b");
});

test("otherFormatStore: compares the format version only; an instance's store is of its format", () => {
	// The version's store and two instances' stores of the same format: none is another format.
	for (const db of [PHONE, "kwdisk:android-gpu1", "kwdisk:android-gpu1-0000000000000001"]) assert.equal(otherFormatStore(db, "android", "gpu1"), false, db);
	// Another format version, its instances' stores too.
	assert.equal(otherFormatStore("kwdisk:android-gpu0", "android", "gpu1"), true);
	assert.equal(otherFormatStore("kwdisk:android-gpu0-0000000000000001", "android", "gpu1"), true);
	assert.equal(otherFormatStore("kwdisk:android-gpu1x", "android", "gpu1"), true);
	// Another disk's stores are not this one's at all.
	assert.equal(otherFormatStore("kwdisk:android15-gpu1", "android", "gpu1"), false);
	assert.equal(otherFormatStore("kwdisk:kwdata-v1", "android", "gpu1"), false);
	assert.equal(otherFormatStore("kwdisk:kwdata-v0", "kwdata", "v1"), true);
});

test("an instance: its store kwdisk:<name>-<version>-<instance> and its identity; the store's log name hides the value", () => {
	const { store, identity } = dataDiskStore(SIZE, { name: "android", version: "gpu1", instance: ID });
	assert.equal(store.name, PHONE);
	assert.equal(identity, `android-gpu1-${ID} size=${SIZE} bs=4096`);
	assert.equal(store.shown, "kwdisk:android-gpu1-<instance>");
	const plain = dataDiskStore(SIZE, { name: "android", version: "gpu1" });
	assert.deepEqual([plain.store.name, plain.store.shown, plain.identity], ["kwdisk:android-gpu1", "kwdisk:android-gpu1", `android-gpu1 size=${SIZE} bs=4096`]);
	assert.throws(() => dataDiskStore(SIZE, { name: "android", version: "gpu1", instance: "a b" }), /instance/);
});

test("otherFormatNote: counts the stores of other format versions and names none", () => {
	const dbs = [`kwdisk:android-gpu0-${ID}`, "kwdisk:android-gpu0", PHONE, "kwdisk:android-gpu1", "kwdisk:kwdata-v1"];
	assert.equal(otherFormatNote(dbs, "android", "gpu1"), "[host] data disk: IndexedDB also has 2 data disks of android saved by another format version; they are kept but not attached");
	assert.equal(otherFormatNote(dbs.slice(1), "android", "gpu1"), "[host] data disk: IndexedDB also has 1 data disk of android saved by another format version; it is kept but not attached");
	assert.equal(otherFormatNote([PHONE, "kwdisk:android-gpu1"], "android", "gpu1"), null);
	assert.ok(!otherFormatNote(dbs, "android", "gpu1")!.includes(ID));
});
