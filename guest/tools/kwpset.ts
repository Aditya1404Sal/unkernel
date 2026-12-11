#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Aditya Salunkhe
// Snapshot sets as kwpset files (js/core/kwpset.ts; .agents/js.md,
// "Snapshot sets").
//
//   node guest/tools/kwpset.ts pack SNAP.kwsnap.gz DIR
//   node guest/tools/kwpset.ts make OUT.kwpset DIR [--from SOURCE.kwpset SOURCE_DIR] [--pdiff PATH]
//   node guest/tools/kwpset.ts verify FILE.kwpset SNAP.kwsnap.gz [--from SOURCE.kwpset]
//
// pack decodes a saved snapshot (a KWSNAP file, gzip'd or not) and writes
// what packSnapshot makes of it into DIR: pages.raw (the N pages),
// head.json (the head's own fields), map.bin (the page map) and input.bin
// (the console input).
// make writes the kwpset file of DIR's pack: a full set, or with --from a
// switch diff from SOURCE.kwpset, the full set whose pack is SOURCE_DIR.
// The page map's frame is Node's zstd (level 19, checksum on), the pages'
// batches are zstd/pdiff's (--pdiff, default $KW_BUILD/zstd/pdiff, KW_BUILD
// defaulting to vendor/build; zstd/build.sh native). It prints the file's
// size, N, M and batches, then pdiff's stats line.
// verify decodes a kwpset file (a switch diff from SOURCE.kwpset, decoded
// first into a temporary file) and compares it with the saved snapshot:
// every memory byte, the GPU state, the header's fields, the input, the
// used chunks and the pages' sha256. It prints "ok" and the ms of each
// part, or each difference and exits 1.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, createReadStream, existsSync, mkdirSync, mkdtempSync, openAsBlob, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { constants as zlib, zstdCompressSync } from "node:zlib";
import {
	KWPSET_FORMAT, KWPSET_MAGIC, KWPSET_MAX_HEAD_BYTES, PDIFF_BATCH_PAGES, PDIFF_HEADER_BYTES, PDIFF_MAGIC, PDIFF_SELF_REFS,
	decodeKwpset, fileSink, kwpsetSnapshot, memorySink, packSnapshot, readKwpset, type KwpsetHead, type KwpsetPack, type PageSink, type PageSource,
} from "../../js/core/kwpset.ts";
import { PAGE, decodeSnapshotStream, newSnapshotMemory, sentSnapshot, snapshotHeader, type KernelSnapshot } from "../../js/core/snapshot.ts";
import { ZstdDecoder } from "../../js/core/zstd.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

/** zstd/build.sh native's pdiff: $KW_BUILD/zstd/pdiff, KW_BUILD defaulting to vendor/build. */
export function defaultPdiff(): string {
	return path.resolve(process.env.KW_BUILD || path.join(root, "vendor/build"), "zstd/pdiff");
}

/** A saved snapshot file (KWSNAP, gzip'd or not), decoded. */
export async function readSnapshotFile(file: string): Promise<KernelSnapshot> {
	const magic = Buffer.alloc(2), fd = openSync(file, "r");
	try {
		readSync(fd, magic, 0, 2, 0);
	} finally {
		closeSync(fd);
	}
	let stream = Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>;
	if (magic[0] === 0x1f && magic[1] === 0x8b) stream = stream.pipeThrough(new DecompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
	return decodeSnapshotStream(stream);
}

/** Write a pack (packSnapshot) into `dir`: pages.raw, head.json, map.bin, input.bin. */
export function writePack(dir: string, p: KwpsetPack): void {
	mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(dir, "pages.raw"), p.pages);
	writeFileSync(path.join(dir, "head.json"), JSON.stringify(p.head) + "\n");
	writeFileSync(path.join(dir, "map.bin"), p.map);
	writeFileSync(path.join(dir, "input.bin"), p.input);
}

