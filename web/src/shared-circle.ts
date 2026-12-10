// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The circle in the phone's screen while a shared phone arrives (Circle.tsx; its words are wasmdroid-text.ts
// sharedCircleWords), chosen from the receive's stage and the base circle, without a DOM.

import type { ReceiveUi } from "./android-ui.ts";
import type { Circle } from "./wasmdroid-visit.ts";

/** A receive's circle: its stage, with the bytes so far while the parts come in. */
export type SharedCircle = { kind: "joining" } | { kind: "words" } | { kind: "receiving"; n: number; total: number } | { kind: "received" };

/**
 * The circle a receive shows in place of the base circle `c`; null when none runs or it ended, or when its phone is in
 * and `c` is neither ready nor starting (the base circle's download or failure shows then).
 */
export function sharedCircle(c: Circle, receive: ReceiveUi | null): SharedCircle | null {
	switch (receive?.stage) {
		case "joining": return { kind: "joining" };
		case "words": return { kind: "words" };
		case "receiving": return { kind: "receiving", n: receive.n, total: receive.total };
		case "received": return c.kind === "ready" || c.kind === "starting" ? { kind: "received" } : null;
		default: return null;
	}
}
