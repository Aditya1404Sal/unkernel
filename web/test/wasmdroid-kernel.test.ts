// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The image facts the page serves from a distro header (scripts/kernel.ts imageParts): the restore part
// [0, prefetch) with its SHA-256, and the pieces after it.
//
//   node --test web/test/wasmdroid-kernel.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PIECE_BYTES, imageParts, servedImage } from "../scripts/kernel.ts";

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

test("imageParts: a header with a prefetch gives the front with its SHA-256", async () => {
	const img = image(136, 8192, 32768);
	const p = await parts(img);
	assert.deepEqual(p.front, { bytes: 8192, sha256: sha(img.subarray(0, 8192)) });
});

test("imageParts: a header of 128 bytes gives the front; no front without a prefetch", async () => {
	const b = await parts(image(128, 8192));
	assert.equal(b.front?.bytes, 8192);
	const c = await parts(image(136, 0, 16384));
	assert.equal(c.front, null);
});

test("imageParts: an image without a header has no front", async () => {
	assert.deepEqual(await parts(Buffer.alloc(SIZE, 1)), { front: null, pieces: [] });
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

/** The served file of the servedImage tests: chunk k (16 KiB) holds the byte k + 1. */
const servedBytes = (size = SIZE) => Buffer.from(Array.from({ length: size }, (_, i) => (i >> 14) + 1));

/** The SHA-256 of the image a guest sees in `file` through `served` (guest chunk g at served chunk served[g]). */
function guestSha(file: Buffer, served: number[], cs = 16384): string {
	const h = createHash("sha256");
	served.forEach((s, g) => h.update(file.subarray(s * cs, s * cs + Math.min(cs, file.length - g * cs))));
	return h.digest("hex");
}

/** In served(): a folder where the remap json would be. */
const FOLDER = Symbol("a folder in the json's place");

/** servedImage of a served file with `json` beside it: an object (as JSON), raw text, FOLDER, or null (none). */
async function served(json: object | string | typeof FOLDER | null, trace = false, size = SIZE) {
	const dir = await mkdtemp(path.join(tmpdir(), "wd-kernel-"));
	try {
		const file = path.join(dir, "android.erofs"), remap = `${file}.remap.json`;
		await writeFile(file, servedBytes(size));
		if (json === FOLDER) await mkdir(remap);
		else if (typeof json === "string") await writeFile(remap, json);
		else if (json) await writeFile(remap, JSON.stringify(json));
		return await servedImage(file, { trace });
	} finally {
		await rm(dir, { recursive: true });
	}
}

test("servedImage with a remap json takes its front, its map and the image's SHA-256", async () => {
	const order = [3, 2, 1, 0], image = guestSha(servedBytes(), order);
	const json = { chunkSize: 16384, served: order, front: 16384, apps: 0, imageSha256: image };
	const p = await served(json);
	assert.equal(p.front?.bytes, 16384);
	assert.equal(p.pieces[0]?.offset, 16384);
	assert.deepEqual(p.remap, { chunkSize: 16384, served: json.served });
	assert.equal(p.imageSha256, image);
	assert.notEqual(image, createHash("sha256").update(servedBytes()).digest("hex"), "the image is not the served file");
});

test("servedImage refuses a json whose map does not fit the file", async () => {
	await assert.rejects(served({ chunkSize: 16384, served: [0, 1, 2], front: 0, apps: 0, imageSha256: "0".repeat(64) }), /remap/);
});

test("servedImage refuses a remap json without the image's SHA-256, or with one the file read through the map does not give", async () => {
	const order = [3, 2, 1, 0], json = { chunkSize: 16384, served: order, front: 16384, apps: 0 };
	await assert.rejects(served(json), /imageSha256/);
	await assert.rejects(served({ ...json, imageSha256: "ABC" }), /imageSha256/);
	await assert.rejects(served({ ...json, imageSha256: guestSha(servedBytes(), [0, 1, 2, 3]) }), /imageSha256 .* the file read through the map gives/);
});

test("servedImage in trace mode, or without a json, serves the image itself (no image SHA-256 of its own)", async () => {
	const json = { chunkSize: 16384, served: [3, 2, 1, 0], front: 16384, apps: 0, imageSha256: "0".repeat(64) };
	assert.deepEqual(await served(json, true), { front: null, pieces: [], remap: null, imageSha256: null });
	const plain = await served(null);
	assert.equal(plain.remap, null);
	assert.equal(plain.imageSha256, null);
});

test("servedImage fails when the remap json is there but cannot be read or parsed: only a missing json means no map", async () => {
	await assert.rejects(served(FOLDER), /android\.erofs\.remap\.json: cannot be read \(EISDIR\)/);
	await assert.rejects(served("{ not json"), /android\.erofs\.remap\.json: not JSON/);
});
