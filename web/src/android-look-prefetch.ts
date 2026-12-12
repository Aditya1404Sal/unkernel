// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A look switch's image ranges, fetched before Android reads them. A phone's first switch to a look reads about 90 MiB
// of the image its snapshot never touched (the look service's wallpaper step), one or two ranges at a time over the
// network: about a minute on the live site. When the page sends Android a night mode that changes a mode it knew
// (NightMode.ask "sent"), or Android begins a switch itself (the look service's begin line: a theme set in quick
// settings), that look's ranges (android-look-ranges.ts, the served image's, with its front ranges: withFront) go into
// the image disk's chunk cache (WorkerKernel.fetchRange), once per look and machine, both looks sharing AT_ONCE lanes; a
// look's ranges stop once that look is in place. Nothing is fetched without a switch. A disk with its front stored (a
// visit with a set) answers the front ranges with no request; a received phone (no front) fetches them.

import { firstLine, type LookSeen, type Night, type NightAsk, type Scheme } from "./android-manifest.ts";
import { withFront, type LookRangeList, type LookRanges } from "./android-look-ranges.ts";

/** Ranges in flight at once, both looks together. */
export const AT_ONCE = 8;
/** The lanes for the page's connection to the image's host (its navigation's nextHopProtocol): HTTP/1.1 gives Chrome six connections a host, so the guest's own reads keep two. */
export const lanesFor = (protocol: string) => (/^http\/1\./.test(protocol) ? 4 : AT_ONCE);
/** Why a look's ranges stopped: its machine ended (its signal), or its look is in place (placed()). */
const ENDED = "the machine ended";
const IN_PLACE = "its look is in place";
/**
 * A refusal (a session ended, the daily limit) stops a look's ranges; other failures skip the range, MAX_FAILED of them
 * in a row stop it: twice the lanes, so one dropped connection (every range in flight failing at once) does not.
 */
const REFUSED = /\bHTTP (403|429)\b/;
const MAX_FAILED = 2 * AT_ONCE;

/**
 * How one look's ranges went: `done` of `ranges` came in (`here` of them needed no request: stored, cached or on their
 * way), `failed` were skipped, `bytes` fetched; `partial`: its list may miss ranges (LookList.partial).
 */
export interface LookPrefetchOutcome {
	look: Scheme; ranges: number; partial: boolean; done: number; here: number; failed: number; bytes: number; ms: number; stopped?: string;
}

/** Ranges in flight, shared by both looks' lists: run() waits for a free lane, in the order asked. */
export class Lanes {
	readonly size: number;
	#free: number;
	#queue: Array<() => void> = [];

	constructor(size: number) {
		this.size = size;
		this.#free = size;
	}

