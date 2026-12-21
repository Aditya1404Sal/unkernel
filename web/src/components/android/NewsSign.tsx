// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The mascot peeking over a button's top edge (wasmdroid-sign.ts): on What's new while there is news (BrandRow.tsx),
// with the newest version in its bubble, and on the sheet's newest card (WhatsNewSheet.tsx), without one. Out of the
// flow and aria-hidden; android.css animates it (it rises once, then winks and blinks) unless motion is reduced.
import { EYES_BLINK, EYES_OPEN, EYES_WINK, HANDS, HEAD, HEAD_W, SIGN_H, SIGN_WALL, bubble, type Art } from "../../wasmdroid-sign.ts";

/** 1.5 CSS px per art pixel, as the brand row's mascot in the narrow column. */
const SCALE = 1.5;
const paths = (art: Art) => art.map(([fill, d]) => <path key={fill} fill={fill} d={d} />);

export function NewsSign({ tag }: { tag: string | null }) {
	const b = tag ? bubble(tag) : null;
	const x = b?.headX ?? 0, w = x + HEAD_W;
	return (
		<svg className="news-sign" viewBox={`0 0 ${w} ${SIGN_H}`} width={w * SCALE} height={SIGN_H * SCALE} shapeRendering="crispEdges"
			aria-hidden="true" focusable="false">
			{b && <g className="news-sign-tag">{paths(b.art)}</g>}
			{/* The head's own viewport ends at the edge, so it rises from behind it. */}
			<svg x={x} width={HEAD_W} height={SIGN_WALL} viewBox={`0 0 ${HEAD_W} ${SIGN_WALL}`} overflow="hidden">
				<g className="news-sign-head">
					{paths(HEAD)}
					<g className="news-eyes-open">{paths(EYES_OPEN)}</g>
					<g className="news-eyes-wink">{paths(EYES_WINK)}</g>
					<g className="news-eyes-blink">{paths(EYES_BLINK)}</g>
				</g>
			</svg>
			<g transform={`translate(${x} 0)`}><g className="news-sign-hands">{paths(HANDS)}</g></g>
		</svg>
	);
}
