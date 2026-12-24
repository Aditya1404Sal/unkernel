// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The landing's Phone row without a DOM: which versions have it (Android 17 alone: Full or Lite), the stored choice, the
// sizes Lite leaves on (480p alone), what a size press or a continued phone stores, and the pick's reload.

import type { AndroidVersion } from "./android-versions.ts";
import { releaseHref } from "./releases.ts";
import { LITE, type Res, type Variant } from "./wasmdroid-visit.ts";

/** The visitor's choice of phone (localStorage): "lite", else full. */
export const KIND_KEY = "wasmdroid.kind";

/** Whether version `v` has the Phone row (LITE's version only). */
export const hasPhoneRow = (v: AndroidVersion): boolean => v === LITE.android;

/** The stored choice: "lite", else full. */
export const storedKind = (raw: string | null): Variant => (raw === "lite" ? "lite" : "full");

/** Whether size `res` of the Screen switch is off while `kind` is chosen: every size but LITE's under Lite. */
export const sizeOff = (kind: Variant, res: Res): boolean => kind === "lite" && res !== LITE.res;

/** The size a press on `res` chooses under `kind`, or null (a press on an off size changes nothing). */
export const resPress = (kind: Variant, res: Res): Res | null => (sizeOff(kind, res) ? null : res);

/** What a phone that runs as `ran` stores when the visit's kind (`visit`) was another: its kind, and LITE's size for a lite one (null: the size stands). */
export const ranChoices = (ran: Variant, visit: Variant): { kind: Variant; res: Res | null } | null =>
	ran === visit ? null : { kind: ran, res: ran === "lite" ? LITE.res : null };

/** This page with the kind's own address parameter (lite=1) and the visit's start left out. */
export const kindHref = (href: string): string => {
	const u = new URL(href);
	return releaseHref(u.pathname, u.search, (new URLSearchParams(u.search).get("android") ?? LITE.android) as AndroidVersion, ["lite"]);
};

/**
 * Picks `kind` for this browser: unless it is the visit's (`current`) or a write of the saved phone runs (`writing`), it
 * is stored and `href` reloads without lite=1 (the stored choice decides) and without the visit's own start (restore,
 * fresh, cpus, start).
 */
export function pickKind(kind: Variant, seams: { local: Pick<Storage, "setItem">; reload: (href: string) => void; href: string; current: Variant; writing: () => boolean }): boolean {
	if (kind === seams.current || seams.writing()) return false;
	try {
		seams.local.setItem(KIND_KEY, kind);
	} catch {
		// Not kept: the reload runs the address's kind (lite=1), else full.
	}
	const u = new URL(seams.href);
	seams.reload(releaseHref(u.pathname, u.search, LITE.android, ["lite", "cpus", "fresh", "start", "restore"]));
	return true;
}
