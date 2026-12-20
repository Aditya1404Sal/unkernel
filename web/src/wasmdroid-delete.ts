// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What wasmdroid's Delete and Start-again do around a reload: the flag the next load takes, what that load starts
// with it (autoStart), the outcome of a delete, and the removal of what the page keeps in the browser for a version
// (and, with the full Delete, of the page's other versions' downloads and data disks).

import { savedPhone, savesOf } from "./saved-phone.ts";
import { deleteAll } from "./wasmdroid-store.ts";
import { dataDiskStored, resetDataDisk } from "../../js/web/disk.ts";
import { opfsBlocker } from "../../js/web/opfs.ts";
import { CPUS_KEY, type Disk } from "./android-manifest.ts";
import { ANDROID_KEY, ANDROID_VERSIONS, VERSIONS, lockOf, storeLockOf, type AndroidVersion } from "./android-versions.ts";
import { THEME_KEY } from "./android-theme.ts";
import { NEWS_SEEN_KEY } from "./wasmdroid-news.ts";
import { START_MARK } from "./wasmdroid-report.ts";
import { RES_KEY } from "./wasmdroid.ts";
import { RELAY_KEY } from "./wasmdroid-relay.ts";

export const NEXT_KEY = "wasmdroid.next";
/**
 * What the next load does: "delete" removes everything the page keeps, the saved phone too (the circle's Delete);
 * "delete-download" keeps the saved phone and its Theme, CPUs, screen, read news and relay (Advanced's Delete download); "start" starts a new phone at once (a
 * change of the CPUs or the screen, or the update card's Start a new phone on another release's page); "restart" is
 * Restart Android's, which never picks for the visitor (autoStart); "continue" continues the saved phone at once (the
 * update card's Continue on its release's page).
 */
export type Next = "delete" | "delete-download" | "start" | "restart" | "continue";
const NEXTS: readonly string[] = ["delete", "delete-download", "start", "restart", "continue"] satisfies Next[];

/** The flag the last page left (sessionStorage), removed on read; null where there is none or the browser refuses. */
export function takeNext(s: Pick<Storage, "getItem" | "removeItem">): Next | null {
	try {
		const v = s.getItem(NEXT_KEY);
		s.removeItem(NEXT_KEY);
		return v !== null && NEXTS.includes(v) ? (v as Next) : null;
	} catch {
		return null;
	}
}

/**
 * How a load starts, given its flag (`next`), its query (`q`: ?start=1 presses Start) and whether the browser has a
 * saved phone this page continues (`saved`): "new" starts a new phone at once, "card" shows the welcome card and waits
 * (with a save, only a CPU or screen change starts by itself), "continue" shows it and continues the save at once (the
 * visitor pressed Continue on another release's page), "none" waits for Start.
 */
export function autoStart(next: Next | null, q: URLSearchParams, saved: boolean): "new" | "card" | "continue" | "none" {
	if (next === "start") return "new";
	if (next === "continue") return saved ? "continue" : "none";
	if (next === "restart" || q.get("start") === "1") return saved ? "card" : "new";
	return saved ? "card" : "none";
}

/** Leaves `next` for the next load and reloads; false, with no reload, where the flag cannot be stored. */
export function reloadFor(next: Next, session: Pick<Storage, "setItem">, local: Pick<Storage, "removeItem">, reload: () => void): boolean {
	try {
		session.setItem(NEXT_KEY, next);
	} catch {
		return false;
	}
	try {
		local.removeItem(START_MARK);
	} catch {
		// a refused removal leaves the mark; the reload still goes ahead
	}
	reload();
	return true;
}

/** What the page keeps for the visitor: the screen, the CPUs, the Theme, the read news, the relay and the Android version. Delete download keeps them while a saved phone stays. */
export const CHOICE_KEYS: readonly string[] = [RES_KEY, CPUS_KEY, THEME_KEY, NEWS_SEEN_KEY, RELAY_KEY, ANDROID_KEY];

/** The localStorage keys a delete clears: the choices and the start mark, or with Delete download the start mark only. */
export function clearedKeys(saved: boolean): readonly string[] {
	return saved ? [...CHOICE_KEYS, START_MARK] : [START_MARK];
}

/** Removes the visitor's choices (Delete download with no saved phone left: nothing stays in the browser). */
export function forgetChoices(local: Pick<Storage, "removeItem">): void {
	for (const k of CHOICE_KEYS) {
		try {
			local.removeItem(k);
		} catch {
			// a refused removal leaves that key
		}
	}
}

export type DeleteOutcome = { kind: "deleted" } | { kind: "other-tab" } | { kind: "failed"; why: string };

/** A held lock with a removal is deleted or failed; another tab's lock deletes nothing. */
export function deletePathOutcome(lock: "held" | "refused", removal: { ok: true } | { ok: false; why: string } | null): DeleteOutcome {
	if (lock === "refused") return { kind: "other-tab" };
	if (removal?.ok) return { kind: "deleted" };
	return { kind: "failed", why: removal?.why ?? "no removal" };
}

