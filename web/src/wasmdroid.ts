// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// wasmdroid.dev's build of the android page: the site's name and links, what a visit restores and whether the start
// card asks first (siteStart), the boot-fresh link (freshHref), and the hint a failed download of the site's own
// Worker routes gets (limitHintFor): the Worker is on a free plan and stops at its daily limit.

/** The site: its name, contact, the project it is built on, and where its source is (the owner's fork, branch wasmdroid/v1). */
export const SITE = {
	name: "wasmdroid",
	contact: "contact@wasmdroid.dev",
	unkernel: "https://unkernel.dev",
	repo: "https://github.com/pithings/unkernel",
	source: [
		{ label: "the whole source (kernel patches, Android image recipe, this page)", href: "https://github.com/Aditya1404Sal/unkernel/tree/wasmdroid/v1" },
		{ label: "the Android image recipe", href: "https://github.com/Aditya1404Sal/unkernel/tree/wasmdroid/v1/guest/distro/android" },
	],
} as const satisfies {
	name: string; contact: string; unkernel: string; repo: string; source: readonly { label: string; href: string }[];
};

/** The snapshot set a visit restores when the link names none (on this site's origin, served by its Worker). */
export const DEFAULT_SET = "/lineage/set.json";

/**
 * How a visit starts: `restore` is ?restore= if given, else nothing for ?fresh=1 (a fresh boot), else the default
 * set; `card` is whether the start card asks first (?start=1 skips it).
 */
export function siteStart(q: URLSearchParams): { restore: string | null; card: boolean } {
	const restore = q.get("restore") ?? (q.get("fresh") === "1" ? null : DEFAULT_SET);
	return { restore, card: q.get("start") !== "1" };
}

/**
 * The link that boots fresh: this page's URL without ?restore=, with ?fresh=1 (a plain link restores the set here) and
 * ?start=1 (the visitor has pressed Start already, so the start card does not ask again).
 */
export function freshHref(page: URL): string {
	const u = new URL(page);
	u.searchParams.delete("restore");
	u.searchParams.set("fresh", "1");
	u.searchParams.set("start", "1");
	return u.href;
}

export const DAILY_LIMIT_HINT = "wasmdroid runs on a free plan with a daily limit. When the limit is reached, downloads stop until 00:00 UTC. Try again later.";

/** The path prefixes the site's Worker serves: the snapshot set and the image. */
const WORKER_ROUTES = ["/lineage/", "/files/"];

/** DAILY_LIMIT_HINT when `url` (resolved against `page`) is on the page's origin and one of the Worker's routes, else null. */
export function limitHintFor(url: string, page: URL): string | null {
	let u: URL;
	try {
		u = new URL(url, page);
	} catch {
		return null;
	}
	return u.origin === page.origin && WORKER_ROUTES.some((p) => u.pathname.startsWith(p)) ? DAILY_LIMIT_HINT : null;
}

/** limitHintFor for a failure's text: the hint when the text names a path of one of the Worker's routes. */
export function limitHintIn(text: string, page: URL): string | null {
	for (const m of text.matchAll(/(?<![\w.-])\/(?:lineage|files)\/[^\s)"',;]*/g)) {
		const hint = limitHintFor(m[0], page);
		if (hint) return hint;
	}
	return null;
}
