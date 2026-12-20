// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which phone a tab runs: the phone the drawer opened (OPEN_KEY), if no tab runs it; else the newest saved phone of the
// tab's version that this page runs (build and memory) and no tab runs; else, with the pre-v11 phone of another build,
// that phone's update card; else a new phone. The pre-v11 phone is never run here. claimPhone takes the pick's lock, so
// two tabs that start at once never run one phone: the one refused picks again. New phone in a new tab's address
// (newTabHref) asks that tab for a new phone (takeNewTab); the drawer's Open in a new tab's (openHref) names the phone
// in its fragment (takeOpen).

import type { AndroidVersion } from "./android-versions.ts";
import { PHONE_N_KEY, heldNames, tryLock, type Held } from "./phone-locks.ts";
import { isSaved } from "./saved-phone.ts";
import { LEGACY, newPhoneId, phoneLock, type PhoneEntry, type PhoneKey } from "./saved-phones.ts";

/** sessionStorage: the phone id the drawer opened. */
export const OPEN_KEY = "wasmdroid.open";
/** sessionStorage: the saved phone this tab runs, which its reload continues first when the drawer opened none. */
export const TAB_PHONE_KEY = "wasmdroid.tab-phone";

export type TabPick = { kind: "continue"; entry: PhoneEntry } | { kind: "other-build"; entry: PhoneEntry } | { kind: "new" };

/** When a listed phone was saved (ms); -Infinity for one this page cannot read. */
const madeOf = (e: PhoneEntry): number => (isSaved(e.saved) ? Date.parse(e.saved.manifest.made) || -Infinity : -Infinity);

export function pickPhone(o: { phones: readonly PhoneEntry[]; runs: (k: PhoneKey) => boolean; fits: (e: PhoneEntry) => boolean; open: string | null }): TabPick {
	const free = (e: PhoneEntry) => isSaved(e.saved) && !o.runs(e.key);
	const runsHere = (e: PhoneEntry) => e.key.id !== LEGACY && free(e) && o.fits(e);
	const opened = o.open === null ? undefined : o.phones.find((e) => e.key.id === o.open && runsHere(e));
	const newest = o.phones.filter(runsHere).reduce<PhoneEntry | undefined>((a, e) => (a && madeOf(a) >= madeOf(e) ? a : e), undefined);
	const entry = opened ?? newest;
	if (entry) return { kind: "continue", entry };
	const old = o.phones.find((e) => e.key.id === LEGACY && free(e) && !o.fits(e));
	return old ? { kind: "other-build", entry: old } : { kind: "new" };
}

/** A new phone of version `v`: an id no listed phone has (`taken`), and its lock. */
export async function newKey(v: AndroidVersion, locks: LockManager, rand?: Parameters<typeof newPhoneId>[0], taken: readonly string[] = []): Promise<{ key: PhoneKey; held: Held }> {
	for (;;) {
		const key = { v, id: newPhoneId(rand) };
		if (taken.includes(key.id)) continue;
		const held = await tryLock(locks, phoneLock(key));
		if (held) return { key, held };
	}
}

/**
 * The tab's phone (pickPhone, the phones that run from heldNames) and its lock: the pick's, taken with tryLock (one
 * another tab took meanwhile is picked again without it), or for "new" and "other-build" a new id's. The opened phone
 * (`open`: a reload's own, which the page before may still hold) is asked `tries` times, `pauseMs` apart, as the
 * number is. `start`: a new phone at once (Next "start"). `phones`: the version's phones as listed.
 */
