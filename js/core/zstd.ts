// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe

// zstd frames decoded by zstd 1.5.7's decoder as wasm (zstd/zsd.c, embedded
// by zstd-wasm.ts), one call per frame into the caller's buffer, each with
// an optional raw-content prefix: what a snapshot set's batches need. The
// module imports nothing. Each decoder has its own memory, which grows to
// the largest call's prefix, frame and output, and stays.
import { zstdWasmBase64 } from "./zstd-wasm.ts";

interface Exports {
	memory: WebAssembly.Memory;
	zs_reset(): void;
	zs_alloc(n: number): number;
	zs_decompress(dst: number, dstCapacity: number, src: number, srcSize: number, prefix: number, prefixSize: number): number;
	zs_is_error(code: number): number;
	zs_error_name(code: number): number;
}

/** A frame zstd refused; `zstd` is zstd's name for the error (ZSTD_getErrorName). */
export class ZstdError extends Error {
	readonly zstd: string;
	constructor(zstd: string) {
		super(`zstd: ${zstd}`);
		this.name = "ZstdError";
		this.zstd = zstd;
	}
}

let wasm: Uint8Array<ArrayBuffer> | undefined;

/** @internal The module's bytes (exported for test/zstd.test.ts). */
export function zstdWasm(): Uint8Array<ArrayBuffer> {
	return (wasm ??= Uint8Array.from(atob(zstdWasmBase64), (c) => c.charCodeAt(0)));
}

export class ZstdDecoder {
	readonly #x: Exports;

	private constructor(x: Exports) {
		this.#x = x;
	}

	/** A decoder with its own instance of the module. */
	static async create(): Promise<ZstdDecoder> {
		const { instance } = await WebAssembly.instantiate(zstdWasm());
		return new ZstdDecoder(instance.exports as unknown as Exports);
	}

	/** The bytes of the decoder's wasm memory. */
	get wasmBytes(): number {
		return this.#x.memory.buffer.byteLength;
	}

	/**
	 * Decodes `frame` (zstd frames) into `out` in one call and returns the
	 * bytes written. `prefix` is the frame's raw-content prefix
	 * (ZSTD_DCtx_refPrefix), null or empty for none. Throws ZstdError when
	 * zstd refuses the frame or a short `out` (a wrong prefix is caught by
	 * the frame's content checksum, when it has one), and RangeError when
	 * the memory cannot grow to hold the call.
	 */
	decompress(frame: Uint8Array, prefix: Uint8Array | null, out: Uint8Array): number {
		const x = this.#x;
		const prefixSize = prefix?.length ?? 0;
		x.zs_reset();
		const p = this.#alloc(prefixSize);
		const f = this.#alloc(frame.length);
		const o = this.#alloc(out.length);
		const memory = new Uint8Array(x.memory.buffer);
		if (prefix) memory.set(prefix, p);
		memory.set(frame, f);
		const r = x.zs_decompress(o, out.length, f, frame.length, p, prefixSize);
		if (x.zs_is_error(r)) throw new ZstdError(this.#string(x.zs_error_name(r)));
		const n = r >>> 0;
		out.set(new Uint8Array(x.memory.buffer, o, n));
		return n;
	}

	#alloc(n: number): number {
		const at = this.#x.zs_alloc(n) >>> 0;
		if (!at) throw new RangeError(`zstd: the decoder's memory cannot grow by ${n} bytes`);
		return at;
	}

	#string(at: number): string {
		const memory = new Uint8Array(this.#x.memory.buffer);
		let end = at >>> 0;
		while (memory[end]) end++;
		return new TextDecoder().decode(memory.subarray(at >>> 0, end));
	}
}
