// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The save's pool of workers (src/save-pool.ts): 80 % of the cores, one piece per worker at a time, a piece put away
// before its worker takes the next, a piece's SHA-256 checked before it is unpacked, and the first failure ends the
// pool. The workers here run save-pool-worker.ts's handler in-process, through structured clones as postMessage does.
//
//   node --test web/test/save-pool.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { copySnapshotMemory, newSnapshotMemory, restoreSnapshotMemory, sentSnapshot, type KernelSnapshot } from "../../js/core/snapshot.ts";
import { encodePiece, pieceRanges, type PieceRange } from "../../js/core/snapshot-pieces.ts";
import { handlePiece, replyTransfer, type PieceJob, type PieceReply } from "../src/save-pool-worker.ts";
import { DamagedPiece, packPieces, poolSize, unpackPieces, type PackedPiece } from "../src/save-pool.ts";

const CHUNK = 65536, PAGE = 4096, RECORD = 4 + CHUNK;

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** Deterministic 32-bit words (xorshift32). */
function words(seed: number): () => number {
	let x = seed;
	return () => (x ^= x << 13, x ^= x >>> 17, x ^= x << 5, x >>> 0);
}

/**
 * A shared 40-chunk memory (10 pieces of 4 chunks): every fifth chunk zero, the others random, and a free-page map
 * whose pages hold garbage (chunk 6 all free, chunk 7 half free).
 */
function machine(): { memory: Uint8Array; free: Uint8Array; ranges: PieceRange[] } {
	const memory = newSnapshotMemory(40 * CHUNK, true), next = words(5);
	const w = new Uint32Array(memory.buffer, memory.byteOffset, memory.length / 4);
	for (let i = 0; i < w.length; i++) if (Math.floor((i * 4) / CHUNK) % 5) w[i] = next() | 1;
	const free = new Uint8Array((40 * CHUNK) / PAGE / 8);
	free[12] = free[13] = 0xff; // chunk 6
	free[14] = 0xff; // chunk 7, pages 0-7
	return { memory, free, ranges: pieceRanges(memory.length, 4) };
}

/** Assert `a` and `b` hold the same bytes, naming the first that differs. */
function sameBytes(a: Uint8Array, b: Uint8Array, what = "memory"): void {
	assert.equal(a.length, b.length, `${what}: length`);
	if (Buffer.from(a.buffer, a.byteOffset, a.length).equals(Buffer.from(b.buffer, b.byteOffset, b.length))) return;
	const i = a.findIndex((x, j) => x !== b[j]);
	assert.fail(`${what}: byte ${i} (chunk ${Math.floor(i / CHUNK)}) is ${a[i]}, not ${b[i]}`);
}

/** A worker that runs handlePiece in this thread. */
class FakeWorker {
	onmessage: ((e: { data: PieceReply }) => void) | null = null;
	onerror: ((e: unknown) => void) | null = null;
	onmessageerror: ((e: unknown) => void) | null = null;
	terminated = false;
	readonly seen: Seen;
	constructor(seen: Seen) {
		this.seen = seen;
	}
	postMessage(msg: PieceJob): void {
		const job = structuredClone(msg);
		this.seen.posted.push(job);
		this.seen.onJob?.(job);
		void handlePiece(job).then((r) => {
			if (this.terminated) return;
			this.onmessage?.({ data: structuredClone(r, { transfer: replyTransfer(r) }) });
		});
	}
	terminate(): void {
		this.terminated = true;
	}
}

type Seen = { workers: FakeWorker[]; posted: PieceJob[]; onJob?: (job: PieceJob) => void };

/** In-process workers for a pool, and what they were sent. */
function fakes(onJob?: (job: PieceJob) => void): Seen & { spawn: () => Worker } {
	const seen: Seen = { workers: [], posted: [], ...(onJob ? { onJob } : {}) };
	return {
		...seen,
		spawn: () => {
			const w = new FakeWorker(seen);
			seen.workers.push(w);
			return w as unknown as Worker;
		},
	};
}

/** The machine packed by 3 in-process workers, its pieces by index. */
async function packed(m = machine()): Promise<PackedPiece[]> {
	const out: PackedPiece[] = [];
	await packPieces(m.memory, m.free, m.ranges, { workers: 3, spawn: fakes().spawn, put: async (p) => void (out[p.index] = p) });
	return out;
}

/** Pieces as unpackPieces takes them. */
const stored = (ps: PackedPiece[]) => ps.map((p) => ({ range: p.range, sha256: p.sha256, blob: async () => new Blob([p.gz as Uint8Array<ArrayBuffer>]) }));

test("poolSize keeps 20 % free", () => {
	for (const [cores, want] of [[1, 1], [2, 1], [3, 2], [4, 3], [5, 4], [8, 6], [10, 8], [18, 14], [0, 1], [undefined, 1]] as const)
		assert.equal(poolSize(cores), want, `${cores} cores`);
});

