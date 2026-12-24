// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The AI panel's set-up mark: this browser stores "1" (localStorage `wasmdroid.ai-set-up`) once an AI has connected, and
// step 1 then shows closed. Storage is passed in, so a refused read or write (a private window, storage blocked) is
// handled here and tested without a DOM.

export const AI_SETUP_KEY = "wasmdroid.ai-set-up";

/** An AI has connected before: the stored value is "1". A refused read reads as not set. */
export function setUpSeen(get: (key: string) => string | null): boolean {
	try {
		return get(AI_SETUP_KEY) === "1";
	} catch {
		return false;
	}
}

/** Stores the mark; a refused write changes nothing (step 1 stays open at the next visit). */
export function markSetUp(set: (key: string, value: string) => void): void {
	try {
		set(AI_SETUP_KEY, "1");
	} catch { /* step 1 stays open */ }
}
