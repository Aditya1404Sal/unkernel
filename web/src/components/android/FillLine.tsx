// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A download's or a save's green fill line (bench.css .b-fill): `pct` of its track filled, 0 to 100; null: no number yet,
// a part sweeping; `done`: full. With a `label` it is a progressbar (barAria), else its numbers are in the words beside
// it and it is hidden from screen readers. BusyWords: those words on a busy button.
import type { CSSProperties } from "react";
import { barAria, type BusyLabel } from "../../android-ui.ts";

export function FillLine({ pct, label, done }: { pct: number | null; label?: string; done?: boolean }) {
	const aria = label === undefined ? { "aria-hidden": true } : barAria(label, pct === null ? null : pct / 100, done);
	const p = done ? 100 : Math.max(0, Math.min(100, pct ?? 0));
	return (
		<span className="b-fill" {...aria} data-wait={(pct === null && !done) || undefined} style={{ "--p": p } as CSSProperties}><i /></span>
	);
}

/** A busy button's words, then the percentage in mono. */
export function BusyWords({ label }: { label: BusyLabel }) {
	return <span className="cc-busylabel">{label.text}{label.pct && <b className="cc-pct">{label.pct}</b>}</span>;
}
