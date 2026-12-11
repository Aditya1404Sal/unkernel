// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The decode side of KWPSET1 snapshot sets (js/core/kwpset.ts) and the
// set verifier (node guest/tools/kwpset.ts verify), on the fixtures
// test/fixtures/kwpset/*.kwpset (3 batches each, self refs, and source refs
// in the diffs) and the snapshots fixtureSnapshot makes them from.
//
//   node --test test/kwpset.test.ts
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync, zstdCompressSync, zstdDecompressSync } from "node:zlib";
import {
	KWPSET_MAGIC, KWPSET_MAX_HEAD_BYTES, KwpsetError, PDIFF_BATCH_PAGES, PDIFF_HEADER_BYTES, PDIFF_MAX_FRAME_BYTES, decodeKwpset, fileSink, kwpsetSnapshot,
	memorySink, readKwpset,
	type KwpsetHead, type PageSink, type PageSource,
} from "../js/core/kwpset.ts";
import { CHUNK, encodeSnapshot, PAGE, snapshotHeader, type KernelSnapshot } from "../js/core/snapshot.ts";
import { isZeroBytes } from "../js/core/zero-scan.ts";
import { ZstdDecoder } from "../js/core/zstd.ts";
import { fixtureSnapshot } from "./fixtures/kwpset/make.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixturePath = (name: string) => path.join(root, "test/fixtures/kwpset", name);
const fixture = (name: string) => new Uint8Array(readFileSync(fixturePath(name)));
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const view = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.byteLength);
const same = (a: Uint8Array, b: Uint8Array) => view(a).equals(view(b));
const blob = (b: Uint8Array) => new Blob([b as Uint8Array<ArrayBuffer>]);

let decoder: Promise<ZstdDecoder> | undefined;
const zstd = () => (decoder ??= ZstdDecoder.create());

const snapshots = new Map<"a" | "b", KernelSnapshot>();
const snapshot = (name: "a" | "b") => snapshots.get(name) ?? snapshots.set(name, fixtureSnapshot(name)).get(name)!;

/** One byte per 64 KiB chunk of `memory`: 1 where it is not zero. */
function usedChunksOf(memory: Uint8Array): Uint8Array {
	return Uint8Array.from({ length: memory.length / CHUNK }, (_, c) => (isZeroBytes(memory, c * CHUNK, CHUNK) ? 0 : 1));
}

/** A sink of the set's N pages, page j at j * 4096 of `raw`. */
function rawSink(pages: number): { raw: Uint8Array; sink: PageSink } {
	const raw = new Uint8Array(pages * PAGE);
	return { raw, sink: fileSink((at, into) => into.set(raw.subarray(at, at + into.length)), (at, b) => raw.set(b, at)) };
}

/** `sink`, counting its writes. */
function counting(sink: PageSink): PageSink & { writes: number } {
	const c = { writes: 0, read: sink.read.bind(sink), write: (id: number, pages: Uint8Array) => (c.writes++, sink.write(id, pages)) };
	return c;
}

const isKwpsetError = (kind: "data" | "source", re: RegExp) => (e: unknown) => {
	assert.ok(e instanceof KwpsetError, `not a KwpsetError: ${String(e)}`);
	assert.equal(e.kind, kind, e.message);
	assert.match(e.message, re);
	return true;
};

/** `bytes` decoded as a set into a fresh memory and GPU buffer. */
async function decodeSet(bytes: Uint8Array, old?: { sha256: string; pages: PageSource }) {
	const z = await zstd(), file = blob(bytes);
	const f = await readKwpset(file, z);
	const memory = new Uint8Array(f.head.snapshot.memoryBytes as number), gpu = new Uint8Array((f.head.snapshot.gpuBytes as number | undefined) ?? 0);
	const sink = memorySink(f, memory, gpu), progress: [number, number][] = [];
	await decodeKwpset(f, file, { zstd: z, sink, old, onBatch: (done, of) => progress.push([done, of]) });
	return { f, snapshot: kwpsetSnapshot(f, memory, gpu), used: sink.used(), progress };
}

