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