	async run<T>(job: () => Promise<T>): Promise<T> {
		if (this.#free > 0) this.#free--;
		else await new Promise<void>((go) => this.#queue.push(go));
		try {
			return await job();
		} finally {
			const next = this.#queue.shift();
			if (next) next();
			else this.#free++;
		}
	}
}

/**
 * Each range of `list` once, started in the list's order, each in a lane of `lanes`: `fetch` resolves to the bytes a
 * range brought (0: it needed no request). A failed range is skipped; a refusal or MAX_FAILED failures in a row, or
 * `signal` (its reason, a string, says why; else the machine ended), start no more. A stop by `signal` does not wait for the
 * ranges in flight.
 */
export async function fetchRanges(list: LookRangeList, fetch: (start: number, end: number) => Promise<number>, opts: {
	lanes: Lanes; signal: AbortSignal; progress?: (p: { done: number; here: number; failed: number; bytes: number }) => void;
}): Promise<{ done: number; here: number; failed: number; bytes: number; stopped?: string }> {
	const { lanes, signal, progress } = opts;
	let next = 0, done = 0, here = 0, failed = 0, inRow = 0, bytes = 0, stopped: string | undefined;
	const why = () => (typeof signal.reason === "string" ? signal.reason : ENDED);
	const ended = new Promise<null>((resolve) => {
		if (signal.aborted) resolve(null);
		else signal.addEventListener("abort", () => resolve(null), { once: true });
	});
	const worker = async () => {
		while (stopped === undefined && next < list.length) {
			if (signal.aborted) {
				stopped = why();
				return;
			}
			const [start, n] = list[next++]!;
			// A lane given after a stop fetches nothing.
			const run = lanes.run(() => (stopped !== undefined || signal.aborted ? Promise.resolve(null) : fetch(start, start + n)));
			run.catch(() => {});
			let got: number | null;
			try {
				got = await Promise.race([run, ended]);
			} catch (e) {
				const line = firstLine(e);
				if (REFUSED.test(line)) {
					stopped ??= line;
					continue;
				}
				failed++;
				if (++inRow >= MAX_FAILED) stopped ??= `${inRow} ranges failed in a row (the last: ${line})`;
				else progress?.({ done, here, failed, bytes });
				continue;
			}
			if (got === null) {
				stopped ??= signal.aborted ? why() : ENDED;
				return;
			}
			done++;
			if (got) inRow = 0;
			if (!got) here++;
			bytes += got;
			progress?.({ done, here, failed, bytes });
		}
	};
	await Promise.all(Array.from({ length: Math.min(lanes.size, list.length) }, worker));
	if (stopped === undefined && signal.aborted) stopped = why();
	return { done, here, failed, bytes, ...(stopped !== undefined ? { stopped } : {}) };
}

export interface LookPrefetchDeps {
	/** The served image's ranges (lookRangesFor(Served.distro.sha256)); null: none were made for it. */
	lists: LookRanges | null;
	/** [start, end) of the served image into the disk's chunk cache: the bytes it brought (WorkerKernel.fetchRange). */
	fetch(start: number, end: number): Promise<number>;
	/** The machine ended (or another replaced it): no range starts after it. */
	signal: AbortSignal;
	/** The status line `look prefetch` (both looks' states). */
	status(line: string): void;
	/** Lanes, both looks together (lanesFor); default AT_ONCE. */
	atOnce?: number;
	now?: () => number;
}

const mib = (n: number) => (n / 1048576).toFixed(1);

/** One machine's look prefetch: each look's ranges at the first switch to it, the page's or Android's own. */
export class LookPrefetch {
	#deps: LookPrefetchDeps;
	#lanes: Lanes;
	/** The looks started, each with the stop of its ranges. */
	#looks = new Map<Scheme, AbortController>();
	#lines = new Map<Scheme, string>();

	constructor(deps: LookPrefetchDeps) {
		this.#deps = deps;
		this.#lanes = new Lanes(deps.atOnce ?? AT_ONCE);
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

	/**
	 * A look-service line: a look in place (its switch's set-in line) stops that look's ranges still to start, at once
	 * (those in flight end as they do); a Save, allowed from that line on, waits for none of them.
	 */
	placed(l: LookSeen): void {
		if (l.applied) this.#looks.get(l.look)?.abort(IN_PLACE);
	}

	#start(look: Scheme): Promise<LookPrefetchOutcome> | null {
		const d = this.#deps;
		if (d.signal.aborted || this.#looks.has(look)) return null;
		const stop = new AbortController();
		this.#looks.set(look, stop);
		if (!d.lists) {
			d.status("none: no ranges were made for the image this page serves");
			return null;
		}
		return this.#run(look, withFront(d.lists[look]), d.lists[look].partial, AbortSignal.any([d.signal, stop.signal]));
	}

	/** The status line: each started look's state, in the order started. */
	#say(look: Scheme, text: string) {
		this.#lines.set(look, `${look}: ${text}`);
		this.#deps.status([...this.#lines.values()].join("; "));
	}

	async #run(look: Scheme, list: LookRangeList, partial: boolean, signal: AbortSignal): Promise<LookPrefetchOutcome> {
		const d = this.#deps, now = d.now ?? (() => performance.now()), t = now();
		const of = `of ${list.length} ranges`;
		const counts = (p: { here: number; failed: number; bytes: number }) =>
			`(${mib(p.bytes)} MiB fetched, ${p.here} needed no request${p.failed ? `, ${p.failed} failed` : ""}${partial ? ", a partial list" : ""})`;
		this.#say(look, `0 ${of}`);
		const r = await fetchRanges(list, d.fetch, { lanes: this.#lanes, signal, progress: (p) => this.#say(look, `${p.done} ${of} ${counts(p)}`) });
		const ms = Math.round(now() - t), secs = `${(ms / 1000).toFixed(1)} s`;
		if (r.stopped === undefined) this.#say(look, `${r.done} ${of} in ${secs} ${counts(r)}`);
		else if (r.stopped === IN_PLACE) this.#say(look, `in place after ${r.done} ${of} in ${secs} ${counts(r)}`);
		else this.#say(look, `stopped after ${r.done} ${of} (${r.stopped})${r.stopped === ENDED ? "" : "; Android reads the rest on demand"}`);
		return { look, ranges: list.length, partial, done: r.done, here: r.here, failed: r.failed, bytes: r.bytes, ms, ...(r.stopped !== undefined ? { stopped: r.stopped } : {}) };
	}
}
