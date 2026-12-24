// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A release's snapshot sets as the visit sees them: the sets index (sets.json: one full KWPSET1 file per screen size,
// CPU count and kind, and switch diffs between them), which file a visit fetches (the target's full set, or a diff
// from a full set the browser already holds) and the files the store keeps.

import { NotRestored, isPlainName, type CpuCount, type Manifest } from "./android-manifest.ts";
import type { Res, Variant } from "./wasmdroid-visit.ts";
import type { Store, StoreItem } from "./wasmdroid-store.ts";

export const SETS_FORMAT = "unkernel-android-snapshot-sets 1";

/** The sets a page can restore: 1080p and 1440p at 4 or 8 CPUs, 720p and 480p at 4, and the lite phone at 480p with 4. */
export type SetId = "1080-4" | "1080-8" | "1440-4" | "1440-8" | "720-4" | "480-4" | "480-4-lite";
const SET_IDS: readonly SetId[] = ["1080-4", "1080-8", "1440-4", "1440-8", "720-4", "480-4", "480-4-lite"];

/** The id of the set of a size, count and kind; one no index has ("480-8") finds no set. */
export const setIdOf = (res: Res, cpus: CpuCount, variant: Variant = "full"): SetId => (variant === "lite" ? `${res}-${cpus}-lite` : `${res}-${cpus}`) as SetId;

/** A set of the index: its manifest, its full file (with its page count) and its data disk. */
export interface SetEntry { manifest: URL; full: StoreItem & { pages: number }; data: StoreItem }

export interface SetsIndex { url: URL; sets: Map<SetId, SetEntry>; diffs: Array<{ from: SetId; to: SetId; item: StoreItem }> }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0;

/**
 * The sets index served at `url`. Every name is a plain relative name under sets.json's folder on `page`'s origin, every
 * file has a size and a SHA-256, and each diff joins two different full-memory sets of the index (none to or from lite), one diff a pair. Anything else is
 * NotRestored("manifest"). Store keys: `full-<id>`, `data-<id>`, `diff-<from>-<to>`.
 */
export function parseSets(json: unknown, url: URL, page: URL): SetsIndex {
	const refuse = (why: string) => new NotRestored("manifest", `the sets index ${url.pathname} ${why}`);
	if (!isRecord(json) || json.format !== SETS_FORMAT)
		throw refuse(`is of format ${JSON.stringify(isRecord(json) ? json.format : json)}, not ${JSON.stringify(SETS_FORMAT)}`);
	const base = new URL(".", url);
	const at = (what: string, f: unknown): URL => {
		const u = isPlainName(f) ? new URL(f, base) : null;
		if (!u || base.origin !== page.origin || u.origin !== page.origin || !u.pathname.startsWith(base.pathname))
			throw refuse(`names ${what} ${JSON.stringify(f)}: not a name under its folder on this site (${base.href})`);
		return u;
	};
	const file = (what: string, key: string, o: unknown): StoreItem => {
		if (!isRecord(o)) throw refuse(`gives no ${what} file`);
		const u = at(what, o.file);
		if (typeof o.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(o.sha256)) throw refuse(`gives no SHA-256 for ${what}`);
		if (!whole(o.size)) throw refuse(`gives ${what} no size (${JSON.stringify(o.size)})`);
		return { key, url: u.href, bytes: o.size, sha256: o.sha256 };
	};

	if (!isRecord(json.sets)) throw refuse(`has no sets`);
	const sets: SetsIndex["sets"] = new Map();
	for (const [k, v] of Object.entries(json.sets)) {
		const id = SET_IDS.find((s) => s === k);
		if (!id) throw refuse(`names set ${JSON.stringify(k)}: this page runs ${SET_IDS.join(", ")}`);
		if (!isRecord(v)) throw refuse(`gives set ${id} as ${JSON.stringify(v)}`);
		const full = file(`set ${id}'s full file`, `full-${id}`, v.full);
		const pages = (v.full as Record<string, unknown>).pages;
		if (!whole(pages)) throw refuse(`gives set ${id}'s full file no page count (${JSON.stringify(pages)})`);
		sets.set(id, { manifest: at(`set ${id}'s manifest`, v.manifest), full: { ...full, pages }, data: file(`set ${id}'s data disk`, `data-${id}`, v.data) });
	}

	if (!Array.isArray(json.diffs)) throw refuse(`has no list of diffs`);
	const diffs: SetsIndex["diffs"] = [];
	for (const d of json.diffs as unknown[]) {
		const r: Record<string, unknown> = isRecord(d) ? d : {};
		const from = SET_IDS.find((s) => s === r.from && sets.has(s)), to = SET_IDS.find((s) => s === r.to && sets.has(s));
		if (!from || !to) throw refuse(`has a diff of an unknown set (${JSON.stringify(r.from)} to ${JSON.stringify(r.to)})`);
		if (from.endsWith("-lite") || to.endsWith("-lite")) throw refuse(`has a diff from set ${from} to ${to}: lite is another memory size, so no diff goes to it or from it`);
		if (from === to) throw refuse(`has a diff from set ${from} to itself`);
		if (diffs.some((x) => x.from === from && x.to === to)) throw refuse(`has two diffs from set ${from} to ${to}`);
		diffs.push({ from, to, item: file(`the diff from ${from} to ${to}`, `diff-${from}-${to}`, r) });
	}
	return { url, sets, diffs };
}

