// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// KWPSET1: a snapshot set as one file of pages (.agents/js.md, "Snapshot
// sets"). The pages are the machine's non-zero 4 KiB pages in address
// order, then its GPU state in 4 KiB pages; a page map says where each
// memory page goes. zstd/pdiff.c compresses the pages in batches, each a
// zstd frame whose prefix is a few reference pages: of an earlier batch,
// or, in a switch diff, of the set it starts from. This module has the
// format's constants, the pack side (a snapshot's pages, map and head;
// guest/tools/kwpset.ts writes the file) and the decode side (a file's
// pages into guest memory, or into a file of pages: a diff's source).
import { CHUNK, PAGE, checkHeader, gpuLength, headerSnapshot, snapshotHeader, type KernelSnapshot } from "./snapshot.ts";
import { isZeroBytes } from "./zero-scan.ts";
import { ZstdError, type ZstdDecoder } from "./zstd.ts";

/** A kwpset file's first bytes; a u32 head length (little-endian) and the head (JSON) follow. */
export const KWPSET_MAGIC = "KWPSET1\n";
/** The head's `format`. */
export const KWPSET_FORMAT = "kwpset 1";
/** The head's length at most. */
export const KWPSET_MAX_HEAD_BYTES = 16 << 20;
/** The pdiff body's first bytes; six u32 (little-endian) follow: page size, batch pages, old pages, new pages, batches, flags. */
export const PDIFF_MAGIC = "PDIF0\0\0\0";
/** The pdiff body's header: its magic and the six u32. */
export const PDIFF_HEADER_BYTES = 32;
/** Pages per batch (one zstd frame each); the last batch may have fewer. */
export const PDIFF_BATCH_PAGES = 1024;
/** A batch's frame bytes at most: ZSTD_compressBound of a full batch (pdiff.c's frame buffer). */
export const PDIFF_MAX_FRAME_BYTES = PDIFF_BATCH_PAGES * PAGE + ((PDIFF_BATCH_PAGES * PAGE) >> 8);
/** The pdiff flags' bit 0: a batch may refer to pages of earlier batches (ids from `oldPages` up). */
export const PDIFF_SELF_REFS = 1;

/** A kwpset file's head. */
export interface KwpsetHead {
	format: typeof KWPSET_FORMAT;
	/** The KWSNAP header of the snapshot (snapshotHeader) without `chunks`. */
	snapshot: Record<string, unknown>;
	/** The pages, N: `memPages`, then ceil(gpuBytes / 4096). */
	pages: number;
	/** The memory's non-zero pages, M: the page map's set bits. */
	memPages: number;
	/** A switch diff's source: the sha256 of its full file and its pages, P; a full set: null (P = 0). */
	from: null | { sha256: string; pages: number };
	/** The bytes of the page map's zstd frame. */
	mapBytes: number;
	/** The sha256 of the N pages. */
	pagesSha256: string;
}

/** What packSnapshot returns: the head's own fields, the pages, the page map and the console input. */
export interface KwpsetPack {
	head: Omit<KwpsetHead, "from" | "mapBytes" | "pagesSha256">;
	/** N pages of 4 KiB: the memory's non-zero pages in address order, then the GPU state, its last page padded with zeros. */
	pages: Uint8Array;
	/** One bit per 4 KiB page of the memory, least significant bit first: set for each page in `pages`. */
	map: Uint8Array;
	/** The snapshot's console input (s.input itself). */
	input: Uint8Array;
}

/**
 * The pages of `s` in kwpset order with their page map and the head's own
 * fields. An in-place snapshot (one with `freePages`) is refused: its free
 * pages are not zero.
 */
