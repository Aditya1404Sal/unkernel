// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What's new's read state: this browser stores the newest entry's ISO date it has shown (localStorage
// `wasmdroid.news-seen`), and the brand row's sign shows while a newer entry exists. Storage is passed in, so a
// refused read or write (Brave shields, a private window) is handled here and tested without a DOM. And the sheet's
// parts: the sign's name and tag, the release cards and the Earlier group, a line's subject.
import { newsSignLabel, type NewsEntry } from "./wasmdroid-text.ts";

export const NEWS_SEEN_KEY = "wasmdroid.news-seen";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The sign shows: the stored value is missing, not a date or older than `newest`. A refused read shows none. */
export function hasNews(get: () => string | null, newest: string): boolean {
	try {
		const seen = get();
		return seen === null || !/^\d{4}-\d{2}-\d{2}$/.test(seen) || seen < newest;
	} catch {
		return false;
	}
}

/** Stores `newest` as read unless a newer date is stored (an older release's page never lowers it); a refused read or write changes nothing. */
export function markNewsSeen(get: () => string | null, set: (key: string, value: string) => void, newest: string): void {
	try {
		const seen = get();
		if (seen !== null && /^\d{4}-\d{2}-\d{2}$/.test(seen) && seen >= newest) return;
		set(NEWS_SEEN_KEY, newest);
	} catch { /* the sign shows again at the next visit */ }
}

/** An ISO day as "9 Dec 2026": a fixed English month list, so every browser shows the same text. */
export function newsDate(iso: string): string {
	const [y, m, d] = iso.split("-");
	return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

/** The sign while there is news: the button's name and the bubble's tag (the newest entry's version, else NEW); else null. */
export function newsSign(news: boolean, newest: NewsEntry): { label: string; tag: string } | null {
	if (!news) return null;
	return { label: newsSignLabel(newest.version), tag: newest.version?.toUpperCase() ?? "NEW" };
}

/** The sheet's cards (the entries with a version, and the newest always) and Earlier (the other entries), newest first. */
export function splitNews(entries: readonly NewsEntry[]): { cards: NewsEntry[]; earlier: NewsEntry[] } {
	const cards = entries.filter((e, i) => i === 0 || e.version);
	return { cards, earlier: entries.filter((e) => !cards.includes(e)) };
}

/** A line's subject, before its first ": " (shown bold), and the rest; a line without one is all rest. */
export function newsLede(line: string): [subject: string, rest: string] {
	const i = line.indexOf(": ");
	return i > 0 && i < 70 ? [line.slice(0, i), line.slice(i)] : ["", line];
}

/** Earlier's span: its oldest and its newest day. */
export const newsRange = (entries: readonly NewsEntry[]) =>
	entries.length ? `${newsDate(entries.at(-1)!.date)} – ${newsDate(entries[0]!.date)}` : "";