/** pack: the snapshot file `snap` packed into `dir`; returns the head's fields. */
export async function packFile(snap: string, dir: string): Promise<KwpsetPack["head"]> {
	const p = packSnapshot(await readSnapshotFile(snap));
	writePack(dir, p);
	return p.head;
}

function sha256File(file: string): string {
	const h = createHash("sha256"), buf = Buffer.allocUnsafe(8 << 20), fd = openSync(file, "r");
	try {
		for (let n; (n = readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n));
	} finally {
		closeSync(fd);
	}
	return h.digest("hex");
}

function writeAll(fd: number, b: Uint8Array): void {
	for (let at = 0; at < b.length;) at += writeSync(fd, b, at, b.length - at);
}

/** A pack directory, checked: its head's fields, map and input, and its pages' file and sha256. */
interface PackDir { head: KwpsetPack["head"]; map: Uint8Array; input: Uint8Array; pagesFile: string; pagesSha256: string }

function readPack(dir: string): PackDir {
	const head = JSON.parse(readFileSync(path.join(dir, "head.json"), "utf8")) as KwpsetPack["head"];
	const bad = (what: string) => new Error(`kwpset: ${dir}: ${what}`);
	const s = head?.snapshot;
	if (head?.format !== KWPSET_FORMAT || !s || typeof s !== "object") throw bad("head.json is not a pack's head");
	const memoryBytes = s.memoryBytes as number, gpuBytes = (s.gpuBytes ?? 0) as number;
	if (!Number.isSafeInteger(memoryBytes) || memoryBytes <= 0 || memoryBytes % (PAGE * 8)) throw bad(`bad memoryBytes ${memoryBytes}`);
	if (!Number.isSafeInteger(gpuBytes) || gpuBytes < 0) throw bad(`bad gpuBytes ${gpuBytes}`);
	const map = new Uint8Array(readFileSync(path.join(dir, "map.bin")));
	const input = new Uint8Array(readFileSync(path.join(dir, "input.bin")));
	let bits = 0;
	for (const b of map) for (let x = b; x; x &= x - 1) bits++;
	if (map.length * 8 * PAGE !== memoryBytes) throw bad(`a map of ${map.length} bytes for ${memoryBytes} bytes of memory`);
	if (bits !== head.memPages) throw bad(`the map has ${bits} pages, the head ${head.memPages}`);
	if (head.pages !== head.memPages + Math.ceil(gpuBytes / PAGE)) throw bad(`${head.pages} pages for ${head.memPages} of memory and ${gpuBytes} bytes of GPU state`);
	if (input.length !== s.inputBytes) throw bad(`input.bin has ${input.length} bytes, the head ${String(s.inputBytes)}`);
	const pagesFile = path.join(dir, "pages.raw");
	const size = statSync(pagesFile).size;
	if (size !== head.pages * PAGE) throw bad(`pages.raw has ${size} bytes, not ${head.pages} pages`);
	return { head, map, input, pagesFile, pagesSha256: sha256File(pagesFile) };
}

/** The head of the kwpset file `file`. */
function readKwpsetHead(file: string): KwpsetHead {
	const fd = openSync(file, "r");
	try {
		const start = Buffer.alloc(12);
		readSync(fd, start, 0, 12, 0);
		const len = start.readUInt32LE(8);
		if (start.subarray(0, 8).toString("latin1") !== KWPSET_MAGIC || len > KWPSET_MAX_HEAD_BYTES) throw new Error(`kwpset: ${file} is not a kwpset file`);
		const head = Buffer.alloc(len);
		if (readSync(fd, head, 0, len, 12) !== len) throw new Error(`kwpset: ${file} ends in its head`);
		return JSON.parse(head.toString("utf8")) as KwpsetHead;
	} finally {
		closeSync(fd);
	}
}

/** What makeKwpset wrote: the file's size, N, M, its batches, and pdiff's stats line (JSON). */
export interface KwpsetMade { size: number; pages: number; memPages: number; batches: number; pdiff: string }

