// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The What's new sign's pixel art (NewsSign.tsx), in art pixels: the mascot's head (assets/wasmdroid-mascot.svg, its
// rows 1-15, cut at the mouth) with its eyes apart (open, the wink of the v11 card, a blink), two hands on the button's
// edge (y 15), and the bubble beside it with the tag in the card's 5 x 7 font. Each part is a list of [colour, path].

export type Art = ReadonlyArray<readonly [fill: string, d: string]>;

/** The sign's height; the button's edge, under the head; the head's width. */
export const SIGN_H = 17, SIGN_WALL = 15, HEAD_W = 37;
/** 1.5 CSS px per art pixel, as the brand row's mascot in the narrow column. */
export const SIGN_SCALE = 1.5;

export const HEAD: Art = [
	["#0b3f3b", "M10 0h1v1h-1zM26 0h1v1h-1zM9 1h1v1h-1zM11 1h1v1h-1zM25 1h1v1h-1zM27 1h1v1h-1zM8 2h1v1h-1zM12 2h1v1h-1zM24 2h1v1h-1zM28 2h1v1h-1zM9 3h1v1h-1zM11 3h1v1h-1zM25 3h1v1h-1zM27 3h1v1h-1zM10 4h1v1h-1zM12 4h1v1h-1zM24 4h1v1h-1zM26 4h1v1h-1zM10 5h17v1h-17zM8 6h2v1h-2zM27 6h2v1h-2zM7 7h1v1h-1zM29 7h1v1h-1zM6 8h1v1h-1zM30 8h1v1h-1zM6 9h1v1h-1zM30 9h1v1h-1zM5 10h1v1h-1zM31 10h1v1h-1zM5 11h1v1h-1zM31 11h1v1h-1zM5 12h1v1h-1zM31 12h1v1h-1zM5 13h1v1h-1zM31 13h1v1h-1zM5 14h1v1h-1zM31 14h1v1h-1z"],
	["#7ff3ff", "M10 1h1v1h-1zM26 1h1v1h-1zM9 2h3v1h-3zM25 2h3v1h-3zM10 3h1v1h-1zM26 3h1v1h-1z"],
	["#a3f8e4", "M10 6h16v1h-16zM8 7h2v1h-2zM27 7h1v1h-1zM7 8h1v1h-1zM7 9h1v1h-1zM6 10h1v1h-1zM6 11h1v1h-1zM6 12h1v1h-1zM6 13h1v1h-1zM6 14h1v1h-1z"],
	["#14b394", "M26 6h1v1h-1zM28 7h1v1h-1zM29 8h1v1h-1zM29 9h1v1h-1zM30 10h1v1h-1zM30 11h1v1h-1zM30 12h1v1h-1zM30 13h1v1h-1zM30 14h1v1h-1z"],
	["#2ee6c0", "M10 7h17v1h-17zM8 8h21v1h-21zM8 9h21v1h-21zM7 10h23v1h-23zM7 11h23v1h-23zM7 12h23v1h-23zM7 13h3v1h-3zM12 13h4v1h-4zM17 13h3v1h-3zM21 13h4v1h-4zM27 13h3v1h-3zM7 14h10v1h-10zM20 14h10v1h-10z"],
	["#ff9bb8", "M10 13h2v1h-2zM25 13h2v1h-2z"],
	["#0c2626", "M16 13h1v1h-1zM20 13h1v1h-1zM17 14h3v1h-3z"],
];
export const EYES_OPEN: Art = [
	["#ffffff", "M13 9h1v1h-1zM22 9h1v1h-1z"],
	["#0c2626", "M14 9h1v1h-1zM23 9h1v1h-1zM13 10h2v1h-2zM22 10h2v1h-2zM13 11h2v1h-2zM22 11h2v1h-2z"],
];
export const EYES_WINK: Art = [
	["#0c2626", "M13 10h2v1h-2zM22 10h2v1h-2zM12 11h1v1h-1zM15 11h1v1h-1zM22 11h2v1h-2zM23 9h1v1h-1z"],
	["#ffffff", "M22 9h1v1h-1z"],
];
export const EYES_BLINK: Art = [
	["#0c2626", "M13 11h2v1h-2zM22 11h2v1h-2z"],
];
export const HANDS: Art = [
	["#0b3f3b", "M1 13h3v1h-3zM33 13h3v1h-3zM0 14h1v1h-1zM4 14h1v1h-1zM32 14h1v1h-1zM36 14h1v1h-1zM0 15h1v1h-1zM4 15h1v1h-1zM32 15h1v1h-1zM36 15h1v1h-1zM1 16h3v1h-3zM33 16h3v1h-3z"],
	["#a3f8e4", "M1 14h2v1h-2zM33 14h2v1h-2z"],
	["#2ee6c0", "M3 14h1v1h-1zM35 14h1v1h-1zM1 15h3v1h-3zM33 15h3v1h-3z"],
];

