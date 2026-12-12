// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the streaming SHA-256 (src/sha256-stream.ts) against node:crypto: fed whole and in pieces, at the
// padding's edges, and past 512 MiB, where the padding's bit length needs its high word.
//
//   node --test web/test/sha256-stream.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Sha256 } from "../src/sha256-stream.ts";

const nodeHex = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** A fixed-seed generator of numbers in [0, 1) (xorshift32). */
function random(seed: number) {
	let s = seed >>> 0;
	return () => {
		s ^= s << 13;
		s ^= s >>> 17;
		s ^= s << 5;
		return (s >>> 0) / 2 ** 32;
	};
}

test("Sha256 equals node:crypto's for 0, 1, 55, 56, 63, 64, 65 and 1048579 bytes, fed whole and in pieces of 1 to 4096 bytes (a fixed-seed split)", () => {
	const rand = random(0x2545f491);
	for (const n of [0, 1, 55, 56, 63, 64, 65, 1048579]) {
		const b = new Uint8Array(n);
		for (let i = 0; i < n; i++) b[i] = Math.floor(rand() * 256);
		const want = nodeHex(b);
		const whole = new Sha256();
		whole.update(b);
		assert.equal(whole.hex(), want, `${n} bytes, whole`);
		const split = new Sha256();
		for (let at = 0; at < n; ) {
			const k = Math.min(n - at, 1 + Math.floor(rand() * 4096));
			split.update(b.subarray(at, at + k));
			at += k;
		}
		assert.equal(split.hex(), want, `${n} bytes, in pieces`);
		if (n <= 65) {
			const bytes = new Sha256();
			for (let i = 0; i < n; i++) bytes.update(b.subarray(i, i + 1));
			assert.equal(bytes.hex(), want, `${n} bytes, one at a time`);
		}
	}
	// hex() leaves the hash going on, and an empty piece changes nothing.
	const s = new Sha256();
	s.update(new TextEncoder().encode("ab"));
	assert.equal(s.hex(), nodeHex(new TextEncoder().encode("ab")));
	s.update(new Uint8Array(0));
	s.update(new TextEncoder().encode("c"));
	assert.equal(s.hex(), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
	assert.equal(s.hex(), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("past 512 MiB: 2 ** 29 + 3 bytes of a repeated pattern, generated and fed in 1 MiB pieces, equal node:crypto's `createHash` fed the same pieces", () => {
	// 2 ** 32 + 24 bits: a length field that keeps only its low 32 bits gives another hash.
	const MiB = 1 << 20, total = 2 ** 29 + 3, period = 251;
	const pattern = new Uint8Array(MiB + period);
	for (let i = 0; i < pattern.length; i++) pattern[i] = ((i % period) * 89 + 17) & 255;
	const ours = new Sha256(), theirs = createHash("sha256");
	let fed = 0;
	for (let at = 0; at < total; at += MiB) {
		const off = at % period, piece = pattern.subarray(off, off + Math.min(MiB, total - at));
		ours.update(piece);
		theirs.update(piece);
		fed += piece.length;
	}
	assert.equal(fed, total);
	assert.equal(ours.hex(), theirs.digest("hex"));
});
