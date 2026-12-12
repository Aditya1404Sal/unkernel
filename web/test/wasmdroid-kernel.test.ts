// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The image facts the page serves from a distro header (scripts/kernel.ts imageParts): the restore part
// [0, prefetch) with its SHA-256, and the pieces after it. And the images of the Android versions served beside 17
// (versionFiles, androidVersions): what a build's environment names, and what the dev server finds.
//
//   node --test web/test/wasmdroid-kernel.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PIECE_BYTES, REMAP_CHUNK_BYTES, androidVersions, imageParts, servedImage, versionFiles } from "../scripts/kernel.ts";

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

/** The servedImage tests' chunk (the page's) and served file: four chunks, chunk k holds the byte k + 1. */
const CS = REMAP_CHUNK_BYTES;
const SERVED = 4 * CS;
const servedBytes = (size = SERVED) => Buffer.from(Array.from({ length: size }, (_, i) => Math.floor(i / CS) + 1));

/** The SHA-256 of the image a guest sees in `file` through `served` (guest chunk g at served chunk served[g]). */
function guestSha(file: Buffer, served: number[], cs = CS): string {
	const h = createHash("sha256");
	served.forEach((s, g) => h.update(file.subarray(s * cs, s * cs + Math.min(cs, file.length - g * cs))));
	return h.digest("hex");
}

/** In served(): a folder where the remap json would be. */
const FOLDER = Symbol("a folder in the json's place");

/** servedImage of a served file with `json` beside it: an object (as JSON), raw text, FOLDER, or null (none). */
async function served(json: object | string | typeof FOLDER | null, trace = false, size = SERVED) {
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
	const json = { chunkSize: CS, served: order, front: CS, apps: 0, imageSha256: image };
	const p = await served(json);
	assert.equal(p.front?.bytes, CS);
	assert.equal(p.pieces[0]?.offset, CS);
	assert.deepEqual(p.remap, { chunkSize: CS, served: json.served });
	assert.equal(p.imageSha256, image);
	assert.notEqual(image, createHash("sha256").update(servedBytes()).digest("hex"), "the image is not the served file");
});

test("servedImage refuses a json whose map does not fit the file", async () => {
	await assert.rejects(served({ chunkSize: CS, served: [0, 1, 2], front: CS, apps: 0, imageSha256: "0".repeat(64) }), /3 entries for an image of 4 chunks/);
});

test("servedImage refuses a remap json without the image's SHA-256, or with one the file read through the map does not give", async () => {
	const order = [3, 2, 1, 0], json = { chunkSize: CS, served: order, front: CS, apps: 0 };
	await assert.rejects(served(json), /imageSha256/);
	await assert.rejects(served({ ...json, imageSha256: "ABC" }), /imageSha256/);
	await assert.rejects(served({ ...json, imageSha256: guestSha(servedBytes(), [0, 1, 2, 3]) }), /imageSha256 .* the file read through the map gives/);
});

test("servedImage in trace mode, or without a json, serves the image itself (no image SHA-256 of its own)", async () => {
	assert.deepEqual(await served(null, true), { front: null, pieces: [], remap: null, imageSha256: null });
	const plain = await served(null);
	assert.equal(plain.remap, null);
	assert.equal(plain.imageSha256, null);
});

test("servedImage fails when the remap json is there but cannot be read or parsed: only a missing json means no map", async () => {
	await assert.rejects(served(FOLDER), /android\.erofs\.remap\.json: cannot be read \(EISDIR\)/);
	await assert.rejects(served("{ not json"), /android\.erofs\.remap\.json: not JSON/);
});

test("servedImage refuses a remap json whose chunk is not the page's or whose front is not whole chunks within the file", async () => {
	const order = [3, 2, 1, 0], json = { chunkSize: CS, served: order, front: CS, apps: 0, imageSha256: guestSha(servedBytes(), order) };
	await assert.rejects(served({ ...json, chunkSize: CS / 2, served: [7, 6, 5, 4, 3, 2, 1, 0] }), /chunkSize 131072, but the page reads the image in chunks of 262144 bytes/);
	for (const front of [0, CS / 2, CS + 4096, 5 * CS, -CS, "262144", null])
		await assert.rejects(served({ ...json, front }), /front .* is not whole chunks of 262144 bytes/, `front ${front}`);
	const all = await served({ ...json, front: SERVED });
	assert.equal(all.front?.bytes, SERVED);
	assert.deepEqual(all.pieces, []);
});

