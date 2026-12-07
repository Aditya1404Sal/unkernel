// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The image facts the page serves from a distro header (scripts/kernel.ts imageParts): the restore part
// [0, prefetch) and the warm part [prefetch, background), each with its SHA-256.
//
//   node --test web/test/wasmdroid-kernel.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PIECE_BYTES, imageParts } from "../scripts/kernel.ts";

const SIZE = 64 * 1024;

/** An image of SIZE bytes whose first bytes are a distro header (128 or 136 bytes) naming `prefetch` and `background`. */
function image(len: 128 | 136, prefetch: number, background = 0): Buffer {
	const b = Buffer.alloc(SIZE);
	for (let i = 200; i < SIZE; i++) b[i] = (i * 7) & 255;
	b.write("KWDISTRO");
	b.writeUInt32LE(1, 8);
	b.writeUInt32LE(len, 12);
	b.writeBigUInt64LE(BigInt(SIZE), 16);
	b.writeBigUInt64LE(BigInt(prefetch), 24);
	b.write("lineage", 32);
	b.write("android-24", 64);
	if (len === 136) b.writeBigUInt64LE(BigInt(background), 128);
	return b;
}
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

async function parts(img: Buffer) {
	const dir = await mkdtemp(path.join(tmpdir(), "wd-kernel-"));
	try {
		const file = path.join(dir, "android.erofs");
		await writeFile(file, img);
		return await imageParts(file);
	} finally {
		await rm(dir, { recursive: true });
	}
}

test("imageParts: a header with prefetch and background gives both parts with their SHA-256", async () => {
	const img = image(136, 8192, 32768);
	const p = await parts(img);
	assert.deepEqual(p.front, { bytes: 8192, sha256: sha(img.subarray(0, 8192)) });
	assert.deepEqual(p.warm, { offset: 8192, bytes: 32768 - 8192, sha256: sha(img.subarray(8192, 32768)) });
	assert.deepEqual(p.rest, { offset: 32768, bytes: SIZE - 32768, sha256: sha(img.subarray(32768)) });
});

test("imageParts: no warm part without a longer background; no front without a prefetch", async () => {
	const a = await parts(image(136, 8192, 0));
	assert.equal(a.front?.bytes, 8192);
	assert.equal(a.warm, null);
	const b = await parts(image(128, 8192));
	assert.equal(b.front?.bytes, 8192);
	assert.equal(b.warm, null);
	assert.equal(b.rest, null);
	const c = await parts(image(136, 0, 16384));
	assert.equal(c.front, null);
	assert.deepEqual(c.warm?.offset, 0);
	assert.equal(c.warm?.bytes, 16384);
});

test("imageParts: an image without a header has neither part", async () => {
	assert.deepEqual(await parts(Buffer.alloc(SIZE, 1)), { front: null, warm: null, rest: null, pieces: [] });
});

test("imageParts: no rest when the background reaches the image's end", async () => {
	const p = await parts(image(136, 8192, SIZE));
	assert.equal(p.warm?.bytes, SIZE - 8192);
	assert.equal(p.rest, null);
});

test("imageParts: pieces cover the image after the front in 8 MiB steps", async () => {
	const front = 8192, size = front + 2 * PIECE_BYTES + 12345;
	const img = Buffer.alloc(size);
	for (let i = 200; i < size; i++) img[i] = (i * 7) & 255;
	img.write("KWDISTRO");
	img.writeUInt32LE(1, 8);
	img.writeUInt32LE(128, 12);
	img.writeBigUInt64LE(BigInt(size), 16);
	img.writeBigUInt64LE(BigInt(front), 24);
	const p = await parts(img);
	const want = [front, front + PIECE_BYTES, front + 2 * PIECE_BYTES].map((offset) => {
		const bytes = Math.min(PIECE_BYTES, size - offset);
		return { offset, bytes, sha256: sha(img.subarray(offset, offset + bytes)) };
	});
	assert.equal(want[2]?.bytes, 12345);
	assert.deepEqual(p.pieces, want);
});

test("imageParts: no front, no pieces", async () => {
	const p = await parts(image(136, 0, 16384));
	assert.equal(p.front, null);
	assert.deepEqual(p.pieces, []);
});
