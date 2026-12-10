// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A saved phone over one WebRTC data channel: the wire messages (text: manifest, ready, part, at, done; a part's bytes
// follow its `part` as binary messages), the sender's parts in chunks with back-pressure, and the receiver's checks of
// each part as it comes (its order, its size, its SHA-256, hashed piece by piece) before the part is put. A resume
// starts at the first part not yet whole.

import { NotRestored, short, type SaveManifest } from "./android-manifest.ts";
import { Sha256 } from "./sha256-stream.ts";
import { MANIFEST_MAX, partsOf } from "./wasmdroid-file.ts";

/** A binary message's bytes at most (the sender takes the channel's smaller max message size when it has one). */
export const CHUNK_MAX = 65536;
/** The sender waits while more than HIGH_WATER bytes are queued, until bufferedamountlow at LOW_WATER. */
export const HIGH_WATER = 4 << 20, LOW_WATER = 1 << 20;
/** The receiver folds a part's chunks into one Blob every FOLD bytes. */
export const FOLD = 16 << 20;

/**
 * The text messages: `manifest` (sender: the save's manifest, unchecked here), `ready` (receiver: send from part
 * `from`), `part` (sender: part `i` of `size` bytes, which follow as binary messages), `at` (receiver: `n` bytes
 * received) and `done` (receiver: the save is committed).
 */
export type WireMsg =
	| { t: "manifest"; m: unknown }
	| { t: "ready"; from: number }
	| { t: "part"; i: number; size: number }
	| { t: "at"; n: number }
	| { t: "done" };

const count = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;

/** A text message, rebuilt from its own fields: null for one over MANIFEST_MAX + 1024 characters, not JSON or no shape. */
export function parseWire(d: unknown): WireMsg | null {
	if (typeof d !== "string" || d.length > MANIFEST_MAX + 1024) return null;
	let o: Record<string, unknown>;
	try {
		o = JSON.parse(d);
	} catch {
		return null;
	}
	if (typeof o !== "object" || o === null) return null;
	switch (o.t) {
		case "manifest":
			return typeof o.m === "object" && o.m !== null && !Array.isArray(o.m) ? { t: "manifest", m: o.m } : null;
		case "ready":
			return count(o.from) ? { t: "ready", from: o.from } : null;
		case "part":
			return count(o.i) && count(o.size) ? { t: "part", i: o.i, size: o.size } : null;
		case "at":
			return count(o.n) ? { t: "at", n: o.n } : null;
		case "done":
			return { t: "done" };
		default:
			return null;
	}
}

/** The members of an RTCDataChannel the sender uses (tests pass a fake: test/fake-channel.ts). */
export interface Channel {
	send(d: string | ArrayBufferView<ArrayBuffer>): void;
	readonly bufferedAmount: number;
	bufferedAmountLowThreshold: number;
	addEventListener(type: "bufferedamountlow" | "close", f: () => void): void;
	removeEventListener(type: "bufferedamountlow" | "close", f: () => void): void;
}

/**
 * Sends save `m`'s parts from part `from` on: for each, `part {i, size}`, then the bytes of its Blob (`part`, read
 * through Blob.stream()) in binary messages of `o.chunk` bytes (at most CHUNK_MAX), a part's last one shorter. While
 * more than HIGH_WATER bytes are queued it waits for bufferedamountlow (threshold LOW_WATER). `o.sent` hears after
 * each chunk the save's bytes sent so far, the parts before `from` counted whole. Rejects on `o.signal` (its reason)
 * or the channel's `close`, and for a Blob of another size than its manifest's.
 */