/**
 * make: the kwpset file `out` of the pack in `dir`; with `from`, a switch
 * diff from the full set `from.file`, whose pack is `from.dir`.
 */
export function makeKwpset(out: string, dir: string, opts: { from?: { file: string; dir: string }; pdiff?: string } = {}): KwpsetMade {
	const p = readPack(dir);
	let from: KwpsetHead["from"] = null, old = "-";
	if (opts.from) {
		const src = readKwpsetHead(opts.from.file);
		if (src.format !== KWPSET_FORMAT || src.from !== null) throw new Error(`kwpset: ${opts.from.file} is not a full set`);
		const s = readPack(opts.from.dir);
		if (s.pagesSha256 !== src.pagesSha256 || s.head.pages !== src.pages) throw new Error(`kwpset: the pages in ${opts.from.dir} are not those of ${opts.from.file}`);
		from = { sha256: sha256File(opts.from.file), pages: src.pages };
		old = s.pagesFile;
	}
	const mapFrame = zstdCompressSync(p.map, {
		params: { [zlib.ZSTD_c_compressionLevel]: 19, [zlib.ZSTD_c_checksumFlag]: 1 },
		pledgedSrcSize: p.map.length,
	});
	const head: KwpsetHead = {
		format: KWPSET_FORMAT, snapshot: p.head.snapshot, pages: p.head.pages, memPages: p.head.memPages, from, mapBytes: mapFrame.length, pagesSha256: p.pagesSha256,
	};
	const headBytes = Buffer.from(JSON.stringify(head));
	if (headBytes.length > KWPSET_MAX_HEAD_BYTES) throw new Error(`kwpset: a head of ${headBytes.length} bytes (at most ${KWPSET_MAX_HEAD_BYTES})`);
	const pdiff = opts.pdiff ?? defaultPdiff();
	if (!existsSync(pdiff)) throw new Error(`kwpset: no ${pdiff} (zstd/build.sh native; --pdiff or KW_BUILD)`);
	const body = `${out}.pdiff.part`, part = `${out}.part`;
	try {
		const r = spawnSync(pdiff, [old, p.pagesFile, body], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
		if (r.error) throw r.error;
		if (r.status !== 0) throw new Error(`kwpset: pdiff failed (${r.status ?? r.signal})`);
		const bh = Buffer.alloc(PDIFF_HEADER_BYTES), bfd = openSync(body, "r");
		try {
			readSync(bfd, bh, 0, bh.length, 0);
		} finally {
			closeSync(bfd);
		}
		const [pageSize, batchPages, oldPages, newPages, batches, flags] = [0, 1, 2, 3, 4, 5].map((i) => bh.readUInt32LE(8 + 4 * i));
		if (bh.subarray(0, 8).toString("latin1") !== PDIFF_MAGIC || pageSize !== PAGE || batchPages !== PDIFF_BATCH_PAGES || oldPages !== (from?.pages ?? 0) ||
			newPages !== head.pages || batches !== Math.ceil(head.pages / PDIFF_BATCH_PAGES) || flags !== PDIFF_SELF_REFS)
			throw new Error(`kwpset: pdiff wrote an unexpected header (${[pageSize, batchPages, oldPages, newPages, batches, flags].join(" ")})`);
		const start = Buffer.alloc(12);
		start.write(KWPSET_MAGIC, 0, "latin1");
		start.writeUInt32LE(headBytes.length, 8);
		const fd = openSync(part, "w");
		try {
			for (const b of [start, headBytes, p.input, mapFrame]) writeAll(fd, b);
			const buf = Buffer.allocUnsafe(8 << 20), in_ = openSync(body, "r");
			try {
				for (let n; (n = readSync(in_, buf, 0, buf.length, null)) > 0;) writeAll(fd, buf.subarray(0, n));
			} finally {
				closeSync(in_);
			}
		} finally {
			closeSync(fd);
		}
		renameSync(part, out);
		return { size: statSync(out).size, pages: head.pages, memPages: head.memPages, batches: batches!, pdiff: r.stdout.trim() };
	} finally {
		rmSync(body, { force: true });
		rmSync(part, { force: true });
	}
}

/** A page sink on the file `fd` (fileSink), page j at j * 4096. */
function fdSink(fd: number): PageSink {
	return fileSink(
		(at, into) => {
			for (let n = 0, r; n < into.length; n += r) if (!(r = readSync(fd, into, n, into.length - n, at + n))) throw new Error(`kwpset: no page at ${at + n}`);
		},
		(at, b) => {
			for (let n = 0; n < b.length;) n += writeSync(fd, b, n, b.length - n, at + n);
		},
	);
}

/** `sink`, hashing the pages it is given into `h`: in page order, as decodeKwpset writes them. */
function hashed(sink: PageSink, h: ReturnType<typeof createHash>): PageSink {
	return { read: (id, count, into) => sink.read(id, count, into), write: (id, pages) => (h.update(pages), sink.write(id, pages)) };
}

const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));

