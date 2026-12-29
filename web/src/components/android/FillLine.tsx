// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A download's green fill line (bench.css .b-fill): `pct` of its track filled, 0 to 100. Its numbers are in the words
// beside it, so the line itself is hidden from screen readers.
import type { CSSProperties } from "react";

export function FillLine({ pct }: { pct: number }) {
	return (
		<span className="b-fill" aria-hidden="true" style={{ "--p": Math.max(0, Math.min(100, pct)) } as CSSProperties}><i /></span>
	);
}
