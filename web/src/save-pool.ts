// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The save's pool of workers (save-pool-worker.ts): a snapshot's memory in pieces (js/core/snapshot-pieces.ts),
// compressed for a save (packPieces) and unpacked for a continue (unpackPieces) on poolSize() workers, 80 % of the
// visitor's cores, never all of them. The memory is on a SharedArrayBuffer (the kernel's own memory while the phone is
// paused, or a fresh one for a continue), so the workers share it rather than get copies. A worker runs one piece at
// a time and takes the next only once the last is done (a packed piece put away first), so at most `workers` pieces
// are in memory. The first failure, or the pool's signal, ends the pool: no piece is handed out after it, the workers
// are ended, and the promise rejects with it once the puts that started have settled.
import { CHUNK, setUsedChunks } from "../../js/core/snapshot.ts";
import type { PieceRange } from "../../js/core/snapshot-pieces.ts";
import type { PieceJob, PieceReply } from "./save-pool-worker.ts";

/** The pool's workers on a computer of `cores` (navigator.hardwareConcurrency): 80 % of them, rounded down, at least one. */
export function poolSize(cores: number | undefined): number {
	return cores && cores > 0 ? Math.max(1, Math.floor(0.8 * cores)) : 1;
}

/** Piece `index` of packPieces' ranges: its gzip bytes, its length before gzip, and the SHA-256 (hex) of `gz`. */
export interface PackedPiece { index: number; range: PieceRange; gz: Uint8Array; rawBytes: number; sha256: string }

/**
 * How a pool runs: `workers` at most (poolSize), started by `spawn` (save-pool-worker.ts), `progress` per piece done;
 * `signal` ends it (the machine whose memory it reads has ended), as its first failure would.
 */
interface PoolOptions { workers: number; spawn?: () => Worker; progress?: (done: number, total: number) => void; signal?: AbortSignal }

/** A stored piece that is not the one its save names (its SHA-256, or bytes that do not unpack): the save is damaged, and reading it again gives the same. */
export class DamagedPiece extends Error {
	constructor(message: string) {
		super(message);
		this.name = "DamagedPiece";
	}
}

/**
 * Encode, gzip and hash the pieces `ranges` of `memory` (its free pages,
 * `freePages`, as zeros: encodePiece), and `put` each one, which a worker
 * waits for before it takes another piece. Rejects with the first failure.
 */
export async function packPieces(memory: Uint8Array, freePages: Uint8Array | null, ranges: PieceRange[], o: PoolOptions & { put: (p: PackedPiece) => Promise<void> }): Promise<void> {
	needShared(memory);
	await runPool(ranges.length, o, (index) => ({ t: "pack", index, memory, freePages, range: ranges[index]! }), (index, r) => {
		if (r.t !== "packed") throw new Error(`save pool: piece ${index} was answered "${r.t}"`);
		return o.put({ index, range: ranges[index]!, gz: r.gz, rawBytes: r.rawBytes, sha256: r.sha256 });
	});
}

/**
 * Unpack stored `pieces` (gzip bytes, read by `blob` when a worker takes the
 * piece) into `memory`, a fresh one (newSnapshotMemory: zero), after each
 * piece's SHA-256 is checked; then give `memory` the chunks the pieces wrote
 * as its used chunks (setUsedChunks), so that a restore copies those alone
 * without scanning the rest. Rejects with the first failure; `memory` then
 * holds part of the pieces.
 */
export async function unpackPieces(memory: Uint8Array, pieces: Array<{ range: PieceRange; blob: () => Promise<Blob>; sha256: string }>, o: PoolOptions): Promise<void> {
	needShared(memory);
	const used = new Uint8Array(new SharedArrayBuffer(Math.ceil(memory.byteLength / CHUNK)));
	await runPool(pieces.length, o, async (index) => {
		const p = pieces[index]!;
		return { t: "unpack", index, memory, used, range: p.range, blob: await p.blob(), sha256: p.sha256 };
	}, (index, r) => {
		if (r.t !== "unpacked") throw new Error(`save pool: piece ${index} was answered "${r.t}"`);
	});
	setUsedChunks(memory, used.slice()); // a plain copy: no worker writes it any more
}