export function packSnapshot(s: KernelSnapshot): KwpsetPack {
	if (s.freePages) throw new Error("kwpset: an in-place snapshot (freePages) cannot be packed: its free pages are not zero");
	const mem = s.memory;
	if (mem.byteLength % CHUNK || mem.byteOffset % 4) throw new Error("snapshot memory must be whole 64 KiB pages");
	const memoryPages = mem.byteLength / PAGE;
	const map = new Uint8Array(memoryPages / 8);
	let memPages = 0;
	for (let p = 0; p < memoryPages; p++) {
		if (isZeroBytes(mem, p * PAGE, PAGE)) continue;
		map[p >> 3]! |= 1 << (p & 7);
		memPages++;
	}
	const gpu = s.gpu ?? new Uint8Array(0);
	const n = memPages + Math.ceil(gpu.length / PAGE);
	const pages = new Uint8Array(n * PAGE);
	for (let p = 0, j = 0; j < memPages; p++) if (map[p >> 3]! & (1 << (p & 7))) pages.set(mem.subarray(p * PAGE, (p + 1) * PAGE), j++ * PAGE);
	pages.set(gpu, memPages * PAGE);
	return { head: { format: KWPSET_FORMAT, snapshot: snapshotHeader(s), pages: n, memPages }, pages, map, input: s.input };
}

/** A refused kwpset file: "data", damaged or not a set this decodes; "source", a switch diff without its source set or with another. */
export class KwpsetError extends Error {
	readonly kind: "data" | "source";
	constructor(kind: "data" | "source", message: string) {
		super(`kwpset: ${message}`);
		this.name = "KwpsetError";
		this.kind = kind;
	}
}

const data = (message: string) => new KwpsetError("data", message);

/** A kwpset file read up to its batches (readKwpset). */
export interface KwpsetFile {
	head: KwpsetHead;
	/** The console input. */
	input: Uint8Array;
	/** The page map, decoded: one bit per 4 KiB page of the memory, least significant bit first. */
	map: Uint8Array;
	/** Where the pdiff body (its header) starts in the file. */
	bodyAt: number;
	/** The file's bytes. */
	size: number;
}

/** Pages by number (4 KiB each): read(id, count, into) fills `into` with pages id to id + count - 1. */
export interface PageSource {
	read(id: number, count: number, into: Uint8Array): void | Promise<void>;
}

/** Where decodeKwpset puts a set's pages, a batch at a time in page order, and reads them back for self refs. */
export interface PageSink extends PageSource {
	/** Done with `pages` when it returns or its promise settles: the buffer is reused. */
	write(id: number, pages: Uint8Array): void | Promise<void>;
}

/** The bytes a Blob is read by at least. */
const WINDOW = 8 << 20;
/** A varint's bytes at most: every number in the body fits in 32 bits. */
const MAX_VARINT_BYTES = 5;

/** A Blob read in order from `at`, a window at a time. */
class BlobReader {
	readonly #file: Blob;
	#buf = new Uint8Array(0);
	#start: number;
	#p = 0;

	constructor(file: Blob, at: number) {
		this.#file = file;
		this.#start = at;
	}

	/** Where the next byte is in the file. */
	get at(): number {
		return this.#start + this.#p;
	}