export async function sendParts(
	ch: Channel,
	m: SaveManifest,
	part: (name: string) => Promise<Blob>,
	from: number,
	o: { chunk: number; signal: AbortSignal; sent?: (n: number) => void },
): Promise<void> {
	const parts = partsOf(m);
	if (!Number.isSafeInteger(from) || from < 0 || from > parts.length) throw new Error(`the receiver asked for part ${from}, and the save has ${parts.length}`);
	const chunk = Math.min(CHUNK_MAX, Math.floor(o.chunk));
	if (!(chunk >= 1)) throw new RangeError(`a chunk of ${o.chunk} bytes`);
	let stopped: { why: unknown } | null = null;
	let wake: (() => void) | null = null;
	let reader: ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>> | null = null;
	const stop = (why: unknown) => {
		if (stopped) return;
		stopped = { why };
		wake?.();
		// A read waiting on the stream ends at once (done), and the check after it throws.
		reader?.cancel(why).catch(() => {});
	};
	const check = () => {
		if (stopped) throw stopped.why;
	};
	const onClose = () => stop(new Error("the data channel closed"));
	const onAbort = () => stop(o.signal.reason);
	ch.addEventListener("close", onClose);
	o.signal.addEventListener("abort", onAbort);
	if (o.signal.aborted) onAbort();
	const room = async () => {
		while (ch.bufferedAmount > HIGH_WATER) {
			await new Promise<void>((res) => {
				const low = () => {
					ch.removeEventListener("bufferedamountlow", low);
					wake = null;
					res();
				};
				wake = low;
				ch.addEventListener("bufferedamountlow", low);
			});
			check();
		}
	};
	let n = parts.slice(0, from).reduce((s, p) => s + p.f.size, 0);
	const give = (piece: Uint8Array<ArrayBuffer>) => {
		check();
		ch.send(piece);
		n += piece.length;
		o.sent?.(n);
	};
	try {
		check();
		ch.bufferedAmountLowThreshold = LOW_WATER;
		for (let i = from; i < parts.length; i++) {
			const { what, f } = parts[i]!;
			const blob = await part(f.file);
			check();
			if (blob.size !== f.size) throw new Error(`the save's ${what} (${f.file}) is ${blob.size} bytes, its manifest says ${f.size}`);
			if (ch.bufferedAmount > HIGH_WATER) await room();
			check();
			ch.send(JSON.stringify({ t: "part", i, size: f.size }));
			reader = blob.stream().getReader();
			// The stream's reads, of any size, cut or gathered into chunks; awaited only when the channel is full.
			let held: Uint8Array<ArrayBuffer> | null = null, fill = 0;
			for (;;) {
				const r = await reader.read();
				check();
				if (r.done) break;
				const v = r.value;
				for (let at = 0; at < v.length; ) {
					if (!held && v.length - at >= chunk) {
						if (ch.bufferedAmount > HIGH_WATER) await room();
						give(v.subarray(at, at + chunk));
						at += chunk;
						continue;
					}
					held ??= new Uint8Array(chunk);
					const k = Math.min(chunk - fill, v.length - at);
					held.set(v.subarray(at, at + k), fill);
					fill += k;
					at += k;
					if (fill === chunk) {
						if (ch.bufferedAmount > HIGH_WATER) await room();
						give(held);
						held = null;
						fill = 0;
					}
				}
			}
			reader = null;
			if (held) {
				if (ch.bufferedAmount > HIGH_WATER) await room();
				give(held.subarray(0, fill));
			}
		}
	} finally {
		ch.removeEventListener("close", onClose);
		o.signal.removeEventListener("abort", onAbort);
		reader?.cancel().catch(() => {});
	}
}

/** A part being received: its bytes so far, their SHA-256, and its chunks (`list`, then folded into `acc`). */
interface Taking { what: string; file: string; size: number; sha256: string; got: number; sha: Sha256; acc: Blob; list: Uint8Array<ArrayBuffer>[] }

const NO_PART = "the share sent a message that is neither a part nor its data";

