// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The pack side of KWPSET1 snapshot sets (js/core/kwpset.ts), the set
// encoder (zstd/pdiff.c, run by guest/tools/kwpset.ts make) and the
// fixtures test/fixtures/kwpset/*.kwpset (made by make.ts there).
//
// The tests that run pdiff are skipped unless $KW_BUILD/zstd/pdiff exists
// (zstd/build.sh native; KW_BUILD defaults to vendor/build):
//
//   KW_BUILD=... node --test test/kwpset-pack.test.ts
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { KWPSET_FORMAT, KWPSET_MAGIC, PDIFF_BATCH_PAGES, PDIFF_HEADER_BYTES, PDIFF_MAGIC, PDIFF_SELF_REFS, packSnapshot, type KwpsetHead } from "../js/core/kwpset.ts";
import { CHUNK, PAGE, encodeFileParts, encodeSnapshot, setUsedChunks, type KernelSnapshot } from "../js/core/snapshot.ts";
import { ZstdDecoder } from "../js/core/zstd.ts";
import { defaultPdiff, makeKwpset, writePack } from "../guest/tools/kwpset.ts";
import { FIXTURES, fixtureSnapshot, makeFixtures } from "./fixtures/kwpset/make.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const pdiff = defaultPdiff();
const noPdiff = existsSync(pdiff) ? false : `no ${pdiff} (zstd/build.sh native, or set KW_BUILD)`;

/** A 4 MiB machine whose non-zero pages are 0, 5 and 700, with 5,000 bytes of GPU state. */
function smallSnapshot(): KernelSnapshot {
	const memory = new Uint8Array(4 << 20);
	for (const [p, v] of [[0, 1], [5, 2], [700, 3]] as const) memory.fill(v, p * PAGE, (p + 1) * PAGE);
	memory[700 * PAGE + 17] = 0xee;
	// Chunk 0 (pages 0-15) is used, so its zero pages 1-4 are not skipped by chunk.
	const used = new Uint8Array(memory.length / CHUNK);
	used[0] = used[(5 * PAGE) / CHUNK] = used[(700 * PAGE) / CHUNK] = 1;
	setUsedChunks(memory, used);
	const gpu = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7 + 1) & 0xff);
	return {
		version: 1, fingerprint: "test", cpus: 2, memory64: false, memory, freeBytes: 8192, monotonicMs: 1234.5,
		consoleSize: (24 << 16) | 80, input: new TextEncoder().encode("ls\n"), disks: [{ name: "root", identity: "id", gen: 3 }],
		devices: { display: null }, gpu,
	};
}

function bitsOf(map: Uint8Array): number[] {
	const out: number[] = [];
	for (let i = 0; i < map.length * 8; i++) if (map[i >> 3]! & (1 << (i & 7))) out.push(i);
	return out;
}

test("packSnapshot lists the non-zero pages in address order, then the GPU pages", () => {
	const s = smallSnapshot();
	const { head, pages, map, input } = packSnapshot(s);
	assert.equal(head.memPages, 3);
	assert.equal(head.pages, 5);
	assert.equal(pages.length, 5 * PAGE);
	assert.equal(map.length, s.memory.length / PAGE / 8);
	assert.deepEqual(bitsOf(map), [0, 5, 700]);
	for (const [j, p] of [0, 5, 700].entries()) assert.deepEqual(pages.subarray(j * PAGE, (j + 1) * PAGE), s.memory.subarray(p * PAGE, (p + 1) * PAGE));
	assert.deepEqual(pages.subarray(3 * PAGE, 3 * PAGE + 5000), s.gpu);
	assert.ok(pages.subarray(3 * PAGE + 5000).every((b) => b === 0), "the last page is padded with zeros");
	assert.deepEqual(input, s.input);
});

test("the head carries the KWSNAP header without chunks", () => {
	const s = smallSnapshot();
	const { head } = packSnapshot(s);
	assert.equal(head.format, KWPSET_FORMAT);
	const { prefix } = encodeFileParts(s, 7);
	const len = new DataView(prefix.buffer).getUint32(8, true);
	const { chunks, ...header } = JSON.parse(new TextDecoder().decode(prefix.subarray(12, 12 + len)));
	assert.equal(chunks, 7);
	assert.ok(!("chunks" in head.snapshot));
	assert.equal(JSON.stringify(head.snapshot), JSON.stringify(header), "the same fields in the same order");
	assert.equal(head.snapshot.gpuBytes, 5000);
	assert.equal(head.snapshot.memoryBytes, 4 << 20);
	assert.throws(() => packSnapshot({ ...s, freePages: new Uint8Array(128) }), /freePages/);
});

