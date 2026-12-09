// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What's new's read state: this browser stores the newest entry's ISO date it has shown (localStorage
// `wasmdroid.news-seen`), and the brand row's dot shows while a newer entry exists. Storage is passed in, so a
// refused read or write (Brave shields, a private window) is handled here and tested without a DOM.

export const NEWS_SEEN_KEY = "wasmdroid.news-seen";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The dot shows: the stored value is missing, not a date or older than `newest`. A refused read shows no dot. */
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
	} catch { /* the dot shows again at the next visit */ }
}

/** An ISO day as "9 Dec 2026": a fixed English month list, so every browser shows the same text. */
export function newsDate(iso: string): string {
	const [y, m, d] = iso.split("-");
	return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}