/** Runs `f` under version `v`'s store lock, taken exclusively when free; "held" (f not run) while a newer page's tab runs a phone of `v`. Without Web Locks, at once. */
export async function storeFree<T>(locks: Pick<LockManager, "request"> | undefined, v: AndroidVersion, f: () => Promise<T>): Promise<T | "held"> {
	if (!locks) return f();
	return locks.request(storeLockOf(v), { mode: "exclusive", ifAvailable: true }, async (l) => (l ? f() : "held" as const));
}

/**
 * Removes version `android`'s stored files, data disk and start mark, with `saved` its saved phone first and, unless another
 * version keeps one (`othersSaved`), the choices; other versions' files stay. The caller holds its lock. Gives "held" when
 * a newer page's tab holds the version's store, whose files then stay. `seams`: for the tests.
 */
export async function deleteStored(local: Pick<Storage, "removeItem">, o: { saved: boolean; android: AndroidVersion; othersSaved: boolean },
	seams: { root?: FileSystemDirectoryHandle; resetDisk?: (d: Disk) => Promise<void>; locks?: Pick<LockManager, "request"> } = {}): Promise<"held" | null> {
	if (o.saved) await savedPhone(o.android).remove(seams.root);
	const files = await storeFree(seams.locks ?? globalThis.navigator?.locks, o.android, () => deleteAll(o.android, seams.root));
	await (seams.resetDisk ?? resetDataDisk)({ ...VERSIONS[o.android].disk });
	const saved = o.saved && !o.othersSaved;
	for (const k of clearedKeys(saved)) {
		try {
			local.removeItem(k);
		} catch {
			// a refused removal leaves that key
		}
	}
	return files === "held" ? "held" : null;
}

/** What the full Delete leaves of the other versions: their saved phones (`stays`), and the served ones another tab runs (`skipped`: all their files stay). */
export interface OthersLeft { stays: AndroidVersion[]; skipped: AndroidVersion[] }

/** deleteOthers' lock: runs `f` under version `o`'s one-tab lock (lockOf) when no tab holds it, else gives false; with no Web Locks (`locks` undefined), at once. */
export const lockIfFree = (locks: Pick<LockManager, "request"> | undefined) => async (o: AndroidVersion, f: () => Promise<void>): Promise<boolean> => {
	if (!locks) {
		await f();
		return true;
	}
	return locks.request(lockOf(o), { ifAvailable: true }, async (l) => {
		if (!l) return false;
		return (await storeFree(locks, o, f)) !== "held";
	});
};

/**
 * A data disk reset (`reset`, for the tests) wherever its database is kept or may be (dataDiskStored: not false), a
 * reset cut off after its marker too; a version never run gets no new database.
 */
export async function resetKept(d: Disk, reset: (d: Disk) => Promise<void> = resetDataDisk): Promise<void> {
	if ((await dataDiskStored({ ...d })) !== false) await reset({ ...d });
}

/** Whether version `o`'s store folder holds anything (nothing is made where it is missing). */
async function storeKeeps(o: AndroidVersion, root?: FileSystemDirectoryHandle): Promise<boolean> {
	if (!root && opfsBlocker()) return false;
	try {
		const dir = await (root ?? await navigator.storage.getDirectory()).getDirectoryHandle(VERSIONS[o].storeDir);
		for await (const _ of (dir as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }).keys()) return true;
	} catch {
		// no folder, or one that cannot be read: nothing to name
	}
	return false;
}

/**
 * Whether a version other than `v` keeps anything in this browser (Delete download's words): a saved phone (read or
 * not), a store folder that holds files, or a data disk's database IndexedDB surely lists (dataDiskStored: true; a
 * browser that cannot list them claims nothing). `seams`: for the tests.
 */
export async function othersKeep(v: AndroidVersion, seams: { root?: FileSystemDirectoryHandle; stored?: (d: Disk) => Promise<boolean | undefined> } = {}): Promise<boolean> {
	if ((await savesOf(v, ANDROID_VERSIONS, { root: seams.root })).length) return true;
	for (const o of ANDROID_VERSIONS) {
		if (o === v) continue;
		if (await storeKeeps(o, seams.root)) return true;
		if ((await (seams.stored ?? dataDiskStored)({ ...VERSIONS[o].disk })) === true) return true;
	}
	return false;
}

/**
 * The full Delete's part for the page's other served versions (`served`; `v`, the visit's, is deleteStored's): each
 * one's downloads and data disk go under its own lock (`lock` gives false, and that version is skipped, when another
 * tab runs it); every saved phone stays. A page that serves one version does nothing more. `seams`: for the tests.
 */
export async function deleteOthers(v: AndroidVersion, served: readonly AndroidVersion[], lock: (o: AndroidVersion, f: () => Promise<void>) => Promise<boolean>,
	seams: { root?: FileSystemDirectoryHandle; resetDisk?: (d: Disk) => Promise<void> } = {}): Promise<OthersLeft> {
	const left: OthersLeft = { stays: [], skipped: [] };
	if (served.length < 2) return left;
	for (const o of served) {
		if (o === v) continue;
		const done = await lock(o, async () => {
			await deleteAll(o, seams.root);
			await (seams.resetDisk ?? resetKept)({ ...VERSIONS[o].disk });
		});
		if (!done) left.skipped.push(o);
	}
	left.stays = (await savesOf(v, ANDROID_VERSIONS, { root: seams.root })).filter((o) => !left.skipped.includes(o));
	return left;
}
