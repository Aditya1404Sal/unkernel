// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A worker of the save's pool (save-pool.ts): one piece of a snapshot's memory (js/core/snapshot-pieces.ts) per job,
// with the memory shared, never copied. "pack" encodes the piece, gzips it (CompressionStream) and hashes the gzip
// bytes (SHA-256); "unpack" checks a stored piece's SHA-256, gunzips it (DecompressionStream, refusing more bytes than
// its chunks can hold) and writes it into the memory, marking the chunks it wrote in the pool's used-chunk map. Every
// job is answered, a failure too ("error"), so handlePiece never rejects; the tests run it in their own thread.
import { CHUNK_RECORD } from "../../js/core/snapshot.ts";
import { checkRange, decodePieceInto, encodePiece, type PieceRange } from "../../js/core/snapshot-pieces.ts";
import { sha256Hex } from "./android-manifest.ts";

/** A job for a worker: piece `index` (of the pool's list) of `memory`, on a SharedArrayBuffer. */
export type PieceJob =
	| { t: "pack"; index: number; memory: Uint8Array; freePages: Uint8Array | null; range: PieceRange }
	| { t: "unpack"; index: number; memory: Uint8Array; used: Uint8Array; range: PieceRange; blob: Blob; sha256: string };

/** A worker's answer to a job. */
export type PieceReply =
	| { t: "packed"; gz: Uint8Array<ArrayBuffer>; rawBytes: number; sha256: string }
	| { t: "unpacked"; records: number }
	| { t: "error"; message: string };

/** What to transfer with a reply: the gzip bytes, which the worker no longer needs. */
export const replyTransfer = (r: PieceReply): ArrayBuffer[] => (r.t === "packed" ? [r.gz.buffer] : []);

/** Run one job; a failure is answered as "error". */
export async function handlePiece(job: PieceJob): Promise<PieceReply> {
	try {
		if (job.t === "pack") return await pack(job);
		if (job.t === "unpack") return await unpack(job);
		throw new Error(`save pool: no job "${(job as { t: unknown }).t}"`);
	} catch (e) {
		return { t: "error", message: (e as Error)?.message ?? String(e) };
	}
}

async function pack({ memory, freePages, range }: Extract<PieceJob, { t: "pack" }>): Promise<PieceReply> {
	const raw = encodePiece(memory, freePages, range) as Uint8Array<ArrayBuffer>;
	const gz = new Uint8Array(await new Response(once(raw).pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
	return { t: "packed", gz, rawBytes: raw.length, sha256: await sha256Hex(gz) };
}

async function unpack({ index, memory, used, range, blob, sha256 }: Extract<PieceJob, { t: "unpack" }>): Promise<PieceReply> {
	checkRange(memory, range);
	const what = `piece ${index} (chunks ${range.first}-${range.end})`;
	const gz = new Uint8Array(await blob.arrayBuffer());
	const got = await sha256Hex(gz);
	if (got !== sha256) throw new Error(`save: ${what} has sha256 ${got.slice(0, 12)}…, its save says ${String(sha256).slice(0, 12)}…`);
	const raw = await gunzipAtMost(gz, (range.end - range.first) * CHUNK_RECORD, what);
	return { t: "unpacked", records: decodePieceInto(memory, raw, range, used) };
}

/** A stream of `bytes` in one chunk. */
function once(bytes: Uint8Array<ArrayBuffer>): ReadableStream<Uint8Array<ArrayBuffer>> {
	return new ReadableStream({ start(c) { c.enqueue(bytes); c.close(); } });
}

/** `gz` gunzipped into one buffer of `most` bytes (the records of every chunk of piece `what`); more is refused as it arrives. */
async function gunzipAtMost(gz: Uint8Array<ArrayBuffer>, most: number, what: string): Promise<Uint8Array> {
	const out = new Uint8Array(most), reader = once(gz).pipeThrough(new DecompressionStream("gzip")).getReader();
	try {
		for (let n = 0; ;) {
			const { done, value } = await reader.read();
			if (done) return out.subarray(0, n);
			if (value.length > most - n) throw new Error(`save: ${what} unpacks to more than its chunks hold (${most} bytes)`);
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
