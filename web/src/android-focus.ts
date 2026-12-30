// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Keyboard order, with no DOM: a row of tabs' arrow keys (rovingStep, the bottom panel's tabs), a menu's keys (menuKey,
// the power key's), and a grid panel's Tab order by its rows (readingOrder, tabStep; the component measures the boxes).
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

/**
 * Where an arrow key moves along a row of `n` tabs from `at` (-1: none has the focus): Left and Right wrap, Home and End
 * go to the ends; null for any other key or an empty row.
 */
export function rovingStep(at: number, n: number, key: string): number | null {
	if (n <= 0) return null;
	if (key === "Home") return 0;
	if (key === "End") return n - 1;
	if (key === "ArrowRight") return at < 0 ? 0 : (at + 1) % n;
	if (key === "ArrowLeft") return at < 0 ? n - 1 : (at + n - 1) % n;
	return null;
}

/**
 * What a key does in an open menu: the focus moves to item `to`, the focused item is chosen, the menu closes with the
 * focus on its key, or the menu is left (closed, and the Tab goes on from its key, as from a menu button).
 */
export type MenuKey = { to: number } | "choose" | "close" | "leave" | null;
/**
 * A key in an open menu of `n` items, the focus on item `at` (-1: none, the focus on its key): Down and Up move and
 * wrap, Home and End go to the ends; Enter or Space chooses the focused item; Esc closes it; Tab (and Shift+Tab) leaves
 * it; null: nothing.
 */
export function menuKey(at: number, n: number, key: string): MenuKey {
	if (key === "Escape") return "close";
	if (key === "Tab") return "leave";
	if (key === "Enter" || key === " ") return at < 0 ? null : "choose";
	const along = key === "ArrowDown" ? "ArrowRight" : key === "ArrowUp" ? "ArrowLeft" : key === "Home" || key === "End" ? key : null;
	const to = along === null ? null : rovingStep(at, n, along);
	return to === null ? null : { to };
}
