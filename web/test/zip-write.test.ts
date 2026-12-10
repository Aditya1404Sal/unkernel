// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the page's stored zip writer (src/zip-write.ts): the CRC-32, a round trip through the page's own zip
// reader and the system unzip, DOS times, and the refusals that happen before any byte is read.
//
//   node --test web/test/zip-write.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ZipRefused, crc32, storedZip } from "../src/zip-write.ts";
import { zipDirectory, zipEntryStream } from "../src/zip-read.ts";

const enc = (s: string) => new TextEncoder().encode(s);
const bytes = async (s: ReadableStream<Uint8Array> | Blob) => new Uint8Array(await new Response(s).arrayBuffer());
const mtime = new Date(2026, 11, 10, 14, 2, 4);
const mib = new Uint8Array(1 << 20).map((_, i) => (i * 31 + (i >> 8)) & 255);
const hasUnzip = spawnSync("unzip", ["-v"]).status === 0;

const inputs = () => [
	{ name: "trip-notes.pdf", blob: new Blob([mib.subarray(0, 70000)]), mtime },
	{ name: "Screenshots/shot 1.png", blob: new Blob([enc("png-ish")]), mtime },
	{ name: "Résumé ✓.txt", blob: new Blob([enc("héllo ✓")]), mtime },
	{ name: "empty.txt", blob: new Blob([]), mtime },
];

test("crc32: the check value, a running sum, and zlib's on 1 MiB", () => {
	assert.equal(crc32(enc("123456789")), 0xcbf43926);
	assert.equal(crc32(enc("6789"), crc32(enc("12345"))), 0xcbf43926);
	assert.equal(crc32(mib), zlib.crc32(mib));
});
test("storedZip: the page's zip reader reads back every name, method 0, the UTF-8 flag and every byte", async () => {
	const ins = inputs(), zip = await storedZip(ins);
	const dir = await zipDirectory(zip);
	assert.deepEqual(dir.map((e) => [e.name, e.method, e.size, (e.flags & 0x800) !== 0]), ins.map((i) => [i.name, 0, i.blob.size, true]));
	for (const [k, e] of dir.entries()) assert.deepEqual(await bytes(await zipEntryStream(zip, e)), await bytes(ins[k]!.blob));
});
test("storedZip: the system unzip tests it clean", { skip: !hasUnzip }, async () => {
	const path = join(mkdtempSync(join(tmpdir(), "zw-")), "t.zip");
	writeFileSync(path, await bytes(await storedZip(inputs())));
	assert.equal(spawnSync("unzip", ["-t", path]).status, 0);
});
test("storedZip: DOS date and time from the local mtime", async () => {
	const zip = new DataView(await (await storedZip([{ name: "a", blob: new Blob([enc("x")]), mtime }])).arrayBuffer());
	assert.equal(zip.getUint16(10, true), (14 << 11) | (2 << 5) | 2);
	assert.equal(zip.getUint16(12, true), ((2026 - 1980) << 9) | (12 << 5) | 10);
});
test("storedZip: refuses a bad name, 65535 entries and a whole archive of 4 GiB - 1 before reading a byte", async () => {
	const blob = new Blob([enc("x")]);
	for (const name of ["", "/etc/x", "a\\b", "../x", "a/./b", "a/../b", ".", ".."]) await assert.rejects(storedZip([{ name, blob, mtime }]), ZipRefused);
	const trap = (size: number) => ({ size, stream: () => { throw new Error("read"); } }) as unknown as Blob;
	await assert.rejects(storedZip([{ name: "a", blob: trap(2 ** 31), mtime }, { name: "b", blob: trap(2 ** 31), mtime }]), ZipRefused);
	await assert.rejects(storedZip([{ name: "a", blob: trap(0xffffffff - 30 - 1 - 46 - 1 - 22), mtime }]), ZipRefused);
	await assert.rejects(storedZip(Array.from({ length: 0xffff }, (_, i) => ({ name: `f${i}`, blob: trap(1), mtime }))), ZipRefused);
});
test("storedZip: a Blob whose stream yields another byte count than its size is rejected", async () => {
	for (const n of [3, 7]) {
		const lying = { size: 5, stream: () => new Blob([new Uint8Array(n)]).stream() } as unknown as Blob;
		await assert.rejects(storedZip([{ name: "a", blob: lying, mtime }]), ZipRefused);
	}
});
