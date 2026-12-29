// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What Settings' search finds (SettingsPanel.tsx).

/** The words of `text`, lower case and without accents. */
const wordsOf = (text: string): string[] => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Whether every word of `q` starts a word of `words`; a query without words matches. */
export function settingsMatch(q: string, words: string): boolean {
	const has = wordsOf(words);
	return wordsOf(q).every((w) => has.some((x) => x.startsWith(w)));
}
