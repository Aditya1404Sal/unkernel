// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// KWPSET1: a snapshot set as one file of pages (.agents/js.md, "Snapshot
// sets"). The pages are the machine's non-zero 4 KiB pages in address
// order, then its GPU state in 4 KiB pages; a page map says where each
// memory page goes. zstd/pdiff.c compresses the pages in batches, each a
// zstd frame whose prefix is a few reference pages: of an earlier batch,
// or, in a switch diff, of the set it starts from. This module has the
// format's constants and the pack side (a snapshot's pages, map and head);
// guest/tools/kwpset.ts writes the file.
import { CHUNK, PAGE, snapshotHeader, type KernelSnapshot } from "./snapshot.ts";
import { isZeroBytes } from "./zero-scan.ts";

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