/**
 * The receiving side of sendParts for save `m` (its manifest checked before), from part `from` on: take() each of the
 * channel's messages in turn (binaryType "arraybuffer"), and each part is put (a SaveWriter's put) once its bytes are
 * whole, of its manifest's size and SHA-256. Refusals are NotRestored "manifest"; a message that is neither a part's
 * `part` nor its bytes is a plain Error. After a refusal every take gives the same.
 */
export class PartReceiver {
	readonly #parts: ReturnType<typeof partsOf>;
	readonly #put: (name: string, part: Blob) => Promise<void>;
	#next: number;
	#bytes: number;
	#loose = 0;
	#cur: Taking | null = null;
	#chain: Promise<unknown> = Promise.resolve();

	constructor(m: SaveManifest, put: (name: string, part: Blob) => Promise<void>, from = 0) {
		this.#parts = partsOf(m);
		if (!Number.isSafeInteger(from) || from < 0 || from > this.#parts.length) throw new RangeError(`the save has no part ${from}`);
		this.#put = put;
		this.#next = from;
		this.#bytes = this.#parts.slice(0, from).reduce((s, p) => s + p.f.size, 0);
	}

	/** The next whole part due: a resume's `ready {from}`. */
	get next(): number {
		return this.#next;
	}

	/** The bytes of the whole parts and of the current one so far. */
	get bytes(): number {
		return this.#bytes;
	}

	/** The current part's bytes not yet folded into its Blob. */
	get loose(): number {
		return this.#loose;
	}

	/** One message, after the ones before it: "all" once the last part is put. */
	take(d: unknown): Promise<"more" | "all"> {
		const r = this.#chain.then(() => this.#step(d));
		this.#chain = r;
		return r;
	}

	async #step(d: unknown): Promise<"more" | "all"> {
		const refuse = (why: string): never => {
			throw new NotRestored("manifest", why);
		};
		if (typeof d === "string") {
			const w = parseWire(d);
			if (w?.t !== "part") throw new Error(NO_PART);
			const due = this.#next < this.#parts.length ? `part ${this.#next}` : "no part";
			if (w.i !== this.#next || w.i >= this.#parts.length) refuse(`the share sent part ${w.i} when ${due} was due`);
			const { what, f } = this.#parts[w.i]!;
			if (w.size !== f.size) refuse(`the share's ${what} is ${w.size > f.size ? "longer" : "shorter"} than its manifest says`);
			// The part due begun again (the sender resumed in its middle) starts over.
			if (this.#cur) this.#bytes -= this.#cur.got;
			this.#cur = { what, file: f.file, size: f.size, sha256: f.sha256, got: 0, sha: new Sha256(), acc: new Blob([]), list: [] };
			this.#loose = 0;
			return f.size === 0 ? this.#finish(this.#cur) : "more";
		}
		const b = d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer as ArrayBuffer, d.byteOffset, d.byteLength) : null;
		if (!b) throw new Error(NO_PART);
		const c = this.#cur ?? refuse("the share sent data before a part began");
		if (c.got + b.length > c.size) refuse(`the share's ${c.what} is longer than its manifest says`);
		c.sha.update(b);
		c.list.push(b);
		c.got += b.length;
		this.#bytes += b.length;
		this.#loose += b.length;
		if (this.#loose >= FOLD) {
			// The chunks leave the JS heap for the browser's blob store.
			c.acc = new Blob([c.acc, ...c.list]);
			c.list = [];
			this.#loose = 0;
		}
		return c.got === c.size ? this.#finish(c) : "more";
	}

	async #finish(c: Taking): Promise<"more" | "all"> {
		this.#cur = null;
		this.#loose = 0;
		const got = c.sha.hex();
		if (got !== c.sha256) throw new NotRestored("manifest", `its ${c.what} (${c.file}) has sha256 ${short(got)}, its manifest says ${short(c.sha256)}`);
		await this.#put(c.file, new Blob([c.acc, ...c.list]));
		this.#next++;
		return this.#next === this.#parts.length ? "all" : "more";
	}
}
