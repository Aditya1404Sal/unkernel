// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The landing's way to Start, without a DOM: a share link's phone first, else visits until one stands at Start
// (settleVisit), then the saved phone continued or a new phone started; the page's own steps (android.ts) are passed in.

/** What a press of Start does: continue the browser's saved phone, or start a new phone. */
export type StartChoice = "continue" | "new";

/** A visit stopped because a share link's receive started. */
export class ShareCame extends Error {}

/** A visit ended to start again at another screen size. */
export class ResSwitched extends Error {}

/** The page's steps of the visits until one stands at Start (settleVisit), at screen sizes R. */
export interface SettleSteps<V, R> {
	/** The screen size chosen now. */
	res(): R;
	/** One visit's files at `res`, stored; `signal` stops it. */
	visit(res: R, signal: AbortSignal): Promise<V>;
	/** The controller a screen switch or a share link aborts: the downloading visit's, null once a visit stands. */
	running(ac: AbortController | null): void;
	/** The visit stands at Start. */
	ready(): void;
	/** Whether a saved phone is offered (Continue). */
	offered(): boolean;
	/** The next press of Start, or "res" once the screen size switches. */
	pressed(): Promise<StartChoice | "res">;
	/** A visit that stood at Start is left for another screen size: its switch file goes. */
	left(visit: V): void;
}

/**
 * Visits until one stands at Start (a switch of the screen size starts the visit again at the new size), and what Start
 * does there; `auto` is pressed by itself there ("new" unless a file loaded meanwhile, "continue" while a save is
 * offered). A share link's receive that starts during a visit's download stops it (ShareCame, to startPhone).
 */
export async function settleVisit<V, R>(d: SettleSteps<V, R>, auto: StartChoice | null): Promise<{ visit: V; choice: StartChoice }> {
	for (;;) {
		const res = d.res();
		const ac = new AbortController();
		d.running(ac);
		let v: V;
		try {
			v = await d.visit(res, ac.signal);
		} catch (e) {
			if (ac.signal.reason instanceof ResSwitched) continue;
			if (ac.signal.reason instanceof ShareCame) throw ac.signal.reason;
			throw e;
		}
		// The visit's signal is its restore's at Start: nothing aborts it once the visit stands.
		d.running(null);
		d.ready();
		// A file loaded meanwhile is continued (its Continue is already chosen), not a new phone.
		if (auto === "new" && !d.offered()) return { visit: v, choice: "new" };
		if (auto === "continue" && d.offered()) return { visit: v, choice: "continue" };
		const picked = d.pressed();
		if (d.res() === res) {
			const c = await picked;
			if (c !== "res") return { visit: v, choice: c };
		}
		d.left(v);
	}
}

/** The page's steps to Start. */
export interface StartSteps<V> {
	/** The running receive's end, null when none runs: true when it wrote and offered a phone. */
	receipt(): Promise<boolean> | null;
	/** One visit until Start, and what Start does there; `auto` is pressed by itself there. */
	settle(auto: StartChoice | null): Promise<{ visit: V; choice: StartChoice }>;
	/** Continue of the offered save: true once its phone runs. */
	continues(): Promise<boolean>;
	/** A new press to wait for. */
	rearm(): void;
	/** A new phone from the visit's files. */
	fresh(visit: V): Promise<void>;
}

/**
 * Start: a new phone restores from the stored files; Continue continues the saved phone, and when that fails the
 * landing comes back with the welcome card saying why. `auto` is pressed by itself at the first Start. A share link's
 * receive comes first: its phone continues with no visit; a receive that brings none, or a failed Continue, visits.
 */
export async function startPhone<V>(d: StartSteps<V>, auto: StartChoice | null): Promise<void> {
	for (let once = auto; ; once = null) {
		const receipt = d.receipt();
		if (receipt && (await receipt)) {
			if (await d.continues()) return;
			d.rearm();
			continue;
		}
		let picked: { visit: V; choice: StartChoice };
		try {
			picked = await d.settle(once);
		} catch (e) {
			// A link opened during the visit stopped it: its receive comes first.
			if (e instanceof ShareCame) continue;
			throw e;
		}
		if (picked.choice === "continue") {
			if (await d.continues()) return;
			// A Continue that failed, or one chosen before its save was deleted: the landing waits for a press again.
			d.rearm();
			continue;
		}
		return d.fresh(picked.visit);
	}
}
