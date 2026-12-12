// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The starfield progress (android.css .cc-starfield): a green fill from the left to `value` (0 to 1), twinkling drifting
// stars and a glowing edge; null: lit across with the edge sweeping, no number; `done`: full and still.
import type { CSSProperties } from "react";
import type { BusyLabel } from "../../android-ui.ts";

/** A number from 0 to 1 for star `i` and draw `k`: the same sky on every render. */
const hash = (i: number, k: number) => {
	const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
	return x - Math.floor(x);
};
/** 16 stars, every fourth a four-point sparkle; places in %, sizes in px, the twinkle (t, d) and the drift (dt, dd) in s. */
const STARS = Array.from({ length: 16 }, (_, i) => {
	const sp = i % 4 === 0, r = (k: number) => hash(i, k);
	return {
		sp,
		style: {
			left: `${(4 + r(1) * 92).toFixed(1)}%`, top: `${(14 + r(2) * 74).toFixed(1)}%`, "--s": `${((sp ? 7 : 2.7) + r(3) * 1.7).toFixed(1)}px`,
			"--t": `${(1.3 + r(4) * 1.3).toFixed(1)}s`, "--d": `${(-r(5) * 2.6).toFixed(1)}s`, "--dt": `${(5.2 + r(6) * 3.8).toFixed(1)}s`, "--dd": `${(-r(7) * 9).toFixed(1)}s`,
		} as CSSProperties,
	};
});

export function Starfield({ value, done }: { value: number | null; done?: boolean }) {
	const p = done || value === null ? 100 : Math.min(1, Math.max(0, value)) * 100;
	return (
		<span className="cc-starfield" aria-hidden="true" data-wait={(value === null && !done) || undefined} data-done={done || undefined}
			style={{ "--p": p.toFixed(2) } as CSSProperties}>
			<span className="cc-starfill" />
			<span className="cc-stars">{STARS.map((s, i) => <i key={i} className={s.sp ? "cc-star cc-star-sp" : "cc-star"} style={s.style} />)}</span>
			<span className="cc-staredge" />
		</span>
	);
}

/** A busy tile's label over its starfield: the words, then the percentage in mono. */
export function StarLabel({ label }: { label: BusyLabel }) {
	return <span className="cc-starlabel">{label.text}{label.pct && <b className="cc-pct">{label.pct}</b>}</span>;
}
