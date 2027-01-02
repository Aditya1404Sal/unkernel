// SPDX-License-Identifier: MIT
// Copyright (C) 2027 Pooya Parsa <pooya@pi0.io>
// Grows the data disk by itself before /data is full (?autogrow=0: off).
//
// The host sees every block the guest writes, so an idle guest costs
// nothing: each tick reads the host's counter of written bytes, and the
// guest is asked (df) only once the writes since the last answer could have
// used up the space above the low mark, or every RECHECK_MS of writing (an
// fallocate() takes space without writing it). The counter lags: a file
// system reserves the space of what is still in the page cache, and a worker
// reports twice a second. So the faster the guest writes, the earlier it is
// asked and the more room it must have. Below that the disk grows by half, at
// least 4 GiB, up to what the browser's quota lets it fill; only what /data
// holds takes browser storage, so growing early costs nothing.
// No imports: boot.ts gives it the machine (AutoGrowDeps).

const GiB = 1073741824;
/** How often the host's counter is read (boot.ts: in worker mode at the worker's reports, which a hidden tab gets on time). */
export const TICK_MS = 500;
/** While the guest writes, how long an answer holds at most: space can go without being written. */
const RECHECK_MS = 5000;
/** After a failure, or at the quota's limit. */
const RETRY_MS = 60000;
/** Writes below this (the journal's, a log's) do not ask for a recheck. */
const QUIET_BYTES = 1048576;
/** Room for this many seconds of writing at the current rate, whatever the low mark. */
const AHEAD_S = 4;

/** Free bytes below which the user is told that it is almost full and cannot grow: 10%, from 0.5 to 2 GiB. */
export const fullMark = (size: number): number => Math.min(2 * GiB, Math.max(GiB / 2, size * 0.1));

/** Free bytes below which a file system of `size` bytes grows: 15% of it, from 1.5 to 8 GiB. */
export const lowMark = (size: number): number => Math.min(8 * GiB, Math.max(1.5 * GiB, size * 0.15));

/** The size in GiB a disk of `gib` grows to, at most `cap`; null: it cannot grow. */
export function nextSize(gib: number, cap: number): number | null {
	const to = Math.min(Math.floor(cap), Math.max(gib + 4, Math.ceil(gib * 1.5)));
	return to > gib ? to : null;
}

export interface AutoGrowDeps {
	now(): number;
	/** The machine runs and its saved data disk may be grown now. */
	ready(): boolean;
	/** Bytes the guest has written to its disks since boot. */
	written(): number;
	/** /data's size and free bytes, from the guest; null: none mounted. */
	df(): Promise<{ size: number; free: number } | null>;
	/** The disk's size on the host and the most it may have, in GiB. */
	limits(): Promise<{ gib: number; cap: number }>;
	/** Grow it (also to the size it has: the guest's half alone); false: this kernel cannot while it runs. Rejects if it failed. */
	grow(gib: number): Promise<boolean>;
	/** Almost full, and it cannot grow: the quota, or (`kernel`) this kernel. Said once until it has room again. */
	full(gib: number, kernel: boolean): void;
	log(msg: string): void;
}

export class AutoGrow {
	#d: AutoGrowDeps;
	#busy = false;
	/** This kernel cannot grow a disk while it runs. */
	#cannot = false;
	#warned = false;
	/** When df last answered, the written bytes then, what was free and how much of it above what must be, and whether it was hardly less than before for what was written. */
	#last: { at: number; written: number; free: number; room: number; steady: boolean } | null = null;
	#notBefore = 0;
	/** Bytes written per second: since the last tick, or a faster one's fading. */
	#rate = 0;
	#seen: { at: number; written: number } | null = null;
	/** The size the guest was made to take again (a grow whose guest half had failed). */
	#redone = 0;

	constructor(deps: AutoGrowDeps) {
		this.#d = deps;
	}

	#due(now: number, written: number): boolean {
		if (now < this.#notBefore) return false;
		const l = this.#last;
		if (!l) return true;
		const since = written - l.written;
		if (since < QUIET_BYTES) return false;
		if (now - l.at >= RECHECK_MS) return true;
		// Writes that take no space (a file written over, swap): not again until they could have taken a quarter of it.
		if (l.steady && since < l.free / 4) return false;
		return since + Math.min(GiB, AHEAD_S * this.#rate) >= l.room;
	}

	/** Every TICK_MS or so; never two at once. */
	async tick(): Promise<void> {
		const d = this.#d, now = d.now(), written = d.written();
		let step = 0; // written since the last tick, which may be long ago (a hidden tab's timers)
		if (this.#seen && now > this.#seen.at) {
			step = written - this.#seen.written;
			this.#rate = Math.max(this.#rate * 0.7, step * 1000 / (now - this.#seen.at));
		}
		this.#seen = { at: now, written };
		if (this.#busy || !d.ready() || !this.#due(now, written)) return;
		this.#busy = true;
		try {
			const fs = await d.df();
			if (!fs) { this.#notBefore = now + RETRY_MS; return; }
			const room = fs.free - Math.max(lowMark(fs.size), AHEAD_S * this.#rate, 2 * step);
			const l = this.#last;
			this.#last = { at: now, written, free: fs.free, room, steady: !!l && l.free - fs.free < (written - l.written) / 4 };
			if (fs.free > fullMark(fs.size)) this.#warned = false;
			if (room > 0) return;
			const { gib, cap } = await d.limits();
			const redo = fs.size < gib * GiB * 0.95 && this.#redone !== gib;
			const to = this.#cannot ? null : redo ? gib : nextSize(gib, cap);
			if (to === null) {
				if (fs.free > fullMark(fs.size)) return;
				this.#notBefore = now + RETRY_MS;
				if (!this.#warned) d.full(gib, this.#cannot);
				this.#warned = true;
				return;
			}
			if (!d.ready()) return; // suspending meanwhile: the next tick
			d.log(`/data has ${(fs.free / GiB).toFixed(1)} GiB free of ${(fs.size / GiB).toFixed(1)}: ${redo ? `the guest takes the disk's ${gib} GiB` : `growing the disk from ${gib} to ${to} GiB`}`);
			if (redo) this.#redone = gib;
			if (await d.grow(to)) this.#last = null; // look again: a fast writer may need more
			else this.#cannot = true;
		} catch (e) {
			this.#notBefore = now + RETRY_MS;
			d.log(`growing /data failed (again in a minute if it is still needed): ${(e as Error)?.message ?? e}`);
		} finally {
			this.#busy = false;
		}
	}
}
