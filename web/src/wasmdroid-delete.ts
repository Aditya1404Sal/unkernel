// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What wasmdroid's Delete and Start-again do around a reload: the flag the next load takes, what that load starts
// with it (autoStart), and the removal of what the page keeps in the browser for a version (and, with the full Delete,
// of the page's other versions' downloads and data disks). Several tabs may run phones: a removal takes only what no
// tab runs, each saved phone under its own lock and the stored files under the store's and /v10/'s one-tab lock.

import { isSaved, savedPhone, type Saved, type Unreadable } from "./saved-phone.ts";
import { LEGACY, listPhones, phoneIds, phoneLock, phoneSlot, removePhone, type PhoneKey } from "./saved-phones.ts";
import { deleteAll } from "./wasmdroid-store.ts";
import { dataDiskStored, resetDataDisk } from "../../js/web/disk.ts";
import { opfsBlocker } from "../../js/web/opfs.ts";
import { CPUS_KEY, type Disk } from "./android-manifest.ts";
import { ANDROID_KEY, ANDROID_VERSIONS, VERSIONS, lockOf, type AndroidVersion } from "./android-versions.ts";
import { THEME_KEY } from "./android-theme.ts";
import { AI_SETUP_KEY } from "./agent-setup.ts";
import { NEWS_SEEN_KEY } from "./wasmdroid-news.ts";
import { heldNames, storeLock, whileFree } from "./phone-locks.ts";
import { RES_KEY } from "./wasmdroid.ts";
import { RELAY_KEY } from "./wasmdroid-relay.ts";
import { KIND_KEY } from "./wasmdroid-kind.ts";
import { BOTTOM_H_KEY, PANEL_W_KEY } from "./android-layout.ts";

export const NEXT_KEY = "wasmdroid.next";
/**
 * What the next load does: "delete" removes everything the page keeps, the saved phones too (Settings' Delete everything);
 * "delete-download" keeps the saved phones and the Theme, CPUs, screen, read news and relay (Advanced's Delete download); "start" starts a new phone at once (a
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

/**
 * Leaves `next` for the next load, removes the tab's start mark (`mark`: its key) and reloads; false, with no reload,
 * where the flag cannot be stored.
 */
export function reloadFor(next: Next, session: Pick<Storage, "setItem">, local: Pick<Storage, "removeItem">, mark: string, reload: () => void): boolean {
	try {
		session.setItem(NEXT_KEY, next);
	} catch {
		return false;
	}
	try {
		local.removeItem(mark);
	} catch {
		// a refused removal leaves the mark; the reload still goes ahead
	}
	reload();
	return true;
}

/** What the page keeps for the visitor: the screen, the CPUs, the Theme, the read news, the relay, the Android version, the kind of phone, the AI set-up mark and the panels' sizes. Delete download keeps them while a saved phone stays. */
export const CHOICE_KEYS: readonly string[] = [RES_KEY, CPUS_KEY, THEME_KEY, NEWS_SEEN_KEY, RELAY_KEY, ANDROID_KEY, KIND_KEY, AI_SETUP_KEY, PANEL_W_KEY, BOTTOM_H_KEY];

/** The localStorage keys a delete clears: the choices and the start mark (`mark`: its key), or with Delete download the start mark only. */
export function clearedKeys(saved: boolean, mark: string): readonly string[] {
	return saved ? [...CHOICE_KEYS, mark] : [mark];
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

/** What a delete leaves of its version: the names of its saved phones another tab runs, and whether its stored files stay. */
export interface StoredLeft { phones: string[]; files: boolean }

/** Removes version `v`'s phones folder when it is empty (a tab may be writing a phone's first save into it). */
async function dropEmptyPhones(v: AndroidVersion, root?: FileSystemDirectoryHandle): Promise<void> {
	try {
		const base = root ?? await navigator.storage.getDirectory();
		const dir = await base.getDirectoryHandle(VERSIONS[v].phonesDir);
		for await (const _ of (dir as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }).keys()) return;
		await base.removeEntry(VERSIONS[v].phonesDir);
	} catch {
		// none, or no longer empty: it stays
	}
}

/**
 * Removes version `android`'s stored files and data disk while no tab runs it (its store lock and lockOf free), and
 * with `saved` (the full Delete) first each of its saved phones no tab runs (each under its own lock; the pre-v11 one
 * under lockOf); then the tab's start mark (`mark`) and, unless a saved phone of it stays or another version keeps one
 * (`othersSaved`), the choices. Other versions' files stay. `locks` undefined: no Web Locks, nothing waits. `seams`: for the tests.
 */
