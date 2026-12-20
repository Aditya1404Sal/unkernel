// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which phone a tab runs: the phone the drawer opened (OPEN_KEY), if no tab runs it; else the newest saved phone of the
// tab's version that this page runs (build and memory) and no tab runs; else, with the pre-v11 phone of another build,
// that phone's update card; else a new phone. The pre-v11 phone is never run here. claimPhone takes the pick's lock, so
// two tabs that start at once never run one phone: the one refused picks again.

import type { AndroidVersion } from "./android-versions.ts";
import { PHONE_N_KEY, heldNames, tryLock, type Held } from "./phone-locks.ts";
import { isSaved } from "./saved-phone.ts";
import { NEXT_KEY } from "./wasmdroid-delete.ts";
import { LEGACY, newPhoneId, phoneLock, type PhoneEntry, type PhoneKey } from "./saved-phones.ts";

/** sessionStorage: the phone id the drawer opened (a tab window.open makes gets a copy). */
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
 * another tab took meanwhile is picked again without it), or for "new" and "other-build" a new id's. `start`: a new
 * phone at once (Next "start"). `phones`: the version's phones as listed.
 */
export async function claimPhone(o: {
	v: AndroidVersion; locks: LockManager; list: () => Promise<PhoneEntry[]>; fits: (e: PhoneEntry) => boolean; open: string | null; start?: boolean;
	rand?: Parameters<typeof newPhoneId>[0];
}): Promise<{ pick: TabPick; key: PhoneKey; held: Held; phones: PhoneEntry[] }> {
	const running = new Set(await heldNames(o.locks));
	const phones = await o.list();
	for (;;) {
		const pick: TabPick = o.start ? { kind: "new" } : pickPhone({ phones, runs: (k) => running.has(phoneLock(k)), fits: o.fits, open: o.open });
		if (pick.kind !== "continue") return { pick, ...await newKey(o.v, o.locks, o.rand, phones.map((e) => e.key.id)), phones };
		const held = await tryLock(o.locks, phoneLock(pick.entry.key));
		if (held) return { pick, key: pick.entry.key, held, phones };
		running.add(phoneLock(pick.entry.key));
	}
}

/**
 * Opens `url` in a new tab that starts a new phone at once. window.open hands the new tab a copy of sessionStorage, so
 * the tab's own number and phone are taken out for the call (else the copy asks for them) and put back, and Next
 * "start" stays in the copy only.
 */
export function openPhoneTab(session: Pick<Storage, "getItem" | "setItem" | "removeItem">, open: () => void): void {
	const kept = [PHONE_N_KEY, TAB_PHONE_KEY].map((k) => [k, session.getItem(k)] as const);
	for (const [k] of kept) session.removeItem(k);
	session.setItem(NEXT_KEY, "start");
	try {
		open();
	} finally {
		session.removeItem(NEXT_KEY);
		for (const [k, v] of kept) if (v !== null) session.setItem(k, v);
	}
}
