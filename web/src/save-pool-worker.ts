// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A worker of the save's pool (save-pool.ts): one piece of a snapshot's memory (js/core/snapshot-pieces.ts) per job,
// with the memory shared, never copied. "pack" writes the piece's records a slice at a time into one buffer the worker
// keeps (pieceSlices), each slice into a gzip (CompressionStream) once the last is taken, and hashes the gzip bytes
// (SHA-256), which go to the page in one buffer; "unpack" checks a stored piece's SHA-256, gunzips it
// (DecompressionStream, refusing more bytes than its chunks can hold) and writes it into the memory, marking the chunks
// it wrote in the pool's used-chunk map. Every job is answered, a failure too ("error"; `damaged` for a stored piece
// that is not its save's), so handlePiece never rejects; the tests run it in their own thread.
import { CHUNK_RECORD } from "../../js/core/snapshot.ts";
import { checkRange, decodePieceInto, pieceSlices, type PieceRange } from "../../js/core/snapshot-pieces.ts";
import { sha256Hex } from "./android-manifest.ts";

/** A job for a worker: piece `index` (of the pool's list) of `memory`, on a SharedArrayBuffer. */
export type PieceJob =
	| { t: "pack"; index: number; memory: Uint8Array; freePages: Uint8Array | null; range: PieceRange }
	| { t: "unpack"; index: number; memory: Uint8Array; used: Uint8Array; range: PieceRange; blob: Blob; sha256: string };

/** A worker's answer to a job; `damaged`: a stored piece that is not the one its save names (its SHA-256, its bytes). */
export type PieceReply =
	| { t: "packed"; gz: Uint8Array<ArrayBuffer>; rawBytes: number; sha256: string }
	| { t: "unpacked"; records: number }
	| { t: "error"; message: string; damaged?: true };

/** What to transfer with a reply: the gzip bytes, which the worker no longer needs. */
export const replyTransfer = (r: PieceReply): ArrayBuffer[] => (r.t === "packed" ? [r.gz.buffer] : []);

/** A stored piece that is not its save's: another SHA-256, or bytes that do not decode as its chunks. */
class Damaged extends Error {}

/** Run one job; a failure is answered as "error". */
export async function handlePiece(job: PieceJob): Promise<PieceReply> {
	try {
		if (job.t === "pack") return await pack(job);
		if (job.t === "unpack") return await unpack(job);
		throw new Error(`save pool: no job "${(job as { t: unknown }).t}"`);
	} catch (e) {
		return { t: "error", message: (e as Error)?.message ?? String(e), ...(e instanceof Damaged ? { damaged: true as const } : {}) };
	}
}

/** Chunk records per slice of a piece: 16 (1 MiB). */
const SLICE_RECORDS = 16;
/**
 * The slice buffers of the jobs that ended, for the next: a worker runs one job at a time, so it makes one and keeps it
 * (no new raw buffer per piece, nothing for the collector); the tests' in-process workers share this module.
 */
const slabs: Uint8Array<ArrayBuffer>[] = [];

async function pack({ memory, freePages, range }: Extract<PieceJob, { t: "pack" }>): Promise<PieceReply> {
	const slab = slabs.pop() ?? new Uint8Array(SLICE_RECORDS * CHUNK_RECORD);
	const gzip = new CompressionStream("gzip"), w = gzip.writable.getWriter();
	const out = readAll(gzip.readable);
	let rawBytes = 0;
	try {
		// A write settles once the gzip has taken the slice (Compression Streams: it compresses the whole chunk), so the
		// slab is free for the next one.
		for (const n of pieceSlices(memory, freePages, range, slab)) {
			await w.write(slab.subarray(0, n));
			rawBytes += n;
		}
		await w.close();
	} catch (e) {
		void out.catch(() => {});
		await w.abort(e).catch(() => {});
		throw e;
	} finally {
		slabs.push(slab);
	}
	const gz = await out;
	return { t: "packed", gz, rawBytes, sha256: await sha256Hex(gz) };
}

/** A stream's bytes in one buffer of their length. */
async function readAll(s: ReadableStream<Uint8Array>): Promise<Uint8Array<ArrayBuffer>> {
	const parts: Uint8Array[] = [];
	let n = 0;
	for (const r = s.getReader(); ;) {
		const { done, value } = await r.read();
		if (done) break;
		parts.push(value);
		n += value.length;
	}
	const all = new Uint8Array(n);
	for (let at = 0, i = 0; i < parts.length; at += parts[i]!.length, i++) all.set(parts[i]!, at);
	return all;
}

async function unpack({ index, memory, used, range, blob, sha256 }: Extract<PieceJob, { t: "unpack" }>): Promise<PieceReply> {
	checkRange(memory, range);
	const what = `piece ${index} (chunks ${range.first}-${range.end})`;
	const gz = new Uint8Array(await blob.arrayBuffer());
	const got = await sha256Hex(gz);
	if (got !== sha256) throw new Damaged(`save: ${what} has sha256 ${got.slice(0, 12)}…, its save says ${String(sha256).slice(0, 12)}…`);
	let raw: Uint8Array;
	try {
		raw = await gunzipAtMost(gz, (range.end - range.first) * CHUNK_RECORD, what);
		return { t: "unpacked", records: decodePieceInto(memory, raw, range, used) };
	} catch (e) {
		// Bytes of the right SHA-256 that do not unpack were written so; a buffer the browser could not allocate was not.
		const why = (e as Error)?.message ?? String(e);
		throw /allocation failed|out of memory/i.test(why) ? e : new Damaged(why);
	}
}

/** A stream of `bytes` in one chunk. */
function once(bytes: Uint8Array<ArrayBuffer>): ReadableStream<Uint8Array<ArrayBuffer>> {
	return new ReadableStream({ start(c) { c.enqueue(bytes); c.close(); } });
}

/** `gz` gunzipped into one buffer of `most` bytes (a piece's: the records of every chunk of `what`); more is refused as it arrives. */
export async function gunzipAtMost(gz: Uint8Array<ArrayBuffer>, most: number, what: string): Promise<Uint8Array> {
	const out = new Uint8Array(most), reader = once(gz).pipeThrough(new DecompressionStream("gzip")).getReader();
	try {
		for (let n = 0; ;) {
			const { done, value } = await reader.read();
			if (done) return out.subarray(0, n);
			if (value.length > most - n) throw new Error(`save: ${what} unpacks to more than ${most} bytes`);
			out.set(value, n);
			n += value.length;
		}
	} finally {
		void reader.cancel().catch(() => {});
	}
}

// A dedicated worker answers its page; imported elsewhere (the tests), the module only exports.
if (typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope === "function") {
	const scope = globalThis as unknown as {
		postMessage(msg: PieceReply, transfer: Transferable[]): void;
		addEventListener(type: "message", fn: (e: MessageEvent<PieceJob>) => void): void;
	};
	scope.addEventListener("message", (e) => void handlePiece(e.data).then((r) => scope.postMessage(r, replyTransfer(r))));
}
