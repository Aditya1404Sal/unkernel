// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// RemapBase (core/remap.ts): a disk read through a chunk map, over in-memory
// bases, an HttpBase against a local Range server, and the "http" device.
//
//   node --test test/remap.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHash } from "node:crypto";
import { BaseDisk, HttpBase, SparseBase, type BlockDevice, type DiskBase, type MaybePromise } from "../js/core/block.ts";
import { coreDevices, type DeviceContext, type HttpDiskSpec } from "../js/core/devices.ts";
import { openDistro, type DistroDisk } from "../js/core/distro.ts";
import { RemapBase, checkChunkMap, httpBaseOf, type ChunkMap } from "../js/core/remap.ts";
import { snapshotDiskMismatch } from "../js/core/snapshot.ts";

const CS = 4096;

/** A deterministic generator (mulberry32), so a failure can be replayed. */
function rng(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function image(size: number, seed = 1): Uint8Array {
	const r = rng(seed), img = new Uint8Array(size);
	for (let i = 0; i < size; i++) img[i] = (r() * 256) | 0;
	return img;
}

/** The served file of `guest` under `served` (served[g]: where guest chunk g goes). */
function serve(guest: Uint8Array, served: number[], cs: number): Uint8Array {
	const out = new Uint8Array(guest.length);
	served.forEach((s, g) => out.set(guest.subarray(g * cs, Math.min(guest.length, (g + 1) * cs)), s * cs));
	return out;
}

/** A base over bytes that records its reads; `async` makes reads (all, or those it picks) promises. */
function memBase(img: Uint8Array, async: boolean | ((off: number) => boolean) = false) {
	const reads: Array<[number, number]> = [];
	const base = {
		size: img.length,
		identity: "mem",
		reads,
		read(off: number, len: number): MaybePromise<Uint8Array> {
			reads.push([off, len]);
			const bytes = img.slice(off, off + len);
			return (typeof async === "function" ? async(off) : async) ? new Promise((r) => setTimeout(() => r(bytes), 1)) : bytes;
		},
	};
	return base;
}

const map = (served: number[], cs = CS): ChunkMap => ({ chunkSize: cs, served: Uint32Array.from(served) });

/** A synchronous read that equals `want`, else the first difference (assert's diff of large arrays takes minutes). */
function same(got: MaybePromise<Uint8Array>, want: Uint8Array, what = "bytes"): void {
	assert.ok(!(got instanceof Promise), `${what}: a promise from a synchronous inner`);
	assert.equal(got.length, want.length, `${what}: length`);
	assert.equal(got.findIndex((v, i) => v !== want[i]), -1, `${what}: first difference`);
}

test("identity map reads the inner bytes", () => {
	const size = 5 * CS + CS / 2, img = image(size);
	const inner = memBase(img);
	const r = new RemapBase(inner, map([0, 1, 2, 3, 4, 5]));
	assert.equal(r.size, size);
	assert.equal(r.identity, "mem");
	const rand = rng(7);
	for (let i = 0; i < 500; i++) {
		const off = (rand() * size) | 0, len = 1 + ((rand() * (size - off)) | 0);
		inner.reads.length = 0;
		same(r.read(off, len), img.subarray(off, off + len), `read ${off}+${len}`);
		// Consecutive served chunks are one inner read.
		assert.deepEqual(inner.reads, [[off, len]]);
	}
});

test("a permuted map returns the guest bytes across non-contiguous chunks", () => {
	const served = [3, 0, 5, 1, 2, 4];
	const guest = image(6 * CS, 2), inner = memBase(serve(guest, served, CS));
	const r = new RemapBase(inner, map(served));
	same(r.read(CS - 10, CS + 20), guest.subarray(CS - 10, 2 * CS + 10));
	assert.deepEqual(inner.reads, [[4 * CS - 10, 10], [0, CS], [5 * CS, 10]]);
	// Guest chunks 3 and 4 are served chunks 1 and 2: one inner read.
	inner.reads.length = 0;
	same(r.read(3 * CS + 5, 2 * CS - 5), guest.subarray(3 * CS + 5, 5 * CS));
	assert.deepEqual(inner.reads, [[CS + 5, 2 * CS - 5]]);
	const rand = rng(11);
	for (let i = 0; i < 500; i++) {
		const off = (rand() * guest.length) | 0, len = 1 + ((rand() * (guest.length - off)) | 0);
		same(r.read(off, len), guest.subarray(off, off + len), `read ${off}+${len}`);
	}
});

test("the short last chunk stays last and reads right", () => {
	const size = 3 * CS + 1000, served = [2, 0, 1, 3];
	assert.equal(checkChunkMap(map(served), size), null);
	const guest = image(size, 3), inner = memBase(serve(guest, served, CS));
	const r = new RemapBase(inner, map(served));
	assert.equal(r.size, size);
	same(r.read(3 * CS, 1000), guest.subarray(3 * CS));
	same(r.read(3 * CS - 100, 1100), guest.subarray(3 * CS - 100));
	same(r.read(0, size), guest);
});

test("checkChunkMap refuses", () => {
	const size = 3 * CS + 1000;
	assert.match(checkChunkMap(map([0, 1, 2]), size) ?? "", /3 entries.*4 chunks/);
	assert.match(checkChunkMap(map([0, 1, 1, 3]), size) ?? "", /served chunk 1 appears twice/);
	assert.match(checkChunkMap(map([0, 1, 4, 3]), size) ?? "", /entry 2 is 4, past the last chunk 3/);
	assert.match(checkChunkMap(map([0, 1, 3, 2]), size) ?? "", /short last chunk 3 must stay last/);
	assert.equal(checkChunkMap(map([0, 1, 3, 2]), 4 * CS), null, "with no short chunk any permutation is good");
	assert.throws(() => new RemapBase(memBase(new Uint8Array(size)), map([0, 1, 1, 3])), /served chunk 1 appears twice/);
});

test("an async inner works", async () => {
	const served = [3, 0, 5, 1, 2, 4];
	const guest = image(6 * CS, 4), bytes = serve(guest, served, CS);
	for (const async of [true, (off: number) => off >= 3 * CS]) {
		const r = new RemapBase(memBase(bytes, async), map(served));
		const many = r.read(CS - 10, CS + 20);
		assert.ok(many instanceof Promise);
		same(await many, guest.subarray(CS - 10, 2 * CS + 10));
		const one = r.read(0, 100);
		assert.ok(one instanceof Promise);
		same(await one, guest.subarray(0, 100));
		same(await r.read(0, guest.length), guest);
	}
});

/** A server that answers single Range requests from `img`. */
async function rangeServer(img: Uint8Array) {
	const ranges: Array<[number, number]> = [];
	const server = http.createServer((req, res) => {
		const m = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? "");
		if (!m) { res.writeHead(200, { "content-length": img.length, etag: '"img"' }); res.end(img); return; }
		const start = Number(m[1]), end = Math.min(img.length - 1, Number(m[2]));
		ranges.push([start, end + 1]);
		res.writeHead(206, { "content-range": `bytes ${start}-${end}/${img.length}`, "content-length": end - start + 1, etag: '"img"' });
		res.end(img.subarray(start, end + 1));
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/img`;
	return { ranges, url, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

const HCS = 262144;

test("HttpBase under RemapBase over rangeServer returns the guest bytes", async () => {
	const size = 8 * HCS + 5000, served = [4, 7, 0, 2, 6, 1, 3, 5, 8];
	const guest = image(size, 5), s = await rangeServer(serve(guest, served, HCS));
	try {
		const b = await HttpBase.open(s.url, { chunkSize: HCS, prefetch: false, strict: true });
		const r = new RemapBase(b, map(served, HCS));
		assert.equal(r.size, size);
		assert.equal(r.identity, b.identity);
		assert.equal(new BaseDisk(r).stats, b.stats, "the HttpBase's counters show through");
		same(await r.read(HCS - 10, HCS + 20), guest.subarray(HCS - 10, 2 * HCS + 10));
		same(await r.read(size - 6000, 6000), guest.subarray(size - 6000));
		const rand = rng(13);
		for (let i = 0; i < 40; i++) {
			const off = (rand() * size) | 0, len = 1 + ((rand() * Math.min(512 * 1024, size - off)) | 0);
			same(await r.read(off, len), guest.subarray(off, off + len), `read ${off}+${len}`);
		}
		same(await r.read(0, size), guest);
	} finally {
		await s.close();
	}
});

const ctx: DeviceContext = { module: new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])), log: () => {}, onDiskError: () => {}, index: 0 };
const httpDevice = coreDevices.disks.http as (spec: HttpDiskSpec, ctx: DeviceContext) => Promise<BlockDevice>;

async function readDisk(d: BlockDevice, off: number, len: number): Promise<Uint8Array> {
	const out = new Uint8Array(len);
	await d.read(off, [out]);
	return out;
}

test("a spec with a bad remap throws", async () => {
	const size = 4 * HCS, guest = image(size, 6), s = await rangeServer(guest);
	try {
		const bad = { chunkSize: HCS, served: [0, 1, 1, 3] };
		const why = checkChunkMap(map(bad.served, HCS), size);
		assert.ok(why);
		for (const readOnly of [true, false])
			await assert.rejects(httpDevice({ kind: "http", url: s.url, readOnly, prefetch: false, remap: bad }, ctx), (e: Error) => e.message.includes(why));
	} finally {
		await s.close();
	}
});

test("a spec with a remap reads the guest bytes, and readAhead false makes no read-ahead", async () => {
	const size = 8 * HCS, served = [5, 6, 7, 0, 1, 2, 3, 4];
	const guest = image(size, 8), s = await rangeServer(serve(guest, served, HCS));
	try {
		for (const readOnly of [true, false]) {
			const d = await httpDevice({ kind: "http", url: s.url, readOnly, prefetch: false, readAhead: false, remap: { chunkSize: HCS, served } }, ctx);
			for (let off = 0; off < size; off += 128 * 1024)
				same(await readDisk(d, off, 128 * 1024), guest.subarray(off, off + 128 * 1024), `bytes at ${off}`);
			const base = (d as unknown as { base: DiskBase }).base;   // BaseDisk or CowDisk
			assert.ok(base instanceof RemapBase);
			assert.equal(httpBaseOf(base)?.stats.aheadRequests, 0);
		}
	} finally {
		await s.close();
	}
});

test("httpBaseOf unwraps a RemapBase", async () => {
	const s = await rangeServer(image(2 * HCS, 9));
	try {
		const b = await HttpBase.open(s.url, { chunkSize: HCS, prefetch: false });
		assert.equal(httpBaseOf(b), b);
		assert.equal(httpBaseOf(new RemapBase(b, map([1, 0], HCS))), b);
		const sparse = new SparseBase(2 * CS, new Map());
		assert.equal(httpBaseOf(sparse), undefined);
		assert.equal(httpBaseOf(new RemapBase(sparse, map([1, 0]))), undefined);
	} finally {
		await s.close();
	}
});

test("a remapped distro restores its image's snapshot when its spec's sha256 is the image's, not the served file's", async () => {
	// The first 64 KiB are what DistroDisk.open() reads: an erofs superblock labelled kwroot.
	const size = 4 * HCS, guest = image(size, 10);
	guest.fill(0, 0, 65536);
	new DataView(guest.buffer).setUint32(1024, 0xe0f5e1e2, true);
	guest.set(new TextEncoder().encode("kwroot"), 1024 + 64);
	const served = [2, 0, 3, 1], file = serve(guest, served, HCS);
	const hex = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
	const plain = await rangeServer(guest), remapped = await rangeServer(file);
	const disks: DistroDisk[] = [];
	const open = async (url: string, extra: Partial<HttpDiskSpec>) => {
		const { disk } = await openDistro({ kind: "http", url, readOnly: true, prefetch: false, ...extra }, coreDevices, ctx);
		disks.push(disk);
		return disk;
	};
	try {
		const saved = [(await open(plain.url, { sha256: hex(guest) })).snapshotState()];
		const remap = { chunkSize: HCS, served };
		assert.equal(snapshotDiskMismatch(saved, [await open(remapped.url, { remap, sha256: hex(guest) })]), null);
		assert.match(snapshotDiskMismatch(saved, [await open(remapped.url, { remap, sha256: hex(file) })]) ?? "", /was changed by another program after the snapshot/);
	} finally {
		for (const d of disks) d.close();
		await plain.close();
		await remapped.close();
	}
});
