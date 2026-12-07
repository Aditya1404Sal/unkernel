// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The image after its front, as the pieces the page downloads one at a time once the phone is idle: which pieces are
// stored, when the disk is quiet, and the loop that stores each piece and extends the disk's local front with it.

import type { StoreItem } from "./wasmdroid-store.ts";

/** The pieces to download: none where OPFS is not available (nothing would be kept for the disk to read). */
export const piecesFor = (opfsOk: boolean, pieces: readonly StoreItem[]): StoreItem[] => (opfsOk ? [...pieces] : []);

/** How many items from the first are stored, stopping at the first missing one. */
export async function storedRun(items: readonly StoreItem[], has: (it: StoreItem) => Promise<boolean>): Promise<number> {
	let n = 0;
	while (n < items.length && (await has(items[n]!))) n++;
	return n;
}

export interface IdleOptions {
	quietMs?: number;
	maxMs?: number;
	pollMs?: number;
	sleep?: (ms: number) => Promise<void>;
	/** The clock in ms; a hidden tab's timers wake late, so quiet and the limit are read from it, not from the sleeps. */
	now?: () => number;
}

/** Resolves "quiet" once `count()` has not changed for `quietMs`, "timeout" after `maxMs`, both in `now()` time. */
export async function waitIdle(count: () => number, opts: IdleOptions = {}): Promise<"quiet" | "timeout"> {
	const { quietMs = 1000, maxMs = 10000, pollMs = 100, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), now = () => performance.now() } = opts;
	const start = now();
	let last = count(), changedAt = start;
	while (now() - start < maxMs) {
		await sleep(pollMs);
		const t = now(), c = count();
		if (c !== last) {
			last = c;
			changedAt = t;
		} else if (t - changedAt >= quietMs) return "quiet";
	}
	return "timeout";
}

export interface PieceDeps {
	waitIdle(): Promise<unknown>;
	/** Stores the piece (resolves at once for one already stored); rejects when it does not come in. */
	download(it: StoreItem): Promise<void>;
	/** Gives the piece to the running disk; false when the disk refuses it. */
	extend(it: StoreItem): Promise<boolean>;
}

/**
 * Each piece in order: wait for the disk to be idle, store it, extend the disk with it. Stops at the first piece that
 * fails or is refused (each starts where the one before ends); `stored` counts the pieces stored and extended.
 */
export async function runPieces(items: readonly StoreItem[], deps: PieceDeps): Promise<{ stored: number; stopped?: string }> {
	let stored = 0;
	for (const it of items) {
		await deps.waitIdle();
		try {
			await deps.download(it);
		} catch (e) {
			return { stored, stopped: `${it.key} did not come in (${(e as Error)?.message ?? e})` };
		}
		let taken: boolean;
		try {
			taken = await deps.extend(it);
		} catch (e) {
			return { stored, stopped: `${it.key} could not be given to the disk (${(e as Error)?.message ?? e})` };
		}
		if (!taken) return { stored, stopped: `${it.key} was refused by the disk` };
		stored++;
	}
	return { stored };
}
