// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The start block in the phone's screen while a shared phone arrives (StartBlock.tsx; its words are wasmdroid-text.ts
// sharedCircleWords), chosen from the receive's stage, without a DOM.

import type { ReceiveUi } from "./android-ui.ts";

/** A receive's circle: its stage, with the bytes so far while the parts come in. */
export type SharedCircle = { kind: "joining" } | { kind: "words" } | { kind: "receiving"; n: number; total: number };

/** The circle a receive shows in place of the base circle; null when none runs or it ended (its phone in, or not). */
export function sharedCircle(receive: ReceiveUi | null): SharedCircle | null {
	switch (receive?.stage) {
		case "joining": return { kind: "joining" };
		case "words": return { kind: "words" };
		case "receiving": return { kind: "receiving", n: receive.n, total: receive.total };
		default: return null;
	}
}
