// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A look switch's image ranges, fetched before Android reads them. A phone's first switch to a look reads about 90 MiB
// of the image its snapshot never touched (the look service's wallpaper step), one or two ranges at a time over the
// network: about a minute on the live site. When the page sends Android a night mode that switches its look
// (NightMode.ask "sent"), or Android begins one itself (the look service's begin line: a theme set in quick settings),
// that look's ranges (android-look-ranges.ts, the served image's) go into the image disk's chunk cache
// (WorkerKernel.fetchRange), AT_ONCE requests at a time, once per look and machine. Nothing is fetched without a
// switch.

import { firstLine, type LookSeen, type Night, type NightAsk, type Scheme } from "./android-manifest.ts";
import type { LookRangeList, LookRanges } from "./android-look-ranges.ts";

/** Ranges in flight at once. */
export const AT_ONCE = 8;
/** Why a prefetch stopped when its machine ended (its signal). */
const ENDED = "the machine ended";

/**
 * How one look's ranges went: `done` of `ranges` came in (`here` of them were in the browser already), `bytes` fetched;
 * `partial`: its list may miss ranges (LookList.partial).
 */
export interface LookPrefetchOutcome { look: Scheme; ranges: number; partial: boolean; done: number; here: number; bytes: number; ms: number; stopped?: string }

/**
 * Each range of `list` once, `atOnce` at a time, started in the list's order: `fetch` resolves to the bytes a range
 * brought (0: the disk held it already). The first failure, or `signal`, starts no more; a stop by `signal` does not
 * wait for the ranges in flight.
 */
export async function fetchRanges(list: LookRangeList, fetch: (start: number, end: number) => Promise<number>, opts: {
	atOnce?: number; signal: AbortSignal; progress?: (p: { done: number; here: number; bytes: number }) => void;
}): Promise<{ done: number; here: number; bytes: number; stopped?: string }> {
	const { atOnce = AT_ONCE, signal, progress } = opts;
	let next = 0, done = 0, here = 0, bytes = 0, stopped: string | undefined;
	const ended = new Promise<null>((resolve) => {
		if (signal.aborted) resolve(null);
		else signal.addEventListener("abort", () => resolve(null), { once: true });
	});
	const lane = async () => {
		while (stopped === undefined && next < list.length) {
			if (signal.aborted) {
				stopped = ENDED;
				return;
			}
			const [start, n] = list[next++]!;
			const run = fetch(start, start + n);
			run.catch(() => {});
			let got: number | null;
			try {
				got = await Promise.race([run, ended]);
			} catch (e) {
				stopped ??= firstLine(e);
				return;
			}
			if (got === null) {
				stopped ??= ENDED;
				return;
			}
			done++;
			if (!got) here++;
			bytes += got;
			progress?.({ done, here, bytes });
		}
	};
	await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, lane));
	return { done, here, bytes, ...(stopped !== undefined ? { stopped } : {}) };
}

export interface LookPrefetchDeps {
	/** The served image's ranges (lookRangesFor(Served.distro.sha256)); null: none were made for it. */
	lists: LookRanges | null;
	/** [start, end) of the served image into the disk's chunk cache: the bytes it brought (WorkerKernel.fetchRange). */
	fetch(start: number, end: number): Promise<number>;
	/** The machine ended (or another replaced it): no range starts after it. */
	signal: AbortSignal;
	/** The status line `look prefetch`. */
	status(line: string): void;
	atOnce?: number;
	now?: () => number;
}

const mib = (n: number) => (n / 1048576).toFixed(1);

/** One machine's look prefetch: each look's ranges at the first switch to it, the page's or Android's own. */
export class LookPrefetch {
	#deps: LookPrefetchDeps;
	#looks = new Set<Scheme>();

	constructor(deps: LookPrefetchDeps) {
		this.#deps = deps;
	}

	/**
	 * What NightMode.ask() did, `was` Android's mode as the page knew it before the ask (NightMode.android): a night mode
	 * sent that changes a known mode fetches its look's ranges, the first time on this machine. Null when nothing starts:
	 * no switch, a mode not known (a fresh boot, a manifest with no look: the switch's begin line starts it if there is
	 * one), the mode Android has, the look's ranges asked before, the machine ended, or no ranges for this image.
	 */
	asked(a: NightAsk, was: Night["mode"] | null): Promise<LookPrefetchOutcome> | null {
		if (a.kind !== "sent" || was === null || was === a.night.mode) return null;
		return this.#start(a.night.mode === "yes" ? "dark" : "light");
	}

	/**
	 * A look-service line (lookLine's): a switch's begin line (a theme set inside Android, or the page's own a moment
	 * after its send) fetches its look's ranges as asked() does, once per look. Any other line starts nothing: a fresh
	 * boot's first look reads no switch's ranges, and a failed switch's line comes after its begin line.
	 */
	begun(l: LookSeen): Promise<LookPrefetchOutcome> | null {
		return l.begin ? this.#start(l.look) : null;
	}

	#start(look: Scheme): Promise<LookPrefetchOutcome> | null {
		const d = this.#deps;
		if (d.signal.aborted || this.#looks.has(look)) return null;
		this.#looks.add(look);
		if (!d.lists) {
			d.status("none: no ranges were made for the image this page serves");
			return null;
		}
		return this.#run(look, d.lists[look].ranges, d.lists[look].partial);
	}

	async #run(look: Scheme, list: LookRangeList, partial: boolean): Promise<LookPrefetchOutcome> {
		const d = this.#deps, now = d.now ?? (() => performance.now()), t = now();
		const of = `of ${list.length} ranges`;
		const counts = (p: { here: number; bytes: number }) => `(${mib(p.bytes)} MiB fetched, ${p.here} already in the browser${partial ? "; a partial list" : ""})`;
		d.status(`${look}: 0 ${of}`);
		const r = await fetchRanges(list, d.fetch, { atOnce: d.atOnce ?? AT_ONCE, signal: d.signal, progress: (p) => d.status(`${look}: ${p.done} ${of} ${counts(p)}`) });
		const ms = Math.round(now() - t);
		if (r.stopped === undefined) d.status(`${look}: ${r.done} ${of} in ${(ms / 1000).toFixed(1)} s ${counts(r)}`);
		else d.status(`${look}: stopped after ${r.done} ${of} (${r.stopped})${r.stopped === ENDED ? "" : "; Android reads the rest on demand"}`);
		return { look, ranges: list.length, partial, done: r.done, here: r.here, bytes: r.bytes, ms, ...(r.stopped !== undefined ? { stopped: r.stopped } : {}) };
	}
}
