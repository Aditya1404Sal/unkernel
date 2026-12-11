// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The kwpset fixtures: two seeded machines, a and b, each with 16 MiB of
// memory, about 2,600 non-zero pages and 70,001 bytes of GPU state, so that
// a set spans 3 batches (self refs, refs between batches). The pages are a
// few random pages and their copies, shifted copies of them, sparse pages
// and windows of a text; b keeps five of a's eight random pages, edits the
// text, and puts everything at other addresses (so its windows are shifted
// copies of a's).
//
//   KW_BUILD=... node test/fixtures/kwpset/make.ts
//
// writes a.full.kwpset, b.full.kwpset, a-b.kwpset (the switch diff from a
// to b) and b-a.kwpset here, with $KW_BUILD/zstd/pdiff
// (zstd/build.sh native); test/kwpset-pack.test.ts checks that they are
// what this makes.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { packSnapshot } from "../../../js/core/kwpset.ts";
import { PAGE, type KernelSnapshot } from "../../../js/core/snapshot.ts";
import { defaultPdiff, makeKwpset, writePack } from "../../../guest/tools/kwpset.ts";

/** The fixture files, in the order makeFixtures writes them. */
export const FIXTURES = ["a.full.kwpset", "b.full.kwpset", "a-b.kwpset", "b-a.kwpset"] as const;

const MEMORY_BYTES = 16 << 20;
const GPU_BYTES = 70_001;
const WORDS = ["kernel", "binder", "surface", "zygote", "vold", "netd", "app", "frame", "buffer", "input", "audio", "media", "wifi", "power", "dex", "art"];

/** A seeded generator of u32s (splitmix32). */
function rng(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x9e3779b9) >>> 0;
		let t = s ^ (s >>> 16);
		t = Math.imul(t, 0x21f0aaad);
		t ^= t >>> 15;
		t = Math.imul(t, 0x735a2d97);
		return (t ^ (t >>> 15)) >>> 0;
	};
}

function randomPage(r: () => number): Uint8Array {
	const p = new Uint8Array(PAGE);
	const w = new Uint32Array(p.buffer);
	for (let i = 0; i < w.length; i++) w[i] = r();
	return p;
}

/** Lines of words with a counter; every 40th line edited in b. */
function text(name: "a" | "b"): Uint8Array {
	const r = rng(7), lines: string[] = [];
	for (let i = 0; i < 9000; i++) {
		const w = r();
		const line = `${i.toString(16).padStart(5, "0")} ${WORDS[w & 15]} ${WORDS[(w >>> 4) & 15]} ${WORDS[(w >>> 8) & 15]}`;
		lines.push(name === "b" && i % 40 === 7 ? `${line} edited` : line);
	}
	return new TextEncoder().encode(lines.join("\n") + "\n");
}

/** GPU state: records with a counter, 2 KiB of random bytes inside; b changes 20 records and 64 bytes. */
function gpuState(name: "a" | "b"): Uint8Array {
	const g = new Uint8Array(GPU_BYTES), dv = new DataView(g.buffer);
	g.set(new TextEncoder().encode("KWGPU1\n"));
	for (let i = 0, at = 16; at + 32 <= g.length; i++, at += 32) {
		dv.setUint32(at, i, true);
		dv.setUint32(at + 4, (i % 7) + (name === "b" && i >= 100 && i < 120 ? 1 : 0), true);
		dv.setUint32(at + 8, 64 << (i % 5), true);
		dv.setUint32(at + 12, 32 << (i % 3), true);
	}
	const r = rng(9);
	for (let i = 30_000; i < 32_048; i++) g[i] = r() & 0xff;
	if (name === "b") for (let i = 50_000; i < 50_064; i++) g[i]! ^= 0x5a;
	g[GPU_BYTES - 1] = 0x7f;
	return g;
}

/** Machine `name`'s snapshot (the same for every call). */
export function fixtureSnapshot(name: "a" | "b"): KernelSnapshot {
	const base = rng(1);
	const shared = Array.from({ length: 8 }, () => randomPage(base));
	const own = rng(name === "a" ? 2 : 3);
	// b keeps a's random pages 0-4 and has three of its own.
	const randoms = name === "a" ? shared : [...shared.slice(0, 5), randomPage(own), randomPage(own), randomPage(own)];
	const t = text(name);
	const r = rng(name === "a" ? 11 : 12);
	const memory = new Uint8Array(MEMORY_BYTES);
	const pages = MEMORY_BYTES / PAGE;
	for (let p = 0; p < pages;) {
		const used = Math.min(pages - p, 1 + (r() % 40));
		for (const end = p + used; p < end; p++) {
			const at = p * PAGE, kind = r() % 100;
			if (kind < 8) memory.set(randoms[r() % randoms.length]!, at);
			else if (kind < 14) {
				// A shifted copy: random page i from byte `off` on, then page i + 1.
				const i = r() % randoms.length, off = 1 + (r() % (PAGE - 1));
				memory.set(randoms[i]!.subarray(off), at);
				memory.set(randoms[(i + 1) % randoms.length]!.subarray(0, off), at + PAGE - off);
			} else if (kind < 40) {
				for (let k = 0; k < 3; k++) memory[at + 8 * (r() % (PAGE / 8))] = 1 + (r() % 255);
			} else {
				const off = r() % (t.length - PAGE);
				memory.set(t.subarray(off, off + PAGE), at);
			}
		}
		p += r() % 24;
	}
	return {
		version: 1, fingerprint: "kwpset-fixture", cpus: name === "a" ? 4 : 8, memory64: false, memory, freeBytes: 0,
		monotonicMs: name === "a" ? 61_234.5 : 72_345.25, consoleSize: (40 << 16) | 120,
		input: new TextEncoder().encode(name === "a" ? "echo a\n" : ""),
		disks: [{ name: "android.erofs", identity: "kwpset-fixture-image", gen: 0 }], devices: { display: null },
		gpu: gpuState(name),
	};
}

/** Write the fixtures (FIXTURES) into `dir` with pdiff `pdiff`. */
export function makeFixtures(dir: string, pdiff = defaultPdiff()): void {
	const work = mkdtempSync(path.join(tmpdir(), "kw-kwpset-fixtures-"));
	try {
		const packs = { a: path.join(work, "a"), b: path.join(work, "b") };
		writePack(packs.a, packSnapshot(fixtureSnapshot("a")));
		writePack(packs.b, packSnapshot(fixtureSnapshot("b")));
		const out = (name: (typeof FIXTURES)[number]) => path.join(dir, name);
		makeKwpset(out("a.full.kwpset"), packs.a, { pdiff });
		makeKwpset(out("b.full.kwpset"), packs.b, { pdiff });
		makeKwpset(out("a-b.kwpset"), packs.b, { from: { file: out("a.full.kwpset"), dir: packs.a }, pdiff });
		makeKwpset(out("b-a.kwpset"), packs.a, { from: { file: out("b.full.kwpset"), dir: packs.b }, pdiff });
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
}

if (import.meta.main) makeFixtures(path.dirname(fileURLToPath(import.meta.url)));
