// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The pieces format (format 2, js/core/snapshot-pieces.ts): a head, the
// format-1 file of a snapshot without its memory chunks (header version 3, so
// a format-1 decoder refuses it), and the memory in pieces, each the format-1
// chunk records of one range of chunks, which decode on their own into one
// memory. An in-place snapshot's free pages are written as zeros; format 1
// refuses such a snapshot.
//
//   node --test test/snapshot-pieces.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { copySnapshotMemory, decodeSnapshot, encodeSnapshot, newSnapshotMemory, restoreSnapshotMemory, setUsedChunks, type KernelSnapshot } from "../js/core/snapshot.ts";
import { PIECE_CHUNKS, decodeHead, decodePieceInto, encodeHead, encodePiece, headParts, pieceRanges, pieceSlices, snapshotOf, type PieceRange } from "../js/core/snapshot-pieces.ts";

const CHUNK = 65536, PAGE = 4096, RECORD = 4 + CHUNK;

/** Deterministic 32-bit words (xorshift32). */
function words(seed: number): () => number {
	let x = seed;
	return () => (x ^= x << 13, x ^= x >>> 17, x ^= x << 5, x >>> 0);
}

/** Fill page `p` of `mem` with words from `next`. */
function fillPage(mem: Uint8Array, p: number, next: () => number): void {
	const w = new Uint32Array(mem.buffer, mem.byteOffset + p * PAGE, PAGE / 4);
	for (let i = 0; i < w.length; i++) w[i] = next() | 1;
}

/** A 4 MiB machine: every third chunk zero, the others with random pages (a quarter of them zero), a gpu blob and console input. */
function snap(): KernelSnapshot {
	const memory = new Uint8Array(4 << 20), next = words(7);
	for (let c = 0; c < memory.length / CHUNK; c++) {
		if (c % 3 === 0) continue;
		for (let i = 0; i < CHUNK / PAGE; i++) if ((c + i) % 4) fillPage(memory, c * (CHUNK / PAGE) + i, next);
	}
	memory[memory.length - 1] = 1; // the last chunk (otherwise zero) holds one byte, at its end
	return {
		version: 1, fingerprint: "fp-pieces", cpus: 4, memory64: false, memory, freeBytes: 0, monotonicMs: 1234.5, consoleSize: (24 << 16) | 80,
		input: Uint8Array.of(10, 11, 12), disks: [{ name: "data", identity: "opfs:data", gen: 3, stamp: "s" }],
		devices: { display: null, network: { mac: [2, 0, 0, 0, 0, 1] } }, ttys: [{ id: "t1", pid: 5, pts: 0, cols: 80, rows: 24 }],
		gpu: Uint8Array.of(9, 8, 7, 6),
	};
}

/** Chunks of `mem` with a byte that is not zero. */
function usedChunks(mem: Uint8Array): number {
	let n = 0;
	for (let c = 0; c < mem.length / CHUNK; c++) if (mem.subarray(c * CHUNK, (c + 1) * CHUNK).some((b) => b !== 0)) n++;
	return n;
}

/** Assert `a` and `b` hold the same bytes, naming the first that differs (deepEqual's diff of MiBs takes minutes). */
function sameBytes(a: Uint8Array, b: Uint8Array, what = "memory"): void {
	assert.equal(a.length, b.length, `${what}: length`);
	if (Buffer.from(a.buffer, a.byteOffset, a.length).equals(Buffer.from(b.buffer, b.byteOffset, b.length))) return;
	const i = a.findIndex((x, j) => x !== b[j]);
	assert.fail(`${what}: byte ${i} (chunk ${Math.floor(i / CHUNK)}, page ${Math.floor((i % CHUNK) / PAGE)}) is ${a[i]}, not ${b[i]}`);
}

/** `s` through the pieces format: its head, one piece per range, each decoded on its own into a new memory. */
function rebuild(s: KernelSnapshot, ranges: PieceRange[], shared = false): { snapshot: KernelSnapshot; chunks: number } {
	const head = decodeHead(encodeHead(s, ranges.length));
	assert.equal(head.pieces, ranges.length);
	assert.equal(head.memoryBytes, s.memory.byteLength);
	const memory = newSnapshotMemory(head.memoryBytes, shared);
	let chunks = 0;
	for (const r of ranges) chunks += decodePieceInto(memory, encodePiece(s.memory, s.freePages ?? null, r), r);
	return { snapshot: snapshotOf(head, memory), chunks };
}

