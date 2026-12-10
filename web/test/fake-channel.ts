// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Two fake data channel ends for the tests (share-wire.ts's Channel): what one end sends arrives at the other as a
// `message` event on a microtask (or as `later` runs it), never a timer, so mocked or never-firing timers do not stop it.

import type { Channel } from "../src/share-wire.ts";

type Listener = (ev: { type: string; data?: unknown }) => void;

/** One end of pair(): a Channel that also hears `message` and keeps `peak`, the most bytes it ever had queued. */
export class FakeChannel implements Channel {
	bufferedAmount = 0;
	bufferedAmountLowThreshold = 0;
	peak = 0;
	closed = false;
	other: FakeChannel | null = null;
	readonly #max: number;
	readonly #later: (f: () => void) => void;
	readonly #on = new Map<string, Set<Listener>>();

	constructor(max: number, later: (f: () => void) => void = queueMicrotask) {
		this.#max = max;
		this.#later = later;
	}

	addEventListener(type: "message" | "bufferedamountlow" | "close", f: Listener): void {
		const set = this.#on.get(type) ?? new Set();
		set.add(f);
		this.#on.set(type, set);
	}

	removeEventListener(type: "message" | "bufferedamountlow" | "close", f: Listener): void {
		this.#on.get(type)?.delete(f);
	}

	emit(type: string, data?: unknown): void {
		for (const f of [...(this.#on.get(type) ?? [])]) f({ type, data });
	}

	/** Queues `d` (a copy, as a real channel takes it) for the other end; a send past `max` queued bytes throws. */
	send(d: string | ArrayBufferView<ArrayBuffer> | ArrayBuffer): void {
		if (this.closed) throw Object.assign(new Error("the channel is closed"), { name: "InvalidStateError" });
		const data = typeof d === "string" ? d : d instanceof ArrayBuffer ? d.slice(0) : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength);
		const n = typeof data === "string" ? new TextEncoder().encode(data).length : data.byteLength;
		if (this.bufferedAmount + n > this.#max) throw Object.assign(new Error("the channel's send queue is full"), { name: "OperationError" });
		this.bufferedAmount += n;
		this.peak = Math.max(this.peak, this.bufferedAmount);
		this.#later(() => {
			if (this.closed) return;
			const was = this.bufferedAmount;
			this.bufferedAmount -= n;
			if (was > this.bufferedAmountLowThreshold && this.bufferedAmount <= this.bufferedAmountLowThreshold) this.emit("bufferedamountlow");
			this.other!.emit("message", data);
		});
	}

	/** Closes both ends: what is still queued is lost, and each end hears `close` once. */
	close(): void {
		if (this.closed) return;
		const ends = [this, this.other!];
		for (const e of ends) e.closed = true;
		queueMicrotask(() => {
			for (const e of ends) e.emit("close");
		});
	}
}

/**
 * Two connected ends; a send that would queue more than `maxBuffered` bytes throws, as a full channel's does. `later`
 * runs each delivery (default: a microtask; setImmediate keeps a message queued across event-loop turns).
 */
export function pair(maxBuffered = Infinity, later?: (f: () => void) => void): [FakeChannel, FakeChannel] {
	const a = new FakeChannel(maxBuffered, later), b = new FakeChannel(maxBuffered, later);
	a.other = b;
	b.other = a;
	return [a, b];
}
