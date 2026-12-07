// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What a wasmdroid visit does before Start, without a DOM: the resolutions, what is downloaded into the browser, the
// time the daily limit lifts, and how a server answer reads.

import { readDistroHeader } from "../../js/core/block.ts";
import type { Manifest, Served } from "./android-manifest.ts";
import type { StoreItem } from "./wasmdroid-store.ts";

export type Res = "1080" | "1440";

/** The two screen sizes and the set of snapshots each one is restored from. */
export const RES: Record<Res, { width: number; height: number; dpi: number; set: string }> = {
	"1080": { width: 1080, height: 1920, dpi: 480, set: "/lineage/v5/1080/set.json" },
	"1440": { width: 1440, height: 2560, dpi: 640, set: "/lineage/v5/1440/set.json" },
};

/** The stored choice (localStorage `wasmdroid.res`): 1440 only for "1440". */
export const resOf = (stored: string | null): Res => (stored === "1440" ? "1440" : "1080");

/** The bytes of an image's restore part [0, prefetch) its distro header names, else 0 (no header, or one of another size). */
export function frontBytesOf(head: Uint8Array, size: number): number {
	return readDistroHeader(head, size)?.prefetch ?? 0;
}

/** The warm part [prefetch, background) its distro header names, null when the background does not go past the prefetch. */
export function warmRangeOf(head: Uint8Array, size: number): { offset: number; bytes: number } | null {
	const h = readDistroHeader(head, size);
	return h && h.background > h.prefetch ? { offset: h.prefetch, bytes: h.background - h.prefetch } : null;
}

/** The kernel the page serves, as a download. */
export const kernelItem = (s: Served, page: URL): StoreItem => ({ key: "kernel", url: new URL(s.kernel.url, page).href, bytes: s.kernel.size, sha256: s.kernel.sha256 });

/** The downloads of a visit: the kernel, the snapshot, the data disk, and the image's front when it has one. */
export function visitItems(s: Served, m: Manifest, manifestUrl: URL, page: URL): StoreItem[] {
	const base = new URL(".", manifestUrl);
	const sha = m.snapshot.sha256;
	if (!sha) throw new Error("the manifest gives no SHA-256 for its snapshot");
	const items: StoreItem[] = [
		kernelItem(s, page),
		{ key: "snapshot", url: new URL(m.snapshot.file, base).href, bytes: m.snapshot.size, sha256: sha },
		{ key: "data", url: new URL(m.data.file, base).href, bytes: m.data.size, sha256: m.data.sha256 },
	];
	const front = s.distro.front;
	if (front) {
		items.push({ key: "front", url: new URL(s.distro.url, page).href, bytes: front.bytes, sha256: front.sha256, range: { start: 0, end: front.bytes } });
	}
	return items;
}

/**
 * The warm part of the image as a download, started after Start (not part of the circle's total): one item, the image's
 * URL with the range [offset, offset + bytes); null when the image has none.
 */
export function warmItem(s: Served, page: URL): StoreItem | null {
	const w = s.distro.warm;
	return w ? { key: "warm", url: new URL(s.distro.url, page).href, bytes: w.bytes, sha256: w.sha256, range: { start: w.offset, end: w.offset + w.bytes } } : null;
}

/** The rest of the image [background, size) its distro header names, null when the background reaches the end or is none. */
export function restRangeOf(head: Uint8Array, size: number): { offset: number; bytes: number } | null {
	const h = readDistroHeader(head, size);
	return h && h.background > 0 && h.background < size ? { offset: h.background, bytes: size - h.background } : null;
}

/** The rest of the image as a download, started after the warm part is in (not part of the circle's total); null when it has none. */
export function restItem(s: Served, page: URL): StoreItem | null {
	const r = s.distro.rest;
	return r ? { key: "rest", url: new URL(s.distro.url, page).href, bytes: r.bytes, sha256: r.sha256, range: { start: r.offset, end: r.offset + r.bytes } } : null;
}

export const totalBytes = (items: readonly StoreItem[]): number => items.reduce((n, i) => n + i.bytes, 0);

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
	| { kind: "phone" } | { kind: "unsupported"; why: string } | { kind: "checking" }
	| { kind: "downloading"; got: number; total: number } | { kind: "ready" } | { kind: "starting" } | { kind: "running" }
	| { kind: "resting"; until: Date } | { kind: "gpu"; brave?: boolean } | { kind: "captcha-failed" } | { kind: "failed"; text: string }
	| { kind: "deleted" };
