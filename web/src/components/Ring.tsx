// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Copyright (C) 2026 Aditya Salunkhe
// The boot ring (BootIndicator.tsx's, and a page outside the desktop's: the
// android page's top bar): a faint track and an arc in the text's colour.
// Its rules are in style.css (index.html keeps a copy for the first paint).
import type { CSSProperties } from "react";

/**
 * The ring: a faint track and an arc filled clockwise from the top to p (0 to 1), in the text's colour. A negative p
 * (no progress to show) draws a short arc that turns (data-spin).
 */
export function Ring({ p }: { p: number }) {
	return (
		<svg className="tb-boot-ring" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" data-spin={p < 0 || undefined} style={{ "--p": p } as CSSProperties}>
			<circle cx="8" cy="8" r="6" strokeWidth="2" className="tb-boot-track" />
			<circle cx="8" cy="8" r="6" strokeWidth="2" pathLength="100" transform="rotate(-90 8 8)" className="tb-boot-arc" />
		</svg>
	);
}