test("pieces round-trip as format 1 does", () => {
	const s = snap();
	const want = decodeSnapshot(encodeSnapshot(s));
	const ranges = pieceRanges(s.memory.byteLength, 7); // 64 chunks: 9 ranges of 7 and one of 1
	assert.equal(ranges.length, 10);
	const { snapshot, chunks } = rebuild(s, ranges, true);
	assert.ok(snapshot.memory.buffer instanceof SharedArrayBuffer, "newSnapshotMemory(bytes, true) is shared below 2 GiB");
	assert.equal(chunks, usedChunks(s.memory));
	sameBytes(snapshot.memory, want.memory);
	assert.deepEqual({ ...snapshot, memory: null }, { ...want, memory: null });
	assert.equal("freePages" in snapshot, false);
	// One piece of the whole memory decodes the same.
	const whole = rebuild(s, pieceRanges(s.memory.byteLength)).snapshot;
	sameBytes(whole.memory, want.memory);
	assert.deepEqual({ ...whole, memory: null }, { ...want, memory: null });
});

test("free pages restore as zeros", () => {
	const s = snap(), next = words(11);
	for (let p = 0; p < s.memory.length / PAGE; p++) fillPage(s.memory, p, next); // garbage everywhere
	// One bit per page, for the first 10 chunks only (a page past the map is not free).
	const free = new Uint8Array(10 * (CHUNK / PAGE) / 8);
	free[2] = free[3] = 0xff; // chunk 1: all free
	free[4] = 0xff; // chunk 2: pages 0-7 free
	free[7] = 0x80; // chunk 3: page 15 free
	free[8] = 0xff; // chunk 4: pages 0-7 free, and pages 8-15 zero
	s.memory.fill(0, 4 * CHUNK + 8 * PAGE, 5 * CHUNK);
	let marked = 0;
	for (const b of free) for (let x = b; x; x &= x - 1) marked++;
	const inPlace: KernelSnapshot = { ...s, freePages: free, freeBytes: marked * PAGE };
	const want = copySnapshotMemory(s.memory, free, free.length * 8);
	assert.equal(want.freeBytes, inPlace.freeBytes);
	// Chunks 1 (all free) and 4 (zero but for its free pages) are left out.
	assert.equal(encodePiece(s.memory, free, { first: 0, end: 64 }).length, 62 * RECORD);
	const { snapshot, chunks } = rebuild(inPlace, pieceRanges(s.memory.byteLength, 5));
	assert.equal(chunks, 62);
	sameBytes(snapshot.memory, want.memory);
	assert.ok(snapshot.memory.subarray(CHUNK, 2 * CHUNK).every((b) => b === 0), "an all-free chunk is zero");
	assert.ok(snapshot.memory.subarray(2 * CHUNK, 2 * CHUNK + 8 * PAGE).every((b) => b === 0), "free pages are zero");
	sameBytes(snapshot.memory.subarray(2 * CHUNK + 8 * PAGE, 3 * CHUNK), s.memory.subarray(2 * CHUNK + 8 * PAGE, 3 * CHUNK), "chunk 2's used pages");
	assert.equal(snapshot.freeBytes, inPlace.freeBytes);
	assert.equal("freePages" in snapshot, false);
});

test("a piece in slices, through one reused buffer, is the piece's bytes", () => {
	const s = snap(), next = words(13);
	for (let p = 0; p < s.memory.length / PAGE; p++) if (p % 7) fillPage(s.memory, p, next);
	const free = new Uint8Array(s.memory.length / PAGE / 8);
	free[2] = free[3] = 0xff; // chunk 1: all free
	free[4] = 0x0f; // chunk 2: pages 0-3 free
	free[13] = 0x81; // chunk 6: pages 8 and 15 free
	for (const r of [{ first: 0, end: 64 }, { first: 1, end: 7 }, { first: 5, end: 6 }]) {
		const want = encodePiece(s.memory, free, r);
		for (const records of [1, 3, 16, 200]) {
			// A buffer that holds an older slice's bytes (not zero): the free pages must still come out as zeros.
			const out = new Uint8Array(records * RECORD + 7).fill(0xa5), got: Uint8Array[] = [];
			for (const n of pieceSlices(s.memory, free, r, out)) {
				assert.ok(n > 0 && n % RECORD === 0 && n <= out.length, `a slice of ${n} bytes`);
				got.push(out.slice(0, n));
				out.fill(0x5a);
			}
			sameBytes(Buffer.concat(got), want, `chunks ${r.first}-${r.end} in slices of ${records}`);
		}
	}
	assert.deepEqual([...pieceSlices(new Uint8Array(4 * CHUNK), null, { first: 0, end: 4 }, new Uint8Array(RECORD))], [], "a zero memory has no slice");
	assert.throws(() => [...pieceSlices(s.memory, null, { first: 0, end: 4 }, new Uint8Array(RECORD - 1))], /holds no chunk record/);
});