/** The tag's letters, 5 x 7, as the v11 card draws them. */
export const GLYPHS: Readonly<Record<string, string>> = {
	V: "#...#|#...#|#...#|#...#|#...#|.#.#.|..#..", N: "#...#|##..#|#.#.#|#..##|#...#|#...#|#...#",
	E: "#####|#....|#....|####.|#....|#....|#####", W: "#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#",
	".": ".....|.....|.....|.....|.....|.....|..#..",
	"0": ".###.|#...#|#..##|#.#.#|##..#|#...#|.###.", "1": "..#..|.##..|..#..|..#..|..#..|..#..|.###.",
	"2": ".###.|#...#|....#|...#.|..#..|.#...|#####", "3": "####.|....#|....#|.###.|....#|....#|####.",
	"4": "...#.|..##.|.#.#.|#..#.|#####|...#.|...#.", "5": "#####|#....|####.|....#|....#|#...#|.###.",
	"6": "..##.|.#...|#....|####.|#...#|#...#|.###.", "7": "#####|....#|...#.|..#..|.#...|.#...|.#...",
	"8": ".###.|#...#|#...#|.###.|#...#|#...#|.###.", "9": ".###.|#...#|#...#|.####|....#|...#.|.##..",
};

const run = (x: number, y: number, w: number) => `M${x} ${y}h${w}v1h-${w}z`;

/**
 * The bubble for `tag` (the letters GLYPHS has), its tail pointing right at the head: the head's x (one past the tail)
 * and its paths, the outline, the fill, the shade under the text and the text.
 */
export function bubble(tag: string): { headX: number; art: Art } {
	const glyphs = [...tag].flatMap((c) => (GLYPHS[c] ? [GLYPHS[c]!.split("|")] : []));
	const bw = Math.max(glyphs.length * 6 - 1, 1) + 6;
	const tail = (y: number) => y >= 5 && y <= 7;
	let line = run(1, 0, bw - 2) + run(1, 12, bw - 2) + run(bw, 5, 1) + run(bw + 1, 6, 1) + run(bw, 7, 1);
	let fill = run(bw, 6, 1), text = "";
	for (let y = 1; y <= 11; y++) {
		line += run(0, y, 1) + (tail(y) ? "" : run(bw - 1, y, 1));
		if (y <= 10) fill += run(1, y, tail(y) ? bw - 1 : bw - 2);
	}
	glyphs.forEach((g, k) => g.forEach((r, y) => [...r].forEach((c, x) => { if (c === "#") text += run(3 + k * 6 + x, 3 + y, 1); })));
	return { headX: bw + 1, art: [["#1e1546", line], ["#654ff0", fill], ["#4b38cf", run(1, 11, bw - 2)], ["#ffffff", text]] };
}

/** The sign's drawn width in CSS px, the head's and, with a tag, its bubble's: the room it takes beside its button. */
export function signWidth(tag: string | null): number {
	return ((tag ? bubble(tag).headX : 0) + HEAD_W) * SIGN_SCALE;
}