/**
 * What a visit fetches into the store and restores from. "plain": a gzip or none manifest's snapshot (today's
 * restore); "full": the target's full set; "diff": the switch diff `set` against the full set `base` the browser holds,
 * rebuilt in the temporary file `temp`. `data` is the target's data disk.
 */
export type SetPlan =
	| { kind: "plain" | "full"; set: StoreItem; data: StoreItem }
	| { kind: "diff"; set: StoreItem; base: SetEntry["full"]; data: StoreItem; temp: StoreItem };

/** A gzip or none manifest's snapshot and data disk beside it (keys "snapshot" and "data"). */
export function plainPlan(m: Manifest, manifestUrl: URL): SetPlan {
	const base = new URL(".", manifestUrl);
	const sha = m.snapshot.sha256;
	if (!sha) throw new Error("the manifest gives no SHA-256 for its snapshot");
	return {
		kind: "plain",
		set: { key: "snapshot", url: new URL(m.snapshot.file, base).href, bytes: m.snapshot.size, sha256: sha },
		data: { key: "data", url: new URL(m.data.file, base).href, bytes: m.data.size, sha256: m.data.sha256 },
	};
}

/** Storage a switch leaves free beyond the rebuilt base and the diff. */
export const SWITCH_ROOM_MARGIN = 128 * 1048576;

/** The rebuild's temporary file for a switch to `target` (a full set): `switch-<sha16>.bin`, a tab's (`tag`) `switch-<tag>-<sha16>.bin`. Not a download. */
export const switchTemp = (target: StoreItem, tag?: number): StoreItem => ({ key: tag === undefined ? "switch" : `switch-${tag}`, url: "", bytes: 0, sha256: target.sha256 });

/**
 * The plan for set `target`: its full set when the store holds it; else, in a persistent store, the smallest listed
 * diff to it from a full set the store holds, when `room()` gives at least that base's pages × 4096 + the diff's bytes
 * + SWITCH_ROOM_MARGIN; else its full set. `tag`: the tab's number, in the switch file's name (switchTemp).
 */
export async function planSet(idx: SetsIndex, target: SetId, store: Pick<Store, "has" | "persistent">, room: () => Promise<number | null>, tag?: number): Promise<SetPlan> {
	const entry = idx.sets.get(target);
	if (!entry) throw new NotRestored("manifest", `the sets index ${idx.url.pathname} has no set ${target}`);
	const full: SetPlan = { kind: "full", set: entry.full, data: entry.data };
	if ((await store.has(entry.full)) || !store.persistent) return full;
	let best: { base: SetEntry["full"]; item: StoreItem } | null = null;
	for (const d of idx.diffs) {
		if (d.to !== target || (best && best.item.bytes <= d.item.bytes)) continue;
		const base = idx.sets.get(d.from)!.full;
		if (await store.has(base)) best = { base, item: d.item };
	}
	if (!best) return full;
	const free = await room();
	if (free === null || free < best.base.pages * 4096 + best.item.bytes + SWITCH_ROOM_MARGIN) return full;
	return { kind: "diff", set: best.item, base: best.base, data: entry.data, temp: switchTemp(entry.full, tag) };
}

/** Every full set, data disk and diff the index names: the set files the store keeps across visits. */
export const setKeep = (idx: SetsIndex): StoreItem[] =>
	[...[...idx.sets.values()].flatMap((e) => [e.full, e.data]), ...idx.diffs.map((d) => d.item)];

/** The browser's storage room (quota − usage); null when the estimate throws or lacks either. */
export async function storageRoom(): Promise<number | null> {
	try {
		const { quota, usage } = await navigator.storage.estimate();
		return Number.isFinite(quota) && Number.isFinite(usage) ? quota! - usage! : null;
	} catch {
		return null;
	}
}
