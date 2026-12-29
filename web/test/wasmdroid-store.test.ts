// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The wasmdroid file store (src/wasmdroid-store.ts) over an in-memory directory that stands in for OPFS, and over
// memoryStore().
//
//   node --test web/test/wasmdroid-store.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { deleteAll, fileNameOf, memoryStore, openStore, storedBytes, type Store, type StoreItem } from "../src/wasmdroid-store.ts";
import { fakeOpfs } from "./fake-opfs.ts";

const notFound = () => Object.assign(new Error("not found"), { name: "NotFoundError" });

type Files = Map<string, Uint8Array<ArrayBuffer>>;

/** A flat directory with writable files; `withMove: false` leaves out FileSystemFileHandle.move() as Firefox does. */
function fakeDir(files: Files = new Map(), { withMove = true } = {}) {
	const dir = (): FileSystemDirectoryHandle => {
		const fileHandle = (name: string) => ({
			kind: "file",
			name,
			async getFile() {
				const d = files.get(name);
				if (!d) throw notFound();
				return new Blob([d]);
			},
			async createWritable() {
				const parts: Uint8Array<ArrayBuffer>[] = [];
				return {
					async write(d: Uint8Array<ArrayBuffer> | Blob) {
						parts.push(d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : d.slice());
					},
					async close() { files.set(name, new Uint8Array(await new Blob(parts).arrayBuffer())); },
					async abort() {},
				};
			},
			...(withMove ? { async move(to: string) { files.set(to, files.get(name)!); files.delete(name); } } : {}),
		});
		return {
			kind: "directory",
			async getFileHandle(name: string, o?: { create?: boolean }) {
				if (!files.has(name)) {
					if (!o?.create) throw notFound();
					files.set(name, new Uint8Array(0));
				}
				return fileHandle(name);
			},
			async removeEntry(name: string) {
				if (!files.delete(name)) throw notFound();
			},
			async *keys() { yield* [...files.keys()]; },
		} as unknown as FileSystemDirectoryHandle;
	};
	return { files, dir: dir() };
}

/** The root that openStore("17") opens "wasmdroid" in. */
function fakeRoot(inner: FileSystemDirectoryHandle): FileSystemDirectoryHandle {
	return { async getDirectoryHandle(name: string) { assert.equal(name, "wasmdroid"); return inner; } } as unknown as FileSystemDirectoryHandle;
}

const itemOf = (key: string, data: Uint8Array): StoreItem => ({ key, url: `/x/${key}`, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") });
const stream = (...parts: Uint8Array[]) => new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(p); c.close(); } });
const data = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * seed) & 255);

async function stores(): Promise<{ name: string; store: Store; files?: Files }[]> {
	const { files, dir } = fakeDir();
	const nomove = fakeDir(new Map(), { withMove: false });
	return [
		{ name: "opfs", store: await openStore("17", fakeRoot(dir)), files },
		{ name: "opfs without move()", store: await openStore("17", fakeRoot(nomove.dir)), files: nomove.files },
		{ name: "memory", store: memoryStore() },
	];
}

test("fileNameOf: key and the first 16 hex of the sha", () => {
	assert.equal(fileNameOf({ key: "snapshot", url: "", bytes: 1, sha256: "ab".repeat(32) }), "snapshot-abababababababab.bin");
});

test("put then has and response give the bytes", async () => {
	for (const { name, store, files } of await stores()) {
		const d = data(3000, 7), item = itemOf("kernel", d);
		assert.equal(await store.has(item), false, name);
		assert.equal(await store.response(item), null, name);
		let seen = 0;
		await store.put(item, stream(d.subarray(0, 1000), d.subarray(1000)), (n) => (seen += n));
		assert.equal(seen, 3000, name);
		assert.equal(await store.has(item), true, name);
		assert.deepEqual(new Uint8Array(await (await store.response(item))!.arrayBuffer()), d, name);
		if (files) assert.deepEqual([...files.keys()], [fileNameOf(item)], `${name}: no temp file left`);
	}
});

test("each tab writes its own temporary file (openStore's tag); a file another tab stored meanwhile is kept, not moved over", async () => {
	const { files, dir } = fakeDir();
	const one = await openStore("17", fakeRoot(dir), { tag: 0 }), two = await openStore("17", fakeRoot(dir), { tag: 1 });
	const d = data(3000, 7), item = itemOf("kernel", d), name = fileNameOf(item);
	// Tab 0's download waits after its first part.
	let more!: () => void;
	const gate = new Promise<void>((r) => { more = r; });
	const slow = new ReadableStream<Uint8Array>({ async start(c) { c.enqueue(d.subarray(0, 1000)); await gate; c.enqueue(d.subarray(1000)); c.close(); } });
	const first = one.put(item, slow, () => {});
	await new Promise((r) => setTimeout(r, 10));
	assert.deepEqual([...files.keys()], [`${name}.0.tmp`]);
	await two.put(item, stream(d), () => {});
	assert.deepEqual([...files.keys()].sort(), [name, `${name}.0.tmp`].sort(), "tab 1 stored it beside tab 0's own temporary file");
	const stored = files.get(name);
	more();
	await first;
	assert.deepEqual([...files.keys()], [name], "tab 0's temporary file goes");
	assert.equal(files.get(name), stored, "the file tab 1 stored is not moved over");
	assert.equal(await one.has(item), true);
});