function sha256(b: Uint8Array): string {
	return createHash("sha256").update(b).digest("hex");
}

function varint(b: Uint8Array, at: number): [number, number] {
	let v = 0;
	for (let shift = 0; ; shift += 7) {
		const x = b[at++]!;
		v += (x & 0x7f) * 2 ** shift;
		if (x < 0x80) return [v, at];
	}
}

interface Body { oldPages: number; newPages: number; batches: number; flags: number; pages: Uint8Array; oldRefs: number; selfRefs: number }

/** Decode a pdiff body (the format in .agents/js.md) against `source` (its old pages), checking each ref. */
function decodeBody(zstd: ZstdDecoder, body: Uint8Array, source: Uint8Array | null): Body {
	assert.equal(new TextDecoder().decode(body.subarray(0, 8)), PDIFF_MAGIC);
	const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
	const [pageSize, batchPages, oldPages, newPages, batches, flags] = [0, 1, 2, 3, 4, 5].map((i) => dv.getUint32(8 + 4 * i, true)) as [number, number, number, number, number, number];
	assert.equal(pageSize, PAGE);
	assert.equal(batchPages, PDIFF_BATCH_PAGES);
	assert.equal(batches, Math.ceil(newPages / batchPages));
	assert.equal(oldPages * PAGE, source?.length ?? 0);
	const pages = new Uint8Array(newPages * PAGE);
	let at = PDIFF_HEADER_BYTES, oldRefs = 0, selfRefs = 0;
	for (let b = 0; b < batches; b++) {
		let nrefs: number, id = 0, size: number;
		[nrefs, at] = varint(body, at);
		const prefix = new Uint8Array(nrefs * PAGE);
		for (let k = 0; k < nrefs; k++) {
			let gap: number;
			[gap, at] = varint(body, at);
			assert.ok(k === 0 || gap > 0, "ref ids ascend");
			id += gap;
			if (id < oldPages) {
				prefix.set(source!.subarray(id * PAGE, (id + 1) * PAGE), k * PAGE);
				oldRefs++;
			} else {
				const j = id - oldPages;
				assert.ok(Math.floor(j / batchPages) < b, `batch ${b} refers to page ${j} of a later batch`);
				prefix.set(pages.subarray(j * PAGE, (j + 1) * PAGE), k * PAGE);
				selfRefs++;
			}
		}
		[size, at] = varint(body, at);
		const first: number = b * batchPages, n = Math.min(batchPages, newPages - first);
		assert.equal(zstd.decompress(body.subarray(at, at + size), prefix, pages.subarray(first * PAGE, (first + n) * PAGE)), n * PAGE);
		at += size;
	}
	assert.equal(at, body.length, "nothing after the last batch");
	return { oldPages, newPages, batches, flags, pages, oldRefs, selfRefs };
}

/** A KWPSET1 file's parts: its head, input, map frame and pdiff body. */
function splitKwpset(file: Uint8Array): { head: KwpsetHead; input: Uint8Array; mapFrame: Uint8Array; body: Uint8Array } {
	assert.equal(new TextDecoder().decode(file.subarray(0, 8)), KWPSET_MAGIC);
	const len = new DataView(file.buffer, file.byteOffset).getUint32(8, true);
	const head = JSON.parse(new TextDecoder().decode(file.subarray(12, 12 + len))) as KwpsetHead;
	let at = 12 + len;
	const input = file.subarray(at, (at += head.snapshot.inputBytes as number));
	const mapFrame = file.subarray(at, (at += head.mapBytes));
	return { head, input, mapFrame, body: file.subarray(at) };
}