function assertIsFixture(got: KernelSnapshot, used: Uint8Array, name: "a" | "b"): void {
	const want = snapshot(name);
	assert.ok(same(got.memory, want.memory), `${name}: memory`);
	assert.ok(got.gpu && same(got.gpu, want.gpu!), `${name}: GPU state`);
	assert.deepEqual(got.input, want.input);
	assert.deepEqual(snapshotHeader(got), snapshotHeader(want));
	assert.deepEqual(used, usedChunksOf(want.memory), `${name}: used chunks`);
}

test("a full set decodes to its snapshot", async () => {
	for (const name of ["a", "b"] as const) {
		const bytes = fixture(`${name}.full.kwpset`);
		const { f, snapshot: got, used, progress } = await decodeSet(bytes);
		assert.equal(f.size, bytes.length);
		assert.equal(f.head.from, null);
		assert.deepEqual(progress, [[1, 3], [2, 3], [3, 3]]);
		assertIsFixture(got, used, name);
		assert.throws(() => kwpsetSnapshot(f, new Uint8Array(CHUNK), new Uint8Array(0)), /memory/);
	}
});

test("a diff decodes to its target from its source's pages", async () => {
	const z = await zstd();
	for (const [from, to] of [["a", "b"], ["b", "a"]] as const) {
		const src = fixture(`${from}.full.kwpset`), file = blob(src);
		const f = await readKwpset(file, z);
		const { raw, sink } = rawSink(f.head.pages);
		await decodeKwpset(f, file, { zstd: z, sink });
		assert.equal(sha256(raw), f.head.pagesSha256);
		const { f: diff, snapshot: got, used } = await decodeSet(fixture(`${from}-${to}.kwpset`), { sha256: sha256(src), pages: sink });
		assert.deepEqual(diff.head.from, { sha256: sha256(src), pages: f.head.pages });
		assertIsFixture(got, used, to);
	}
});

const enc = new TextEncoder();

function varint(b: Uint8Array, at: number): [number, number] {
	let v = 0;
	for (let shift = 0; ; shift += 7) {
		const x = b[at++]!;
		v += (x & 0x7f) * 2 ** shift;
		if (x < 0x80) return [v, at];
	}
}

function putVarint(v: number): number[] {
	const out: number[] = [];
	for (; v >= 0x80; v = Math.floor(v / 0x80)) out.push((v & 0x7f) | 0x80);
	out.push(v);
	return out;
}

function u32(v: number): Uint8Array {
	const b = new Uint8Array(4);
	new DataView(b.buffer).setUint32(0, v, true);
	return b;
}

/** A kwpset file in parts, to craft damaged ones (join puts them back). */
interface Parts { head: KwpsetHead; input: Uint8Array; mapFrame: Uint8Array; bodyHeader: Uint8Array; batches: { refs: number[]; frame: Uint8Array }[] }

function split(bytes: Uint8Array): Parts {
	const len = new DataView(bytes.buffer, bytes.byteOffset).getUint32(8, true);
	const head = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + len))) as KwpsetHead;
	let at = 12 + len;
	const input = bytes.slice(at, (at += head.snapshot.inputBytes as number));
	const mapFrame = bytes.slice(at, (at += head.mapBytes));
	const bodyHeader = bytes.slice(at, (at += PDIFF_HEADER_BYTES));
	const batches: Parts["batches"] = [];
	for (let b = new DataView(bodyHeader.buffer).getUint32(24, true); b > 0; b--) {
		let nrefs: number, size: number, id = 0;
		[nrefs, at] = varint(bytes, at);
		const refs: number[] = [];
		for (let k = 0, gap; k < nrefs; k++) {
			[gap, at] = varint(bytes, at);
			refs.push((id += gap));
		}
		[size, at] = varint(bytes, at);
		batches.push({ refs, frame: bytes.slice(at, (at += size)) });
	}
	assert.equal(at, bytes.length);
	return { head, input, mapFrame, bodyHeader, batches };
}