test("put with a wrong sha256 rejects and leaves no file", async () => {
	for (const { name, store, files } of await stores()) {
		const d = data(500, 3), item = itemOf("data", d);
		const bad = data(500, 5);
		await assert.rejects(store.put(item, stream(bad), () => {}), /sha256/, name);
		assert.equal(await store.has(item), false, name);
		assert.equal(await store.response(item), null, name);
		if (files) assert.deepEqual([...files.keys()], [], `${name}: no .bin or .tmp`);
	}
});

test("a body of the wrong length rejects even when written whole", async () => {
	for (const { name, store } of await stores()) {
		const d = data(500, 3), item = { ...itemOf("data", d), bytes: 600 };
		await assert.rejects(store.put(item, stream(d), () => {}), /bytes/, name);
		assert.equal(await store.has(item), false, name);
	}
});

test("an aborted put leaves no file", async () => {
	for (const { name, store, files } of await stores()) {
		const d = data(2000, 9), item = itemOf("snapshot", d);
		const ac = new AbortController();
		const body = new ReadableStream<Uint8Array>({
			start(c) { c.enqueue(d.subarray(0, 1000)); },
			pull(c) { ac.abort(new Error("stop")); c.enqueue(d.subarray(1000)); c.close(); },
		});
		await assert.rejects(store.put(item, body, () => {}, ac.signal), /stop/, name);
		assert.equal(await store.has(item), false, name);
		if (files) assert.deepEqual([...files.keys()], [], `${name}: no .bin or .tmp`);
	}
});

test("a failing body leaves no file", async () => {
	for (const { name, store, files } of await stores()) {
		const d = data(100, 2), item = itemOf("front", d);
		const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(d.subarray(0, 50)); }, pull(c) { c.error(new Error("network lost")); } });
		await assert.rejects(store.put(item, body, () => {}), /network lost/, name);
		assert.equal(await store.has(item), false, name);
		if (files) assert.deepEqual([...files.keys()], [], name);
	}
});

test("a partial file under the final name is not trusted", async () => {
	const d = data(400, 11), item = itemOf("front", d);
	const { dir } = fakeDir(new Map([[fileNameOf(item), d.subarray(0, 399)]]));
	const store = await openStore("17", fakeRoot(dir));
	assert.equal(await store.has(item), false);
	assert.equal(await store.response(item), null);
});

test("prune keeps only the listed items", async () => {
	for (const { name, store, files } of await stores()) {
		const items = [data(100, 1), data(200, 2), data(300, 3)].map((d, i) => ({ item: itemOf(`k${i}`, d), d }));
		for (const { item, d } of items) await store.put(item, stream(d), () => {});
		if (files) files.set("old.bin.tmp", new Uint8Array(1));
		await store.prune([items[1]!.item]);
		assert.deepEqual([await store.has(items[0]!.item), await store.has(items[1]!.item), await store.has(items[2]!.item)], [false, true, false], name);
		if (files) assert.deepEqual([...files.keys()], [fileNameOf(items[1]!.item)], name);
	}
});

test("file() gives the stored bytes; remove() deletes them; a stale switch-*.bin not in keep is pruned", async () => {
	for (const { name, store, files } of await stores()) {
		const d = data(700, 13), item = itemOf("full-1080-4", d);
		assert.equal(await store.file(item), null, name);
		await store.put(item, stream(d), () => {});
		const got = await store.file(item);
		assert.ok(got, name);
		assert.deepEqual(new Uint8Array(await got.arrayBuffer()), d, name);
		assert.equal(await store.file({ ...item, bytes: 699 }), null, `${name}: a file of another size is not the item`);
		await store.remove(item);
		assert.equal(await store.has(item), false, name);
		assert.equal(await store.file(item), null, name);
		await store.remove(item);
		if (files) assert.deepEqual([...files.keys()], [], name);

		const kept = itemOf("full-1080-8", data(300, 5));
		const stale = itemOf("switch", data(40, 3)), current = itemOf("switch", data(50, 7));
		await store.put(kept, stream(data(300, 5)), () => {});
		await store.put(stale, stream(data(40, 3)), () => {});
		await store.put(current, stream(data(50, 7)), () => {});
		await store.prune([kept, current]);
		assert.deepEqual([await store.has(kept), await store.has(stale), await store.has(current)], [true, false, true], name);
		if (files) assert.deepEqual([...files.keys()].sort(), [fileNameOf(kept), fileNameOf(current)].sort(), name);
	}
});

test("opfsPath is wasmdroid/<file> on OPFS and null in memory", async () => {
	const item = itemOf("snapshot", data(10, 1));
	const [opfs, , mem] = await stores();
	assert.equal(opfs!.store.persistent, true);
	assert.equal(opfs!.store.opfsPath(item), `wasmdroid/${fileNameOf(item)}`);
	assert.equal(mem!.store.persistent, false);
	assert.equal(mem!.store.opfsPath(item), null);
});

