// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A saved phone's name: the made-up ones, the rule a name follows, and names kept apart within a version.

import type { AndroidVersion } from "./android-versions.ts";
import { nameTaken } from "./wasmdroid-text.ts";

export const NAME_WORDS_A: readonly string[] = ["hallowing", "quiet", "mossy", "amber", "misty", "silver", "gentle", "drifting", "golden", "hidden", "mellow", "sunlit", "dewy", "hushed", "still", "frosty", "velvet", "wandering", "rustling", "whispering", "pale", "early", "soft", "calm"];
export const NAME_WORDS_B: readonly string[] = ["woods", "river", "fern", "meadow", "brook", "pine", "willow", "glade", "lake", "cedar", "valley", "hollow", "reed", "stone", "cloud", "grove", "shore", "tide", "birch", "field", "creek", "heath", "moss", "dune"];
export const NAME_MAX = 40;
/** Letters of any script (with their vowel signs), digits, spaces, dashes and underscores. */
export const NAME_OK = /^[\p{L}\p{M}\p{N} _-]{1,40}$/u;

export const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
const isTaken = (name: string, taken: readonly string[]) => taken.some((t) => sameName(t, name));

/** `<a>-<b>-<nn>` (nn 01–99) that is not one of `taken`. */
export function madeUpName(taken: readonly string[], rand: (a: Uint32Array<ArrayBuffer>) => Uint32Array<ArrayBuffer> = (a) => crypto.getRandomValues(a)): string {
	for (;;) {
		const [a = 0, b = 0, n = 0] = rand(new Uint32Array(new ArrayBuffer(12)));
		const name = `${NAME_WORDS_A[a % NAME_WORDS_A.length]}-${NAME_WORDS_B[b % NAME_WORDS_B.length]}-${String((n % 99) + 1).padStart(2, "0")}`;
		if (!isTaken(name, taken)) return name;
	}
}

export function nameProblem(value: string, v: AndroidVersion, taken: readonly string[]): { name: string } | { rule: true } | { taken: string } {
	const name = value.trim();
	if (!NAME_OK.test(name)) return { rule: true };
	return isTaken(name, taken) ? { taken: nameTaken(v) } : { name };
}

/** A file's or a share's name: trimmed and within the rule, else null. */
export function cleanName(x: unknown): string | null {
	if (typeof x !== "string") return null;
	const name = x.trim();
	return NAME_OK.test(name) ? name : null;
}

/** `name`, else name-2, name-3, …, the name cut so the whole fits NAME_MAX. */
export function uniqueName(name: string, taken: readonly string[]): string {
	if (!isTaken(name, taken)) return name;
	for (let n = 2; ; n++) {
		const suffix = `-${n}`;
		const cand = Array.from(name).slice(0, NAME_MAX - suffix.length).join("") + suffix;
		if (!isTaken(cand, taken)) return cand;
	}
}

export const nameForFile = (name: string): string => name.replace(/ /g, "-");