	/** Make the next `n` bytes readable; refuses a file that ends first. */
	async need(n: number): Promise<void> {
		if (this.#buf.length - this.#p >= n) return;
		const at = this.at, end = Math.min(this.#file.size, at + Math.max(n, WINDOW));
		if (end - at < n) throw data(`the file is cut short (${n} bytes needed at ${at}, ${Math.max(0, this.#file.size - at)} left)`);
		this.#buf = new Uint8Array(await this.#file.slice(at, end).arrayBuffer());
		this.#start = at;
		this.#p = 0;
	}

	/** The next `n` bytes (made readable by need), a view. */
	bytes(n: number): Uint8Array {
		return this.#buf.subarray(this.#p, (this.#p += n));
	}

	u32(): number {
		const b = this.bytes(4);
		return new DataView(b.buffer, b.byteOffset, 4).getUint32(0, true);
	}

	async varint(): Promise<number> {
		// At the file's end, need(1) refuses it as cut short.
		await this.need(Math.min(MAX_VARINT_BYTES, this.#file.size - this.at) || 1);
		let v = 0;
		for (let i = 0; i < MAX_VARINT_BYTES; i++) {
			const x = this.#buf[this.#p++];
			if (x === undefined) throw data(`the file is cut short (in a varint at ${this.at - 1})`);
			v += (x & 0x7f) * 2 ** (7 * i);
			if (x < 0x80) return v;
		}
		throw data(`a varint of more than ${MAX_VARINT_BYTES} bytes at ${this.at - MAX_VARINT_BYTES}`);
	}
}

const latin1 = (b: Uint8Array) => String.fromCharCode(...b);
const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;

/** The head's KWSNAP header, checked as the header of a file (snapshot.ts checkHeader) with no chunks. */
function checkedHeader(head: KwpsetHead): ReturnType<typeof JSON.parse> {
	try {
		const h = checkHeader({ ...head.snapshot, chunks: 0 });
		gpuLength(h);
		return h;
	} catch (e) {
		throw data(e instanceof Error ? e.message : String(e));
	}
}

/** The page map from its frame: `bytes` bytes whose set bits number `pages`. */
function decodeMap(zstd: ZstdDecoder, frame: Uint8Array, bytes: number, pages: number): Uint8Array {
	const out = new Uint8Array(bytes + 1);
	let n: number;
	try {
		n = zstd.decompress(frame, null, out);
	} catch (e) {
		if (e instanceof ZstdError) throw data(`the page map: ${e.zstd}`);
		throw e;
	}
	if (n !== bytes) throw data(`a page map of ${n} bytes for ${bytes * 8} pages of memory`);
	let bits = 0;
	for (let i = 0; i < bytes; i++) for (let x = out[i]!; x; x &= x - 1) bits++;
	if (bits !== pages) throw data(`the page map has ${bits} pages, the head ${pages}`);
	return out.slice(0, bytes);
}

/** The parts of kwpset file `file` before its batches, checked; refuses (KwpsetError "data") another file or a damaged one. */
export async function readKwpset(file: Blob, zstd: ZstdDecoder): Promise<KwpsetFile> {
	const r = new BlobReader(file, 0);
	await r.need(KWPSET_MAGIC.length + 4);
	if (latin1(r.bytes(KWPSET_MAGIC.length)) !== KWPSET_MAGIC) throw data("not a kwpset file");
	const len = r.u32();
	if (len > KWPSET_MAX_HEAD_BYTES) throw data(`a head of ${len} bytes (at most ${KWPSET_MAX_HEAD_BYTES})`);
	await r.need(len);
	let head: KwpsetHead;
	try {
		head = JSON.parse(new TextDecoder().decode(r.bytes(len)));
	} catch {
		throw data("the head is not JSON");
	}
	if (head?.format !== KWPSET_FORMAT) throw data(`not a ${KWPSET_FORMAT} file (format ${JSON.stringify(head?.format)})`);
	const h = checkedHeader(head);
	const { pages, memPages, from, mapBytes } = head, gpuBytes = gpuLength(h);
	if (!isCount(memPages) || pages !== memPages + Math.ceil(gpuBytes / PAGE))
		throw data(`${pages} pages for ${memPages} pages of memory and ${gpuBytes} bytes of GPU state`);
	if (from !== null && !(from && typeof from.sha256 === "string" && isCount(from.pages))) throw data(`bad from ${JSON.stringify(from)}`);
	if (!isCount(mapBytes) || !mapBytes) throw data(`bad mapBytes ${mapBytes}`);
	await r.need(h.inputBytes);
	const input = r.bytes(h.inputBytes).slice();
	await r.need(mapBytes);
	const map = decodeMap(zstd, r.bytes(mapBytes), h.memoryBytes / PAGE / 8, memPages);
	const bodyAt = r.at;
	await r.need(PDIFF_HEADER_BYTES);
	const b = r.bytes(PDIFF_HEADER_BYTES), dv = new DataView(b.buffer, b.byteOffset, PDIFF_HEADER_BYTES);
	const words = [0, 1, 2, 3, 4, 5].map((i) => dv.getUint32(8 + 4 * i, true));
	const want = [PAGE, PDIFF_BATCH_PAGES, from?.pages ?? 0, pages, Math.ceil(pages / PDIFF_BATCH_PAGES), PDIFF_SELF_REFS];
	if (latin1(b.subarray(0, 8)) !== PDIFF_MAGIC || words.some((w, i) => w !== want[i]))
		throw data(`a body header of ${words.join(" ")} for a head of ${want.join(" ")} (page size, batch pages, old pages, pages, batches, flags)`);
	return { head, input, map, bodyAt, size: file.size };
}

/** The pages `ids` name, in order, into `prefix`: those below `p` from the source, the others (less p) from the sink. */
async function readRefs(ids: number[], p: number, old: PageSource | undefined, sink: PageSink, prefix: Uint8Array): Promise<void> {
	for (let k = 0; k < ids.length;) {
		const id = ids[k]!;
		let end = k + 1;
		// A run of consecutive ids on one side of p is one read.
		while (end < ids.length && ids[end] === id + end - k && (id >= p || ids[end]! < p)) end++;
		const into = prefix.subarray(k * PAGE, end * PAGE);
		await (id < p ? old!.read(id, end - k, into) : sink.read(id - p, end - k, into));
		k = end;
	}
}

/**
 * Decode the batches of `f` (readKwpset of `file`) into `o.sink`. A switch diff needs `o.old`, its source's
 * sha256 and pages: else it is refused ("source") before any write. `o.signal` is checked before each batch.
 */
export async function decodeKwpset(
	f: KwpsetFile, file: Blob,
	o: { zstd: ZstdDecoder; sink: PageSink; old?: { sha256: string; pages: PageSource }; signal?: AbortSignal; onBatch?: (done: number, of: number) => void },
): Promise<void> {
	const { head } = f, p = head.from?.pages ?? 0;
	if (head.from && o.old?.sha256 !== head.from.sha256)
		throw new KwpsetError("source", o.old
			? `a switch diff from the set of sha256 ${head.from.sha256}, given the source set of ${o.old.sha256}`
			: `a switch diff without its source set (sha256 ${head.from.sha256})`);
	const batches = Math.ceil(head.pages / PDIFF_BATCH_PAGES);
	const r = new BlobReader(file, f.bodyAt + PDIFF_HEADER_BYTES);
	const out = new Uint8Array(Math.min(head.pages, PDIFF_BATCH_PAGES) * PAGE);
	for (let b = 0; b < batches; b++) {
		o.signal?.throwIfAborted();
		const first = b * PDIFF_BATCH_PAGES, pages = out.subarray(0, Math.min(PDIFF_BATCH_PAGES, head.pages - first) * PAGE);
		const nrefs = await r.varint(), ids: number[] = [];
		// pdiff.c gives a batch at most one ref per page: a larger count would only size the prefix.
		if (nrefs > pages.length / PAGE) throw data(`batch ${b}: ${nrefs} refs for its ${pages.length / PAGE} pages`);
		for (let k = 0, id = 0; k < nrefs; k++) {
			const gap = await r.varint();
			if (k && !gap) throw data(`batch ${b}: its ref ids do not ascend`);
			id += gap;
			if (id >= p + first) throw data(`batch ${b}: ref ${id} is neither one of the source's ${p} pages nor a page of an earlier batch`);
			ids.push(id);
		}
		const size = await r.varint();
		if (size > PDIFF_MAX_FRAME_BYTES) throw data(`batch ${b}: a frame of ${size} bytes (at most ${PDIFF_MAX_FRAME_BYTES})`);
		await r.need(size);
		const frame = r.bytes(size);
		const prefix = nrefs ? new Uint8Array(nrefs * PAGE) : null;
		if (prefix) await readRefs(ids, p, o.old?.pages, o.sink, prefix);
		let n: number;
		try {
			n = o.zstd.decompress(frame, prefix, pages);
		} catch (e) {
			if (e instanceof ZstdError) throw data(`batch ${b} of ${batches}: ${e.zstd}`);
			throw e;
		}
		if (n !== pages.length) throw data(`batch ${b} of ${batches}: ${n} bytes, not ${pages.length / PAGE} pages`);
		await o.sink.write(first, pages);
		o.onBatch?.(b + 1, batches);
	}
	if (r.at !== file.size) throw data(`${file.size - r.at} bytes past the last batch`);
}

/**
 * A sink into zeroed buffers of the set's memoryBytes and gpuBytes (page j < M to the map's j-th set bit).
 * `used()`: one byte per 64 KiB chunk of `memory`, 1 where a page went (for setUsedChunks).
 */
export function memorySink(f: KwpsetFile, memory: Uint8Array, gpu: Uint8Array): PageSink & { used(): Uint8Array } {
	checkBuffers(f.head, memory, gpu);
	const m = f.head.memPages;
	// Page j's page number in the memory.
	const at = new Uint32Array(m);
	for (let i = 0, j = 0; j < m; i++) if (f.map[i >> 3]! & (1 << (i & 7))) at[j++] = i;
	const used = new Uint8Array(memory.byteLength / CHUNK);
	const page = (j: number) => (j < m ? memory.subarray(at[j]! * PAGE, (at[j]! + 1) * PAGE) : gpu.subarray((j - m) * PAGE, (j - m + 1) * PAGE));
	return {
		read(id, count, into) {
			for (let k = 0; k < count; k++) {
				const src = page(id + k);
				into.set(src, k * PAGE);
				// The GPU state's last page is short: the rest of it is zero.
				into.fill(0, k * PAGE + src.length, (k + 1) * PAGE);
			}
		},
		write(id, pages) {
			for (let k = 0; k < pages.length / PAGE; k++) {
				const j = id + k, dst = page(j);
				dst.set(pages.subarray(k * PAGE, k * PAGE + dst.length));
				if (j < m) used[Math.floor((at[j]! * PAGE) / CHUNK)] = 1;
			}
		},
		used: () => used,
	};
}

/** A sink into a file of the set's N pages, page j at j * 4096: `read` fills `into` from `at`, `write` writes `b` at `at`. */
export function fileSink(read: (at: number, into: Uint8Array) => void, write: (at: number, b: Uint8Array) => void): PageSink {
	return {
		read: (id, count, into) => read(id * PAGE, into.subarray(0, count * PAGE)),
		write: (id, pages) => write(id * PAGE, pages),
	};
}

/** The snapshot of a set (its head and input) whose pages were decoded into `memory` and `gpu` (memorySink). */
export function kwpsetSnapshot(f: Pick<KwpsetFile, "head" | "input">, memory: Uint8Array, gpu: Uint8Array): KernelSnapshot {
	return { ...headerSnapshot(checkBuffers(f.head, memory, gpu), f.input, gpu), memory };
}

/** Throw unless `memory` and `gpu` have the sizes of the set's memory and GPU state; returns its checked header. */
function checkBuffers(head: KwpsetHead, memory: Uint8Array, gpu: Uint8Array): ReturnType<typeof JSON.parse> {
	const h = checkedHeader(head), gpuBytes = gpuLength(h);
	if (memory.byteLength !== h.memoryBytes || gpu.length !== gpuBytes)
		throw new Error(`kwpset: a memory of ${memory.byteLength} bytes and ${gpu.length} bytes of GPU state for a set of ${h.memoryBytes} and ${gpuBytes}`);
	return h;
}
