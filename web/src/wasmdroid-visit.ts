// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What a wasmdroid visit does before Start, without a DOM: the resolutions, the set a visit of each Android version
// restores (defaultRestore), what is downloaded into the browser, when the store may prune (the old-save hold), the
// time the daily limit lifts, and how a server answer reads.

import { readDistroHeader } from "../../js/core/block.ts";
import type { CpuCount, Served } from "./android-manifest.ts";
import type { SetId, SetPlan } from "./android-sets.ts";
import { VERSIONS, type AndroidVersion, type VersionFacts } from "./android-versions.ts";
import type { StoreItem } from "./wasmdroid-store.ts";

export type Res = "480" | "720" | "1080" | "1440";
/** A phone's kind: the full phone, or Android 17's low-memory lite one. */
export type Variant = "full" | "lite";

/** The screen sizes (each version's sets of them: VERSIONS[v].set): 16:9, and 360 dp wide at their density. */
export const RES: Record<Res, { width: number; height: number; dpi: number }> = {
	"480": { width: 480, height: 854, dpi: 213 },
	"720": { width: 720, height: 1280, dpi: 320 },
	"1080": { width: 1080, height: 1920, dpi: 480 },
	"1440": { width: 1440, height: 2560, dpi: 640 },
};
/** The sizes upwards, as the Screen switch shows them. */
export const RES_ORDER: readonly Res[] = ["480", "720", "1080", "1440"];

/** A lite phone: Android 17 only, at 480p and 4 CPUs (its memory: android-manifest.ts PHONE_KINDS.lite). */
export const LITE: { readonly android: AndroidVersion; readonly res: Res; readonly cpus: CpuCount } = { android: "17", res: "480", cpus: 4 };

/** The kind a visit of version `v` starts: lite where a new tab's address (`newTab`), else the visit's (lite=1), asks for it, on LITE's version only. */
export function visitKind(v: AndroidVersion, q: URLSearchParams, newTab: Variant | null, stored: Variant = "full"): Variant {
	const asked = newTab ?? (q.get("lite") === "1" ? "lite" : stored);
	return v === LITE.android && asked === "lite" ? "lite" : "full";
}

/**
 * The set a visit restores when its link names none: version `v`'s set of the screen size `res` (its lite set for a
 * lite pick) when the version has one at `cpus` (VERSIONS[v].saved), else null (a fresh boot).
 */
export function defaultRestore(v: AndroidVersion, res: Res, cpus: CpuCount, variant: Variant = "full", table: Record<AndroidVersion, VersionFacts> = VERSIONS): string | null {
	// setIdOf's id: importing android-sets.ts here would close a cycle through wasmdroid.ts.
	const id = (variant === "lite" ? `${res}-${cpus}-lite` : `${res}-${cpus}`) as SetId;
	const f = table[v];
	if (!f.saved.includes(id)) return null;
	return variant === "lite" ? f.liteSet : f.set[res];
}

/** The screen size of a display (a saved phone's), by its width and height; null for one the site does not run. */
export const resOfDisplay = (d: { width: number; height: number }): Res | null =>
	RES_ORDER.find((r) => RES[r].width === d.width && RES[r].height === d.height) ?? null;

/** The stored choice (localStorage `wasmdroid.res`): one of the sizes, else 1080. */
export const resOf = (stored: string | null): Res => RES_ORDER.find((r) => r === stored) ?? "1080";

/** The bytes of an image's restore part [0, prefetch) its distro header names, else 0 (no header, or one of another size). */
export function frontBytesOf(head: Uint8Array, size: number): number {
	return readDistroHeader(head, size)?.prefetch ?? 0;
}

/** The kernel the page serves, as a download. */
export const kernelItem = (s: Served, page: URL): StoreItem => ({ key: "kernel", url: new URL(s.kernel.url, page).href, bytes: s.kernel.size, sha256: s.kernel.sha256 });

/** The downloads of a visit: the kernel, the plan's set (or diff) and data disk, and the image's front when it has one. */
export function visitItems(s: Served, plan: SetPlan, page: URL): StoreItem[] {
	const items: StoreItem[] = [kernelItem(s, page), plan.set, plan.data];
	const front = s.distro.front;
	if (front) {
		items.push({ key: "front", url: new URL(s.distro.url, page).href, bytes: front.bytes, sha256: front.sha256, range: { start: 0, end: front.bytes } });
	}
	return items;
}

/** The image after its front as downloads, in image order, started once the phone runs (not part of the circle's total): one per piece, the image's URL with the piece's range. */
export const pieceItems = (s: Served, page: URL): StoreItem[] =>
	s.distro.pieces.map((p) => ({ key: `piece-${p.offset}`, url: new URL(s.distro.url, page).href, bytes: p.bytes, sha256: p.sha256, range: { start: p.offset, end: p.offset + p.bytes } }));

export const totalBytes = (items: readonly StoreItem[]): number => items.reduce((n, i) => n + i.bytes, 0);

/**
 * The old-save hold: a saved phone of another build ("found-other") holds the store's files while the releases list is
 * read ("pending") and while its update card stands ("update"), so Continue on its release finds that set still stored.
 */
export type OldHold = "none" | "pending" | "update";
export type OldHoldEvent = "found-other" | "choice-update" | "choice-gone" | "choice-continue" | "list-failed" | "start-new" | "deleted";

/** The hold after `ev`; a releases list that could not be read keeps it as it was. */
export function oldHoldAfter(was: OldHold, ev: OldHoldEvent): OldHold {
	switch (ev) {
		case "found-other": return "pending";
		case "choice-update": return "update";
		case "list-failed": return was;
		case "choice-gone": case "choice-continue": case "start-new": case "deleted": return "none";
	}
}

/** What the store keeps when it prunes: `keep`, or null (no prune) while an old save holds it. */
export const pruneKeep = (keep: StoreItem[], hold: OldHold): StoreItem[] | null => (hold === "none" ? keep : null);

/** When the daily limit lifts: the next 00:00 UTC. */
export const restingUntil = (now: Date): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));

export type Answer = "ok" | "resting" | "forbidden" | "network" | "failed";

/**
 * How an answer reads. An answer without the Worker's `x-wasmdroid: 1` is Cloudflare's or a proxy's, not the Worker's:
 * "resting" when it is a 429 or its body (`body`, if the caller read it) is Cloudflare's 1027 page (the daily limit),
 * else "failed".
 */
export function answerKind(r: Response | Error, body = ""): Answer {
	if (r instanceof Error) return "network";
	if (r.headers.get("x-wasmdroid") !== "1") return r.status === 429 || /\b1027\b/.test(body) ? "resting" : "failed";
	if (r.status === 403) return "forbidden";
	return r.ok || r.status === 304 ? "ok" : "failed";
}

/** What the circle shows. */
export type Circle =
	| { kind: "phone" } | { kind: "inapp" } | { kind: "unsupported"; why: string } | { kind: "checking" }
	| { kind: "downloading"; got: number; total: number } | { kind: "ready" } | { kind: "starting" } | { kind: "running" }
	| { kind: "resting"; until: Date } | { kind: "gpu"; brave?: boolean } | { kind: "no-webgl2" } | { kind: "captcha-failed" } | { kind: "failed"; text: string }
	| { kind: "deleted"; saved?: boolean; others?: { stays: readonly AndroidVersion[]; skipped: readonly AndroidVersion[]; phones?: readonly string[] }; download?: AndroidVersion };