/** The differences of memories `got` and `want` (the same size): how many pages differ, and the first. */
function memoryDifference(got: Uint8Array, want: Uint8Array): string | null {
	if (same(got, want)) return null;
	let pages = 0, first = -1;
	for (let at = 0; at < got.length; at += PAGE) {
		if (same(got.subarray(at, at + PAGE), want.subarray(at, at + PAGE))) continue;
		if (!pages++) first = at;
	}
	return `memory: ${pages} pages differ, the first at 0x${first.toString(16)}`;
}

/** What verifyKwpset found: the differences (none: the set is the snapshot) and the ms of each part. */
export interface KwpsetVerified { differences: string[]; ms: { source?: number; set: number; snapshot: number; compare: number } }

/** verify: decode kwpset file `file` (a diff's source `opts.from` first, into a temporary file) and compare it with snapshot `snap`. */
export async function verifyKwpset(file: string, snap: string, opts: { from?: string } = {}): Promise<KwpsetVerified> {
	const zstd = await ZstdDecoder.create(), differences: string[] = [];
	const tmp = mkdtempSync(path.join(tmpdir(), "kw-kwpset-verify-"));
	const fd = opts.from ? openSync(path.join(tmp, "source.raw"), "w+") : -1;
	try {
		let t = performance.now(), source: number | undefined;
		const lap = () => {
			const now = performance.now(), ms = Math.round(now - t);
			t = now;
			return ms;
		};
		let old: { sha256: string; pages: PageSource } | undefined;
		if (opts.from) {
			const blob = await openAsBlob(opts.from), src = await readKwpset(blob, zstd), h = createHash("sha256");
			if (src.head.from !== null) throw new Error(`kwpset: ${opts.from} is not a full set`);
			await decodeKwpset(src, blob, { zstd, sink: hashed(fdSink(fd), h) });
			const sha = h.digest("hex");
			if (sha !== src.head.pagesSha256) differences.push(`the source's pages: sha256 ${sha}, its head's pagesSha256 ${src.head.pagesSha256}`);
			old = { sha256: sha256File(opts.from), pages: fdSink(fd) };
			source = lap();
		}
		const blob = await openAsBlob(file), f = await readKwpset(blob, zstd), h = createHash("sha256");
		const memory = newSnapshotMemory(f.head.snapshot.memoryBytes as number), gpu = new Uint8Array((f.head.snapshot.gpuBytes as number | undefined) ?? 0);
		const sink = memorySink(f, memory, gpu);
		await decodeKwpset(f, blob, { zstd, sink: hashed(sink, h), old });
		const got = kwpsetSnapshot(f, memory, gpu), sha = h.digest("hex");
		const set = lap();
		const want = await readSnapshotFile(snap);
		const snapshot = lap();
		if (sha !== f.head.pagesSha256) differences.push(`the pages: sha256 ${sha}, the head's pagesSha256 ${f.head.pagesSha256}`);
		if (got.memory.length !== want.memory.length) differences.push(`memory: ${got.memory.length} bytes, the snapshot ${want.memory.length}`);
		else {
			const d = memoryDifference(got.memory, want.memory);
			if (d) differences.push(d);
		}
		if (!same(got.gpu ?? new Uint8Array(0), want.gpu ?? new Uint8Array(0))) differences.push(`the GPU state differs (${got.gpu?.length ?? 0} bytes, the snapshot ${want.gpu?.length ?? 0})`);
		if (!same(got.input, want.input)) differences.push("the input differs");
		const [a, b] = [snapshotHeader(got), snapshotHeader(want)];
		for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
			if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) differences.push(`header field ${k}: ${JSON.stringify(a[k])}, the snapshot ${JSON.stringify(b[k])}`);
		// The used chunks decodeSnapshotStream recorded: the snapshot file's chunks.
		const used = (sentSnapshot(want) as { usedChunks?: Uint8Array }).usedChunks;
		if (!used || !same(sink.used(), used)) differences.push("the used chunks differ");
		return { differences, ms: { ...(source === undefined ? {} : { source }), set, snapshot, compare: lap() } };
	} finally {
		if (fd >= 0) closeSync(fd);
		rmSync(tmp, { recursive: true, force: true });
	}
}

