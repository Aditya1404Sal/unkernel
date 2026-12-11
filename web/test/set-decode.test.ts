// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The set worker's work (src/set-decode.ts) on files in memory: a held set rebuilt into a file of its pages, a set or a
// switch diff decoded into a new phone's memory, and the kind of each failure (storage, data, aborted). The sets are
// test/fixtures/kwpset's; what a set should decode to is its full file decoded by js/core/kwpset.ts.
//
//   node --test web/test/set-decode.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeKwpset, memorySink, readKwpset } from "../../js/core/kwpset.ts";
import { PAGE } from "../../js/core/snapshot.ts";
import { ZstdDecoder } from "../../js/core/zstd.ts";
import { SetDecodeError, rebuildTo, restoreInto, type SyncFile } from "../src/set-decode.ts";

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../../test/fixtures/kwpset/${name}`, import.meta.url)));
const blob = (b: Uint8Array) => new Blob([b as Uint8Array<ArrayBuffer>]);
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
const isZero = (b: Uint8Array) => b.every((x) => x === 0);

let decoder: Promise<ZstdDecoder> | undefined;
const zstd = () => (decoder ??= ZstdDecoder.create());

/** A SyncFile in memory; `limit`: a write past it stores what fits, then throws QuotaExceededError. */
class MemoryFile implements SyncFile {
	bytes = new Uint8Array(0);
	size = 0;
	writes = 0;
	closed = false;
	readonly calls: string[] = [];
	limit = Infinity;
	onWrite?: () => void;

	read(into: Uint8Array, at: number): number {
		assert.ok(!this.closed, "read after close");
		const n = Math.max(0, Math.min(into.length, this.size - at));
		into.set(this.bytes.subarray(at, at + n));
		return n;
	}

	write(from: Uint8Array, at: number): number {
		assert.ok(!this.closed, "write after close");
		this.calls.push("write");
		const fits = Math.max(0, Math.min(from.length, this.limit - at));
		this.#put(from.subarray(0, fits), at);
		if (fits < from.length) throw new DOMException("the origin's quota is used up", "QuotaExceededError");
		this.writes++;
		this.onWrite?.();
		return from.length;
	}

	truncate(n: number): void {
		assert.ok(!this.closed, "truncate after close");
		this.calls.push(`truncate ${n}`);
		if (n < this.size) this.bytes.fill(0, n, this.size);
		this.size = n;
	}

	flush(): void {
		this.calls.push("flush");
	}

	close(): void {
		this.calls.push("close");
		this.closed = true;
	}

	#put(b: Uint8Array, at: number): void {
		const end = at + b.length;
		if (end > this.bytes.length) {
			const grown = new Uint8Array(Math.max(end, this.bytes.length * 2));
			grown.set(this.bytes.subarray(0, this.size));
			this.bytes = grown;
		}
		this.bytes.set(b, at);
		this.size = Math.max(this.size, end);
	}
}

/** What set `name` decodes to: its full file, decoded into fresh buffers by js/core/kwpset.ts. */
async function decoded(name: "a" | "b"): Promise<{ memory: Uint8Array; gpu: Uint8Array; used: Uint8Array; pages: number }> {
	const z = await zstd(), file = blob(fixture(`${name}.full.kwpset`));
	const f = await readKwpset(file, z);
	const memory = new Uint8Array(f.head.snapshot.memoryBytes as number), gpu = new Uint8Array((f.head.snapshot.gpuBytes as number | undefined) ?? 0);
	const sink = memorySink(f, memory, gpu);
	await decodeKwpset(f, file, { zstd: z, sink });
	return { memory, gpu, used: sink.used(), pages: f.head.pages };
}

const isSetDecodeError = (kind: SetDecodeError["kind"], re?: RegExp) => (e: unknown) => {
	assert.ok(e instanceof SetDecodeError, `not a SetDecodeError: ${String(e)}`);
	assert.equal(e.kind, kind, e.message);
	if (re) assert.match(e.message, re);
	return true;
};

/** a.full rebuilt into a MemoryFile. */
async function rebuiltA(): Promise<MemoryFile> {
	const out = new MemoryFile();
	await rebuildTo(blob(fixture("a.full.kwpset")), out, await zstd());
	return out;
}

/** A copy of `bytes` with one byte flipped in its first batch's frame (past the body header and the batch's varints). */
async function flipped(bytes: Uint8Array): Promise<Uint8Array> {
	const f = await readKwpset(blob(bytes), await zstd());
	const out = bytes.slice();
	out[f.bodyAt + 32 + 64]! ^= 0x40;
	return out;
}

test("rebuild a.full, then restore a-b equals b", async () => {
	const a = fixture("a.full.kwpset"), want = await decoded("b"), aPages = (await decoded("a")).pages;
	const out = new MemoryFile();
	const r = await rebuildTo(blob(a), out, await zstd());
	assert.equal(r.pages, aPages);
	assert.ok(r.ms >= 0);
	assert.equal(out.size, aPages * PAGE, "the file holds a's pages");
	assert.deepEqual(out.calls.slice(0, 1), ["truncate 0"], "a stale file is emptied first");
	assert.equal(out.calls.at(-1), "flush");
	assert.ok(!out.closed, "a rebuilt file stays open for its caller");

	const memory = new Uint8Array(want.memory.length);
	const got = await restoreInto(blob(fixture("a-b.kwpset")), { sha256: sha256(a), file: out }, memory, await zstd());
	assert.ok(same(memory, want.memory), "memory");
	assert.ok(same(got.gpu, want.gpu), "GPU state");
	assert.deepEqual(got.used, want.used, "used chunks");
	assert.deepEqual(got.file.head.from, { sha256: sha256(a), pages: aPages });
	assert.ok(got.ms >= 0);
});

test("restore a.full without a source equals a", async () => {
	const want = await decoded("a");
	const memory = new Uint8Array(want.memory.length);
	const got = await restoreInto(blob(fixture("a.full.kwpset")), null, memory, await zstd());
	assert.ok(same(memory, want.memory), "memory");
	assert.ok(same(got.gpu, want.gpu), "GPU state");
	assert.deepEqual(got.used, want.used, "used chunks");
	assert.equal(got.file.head.from, null);
});

test("a write that throws QuotaExceededError after 1 MiB rejects storage, and the file is truncated to 0 and closed", async () => {
	const out = new MemoryFile();
	out.limit = 1 << 20;
	await assert.rejects(rebuildTo(blob(fixture("a.full.kwpset")), out, await zstd()), isSetDecodeError("storage", /QuotaExceededError/));
	assert.equal(out.size, 0, "truncated to 0");
	assert.ok(out.closed, "closed");
	assert.deepEqual(out.calls.slice(-3), ["write", "truncate 0", "close"]);
});

test("a flipped byte rejects data", async () => {
	const bad = await flipped(fixture("a.full.kwpset"));
	const out = new MemoryFile();
	await assert.rejects(rebuildTo(blob(bad), out, await zstd()), isSetDecodeError("data", /batch 0/));
	assert.equal(out.size, 0);
	assert.ok(out.closed);

	const memory = new Uint8Array((await decoded("a")).memory.length);
	await assert.rejects(restoreInto(blob(bad), null, memory, await zstd()), isSetDecodeError("data", /batch 0/));

	const old = await rebuiltA(), diff = await flipped(fixture("a-b.kwpset"));
	await assert.rejects(restoreInto(blob(diff), { sha256: sha256(fixture("a.full.kwpset")), file: old }, memory, await zstd()), isSetDecodeError("data"));

	// A diff is not a set to rebuild, nor is a file of another kind.
	await assert.rejects(rebuildTo(blob(fixture("a-b.kwpset")), new MemoryFile(), await zstd()), isSetDecodeError("data", /switch diff/));
	await assert.rejects(rebuildTo(blob(new TextEncoder().encode("not a set")), new MemoryFile(), await zstd()), isSetDecodeError("data"));
});

test("abort rejects aborted with no write after it", async () => {
	const stop = new AbortController(), out = new MemoryFile();
	out.onWrite = () => stop.abort();
	await assert.rejects(rebuildTo(blob(fixture("a.full.kwpset")), out, await zstd(), stop.signal), isSetDecodeError("aborted"));
	assert.equal(out.writes, 1, "no write after the abort");
	assert.equal(out.size, 0);
	assert.ok(out.closed);

	const before = new MemoryFile();
	await assert.rejects(rebuildTo(blob(fixture("a.full.kwpset")), before, await zstd(), AbortSignal.abort()), isSetDecodeError("aborted"));
	assert.equal(before.writes, 0);
	assert.ok(before.closed);

	const memory = new Uint8Array((await decoded("a")).memory.length);
	await assert.rejects(restoreInto(blob(fixture("a.full.kwpset")), null, memory, await zstd(), AbortSignal.abort()), isSetDecodeError("aborted"));
	assert.ok(isZero(memory), "no memory write");
});

test("a diff whose fromSha256 differs rejects data before any memory write", async () => {
	const old = await rebuiltA(), memory = new Uint8Array((await decoded("b")).memory.length);
	await assert.rejects(restoreInto(blob(fixture("a-b.kwpset")), { sha256: "0".repeat(64), file: old }, memory, await zstd()), isSetDecodeError("data", /source/));
	assert.ok(isZero(memory), "no memory write");
	await assert.rejects(restoreInto(blob(fixture("a-b.kwpset")), null, memory, await zstd()), isSetDecodeError("data", /without its source/));
	assert.ok(isZero(memory), "no memory write");
	// A memory of another size than the set's is refused before any write too.
	const small = new Uint8Array(1 << 20);
	await assert.rejects(restoreInto(blob(fixture("a.full.kwpset")), null, small, await zstd()), isSetDecodeError("data", /memory/));
	assert.ok(isZero(small));
});
