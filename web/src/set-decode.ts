// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The set worker's work (set-worker.ts), free of the DOM and OPFS: a held full set rebuilt into a file of its pages, and
// a set or a switch diff (its source's pages read from that file) decoded into a new phone's memory (js/core/kwpset.ts).
// A failure is a SetDecodeError whose kind says whether a stored file is to blame.
import { KwpsetError, decodeKwpset, fileSink, memorySink, readKwpset, type KwpsetFile, type PageSource } from "../../js/core/kwpset.ts";
import { PAGE, gpuLength } from "../../js/core/snapshot.ts";
import type { ZstdDecoder } from "../../js/core/zstd.ts";

/** A file read and written at byte offsets (FileSystemSyncAccessHandle's calls); read and write return the bytes done. */
export interface SyncFile {
	read(into: Uint8Array, at: number): number;
	write(from: Uint8Array, at: number): number;
	truncate(n: number): void;
	flush(): void;
	close(): void;
}

/** A failed rebuild or restore: "data", the set file is refused; "aborted", the caller's signal; "storage", any other (the file of pages, the tab's memory). */
export class SetDecodeError extends Error {
	readonly kind: "storage" | "data" | "aborted";
	constructor(kind: SetDecodeError["kind"], message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "SetDecodeError";
		this.kind = kind;
	}
}

const why = (e: unknown) => (e instanceof Error ? (e.name && e.name !== "Error" ? `${e.name}: ${e.message}` : e.message) : String(e));

/** `e` as a SetDecodeError: a KwpsetError is "data", a failure once `signal` aborted is "aborted", the rest "storage". */
export function setDecodeError(e: unknown, signal?: AbortSignal): SetDecodeError {
	if (e instanceof SetDecodeError) return e;
	if (e instanceof KwpsetError) return new SetDecodeError("data", e.message, { cause: e });
	if (signal?.aborted) return new SetDecodeError("aborted", `stopped (${why(signal.reason)})`, { cause: e });
	return new SetDecodeError("storage", why(e), { cause: e });
}

function readAt(file: SyncFile, into: Uint8Array, at: number): void {
	const n = file.read(into, at);
	if (n !== into.length) throw new SetDecodeError("storage", `the file of pages gave ${n} of ${into.length} bytes at ${at}`);
}

function writeAt(file: SyncFile, from: Uint8Array, at: number): void {
	const n = file.write(from, at);
	if (n !== from.length) throw new SetDecodeError("storage", `the file of pages took ${n} of ${from.length} bytes at ${at}`);
}

/**
 * Decode the full set `base` into `out` (emptied first), page j at j * 4096, and flush it; `out` stays open. On any
 * failure `out` is emptied and closed (their own errors ignored) before the promise rejects.
 */
export async function rebuildTo(base: Blob, out: SyncFile, zstd: ZstdDecoder, signal?: AbortSignal): Promise<{ pages: number; ms: number }> {
	const t0 = performance.now();
	try {
		signal?.throwIfAborted();
		const f = await readKwpset(base, zstd);
		if (f.head.from) throw new SetDecodeError("data", `kwpset: a switch diff (from the set of sha256 ${f.head.from.sha256}) is not a set to rebuild`);
		out.truncate(0);
		const sink = fileSink((at, into) => readAt(out, into, at), (at, b) => writeAt(out, b, at));
		await decodeKwpset(f, base, { zstd, sink, signal });
		out.flush();
		return { pages: f.head.pages, ms: performance.now() - t0 };
	} catch (e) {
		const err = setDecodeError(e, signal);
		try {
			out.truncate(0);
		} catch {}
		try {
			out.close();
		} catch {}
		throw err;
	}
}

/**
 * Decode `set` into `memory` (zero, of the set's size) and a GPU buffer of its own. A switch diff reads its source's
 * pages from `old.file` (rebuildTo's), refused ("data") before any write unless `old.sha256` is its source's.
 */
export async function restoreInto(
	set: Blob, old: { sha256: string; file: SyncFile } | null, memory: Uint8Array, zstd: ZstdDecoder, signal?: AbortSignal,
): Promise<{ gpu: Uint8Array<ArrayBuffer>; used: Uint8Array; file: KwpsetFile; ms: number }> {
	const t0 = performance.now();
	try {
		signal?.throwIfAborted();
		const f = await readKwpset(set, zstd);
		const memoryBytes = f.head.snapshot.memoryBytes as number;
		if (memory.byteLength !== memoryBytes)
			throw new SetDecodeError("data", `kwpset: a set of ${memoryBytes} bytes of memory for a phone of ${memory.byteLength}`);
		const gpu = new Uint8Array(gpuLength(f.head.snapshot));
		const sink = memorySink(f, memory, gpu);
		const pages: PageSource | null = old && { read: (id, count, into) => readAt(old.file, into.subarray(0, count * PAGE), id * PAGE) };
		await decodeKwpset(f, set, { zstd, sink, signal, old: old && pages ? { sha256: old.sha256, pages } : undefined });
		return { gpu, used: sink.used(), file: f, ms: performance.now() - t0 };
	} catch (e) {
		throw setDecodeError(e, signal);
	}
}