test("pack runs at most workers pieces at once", async () => {
	const m = machine();
	let inFlight = 0, most = 0;
	const f = fakes((job) => {
		assert.equal(job.t, "pack");
		most = Math.max(most, ++inFlight);
	});
	const out: PackedPiece[] = [], progress: Array<[number, number]> = [];
	await packPieces(m.memory, m.free, m.ranges, {
		workers: 3,
		spawn: f.spawn,
		put: async (p) => {
			await tick(Math.random() * 4);
			assert.equal(out[p.index], undefined, `piece ${p.index} put once`);
			out[p.index] = p;
			inFlight--;
		},
		progress: (done, total) => progress.push([done, total]),
	});
	assert.equal(most, 3, "three pieces at once, never more");
	assert.equal(f.workers.length, 3);
	assert.ok(f.workers.every((w) => w.terminated), "the workers are ended");
	assert.deepEqual(progress, m.ranges.map((_, i) => [i + 1, 10]));
	assert.equal(out.length, 10);
	for (const [i, r] of m.ranges.entries()) {
		const p = out[i]!;
		assert.deepEqual(p.range, r);
		const raw = encodePiece(m.memory, m.free, r);
		assert.equal(p.rawBytes, raw.length);
		sameBytes(gunzipSync(p.gz), raw, `piece ${i}`);
		assert.equal(p.sha256, sha256(p.gz), `piece ${i}: the SHA-256 of its gzip bytes`);
	}
});

test("unpack rebuilds the memory, with its used chunks", async () => {
	const m = machine(), pieces = stored(await packed(m));
	const want = copySnapshotMemory(m.memory, m.free, m.free.length * 8).memory;
	const memory = newSnapshotMemory(m.memory.length, true), f = fakes(), progress: number[] = [];
	await unpackPieces(memory, pieces, { workers: 3, spawn: f.spawn, progress: (done, total) => progress.push(done / total) });
	sameBytes(memory, want);
	assert.equal(f.workers.length, 3);
	assert.ok(f.workers.every((w) => w.terminated), "the workers are ended");
	assert.equal(progress.at(-1), 1);
	assert.equal(progress.length, 10);
	// The chunks the pieces wrote: all but the zero ones (every fifth) and the all-free chunk 6.
	const used = (sentSnapshot({ memory } as KernelSnapshot) as KernelSnapshot & { usedChunks?: Uint8Array }).usedChunks;
	assert.ok(used, "the memory has a used-chunk map");
	assert.deepEqual([...used], Array.from({ length: 40 }, (_, c) => (c % 5 && c !== 6 ? 1 : 0)));
	const dst = new Uint8Array(memory.length);
	restoreSnapshotMemory(dst, memory, 0);
	sameBytes(dst, want, "a restore through the map");
});

test("unpack refuses a wrong sha256", async () => {
	const pieces = stored(await packed());
	pieces[1]!.sha256 = pieces[1]!.sha256.replace(/^./, (c) => (c === "0" ? "1" : "0"));
	const memory = newSnapshotMemory(40 * CHUNK, true), f = fakes();
	let reads = 0;
	const counted = pieces.map((p) => ({ ...p, blob: () => (reads++, p.blob()) }));
	await assert.rejects(unpackPieces(memory, counted, { workers: 3, spawn: f.spawn }), /sha256/);
	const posted = f.posted.length, readAtEnd = reads;
	await tick(20);
	assert.equal(f.posted.length, posted, "no piece is handed out after the failure");
	assert.equal(reads, readAtEnd, "no piece is read after the failure");
	assert.ok(posted < pieces.length, `the pool stopped (${posted} of ${pieces.length} pieces handed out)`);
	assert.ok(f.workers.every((w) => w.terminated), "the workers are ended");
	assert.ok(memory.subarray(4 * CHUNK, 8 * CHUNK).every((b) => b === 0), "the bad piece wrote nothing");
});

test("pack stops at the first failed put, after the puts that started", async () => {
	const m = machine(), f = fakes();
	const puts: Array<{ index: number; settled: boolean }> = [];
	const failed = packPieces(m.memory, m.free, m.ranges, {
		workers: 3,
		spawn: f.spawn,
		put: async (p) => {
			const put = { index: p.index, settled: false };
			puts.push(put);
			try {
				if (p.index === 2) throw new Error("the disk is full");
				await tick(15);
			} finally {
				put.settled = true;
			}
		},
	});
	await assert.rejects(failed, { message: "the disk is full" });
	assert.ok(puts.every((p) => p.settled), "every put that started has settled");
	const posted = f.posted.length;
	await tick(30);
	assert.equal(f.posted.length, posted, "no piece is handed out after the failure");
	assert.ok(posted < m.ranges.length, `the pool stopped (${posted} of ${m.ranges.length} pieces handed out)`);
	assert.ok(f.workers.every((w) => w.terminated), "the workers are ended");
});