test("make writes a file whose head, input and map read back", { skip: noPdiff }, async () => {
	const dir = mkdtempSync(path.join(tmpdir(), "kw-kwpset-"));
	try {
		const zstd = await ZstdDecoder.create();
		const packs = { a: packSnapshot(fixtureSnapshot("a")), b: packSnapshot(fixtureSnapshot("b")) };
		const a = path.join(dir, "a.kwpset"), ab = path.join(dir, "a-b.kwpset");
		// a through the CLI, from a saved snapshot file; b's diff through makeKwpset.
		const cli = (...args: string[]) => {
			const r = spawnSync(process.execPath, [path.join(root, "guest/tools/kwpset.ts"), ...args], { encoding: "utf8" });
			assert.equal(r.status, 0, r.stderr);
			return r.stdout;
		};
		writeFileSync(path.join(dir, "a.kwsnap.gz"), gzipSync(encodeSnapshot(fixtureSnapshot("a"))));
		cli("pack", path.join(dir, "a.kwsnap.gz"), path.join(dir, "a"));
		const printed = cli("make", a, path.join(dir, "a"), "--pdiff", pdiff);
		writePack(path.join(dir, "b"), packs.b);
		const madeDiff = makeKwpset(ab, path.join(dir, "b"), { from: { file: a, dir: path.join(dir, "a") }, pdiff });
		for (const [file, p, source] of [[a, packs.a, null], [ab, packs.b, packs.a]] as const) {
			const bytes = new Uint8Array(readFileSync(file));
			const { head, input, mapFrame, body } = splitKwpset(bytes);
			assert.deepEqual(Object.keys(head), ["format", "snapshot", "pages", "memPages", "from", "mapBytes", "pagesSha256"]);
			assert.equal(head.format, KWPSET_FORMAT);
			assert.deepEqual(head.snapshot, p.head.snapshot);
			assert.equal(head.pages, p.head.pages);
			assert.equal(head.memPages, p.head.memPages);
			assert.deepEqual(head.from, source && { sha256: sha256(new Uint8Array(readFileSync(a))), pages: packs.a.head.pages });
			assert.equal(head.pagesSha256, sha256(p.pages));
			assert.deepEqual(input, p.input);
			const map = new Uint8Array(p.map.length);
			assert.equal(zstd.decompress(mapFrame, null, map), map.length);
			assert.deepEqual(map, p.map);
			const d = decodeBody(zstd, body, source?.pages ?? null);
			assert.equal(d.newPages, p.head.pages);
			assert.equal(d.flags, PDIFF_SELF_REFS);
			assert.equal(d.batches, 3, "the fixture spans 3 batches");
			assert.deepEqual(d.pages, p.pages);
			assert.ok(d.selfRefs > 0, "later batches refer to earlier ones");
			if (source) assert.ok(d.oldRefs > 0, "a diff refers to its source's pages");
			const summary = `${bytes.length} bytes, N ${p.head.pages}, M ${p.head.memPages}, 3 batches`;
			if (source) assert.deepEqual([madeDiff.size, madeDiff.pages, madeDiff.memPages, madeDiff.batches], [bytes.length, p.head.pages, p.head.memPages, 3]);
			else assert.ok(printed.includes(summary), printed);
		}
		// A source directory that is not the source file's pages is refused.
		assert.throws(() => makeKwpset(path.join(dir, "x.kwpset"), path.join(dir, "a"), { from: { file: a, dir: path.join(dir, "b") }, pdiff }), /pages/);
		assert.ok(!existsSync(path.join(dir, "x.kwpset")));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("the fixtures are what make.ts makes", { skip: noPdiff }, () => {
	const dir = mkdtempSync(path.join(tmpdir(), "kw-kwpset-"));
	try {
		makeFixtures(dir, pdiff);
		for (const name of FIXTURES) {
			const made = readFileSync(path.join(dir, name));
			const kept = readFileSync(path.join(root, "test/fixtures/kwpset", name));
			assert.ok(kept.length < 200_000, `${name}: ${kept.length} bytes`);
			assert.ok(made.equals(kept), `${name} differs from make.ts's (node test/fixtures/kwpset/make.ts)`);
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("pdiff -T 1 and -T 6 write the same bytes", { skip: noPdiff }, () => {
	const dir = mkdtempSync(path.join(tmpdir(), "kw-kwpset-"));
	try {
		const raw = { a: path.join(dir, "a.raw"), b: path.join(dir, "b.raw") };
		writeFileSync(raw.a, packSnapshot(fixtureSnapshot("a")).pages);
		writeFileSync(raw.b, packSnapshot(fixtureSnapshot("b")).pages);
		for (const [old, name] of [["-", "full"], [raw.a, "diff"]] as const) {
			const outs = [1, 6].map((t) => {
				const out = path.join(dir, `${name}-${t}.pdiff`);
				const r = spawnSync(pdiff, [old, raw.b, out, "-T", String(t)], { encoding: "utf8" });
				assert.equal(r.status, 0, r.stderr);
				return readFileSync(out);
			});
			assert.equal(outs[0]!.readUInt32LE(24), 3, `${name}: 3 batches`);
			assert.ok(outs[0]!.equals(outs[1]!), `${name}: -T 1 and -T 6 differ`);
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
