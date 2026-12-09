// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Where the page's hover box (HelpTip.tsx) goes: centred over its tile, or under it when the room above is short, kept
// inside the window, with its arrow still pointing at the tile's centre. Pure, so a test checks it.

type Box = { left: number; top: number; width: number; height: number };
type Size = { width: number; height: number };

export function helpPlace(target: Box, tip: Size, view: Size, gap = 10, margin = 8): { x: number; y: number; side: "top" | "bottom"; arrowX: number } {
	const side = target.top < tip.height + gap + margin ? "bottom" : "top";
	const y = side === "top" ? target.top - gap - tip.height : target.top + target.height + gap;
	const centre = target.left + target.width / 2;
	const x = Math.max(margin, Math.min(centre - tip.width / 2, view.width - margin - tip.width));
	const arrowX = Math.max(12, Math.min(centre - x, tip.width - 12));
	return { x, y, side, arrowX };
}