export async function deleteStored(local: Pick<Storage, "removeItem">, o: { saved: boolean; android: AndroidVersion; othersSaved: boolean; mark: string | null; locks?: Pick<LockManager, "request"> },
	seams: { root?: FileSystemDirectoryHandle; resetDisk?: (d: Disk) => Promise<void> } = {}): Promise<StoredLeft> {
	const v = o.android, root = seams.root;
	const left: StoredLeft = { phones: [], files: false };
	if (o.saved) {
		let stays = false;
		for (const id of [LEGACY, ...await phoneIds(v, root)]) {
			const k = { v, id };
			if ((await whileFree(o.locks, [phoneLock(k)], () => removePhone(k, root))) === "held") stays = true;
		}
		if (stays) left.phones = (await listPhones(v, { root, locks: o.locks })).map((e) => e.info.name);
		await dropEmptyPhones(v, root);
	}
	left.files = (await whileFree(o.locks, [storeLock(v), lockOf(v)], async () => {
		await deleteAll(v, root);
		await (seams.resetDisk ?? resetDataDisk)({ ...VERSIONS[v].disk });
	})) === "held";
	const choices = o.saved && !o.othersSaved && !left.phones.length;
	for (const k of o.mark === null ? (choices ? CHOICE_KEYS : []) : clearedKeys(choices, o.mark)) {
		try {
			local.removeItem(k);
		} catch {
			// a refused removal leaves that key
		}
	}
	return left;
}

/**
 * Whether version `v` keeps a saved phone here: the pre-v11 one or one of its own folder, one this page reads or not,
 * or with `readable` only one that reads whole.
 */
async function keepsPhones(v: AndroidVersion, root?: FileSystemDirectoryHandle, readable = false): Promise<boolean> {
	const kept = (r: Saved | Unreadable | null) => (readable ? isSaved(r) : r !== null);
	if (kept(await savedPhone(v).read(root))) return true;
	for (const id of await phoneIds(v, root)) if (kept(await phoneSlot({ v, id }, root).read())) return true;
	return false;
}

/** The versions but `v` (of `among`, default all) that keep a saved phone here (keepsPhones, `readable`), ascending. */
export async function phonesKept(v: AndroidVersion, root?: FileSystemDirectoryHandle, o: { readable?: boolean; among?: readonly AndroidVersion[] } = {}): Promise<AndroidVersion[]> {
	const out: AndroidVersion[] = [];
	for (const x of ANDROID_VERSIONS) if (x !== v && (!o.among || o.among.includes(x)) && (await keepsPhones(x, root, o.readable))) out.push(x);
	return out;
}

/** What Delete everything removes of the saved phones: how many, their bytes, and the one when it is one. */
export interface DeleteCount { count: number; bytes: number; one: { key: PhoneKey; made: string | null; bytes: number | null; readable: boolean } | null }

/**
 * What Delete everything would remove of version `v`'s saved phones (deleteStored): each one no other tab runs, of
 * any build, read or not, the pre-v11 one too; this tab's own (`mine`) goes with it, as the Delete's reload lets it go.
 */
export async function deletesOf(v: AndroidVersion, o: { locks: LockManager; mine: PhoneKey | null; root?: FileSystemDirectoryHandle }): Promise<DeleteCount> {
	const running = new Set(await heldNames(o.locks));
	const phones = (await listPhones(v, { root: o.root, locks: o.locks }))
		.filter((e) => (o.mine !== null && e.key.v === o.mine.v && e.key.id === o.mine.id) || !running.has(phoneLock(e.key)));
	const bytesOf = (e: (typeof phones)[number]) => (isSaved(e.saved) ? e.saved.manifest.bytes : e.saved.bytes ?? null);
	const only = phones.length === 1 ? phones[0]! : null;
	return {
		count: phones.length,
		bytes: phones.reduce((n, e) => n + (bytesOf(e) ?? 0), 0),
		one: only && {
			key: only.key, bytes: bytesOf(only), readable: isSaved(only.saved),
			made: (isSaved(only.saved) ? only.saved.manifest.made : only.saved.made) ?? null,
		},
	};
}

/** What the full Delete leaves of the other versions: their saved phones (`stays`), and the served ones another tab runs (`skipped`: all their files stay). */
export interface OthersLeft { stays: AndroidVersion[]; skipped: AndroidVersion[] }

/**
 * deleteOthers' lock: runs `f` while no tab runs version `o`, under its store lock and one-tab lock (storeLock, lockOf)
 * taken exclusively, else gives false; with no Web Locks (`locks` undefined), at once.
 */
export const lockIfFree = (locks: Pick<LockManager, "request"> | undefined) => async (o: AndroidVersion, f: () => Promise<void>): Promise<boolean> =>
	(await whileFree(locks, [storeLock(o), lockOf(o)], f)) !== "held";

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
	if ((await phonesKept(v, seams.root)).length) return true;
	for (const o of ANDROID_VERSIONS) {
		if (o === v) continue;
		if (await storeKeeps(o, seams.root)) return true;
		if ((await (seams.stored ?? dataDiskStored)({ ...VERSIONS[o].disk })) === true) return true;
	}
	return false;
}

/**
 * The full Delete's part for the page's other served versions (`served`; `v`, the visit's, is deleteStored's): each
 * one's downloads and data disk go while no tab runs it (`lock`, lockIfFree: false, and that version is skipped, when
 * another tab runs it); every saved phone of every version stays (`stays`). A page that serves one version does
 * nothing more. `seams`: for the tests.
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
	left.stays = (await phonesKept(v, seams.root)).filter((o) => !left.skipped.includes(o));
	return left;
}
