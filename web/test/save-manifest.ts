// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A valid saved-phone manifest (format 2) for the tests: 64 MiB of memory in two pieces; a save of it whose files hold
// bytes (fakeSave); and the browser's saved phone, read back as one this page reads (savedIn).

import { createHash } from "node:crypto";
import type { SaveManifest } from "../src/android-manifest.ts";
import type { AndroidVersion } from "../src/android-versions.ts";
import { isSaved, savedPhone, type Saved } from "../src/saved-phone.ts";

const sha = (c: string) => c.repeat(64);
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** `n` bytes of a pattern that `seed` shifts. */
function bytesOf(n: number, seed: number): Uint8Array<ArrayBuffer> {
	const b = new Uint8Array(n);
	for (let i = 0; i < n; i++) b[i] = (i * 31 + seed) & 255;
	return b;
}

/**
 * A small save: saveManifest's files (10, 20, 30 and 40 bytes, or the sizes `over` gives) filled with bytes, their
 * SHA-256s the bytes', `bytes` their sum unless `over` gives it.
 */
export function fakeSave(over: Partial<SaveManifest> = {}) {
	const base = saveManifest(over);
	const parts = new Map<string, Uint8Array<ArrayBuffer>>();
	const fill = <F extends { file: string; size: number; sha256: string }>(f: F, seed: number): F => {
		const b = bytesOf(f.size, seed);
		parts.set(f.file, b);
		return { ...f, sha256: sha256(b) };
	};
	const m: SaveManifest = { ...base, head: fill(base.head, 1), pieces: base.pieces.map((p, i) => fill(p, 2 + i)), data: fill(base.data, 9) };
	if (over.bytes === undefined) m.bytes = [m.head, ...m.pieces, m.data].reduce((n, f) => n + f.size, 0);
	return { m, parts, part: async (name: string) => new Blob([parts.get(name)!]) };
}

export function saveManifest(over: Partial<SaveManifest> = {}): SaveManifest {
	return {
		format: "unkernel-android-snapshot 2",
		release: "7.0.0",
		build: { kernel: "6d76af28e3c0", image: sha("a"), virgl: sha("1"), glue: sha("2") },
		phoneId: "phone-1",
		made: "2026-12-09T10:00:00Z",
		cpus: 4,
		memoryMiB: 64,
		display: { width: 1080, height: 2400, dpi: 420 },
		gpuSaved: { build: "abc", profile: 1, capset1: "00ff", capset2: "ff00" },
		head: { file: "head.bin", size: 10, sha256: sha("b"), rawSize: 100 },
		pieces: [
			{ file: "p0.bin", size: 20, sha256: sha("c"), first: 0, end: 512, rawSize: 512 * 65536 },
			{ file: "p1.bin", size: 30, sha256: sha("d"), first: 512, end: 1024, rawSize: 1000 },
		],
		data: { file: "data.bin", size: 40, sha256: sha("e"), name: "android", version: "gpu1", uid: "00c0ffee", gen: 1, diskSize: 4096, blocks: 1 },
		kernel: { file: "unkernel.wasm", size: 5, sha256: sha("f") },
		distro: { file: "android.erofs", size: 6, sha256: sha("a") },
		gpu: {
			profile: 1, renderer: "r", guestGles: "g", virgl: { file: "virgl.wasm", size: 7, sha256: sha("1") },
			glue: { file: "virgl.mjs", sha256: sha("2") }, timings: { homeMs: 1, saveMs: 2 }, display: "scanout",
		},
		bytes: 100,
		...over,
	};
}

/** Version `v`'s saved phone in `root` (17's by default), which must be one this page reads. */
export async function savedIn(root: FileSystemDirectoryHandle, v: AndroidVersion = "17"): Promise<Saved> {
	const s = await savedPhone(v).read(root);
	if (!isSaved(s)) throw new Error(`no saved phone this page reads: ${JSON.stringify(s)}`);
	return s;
}
