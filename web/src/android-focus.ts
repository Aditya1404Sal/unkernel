// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A grid panel's Tab order (no part uses it since the workbench frame). Its two groups' boxes are `display: contents`, so the page's
// own order (and CSS reading-flow, which orders each box apart) runs one group after the other; Tab follows the
// panel's rows instead. Pure order, no DOM: the component measures the boxes.
export type Box = { top: number; bottom: number; left: number };

/**
 * The indices of `boxes` (each focusable's grid item, in page order) in reading order: rows from the top, a box joining
 * the row while it starts above the row's highest bottom (2 px of slack), left to right in a row, and page order within
 * one grid item.
 */
export function readingOrder(boxes: readonly Box[]): number[] {
	const idx = boxes.map((_, i) => i).sort((a, b) => boxes[a]!.top - boxes[b]!.top || boxes[a]!.left - boxes[b]!.left || a - b);
	const rows: number[][] = [];
	let bottom = Number.NEGATIVE_INFINITY;
	for (const i of idx) {
		const b = boxes[i]!;
		if (rows.length > 0 && b.top < bottom - 2) {
			rows.at(-1)!.push(i);
			bottom = Math.min(bottom, b.bottom);
		} else {
			rows.push([i]);
			bottom = b.bottom;
		}
	}
	return rows.flatMap((r) => r.sort((a, b) => boxes[a]!.left - boxes[b]!.left || a - b));
}

/**
 * Where Tab (`back`: Shift+Tab) goes from position `at` of the reading order of `n` elements: the next one, or, past
 * either end, "out": the page's own order goes on from the panel's last (first) element in page order.
 */
export function tabStep(at: number, n: number, back: boolean): number | "out" {
	const to = at + (back ? -1 : 1);
	return to < 0 || to >= n ? "out" : to;
}
