// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What wasmdroid's Delete and Start-again do around a reload: the flag the next load takes, what that load starts
// with it (autoStart), the outcome of a delete, and the removal of what the page keeps in the browser for a version.

import { savedPhone } from "./saved-phone.ts";
import { deleteAll } from "./wasmdroid-store.ts";
import { resetDataDisk } from "../../js/web/disk.ts";
import { CPUS_KEY, type Disk } from "./android-manifest.ts";
import { ANDROID_KEY, VERSIONS, type AndroidVersion } from "./android-versions.ts";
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

/**
 * Removes version `android`'s stored files, data disk and start mark, with `saved` its saved phone first and, unless another
 * version keeps one (`othersSaved`), the choices; other versions' files stay. The caller holds its lock. `seams`: for the tests.
 */
export async function deleteStored(local: Pick<Storage, "removeItem">, o: { saved: boolean; android: AndroidVersion; othersSaved: boolean },
	seams: { root?: FileSystemDirectoryHandle; resetDisk?: (d: Disk) => Promise<void> } = {}): Promise<void> {
	if (o.saved) await savedPhone(o.android).remove(seams.root);
	await deleteAll(o.android, seams.root);
	await (seams.resetDisk ?? resetDataDisk)({ ...VERSIONS[o.android].disk });
	const saved = o.saved && !o.othersSaved;
	for (const k of clearedKeys(saved)) {
		try {
			local.removeItem(k);
		} catch {
			// a refused removal leaves that key
		}
	}
}