test("a head in parts is the head's bytes, its gpu bytes not copied", () => {
	const s = snap();
	const parts = headParts(s, 3);
	assert.equal(parts.length, 2);
	assert.equal(parts[1], s.gpu, "the gpu bytes themselves");
	sameBytes(Buffer.concat(parts), encodeHead(s, 3), "the head");
	const none = { ...s, gpu: undefined };
	assert.equal(headParts(none, 3).length, 1);
	sameBytes(headParts(none, 3)[0]!, encodeHead(none, 3), "a head without gpu bytes");
	assert.throws(() => headParts(s, 0), /bad pieces/);
});

test("ranges cover the memory", () => {
	assert.equal(PIECE_CHUNKS, 512);
	const rs = pieceRanges(2 ** 31);
	assert.equal(rs.length, 64);
	assert.equal(rs[0]!.first, 0);
	assert.equal(rs.at(-1)!.end, 32768);
	for (let i = 0; i < rs.length; i++) {
		assert.equal(rs[i]!.end - rs[i]!.first, 512);
		if (i) assert.equal(rs[i]!.first, rs[i - 1]!.end, `no gap before range ${i}`);
	}
	assert.deepEqual(pieceRanges(10 * CHUNK, 4), [{ first: 0, end: 4 }, { first: 4, end: 8 }, { first: 8, end: 10 }]);
});

test("a piece refuses foreign chunks", () => {
	const s = snap(), memory = new Uint8Array(s.memory.length);
	const raw = encodePiece(s.memory, null, { first: 0, end: 8 });
	assert.ok(raw.length > 0);
	assert.throws(() => decodePieceInto(memory, raw, { first: 8, end: 16 }), /outside/);
	assert.throws(() => decodePieceInto(memory, raw, { first: 2, end: 8 }), /outside/);
	assert.equal(decodePieceInto(memory, raw, { first: 0, end: 8 }), raw.length / RECORD);
});

test("a cut piece is refused", () => {
	const s = snap(), memory = new Uint8Array(s.memory.length), r = { first: 0, end: 8 };
	const raw = encodePiece(s.memory, null, r);
	assert.throws(() => decodePieceInto(memory, raw.subarray(0, raw.length - 1), r), /not whole chunk records/);
	const longer = new Uint8Array(raw.length + 1); // bytes past the last record
	longer.set(raw);
	assert.throws(() => decodePieceInto(memory, longer, r), /not whole chunk records/);
});

test("format 1 refuses a head", () => {
	const s = snap();
	assert.throws(() => decodeSnapshot(encodeHead(s, 3)), { message: "unsupported snapshot version 3" });
	assert.throws(() => decodeHead(encodeSnapshot(s)), /version 2/);
});

test("a head refuses bytes it does not account for", () => {
	const head = encodeHead(snap(), 3);
	assert.throws(() => decodeHead(head.subarray(0, head.length - 1)), /ended early/);
	const longer = new Uint8Array(head.length + 1);
	longer.set(head);
	assert.throws(() => decodeHead(longer), /accounts for/);
});

test("format 1 refuses an in-place snapshot", () => {
	const s = snap();
	assert.throws(() => encodeSnapshot({ ...s, freePages: new Uint8Array(s.memory.length / PAGE / 8) }), /in-place/);
});

test("pieces mark the chunks they write, which a restore then trusts", () => {
	const s = snap(), memory = newSnapshotMemory(s.memory.length, true), used = new Uint8Array(s.memory.length / CHUNK);
	for (const r of pieceRanges(s.memory.length, 7)) decodePieceInto(memory, encodePiece(s.memory, null, r), r, used);
	assert.deepEqual([...used], Array.from({ length: used.length }, (_, c) => (c % 3 || c === used.length - 1 ? 1 : 0)));
	assert.throws(() => decodePieceInto(memory, new Uint8Array(0), { first: 0, end: 1 }, used.subarray(1)), /used-chunk map/);
	setUsedChunks(memory, used);
	const dst = new Uint8Array(memory.length);
	restoreSnapshotMemory(dst, memory, 0);
	sameBytes(dst, s.memory);
	// The restore copies the marked chunks only: a map that marks none restores nothing.
	setUsedChunks(memory, new Uint8Array(used.length));
	const none = new Uint8Array(memory.length);
	restoreSnapshotMemory(none, memory, 0);
	assert.ok(none.every((b) => b === 0));
	assert.throws(() => setUsedChunks(memory, used.subarray(1)), /used-chunk map/);
});