test("unpack refuses a piece larger than its chunks", async () => {
	const r = { first: 0, end: 4 }, raw = new Uint8Array(5 * RECORD), gz = gzipSync(raw);
	const pieces = [{ range: r, sha256: sha256(gz), blob: async () => new Blob([gz]) }];
	await assert.rejects(unpackPieces(newSnapshotMemory(40 * CHUNK, true), pieces, { workers: 2, spawn: fakes().spawn }), /more than/);
});

test("the pool needs a shared memory", async () => {
	const m = machine(), plain = new Uint8Array(m.memory.length);
	await assert.rejects(packPieces(plain, null, m.ranges, { workers: 3, spawn: fakes().spawn, put: async () => {} }), /SharedArrayBuffer/);
	await assert.rejects(unpackPieces(plain, [], { workers: 3, spawn: fakes().spawn }), /SharedArrayBuffer/);
});

test("a worker that fails ends the pool", async () => {
	const m = machine();
	const broken = () => {
		const w = new FakeWorker({ workers: [], posted: [] });
		w.postMessage = () => queueMicrotask(() => w.onerror?.({ message: "it did not start", preventDefault() {} }));
		return w as unknown as Worker;
	};
	await assert.rejects(packPieces(m.memory, m.free, m.ranges, { workers: 3, spawn: broken, put: async () => {} }), /save worker failed: it did not start/);
	// A worker that cannot be started: the ones started are ended before any piece is read.
	const f = fakes();
	let spawned = 0, reads = 0;
	const spawn = () => {
		if (++spawned === 2) throw new Error("no more workers");
		return f.spawn();
	};
	const pieces = stored(await packed()).map((p) => ({ ...p, blob: () => (reads++, p.blob()) }));
	await assert.rejects(unpackPieces(newSnapshotMemory(40 * CHUNK, true), pieces, { workers: 3, spawn }), { message: "no more workers" });
	assert.equal(reads, 0);
	assert.equal(f.posted.length, 0);
	assert.equal(f.workers.length, 1);
	assert.ok(f.workers[0]!.terminated);
});

test("the pool's signal ends it as a failure does: no piece after it, the workers ended", async () => {
	const m = machine(), stop = new AbortController();
	const f = fakes((job) => { if (job.index === 4) stop.abort(new Error("the kernel worker has ended")); });
	const put: number[] = [];
	await assert.rejects(packPieces(m.memory, m.free, m.ranges, { workers: 2, spawn: f.spawn, signal: stop.signal, put: async (p) => void put.push(p.index) }), { message: "the kernel worker has ended" });
	const posted = f.posted.length;
	await tick(20);
	assert.equal(f.posted.length, posted, "no piece is handed out after the signal");
	assert.ok(posted <= 6, `the pool stopped (${posted} of 10 handed out)`);
	assert.ok(f.workers.every((w) => w.terminated), "the workers are ended");
	assert.ok(!put.includes(4), "the piece in flight is not put");
	// A signal that has fired already: no worker starts.
	const g = fakes();
	await assert.rejects(packPieces(m.memory, m.free, m.ranges, { workers: 2, spawn: g.spawn, signal: AbortSignal.abort(new Error("ended")), put: async () => {} }), { message: "ended" });
	assert.equal(g.workers.length, 0);
});

test("a stored piece that is not its save's is a DamagedPiece; a pack streams its records into the gzip a slice at a time", async () => {
	const pieces = stored(await packed());
	pieces[2]!.sha256 = "0".repeat(64);
	await assert.rejects(unpackPieces(newSnapshotMemory(40 * CHUNK, true), pieces, { workers: 2, spawn: fakes().spawn }), (e: unknown) => e instanceof DamagedPiece && /piece 2 .* has sha256/.test(e.message));
	const r = { first: 0, end: 4 }, raw = new Uint8Array(5 * RECORD), gz = gzipSync(raw);
	await assert.rejects(unpackPieces(newSnapshotMemory(40 * CHUNK, true), [{ range: r, sha256: sha256(gz), blob: async () => new Blob([gz]) }], { workers: 1, spawn: fakes().spawn }), DamagedPiece);
	// Two packs at once in one module (the tests' workers share it) each get their own slice buffer: the same bytes as one at a time.
	const m = machine();
	const [a, b] = await Promise.all([handlePiece({ t: "pack", index: 0, memory: m.memory, freePages: m.free, range: { first: 0, end: 40 } }), handlePiece({ t: "pack", index: 1, memory: m.memory, freePages: m.free, range: { first: 1, end: 39 } })]);
	assert.ok(a.t === "packed" && b.t === "packed");
	sameBytes(gunzipSync(a.gz), encodePiece(m.memory, m.free, { first: 0, end: 40 }), "pack 0-40");
	sameBytes(gunzipSync(b.gz), encodePiece(m.memory, m.free, { first: 1, end: 39 }), "pack 1-39");
	assert.equal(a.rawBytes, encodePiece(m.memory, m.free, { first: 0, end: 40 }).length);
});