function join(p: Parts): Uint8Array {
	const head = enc.encode(JSON.stringify(p.head));
	const parts = [enc.encode(KWPSET_MAGIC), u32(head.length), head, p.input, p.mapFrame, p.bodyHeader];
	for (const { refs, frame } of p.batches)
		parts.push(Uint8Array.from([...putVarint(refs.length), ...refs.flatMap((r, k) => putVarint(k ? r - refs[k - 1]! : r)), ...putVarint(frame.length)]), frame);
	return new Uint8Array(Buffer.concat(parts));
}

/** a.full's parts, changed by `edit`, joined. */
function crafted(edit: (p: Parts) => void, name = "a.full.kwpset"): Uint8Array {
	const p = split(fixture(name));
	edit(p);
	return join(p);
}

function setBodyWord(p: Parts, at: number, v: number): void {
	new DataView(p.bodyHeader.buffer).setUint32(at, v, true);
}

test("the test's split and join give back the file", () => {
	for (const name of ["a.full.kwpset", "a-b.kwpset"]) assert.ok(same(join(split(fixture(name))), fixture(name)), name);
});

test("a flipped byte in a frame rejects with kind data, naming the batch", async () => {
	const bytes = crafted((p) => {
		const frame = p.batches[1]!.frame;
		frame[frame.length >> 1]! ^= 0x40;
	});
	await assert.rejects(decodeSet(bytes), isKwpsetError("data", /batch 1\b/));
});

test("a diff with another source's sha256 is refused before any write", async () => {
	const z = await zstd(), bytes = fixture("a-b.kwpset"), file = blob(bytes);
	const f = await readKwpset(file, z);
	const { sink } = rawSink(f.head.pages), counted = counting(sink);
	const other = rawSink(f.head.from!.pages);
	await assert.rejects(decodeKwpset(f, file, { zstd: z, sink: counted, old: { sha256: sha256(fixture("b.full.kwpset")), pages: other.sink } }), isKwpsetError("source", /sha256/));
	assert.equal(counted.writes, 0);
});

test("a diff without its source is refused", async () => {
	const z = await zstd(), file = blob(fixture("a-b.kwpset"));
	const f = await readKwpset(file, z);
	const counted = counting(rawSink(f.head.pages).sink);
	await assert.rejects(decodeKwpset(f, file, { zstd: z, sink: counted }), isKwpsetError("source", /source/));
	assert.equal(counted.writes, 0);
});

test("a file cut short rejects", async () => {
	const z = await zstd(), bytes = fixture("a.full.kwpset");
	const { head } = split(bytes);
	const headEnd = 12 + enc.encode(JSON.stringify(head)).length;
	const bodyAt = headEnd + (head.snapshot.inputBytes as number) + head.mapBytes;
	// In the start, the head, the map and the body's header: readKwpset refuses it.
	for (const end of [5, 100, headEnd + 3, bodyAt - 1, bodyAt + 20])
		await assert.rejects(readKwpset(blob(bytes.subarray(0, end)), z), isKwpsetError("data", /cut short/), `cut at ${end}`);
	// In a batch: readKwpset reads its parts, decodeKwpset refuses it.
	for (const end of [bodyAt + PDIFF_HEADER_BYTES + 1, bytes.length - 1]) {
		const file = blob(bytes.subarray(0, end));
		const f = await readKwpset(file, z);
		await assert.rejects(decodeKwpset(f, file, { zstd: z, sink: rawSink(f.head.pages).sink }), isKwpsetError("data", /cut short/), `cut at ${end}`);
	}
	// And bytes past the last batch.
	const longer = new Uint8Array(bytes.length + 1);
	longer.set(bytes);
	await assert.rejects(decodeSet(longer), isKwpsetError("data", /past the last batch/));
});