test("servedImage refuses trace mode beside a remap json: a trace of a remapped file would record served chunks as the guest's", async () => {
	const order = [3, 2, 1, 0], json = { chunkSize: CS, served: order, front: CS, apps: 0, imageSha256: guestSha(servedBytes(), order) };
	await assert.rejects(served(json, true), /remap\.json: trace mode \(KW_SITE_TRACE=1\) beside a chunk map/);
});

/** androidVersions(env, dev) with an Android 16 image (and android.id) in a folder of its own; `env` gets its path. */
async function withImage<T>(fn: (file: string, img: Buffer) => Promise<T>): Promise<T> {
	const dir = await mkdtemp(path.join(tmpdir(), "wd-kernel-"));
	try {
		const file = path.join(dir, "android.erofs"), img = image(136, 8192, 32768);
		await writeFile(file, img);
		await writeFile(path.join(dir, "android.id"), "android-16-test\n");
		return await fn(file, img);
	} finally {
		await rm(dir, { recursive: true });
	}
}

test("androidVersions: a 16 file without its URL fails the build, and a URL without its file", async () => {
	await withImage(async (file) => {
		await assert.rejects(androidVersions({ KW_ANDROID_DISTRO_16: file }, false), /KW_ANDROID_DISTRO_16 without KW_ANDROID_DISTRO_URL_16/);
		await assert.rejects(androidVersions({ KW_ANDROID_DISTRO_URL_16: "/files/distros/android-16.erofs" }, false), /KW_ANDROID_DISTRO_URL_16 without KW_ANDROID_DISTRO_16/);
		await assert.rejects(androidVersions({ KW_ANDROID_DISTRO_16: `${file}.gone`, KW_ANDROID_DISTRO_URL_16: "/x.erofs" }, false), /KW_ANDROID_DISTRO_16=.*android\.erofs\.gone: no such file/);
		assert.throws(() => versionFiles({ KW_ANDROID_DISTRO_URL_15: "/x.erofs" }, false), /KW_ANDROID_DISTRO_URL_15 without KW_ANDROID_DISTRO_15/);
	});
});

test("androidVersions: with both, versions[\"16\"] has the file's sha256 and the URL", async () => {
	await withImage(async (file, img) => {
		const url = "/files/distros/android-16.erofs";
		const v = await androidVersions({ KW_ANDROID_DISTRO_16: file, KW_ANDROID_DISTRO_URL_16: url }, false);
		assert.deepEqual(Object.keys(v), ["16"]);
		const d = v["16"]!;
		assert.equal(d.url, url);
		assert.equal(d.sha256, sha(img));
		assert.equal(d.imageSha256, sha(img), "no remap json: the file is the image");
		assert.equal(d.size, SIZE);
		assert.equal(d.imageId, "android-16-test");
		assert.deepEqual(d.front, { bytes: 8192, sha256: sha(img.subarray(0, 8192)) });
		assert.equal(d.remap, null);
		assert.equal(d.trace, false);
	});
});

test("androidVersions: neither → no versions", async () => {
	assert.deepEqual(await androidVersions({}, false), {});
	assert.deepEqual(versionFiles({}, false), {});
	assert.deepEqual(versionFiles({ KW_ANDROID_DISTRO_16: "", KW_ANDROID_DISTRO_URL_16: "" }, false), {}, "empty is unset");
});

test("versionFiles: the local build's images count on the dev server only, at the dev server's own URLs", () => {
	const dev = versionFiles({}, true);
	assert.deepEqual(Object.keys(dev), ["15", "16"]);
	for (const v of ["15", "16"] as const) {
		assert.match(dev[v]!.file, new RegExp(`/vendor/build/android-${v}/android\\.erofs$`));
		assert.equal(dev[v]!.url, `/distros/android-${v}.erofs`);
	}
	// A build never reads the dev default, and needs no URL for a version it does not serve.
	assert.deepEqual(versionFiles({ KW_ANDROID_DISTRO_URL: "/files/distros/android.erofs" }, false), {});
	// On the dev server a given file wins, at the dev URL; one not there is not served.
	assert.equal(versionFiles({ KW_ANDROID_DISTRO_16: "/tmp/x/android.erofs", KW_ANDROID_DISTRO_URL_16: "/elsewhere.erofs" }, true)["16"]?.url, "/distros/android-16.erofs");
});

test("androidVersions on the dev server: an image that is not there is not served", async () => {
	await withImage(async (file) => {
		const v = await androidVersions({ KW_ANDROID_DISTRO_16: file, KW_ANDROID_DISTRO_15: `${file}.gone` }, true);
		assert.deepEqual(Object.keys(v), ["16"]);
		assert.equal(v["16"]!.url, "/distros/android-16.erofs");
	});
});