test("openStore falls back to memory when the directory is refused", async () => {
	const root = { async getDirectoryHandle() { throw new Error("denied"); } } as unknown as FileSystemDirectoryHandle;
	const store = await openStore("17", root);
	assert.equal(store.persistent, false);
	assert.equal(store.opfsPath(itemOf("a", data(1, 1))), null);
});

/** A root whose "wasmdroid" folder is `inner` (or missing), recording removeEntry calls. */
function deletableRoot(inner: FileSystemDirectoryHandle | null, removeError?: unknown, refusals = Infinity) {
	const removed: [string, unknown][] = [];
	const asked: unknown[] = [];
	const root = {
		async getDirectoryHandle(_name: string, o?: { create?: boolean }) {
			asked.push(o);
			if (!inner) throw notFound();
			return inner;
		},
		async removeEntry(name: string, o?: unknown) {
			removed.push([name, o]);
			if (removeError && removed.length <= refusals) throw removeError;
		},
	} as unknown as FileSystemDirectoryHandle;
	return { root, removed, asked };
}

test("deleteAll: removes the wasmdroid folder with every file in it, .tmp too, and gives their bytes", async () => {
	const { dir } = fakeDir(new Map([["a-0123.bin", new Uint8Array(3)], ["b-4567.bin.tmp", new Uint8Array(2)]]));
	const { root, removed } = deletableRoot(dir);
	assert.equal(await deleteAll("17", root), 5);
	assert.deepEqual(removed, [["wasmdroid", { recursive: true }]]);
});

test("deleteAll: no wasmdroid folder gives 0 and removes nothing", async () => {
	const { root, removed, asked } = deletableRoot(null);
	assert.equal(await deleteAll("17", root), 0);
	assert.equal(removed.length, 0);
	assert.ok(asked.every((o) => !(o as { create?: boolean } | undefined)?.create));
});

test("deleteAll: a refused removal rejects", async () => {
	const { dir } = fakeDir(new Map([["a-0123.bin", new Uint8Array(3)]]));
	const { root } = deletableRoot(dir, { name: "NoModificationAllowedError" });
	await assert.rejects(deleteAll("17", root, 0), { name: "NoModificationAllowedError" });
});

test("deleteAll: a removal refused every time is tried 5 times, then rejects", async () => {
	const { dir } = fakeDir(new Map([["a-0123.bin", new Uint8Array(3)]]));
	const { root, removed } = deletableRoot(dir, { name: "InvalidModificationError" });
	await assert.rejects(deleteAll("17", root, 0), { name: "InvalidModificationError" });
	assert.equal(removed.length, 5);
});

test("deleteAll: a removal refused twice and then allowed succeeds on the third try", async () => {
	const { dir } = fakeDir(new Map([["a-0123.bin", new Uint8Array(3)]]));
	const { root, removed } = deletableRoot(dir, { name: "NoModificationAllowedError" }, 2);
	assert.equal(await deleteAll("17", root, 0), 3);
	assert.equal(removed.length, 3);
});

test("16's store prunes only wasmdroid-16", async () => {
	const { root, tree } = fakeOpfs();
	tree.set("wasmdroid", new Map([["kernel-17.bin", new Uint8Array(3)]]));
	tree.set("wasmdroid-16", new Map([["old.bin", new Uint8Array(2)]]));
	const store = await openStore("16", root);
	const d = data(100, 1), item = itemOf("kernel", d);
	await store.put(item, stream(d), () => {});
	assert.equal(store.opfsPath(item), `wasmdroid-16/${fileNameOf(item)}`);
	await store.prune([item]);
	assert.deepEqual([...(tree.get("wasmdroid-16") as Map<string, unknown>).keys()], [fileNameOf(item)]);
	assert.deepEqual([...(tree.get("wasmdroid") as Map<string, unknown>).keys()], ["kernel-17.bin"]);
});

test("deleteAll(\"16\") leaves wasmdroid's files", async () => {
	const { root, tree } = fakeOpfs();
	tree.set("wasmdroid", new Map([["kernel-17.bin", new Uint8Array(3)]]));
	tree.set("wasmdroid-16", new Map([["kernel-16.bin", new Uint8Array(2)]]));
	assert.equal(await deleteAll("16", root, 0), 2);
	assert.deepEqual([...tree.keys()], ["wasmdroid"]);
	assert.equal(await deleteAll("15", root, 0), 0, "15 has no folder");
	assert.equal(await deleteAll("17", root, 0), 3);
	assert.deepEqual([...tree.keys()], []);
});

test("storedBytes: the bytes of the files in a version's store folder, 0 with no folder, and none is made", async () => {
	const { root, tree } = fakeOpfs();
	assert.equal(await storedBytes("15", root), 0);
	assert.equal(tree.size, 0);
	const dir = await root.getDirectoryHandle("wasmdroid", { create: true });
	for (const [name, bytes] of [["a.bin", 5], ["b.bin", 7]] as const) {
		const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
		await out.write(new Uint8Array(bytes));
		await out.close();
	}
	assert.equal(await storedBytes("17", root), 12);
});
