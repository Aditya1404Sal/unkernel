// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The agent tests' clock (src/agent-clock.ts's AgentClock): its time moves only when the test moves it.
import assert from "node:assert/strict";
import type { AgentClock } from "../src/agent-clock.ts";

const flush = async () => { for (let i = 0; i < 50; i++) await new Promise<void>((r) => setImmediate(r)); };

/** A clock whose time moves only by advance() or run(); its sleeps wake in time order. */
export function fakeClock() {
	let now = 0;
	const sleeping = new Set<{ at: number; wake(): void }>();
	const clock: AgentClock = {
		now: () => now,
		sleep: (ms, s) => new Promise<void>((resolve, reject) => {
			if (s?.aborted) return reject(s.reason);
			const z = { at: now + ms, wake: () => { s?.removeEventListener("abort", onAbort); resolve(); } };
			const onAbort = () => { sleeping.delete(z); reject(s!.reason); };
			s?.addEventListener("abort", onAbort, { once: true });
			sleeping.add(z);
		}),
	};
	/** Wakes the first sleeper due by end; false when none is. */
	const wake = (end: number) => {
		const next = [...sleeping].sort((a, b) => a.at - b.at)[0];
		if (!next || next.at > end) return false;
		sleeping.delete(next);
		now = Math.max(now, next.at);
		next.wake();
		return true;
	};
	return {
		clock,
		get now() { return now; },
		async advance(ms: number) {
			const end = now + ms;
			for (;;) {
				await flush();
				if (!wake(end)) break;
			}
			now = end;
			await flush();
		},
		/** Runs the clock until p settles. */
		async run<T>(p: Promise<T>): Promise<T> {
			let done = false;
			p.then(() => (done = true), () => (done = true));
			for (;;) {
				await flush();
				if (done || !wake(Infinity)) break;
			}
			assert.ok(done, "never settled");
			return p;
		},
	};
}
