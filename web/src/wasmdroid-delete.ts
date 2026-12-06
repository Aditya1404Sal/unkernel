// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What wasmdroid's Delete and Start-again do around a reload: the flag the next load takes, the outcome of a
// delete, and the removal of what the page keeps in the browser.

import { deleteAll } from "./wasmdroid-store.ts";
import { resetDataDisk } from "../../js/web/disk.ts";
import { CPUS_KEY, GPU_DATA } from "./android-manifest.ts";
import { THEME_KEY } from "./android-theme.ts";
import { START_MARK } from "./wasmdroid-report.ts";
import { RES_KEY } from "./wasmdroid.ts";

export const NEXT_KEY = "wasmdroid.next";
export type Next = "delete" | "start";

/** The flag the last page left (sessionStorage), removed on read; null where there is none or the browser refuses. */
export function takeNext(s: Pick<Storage, "getItem" | "removeItem">): Next | null {
	try {
		const v = s.getItem(NEXT_KEY);
		s.removeItem(NEXT_KEY);
		return v === "delete" || v === "start" ? v : null;
	} catch {
		return null;
	}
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

/** The page's own localStorage keys that a delete clears. */
export const KEPT_KEYS: readonly string[] = [RES_KEY, CPUS_KEY, THEME_KEY, START_MARK];

export type DeleteOutcome = { kind: "deleted" } | { kind: "other-tab" } | { kind: "failed"; why: string };

/** A held lock with a removal is deleted or failed; another tab's lock deletes nothing. */
export function deletePathOutcome(lock: "held" | "refused", removal: { ok: true } | { ok: false; why: string } | null): DeleteOutcome {
	if (lock === "refused") return { kind: "other-tab" };
	if (removal?.ok) return { kind: "deleted" };
	return { kind: "failed", why: removal?.why ?? "no removal" };
}

/** Removes the stored files, the data disk and the page's own keys; rejects where the files or the disk cannot go. */
export async function deleteStored(local: Pick<Storage, "removeItem">): Promise<void> {
	await deleteAll();
	await resetDataDisk({ ...GPU_DATA });
	for (const k of KEPT_KEYS) {
		try {
			local.removeItem(k);
		} catch {
			// a refused removal leaves that key
		}
	}
}
