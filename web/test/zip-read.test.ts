// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the page's zip reader (src/zip-read.ts): the directory, one entry as a stream, the refusals, and
// that only the file's tail and directory are read, against zip files made in memory (test/zip-fixture.ts).
//
//   node --test web/test/zip-read.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { BROKEN, LOCKED, NOT_ZIP, PACKED, ZipDamaged, entryProblem, zipDirectory, zipEntryStream, zipEntryText } from "../src/zip-read.ts";
import { makeZip, zipFile } from "./zip-fixture.ts";

const bytes = async (s: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(s).arrayBuffer());

const A = new Uint8Array(70000).map((_, i) => i % 251), B = "AndroidManifest".repeat(500);
const two = (o?: { zip64?: boolean; comment?: number }, descriptor = false) =>
	zipFile("t.zip", [{ name: "a.bin", data: A, method: 0, descriptor }, { name: "dir/b.txt", data: B, method: 8, descriptor }], o);
test("zipDirectory: stored and deflate entries read back byte for byte, also zip64, data descriptors and a 65535-byte comment", async () => {
	for (const f of [two(), two({ zip64: true }), two(undefined, true), two({ comment: 65535 })]) {
		const es = await zipDirectory(f);
		assert.deepEqual(es.map((e) => [e.name, e.method, e.size]), [["a.bin", 0, 70000], ["dir/b.txt", 8, 7500]]);
		assert.deepEqual(await bytes(await zipEntryStream(f, es[0]!)), A);
		assert.equal(await zipEntryText(f, es[1]!, 1 << 20), B);
		assert.deepEqual(es.map(entryProblem), [null, null]);
	}
});
test("entryProblem: a locked part, an unknown method, a stored part whose sizes differ", async () => {
	const es = await zipDirectory(zipFile("t.zip", [
		{ name: "l.apk", data: "x", flags: 1 }, { name: "b.apk", data: "x", method: 12 }, { name: "s.apk", data: "xy", method: 0, size: 3 }]));
	assert.deepEqual(es.map(entryProblem), [LOCKED, PACKED, BROKEN]);
	assert.equal(LOCKED, "a part is locked with a password");
	assert.equal(PACKED, "a part is packed in a way wasmdroid cannot read");
});
test("zipDirectory: not a zip, or a broken directory", async () => {
	const broken = (b: Uint8Array<ArrayBuffer>, why: string) => assert.rejects(zipDirectory(new File([b], "x")), (e) => e instanceof ZipDamaged && e.message === why);
	await broken(new Uint8Array(4096), NOT_ZIP);
	await broken(new Uint8Array(0), NOT_ZIP);
	const z = makeZip([{ name: "a.txt", data: "hello" }]);
	await broken(z.slice(0, z.length - 30), BROKEN);                      // cut before its end record
	const count = z.slice(); count[count.length - 12] = count[count.length - 12]! + 1; await broken(count, BROKEN);   // total entries (EOCD +10) off by one
	const off = z.slice(); off[off.length - 4] = 0xff; await broken(off, BROKEN);          // directory offset (EOCD +16) beyond the file
});
test("zipEntryStream: a deflate part that does not inflate errors the stream", async () => {
	const z = makeZip([{ name: "a.txt", data: "hello hello hello", method: 8 }]);
	z[35] = 0xff; // the data starts at 30 + 5 (name)
	const f = new File([z], "x");
	await assert.rejects(bytes(await zipEntryStream(f, (await zipDirectory(f))[0]!)));
});
test("zipDirectory reads only the file's head, tail and directory, never the whole file", async () => {
	const big = makeZip([{ name: "base.apk", data: new Uint8Array(3 << 20), method: 0 }]);
	const ranges: Array<[number, number]> = [];
	const f = { size: big.length, slice: (a = 0, b = big.length) => (ranges.push([a, b]), new Blob([big.subarray(a, b)])) } as unknown as Blob;
	assert.equal((await zipDirectory(f)).length, 1);
	assert.ok(ranges.every(([a, b]) => b - a <= 65557), JSON.stringify(ranges));
});
test("zipDirectory: an archive comment that holds an end record's signature still reads (the record is the one that reaches the file's end)", async () => {
	const z = makeZip([{ name: "a.txt", data: "hello" }]);
	const comment = new Uint8Array(40);
	comment.set([0x50, 0x4b, 0x05, 0x06], 4);
	const out = new Uint8Array(z.length + comment.length);
	out.set(z);
	out.set(comment, z.length);
	new DataView(out.buffer).setUint16(z.length - 2, comment.length, true);
	assert.deepEqual((await zipDirectory(new File([out], "x"))).map((e) => e.name), ["a.txt"]);
});
test("zipDirectory: a malformed extra field on an entry that needs no zip64 still reads", async () => {
	const f = zipFile("t.zip", [{ name: "a.txt", data: "hello", extra: Uint8Array.of(1, 0, 0xff, 0xff, 7) }]);
	const es = await zipDirectory(f);
	assert.deepEqual(es.map((e) => [e.name, e.size]), [["a.txt", 5]]);
});
