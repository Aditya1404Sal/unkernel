// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Save and switch's early download, without a DOM: while the running phone saves, the files the picked version's first
// visit needs (its kernel, set, data disk and image front: visitItems) go into that version's store, under its store
// lock and one-tab lock (storeLock, lockOf), so the page opened after the switch finds them stored. Another tab that
// runs that version skips it, and so does a browser without room for the save and this download both.

import { fetchManifest, storedCount, visitCpus, type Served } from "./android-manifest.ts";
import { parseSets, planSet, setIdOf, storageRoom, type SetId } from "./android-sets.ts";
import { lockOf, switchPick, VERSIONS, type AndroidVersion, type VersionFacts } from "./android-versions.ts";
import { RELEASE_MEMORY_MIB } from "./releases.ts";
import { storeLock, whileFree } from "./phone-locks.ts";
import { downloadItems } from "./wasmdroid-flow.ts";
import { openStore, type StoreItem } from "./wasmdroid-store.ts";
import { LITE, defaultRestore, kernelItem, totalBytes, visitItems, type Answer, type Res, type Variant } from "./wasmdroid-visit.ts";

/** How the early download ended: all stored, not run (another tab holds a lock, no lasting store, no room), stopped by its signal, or failed. */
export type PrefetchOutcome = "done" | "skipped" | "stopped" | "failed";

export interface PrefetchOptions {
	/** The page's URL: the files' URLs are relative to it. */
	page: URL;
	signal: AbortSignal;
	locks: LockManager;
	/** The bytes stored so far of the total (what was stored before counts at once). */
	onProgress: (got: number, total: number) => void;
	/** What the page serves for the version (servedFor). */
	served: Served;
	/** The set its first visit restores (switchSet); null: a fresh boot, which needs the kernel only. */
	set: SetId | null;
	/** One file's download and how its answer reads (the page's own). */
	get: (item: StoreItem, signal: AbortSignal) => Promise<Response>;
	judge: (r: Response, item: StoreItem) => Answer;
	/** The OPFS root the store opens in; the browser's by default. */
	root?: FileSystemDirectoryHandle;
	/** The bytes the running phone's save asks room for: the download runs only where the browser has room for both. */
	saveNeed: number;
	/** The browser's free bytes (storageRoom's by default); null: unknown. */
	room?: () => Promise<number | null>;
}

/**
 * The set version `v`'s first visit after a switch restores: the stored Screen and CPU choices', or the version's
 * default set's where it has no set of them (switchPick, which the switch stores), as the visit reads them
 * (visitCpus; the switch drops ?cpus=); null: that boots fresh, as larger Full phones do. A stored Lite (`kind`) on LITE's version restores lite's own set.
 */
export function switchSet(v: AndroidVersion, stored: { res: Res; cpus: string | null }, cores: number | undefined, table: Record<AndroidVersion, VersionFacts> = VERSIONS, kind: Variant = "full", fullMiB: number = RELEASE_MEMORY_MIB): SetId | null {
	if (kind === "lite" && v === LITE.android) return defaultRestore(v, LITE.res, LITE.cpus, "lite", table) ? setIdOf(LITE.res, LITE.cpus, "lite") : null;
	if (fullMiB !== RELEASE_MEMORY_MIB) return null;
	const pick = switchPick(v, { res: stored.res, cpus: storedCount(stored.cpus) }, table);
	const res = pick ? pick.res : stored.res;
	const { cpus } = visitCpus(v, { param: null, stored: pick ? String(pick.cpus) : stored.cpus, cores });
	return defaultRestore(v, res, cpus, "full", table) ? setIdOf(res, cpus) : null;
}

/** Puts version `v`'s first-visit files into its store while this tab holds its store lock and lockOf; both go when this ends. */
export async function prefetchVersion(v: AndroidVersion, o: PrefetchOptions): Promise<PrefetchOutcome> {
	const run = async (): Promise<PrefetchOutcome> => {
		try {
			const store = await openStore(v, o.root);
			// A store in memory is gone with this page: the next page fetches its own.
			if (!store.persistent) return "skipped";
			// The room left once the save has its own.
			const left = async () => {
				const free = await (o.room ?? storageRoom)();
				return free === null ? null : free - o.saveNeed;
			};
			let items: StoreItem[] = [kernelItem(o.served, o.page)];
			if (o.set) {
				const got = await fetchManifest(new URL(VERSIONS[v].sets, o.page));
				o.signal.throwIfAborted();
				const plan = await planSet(parseSets(got.m, got.url, o.page), o.set, store, left);
				items = visitItems(o.served, plan, o.page);
			}
			let missing = 0;
			for (const it of items) if (!(await store.has(it))) missing += it.bytes;
			// A save that ran out of room halfway would fail: the next page fetches these instead.
			const room = await left();
			if (room === null || room < missing) return "skipped";
			o.signal.throwIfAborted();
			const total = totalBytes(items);
			o.onProgress(0, total);
			await downloadItems(items, store, o.get, o.judge, (got) => o.onProgress(got, total), o.signal);
			return "done";
		} catch {
			return o.signal.aborted ? "stopped" : "failed";
		}
	};
	try {
		const out = await whileFree(o.locks, [storeLock(v), lockOf(v)], run);
		return out === "held" ? "skipped" : out;
	} catch {
		return "failed";
	}
}