test("a map that does not count memPages is refused", async () => {
	const z = await zstd();
	const map = (edit: (m: Uint8Array) => Uint8Array) => crafted((p) => {
		p.mapFrame = new Uint8Array(zstdCompressSync(edit(new Uint8Array(zstdDecompressSync(p.mapFrame)))));
		p.head.mapBytes = p.mapFrame.length;
	});
	const cases: [string, Uint8Array, RegExp][] = [
		["a flipped bit", map((m) => (m[m.length - 1]! ^= 0x80, m)), /map/],
		["a bit past memoryBytes", map((m) => Uint8Array.from([...m, 1])), /map/],
		["memPages and pages one more", crafted((p) => { p.head.memPages++; p.head.pages++; setBodyWord(p, 20, p.head.pages); }), /map/],
	];
	for (const [what, bytes, re] of cases) await assert.rejects(readKwpset(blob(bytes), z), isKwpsetError("data", re), what);
});

test("a head that is not a kwpset 1 head, or a body header that disagrees with it, is refused", async () => {
	const z = await zstd(), bytes = fixture("a.full.kwpset");
	const otherMagic = bytes.slice();
	otherMagic.set(enc.encode("KWPSET2\n"));
	const bigHead = new Uint8Array([...enc.encode(KWPSET_MAGIC), ...u32(KWPSET_MAX_HEAD_BYTES + 1), ...enc.encode("{}")]);
	const cases: [string, Uint8Array, RegExp][] = [
		["another magic", otherMagic, /not a kwpset file/],
		["another format", crafted((p) => { (p.head as { format: string }).format = "kwpset 2"; }), /kwpset 2/],
		["a head over 16 MiB", bigHead, /head of/],
		["a head that is not JSON", new Uint8Array([...enc.encode(KWPSET_MAGIC), ...u32(3), ...enc.encode("{x}")]), /JSON/],
		["checkHeader's refusal", crafted((p) => { p.head.snapshot.memoryBytes = 1000; }), /memoryBytes/],
		["N is not M + the GPU pages", crafted((p) => { p.head.pages++; setBodyWord(p, 20, p.head.pages); }), /pages/],
		["a bad from", crafted((p) => { p.head.from = { sha256: 5 } as never; }), /from/],
		["a bad mapBytes", crafted((p) => { p.head.mapBytes = -1; }), /mapBytes/],
		["the body's magic", crafted((p) => { p.bodyHeader[0] = 0x58; }), /body/],
		["the body's oldPages", crafted((p) => setBodyWord(p, 16, 3)), /body/],
		["the body's newPages", crafted((p) => setBodyWord(p, 20, 99)), /body/],
		["the body's batches", crafted((p) => setBodyWord(p, 24, 2)), /body/],
		["the body's flags", crafted((p) => setBodyWord(p, 28, 0)), /body/],
		["a diff's oldPages", crafted((p) => setBodyWord(p, 16, p.head.from!.pages + 1), "a-b.kwpset"), /body/],
	];
	for (const [what, b, re] of cases) await assert.rejects(readKwpset(blob(b), z), isKwpsetError("data", re), what);
});

test("a ref to a later batch is refused", async () => {
	const a = fixture("a.full.kwpset"), source = { sha256: sha256(a), pages: rawSink(split(a).head.pages).sink };
	const cases: [string, Uint8Array, typeof source?][] = [
		["a page of a later batch", crafted((p) => { p.batches[1]!.refs = [2 * 1024 + 5]; })],
		["a page of its own batch", crafted((p) => { p.batches[1]!.refs = [1024]; })],
		["past every page", crafted((p) => { p.batches[2]!.refs = [p.head.pages + 7]; })],
		["past a diff's source, in batch 0", crafted((p) => { p.batches[0]!.refs = [p.head.from!.pages]; }, "a-b.kwpset"), source],
	];
	for (const [what, b, old] of cases) await assert.rejects(decodeSet(b, old), isKwpsetError("data", /ref/), what);
	// Refs that do not ascend, and a varint longer than any number of the format.
	await assert.rejects(decodeSet(crafted((p) => { p.batches[1]!.refs = [5, 5]; })), isKwpsetError("data", /ascend/));
	const noBatches = crafted((p) => { p.batches = []; });
	await assert.rejects(decodeSet(new Uint8Array([...noBatches, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01])), isKwpsetError("data", /varint/));
});

