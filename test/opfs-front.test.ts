// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// opfsFrontReader (web/opfs.ts) over an in-memory directory that stands in
// for OPFS.
//
//   node --test test/opfs-front.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { opfsFrontReader } from "../js/web/opfs.ts";

const notFound = () => Object.assign(new Error("not found"), { name: "NotFoundError" });

/** A directory tree: a Uint8Array is a file, an object a directory. */
type Tree = { [name: string]: Tree | Uint8Array<ArrayBuffer> };

function fakeDir(tree: Tree) {
	const calls = { getFile: 0 };
	const dir = (t: Tree): FileSystemDirectoryHandle => ({
		kind: "directory",
		async getDirectoryHandle(name: string) {
			const e = t[name];
			if (!e || e instanceof Uint8Array) throw notFound();
			return dir(e);
		},
		async getFileHandle(name: string) {
			const e = t[name];
			if (!(e instanceof Uint8Array)) throw notFound();
			return { kind: "file", async getFile() { calls.getFile++; return new Blob([e]); } };
		},
	}) as unknown as FileSystemDirectoryHandle;
	return { root: dir(tree), calls };
}

const bytes: Uint8Array<ArrayBuffer> = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) & 255);

test("opfsFrontReader: reads slices", async () => {
	const { root, calls } = fakeDir({ wasmdroid: { "front-x.bin": bytes } });
	const r = await opfsFrontReader("wasmdroid/front-x.bin", 1000, root);
	assert.ok(r);
	assert.equal(r.bytes, 1000);
	assert.deepEqual(await r.read(0, 10), bytes.subarray(0, 10));
	assert.deepEqual(await r.read(990, 10), bytes.subarray(990, 1000));
	assert.equal(calls.getFile, 1);
});

test("opfsFrontReader: a missing file gives null", async () => {
	assert.equal(await opfsFrontReader("wasmdroid/front-x.bin", 1000, fakeDir({ wasmdroid: {} }).root), null);
	assert.equal(await opfsFrontReader("wasmdroid/front-x.bin", 1000, fakeDir({}).root), null);
});

test("opfsFrontReader: a file shorter than bytes gives null", async () => {
	const { root } = fakeDir({ wasmdroid: { "front-x.bin": bytes.subarray(0, 999) } });
	assert.equal(await opfsFrontReader("wasmdroid/front-x.bin", 1000, root), null);
});