const USAGE = `usage: node guest/tools/kwpset.ts pack SNAP.kwsnap.gz DIR
       node guest/tools/kwpset.ts make OUT.kwpset DIR [--from SOURCE.kwpset SOURCE_DIR] [--pdiff PATH]
       node guest/tools/kwpset.ts verify FILE.kwpset SNAP.kwsnap.gz [--from SOURCE.kwpset]`;

async function main(args: string[]): Promise<number> {
	const [cmd, ...rest] = args;
	if (cmd === "pack" && rest.length === 2) {
		const head = await packFile(rest[0]!, rest[1]!);
		console.log(`${rest[1]}: N ${head.pages}, M ${head.memPages}`);
		return 0;
	}
	if (cmd === "verify") {
		const at = rest.indexOf("--from");
		const from = at >= 0 ? rest.splice(at, 2)[1] : undefined;
		if (rest.length !== 2 || (at >= 0 && from === undefined) || rest.some((a) => a.startsWith("--"))) return (console.error(USAGE), 2);
		const { differences, ms } = await verifyKwpset(rest[0]!, rest[1]!, { from });
		for (const d of differences) console.error(`kwpset: ${rest[0]}: ${d}`);
		if (differences.length) return 1;
		console.log(`ok ${Object.entries(ms).map(([k, v]) => `${k} ${v} ms`).join(", ")}`);
		return 0;
	}
	if (cmd !== "make") return (console.error(USAGE), 2);
	const pos: string[] = [];
	let from: { file: string; dir: string } | undefined, pdiff: string | undefined;
	while (rest.length) {
		const a = rest.shift()!;
		if (a === "--from" && rest.length >= 2) from = { file: rest.shift()!, dir: rest.shift()! };
		else if (a === "--pdiff" && rest.length >= 1) pdiff = rest.shift()!;
		else if (a.startsWith("--")) return (console.error(USAGE), 2);
		else pos.push(a);
	}
	if (pos.length !== 2) return (console.error(USAGE), 2);
	const m = makeKwpset(pos[0]!, pos[1]!, { from, pdiff });
	console.log(`${pos[0]}: ${m.size} bytes, N ${m.pages}, M ${m.memPages}, ${m.batches} batches`);
	console.log(m.pdiff);
	return 0;
}

if (import.meta.main) {
	main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e: unknown) => {
		console.error(e instanceof Error ? e.message : e);
		process.exitCode = 1;
	});
}
