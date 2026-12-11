// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The wasm zstd decoder (js/core/zstd.ts): one-shot frames with and without
// a raw-content prefix, its refusals, and that the embedded module is the
// build of zstd/build.sh wasm.
//
// The fixtures (test/fixtures/zstd/) were made with the zstd 1.5.7 CLI:
// prefix.bin is seeded text with 1 KiB of seeded bytes inside, target.bin
// is prefix.bin with a line inserted, 100 bytes dropped and two bytes
// changed, and
//   zstd -19 --patch-from=prefix.bin target.bin -o target.patch.zst
//   zstd -19 target.bin -o target.zst
//
//   node --test test/zstd.test.ts
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ZstdDecoder, ZstdError, zstdWasm } from "../js/core/zstd.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixture = (name: string) => new Uint8Array(readFileSync(path.join(root, "test/fixtures/zstd", name)));
const prefix = fixture("prefix.bin");
const target = fixture("target.bin");
const patch = fixture("target.patch.zst");
const plain = fixture("target.zst");

const isZstdError = (re: RegExp) => (e: unknown) => {
	assert.ok(e instanceof ZstdError, `not a ZstdError: ${String(e)}`);
	assert.match(e.message, re);
	assert.match(e.zstd, re);
	return true;
};

test("the module imports nothing and is at most 100,000 bytes", () => {
	const bytes = zstdWasm();
	assert.ok(bytes.length <= 100_000, `${bytes.length} bytes`);
	const m = new WebAssembly.Module(bytes);
	assert.equal(WebAssembly.Module.imports(m).length, 0);
});

test("a frame with its prefix decodes to the target", async () => {
	const zstd = await ZstdDecoder.create();
	assert.ok(patch.length < plain.length / 10, "the patch frame uses the prefix");
	let bytes = 0;
	for (let i = 0; i < 100; i++) {
		const out = new Uint8Array(target.length + 64);
		const n = zstd.decompress(patch, prefix, out);
		assert.equal(n, target.length);
		assert.deepEqual(out.subarray(0, n), target);
		if (i === 0) bytes = zstd.wasmBytes;
	}
	assert.ok(bytes > 0);
	assert.equal(zstd.wasmBytes, bytes, "repeated decodes keep the memory");
});

test("a frame without a prefix decodes", async () => {
	const zstd = await ZstdDecoder.create();
	const out = new Uint8Array(target.length);
	assert.equal(zstd.decompress(plain, null, out), target.length);
	assert.deepEqual(out, target);
	out.fill(0);
	assert.equal(zstd.decompress(plain, new Uint8Array(0), out), target.length, "an empty prefix is none");
	assert.deepEqual(out, target);
});

test("a flipped byte throws ZstdError", async () => {
	const zstd = await ZstdDecoder.create();
	for (const [frame, p] of [[patch, prefix], [plain, null]] as const) {
		const bad = frame.slice();
		bad[bad.length >> 1]! ^= 0x10;
		assert.throws(() => zstd.decompress(bad, p, new Uint8Array(target.length)), isZstdError(/checksum|corrupt/i));
	}
	const out = new Uint8Array(target.length);
	assert.equal(zstd.decompress(patch, prefix, out), target.length, "the decoder still works after a refusal");
	assert.deepEqual(out, target);
});

test("a wrong prefix throws", async () => {
	const zstd = await ZstdDecoder.create();
	const other = prefix.slice();
	other[1000]! ^= 1;
	assert.throws(() => zstd.decompress(patch, other, new Uint8Array(target.length)), isZstdError(/checksum/i));
	assert.throws(() => zstd.decompress(patch, null, new Uint8Array(target.length)), ZstdError, "no prefix");
});

test("an out buffer too small throws", async () => {
	const zstd = await ZstdDecoder.create();
	assert.throws(() => zstd.decompress(patch, prefix, new Uint8Array(target.length - 1)), isZstdError(/too small/i));
	assert.throws(() => zstd.decompress(plain, null, new Uint8Array(0)), isZstdError(/too small/i));
});

const zig = process.env.ZIG ?? "zig";
const zigVersion = spawnSync(zig, ["version"], { encoding: "utf8" });
const noBuild = zigVersion.status !== 0 ? `no ${zig} on PATH` :
	!zigVersion.stdout.startsWith("0.16.") ? `zig ${zigVersion.stdout.trim()}, not 0.16` :
	!process.env.ZSTD_TARBALL ? "ZSTD_TARBALL is not set" : false;

test("the build makes the embedded bytes", { skip: noBuild }, () => {
	const dir = mkdtempSync(path.join(tmpdir(), "kw-zstd-"));
	try {
		const r = spawnSync("bash", [path.join(root, "zstd/build.sh"), "wasm"], {
			cwd: root,
			encoding: "utf8",
			env: { ...process.env, KW_BUILD: dir, ZIG: zig },
		});
		assert.equal(r.status, 0, r.stderr);
		assert.deepEqual(new Uint8Array(readFileSync(path.join(dir, "zstd/zsd.wasm"))), zstdWasm());
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