function needShared(memory: Uint8Array): void {
	if (typeof SharedArrayBuffer !== "function" || !(memory.buffer instanceof SharedArrayBuffer))
		throw new Error("save pool: the memory must be on a SharedArrayBuffer, which the workers share");
}

/** A pool's worker: a module worker of its own, which Vite bundles for the page. */
const spawnWorker = (): Worker => new Worker(new URL("./save-pool-worker.ts", import.meta.url), { type: "module", name: "save-pool" });

/**
 * Run pieces 0 to `total` - 1 on min(o.workers, total) workers, one piece per
 * worker at a time: `job(i)` makes piece i's job, `took(i, answer)` takes
 * the worker's answer, and only then does that worker take another piece;
 * o.progress counts the pieces done. The first failure (of `job`, a worker,
 * its answer or `took`) stops the handing out and ends the workers; the
 * promise rejects with it once every `took` that started has settled.
 */
async function runPool(total: number, o: PoolOptions, job: (i: number) => PieceJob | Promise<PieceJob>, took: (i: number, r: PieceReply) => void | Promise<void>): Promise<void> {
	const workers: PoolWorker[] = [];
	let next = 0, done = 0, failure: { error: unknown } | undefined;
	const fail = (error: unknown) => {
		if (failure) return;
		failure = { error };
		for (const w of workers) w.end(error);
	};
	const lane = async (w: PoolWorker) => {
		while (!failure && next < total) {
			const i = next++;
			const r = await w.run(await job(i));
			if (failure) return;
			if (r.t === "error") throw r.damaged ? new DamagedPiece(r.message) : new Error(r.message);
			await took(i, r);
			if (failure) return;
			o.progress?.(++done, total);
		}
	};
	const stop = () => fail(o.signal?.reason ?? new Error("the save pool was stopped"));
	if (o.signal?.aborted) stop();
	o.signal?.addEventListener("abort", stop);
	try {
		const n = failure ? 0 : Math.min(total, Math.max(1, Math.floor(o.workers) || 1));
		for (let k = 0; k < n; k++) workers.push(poolWorker((o.spawn ?? spawnWorker)()));
	} catch (e) {
		fail(e);
	}
	try {
		await Promise.all(workers.map((w) => lane(w).catch(fail)));
	} finally {
		o.signal?.removeEventListener("abort", stop);
	}
	for (const w of workers) w.end();
	if (failure) throw failure.error;
}

/** A worker that runs one job at a time; `end` terminates it, failing the job it runs (and any after) with `why`. */
interface PoolWorker { run(job: PieceJob): Promise<PieceReply>; end(why?: unknown): void }

function poolWorker(w: Worker): PoolWorker {
	let waiting: { resolve: (r: PieceReply) => void; reject: (e: unknown) => void } | undefined;
	let dead: { why: unknown } | undefined;
	const take = () => {
		const p = waiting;
		waiting = undefined;
		return p;
	};
	// A worker that fails (it did not start, it crashed) fails the job it runs, or else its next one.
	const die = (why: unknown) => {
		dead ??= { why };
		take()?.reject(why);
	};
	w.onmessage = (e: MessageEvent<PieceReply>) => take()?.resolve(e.data);
	w.onerror = (e: ErrorEvent) => {
		e.preventDefault();
		die(new Error(`a save worker failed: ${e.message || "it did not start"}`));
	};
	w.onmessageerror = () => die(new Error("a save worker's answer could not be read"));
	return {
		run: (job) => (dead ? Promise.reject(dead.why) : new Promise((resolve, reject) => {
			waiting = { resolve, reject };
			w.postMessage(job);
		})),
		end(why = new Error("the save pool ended")) {
			w.onmessage = w.onerror = w.onmessageerror = null;
			w.terminate();
			die(why);
		},
	};
}