export async function claimPhone(o: {
	v: AndroidVersion; locks: LockManager; list: () => Promise<PhoneEntry[]>; fits: (e: PhoneEntry) => boolean; open: string | null; start?: boolean;
	rand?: Parameters<typeof newPhoneId>[0]; tries?: number; pauseMs?: number;
}): Promise<{ pick: TabPick; key: PhoneKey; held: Held; phones: PhoneEntry[] }> {
	const { tries = 5, pauseMs = 250 } = o;
	const running = new Set(await heldNames(o.locks));
	const phones = await o.list();
	const opened = o.start || o.open === null ? undefined : phones.find((e) => e.key.id === o.open && e.key.id !== LEGACY && isSaved(e.saved) && o.fits(e));
	for (let i = 1; opened; i++) {
		const held = await tryLock(o.locks, phoneLock(opened.key));
		if (held) return { pick: { kind: "continue", entry: opened }, key: opened.key, held, phones };
		if (i >= tries) {
			running.add(phoneLock(opened.key));
			break;
		}
		await new Promise((r) => setTimeout(r, pauseMs));
	}
	for (;;) {
		const pick: TabPick = o.start ? { kind: "new" } : pickPhone({ phones, runs: (k) => running.has(phoneLock(k)), fits: o.fits, open: o.open });
		if (pick.kind !== "continue") return { pick, ...await newKey(o.v, o.locks, o.rand, phones.map((e) => e.key.id)), phones };
		const held = await tryLock(o.locks, phoneLock(pick.entry.key));
		if (held) return { pick, key: pick.entry.key, held, phones };
		running.add(phoneLock(pick.entry.key));
	}
}

/** New phone in a new tab's address: version `v` of page `path`, asking for a new phone (takeNewTab). */
export const newTabHref = (path: string, v: AndroidVersion): string => `${path}?android=${v}&new=1`;

/**
 * Whether this load's address asks for a new phone (newTabHref's new=1): read once, taken out of the address bar, and
 * any copy of another tab's number, phone or opened phone dropped from sessionStorage.
 */
export function takeNewTab(g: {
	location: { href: string }; history: { state: unknown; replaceState(state: unknown, unused: string, url: string): void };
	sessionStorage: Pick<Storage, "removeItem">;
}): boolean {
	const url = new URL(g.location.href);
	if (url.searchParams.get("new") !== "1") return false;
	url.searchParams.delete("new");
	g.history.replaceState(g.history.state, "", url.pathname + url.search + url.hash);
	try {
		for (const k of [PHONE_N_KEY, TAB_PHONE_KEY, OPEN_KEY]) g.sessionStorage.removeItem(k);
	} catch { /* no session storage: nothing was copied */ }
	return true;
}

/**
 * The drawer's Open in a new tab: version `v` of page `path`, the phone's id in the fragment (which never reaches a
 * server), read by the new tab once (takeOpen).
 */
export const openHref = (path: string, v: AndroidVersion, id: string): string => `${path}?android=${v}#open=${id}`;

/**
 * The phone this load's address opens (openHref's #open=<id>): read once, taken out of the address bar, any copy of
 * another tab's number, phone or opened phone dropped from sessionStorage, and the id put in OPEN_KEY; else null.
 */
export function takeOpen(g: {
	location: { href: string }; history: { state: unknown; replaceState(state: unknown, unused: string, url: string): void };
	sessionStorage: Pick<Storage, "removeItem" | "setItem">;
}): string | null {
	const url = new URL(g.location.href);
	const id = /^#open=([0-9a-f]{16})$/.exec(url.hash)?.[1];
	if (!id) return null;
	g.history.replaceState(g.history.state, "", url.pathname + url.search);
	try {
		for (const k of [PHONE_N_KEY, TAB_PHONE_KEY, OPEN_KEY]) g.sessionStorage.removeItem(k);
		g.sessionStorage.setItem(OPEN_KEY, id);
	} catch { /* no session storage: the tab picks the newest free phone */ }
	return id;
}

/** A new phone's lock (a loaded or received phone's), from its claim until the tab takes it or the flow lets it go. */
export function phoneClaim(): { keep(h: Held): void; take(): Held; drop(): void } {
	let held: Held | null = null;
	return {
		keep: (h) => { held = h; },
		take() {
			if (!held) throw new Error("no phone was claimed");
			const h = held;
			held = null;
			return h;
		},
		drop() {
			held?.release();
			held = null;
		},
	};
}

/** At the machine's end (`exited`), `release` once every saved-phone task has settled (`idle`). */
export async function releaseAfter(exited: Promise<unknown>, idle: () => Promise<void>, release: () => void): Promise<void> {
	await exited;
	await idle();
	release();
}
