// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The landing's way to Start, without a DOM: a share link's phone first, else visits until one stands at Start, then
// the saved phone continued or a new phone started; the page's own steps (android.ts) are passed in.

/** What a press of Start does: continue the browser's saved phone, or start a new phone. */
export type StartChoice = "continue" | "new";

/** A visit stopped because a share link's receive started. */
export class ShareCame extends Error {}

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
