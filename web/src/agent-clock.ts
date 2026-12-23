// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The clock that the agent's waits run on; tests pass their own.

export interface AgentClock {
	/** Milliseconds that never go back (not a date). */
	now(): number;
	/** Resolves after ms; rejects with the signal's reason at once on an abort, also on one before the call. */
	sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

/** The page's: performance.now() and setTimeout. */
export const pageClock: AgentClock = {
	now: () => performance.now(),
	sleep: (ms, signal) =>
		new Promise<void>((resolve, reject) => {
			if (signal?.aborted) {
				reject(signal.reason);
				return;
			}
			const onAbort = () => {
				clearTimeout(timer);
				reject(signal?.reason);
			};
			const timer = setTimeout(() => {
				signal?.removeEventListener("abort", onAbort);
				resolve();
			}, ms);
			signal?.addEventListener("abort", onAbort, { once: true });
		}),
};

/** p, or the signal's reason as soon as it aborts (at once when it already has). */
export function abortable<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
	if (signal.aborted) return Promise.reject(signal.reason);
	return new Promise<T>((resolve, reject) => {
		const onAbort = () => reject(signal.reason);
		signal.addEventListener("abort", onAbort, { once: true });
		p.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
	});
}

/** A signal that aborts with why() after ms of the clock, or as s does; done() lets go of the wait. */
export function clockLimit(clock: AgentClock, ms: number, why: () => unknown, s?: AbortSignal): { signal: AbortSignal; done(): void } {
	const limit = new AbortController(), wake = new AbortController();
	clock.sleep(ms, wake.signal).then(() => limit.abort(why()), () => {});
	return { signal: s ? AbortSignal.any([s, limit.signal]) : limit.signal, done: () => wake.abort() };
}

/**
 * A clock whose sleeps also end at the first beat() at or past their time: a hidden tab's page timers run in 1 s
 * steps, so the link beats at each program message and the waits keep their pace.
 */
export function pacedClock(base: AgentClock): AgentClock & { beat(): void } {
	const waiting = new Set<{ at: number; end(): void }>();
	return {
		now: () => base.now(),
		sleep: (ms, signal) =>
			new Promise<void>((resolve, reject) => {
				if (signal?.aborted) {
					reject(signal.reason);
					return;
				}
				const timer = new AbortController();
				const done = (f: () => void) => {
					if (!waiting.delete(w)) return;
					timer.abort();
					signal?.removeEventListener("abort", onAbort);
					f();
				};
				const w = { at: base.now() + ms, end: () => done(resolve) };
				const onAbort = () => done(() => reject(signal?.reason));
				waiting.add(w);
				signal?.addEventListener("abort", onAbort, { once: true });
				base.sleep(ms, timer.signal).then(w.end, () => {});
			}),
		beat() {
			const now = base.now();
			for (const w of [...waiting]) if (now >= w.at) w.end();
		},
	};
}
