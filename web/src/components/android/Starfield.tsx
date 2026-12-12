// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The starfield progress (android.css .cc-starfield): a green fill from the left to `value` (0 to 1), twinkling drifting
// stars and a glowing edge; null: lit across with the edge sweeping, no number; `done`: full and still. With a `label`
// it is a progressbar (barAria); without one (a busy tile's, whose words give the share) hidden from screen readers.
// The stars are always hidden. StarSky: the same stars over the Start disc, Continue my phone and the loading ring's arc
// (.cc-sky).
import type { CSSProperties } from "react";
import { barAria, type BusyLabel } from "../../android-ui.ts";

/** A number from 0 to 1 for star `i` and draw `k`: the same sky on every render. */
const hash = (i: number, k: number) => {
	const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
	return x - Math.floor(x);
};
type Star = { sp: boolean; style: CSSProperties };
type Range = readonly [number, number];
/** Star `i` at `left`, `top`: its size in px, the twinkle (t, d) and the drift (dt from drift[0] to their sum, dd) in s. */
const star = (i: number, sp: boolean, left: string, top: string, size: number, drift: Range): Star => {
	const r = (k: number) => hash(i, k);
	return {
		sp,
		style: {
			left, top, "--s": `${size.toFixed(1)}px`, "--t": `${(1.3 + r(4) * 1.3).toFixed(1)}s`, "--d": `${(-r(5) * 2.6).toFixed(1)}s`,
			"--dt": `${(drift[0] + r(6) * drift[1]).toFixed(1)}s`, "--dd": `${(-r(7) * (drift[0] + drift[1])).toFixed(1)}s`,
		} as CSSProperties,
	};
};
/** 16 stars, every fourth a four-point sparkle; places in %. */
const STARS = Array.from({ length: 16 }, (_, i) => {
	const sp = i % 4 === 0, r = (k: number) => hash(i, k);
	return star(i, sp, `${(4 + r(1) * 92).toFixed(1)}%`, `${(14 + r(2) * 74).toFixed(1)}%`, (sp ? 7 : 2.7) + r(3) * 1.7, [5.2, 3.8]);
});
/** `n` stars in horizontal bands (top %, off the words), within `circle` % of the middle if given; sizes from `dot` and `spark`. */
const field = (n: number, seed: number, bands: Range[], dot: Range, spark: Range, drift: Range, circle?: number): Star[] => {
	const out: Star[] = [];
	for (let i = 0; out.length < n && i < n * 8; i++) {
		const id = seed + i, r = (k: number) => hash(id, k), sp = out.length % 4 === 0;
		const left = 4 + r(1) * 92, [b0, b1] = bands[Math.floor(r(2) * bands.length)]!, top = b0 + r(8) * (b1 - b0);
		if (circle && Math.hypot(left - 50, top - 50) > circle) continue;
		out.push(star(id, sp, `${left.toFixed(1)}%`, `${top.toFixed(1)}%`, sp ? spark[0] + r(3) * spark[1] : dot[0] + r(3) * dot[1], drift));
	}
	return out;
};
/** `n` stars round a ring, from `r0` to `r1` % of its width from the middle, evenly spread. */
const band = (n: number, seed: number, r0: number, r1: number, dot: Range, spark: Range): Star[] => Array.from({ length: n }, (_, i) => {
	const id = seed + i, r = (k: number) => hash(id, k), sp = i % 4 === 0;
	const a = ((i + (r(1) - 0.5) * 0.8) / n) * 2 * Math.PI, rad = sp ? (r0 + r1) / 2 : r0 + r(2) * (r1 - r0);
	const size = sp ? spark[0] + r(3) * spark[1] : dot[0] + r(3) * dot[1];
	return star(id, sp, `${(50 + rad * Math.sin(a)).toFixed(2)}%`, `${(50 - rad * Math.cos(a)).toFixed(2)}%`, size, [6, 3]);
});
const SKIES = {
	// The Start disc: the tiles' sizes and a slower drift, above and below the word.
	disc: field(18, 1, [[14, 36], [64, 88]], [2.7, 1.7], [7, 1.7], [9, 5], 45),
	// Continue my phone: smaller stars, above and below the words.
	button: field(14, 70, [[12, 30], [70, 90]], [1.6, 1], [4.2, 1], [5.2, 3.8]),
	// The ring's band is 42 to 50 % of its width from the middle; the stars stay inside it.
	ring: band(30, 100, 43.4, 48.4, [1.6, 1], [4.8, 1]),
};
const stars = (list: Star[]) => list.map((s, i) => <i key={i} className={s.sp ? "cc-star cc-star-sp" : "cc-star"} style={s.style} />);

export function Starfield({ value, done, label }: { value: number | null; done?: boolean; label?: string }) {
	const p = done || value === null ? 100 : Math.min(1, Math.max(0, value)) * 100;
	const aria = label === undefined ? { "aria-hidden": true } : barAria(label, value, done);
	return (
		<span className="cc-starfield" {...aria} data-wait={(value === null && !done) || undefined} data-done={done || undefined}
			style={{ "--p": p.toFixed(2) } as CSSProperties}>
			<span className="cc-starfill" aria-hidden="true" />
			<span className="cc-stars" aria-hidden="true">{stars(STARS)}</span>
			<span className="cc-staredge" aria-hidden="true" />
		</span>
	);
}

/** The stars over a starlight control, under its words. */
export function StarSky({ sky }: { sky: keyof typeof SKIES }) {
	return <i className="cc-sky" data-sky={sky} aria-hidden="true">{stars(SKIES[sky])}</i>;
}

/** A busy tile's label over its starfield: the words, then the percentage in mono. */
export function StarLabel({ label }: { label: BusyLabel }) {
	return <span className="cc-starlabel">{label.text}{label.pct && <b className="cc-pct">{label.pct}</b>}</span>;
}
