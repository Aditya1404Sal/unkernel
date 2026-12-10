// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// SHA-256 (FIPS 180-4) fed piece by piece: a share's part is hashed as its chunks arrive, never held whole in the
// page's memory (WebCrypto's digest takes only a whole buffer, and a data disk part may be near 1 GiB).

const K = Int32Array.of(
	0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
	0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
	0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
	0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
	0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
	0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
	0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
	0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
);
const H0 = Int32Array.of(0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19);

/** Runs the 64-byte blocks of `b` from `at` to `end` through the state `h` (`w`: the message schedule's room). */
function blocks(h: Int32Array, w: Int32Array, b: Uint8Array, at: number, end: number): void {
	let h0 = h[0]!, h1 = h[1]!, h2 = h[2]!, h3 = h[3]!, h4 = h[4]!, h5 = h[5]!, h6 = h[6]!, h7 = h[7]!;
	for (; at < end; at += 64) {
		for (let t = 0, j = at; t < 16; t++, j += 4) w[t] = (b[j]! << 24) | (b[j + 1]! << 16) | (b[j + 2]! << 8) | b[j + 3]!;
		for (let t = 16; t < 64; t++) {
			const x = w[t - 15]!, y = w[t - 2]!;
			const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
			const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
			w[t] = (w[t - 16]! + s0 + w[t - 7]! + s1) | 0;
		}
		let a = h0, c1 = h1, c2 = h2, d = h3, e = h4, f = h5, g = h6, k = h7;
		for (let t = 0; t < 64; t++) {
			const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
			const t1 = (k + S1 + ((e & f) ^ (~e & g)) + K[t]! + w[t]!) | 0;
			const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
			const t2 = (S0 + ((a & c1) ^ (a & c2) ^ (c1 & c2))) | 0;
			k = g;
			g = f;
			f = e;
			e = (d + t1) | 0;
			d = c2;
			c2 = c1;
			c1 = a;
			a = (t1 + t2) | 0;
		}
		h0 = (h0 + a) | 0;
		h1 = (h1 + c1) | 0;
		h2 = (h2 + c2) | 0;
		h3 = (h3 + d) | 0;
		h4 = (h4 + e) | 0;
		h5 = (h5 + f) | 0;
		h6 = (h6 + g) | 0;
		h7 = (h7 + k) | 0;
	}
	h.set([h0, h1, h2, h3, h4, h5, h6, h7]);
}

/** A SHA-256 fed with update(), as many pieces as come; hex() gives the digest so far and leaves the hash going on. */
export class Sha256 {
	readonly #h = H0.slice();
	readonly #w = new Int32Array(64);
	/** The bytes of a block not yet whole, and how many. */
	readonly #tail = new Uint8Array(64);
	#held = 0;
	#bytes = 0;

	update(b: Uint8Array): void {
		this.#bytes += b.length;
		let at = 0;
		if (this.#held) {
			at = Math.min(64 - this.#held, b.length);
			this.#tail.set(b.subarray(0, at), this.#held);
			this.#held += at;
			if (this.#held < 64) return;
			blocks(this.#h, this.#w, this.#tail, 0, 64);
			this.#held = 0;
		}
		const end = b.length - ((b.length - at) % 64);
		blocks(this.#h, this.#w, b, at, end);
		this.#tail.set(b.subarray(end));
		this.#held = b.length - end;
	}

	hex(): string {
		const h = this.#h.slice();
		const last = new Uint8Array(this.#held < 56 ? 64 : 128);
		last.set(this.#tail.subarray(0, this.#held));
		last[this.#held] = 0x80;
		// The message's length in bits, a 64-bit big-endian number: its high and low 32-bit words.
		const bits = this.#bytes * 8, v = new DataView(last.buffer);
		v.setUint32(last.length - 8, Math.floor(bits / 2 ** 32));
		v.setUint32(last.length - 4, bits >>> 0);
		blocks(h, new Int32Array(64), last, 0, last.length);
		return Array.from(h, (x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
	}
}