test("more refs than a batch's pages, or a frame over zstd's bound for a batch, is refused before its buffer is made", async () => {
	// ZSTD_compressBound(4 MiB), pdiff.c's frame buffer.
	assert.equal(PDIFF_MAX_FRAME_BYTES, 4210688);
	const last = split(fixture("a.full.kwpset")).head.pages - 2 * PDIFF_BATCH_PAGES;
	assert.ok(last > 0 && last + 1 <= 2 * PDIFF_BATCH_PAGES, "the last batch has fewer pages than the ids before it");
	// Ids that would pass on their own: ascending, each a page of an earlier batch.
	const ids = (n: number) => Array.from({ length: n }, (_, i) => i);
	await assert.rejects(decodeSet(crafted((p) => { p.batches[2]!.refs = ids(last + 1); })), isKwpsetError("data", new RegExp(`batch 2: ${last + 1} refs for its ${last} pages`)));
	await assert.rejects(decodeSet(crafted((p) => { p.batches[1]!.refs = ids(PDIFF_BATCH_PAGES + 1); })), isKwpsetError("data", /batch 1: 1025 refs for its 1024 pages/));
	await assert.rejects(decodeSet(crafted((p) => { p.batches[0]!.frame = new Uint8Array(PDIFF_MAX_FRAME_BYTES + 1); })), isKwpsetError("data", /batch 0: a frame of 4210689 bytes \(at most 4210688\)/));
	// A frame of the bound itself passes the cap; zstd then refuses its bytes.
	await assert.rejects(decodeSet(crafted((p) => { p.batches[0]!.frame = new Uint8Array(PDIFF_MAX_FRAME_BYTES); })), isKwpsetError("data", /batch 0 of 3:/));
});

test("an aborted signal stops between batches", async () => {
	const z = await zstd(), file = blob(fixture("a.full.kwpset"));
	const f = await readKwpset(file, z);
	const ac = new AbortController(), counted = counting(rawSink(f.head.pages).sink);
	await assert.rejects(
		decodeKwpset(f, file, { zstd: z, sink: counted, signal: ac.signal, onBatch: (done) => done === 1 && ac.abort() }),
		(e: unknown) => e instanceof Error && e.name === "AbortError",
	);
	assert.equal(counted.writes, 1, "the first batch only");
	const before = counting(rawSink(f.head.pages).sink);
	await assert.rejects(decodeKwpset(f, file, { zstd: z, sink: before, signal: AbortSignal.abort() }), { name: "AbortError" });
	assert.equal(before.writes, 0);
});

test("verify compares a set, decoded from its source, with its snapshot", () => {
	const dir = mkdtempSync(path.join(tmpdir(), "kw-kwpset-verify-"));
	try {
		const snap = (name: "a" | "b") => {
			const file = path.join(dir, `${name}.kwsnap.gz`);
			writeFileSync(file, gzipSync(encodeSnapshot(snapshot(name))));
			return file;
		};
		const verify = (...args: string[]) => spawnSync(process.execPath, [path.join(root, "guest/tools/kwpset.ts"), "verify", ...args], { encoding: "utf8" });
		const [a, b] = [snap("a"), snap("b")];
		let r = verify(fixturePath("a-b.kwpset"), b, "--from", fixturePath("a.full.kwpset"));
		assert.equal(r.status, 0, r.stderr);
		assert.match(r.stdout, /^ok source \d+ ms, set \d+ ms, snapshot \d+ ms, compare \d+ ms$/m);
		r = verify(fixturePath("a.full.kwpset"), a);
		assert.equal(r.status, 0, r.stderr);
		r = verify(fixturePath("a.full.kwpset"), b);
		assert.equal(r.status, 1);
		assert.match(r.stderr, /memory/);
		assert.match(r.stderr, /monotonicMs/);
		r = verify(fixturePath("a-b.kwpset"), b);
		assert.equal(r.status, 1);
		assert.match(r.stderr, /source/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
